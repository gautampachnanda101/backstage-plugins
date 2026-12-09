import { ConfigReader } from '@backstage/config';
import { ScmIntegrations } from '@backstage/integration';
import { listComponents } from './listComponents';

const integrations = ScmIntegrations.fromConfig(
  new ConfigReader({
    integrations: {
      github: [{ host: 'github.com', token: 'ghp_x1234567890' }],
    },
  } as ConstructorParameters<typeof ConfigReader>[0]),
);

const comp = (
  name: string,
  location?: string,
  owner?: unknown,
  ns = 'default',
) => ({
  kind: 'Component',
  metadata: {
    name,
    namespace: ns,
    annotations: location ? { 'backstage.io/source-location': location } : {},
  },
  spec: owner === undefined ? {} : { owner },
});

describe('listComponents', () => {
  it('T-REP-6 pages through the catalog at most 200 at a time and keeps Components that sit in a supported repository', async () => {
    const queryEntities = jest
      .fn()
      .mockResolvedValueOnce({
        items: [
          comp(
            'a',
            'url:https://github.com/acme/a/tree/main/',
            'group:default/t',
          ),
          comp('b', 'url:https://unknown.example.com/acme/b/'),
          comp('c'),
        ],
        pageInfo: { nextCursor: 'next' },
      })
      .mockResolvedValueOnce({
        items: [comp('d', 'url:https://github.com/acme/d', 5, 'team')],
        pageInfo: {},
      });
    const out = await listComponents({
      catalogApi: { queryEntities },
      credentials: async () => ({} as never),
      integrations,
    });
    expect(out).toEqual([
      {
        name: 'a',
        namespace: 'default',
        owner: 'group:default/t',
        repo: expect.objectContaining({
          host: 'github.com',
          owner: 'acme',
          name: 'a',
        }),
      },
      {
        name: 'd',
        namespace: 'team',
        repo: expect.objectContaining({ name: 'd' }),
      },
    ]);
    expect(queryEntities.mock.calls[0][0]).toMatchObject({ limit: 200 });
    expect(queryEntities.mock.calls[1][0]).toEqual({
      cursor: 'next',
      limit: 200,
    });
  });

  it('T-REP-6 lists each repository once even when several Components share it', async () => {
    const queryEntities = jest.fn().mockResolvedValue({
      items: [
        comp('x', 'url:https://github.com/acme/mono/tree/main/x/'),
        comp('y', 'url:https://github.com/acme/mono/tree/main/y/'),
      ],
      pageInfo: {},
    });
    const out = await listComponents({
      catalogApi: { queryEntities },
      credentials: async () => ({} as never),
      integrations,
    });
    expect(out.map(c => c.name)).toEqual(['x']);
  });

  it('T-REP-6 falls back to the GitHub project slug when the source location is not a supported repository', async () => {
    const withSlug = (name: string, location: string, slug?: string) => ({
      kind: 'Component',
      metadata: {
        name,
        annotations: {
          'backstage.io/source-location': location,
          ...(slug ? { 'github.com/project-slug': slug } : {}),
        },
      },
    });
    const queryEntities = jest.fn().mockResolvedValue({
      items: [
        withSlug('a', 'url:local://acme/a/', 'acme/a'),
        withSlug('b', 'url:local://acme/b/'),
      ],
      pageInfo: {},
    });
    const out = await listComponents({
      catalogApi: { queryEntities },
      credentials: async () => ({} as never),
      integrations,
    });
    expect(out.map(c => [c.name, c.repo.owner, c.repo.name])).toEqual([
      ['a', 'acme', 'a'],
    ]);
  });

  it('T-REP-8 carries the SonarQube project key a Component names', async () => {
    const queryEntities = jest.fn().mockResolvedValue({
      items: [
        {
          kind: 'Component',
          metadata: {
            name: 'k',
            annotations: {
              'backstage.io/source-location': 'url:https://github.com/acme/k',
              'sonarqube.org/project-key': 'acme:k',
            },
          },
        },
      ],
      pageInfo: {},
    });
    const out = await listComponents({
      catalogApi: { queryEntities },
      credentials: async () => ({} as never),
      integrations,
    });
    expect(out[0].projectKey).toBe('acme:k');
  });

  it('T-REP-6 puts a Component without a namespace in the default one', async () => {
    const queryEntities = jest.fn().mockResolvedValue({
      items: [
        {
          kind: 'Component',
          metadata: {
            name: 'n',
            annotations: {
              'backstage.io/source-location': 'url:https://github.com/acme/n',
            },
          },
        },
      ],
      pageInfo: {},
    });
    const out = await listComponents({
      catalogApi: { queryEntities },
      credentials: async () => ({} as never),
      integrations,
    });
    expect(out[0]).toMatchObject({ name: 'n', namespace: 'default' });
  });
});
