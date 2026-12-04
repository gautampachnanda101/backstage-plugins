/** Shared size, time and concurrency limits (SPEC-02 §8). @public */
export const LIMITS = {
  recordBytes: 1_048_576,
  repoConfigBytes: 65_536,
  diagramSourceBytes: 262_144,
  diagramOutputBytes: 5_242_880,
  diagramsPerRecord: 50,
  renderTimeoutMs: 10_000,
  webhookBodyBytes: 1_048_576,
  prFiles: 20,
  listLimitDefault: 25,
  listLimitMax: 100,
  perHostConcurrency: 4,
} as const;
