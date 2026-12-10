import { repoOf, resolveSubjects, MAX_COMPONENTS } from './subjects';

const entity = (
  kind: string,
  name: string,
  annotations: Record<string, string> = {},
  relations: Array<{ type: string; targetRef: string }> = [],
) => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind,
  metadata: { name, annotations },
  relations,
});
const loc = (u: string) => ({ 'backstage.io/source-location': u });
const rel = (type: string, targetRef: string) => ({ type, targetRef });

function catalogOf(entities: ReturnType<typeof entity>[]) {
  return {
    getEntitiesByRefs: jest.fn(
      async ({ entityRefs }: { entityRefs: string[] }) => ({
        items: entityRefs.map(r =>
          entities.find(
            e => `${e.kind}:default/${e.metadata.name}`.toLowerCase() === r,
          ),
        ),
      }),
    ),
  } as never;
}

describe('repoOf', () => {
  it('T-MET-SUB-1 reads the repository and folder from a web source location, for GitHub and GitLab styles', () => {
    expect(
      repoOf(
        entity(
          'Component',
          'a',
          loc('url:https://github.com/acme/api/tree/main/'),
        ),
      ),
    ).toEqual({
      key: 'github.com/acme/api',
      url: 'https://github.com/acme/api',
    });
    expect(
      repoOf(
        entity(
          'Component',
          'a',
          loc('url:https://github.com/acme/mono.git/tree/main/services/ledger'),
        ),
      ),
    ).toEqual({
      key: 'github.com/acme/mono',
      url: 'https://github.com/acme/mono',
      path: 'services/ledger',
    });
    expect(
      repoOf(
        entity(
          'Component',
          'a',
          loc('https://gitlab.com/acme/mono/-/blob/main/apps/x'),
        ),
      ),
    ).toEqual({
      key: 'gitlab.com/acme/mono',
      url: 'https://gitlab.com/acme/mono',
      path: 'apps/x',
    });
  });

  it('T-MET-SUB-1 shows a source location that is not a web address as text, falls back to the GitHub slug, and gives up without either', () => {
    expect(
      repoOf(entity('Component', 'a', loc('url:local://acme/payments-api/'))),
    ).toEqual({
      key: 'acme/payments-api',
    });
    expect(repoOf(entity('Component', 'a', loc('not a url')))).toBeUndefined();
    expect(
      repoOf(entity('Component', 'a', loc('https://github.com/only-owner'))),
    ).toBeUndefined();
    expect(
      repoOf(entity('Component', 'a', { 'github.com/project-slug': 'acme/x' })),
    ).toEqual({ key: 'github.com/acme/x', url: 'https://github.com/acme/x' });
    expect(
      repoOf(entity('Component', 'a', loc('https://github.com/acme/plain'))),
    ).toEqual({
      key: 'github.com/acme/plain',
      url: 'https://github.com/acme/plain',
    });
    expect(repoOf(entity('Component', 'a'))).toBeUndefined();
    expect(
      repoOf({ ...entity('Component', 'a'), metadata: { name: 'a' } }),
    ).toBeUndefined();
  });
});

describe('resolveSubjects', () => {
  const comp = (n: string, u?: string) =>
    entity('Component', n, u ? loc(u) : {});
  const catalog = catalogOf([
    comp('own', 'url:https://github.com/acme/own/tree/main/'),
    comp('m1', 'url:https://github.com/acme/mono/tree/main/a'),
    comp('m2', 'url:https://github.com/acme/mono/tree/main/b'),
    comp('none'),
    comp('local', 'url:local://acme/payments-api/'),
    { kind: 'System', metadata: { name: 'bare' } } as never,
    entity('System', 'sys', {}, [
      rel('hasPart', 'component:default/m1'),
      rel('hasPart', 'component:default/m2'),
      rel('hasPart', 'resource:default/ignored'),
    ]),
    entity('System', 'sys2', {}, [rel('hasPart', 'component:default/own')]),
    entity('Domain', 'dom', {}, [rel('hasPart', 'system:default/sys2')]),
    entity('API', 'api', {}, [
      rel('apiProvidedBy', 'component:default/own'),
      rel('consumedBy', 'component:default/none'),
    ]),
    entity('Resource', 'db', {}, [
      rel('dependencyOf', 'component:default/none'),
    ]),
  ]);

  it('T-MET-SUB-2 follows a component, a system, a domain, an API and a resource to their components', async () => {
    const s = await resolveSubjects(catalog, [
      'component:default/own',
      'system:default/sys',
      'domain:default/dom',
      'api:default/api',
      'resource:default/db',
    ]);
    expect(s.componentCount).toBe(4);
    expect(
      (
        await resolveSubjects(catalog, [
          'component:default/local',
          'system:default/bare',
        ])
      ).repositories,
    ).toEqual([
      {
        key: 'acme/payments-api',
        components: [{ ref: 'component:default/local', name: 'local' }],
      },
    ]);
    expect(s.truncated).toBe(false);
    expect(s.withoutRepository).toEqual([
      { ref: 'component:default/none', name: 'none' },
    ]);
  });

  it('T-MET-SUB-3 lists a repository once with every component of the record inside it, with folders', async () => {
    const s = await resolveSubjects(catalog, [
      'system:default/sys',
      'component:default/own',
    ]);
    expect(s.repositories.map(r => r.key)).toEqual([
      'github.com/acme/mono',
      'github.com/acme/own',
    ]);
    expect(s.repositories[0].components).toEqual([
      { ref: 'component:default/m1', name: 'm1', path: 'a' },
      { ref: 'component:default/m2', name: 'm2', path: 'b' },
    ]);
  });

  it('T-MET-SUB-4 copes with a named entity that is missing, an empty list and a component that vanished', async () => {
    expect(
      (await resolveSubjects(catalog, ['system:default/missing']))
        .componentCount,
    ).toBe(0);
    expect((await resolveSubjects(catalog, [])).repositories).toEqual([]);
    const gone = catalogOf([
      entity('System', 's', {}, [rel('hasPart', 'component:default/gone')]),
    ]);
    const s = await resolveSubjects(gone, ['system:default/s']);
    expect(s.componentCount).toBe(1);
    expect(s.repositories).toEqual([]);
    expect(s.withoutRepository).toEqual([]);
  });

  it('T-MET-SUB-5 looks up at most MAX_COMPONENTS components and says so', async () => {
    const many = Array.from(
      { length: MAX_COMPONENTS + 5 },
      (_, i) => `component:default/c${i}`,
    );
    const big = catalogOf([
      entity(
        'System',
        'big',
        {},
        many.map(r => rel('hasPart', r)),
      ),
    ]);
    const s = await resolveSubjects(big, ['system:default/big']);
    expect(s.componentCount).toBe(MAX_COMPONENTS + 5);
    expect(s.truncated).toBe(true);
  });
});
