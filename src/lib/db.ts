import postgres from 'postgres';

declare global {
  // eslint-disable-next-line no-var
  var __sql: ReturnType<typeof postgres> | undefined;
}

function createClient() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error('DATABASE_URL is not set');
  }
  return postgres(url, {
    // The Supabase transaction pooler does not support prepared statements.
    prepare: false,
    max: 4,
    idle_timeout: 20,
    connect_timeout: 15,
    ssl: url.includes('localhost') || url.includes('127.0.0.1') ? undefined : 'require',
  });
}

// Reuse the connection pool across hot reloads and serverless invocations.
export const sql = globalThis.__sql ?? createClient();
if (process.env.NODE_ENV !== 'production') {
  globalThis.__sql = sql;
}
