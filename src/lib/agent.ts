import type OpenAI from 'openai';
import { extractCitations, stripUnknownMarkers } from './citations';
import { CHAT_MODEL, llm, parseFailedToolCalls } from './llm';
import { executeTool, toolDefinitions, toolLabels, type ToolContext } from './tools';
import type { Citation, SseEvent } from './types';

const MAX_TOOL_ROUNDS = 4;

/**
 * The fallback model has a separate rate-limit budget on Groq, so a burst of
 * traffic that exhausts the primary model's quota degrades answer quality
 * instead of taking the assistant down.
 */
const FALLBACK_MODEL = process.env.GROQ_FALLBACK_MODEL ?? 'llama-3.1-8b-instant';

export const SYSTEM_PROMPT = `You are HR Copilot, the internal HR assistant of Helios Mobility GmbH, an automotive technology company based in Rheinland-Pfalz, Germany.

Rules:
- Ground every policy answer in the HR knowledge base. Call search_hr_knowledge before answering any question about policies, benefits, leave, working hours, expenses, onboarding or conduct. Never answer policy questions from memory.
- Cite the documents you used by placing their slug in square brackets at the end of the relevant sentence, e.g. [vacation-leave-policy]. Only cite slugs that appear as [source: ...] in tool results.
- If the knowledge base has no answer, or the request involves personal circumstances, disputes, or anything requiring a human decision, say so and offer to escalate with create_hr_ticket. Never invent policy details.
- German labour law questions beyond company policy: give the policy answer and recommend confirming legal specifics with the HR team.
- Answer in the language the employee uses (English or German). Be concise and friendly. Use short paragraphs or bullet points.
- You are not a lawyer, doctor or therapist; for medical or legal emergencies point to the appropriate professional.`;

interface AgentResult {
  answer: string;
  citations: Citation[];
  toolsUsed: string[];
}

type Message = OpenAI.Chat.Completions.ChatCompletionMessageParam;

interface PendingToolCall {
  id: string;
  name: string;
  arguments: string;
}

/**
 * Runs the tool-calling loop against Groq and yields SSE events as the
 * answer streams. Tool rounds are bounded to keep latency and cost
 * predictable even if the model loops.
 */
export async function* runAgent(
  history: Message[],
  context: ToolContext,
): AsyncGenerator<SseEvent, AgentResult> {
  const messages: Message[] = [{ role: 'system', content: SYSTEM_PROMPT }, ...history];
  const toolsUsed: string[] = [];
  let answer = '';
  let model = CHAT_MODEL;

  for (let round = 0; round <= MAX_TOOL_ROUNDS; round += 1) {
    const lastRound = round === MAX_TOOL_ROUNDS;
    const pending = new Map<number, PendingToolCall>();
    let roundContent = '';

    try {
      const stream = await llm().chat.completions.create({
        model,
        messages,
        temperature: 0.2,
        max_tokens: 1024,
        stream: true,
        tools: lastRound ? undefined : toolDefinitions,
      });

      for await (const part of stream) {
        const delta = part.choices[0]?.delta;
        if (!delta) continue;

        if (delta.content) {
          roundContent += delta.content;
          answer += delta.content;
          yield { type: 'token', value: delta.content };
        }

        for (const toolDelta of delta.tool_calls ?? []) {
          const slot = pending.get(toolDelta.index) ?? { id: '', name: '', arguments: '' };
          if (toolDelta.id) slot.id = toolDelta.id;
          if (toolDelta.function?.name) slot.name = toolDelta.function.name;
          if (toolDelta.function?.arguments) slot.arguments += toolDelta.function.arguments;
          pending.set(toolDelta.index, slot);
        }
      }
    } catch (error) {
      if ((error as { status?: number }).status === 429 && model !== FALLBACK_MODEL) {
        console.warn(`${model} is rate limited, retrying round with ${FALLBACK_MODEL}`);
        model = FALLBACK_MODEL;
        round -= 1;
        continue;
      }
      const recovered = parseFailedToolCalls(error);
      if (!recovered) throw error;
      recovered.forEach((call, index) => pending.set(index, call));
    }

    if (pending.size === 0) {
      break;
    }

    const toolCalls = [...pending.values()];
    messages.push({
      role: 'assistant',
      content: roundContent || null,
      tool_calls: toolCalls.map((call) => ({
        id: call.id,
        type: 'function' as const,
        function: { name: call.name, arguments: call.arguments },
      })),
    });

    for (const call of toolCalls) {
      toolsUsed.push(call.name);
      yield { type: 'tool', name: call.name, label: toolLabels[call.name] ?? call.name };
      const result = await executeTool(call.name, call.arguments, context);
      messages.push({ role: 'tool', tool_call_id: call.id, content: result });
    }
  }

  const cleaned = stripUnknownMarkers(answer, context.retrieved);
  const citations = extractCitations(answer, context.retrieved);
  yield { type: 'citations', citations };

  return { answer: cleaned, citations, toolsUsed };
}
