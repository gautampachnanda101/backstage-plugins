import type {
  HostUsage,
  RepositoryInsights,
} from '@gpachnanda/plugin-decision-records-common';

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
  /** whether people are named by their GitHub login (`decisionRecords.privacy.showLogins`); when false, by display name or as unmapped people */
  showLogins: boolean;
  /** the paragraphs of the Quality page, as configured or the built-in wording (MET-TXT-3) */
  /** how tables start, by table id (FE-TBL-2) */
  tables?: Record<
    string,
    { defaultSort?: { column: string; descending?: boolean }; hide?: string[] }
  >;
  pageNotes?: Partial<
    Record<'compliance' | 'sla' | 'links' | 'impact' | 'beforeAfter', string>
  >;
}

/** What the source control hosts were asked since Backstage started, as the catalog module last reported it. @public */
export interface ScmUsage {
  hosts: HostUsage[];
  updatedAt?: string;
}

/** A page of a list; `nextCursor` is absent on the last page. @public */
export interface Page<T> {
  items: T[];
  total: number;
  nextCursor?: string;
}

/** A person as the API shows them: a name, or a label when no name may be shown. @public */
export type Named =
  | { name: string; label?: undefined }
  | { label: string; name?: undefined };

/** The engagement figures of one record. @public */
export interface EngagementRow {
  ref: string;
  kind: string;
  title: string;
  repo?: string;
  pullRequests: Array<{
    number: number;
    url: string;
    state: 'open' | 'merged' | 'closed';
  }>;
  comments: number;
  commenters: number;
  reviewers: number;
  approvals: number;
  participants: number;
  hoursToFirstReview?: number;
  unresolvedThreads: number;
}

/** One pull request of a record, with who took part. @public */
export interface PullRequestDetail {
  number: number;
  url: string;
  state: 'open' | 'merged' | 'closed';
  title: string;
  openedAt: string;
  mergedAt?: string;
  hoursToFirstReview?: number;
  reviewers: Array<Named & { approved: boolean }>;
  commenters: Array<
    Named & { reviewComments: number; conversationComments: number }
  >;
}

/** @public */
export type RecordEngagement = Omit<EngagementRow, 'pullRequests'> & {
  pullRequests: PullRequestDetail[];
};

/** A person ranked by how much they took part. @public */
export interface Contributor {
  id: string;
  name?: string;
  label?: string;
  comments: number;
  reviews: number;
  approvals: number;
  records: number;
}

/** A call to action: what to do, exactly what is wrong, and where. @public */
export interface Action {
  code: string;
  label: string;
  detail: string;
  link?: string;
}

/** @public */
export type SlaStatus = 'ok' | 'at-risk' | 'breached';

/** An open decision pull request and how long it has waited. @public */
export interface SlaItem {
  record: string;
  repo?: string;
  number: number;
  url: string;
  title: string;
  openedAt: string;
  elapsedHours: number;
  limitHours: number;
  status: SlaStatus;
  action?: Action;
}

/** @public */
export type SlaPage = Page<SlaItem> & {
  summary: { counts: Record<SlaStatus, number>; compliance: number | null };
};

/** A record that does not follow its template. @public */
export interface NonCompliantRecord {
  ref: string;
  title: string;
  repo?: string;
  template: string;
  /** how much of the template the record fills in, as a whole percent from 0 to 100 (MET-CMP-2) */
  completeness: number;
  missingSections: string[];
  findings: string[];
  fileUrl?: string;
  actions: Action[];
}

/** @public */
export type CompliancePage = Page<NonCompliantRecord> & {
  summary: {
    total: number;
    compliant: number;
    compliance: number | null;
    byTemplate: Array<{
      template: string;
      total: number;
      compliant: number;
      compliance: number;
    }>;
  };
};

/** @public */
export type Relation =
  | 'supersedes'
  | 'implements'
  | 'relatesTo'
  | 'decisionFor';

/** The links of one record. @public */
export interface LinkRow {
  ref: string;
  kind: string;
  title: string;
  inbound: Record<Relation, number>;
  outbound: Record<Relation, number>;
  supersedeChain: number;
  brokenLinks: number;
  flags: Array<'orphan' | 'unimplemented' | 'broken'>;
  actions: Action[];
}

/** A record or thing within two links of a record. @public */
export interface Neighbour {
  ref: string;
  kind: string;
  title: string;
  statusCategory?: string;
  relation: Relation;
  direction: 'out' | 'in';
  depth: 1 | 2;
}

/** The impact of a record, with every part of its score. @public */
export interface ImpactRow {
  ref: string;
  kind: string;
  title: string;
  unit?: string;
  score: number;
  factors: Array<{
    id: string;
    label: string;
    value: number;
    points: number;
    maxPoints: number;
    detail: string;
  }>;
  percentile: number;
  band: 'high' | 'typical' | 'low' | 'not-enough-data';
}

/** The facts of one repository, as `GET /metrics/repositories/<name>` returns them (MET-REP-10). @public */
export interface RepositoryFacts {
  name: string;
  insights: RepositoryInsights;
}

/** What the search page holds, so a search can be saved and run again (SRCH-FE-4). @public */
export interface SavedQuery {
  term?: string;
  types?: string[];
  filters?: Record<string, unknown>;
}

/** A saved search. @public */
export interface SavedSearch {
  id: string;
  ownerRef: string;
  name: string;
  query: SavedQuery;
  shared: boolean;
}

/** What is sent to save a search. @public */
export interface SavedSearchInput {
  name: string;
  query: SavedQuery;
  shared: boolean;
}

/** The four lists of "fix these first" (MET-ATT-1). @public */
export type AttentionKind = 'adr' | 'rfc' | 'component' | 'service';

/** How a list is ranked: by failing checks, by a weighted score, or by fixed rules (ADR029). @public */
export type AttentionRank = 'checks' | 'score' | 'rules';

/** One failing check of an item, in the words the backend sends (MET-ATT-2). @public */
export interface AttentionReason {
  id: string;
  label: string;
  detail: string;
  points: number;
}

/** One item that needs attention, with where it stands and why (MET-ATT-2). @public */
export interface AttentionRow {
  ref: string;
  kind: AttentionKind;
  title: string;
  /** 1 is first */
  rank: number;
  /** 0 to 100, 100 is healthy */
  score: number;
  failing: number;
  reasons: AttentionReason[];
}

/** A page of the list, with how many were left out for want of facts and the rank in force (MET-ATT-2). @public */
export interface AttentionPage extends Page<AttentionRow> {
  /** how many items of the kind were looked at: 0 means there was nothing to rank yet, not that all is well */
  considered: number;
  unranked: number;
  rank: AttentionRank;
}

/** A place that records can be published to, and what the backend knows about it (BE-PUB-6). No credential is in it. @public */
export interface PublishPublisher {
  id: string;
  enabled: boolean;
  mode: 'auto' | 'manual';
  allowedSpaces?: string[];
  defaultSpace?: string;
}

/** The publishers, for the record page to offer a button for each enabled one (FE-REC-6). @public */
export interface PublishTargets {
  publishers: PublishPublisher[];
  /** the org units, for publishing many records at once (FE-PUB-3) */
  orgs?: PublishOrg[];
}

/** An org unit, with the publishers that serve it (BE-PUB-19). @public */
export interface PublishOrg {
  id: string;
  name: string;
  parentId?: string;
  publishers: Record<string, unknown>;
}

/** What to publish at once: whole org units, or named records (BE-PUB-5, BE-PUB-20). @public */
export type PublishChoice =
  | { orgs: Array<{ org: string }> }
  | { records: string[] };

/** Where one record was last published to one publisher (FE-REC-10). @public */
export interface PublishState {
  entityRef: string;
  target: string;
  space?: string;
  externalId?: string;
  externalUrl?: string;
  version?: number;
  lastStatus: string;
}

/** What publishing one record did (FE-REC-11). @public */
export interface PublishResult {
  entityRef: string;
  status: 'published' | 'skipped-unchanged' | 'refused' | 'failed';
  externalUrl?: string;
  version?: number;
  reason?: string;
}
