import type { Entity } from '@backstage/catalog-model';

type JsonObject = NonNullable<Entity['spec']>;
import {
  REPOSITORY_INSIGHTS_TYPE,
  isRepositoryInsightsEntity,
} from './repositoryInsights';

const entity = (spec: JsonObject | undefined, kind = 'Resource') => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind,
  metadata: { name: 'x' },
  ...(spec ? { spec } : {}),
});

describe('isRepositoryInsightsEntity', () => {
  it('T-REP-10 accepts a Resource of the insights type that carries facts', () => {
    expect(
      isRepositoryInsightsEntity(
        entity({ type: REPOSITORY_INSIGHTS_TYPE, insights: {} }),
      ),
    ).toBe(true);
  });

  it('T-REP-10 rejects other kinds, other types, and a missing or null insights', () => {
    expect(
      isRepositoryInsightsEntity(entity({ type: 'x', insights: {} })),
    ).toBe(false);
    expect(
      isRepositoryInsightsEntity(
        entity({ type: REPOSITORY_INSIGHTS_TYPE, insights: {} }, 'Component'),
      ),
    ).toBe(false);
    expect(isRepositoryInsightsEntity(entity(undefined))).toBe(false);
    expect(
      isRepositoryInsightsEntity(entity({ type: REPOSITORY_INSIGHTS_TYPE })),
    ).toBe(false);
    expect(
      isRepositoryInsightsEntity(
        entity({ type: REPOSITORY_INSIGHTS_TYPE, insights: null }),
      ),
    ).toBe(false);
  });
});
