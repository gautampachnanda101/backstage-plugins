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
  ScmUsage,
  RecordBody,
} from './api/types';
