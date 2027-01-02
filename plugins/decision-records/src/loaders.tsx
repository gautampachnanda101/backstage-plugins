import type { Entity } from '@backstage/catalog-model';

/** Entity kinds this plugin owns. @public */
export const isDecisionRecord = (e: Pick<Entity, 'kind'>) =>
  e.kind === 'ADR' || e.kind === 'RFC';

/** Entity kinds that decisions can be about. @public */
export const isDecidable = (e: Pick<Entity, 'kind'>) =>
  ['Component', 'System', 'API', 'Domain', 'Resource', 'Group'].includes(
    e.kind,
  );

export const loadExplore = () =>
  import('./components/ExploreTab').then(m => <m.ExploreTab />);
export const loadDashboard = () =>
  import('./components/DashboardTab').then(m => <m.DashboardTab />);
export const loadAttention = () =>
  import('./components/AttentionTab').then(m => <m.AttentionTab />);
export const loadHealth = () =>
  import('./components/HealthTab').then(m => <m.HealthTab />);
export const loadAdoption = () =>
  import('./components/AdoptionTab').then(m => <m.AdoptionTab />);
export const loadEngagement = () =>
  import('./components/EngagementTab').then(m => <m.EngagementTab />);
export const loadQuality = () =>
  import('./components/QualityTab').then(m => <m.QualityTab />);
export const loadPublish = () =>
  import('./components/PublishTab').then(m => <m.PublishTab />);
export const loadDecisionsPage = () =>
  import('./components/DecisionsPage').then(m => <m.DecisionsPage />);
export const loadRecordContent = () =>
  import('./components/RecordContent').then(m => <m.RecordContent />);
export const loadDecisionsCard = () =>
  import('./components/DecisionsCard').then(m => <m.DecisionsCard />);
export const loadDecisionCard = () =>
  import('./components/DecisionCard').then(m => <m.DecisionCard />);
export const loadOpenProposalsWidget = () =>
  import('./components/OpenProposalsWidget').then(m => ({
    Content: m.OpenProposalsWidget,
  }));
export const loadDecisionHealthWidget = () =>
  import('./components/DecisionHealthWidget').then(m => ({
    Content: m.DecisionHealthWidget,
  }));

export const loadSearchResult = () =>
  import('./components/DecisionSearchResult').then(
    m => m.DecisionSearchResult as never,
  );
