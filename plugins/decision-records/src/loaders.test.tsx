import { EntityProvider } from '@backstage/plugin-catalog-react';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { screen } from '@testing-library/react';
import {
  isDecidable,
  isDecisionRecord,
  loadAdoption,
  loadPublish,
  loadAttention,
  loadEngagement,
  loadQuality,
  loadDashboard,
  loadDecisionCard,
  loadDecisionsCard,
  loadDecisionHealthWidget,
  loadDecisionsPage,
  loadOpenProposalsWidget,
  loadExplore,
  loadHealth,
  loadRecordContent,
} from './loaders';
import { PublishTab } from './components/PublishTab';
import { AdoptionTab } from './components/AdoptionTab';
import { AttentionTab } from './components/AttentionTab';
import { EngagementTab } from './components/EngagementTab';
import { QualityTab } from './components/QualityTab';
import { DashboardTab } from './components/DashboardTab';
import { ExploreTab } from './components/ExploreTab';
import { HealthTab } from './components/HealthTab';
import { makeApi, renderWith } from './testUtils';

describe('loaders', () => {
  it('selects the entity kinds each extension applies to', () => {
    expect(
      ['ADR', 'RFC', 'Component'].map(kind => isDecisionRecord({ kind })),
    ).toEqual([true, true, false]);
    expect(
      ['Component', 'System', 'API', 'Domain', 'Resource', 'Group', 'ADR'].map(
        kind => isDecidable({ kind }),
      ),
    ).toEqual([true, true, true, true, true, true, false]);
  });

  it('T-FE-NAV-4 lazily loads each sub-page as its own tab component', async () => {
    expect((await loadExplore()).type).toBe(ExploreTab);
    expect((await loadDashboard()).type).toBe(DashboardTab);
    expect((await loadHealth()).type).toBe(HealthTab);
    expect((await loadAdoption()).type).toBe(AdoptionTab);
    expect((await loadPublish()).type).toBe(PublishTab);
    expect((await loadAttention()).type).toBe(AttentionTab);
    expect((await loadEngagement()).type).toBe(EngagementTab);
    expect((await loadQuality()).type).toBe(QualityTab);
  });

  it('lazily loads the page, the record tab and the card', async () => {
    const entity = {
      apiVersion: 'v1',
      kind: 'ADR',
      metadata: { name: 'a' },
      spec: { status: 'accepted', statusCategory: 'accepted' },
    };
    const api = makeApi({
      recordBody: async () => ({ markdown: 'm' }),
      recordHealth: async () => ({ score: 1, checks: [] }),
    });
    await renderWith(
      <EntityProvider entity={entity as never}>
        {await loadRecordContent()}
        {await loadDecisionCard()}
        {await loadDecisionsCard()}
      </EntityProvider>,
      api,
      [
        [
          catalogApiRef,
          { queryEntities: async () => ({ items: [], pageInfo: {} }) },
        ],
      ],
    );
    expect(
      await screen.findByRole('heading', { name: 'About this record' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Decisions' }),
    ).toBeInTheDocument();
    await renderWith(await loadDecisionsPage(), api, [
      [
        catalogApiRef,
        {
          queryEntities: async () => ({
            items: [],
            totalItems: 0,
            pageInfo: {},
          }),
          getEntityFacets: async () => ({ facets: {} }),
        },
      ],
    ]);
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Decision records',
      }),
    ).toBeInTheDocument();
  });

  it('loads the home page widgets as card content', async () => {
    expect((await loadOpenProposalsWidget()).Content).toBeInstanceOf(Function);
    expect((await loadDecisionHealthWidget()).Content).toBeInstanceOf(Function);
  });
});
