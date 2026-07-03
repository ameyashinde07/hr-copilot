import { describe, expect, it } from 'vitest';
import { chunkMarkdown, estimateTokens } from '../chunk';

const doc = `Intro paragraph before any heading.

## Entitlement

All employees receive 30 days.

## Carryover

${'Long paragraph about carryover rules. '.repeat(80)}

${'Another long paragraph with more details. '.repeat(80)}
`;

describe('chunkMarkdown', () => {
  it('splits at headings and prefixes chunks with the document title', () => {
    const chunks = chunkMarkdown(doc, 'Vacation Policy');
    expect(chunks.length).toBeGreaterThanOrEqual(3);
    expect(chunks[0].content).toContain('Vacation Policy');
    expect(chunks[0].content).toContain('Intro paragraph');
  });

  it('includes the section heading in chunk content for self-describing retrieval', () => {
    const chunks = chunkMarkdown(doc, 'Vacation Policy');
    const entitlement = chunks.find((chunk) => chunk.heading === 'Entitlement');
    expect(entitlement).toBeDefined();
    expect(entitlement!.content).toContain('Vacation Policy — Entitlement');
    expect(entitlement!.content).toContain('30 days');
  });

  it('splits oversized sections into multiple chunks under the size limit', () => {
    const chunks = chunkMarkdown(doc, 'Vacation Policy');
    const carryover = chunks.filter((chunk) => chunk.heading === 'Carryover');
    expect(carryover.length).toBeGreaterThan(1);
    for (const chunk of carryover) {
      expect(chunk.content.length).toBeLessThan(2000);
    }
  });

  it('assigns sequential chunk indexes', () => {
    const chunks = chunkMarkdown(doc, 'Vacation Policy');
    expect(chunks.map((chunk) => chunk.index)).toEqual(chunks.map((_, i) => i));
  });

  it('returns no chunks for an empty document', () => {
    expect(chunkMarkdown('', 'Empty')).toEqual([]);
  });
});

describe('estimateTokens', () => {
  it('estimates roughly one token per four characters', () => {
    expect(estimateTokens('a'.repeat(400))).toBe(100);
  });
});
