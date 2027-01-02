import { discoveryApiRef, fetchApiRef } from '@backstage/core-plugin-api';
import { renderInTestApp, TestApiProvider } from '@backstage/test-utils';
import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import * as exported from './index';
import { DecisionsPage, decisionRecordsLegacyPlugin } from './legacy';
import { makeApi } from './testUtils';
import {
  decisionRecordsApiRef,
  DecisionRecordsClient,
} from './api/DecisionRecordsClient';

jest.mock('./components/RecordContent', () => ({
  RecordContent: () => <p>stub RecordContent</p>,
}));
jest.mock('./components/DecisionCard', () => ({
  DecisionCard: () => <p>stub DecisionCard</p>,
}));
jest.mock('./components/DecisionsCard', () => ({
  DecisionsCard: () => <p>stub DecisionsCard</p>,
}));
jest.mock('./components/OpenProposalsWidget', () => ({
  OpenProposalsWidget: () => <p>stub OpenProposalsWidget</p>,
}));
jest.mock('./components/DecisionHealthWidget', () => ({
  DecisionHealthWidget: () => <p>stub DecisionHealthWidget</p>,
}));
jest.mock('./components/DecisionSearchResult', () => ({
  DecisionSearchResult: () => <p>stub DecisionSearchResult</p>,
}));
jest.mock('./components/DecisionFacets', () => ({
  DecisionFacets: () => <p>stub DecisionFacets</p>,
}));

describe('legacy frontend system', () => {
  it('T-FE-COV-4 exports the page, the entity components and the widgets (FE-EXT-4)', () => {
    for (const name of [
      'DecisionsPage',
      'EntityDecisionContent',
      'EntityDecisionCard',
      'EntityDecisionsCard',
      'OpenProposalsHomeWidget',
      'DecisionHealthHomeWidget',
      'DecisionSearchResultListItem',
      'DecisionSearchFacets',
      'isDecisionRecord',
      'isDecidable',
    ]) {
      expect(exported).toHaveProperty(name);
    }
    expect(exported.decisionRecordsLegacyPlugin).toBe(
      decisionRecordsLegacyPlugin,
    );
  });

  it('T-FE-COV-4 brings its own API client, so an app needs no factory for it', () => {
    const [factory] = [...decisionRecordsLegacyPlugin.getApis()];
    expect(factory.api).toBe(decisionRecordsApiRef);
    expect(factory.deps).toEqual({
      discoveryApi: discoveryApiRef,
      fetchApi: fetchApiRef,
    });
    expect(
      factory.factory({ discoveryApi: {}, fetchApi: {} } as never),
    ).toBeInstanceOf(DecisionRecordsClient);
  });

  it('T-FE-COV-4 renders the page in a legacy app (covers FE-EXT-4)', async () => {
    await renderInTestApp(
      <TestApiProvider apis={[[decisionRecordsApiRef, makeApi()]]}>
        <Routes>
          <Route path="/decisions/*" element={<DecisionsPage />} />
        </Routes>
      </TestApiProvider>,
      {
        routeEntries: ['/decisions/publish'],
        mountedRoutes: {
          '/decisions': decisionRecordsLegacyPlugin.routes.root,
        },
      },
    );
    expect(
      await screen.findByRole('heading', {
        name: 'Decision records',
        level: 1,
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Publish' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it.each([
    ['EntityDecisionContent', 'RecordContent'],
    ['EntityDecisionCard', 'DecisionCard'],
    ['EntityDecisionsCard', 'DecisionsCard'],
    ['OpenProposalsHomeWidget', 'OpenProposalsWidget'],
    ['DecisionHealthHomeWidget', 'DecisionHealthWidget'],
    ['DecisionSearchResultListItem', 'DecisionSearchResult'],
    ['DecisionSearchFacets', 'DecisionFacets'],
  ] as const)('T-FE-COV-4 %s loads %s', async (name, component) => {
    const Exported = exported[name] as () => JSX.Element;
    await renderInTestApp(<Exported />);
    expect(await screen.findByText(`stub ${component}`)).toBeInTheDocument();
  });
});
