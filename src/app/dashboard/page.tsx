import { Nav } from '@/components/Nav';
import { sql } from '@/lib/db';

export const dynamic = 'force-dynamic';

interface DayCount {
  day: string;
  count: number;
}

async function loadStats() {
  const [totals] = await sql`
    select
      (select count(*) from conversations) as conversations,
      (select count(*) from messages where role = 'user') as questions,
      (select count(*) from tickets) as tickets,
      (select round(avg(latency_ms)) from messages where role = 'assistant' and latency_ms is not null) as avg_latency_ms,
      (select count(*) from messages where feedback = 1) as helpful,
      (select count(*) from messages where feedback = -1) as unhelpful
  `;

  const perDay = await sql<DayCount[]>`
    select to_char(created_at::date, 'YYYY-MM-DD') as day, count(*)::int as count
    from messages
    where role = 'user' and created_at > now() - interval '14 days'
    group by created_at::date
    order by created_at::date
  `;

  const topDocs = await sql`
    select d.title, count(*)::int as citations
    from messages m
    cross join lateral jsonb_array_elements(m.citations) as citation
    join documents d on d.slug = citation->>'slug'
    where jsonb_typeof(m.citations) = 'array'
    group by d.title
    order by citations desc
    limit 6
  `;

  const evalRuns = await sql`
    select id, model, pass_rate, avg_faithfulness, avg_relevance, avg_correctness,
           to_char(started_at, 'DD Mon YYYY') as ran_at
    from eval_runs
    where finished_at is not null
    order by started_at desc
    limit 5
  `;

  const openTickets = await sql`
    select id, category, summary, to_char(created_at, 'DD Mon HH24:MI') as created
    from tickets
    where status = 'open'
    order by created_at desc
    limit 6
  `;

  return { totals, perDay, topDocs, evalRuns, openTickets };
}

function StatCard({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border border-ink/10 bg-white p-5">
      <p className="text-xs uppercase tracking-widest text-muted">{label}</p>
      <p className="mt-2 text-3xl font-semibold">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

function BarChart({ data }: { data: DayCount[] }) {
  if (data.length === 0) {
    return <p className="py-10 text-center text-sm text-muted">No questions in the last 14 days yet.</p>;
  }
  const max = Math.max(...data.map((entry) => entry.count));
  return (
    <div className="flex h-40 items-end gap-1.5">
      {data.map((entry) => (
        <div key={entry.day} className="group flex flex-1 flex-col items-center gap-1">
          <div
            className="w-full rounded-t bg-ink/80 transition group-hover:bg-accent"
            style={{ height: `${Math.max(6, (entry.count / max) * 100)}%` }}
            title={`${entry.day}: ${entry.count}`}
          />
          <span className="text-[10px] text-muted">{entry.day.slice(8)}</span>
        </div>
      ))}
    </div>
  );
}

export default async function DashboardPage() {
  const { totals, perDay, topDocs, evalRuns, openTickets } = await loadStats();

  const helpful = Number(totals.helpful ?? 0);
  const unhelpful = Number(totals.unhelpful ?? 0);
  const rated = helpful + unhelpful;
  const satisfaction = rated > 0 ? `${Math.round((helpful / rated) * 100)}%` : '—';

  return (
    <>
      <Nav />
      <main className="mx-auto max-w-6xl px-4 py-10">
        <h1 className="text-2xl font-semibold uppercase tracking-wide">People Ops Dashboard</h1>
        <p className="mt-1 text-sm text-muted">
          Usage, answer quality, and escalations for the HR Copilot assistant.
        </p>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Questions answered" value={String(totals.questions ?? 0)} />
          <StatCard label="Conversations" value={String(totals.conversations ?? 0)} />
          <StatCard
            label="Median response"
            value={totals.avg_latency_ms ? `${(Number(totals.avg_latency_ms) / 1000).toFixed(1)}s` : '—'}
            hint="average end-to-end latency"
          />
          <StatCard label="Satisfaction" value={satisfaction} hint={`${rated} rated answers`} />
        </div>

        <div className="mt-8 grid gap-4 lg:grid-cols-2">
          <section className="rounded-lg border border-ink/10 p-5">
            <h2 className="text-sm font-semibold uppercase tracking-widest">Questions per day</h2>
            <div className="mt-4">
              <BarChart data={perDay} />
            </div>
          </section>

          <section className="rounded-lg border border-ink/10 p-5">
            <h2 className="text-sm font-semibold uppercase tracking-widest">Most cited policies</h2>
            {topDocs.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted">No citations recorded yet.</p>
            ) : (
              <ul className="mt-4 space-y-2">
                {topDocs.map((doc) => (
                  <li key={doc.title as string} className="flex items-center justify-between text-sm">
                    <span>{doc.title as string}</span>
                    <span className="rounded-full bg-paper px-2.5 py-0.5 text-xs text-muted">
                      {String(doc.citations)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <section className="mt-8 rounded-lg border border-ink/10 p-5">
          <h2 className="text-sm font-semibold uppercase tracking-widest">Evaluation runs</h2>
          <p className="mt-1 text-xs text-muted">
            LLM-as-judge scores on the golden dataset (faithfulness / relevance / correctness, 1–5).
          </p>
          {evalRuns.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted">
              No eval runs yet — run <code className="rounded bg-paper px-1">npm run eval</code>.
            </p>
          ) : (
            <table className="mt-4 w-full text-left text-sm">
              <thead className="text-xs uppercase tracking-widest text-muted">
                <tr>
                  <th className="pb-2">Run</th>
                  <th className="pb-2">Model</th>
                  <th className="pb-2">Pass rate</th>
                  <th className="pb-2">Faithfulness</th>
                  <th className="pb-2">Relevance</th>
                  <th className="pb-2">Correctness</th>
                </tr>
              </thead>
              <tbody>
                {evalRuns.map((run) => (
                  <tr key={String(run.id)} className="border-t border-ink/5">
                    <td className="py-2">{run.ran_at as string}</td>
                    <td className="py-2 text-muted">{run.model as string}</td>
                    <td className="py-2 font-semibold">
                      {run.pass_rate ? `${Number(run.pass_rate).toFixed(0)}%` : '—'}
                    </td>
                    <td className="py-2">{Number(run.avg_faithfulness).toFixed(2)}</td>
                    <td className="py-2">{Number(run.avg_relevance).toFixed(2)}</td>
                    <td className="py-2">{Number(run.avg_correctness).toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="mt-8 rounded-lg border border-ink/10 p-5">
          <h2 className="text-sm font-semibold uppercase tracking-widest">Open escalations</h2>
          {openTickets.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted">No open tickets.</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {openTickets.map((ticket) => (
                <li key={String(ticket.id)} className="flex items-start justify-between gap-4 text-sm">
                  <div>
                    <span className="mr-2 rounded-full bg-accent/10 px-2 py-0.5 text-xs font-medium text-accent">
                      {ticket.category as string}
                    </span>
                    {ticket.summary as string}
                  </div>
                  <span className="shrink-0 text-xs text-muted">{ticket.created as string}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </>
  );
}
