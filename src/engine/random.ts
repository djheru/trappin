// Seeded random numbers (the "mulberry32" method).
// The same starting state always gives the same sequence. This lets the
// server replay a game and lets the tests give the same result every run.

export interface RandomResult {
  /** A number from 0 (included) to 1 (not included). */
  value: number;
  /** The state to use for the next call. */
  state: number;
}

export function nextRandom(state: number): RandomResult {
  const next = (state + 0x6d2b79f5) >>> 0;
  let mixed = Math.imul(next ^ (next >>> 15), next | 1);
  mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
  const value = ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  return { value, state: next };
}
