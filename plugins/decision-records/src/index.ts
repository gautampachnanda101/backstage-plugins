/**
 * Frontend for the decision-records plugin: browse ADRs and RFCs, health and adoption dashboards.
 *
 * @packageDocumentation
 */
export { decisionRecordsPlugin as default } from './plugin';
export { decisionRecordsApiRef } from './api/DecisionRecordsClient';
export type {
  DecisionRecordsApi,
  RecordRef,
  PagedQuery,
} from './api/DecisionRecordsClient';
export type {
  StatusCategory,
  Kpis,
  AdoptionRow,
  Dashboard,
  Adoption,
  HealthCheck,
  Health,
  HealthPage,
  OrgUnit,
  FindingText,
  Findings,
  Scoring,
  ScoringItem,
  About,
  RepositoryFacts,
  ScmUsage,
  RecordBody,
  PublishChoice,
  PublishOrg,
  PublishPublisher,
  PublishResult,
  PublishState,
  PublishTargets,
  Page,
  Named,
  EngagementRow,
  PullRequestDetail,
  RecordEngagement,
  Contributor,
  Action,
  SlaStatus,
  SlaItem,
  SlaPage,
  NonCompliantRecord,
  CompliancePage,
  Relation,
  LinkRow,
  Neighbour,
  AttentionKind,
  AttentionPage,
  AttentionRank,
  AttentionReason,
  AttentionRow,
  ImpactRow,
  SavedQuery,
  SavedSearch,
  SavedSearchInput,
} from './api/types';
export {
  decisionRecordsLegacyPlugin,
  DecisionsPage,
  EntityDecisionContent,
  EntityDecisionCard,
  EntityDecisionsCard,
  OpenProposalsHomeWidget,
  DecisionHealthHomeWidget,
  DecisionSearchResultListItem,
  DecisionSearchFacets,
} from './legacy';
export { isDecisionRecord, isDecidable } from './loaders';
