import {
  OrgRule,
  RepoRef,
} from '@backstage-community/plugin-decision-records-node';
import { mapOrg } from './orgMapping';

const repo: RepoRef = {
  scm: 'github',
  host: 'github.com',
  owner: 'acme',
  name: 'architecture',
};
const rule = (over: Partial<OrgRule>): OrgRule => ({
  id: 'r',
  unitId: 'u',
  kind: 'central-path',
  value: '*',
  priority: 100,
  ...over,
});
const meta = (
  m: Partial<{
    topics: string[];
    archived: boolean;
    groupPath: string;
    project: string;
  }> = {},
) => jest.fn(async () => ({ topics: [], archived: false, ...m }));

describe('mapOrg', () => {
  it('T-CAT-ORGMAP-1 returns undefined without rules or when nothing matches', async () => {
    expect(
      await mapOrg([], { repo, filePath: 'a.md', metadata: meta() }),
    ).toBeUndefined();
    expect(
      await mapOrg([rule({ value: 'github.com/other/**' })], {
        repo,
        filePath: 'a.md',
        metadata: meta(),
      }),
    ).toBeUndefined();
  });

  it('T-CAT-ORGMAP-2 central-path globs match repoKey:filePath', async () => {
    const r = rule({
      unitId: 'payments',
      value: 'github.com/acme/architecture:decisions/fintech/payments/**',
    });
    expect(
      await mapOrg([r], {
        repo,
        filePath: 'decisions/fintech/payments/0001-x.md',
        metadata: meta(),
      }),
    ).toBe('payments');
    expect(
      await mapOrg([r], {
        repo,
        filePath: 'decisions/platform/0001-x.md',
        metadata: meta(),
      }),
    ).toBeUndefined();
  });

  it('T-CAT-ORGMAP-3 topic, group and project rules use the repository metadata', async () => {
    const m = meta({
      topics: ['team-payments'],
      groupPath: 'fintech/payments',
      project: 'PRJ',
    });
    const ctx = { repo, filePath: 'a.md', metadata: m };
    expect(
      await mapOrg(
        [rule({ unitId: 'a', kind: 'github-topic', value: 'team-payments' })],
        ctx,
      ),
    ).toBe('a');
    expect(
      await mapOrg(
        [rule({ unitId: 'b', kind: 'gitlab-group', value: 'fintech' })],
        ctx,
      ),
    ).toBe('b');
    expect(
      await mapOrg(
        [
          rule({
            unitId: 'b2',
            kind: 'gitlab-group',
            value: 'fintech/payments',
          }),
        ],
        ctx,
      ),
    ).toBe('b2');
    expect(
      await mapOrg(
        [rule({ unitId: 'c', kind: 'bitbucket-project', value: 'PRJ' })],
        ctx,
      ),
    ).toBe('c');
    expect(
      await mapOrg(
        [rule({ unitId: 'd', kind: 'azure-project', value: 'PRJ' })],
        ctx,
      ),
    ).toBe('d');
    expect(
      await mapOrg(
        [
          rule({ kind: 'github-topic', value: 'nope' }),
          rule({ kind: 'gitlab-group', value: 'other' }),
          rule({ kind: 'bitbucket-project', value: 'X' }),
        ],
        ctx,
      ),
    ).toBeUndefined();
  });

  it('T-CAT-ORGMAP-3 missing group path or project never match', async () => {
    const ctx = { repo, filePath: 'a.md', metadata: meta() };
    expect(
      await mapOrg(
        [
          rule({ kind: 'gitlab-group', value: 'x' }),
          rule({ kind: 'azure-project', value: 'x' }),
        ],
        ctx,
      ),
    ).toBeUndefined();
  });

  it('T-CAT-ORGMAP-1 the lowest priority number wins, ties keep the given order', async () => {
    const rules = [
      rule({ id: '1', unitId: 'late', value: '**', priority: 200 }),
      rule({ id: '2', unitId: 'early-b', value: '**', priority: 10 }),
      rule({ id: '3', unitId: 'early-a', value: '**', priority: 10 }),
    ];
    expect(
      await mapOrg(rules, { repo, filePath: 'a.md', metadata: meta() }),
    ).toBe('early-b');
  });

  it('T-CAT-ORGMAP-3 fetches repository metadata at most once per call, and only when needed', async () => {
    const m = meta({ topics: ['t'] });
    await mapOrg(
      [
        rule({ kind: 'github-topic', value: 'x' }),
        rule({ kind: 'github-topic', value: 't' }),
      ],
      { repo, filePath: 'a.md', metadata: m },
    );
    expect(m).toHaveBeenCalledTimes(1);
    const none = meta();
    await mapOrg([rule({ value: '**' })], {
      repo,
      filePath: 'a.md',
      metadata: none,
    });
    expect(none).not.toHaveBeenCalled();
  });
});
