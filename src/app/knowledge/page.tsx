import { Nav } from '@/components/Nav';
import { sql } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default async function KnowledgePage() {
  const documents = await sql`
    select d.slug, d.title, d.category, d.version,
           to_char(d.updated_at, 'DD Mon YYYY') as updated,
           count(c.id)::int as chunk_count,
           count(c.embedding)::int as embedded_count
    from documents d
    left join chunks c on c.document_id = d.id
    group by d.id
    order by d.category, d.title
  `;

  return (
    <>
      <Nav />
      <main className="mx-auto max-w-6xl px-4 py-10">
        <h1 className="text-2xl font-semibold uppercase tracking-wide">Knowledge Base</h1>
        <p className="mt-1 text-sm text-muted">
          Policy documents the assistant grounds its answers in. Ingested with
          heading-aware chunking; re-runs are idempotent (
          <code className="rounded bg-paper px-1">npm run db:ingest</code>).
        </p>

        {documents.length === 0 ? (
          <p className="mt-16 text-center text-sm text-muted">
            Nothing ingested yet — run the ingestion script first.
          </p>
        ) : (
          <table className="mt-8 w-full text-left text-sm">
            <thead className="text-xs uppercase tracking-widest text-muted">
              <tr>
                <th className="pb-3">Document</th>
                <th className="pb-3">Category</th>
                <th className="pb-3">Chunks</th>
                <th className="pb-3">Embedded</th>
                <th className="pb-3">Version</th>
                <th className="pb-3">Updated</th>
              </tr>
            </thead>
            <tbody>
              {documents.map((doc) => (
                <tr key={doc.slug as string} id={doc.slug as string} className="border-t border-ink/5">
                  <td className="py-3 font-medium">{doc.title as string}</td>
                  <td className="py-3">
                    <span className="rounded-full bg-paper px-2.5 py-0.5 text-xs text-muted">
                      {doc.category as string}
                    </span>
                  </td>
                  <td className="py-3">{String(doc.chunk_count)}</td>
                  <td className="py-3">
                    {doc.embedded_count === doc.chunk_count ? (
                      <span className="text-emerald-600">✓ {String(doc.embedded_count)}</span>
                    ) : (
                      <span className="text-accent">{String(doc.embedded_count)} (FTS fallback)</span>
                    )}
                  </td>
                  <td className="py-3 text-muted">v{String(doc.version)}</td>
                  <td className="py-3 text-muted">{doc.updated as string}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </main>
    </>
  );
}
