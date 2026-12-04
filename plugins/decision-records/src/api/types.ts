import type { HostUsage } from '@gautampachnanda101/plugin-decision-records-common';

/** API response shape: StatusCategory. @public */
export type StatusCategory =
  | 'open'
  | 'accepted'
  | 'rejected'
  | 'retired'
  | 'superseded';

/** API response shape: Kpis. @public */
export interface Kpis {
  records: number;
  averageHealth: number | null;
  openProposals: number;
  staleProposals: number;
  mergedWithoutReview: number;
  medianDaysToDecision: number | null;
  componentsOwned: number;
  componentsWithAdr: number;
  coverage: number | null;
  rfcToAdr: number | null;
}

/** API response shape: AdoptionRow. @public */
export interface AdoptionRow {
  unit: string;
  records: number;
  coverage: number | null;
  medianDaysToDecision: number | null;
  commentsPerRecord: number | null;
  mergedWithoutReview: number;
  averageHealth: number | null;
}

/** API response shape: Dashboard. @public */
export interface Dashboard {
  unit: string;
  kpis: Kpis;
  statusByCategory: Partial<Record<StatusCategory, number>>;
  monthly: Array<{ month: string; adr: number; rfc: number }>;
  git: { openPrs: number; reviewComments: number };
  issues: Record<string, number>;
  children: AdoptionRow[];
}

/** API response shape: Adoption. @public */
export interface Adoption {
  unit: string;
  kpis: Kpis;
  rows: AdoptionRow[];
  templateMix: Record<string, number>;
  lifecycleMix: Record<string, number>;
  matrix: Array<{ from: string; to: string; count: number }>;
}

/** API response shape: HealthCheck. @public */
export interface HealthCheck {
  id: string;
  label: string;
  passed: boolean;
  deduction: number;
  detail: string;
}

/** API response shape: Health. @public */
export interface Health {
  score: number;
  checks: HealthCheck[];
}

/** API response shape: HealthPage. @public */
export interface HealthPage {
  unit: string;
  total: number;
  items: Array<{
    ref: string;
    kind: string;
    title: string;
    unit?: string;
    health: Health;
  }>;
  nextCursor?: string;
}

/** API response shape: OrgUnit. @public */
export interface OrgUnit {
  id: string;
  name: string;
  type: 'org' | 'sub-org' | 'team';
  parentId?: string;
  source?: 'config' | 'db';
}

/** API response shape: RecordBody. @public */
export interface RecordBody {
  markdown: string;
  viewUrl?: string;
  editUrl?: string;
}

/** How a finding code is described to people; set by configuration on the server. @public */
export interface FindingText {
  label: string;
  explanation: string;
  fix: string;
}

/** The finding descriptions in force, with the text for a code nobody described. @public */
export interface Findings {
  items: Array<FindingText & { code: string }>;
  fallback: FindingText;
}

/** One check of the health score and the most points it can take off. @public */
export interface ScoringItem {
  id: string;
  label: string;
  description: string;
  maxPoints: number;
}

/** How the health score is built, with the weights in force. @public */
export interface Scoring {
  total: number;
  items: ScoringItem[];
}

/** Where git data comes from: `demo` is local checkouts and sample fixtures, not real reviews. @public */
export interface About {
  dataSource: 'demo' | 'scm' | 'mixed';
}

/** What the source control hosts were asked since Backstage started, as the catalog module last reported it. @public */
export interface ScmUsage {
  hosts: HostUsage[];
  updatedAt?: string;
}
