import postgres from 'postgres';

type Sql = ReturnType<typeof postgres>;

declare global {
  // eslint-disable-next-line no-var
  var __sql: Sql | undefined;
}

function createClient(): Sql {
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

// Cache the pool on globalThis so dev hot reloads and warm serverless
// invocations reuse connections instead of exhausting the pooler.
function getClient(): Sql {
  if (!globalThis.__sql) {
    globalThis.__sql = createClient();
  }
  return globalThis.__sql;
}

/**
 * Lazy proxy around the postgres client: the pool is created on first query
 * rather than at import time, so `next build` can collect page data without
 * a database being configured.
 */
export const sql: Sql = new Proxy((() => {}) as unknown as Sql, {
  apply: (_target, _thisArg, args) =>
    (getClient() as unknown as (...params: unknown[]) => unknown)(...args),
  get: (_target, prop) => (getClient() as never)[prop],
}) as Sql;
