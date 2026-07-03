import { describe, expect, it } from 'vitest';
import { extractCitations, stripUnknownMarkers } from '../citations';
import type { RetrievedChunk } from '../types';

const retrieved: RetrievedChunk[] = [
  {
    id: 1,
    documentSlug: 'vacation-leave-policy',
    documentTitle: 'Vacation & Annual Leave Policy',
    category: 'Leave',
    content: '',
    score: 1,
  },
  {
    id: 2,
    documentSlug: 'sick-leave-policy',
    documentTitle: 'Sick Leave & Incapacity Policy',
    category: 'Leave',
    content: '',
    score: 0.5,
  },
];

describe('extractCitations', () => {
  it('extracts slugs that map to retrieved documents', () => {
    const citations = extractCitations(
      'You get 30 days [vacation-leave-policy]. Sick notes from day 4 [sick-leave-policy].',
      retrieved,
    );
    expect(citations).toHaveLength(2);
    expect(citations[0]).toEqual({
      slug: 'vacation-leave-policy',
      title: 'Vacation & Annual Leave Policy',
    });
  });

  it('ignores hallucinated slugs and deduplicates repeats', () => {
    const citations = extractCitations(
      'See [vacation-leave-policy] and [vacation-leave-policy] and [made-up-doc].',
      retrieved,
    );
    expect(citations).toHaveLength(1);
  });

  it('returns empty for answers without markers', () => {
    expect(extractCitations('No citations here.', retrieved)).toEqual([]);
  });
});

describe('stripUnknownMarkers', () => {
  it('removes markers that do not correspond to retrieved documents', () => {
    const cleaned = stripUnknownMarkers('Rule one [made-up-doc]. Rule two [sick-leave-policy].', retrieved);
    expect(cleaned).not.toContain('made-up-doc');
    expect(cleaned).toContain('[sick-leave-policy]');
  });
});
