create extension if not exists vector;

create table if not exists documents (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  category text not null,
  content_md text not null,
  version int not null default 1,
  updated_at timestamptz not null default now()
);

create table if not exists chunks (
  id bigint generated always as identity primary key,
  document_id uuid not null references documents(id) on delete cascade,
  chunk_index int not null,
  content text not null,
  token_count int not null,
  embedding vector(384),
  tsv tsvector generated always as (to_tsvector('english', content)) stored
);

create index if not exists chunks_tsv_idx on chunks using gin (tsv);
create index if not exists chunks_embedding_idx on chunks
  using hnsw (embedding vector_cosine_ops);

create table if not exists conversations (
  id uuid primary key default gen_random_uuid(),
  channel text not null default 'web',
  created_at timestamptz not null default now()
);

create table if not exists messages (
  id bigint generated always as identity primary key,
  conversation_id uuid not null references conversations(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  citations jsonb,
  tools_used jsonb,
  latency_ms int,
  feedback smallint check (feedback in (-1, 1)),
  created_at timestamptz not null default now()
);

create index if not exists messages_conversation_idx on messages (conversation_id, created_at);

create table if not exists employees (
  id bigint generated always as identity primary key,
  employee_code text not null unique,
  name text not null,
  department text not null,
  location text not null,
  hire_date date not null,
  annual_leave_days numeric(4,1) not null default 30,
  leave_taken numeric(4,1) not null default 0,
  sick_days_taken numeric(4,1) not null default 0
);

create table if not exists tickets (
  id bigint generated always as identity primary key,
  conversation_id uuid references conversations(id) on delete set null,
  category text not null,
  summary text not null,
  status text not null default 'open' check (status in ('open', 'in_progress', 'resolved')),
  created_at timestamptz not null default now()
);

create table if not exists eval_runs (
  id bigint generated always as identity primary key,
  git_sha text,
  model text not null,
  dataset text not null,
  pass_rate numeric(5,2),
  avg_faithfulness numeric(4,2),
  avg_relevance numeric(4,2),
  avg_correctness numeric(4,2),
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

create table if not exists eval_results (
  id bigint generated always as identity primary key,
  run_id bigint not null references eval_runs(id) on delete cascade,
  question text not null,
  expected text not null,
  answer text not null,
  faithfulness int,
  relevance int,
  correctness int,
  passed boolean not null default false,
  judge_rationale text,
  latency_ms int
);
