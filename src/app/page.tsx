import Link from 'next/link';
import { Nav } from '@/components/Nav';

const features = [
  {
    title: 'Grounded answers',
    body: 'Hybrid retrieval over the HR knowledge base — pgvector semantic search fused with Postgres full-text search — with every answer citing its source policy.',
  },
  {
    title: 'Agentic actions',
    body: 'The assistant calls real tools: leave balances, public-holiday lookups, and escalation tickets to the HR team when a human decision is needed.',
  },
  {
    title: 'Measured quality',
    body: 'An LLM-as-judge evaluation suite scores faithfulness, relevance, and correctness on every change — quality is a number, not a feeling.',
  },
];

const exampleQuestions = [
  'How many vacation days do I have left?',
  'Wie melde ich mich krank?',
  'Can I work from Italy for two weeks?',
  'What is the referral bonus for engineers?',
];

export default function LandingPage() {
  return (
    <>
      <Nav />
      <main>
        <section className="relative overflow-hidden">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(232,33,39,0.06),transparent_60%)]" />
          <div className="mx-auto flex max-w-6xl flex-col items-center px-4 pb-24 pt-28 text-center">
            <p className="animate-fade-up text-xs font-semibold uppercase tracking-[0.4em] text-accent">
              Helios Mobility · People Operations
            </p>
            <h1 className="mt-6 animate-fade-up text-5xl font-semibold tracking-tight sm:text-7xl">
              HR answers.
              <br />
              <span className="text-muted">Instant. Cited. Measured.</span>
            </h1>
            <p className="mt-6 max-w-2xl animate-fade-up text-lg text-muted">
              HR Copilot answers policy questions in seconds — grounded in the company
              knowledge base, with citations you can verify and an escalation path to a
              human whenever it matters.
            </p>
            <div className="mt-10 flex animate-fade-up gap-4">
              <Link href="/chat" className="btn-primary">
                Ask the assistant
              </Link>
              <Link href="/dashboard" className="btn-secondary">
                View dashboard
              </Link>
            </div>
            <div className="mt-14 flex max-w-3xl flex-wrap justify-center gap-2">
              {exampleQuestions.map((question) => (
                <Link
                  key={question}
                  href={`/chat?q=${encodeURIComponent(question)}`}
                  className="rounded-full border border-ink/10 px-4 py-1.5 text-sm text-muted transition hover:border-accent hover:text-ink"
                >
                  {question}
                </Link>
              ))}
            </div>
          </div>
        </section>

        <section className="border-t border-ink/5 bg-paper">
          <div className="mx-auto grid max-w-6xl gap-8 px-4 py-20 sm:grid-cols-3">
            {features.map((feature) => (
              <div key={feature.title}>
                <div className="h-0.5 w-8 bg-accent" />
                <h2 className="mt-4 text-lg font-semibold uppercase tracking-wide">
                  {feature.title}
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-muted">{feature.body}</p>
              </div>
            ))}
          </div>
        </section>

        <footer className="border-t border-ink/5">
          <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 py-8 text-xs text-muted sm:flex-row">
            <span>Helios Mobility GmbH is a fictional company — this is a technology demo.</span>
            <span>Next.js · PostgreSQL + pgvector · Groq (Llama 3.3 70B)</span>
          </div>
        </footer>
      </main>
    </>
  );
}
