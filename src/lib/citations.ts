import type { Citation, RetrievedChunk } from './types';

/**
 * The model cites sources inline as [doc-slug]. Extract the slugs that map
 * to real retrieved documents and strip unknown markers rather than showing
 * hallucinated references.
 */
export function extractCitations(answer: string, retrieved: RetrievedChunk[]): Citation[] {
  const known = new Map<string, string>();
  for (const chunk of retrieved) {
    known.set(chunk.documentSlug, chunk.documentTitle);
  }

  const cited = new Set<string>();
  for (const match of answer.matchAll(/\[([a-z0-9-]+)\]/g)) {
    if (known.has(match[1])) {
      cited.add(match[1]);
    }
  }

  return [...cited].map((slug) => ({ slug, title: known.get(slug)! }));
}

/** Remove citation markers that do not correspond to a retrieved document. */
export function stripUnknownMarkers(answer: string, retrieved: RetrievedChunk[]): string {
  const known = new Set(retrieved.map((chunk) => chunk.documentSlug));
  return answer.replace(/\s?\[([a-z0-9-]+)\]/g, (full, slug: string) =>
    known.has(slug) ? full : '',
  );
}
