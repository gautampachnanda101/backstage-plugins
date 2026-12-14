export interface Config {
  decisionRecords?: {
    /**
     * Text for the findings the parser reports, by code. Each entry may set a label, an explanation and a fix;
     * a code that is not built in is added.
     */
    findings?: {
      [code: string]: { label?: string; explanation?: string; fix?: string };
    };
    /**
     * How a table on the Decisions pages starts, by table id (for example `impact`, `links`, `review-waits`). `defaultSort`
     * sorts it by a column until the reader sorts it; `hide` leaves columns out. The first column is always shown. Ids are
     * lower-case letters, digits and hyphens. An id or column the page does not have is ignored (MET-TBL-1).
     */
    tables?: {
      [table: string]: {
        defaultSort?: { column: string; descending?: boolean };
        hide?: string[];
      };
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
      /** The "fix these first" lists of ADRs, RFCs, components and services (MET-ATT-1 to MET-ATT-8). Every key is optional. */
      attention?: {
        /** The ranking used when a request names none: `checks` (default), `score` or `rules`. */
        rank?: 'checks' | 'score' | 'rules';
        /** What each failing repository check takes off a component's score of 100, from 0 to 100. */
        weights?: {
          /** The latest build on the default branch failed. Default 30. */
          ciFailing?: number;
          /** The median time to a first review is over the limit. Default 20. */
          slowFirstReview?: number;
          /** Too many merges had no review. Default 15. */
          mergedWithoutReview?: number;
          /** Too few people made half the commits. Default 15. */
          lowBusFactor?: number;
          /** More stale branches than allowed. Default 10. */
          staleBranches?: number;
          /** The last release is too old. Default 10. */
          noRecentRelease?: number;
        };
        thresholds?: {
          /** Hours to a first review, at the median. Default 24. */
          reviewSlaHours?: number;
          /** Percent of merges without a review. Default 20. */
          maxMergedWithoutReviewPercent?: number;
          /** The fewest people who made half the commits. Default 2. */
          minBusFactor?: number;
          /** Stale branches allowed. Default 0. */
          maxStaleBranches?: number;
          /** Days since the last release. Default 180. */
          maxDaysSinceRelease?: number;
        };
        /**
         * The order of the rules of `rank=rules`, per kind. A record kind takes health check names (for example
         * `review-overdue`, `stale-open`, `completeness`), a component or service takes the repository check names
         * (`ciFailing`, `slowFirstReview`, `mergedWithoutReview`, `lowBusFactor`, `staleBranches`, `noRecentRelease`).
         */
        rules?: {
          adr?: string[];
          rfc?: string[];
          component?: string[];
          service?: string[];
        };
        /** Replaces the name or the sentence of a repository check, by check name (MET-TXT-1). */
        checks?: {
          [check: string]: { label?: string; detail?: string };
        };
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
        /**
         * Replaces the name or the sentence of an impact factor, by factor name. `detail` may use {things}, {referrers},
         * {people}, {days}, {limit} and {cap}. The factors that are met or not (`implementation`, `timeliness`, `reviewed`) also
         * take `detailNotMet`. The built-in wording is used for anything not set (MET-TXT-1).
         */
        factors?: {
          [factor in
            | 'reach'
            | 'adoption'
            | 'implementation'
            | 'durability'
            | 'engagement'
            | 'timeliness'
            | 'reviewed']?: {
            label?: string;
            detail?: string;
            detailNotMet?: string;
          };
        };
      };
      /**
       * Replaces the name or the sentence of a health check, by check name (`completeness`, `stale-open`, `review-overdue`,
       * `missing-owner`, `broken-links`, `superseded-without-successor`, `numbering`, `parse-error`, `no-decision-for`,
       * `merged-without-review`, `publish-failed`, `diagram-alt`, `unknown-status`). `detail` may use {percent}, {days}, {date}, {count} and
       * {number}, as the check offers (MET-TXT-1).
       */
      checks?: {
        [check: string]: { label?: string; detail?: string };
      };
      /** Replaces a paragraph of the Quality page: `compliance` (may use {minCompleteness}), `sla`, `links` or `impact` (MET-TXT-3). */
      pages?: {
        compliance?: string;
        sla?: string;
        links?: string;
        impact?: string;
        /** the caution under a before and after comparison on a record page (MET-BA-3) */
        beforeAfter?: string;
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
