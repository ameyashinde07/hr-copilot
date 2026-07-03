/**
 * Query/document embeddings are produced by a small Supabase Edge Function
 * running the gte-small model (384 dimensions). Keeping the model out of the
 * Next.js bundle keeps serverless cold starts fast; if the service is not
 * configured or unreachable we degrade gracefully to full-text search.
 */
export const EMBEDDING_DIMENSIONS = 384;

export async function embed(texts: string[]): Promise<number[][] | null> {
  const url = process.env.EMBEDDINGS_URL;
  if (!url) return null;

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(process.env.EMBEDDINGS_API_KEY
          ? { Authorization: `Bearer ${process.env.EMBEDDINGS_API_KEY}` }
          : {}),
      },
      body: JSON.stringify({ texts }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) {
      console.error(`embeddings service returned ${response.status}`);
      return null;
    }
    const data = (await response.json()) as { embeddings: number[][] };
    return data.embeddings;
  } catch (error) {
    console.error('embeddings service unreachable', error);
    return null;
  }
}

export async function embedOne(text: string): Promise<number[] | null> {
  const result = await embed([text]);
  return result?.[0] ?? null;
}
