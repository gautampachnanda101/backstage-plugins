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
      /**
       * How long open decision pull requests may wait for a review (MET-SLA-1). `firstReviewHours` and `decisionDays`
       * apply to every kind; `byKind` and `byUnit` (by organisation unit id, and within it `byKind`) override them, the
       * most specific winning. Built in: ADR 48 hours and 14 days, RFC 72 hours and 30 days.
       */
      reviewSla?: {
        firstReviewHours?: number;
        decisionDays?: number;
        /** Leave Saturdays and Sundays out of every elapsed time. Default true. */
        excludeWeekends?: boolean;
        byKind?: {
          ADR?: { firstReviewHours?: number; decisionDays?: number };
          RFC?: { firstReviewHours?: number; decisionDays?: number };
        };
        byUnit?: {
          [unitId: string]: {
            firstReviewHours?: number;
            decisionDays?: number;
            byKind?: {
              ADR?: { firstReviewHours?: number; decisionDays?: number };
              RFC?: { firstReviewHours?: number; decisionDays?: number };
            };
          };
        };
      };
      /** When a record counts as not following its template (MET-CMP-1). */
      compliance?: {
        /** Completeness against the template, as a percent. Default 80. */
        minCompleteness?: number;
        /** Finding codes that make a record non-compliant at any completeness. */
        blockingFindings?: string[];
      };
      /** The impact index (MET-IMP-1, MET-IMP-2). The weights, with the defaults filled in, must add up to 100. */
      impact?: {
        weights?: {
          reach?: number;
          adoption?: number;
          implementation?: number;
          durability?: number;
          engagement?: number;
          timeliness?: number;
          reviewed?: number;
        };
        /** Things decided for plus records that refer to it, for full marks. Default 5. */
        reachCap?: number;
        /** Records that link to it, for full marks. Default 5. */
        adoptionCap?: number;
        /** Days accepted without being superseded, for full marks. Default 365. */
        durabilityDays?: number;
        /** People who took part, for full marks. Default 5. */
        engagementCap?: number;
      };
      /** Replaces the label or detail of a call to action, by finding code or SLA_AT_RISK, SLA_BREACHED, ORPHAN, UNIMPLEMENTED, BROKEN_LINK (MET-CMP-3). `{what}` in a detail is replaced by the specifics. */
      actions?: { [code: string]: { label?: string; detail?: string } };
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
