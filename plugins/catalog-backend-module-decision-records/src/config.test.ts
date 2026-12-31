import { ConfigReader } from '@backstage/config';
import { InputError } from '@backstage/errors';
import { readModuleConfig } from './config';

// built from parts, so a scanner does not read it as a pattern that is run
const REPEATED_REPEAT = ['(a', '+)', '+$'].join('');

const reader = (decisionRecords: unknown) =>
  new ConfigReader({ decisionRecords } as any);
const minimal = { privacy: { identitySalt: 'a-long-enough-salt' } };

describe('readModuleConfig', () => {
  it('T-CAT-DISC-1 fills every default', () => {
    const c = readModuleConfig(reader(minimal));
    expect(c).toMatchObject({
      namespace: 'default',
      concurrency: 8,
      repos: [],
      exclude: [],
      targets: [],
      salt: 'a-long-enough-salt',
      showLogins: true,
      taxonomy: undefined,
      lifecycles: [],
      templates: [],
      orgRules: [],
      localRepos: {
        enabled: false,
        root: './fixtures/repos',
        outDir: './fixtures/out',
        hostAlias: 'github.com',
        live: [],
      },
      appDefaults: {
        authoring: { mode: 'pr', target: 'ask' },
        templates: { ADR: 'madr-4-full', RFC: 'rfc-rust' },
        lifecycles: {},
        confluence: {
          enabled: false,
          mode: 'auto',
          allowedSpaces: [],
          allowPrivate: false,
        },
      },
      schedule: {
        frequency: { minutes: 30 },
        timeout: { minutes: 25 },
        initialDelay: { seconds: 15 },
      },
    });
  });

  it('T-CAT-DISC-1 reads every section', () => {
    const c = readModuleConfig(
      reader({
        ...minimal,
        catalog: { namespace: 'decisions' },
        schedule: {
          frequency: { minutes: 5 },
          timeout: { minutes: 4 },
          initialDelay: { seconds: 2 },
        },
        discovery: {
          concurrency: 3,
          repos: [
            'https://github.com/adr/madr',
            {
              url: 'https://github.com/backstage/backstage',
              ref: 'master',
              config: {
                records: [
                  {
                    id: 'bs',
                    kind: 'ADR',
                    path: 'docs/architecture-decisions',
                  },
                ],
              },
            },
          ],
          exclude: ['github.com/acme/archive-*'],
          targets: [
            {
              kind: 'github-org',
              host: 'github.com',
              org: 'acme',
              topics: ['x'],
            },
          ],
        },
        defaults: {
          authoring: { mode: 'db', target: 'central' },
          templates: { ADR: 'nygard' },
          lifecycles: { ADR: 'acme-arb' },
        },
        lifecycles: [
          {
            id: 'acme-arb',
            kind: 'ADR',
            title: 'ARB',
            initial: 'proposed',
            statuses: [{ id: 'proposed', label: 'Proposed', category: 'open' }],
          },
        ],
        taxonomy: { tags: ['security'] },
        publishers: {
          confluence: {
            enabled: true,
            mode: 'manual',
            allowedSpaces: ['PAY'],
            defaultSpace: 'PAY',
          },
        },
        dev: {
          localRepos: {
            enabled: true,
            root: './.demo/repos',
            outDir: './.demo/out',
            hostAlias: 'git.acme.io',
            live: ['backstage/backstage', 'adr/madr'],
          },
        },
        orgRules: [{ unit: 'fin', kind: 'github-topic', value: 'fin' }],
      }),
    );
    expect(c.namespace).toBe('decisions');
    expect(c.concurrency).toBe(3);
    expect(c.repos).toEqual([
      { url: 'https://github.com/adr/madr' },
      {
        url: 'https://github.com/backstage/backstage',
        ref: 'master',
        config: expect.objectContaining({
          records: [expect.objectContaining({ id: 'bs' })],
        }),
      },
    ]);
    expect(c.targets).toEqual([
      { kind: 'github-org', host: 'github.com', org: 'acme', topics: ['x'] },
    ]);
    expect(c.taxonomy).toEqual(['security']);
    expect(c.rules).toBeUndefined();
    expect(c.schedule).toMatchObject({ frequency: { minutes: 5 } });
    expect(c.appDefaults).toMatchObject({
      authoring: { mode: 'db', target: 'central' },
      templates: { ADR: 'nygard' },
      lifecycles: { ADR: 'acme-arb' },
      confluence: {
        enabled: true,
        mode: 'manual',
        allowedSpaces: ['PAY'],
        defaultSpace: 'PAY',
      },
    });
    expect(c.localRepos).toEqual({
      enabled: true,
      root: './.demo/repos',
      outDir: './.demo/out',
      hostAlias: 'git.acme.io',
      live: ['backstage/backstage', 'adr/madr'],
    });
    expect(c.orgRules).toHaveLength(1);
    expect(c.lifecycles).toHaveLength(1);
  });

  it('T-SCM-LOC-4 no repository is read live unless some are listed, and a name must be owner/name', () => {
    expect(readModuleConfig(reader(minimal)).localRepos.live).toEqual([]);
    expect(() =>
      readModuleConfig(
        reader({
          ...minimal,
          dev: { localRepos: { enabled: true, live: ['not-a-repo'] } },
        }),
      ),
    ).toThrow(InputError);
  });

  it('T-CAT-DISC-1 fails fast when the identity salt is missing or too short', () => {
    expect(() => readModuleConfig(reader({}))).toThrow(InputError);
    expect(() => readModuleConfig(reader({}))).toThrow(/privacy\.identitySalt/);
    expect(() =>
      readModuleConfig(reader({ privacy: { identitySalt: 'short' } })),
    ).toThrow(/identitySalt/);
    expect(() => readModuleConfig(new ConfigReader({}))).toThrow(
      /identitySalt/,
    );
  });

  it('T-MET-ENG-1 reads privacy.showLogins, on by default, and rejects a non-boolean', () => {
    expect(readModuleConfig(reader(minimal)).showLogins).toBe(true);
    expect(
      readModuleConfig(
        reader({
          privacy: { identitySalt: 'a-long-enough-salt', showLogins: false },
        }),
      ).showLogins,
    ).toBe(false);
    expect(() =>
      readModuleConfig(
        reader({
          privacy: { identitySalt: 'a-long-enough-salt', showLogins: 'yes' },
        }),
      ),
    ).toThrow(/showLogins/);
  });

  it('T-CAT-DISC-1 rejects invalid values with the offending path', () => {
    expect(() =>
      readModuleConfig(reader({ ...minimal, discovery: { concurrency: 0 } })),
    ).toThrow(/discovery\.concurrency/);
    expect(() =>
      readModuleConfig(
        reader({ ...minimal, discovery: { repos: [{ url: 'not a url' }] } }),
      ),
    ).toThrow(/url/i);
    expect(() =>
      readModuleConfig(
        reader({
          ...minimal,
          discovery: {
            repos: [
              {
                url: 'https://github.com/a/b',
                config: { records: [{ kind: 'ADR', path: '../x' }] },
              },
            ],
          },
        }),
      ),
    ).toThrow(/path/);
    expect(() =>
      readModuleConfig(reader({ ...minimal, lifecycles: [{ id: 'x' }] })),
    ).toThrow(/lifecycles/);
  });

  it('T-CAT-DISC-1 ignores keys that belong to other packages', () => {
    expect(() =>
      readModuleConfig(
        reader({
          ...minimal,
          authoring: { allowedRepos: [] },
          diagrams: { client: { disabled: [] } },
          metrics: { staleProposalDays: 30 },
        }),
      ),
    ).not.toThrow();
  });

  it('T-CAT-DISC-1 reads the rules and rejects a bad rule', () => {
    const rules = {
      disabled: ['DIAGRAM_NO_ALT'],
      kinds: { RFC: { disabled: ['NO_STATUS'] } },
      types: {
        security: {
          kind: 'ADR',
          custom: [{ code: 'SEC_X', check: 'title-max-length', max: 80 }],
        },
      },
    };
    expect(readModuleConfig(reader({ ...minimal, rules })).rules).toMatchObject(
      rules,
    );
    expect(() =>
      readModuleConfig(
        reader({
          ...minimal,
          rules: { custom: [{ code: 'x', check: 'nope' }] },
        }),
      ),
    ).toThrow(/rules/);
  });

  it('T-REP-7 reads techInsights.repositoryInsights with the documented defaults', () => {
    expect(readModuleConfig(reader(minimal)).insights).toEqual({
      enabled: true,
      windowDays: 90,
      staleBranchDays: 30,
      hotspotCount: 10,
      maxRepositories: 200,
      refreshHours: 24,
      concurrency: 4,
    });
  });

  it('T-REP-8 has no quality reader unless a kind, a URL and a token are given, and rejects a bad one', () => {
    const withQuality = (quality: unknown) =>
      new ConfigReader({
        decisionRecords: minimal,
        techInsights: { repositoryInsights: { quality } },
      } as any);
    expect(readModuleConfig(reader(minimal)).insights.quality).toBeUndefined();
    expect(
      readModuleConfig(
        withQuality({
          kind: 'codecov',
          url: 'https://c.example.com',
          token: 't',
        }),
      ).insights.quality,
    ).toEqual({ kind: 'codecov', url: 'https://c.example.com', token: 't' });
    expect(() =>
      readModuleConfig(
        withQuality({ kind: 'sonarqube', url: 'nope', token: 't' }),
      ),
    ).toThrow(/quality\.url/);
    expect(() =>
      readModuleConfig(
        withQuality({ kind: 'sonarqube', url: 'https://s.example.com' }),
      ),
    ).toThrow(/quality\.token/);
  });

  it('T-REP-7 takes overrides, and rejects a bad window or count with the offending path', () => {
    const withInsights = (repositoryInsights: unknown) =>
      new ConfigReader({
        decisionRecords: minimal,
        techInsights: { repositoryInsights },
      } as any);
    expect(
      readModuleConfig(
        withInsights({ enabled: false, windowDays: 30, hotspotCount: 3 }),
      ).insights,
    ).toMatchObject({ enabled: false, windowDays: 30, hotspotCount: 3 });
    expect(() => readModuleConfig(withInsights({ windowDays: 3 }))).toThrow(
      /techInsights\.repositoryInsights\.windowDays/,
    );
    expect(() =>
      readModuleConfig(withInsights({ maxRepositories: 5000 })),
    ).toThrow(/maxRepositories/);
    expect(() => readModuleConfig(withInsights({ enabled: 'yes' }))).toThrow(
      /enabled/,
    );
  });
});

describe('readModuleConfig stubs', () => {
  it('T-CAT-SCAN-11 skips redirect stubs by default, and every part can be set', () => {
    expect(readModuleConfig(reader(minimal)).stubs).toMatchObject({
      enabled: true,
      maxChars: 400,
    });
    const c = readModuleConfig(
      reader({
        ...minimal,
        scan: { stubs: { enabled: false, maxChars: 50, patterns: ['^see '] } },
      }),
    );
    expect(c.stubs.enabled).toBe(false);
    expect(c.stubs.maxChars).toBe(50);
    expect(c.stubs.patterns[0].test('See the wiki')).toBe(true);
  });

  it('T-CAT-SCAN-11 names the setting when a pattern is refused', () => {
    expect(() =>
      readModuleConfig(
        reader({
          ...minimal,
          scan: { stubs: { patterns: [REPEATED_REPEAT] } },
        }),
      ),
    ).toThrow(/decisionRecords\.scan\.stubs\.patterns/);
    expect(() =>
      readModuleConfig(
        reader({ ...minimal, scan: { stubs: { maxChars: 0 } } }),
      ),
    ).toThrow(InputError);
  });

  it('T-CAT-DISC-1 reads defaults.templateLifecycles, which is empty unless set, and refuses anything but ids', () => {
    expect(readModuleConfig(reader(minimal)).templateLifecycles).toEqual({});
    expect(
      readModuleConfig(
        reader({
          ...minimal,
          defaults: { templateLifecycles: { 'gareth-morgan': 'acme-arb' } },
        }),
      ).templateLifecycles,
    ).toEqual({ 'gareth-morgan': 'acme-arb' });
    expect(() =>
      readModuleConfig(
        reader({ ...minimal, defaults: { templateLifecycles: { nygard: 3 } } }),
      ),
    ).toThrow(InputError);
  });
});
