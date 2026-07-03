# Architecture & Design Decisions

This document explains *why* the system is built the way it is — the trade-offs matter more than the code.

## 1. The problem shape

An HR assistant has three failure modes that a plain chatbot can't avoid:

1. **Hallucinated policy.** An LLM will happily invent a vacation policy. Legally and practically unacceptable in HR.
2. **No access to personal data.** "How many vacation days do I have *left*?" needs a database, not a document.
3. **No accountability.** Some questions must reach a human (disputes, personal circumstances, missing policy).

The architecture maps one mechanism to each failure mode: **RAG with citations** for (1), **tool calling** for (2), **ticket escalation** for (3).

## 2. Retrieval: hybrid, with graceful degradation

```
query ──> embed (gte-small, 384d) ──> pgvector cosine top-20 ─┐
     └──> websearch_to_tsquery ──> Postgres FTS top-20 ───────┤──> RRF ──> top-6
```

**Why hybrid?** Dense vectors capture paraphrase ("doctor's note" ≈ "medical certificate", including cross-lingual German/English matches), but miss exact terms the embedding model never learned («Entgeltfortzahlung», "AU", "§ 622 BGB"). Full-text search has the opposite profile. HR questions are full of German legal jargon, so both are needed.

**Why Reciprocal Rank Fusion?** Vector distances and `ts_rank_cd` scores live on incomparable scales; normalising them is fragile. RRF only uses *ranks*: `score(d) = Σ 1/(k + rank)`, k=50. A chunk found by both retrievers reliably outranks a chunk that is #1 in only one list. Fusion happens in TypeScript (not SQL) so it's unit-testable in isolation.

**Why chunk by headings?** Policy documents have strong section structure. Splitting at h2/h3 keeps one rule per chunk; each chunk is prefixed with `Document Title — Section` so the retrieved text is self-describing to the model. Oversized sections split at paragraph boundaries with 200-char overlap.

**Graceful degradation:** embeddings come from a separate service (see §5). If it's down or unconfigured, retrieval silently becomes FTS-only — worse recall, but the product keeps working. The knowledge page surfaces which documents have embeddings.

## 3. The agent loop

`/api/chat` runs a bounded tool-calling loop (max 4 rounds) against Groq's Llama 3.3 70B:

- `search_hr_knowledge` — the model *must* retrieve before answering policy questions (enforced by the system prompt; measured by the faithfulness evals).
- `get_leave_balance` — per-employee lookup; the demo uses a persona selector instead of auth.
- `get_public_holidays` — computed in code (Gaussian Easter algorithm + RLP fixed dates) rather than stored, because holiday math is deterministic and testable.
- `create_hr_ticket` — the escape hatch. The prompt instructs the model to escalate rather than improvise whenever the knowledge base has no answer or a human decision is needed.

**Bounded rounds** keep worst-case latency and token spend predictable; the final round forces a text answer by withholding tools.

**Streaming:** the route emits typed SSE events (`tool`, `token`, `citations`, `done`) from a single pass — tool-call deltas are accumulated while content tokens stream straight through, so users see both the "Searching HR knowledge base…" status and the answer as it's generated.

## 4. Citations as a trust contract

The model is told to cite sources as `[doc-slug]`, but model output is never trusted:

- markers that don't match a *retrieved* document are stripped server-side,
- surviving markers become links into the knowledge base page,
- the citations persisted per message power the "most cited policies" dashboard panel.

So a citation in the UI means: this document was really retrieved in this conversation turn.

## 5. Embeddings as a separate service

The embedding model (gte-small) runs in a Supabase Edge Function, not in the Next.js process. Reasons:

- keeps model weights out of the serverless bundle (fast cold starts, no size-limit games),
- ingestion script and app share one embedding implementation — no train/serve skew,
- swapping the model is a one-file change behind a stable HTTP contract.

Trade-off: an extra network hop per query and a new failure domain — accepted because of the FTS fallback.

## 6. Evaluation: "how well does it work, and why?"

`npm run eval` runs a 30-case golden dataset through the *real* pipeline (retrieval + agent + tools), then an LLM judge grades each answer 1–5 on:

- **faithfulness** — claims grounded in the retrieved excerpts (the judge sees the same excerpts the agent saw),
- **relevance** — the actual question was addressed,
- **correctness** — consistency with a hand-written reference answer.

Design choices worth defending:

- **Adversarial cases are first-class.** Colleague-salary questions, legal-advice bait, and nonexistent policies are in the dataset; the *correct* answer is a refusal or escalation. A system that never says "I don't know" fails these.
- **Pass/fail per case (≥4/5 on all axes) + pass-rate gate (80%)** turns quality into a CI signal — the evals workflow fails the build on regression.
- **Runs are persisted** (`eval_runs`/`eval_results`) and charted on the dashboard, so quality over time is visible to non-engineers.
- **Known limitation:** the judge shares a model family with the agent, which risks self-preference bias. Mitigations: judge sees the reference answer and retrieved context, temperature 0, and the golden set is small enough to spot-check by hand. With budget, a stronger third-party judge model would replace it.

## 7. Data model

Nine tables in four groups: knowledge (`documents`, `chunks` with `vector(384)` + generated `tsvector` columns), conversations (`conversations`, `messages` incl. citations/latency/feedback), HR operations (`employees`, `tickets`), and quality (`eval_runs`, `eval_results`). Migrations are plain SQL files applied by a small tracked runner (`schema_migrations`) — no ORM, queries stay visible and explainable.

## 8. What I'd build next

- Real authentication (SSO) replacing the demo persona selector, with per-role knowledge visibility.
- Conversation-level memory summarisation beyond the 12-message window.
- Retrieval telemetry (per-query recall sampling) to tune RRF weights with data instead of defaults.
- German full-text dictionary alongside English for `tsvector` (currently English-only, carried by the embeddings for German queries).
- Slack/Teams channel on top of the same agent API.
