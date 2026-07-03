import { describe, expect, it } from 'vitest';
import { reciprocalRankFusion } from '../fuse';

const list = (...keys: string[]) => keys.map((key) => ({ key, item: key }));

describe('reciprocalRankFusion', () => {
  it('ranks items appearing in both lists above single-list items', () => {
    const fused = reciprocalRankFusion([list('a', 'b', 'c'), list('d', 'b', 'e')]);
    expect(fused[0].item).toBe('b');
  });

  it('respects rank order within a single list', () => {
    const fused = reciprocalRankFusion([list('a', 'b', 'c')]);
    expect(fused.map((entry) => entry.item)).toEqual(['a', 'b', 'c']);
  });

  it('applies list weights', () => {
    const fused = reciprocalRankFusion([list('a'), list('b')], { weights: [1, 3] });
    expect(fused[0].item).toBe('b');
  });

  it('deduplicates items by key and accumulates their scores', () => {
    const fused = reciprocalRankFusion([list('a', 'b'), list('a', 'b')]);
    expect(fused).toHaveLength(2);
  });

  it('handles empty input', () => {
    expect(reciprocalRankFusion([])).toEqual([]);
    expect(reciprocalRankFusion([[], []])).toEqual([]);
  });
});
