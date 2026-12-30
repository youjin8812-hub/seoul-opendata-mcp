/** SOM v3. Diversity is a deduction, never a bonus. */
export const RELEVANCE_WEIGHTS = {
  meaning: 35,
  purpose: 15,
  granularity: 10,
  policy: 10,
} as const;
export const DUPLICATION_MAX = 8;
export const QUALITY_WEIGHTS = {
  formatAvailability: 10,
  updateCycle: 7,
  recency: 8,
  metadata: 5,
} as const;
export const RELEVANCE_MAX = Object.values(RELEVANCE_WEIGHTS).reduce((a, b) => a + b, 0);
export const QUALITY_MAX = Object.values(QUALITY_WEIGHTS).reduce((a, b) => a + b, 0);
