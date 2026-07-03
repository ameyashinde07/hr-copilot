import 'dotenv/config';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import postgres from 'postgres';
import { chunkMarkdown } from '../src/lib/chunk';

const DOCS_DIR = join(process.cwd(), 'data', 'hr-docs');
const EMBED_BATCH_SIZE = 16;

interface DocMeta {
  slug: string;
  title: string;
  category: string;
  body: string;
}

/** Parse the minimal front matter (title/category) used by the policy docs. */
function parseDoc(filename: string, raw: string): DocMeta {
  const slug = filename.replace(/\.md$/, '');
  const match = /^---\n([\s\S]*?)\n---\n?/.exec(raw);
  let title = slug;
  let category = 'General';
  let body = raw;

  if (match) {
    body = raw.slice(match[0].length);
    for (const line of match[1].split('\n')) {
      const [key, ...rest] = line.split(':');
      const value = rest.join(':').trim();
      if (key.trim() === 'title') title = value;
      if (key.trim() === 'category') category = value;
    }
  }
  return { slug, title, category, body: body.trim() };
}

async function embedBatch(texts: string[]): Promise<(number[] | null)[]> {
  const url = process.env.EMBEDDINGS_URL;
  if (!url) return texts.map(() => null);

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(process.env.EMBEDDINGS_API_KEY
        ? { Authorization: `Bearer ${process.env.EMBEDDINGS_API_KEY}` }
        : {}),
    },
    body: JSON.stringify({ texts }),
  });
  if (!response.ok) {
    throw new Error(`embeddings service returned ${response.status}: ${await response.text()}`);
  }
  const data = (await response.json()) as { embeddings: number[][] };
  return data.embeddings;
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  const sql = postgres(url, {
    max: 1,
    prepare: false,
    ssl: url.includes('localhost') || url.includes('127.0.0.1') ? undefined : 'require',
  });

  if (!process.env.EMBEDDINGS_URL) {
    console.warn('EMBEDDINGS_URL not set — chunks will be ingested without embeddings (full-text search only).');
  }

  const files = readdirSync(DOCS_DIR).filter((file) => file.endsWith('.md')).sort();
  console.log(`ingesting ${files.length} documents`);

  for (const file of files) {
    const doc = parseDoc(file, readFileSync(join(DOCS_DIR, file), 'utf8'));
    const chunks = chunkMarkdown(doc.body, doc.title);

    const [{ id: documentId }] = await sql`
      insert into documents (slug, title, category, content_md)
      values (${doc.slug}, ${doc.title}, ${doc.category}, ${doc.body})
      on conflict (slug) do update set
        title = excluded.title,
        category = excluded.category,
        content_md = excluded.content_md,
        version = documents.version + 1,
        updated_at = now()
      returning id
    `;

    // Re-ingest is idempotent: replace this document's chunks wholesale.
    await sql`delete from chunks where document_id = ${documentId}`;

    for (let start = 0; start < chunks.length; start += EMBED_BATCH_SIZE) {
      const batch = chunks.slice(start, start + EMBED_BATCH_SIZE);
      const embeddings = await embedBatch(batch.map((chunk) => chunk.content));

      for (let i = 0; i < batch.length; i += 1) {
        const chunk = batch[i];
        const embedding = embeddings[i] ? JSON.stringify(embeddings[i]) : null;
        await sql`
          insert into chunks (document_id, chunk_index, content, token_count, embedding)
          values (${documentId}, ${chunk.index}, ${chunk.content}, ${chunk.tokenEstimate}, ${embedding}::vector)
        `;
      }
    }

    console.log(`  ${doc.slug}: ${chunks.length} chunks`);
  }

  await sql.end();
  console.log('ingestion complete');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
