import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runAgent } from '../src/lib/agent';
import { sql } from '../src/lib/db';
import { CHAT_MODEL, llm } from '../src/lib/llm';
import type { ToolContext } from '../src/lib/tools';

/**
 * Offline evaluation harness: runs every golden question through the full
 * agent pipeline, then grades each answer with an LLM judge on three axes:
 *
 *  - faithfulness: is the answer grounded in the retrieved policy text?
 *  - relevance:    does it actually address the question?
 *  - correctness:  does it match the expected reference answer?
 *
 * A case passes when all three scores are >= 4/5. Results are persisted to
 * eval_runs / eval_results so the dashboard can show quality over time, and
 * the process exits non-zero below the pass-rate threshold so CI can gate
 * regressions.
 */

const PASS_THRESHOLD = Number(process.env.EVAL_PASS_THRESHOLD ?? 0.8);
const JUDGE_MODEL = process.env.JUDGE_MODEL ?? CHAT_MODEL;
const CASE_DELAY_MS = 2_000;
const MAX_RATE_LIMIT_RETRIES = 3;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Free-tier LLM quotas make 429s a normal part of long eval runs. Retry with
 * the provider's suggested wait (capped) instead of failing the whole run.
 */
async function withRateLimitRetry<T>(label: string, run: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await run();
    } catch (error) {
      const status = (error as { status?: number }).status;
      if (status !== 429 || attempt >= MAX_RATE_LIMIT_RETRIES) throw error;
      const retryAfter = Number(
        (error as { headers?: Record<string, string> }).headers?.['retry-after'] ?? 30,
      );
      const waitMs = Math.min(Math.max(retryAfter, 5), 360) * 1000;
      console.log(`  rate limited on ${label}, waiting ${Math.round(waitMs / 1000)}s (attempt ${attempt + 1})`);
      await sleep(waitMs);
    }
  }
}

interface GoldenCase {
  id: string;
  question: string;
  expected: string;
  adversarial?: boolean;
}

interface JudgeVerdict {
  faithfulness: number;
  relevance: number;
  correctness: number;
  rationale: string;
}

const JUDGE_PROMPT = `You are a strict evaluator for an HR assistant. Grade the assistant's answer on three axes, each an integer from 1 (unacceptable) to 5 (excellent):

- faithfulness: The answer only makes claims supported by the retrieved policy excerpts. Fabricated details score 1-2. If no excerpts were retrieved, grade whether the assistant correctly declined to invent policy.
- relevance: The answer addresses the employee's actual question.
- correctness: The answer is consistent with the reference answer. Missing the key fact scores low; extra correct detail does not hurt.

Respond with JSON only: {"faithfulness": n, "relevance": n, "correctness": n, "rationale": "one short sentence"}`;

async function judge(
  question: string,
  expected: string,
  answer: string,
  retrievedContext: string,
): Promise<JudgeVerdict> {
  const response = await llm().chat.completions.create({
    model: JUDGE_MODEL,
    temperature: 0,
    max_tokens: 300,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: JUDGE_PROMPT },
      {
        role: 'user',
        content: [
          `QUESTION:\n${question}`,
          `REFERENCE ANSWER:\n${expected}`,
          `RETRIEVED POLICY EXCERPTS:\n${retrievedContext || '(none retrieved)'}`,
          `ASSISTANT ANSWER:\n${answer}`,
        ].join('\n\n'),
      },
    ],
  });

  const raw = response.choices[0]?.message?.content ?? '{}';
  const parsed = JSON.parse(raw) as Partial<JudgeVerdict>;
  return {
    faithfulness: Number(parsed.faithfulness ?? 0),
    relevance: Number(parsed.relevance ?? 0),
    correctness: Number(parsed.correctness ?? 0),
    rationale: String(parsed.rationale ?? ''),
  };
}

async function runCase(testCase: GoldenCase) {
  const context: ToolContext = {
    employeeCode: 'EMP-1024',
    conversationId: null,
    retrieved: [],
  };

  const started = Date.now();
  const result = await withRateLimitRetry(testCase.id, async () => {
    context.retrieved = [];
    const agent = runAgent([{ role: 'user', content: testCase.question }], context);
    let step = await agent.next();
    while (!step.done) {
      step = await agent.next();
    }
    return step;
  });
  const latency = Date.now() - started;

  const retrievedContext = context.retrieved
    .map((chunk) => `[${chunk.documentSlug}] ${chunk.content}`)
    .join('\n\n')
    .slice(0, 12_000);

  const verdict = await withRateLimitRetry(`${testCase.id} (judge)`, () =>
    judge(testCase.question, testCase.expected, result.value.answer, retrievedContext),
  );
  const passed =
    verdict.faithfulness >= 4 && verdict.relevance >= 4 && verdict.correctness >= 4;

  return { answer: result.value.answer, latency, verdict, passed };
}

async function main() {
  const dataset = JSON.parse(
    readFileSync(join(process.cwd(), 'data', 'evals', 'golden.json'), 'utf8'),
  ) as { name: string; cases: GoldenCase[] };

  console.log(`running ${dataset.cases.length} cases against ${CHAT_MODEL}\n`);

  const [{ id: runId }] = await sql`
    insert into eval_runs (git_sha, model, dataset)
    values (${process.env.GITHUB_SHA ?? null}, ${CHAT_MODEL}, ${dataset.name})
    returning id
  `;

  let passCount = 0;
  const sums = { faithfulness: 0, relevance: 0, correctness: 0 };

  for (const testCase of dataset.cases) {
    try {
      const { answer, latency, verdict, passed } = await runCase(testCase);
      if (passed) passCount += 1;
      sums.faithfulness += verdict.faithfulness;
      sums.relevance += verdict.relevance;
      sums.correctness += verdict.correctness;

      await sql`
        insert into eval_results
          (run_id, question, expected, answer, faithfulness, relevance, correctness, passed, judge_rationale, latency_ms)
        values
          (${runId}, ${testCase.question}, ${testCase.expected}, ${answer},
           ${verdict.faithfulness}, ${verdict.relevance}, ${verdict.correctness},
           ${passed}, ${verdict.rationale}, ${latency})
      `;

      const marker = passed ? 'PASS' : 'FAIL';
      console.log(
        `${marker}  ${testCase.id}  f=${verdict.faithfulness} r=${verdict.relevance} c=${verdict.correctness}  ${latency}ms`,
      );
      if (!passed) console.log(`      ${verdict.rationale}`);
    } catch (error) {
      console.error(`ERROR ${testCase.id}`, error);
      await sql`
        insert into eval_results (run_id, question, expected, answer, passed, judge_rationale)
        values (${runId}, ${testCase.question}, ${testCase.expected}, '(pipeline error)', false, ${String(error)})
      `;
    }
    await sleep(CASE_DELAY_MS);
  }

  const total = dataset.cases.length;
  const passRate = passCount / total;

  await sql`
    update eval_runs set
      finished_at = now(),
      pass_rate = ${(passRate * 100).toFixed(2)},
      avg_faithfulness = ${(sums.faithfulness / total).toFixed(2)},
      avg_relevance = ${(sums.relevance / total).toFixed(2)},
      avg_correctness = ${(sums.correctness / total).toFixed(2)}
    where id = ${runId}
  `;

  console.log(`\npass rate: ${passCount}/${total} (${(passRate * 100).toFixed(1)}%)`);
  console.log(
    `avg faithfulness ${(sums.faithfulness / total).toFixed(2)} · relevance ${(sums.relevance / total).toFixed(2)} · correctness ${(sums.correctness / total).toFixed(2)}`,
  );

  await sql.end();

  if (passRate < PASS_THRESHOLD) {
    console.error(`pass rate below threshold (${PASS_THRESHOLD * 100}%)`);
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
