export interface Config {
  /** Settings of the decision-records plugins. */
  decisionRecords?: {
    search?: {
      /** How often the decision records are added to the search index, in Backstage's schedule format (default: every 30 minutes). */
      schedule?: unknown;
    };
  };
}
