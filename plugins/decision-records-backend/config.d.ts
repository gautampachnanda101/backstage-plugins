export interface Config {
  decisionRecords?: {
    /**
     * Text for the findings the parser reports, by code. Each entry may set a label, an explanation and a fix;
     * a code that is not built in is added.
     */
    findings?: {
      [code: string]: { label?: string; explanation?: string; fix?: string };
    };
    metrics?: {
      /** Days without activity before an open proposal counts as stale. Default 30. */
      staleProposalDays?: number;
      /** Seconds a computed metrics result is reused. Default 60. */
      cacheSeconds?: number;
      /** Points a failed check takes off a record's 100. Each is 0 to 100; absent keys use the defaults (SPEC-09). */
      weights?: {
        incompleteSections?: number;
        staleOpen?: number;
        reviewOverdue?: number;
        missingOwner?: number;
        brokenLink?: number;
        supersededWithoutSuccessor?: number;
        numberingIssue?: number;
        parseError?: number;
        noDecisionFor?: number;
        mergedWithoutReview?: number;
        publishFailed?: number;
        diagramNoAlt?: number;
        unknownStatusOrLifecycle?: number;
      };
    };
  };
}
