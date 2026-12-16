// Sequence-item scoring, shared by the real grader (main), the browser mock and the UI so they cannot disagree.
// `order[k]` is the ORIGINAL index (into item.steps, which are stored in the correct order) of the step the learner
// placed at position k. A perfect answer is [0, 1, 2, ...]. See AnswerPayload in pack.ts.

export function isPermutation(order: unknown, n: number): order is number[] {
  if (!Array.isArray(order) || order.length !== n) return false
  const seen = new Set<number>()
  for (const v of order) {
    if (!Number.isInteger(v) || v < 0 || v >= n || seen.has(v)) return false
    seen.add(v)
  }
  return true
}

/** Positions k whose step belongs to one longest run that is already in the correct relative order. */
export function inOrderPositions(order: number[]): Set<number> {
  const n = order.length
  const len = new Array<number>(n).fill(1)
  const prev = new Array<number>(n).fill(-1)
  let best = -1
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < i; j++) if (order[j] < order[i] && len[j] + 1 > len[i]) { len[i] = len[j] + 1; prev[i] = j }
    if (best < 0 || len[i] > len[best]) best = i
  }
  const out = new Set<number>()
  for (let i = best; i >= 0; i = prev[i]) out.add(i)
  return out
}

/** Fraction of steps that sit in a correct relative order (longest increasing subsequence / n). */
export function sequenceScore(n: number, order: number[]): number {
  if (n === 0 || !isPermutation(order, n)) return 0
  return inOrderPositions(order).size / n
}
