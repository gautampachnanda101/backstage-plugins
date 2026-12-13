export interface Config {
  /** Settings of the decision-records plugins. */
  decisionRecords?: {
    search?: {
      /** How often the decision records are added to the search index, in Backstage's schedule format (default: every 10 minutes, first run 3 seconds after start). */
      schedule?: unknown;
      /** A start-up run that indexes no records is repeated, so a new app does not wait a whole period. */
      retryWhenEmpty?: {
        /** How many more runs to make (default 10; 0 turns it off). */
        attempts?: number;
        /** Seconds between those runs (default 30). */
        intervalSeconds?: number;
      };
    };
  };
}
