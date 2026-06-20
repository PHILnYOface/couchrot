// Derive a 0-10 score from a position within a sorted-by-rank list, anchored
// to the three buckets used at ranking time:
//   top third    → 6.7 - 10.0
//   middle third → 3.4 -  6.6
//   bottom third → 0.0 -  3.3
//
// Position is 1-based. Position 1 is the highest in the list.

export function rankToScore(position: number, total: number): number {
  if (total <= 0 || position < 1 || position > total) return 0;

  const third = total / 3;
  const topEnd = Math.ceil(third);
  const midEnd = Math.ceil(2 * third);

  let bucketMin: number;
  let bucketMax: number;
  let bucketStart: number;
  let bucketEnd: number;

  if (position <= topEnd) {
    bucketMin = 6.7;
    bucketMax = 10.0;
    bucketStart = 1;
    bucketEnd = topEnd;
  } else if (position <= midEnd) {
    bucketMin = 3.4;
    bucketMax = 6.6;
    bucketStart = topEnd + 1;
    bucketEnd = midEnd;
  } else {
    bucketMin = 0.0;
    bucketMax = 3.3;
    bucketStart = midEnd + 1;
    bucketEnd = total;
  }

  const slots = Math.max(1, bucketEnd - bucketStart);
  const offset = position - bucketStart;
  return bucketMax - ((bucketMax - bucketMin) * offset) / slots;
}

export function formatScore(score: number): string {
  return score.toFixed(1);
}

// Format "#10/12" with an optional "+N" tail for additional recommenders
// whose own positions aren't shown but who endorsed the same item.
export function formatPosition(
  pos: { position: number; total: number },
  extraRecommenders: number = 0,
): string {
  const base = `#${pos.position}/${pos.total}`;
  return extraRecommenders > 0 ? `${base}+${extraRecommenders}` : base;
}
