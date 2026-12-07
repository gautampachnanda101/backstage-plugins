import type { RepositoryInsightsEntity } from '@gpachnanda/plugin-decision-records-common';
import { findRepository, repositoryRows } from './repositories';

const insights = {
  collectedAt: '2026-12-01T00:00:00.000Z',
  headSha: 'h',
  windowDays: 90,
  pullRequests: { openPullRequests: 1, mergedPerWeek: 0 },
  branches: {
    staleBranchCount: 0,
    unmergedBranchCount: 0,
    commitsPerWeek: 0,
    changedFilesPerWeek: 0,
  },
  ownership: { activeAuthors: 0, hasCatalogOwner: true },
};
const repo = (
  name: string,
  over: Partial<RepositoryInsightsEntity['metadata']> = {},
  owner = 'group:default/t',
): RepositoryInsightsEntity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: { name, namespace: 'default', ...over },
  spec: { type: 'repository-insights', owner, insights },
});

describe('repositoryRows', () => {
  it('T-REP-9 lists repositories by name with their facts and nothing else of the entity', () => {
    const rows = repositoryRows([
      repo('zeta'),
      repo('alpha', { annotations: { secret: 'x' }, title: 'T' }),
      repo('mid', { namespace: undefined }, 'group:default/u'),
    ]);
    expect(rows.map(r => r.name)).toEqual(['alpha', 'mid', 'zeta']);
    expect(rows[1]).toEqual({
      name: 'mid',
      namespace: 'default',
      owner: 'group:default/u',
      component: 'component:default/mid',
      insights,
    });
    expect(JSON.stringify(rows)).not.toContain('secret');
  });
});

describe('repositoryRows ordering', () => {
  it('T-REP-9 orders the same name by namespace', () => {
    const rows = repositoryRows([
      repo('a', { namespace: 'team' }),
      repo('a', { namespace: 'default' }),
    ]);
    expect(rows.map(r => r.namespace)).toEqual(['default', 'team']);
  });
});

describe('findRepository', () => {
  it('T-REP-9 finds one repository by name, in the default namespace unless told otherwise', () => {
    const all = [repo('a'), repo('a', { namespace: 'team' })];
    expect(findRepository(all, 'a')?.namespace).toBe('default');
    expect(findRepository(all, 'a', 'team')?.namespace).toBe('team');
    expect(findRepository(all, 'missing')).toBeUndefined();
  });
});
