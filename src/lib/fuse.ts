export interface RankedItem<T> {
  key: string | number;
  item: T;
}

/**
 * Reciprocal Rank Fusion. Merges any number of ranked result lists into a
 * single ranking: score(d) = sum over lists of weight / (k + rank(d)).
 *
 * k dampens the influence of top ranks so that an item appearing in several
 * lists beats an item that is #1 in only one of them. k=50 follows the
 * original RRF paper's recommendation.
 */
export function reciprocalRankFusion<T>(
  lists: RankedItem<T>[][],
  options: { k?: number; weights?: number[] } = {},
): { item: T; score: number }[] {
  const k = options.k ?? 50;
  const scores = new Map<string | number, { item: T; score: number }>();

  lists.forEach((list, listIndex) => {
    const weight = options.weights?.[listIndex] ?? 1;
    list.forEach((entry, rank) => {
      const existing = scores.get(entry.key);
      const increment = weight / (k + rank + 1);
      if (existing) {
        existing.score += increment;
      } else {
        scores.set(entry.key, { item: entry.item, score: increment });
      }
    });
  });

  return [...scores.values()].sort((a, b) => b.score - a.score);
}
