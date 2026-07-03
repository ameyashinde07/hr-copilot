import { sql } from './db';
import { embedOne } from './embeddings';
import { reciprocalRankFusion } from './fuse';
import type { RetrievedChunk } from './types';

interface ChunkRow {
  id: number;
  document_slug: string;
  document_title: string;
  category: string;
  content: string;
}

const CANDIDATES_PER_LIST = 20;

async function vectorSearch(embedding: number[]): Promise<ChunkRow[]> {
  const vector = JSON.stringify(embedding);
  return sql<ChunkRow[]>`
    select c.id, d.slug as document_slug, d.title as document_title, d.category, c.content
    from chunks c
    join documents d on d.id = c.document_id
    where c.embedding is not null
    order by c.embedding <=> ${vector}::vector
    limit ${CANDIDATES_PER_LIST}
  `;
}

async function fullTextSearch(query: string): Promise<ChunkRow[]> {
  return sql<ChunkRow[]>`
    select c.id, d.slug as document_slug, d.title as document_title, d.category, c.content
    from chunks c
    join documents d on d.id = c.document_id
    where c.tsv @@ websearch_to_tsquery('english', ${query})
    order by ts_rank_cd(c.tsv, websearch_to_tsquery('english', ${query})) desc
    limit ${CANDIDATES_PER_LIST}
  `;
}

/**
 * Hybrid retrieval: dense (pgvector cosine) and sparse (Postgres full-text)
 * candidates merged with Reciprocal Rank Fusion. Falls back to full-text
 * only when the embedding service is unavailable.
 */
export async function searchKnowledgeBase(query: string, topK = 6): Promise<RetrievedChunk[]> {
  const embedding = await embedOne(query);

  const [dense, sparse] = await Promise.all([
    embedding ? vectorSearch(embedding) : Promise.resolve([] as ChunkRow[]),
    fullTextSearch(query),
  ]);

  const fused = reciprocalRankFusion<ChunkRow>([
    dense.map((row) => ({ key: row.id, item: row })),
    sparse.map((row) => ({ key: row.id, item: row })),
  ]);

  return fused.slice(0, topK).map(({ item, score }) => ({
    id: item.id,
    documentSlug: item.document_slug,
    documentTitle: item.document_title,
    category: item.category,
    content: item.content,
    score,
  }));
}
