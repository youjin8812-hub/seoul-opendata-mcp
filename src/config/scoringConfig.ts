/** SOM v2. All components are bounded. No post-score bonuses or cohort normalization. */
export const RELEVANCE_WEIGHTS = {
  topic: 50,
  titlePrecision: 10,
  conditions: 10,
} as const;
export const QUALITY_WEIGHTS = {
  formatAvailability: 10,
  updateCycle: 7,
  recency: 8,
  metadata: 5,
} as const;
export const RELEVANCE_MAX = Object.values(RELEVANCE_WEIGHTS).reduce((a,b) => a+b, 0);
export const QUALITY_MAX = Object.values(QUALITY_WEIGHTS).reduce((a,b) => a+b, 0);
