/**
 * Embedding microservice as a Supabase Edge Function.
 *
 * Runs the gte-small sentence-embedding model (384 dimensions) built into
 * the Supabase edge runtime, so neither the Next.js app nor the ingestion
 * script has to ship model weights. Deployed with:
 *
 *   supabase functions deploy embed
 */
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-nocheck — Deno/edge runtime globals are not visible to the Node toolchain.

const session = new Supabase.ai.Session('gte-small');

Deno.serve(async (request: Request) => {
  if (request.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'POST only' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  let texts: string[];
  try {
    const body = await request.json();
    texts = body.texts;
    if (!Array.isArray(texts) || texts.length === 0 || texts.length > 32) {
      throw new Error('texts must be a non-empty array of at most 32 strings');
    }
  } catch (error) {
    return new Response(JSON.stringify({ error: String(error) }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const embeddings: number[][] = [];
  for (const text of texts) {
    const embedding = await session.run(text, { mean_pool: true, normalize: true });
    embeddings.push(Array.from(embedding));
  }

  return new Response(JSON.stringify({ embeddings }), {
    headers: { 'Content-Type': 'application/json' },
  });
});
