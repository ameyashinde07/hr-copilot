# HR Copilot

[![CI](https://github.com/ameyashinde07/hr-copilot/actions/workflows/ci.yml/badge.svg)](https://github.com/ameyashinde07/hr-copilot/actions/workflows/ci.yml)

**AI-powered HR assistant** for the (fictional) automotive company Helios Mobility GmbH: employees ask HR questions in English or German and get instant, **cited** answers grounded in company policy — with agentic tool calls for personal data (leave balances, holidays) and automatic escalation to human HR when a question needs one.

**Live demo:** https://hr-copilot-ameya.vercel.app *(first request may take a few seconds — free-tier cold start)*

![HR Copilot](docs/screenshot-chat.png)

## Why this exists

HR teams answer the same policy questions hundreds of times: *"How many vacation days do I have left?"*, *"When do I need a sick note?"*, *"Can I work from Spain?"*. This project shows how an LLM product answers those reliably — the interesting part isn't calling a model, it's **grounding** (answers must come from policy, not the model's imagination), **actions** (real lookups, real escalation), and **measurement** (an evaluation suite that turns "does it work?" into a number).

## Features

- **RAG over the HR knowledge base** — 10 policy documents (vacation, sick leave, parental leave, remote work, working time, travel expenses, benefits, onboarding, conduct/privacy, offboarding) with heading-aware chunking.
- **Hybrid retrieval** — pgvector semantic search (gte-small embeddings, 384d) fused with Postgres full-text search via Reciprocal Rank Fusion; degrades gracefully to FTS-only if the embedding service is down.
- **Agentic tool calling** — `search_hr_knowledge`, `get_leave_balance`, `get_public_holidays` (Rheinland-Pfalz calendar incl. movable feasts), `create_hr_ticket` for human escalation.
- **Verifiable answers** — the model cites policy slugs inline; hallucinated citations are stripped server-side and real ones rendered as links into the knowledge base.
- **LLM-as-judge evaluation** — a 30-case golden dataset (incl. German-language and adversarial cases) scored on faithfulness / relevance / correctness with a CI-friendly pass-rate gate.
- **People Ops dashboard** — usage volume, most-cited policies, satisfaction from thumbs feedback, eval-run history, open escalations.
- **Production hygiene** — TypeScript strict, unit tests, GitHub Actions CI (lint, typecheck, test, build, Docker image), multi-stage Dockerfile, docker-compose for local Postgres+pgvector.

## Architecture

```mermaid
flowchart LR
  U[Employee<br/>EN / DE] --> C[Chat UI<br/>Next.js + SSE streaming]
  C --> A[Agent loop<br/>/api/chat]
  A -->|tool calls| G[Groq · Llama 3.3 70B]
  A --> R[Hybrid retrieval]
  R -->|dense| V[(pgvector)]
  R -->|sparse| F[(Postgres FTS)]
  R --> RRF[Reciprocal Rank Fusion]
  A --> T[Tools: leave balance ·<br/>holidays · HR tickets]
  T --> P[(PostgreSQL)]
  E[Eval harness<br/>LLM-as-judge] --> A
  E --> P
  D[People Ops dashboard] --> P
  Q[Embedding service<br/>Supabase Edge Fn · gte-small] -.-> R
```

Read [ARCHITECTURE.md](ARCHITECTURE.md) for the design decisions and trade-offs.

## Stack

| Layer | Choice |
| --- | --- |
| Frontend + API | Next.js 14 (App Router), React 18, TypeScript, Tailwind CSS |
| LLM | Groq — Llama 3.3 70B (OpenAI-compatible API), native tool calling |
| Database | PostgreSQL + pgvector (Supabase in prod, Docker locally) |
| Embeddings | gte-small (384d) served by a Supabase Edge Function |
| Testing | Vitest unit tests + LLM-as-judge eval suite |
| CI/CD | GitHub Actions → Vercel; Docker image build validated in CI |

## Getting started

```bash
git clone https://github.com/ameyashinde07/hr-copilot.git
cd hr-copilot
npm install
cp .env.example .env        # add your GROQ_API_KEY

# start Postgres with pgvector
docker compose up -d db

npm run db:migrate          # schema + demo employees
npm run db:ingest           # chunk + embed the policy docs
npm run dev                 # http://localhost:3000
```

Without `EMBEDDINGS_URL` the assistant still works — retrieval falls back to full-text search (the knowledge page shows which documents have embeddings).

## Evaluation

```bash
npm run eval
```

Runs all 30 golden cases through the real pipeline and grades each answer with an LLM judge:

| Axis | Question it answers |
| --- | --- |
| Faithfulness | Is every claim supported by the retrieved policy text? |
| Relevance | Does the answer address the actual question? |
| Correctness | Does it match the reference answer? |

A case passes at ≥4/5 on all axes; the run fails below an 80% pass rate (`EVAL_PASS_THRESHOLD`). Results are persisted and shown on the dashboard. The suite includes adversarial cases — colleague-salary snooping, legal-advice requests, and questions about policies that don't exist — where the *correct* behaviour is refusing and escalating.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Dev server |
| `npm run db:migrate` | Apply SQL migrations (tracked in `schema_migrations`) |
| `npm run db:ingest` | Idempotent re-ingest of `data/hr-docs/` |
| `npm run eval` | LLM-as-judge evaluation with pass-rate gate |
| `npm test` / `npm run lint` / `npm run typecheck` | Quality checks (also run in CI) |

## Disclaimer

Helios Mobility GmbH is fictional; all policies, employees, and data are invented for this demo. Nothing here is legal or HR advice.
