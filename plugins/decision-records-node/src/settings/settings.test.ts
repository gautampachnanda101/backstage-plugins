import {
  LifecycleRegistry,
  Lifecycle,
  RepoConfig,
  TemplateRegistry,
  parseRepoConfig,
} from '@gpachnanda/plugin-decision-records-common';
import { AppDefaults, matchScope, resolveSettings } from './index';

const repoCfg = (yaml: string): RepoConfig => {
  const r = parseRepoConfig(yaml);
  if (!r.config) throw new Error(r.errors.join());
  return r.config;
};

const app = (over: Partial<AppDefaults> = {}): AppDefaults => ({
  authoring: { mode: 'pr', target: 'ask' },
  templates: { ADR: 'madr-4-full', RFC: 'rfc-rust' },
  lifecycles: {},
  confluence: {
    enabled: false,
    mode: 'auto',
    allowedSpaces: ['PAY', 'ARCH'],
    defaultSpace: 'ARCH',
    allowPrivate: false,
  },
  ...over,
});

const arb: Lifecycle = {
  id: 'acme-arb',
  kind: 'ADR',
  title: 'ARB',
  initial: 'proposed',
  statuses: [
    { id: 'proposed', label: 'Proposed', category: 'open' },
    { id: 'ratified', label: 'Ratified', category: 'accepted' },
  ],
};
const lifecycles = () => {
  const r = new LifecycleRegistry();
  r.register(arb);
  return r;
};
const templates = () => {
  const r = new TemplateRegistry();
  r.register({
    id: 'acme-tpl',
    kind: 'ADR',
    title: 'Acme',
    description: 'd',
    source: 'custom',
    statusFrom: 'frontmatter',
    sections: [{ heading: 'Why', required: true }],
    skeleton: '# {{title}}\n\n## Why\n',
    defaultLifecycle: 'acme-arb',
  });
  return r;
};
const base = {
  kind: 'ADR' as const,
  app: app(),
  lifecycles: lifecycles(),
  templates: templates(),
};
const resolve = (over: Partial<Parameters<typeof resolveSettings>[0]> = {}) =>
  resolveSettings({ ...base, ...over });
const scopeOf = (yaml: string) => {
  const cfg = repoCfg(yaml);
  return { cfg, scope: matchScope(cfg, 'decisions/a/1.md')!.scope };
};

describe('matchScope', () => {
  const cfg = repoCfg(`records:
  - { id: broad, kind: ADR, path: decisions }
  - { id: deep, kind: ADR, path: decisions/fintech/payments }
  - { id: globbed, kind: RFC, path: "rfcs/**" }
  - { id: tie-a, kind: ADR, path: shared }
  - { id: tie-b, kind: ADR, path: shared }`);

  it('T-NODE-SET-1 treats a directory as dir/**/*.md and picks the most specific scope', () => {
    expect(
      matchScope(cfg, 'decisions/fintech/payments/0001-x.md')!.scope.id,
    ).toBe('deep');
    expect(matchScope(cfg, 'decisions/other/0001-x.md')!.scope.id).toBe(
      'broad',
    );
    expect(
      matchScope(cfg, 'decisions/fintech/payments/deeper/0001-x.md')!.scope.id,
    ).toBe('deep');
  });
  it('T-NODE-SET-1 honours explicit globs', () => {
    expect(matchScope(cfg, 'rfcs/2026/0001-x.md')!.scope.id).toBe('globbed');
    expect(matchScope(cfg, 'rfcs/x.txt')).toBeUndefined();
  });
  it('T-NODE-SET-1 breaks specificity ties by order and returns specificity', () => {
    const m = matchScope(cfg, 'shared/0001-x.md')!;
    expect(m.scope.id).toBe('tie-a');
    expect(m.specificity).toBe(1);
    expect(
      matchScope(cfg, 'decisions/fintech/payments/x.md')!.specificity,
    ).toBe(3);
  });
  it('T-NODE-SET-1 returns undefined when nothing matches and falls back to default scopes without config', () => {
    expect(matchScope(cfg, 'src/index.ts')).toBeUndefined();
    expect(matchScope(undefined, 'docs/adr/0001-x.md')!.scope).toMatchObject({
      id: 'default',
      kind: 'ADR',
    });
    expect(matchScope(undefined, 'rfcs/0001-x.md')!.scope).toMatchObject({
      id: 'default',
      kind: 'RFC',
    });
    expect(matchScope(undefined, 'README.md')).toBeUndefined();
  });
  it('T-NODE-SET-1 ignores trailing slashes in scope paths', () => {
    const c = repoCfg('records:\n  - { kind: ADR, path: "docs/adr/" }');
    expect(matchScope(c, 'docs/adr/0001-x.md')).toBeDefined();
  });
});

describe('resolveSettings', () => {
  it('T-NODE-SET-1 defaults only', () => {
    const r = resolve();
    expect(r).toMatchObject({
      kind: 'ADR',
      scopeId: 'default',
      location: 'service',
      numbering: 'sequential',
      numberingScope: 'scope',
      authoring: { mode: 'pr', target: 'ask' },
      tags: [],
      decisionFor: [],
      warnings: [],
    });
    expect(r.lifecycle.id).toBe('adr-default');
    expect(r.template).toBe('madr-4-full');
    expect(r.sources).toMatchObject({
      authoringMode: 'app',
      template: 'app',
      lifecycle: 'builtin',
      numbering: 'builtin',
    });
    expect(r.org).toBeUndefined();
    expect(r.owner).toBeUndefined();
  });

  it('T-NODE-SET-1 authoring mode and target precedence: repo > org > app', () => {
    expect(
      resolve({ org: { authoringMode: 'db', authoringTarget: 'central' } })
        .authoring,
    ).toEqual({ mode: 'db', target: 'central' });
    const repo = repoCfg('authoring: { mode: readonly, target: component }');
    const r = resolve({
      org: { authoringMode: 'db', authoringTarget: 'central' },
      repo,
    });
    expect(r.authoring).toEqual({ mode: 'readonly', target: 'component' });
    expect(r.sources).toMatchObject({
      authoringMode: 'repo',
      authoringTarget: 'repo',
    });
    expect(resolve({ org: { authoringMode: 'db' } }).sources).toMatchObject({
      authoringMode: 'org',
      authoringTarget: 'app',
    });
  });

  it('T-NODE-SET-1 owner and org: frontmatter > scope > repo', () => {
    const { cfg, scope } = scopeOf(`org: "group:default/repo-org"
owner: "group:default/repo-owner"
records:
  - { id: s, kind: ADR, path: decisions, org: "group:default/scope-org", owner: "group:default/scope-owner" }`);
    expect(resolve({ repo: cfg, scope }).org).toBe('group:default/scope-org');
    expect(
      resolve({
        repo: cfg,
        scope,
        frontmatter: {
          org: 'group:default/fm-org',
          owner: 'group:default/fm-owner',
        },
      }),
    ).toMatchObject({
      org: 'group:default/fm-org',
      owner: 'group:default/fm-owner',
      sources: { org: 'frontmatter', owner: 'frontmatter' },
    });
    expect(resolve({ repo: cfg, scope }).sources).toMatchObject({
      org: 'scope',
      owner: 'scope',
    });
    expect(
      resolve({
        repo: repoCfg(
          'org: "group:default/repo-org"\nowner: "group:default/repo-owner"',
        ),
      }),
    ).toMatchObject({
      org: 'group:default/repo-org',
      owner: 'group:default/repo-owner',
      sources: { org: 'repo', owner: 'repo' },
    });
  });

  it('T-NODE-SET-1 tags are the lower-cased, de-duplicated union of every layer', () => {
    const { cfg, scope } = scopeOf(
      'tags: [Payments, Core]\nrecords:\n  - { id: s, kind: ADR, path: decisions, tags: [core, Events] }',
    );
    expect(
      resolve({ repo: cfg, scope, frontmatter: { tags: ['EVENTS', 'extra'] } })
        .tags,
    ).toEqual(['events', 'extra', 'core', 'payments']);
  });

  it('T-NODE-SET-1 decisionFor is the union of scope and frontmatter links', () => {
    const { cfg, scope } = scopeOf(
      'records:\n  - { id: s, kind: ADR, path: decisions, decisionFor: ["component:default/a"] }',
    );
    const fm = {
      links: {
        supersedes: [],
        supersededBy: [],
        relatesTo: [],
        decisionFor: ['component:default/b', 'component:default/a'],
      },
    };
    expect(resolve({ repo: cfg, scope, frontmatter: fm }).decisionFor).toEqual([
      'component:default/b',
      'component:default/a',
    ]);
  });

  it('T-NODE-SET-1 template precedence scope > org > app, skipping unknown ids', () => {
    const { cfg, scope } = scopeOf(
      'records:\n  - { id: s, kind: ADR, path: decisions, template: nygard }',
    );
    expect(
      resolve({
        repo: cfg,
        scope,
        org: { defaultTemplate: { ADR: 'merson' } },
      }),
    ).toMatchObject({ template: 'nygard', sources: { template: 'scope' } });
    expect(
      resolve({ org: { defaultTemplate: { ADR: 'merson' } } }),
    ).toMatchObject({ template: 'merson', sources: { template: 'org' } });
    expect(
      resolve({ org: { defaultTemplate: { ADR: 'does-not-exist' } } }),
    ).toMatchObject({ template: 'madr-4-full', sources: { template: 'app' } });
    expect(resolve({ app: app({ templates: {} }) }).template).toBeUndefined();
  });

  it('T-NODE-SET-1 lifecycle precedence: scope > org > template > app > builtin', () => {
    const second: Lifecycle = { ...arb, id: 'other-lc' };
    const lcs = lifecycles();
    lcs.register(second);
    const { cfg, scope } = scopeOf(
      'records:\n  - { id: s, kind: ADR, path: decisions, lifecycle: other-lc }',
    );
    const common = { ...base, lifecycles: lcs };
    expect(
      resolveSettings({
        ...common,
        repo: cfg,
        scope,
        org: { lifecycle: { ADR: 'acme-arb' } },
      }).lifecycle.id,
    ).toBe('other-lc');
    expect(
      resolveSettings({ ...common, org: { lifecycle: { ADR: 'acme-arb' } } }),
    ).toMatchObject({
      lifecycle: { id: 'acme-arb' },
      sources: { lifecycle: 'org' },
    });
    expect(
      resolveSettings({
        ...common,
        app: app({
          templates: { ADR: 'acme-tpl' },
          lifecycles: { ADR: 'other-lc' },
        }),
      }),
    ).toMatchObject({
      lifecycle: { id: 'acme-arb' },
      sources: { lifecycle: 'template' },
    });
    expect(
      resolveSettings({
        ...common,
        app: app({ lifecycles: { ADR: 'other-lc' } }),
      }),
    ).toMatchObject({
      lifecycle: { id: 'other-lc' },
      sources: { lifecycle: 'app' },
    });
    expect(resolveSettings({ ...common }).sources.lifecycle).toBe('builtin');
  });

  it('T-NODE-SET-1 an unknown lifecycle id warns and falls back to the next layer', () => {
    const { cfg, scope } = scopeOf(
      'records:\n  - { id: s, kind: ADR, path: decisions, lifecycle: ghost }',
    );
    const r = resolve({
      repo: cfg,
      scope,
      org: { lifecycle: { ADR: 'acme-arb' } },
    });
    expect(r.lifecycle.id).toBe('acme-arb');
    expect(r.warnings).toEqual(['UNKNOWN_LIFECYCLE']);
    const twice = resolve({
      repo: cfg,
      scope,
      org: { lifecycle: { ADR: 'ghost2' } },
    });
    expect(twice.lifecycle.id).toBe('adr-default');
    expect(twice.warnings).toEqual(['UNKNOWN_LIFECYCLE']);
  });

  it('T-NODE-SET-11 a template found in the text gives its lifecycle', () => {
    const r = resolve({ detectedTemplate: 'acme-tpl' });
    expect(r.lifecycle.id).toBe('acme-arb');
    expect(r.sources.lifecycle).toBe('template');
  });

  it('T-NODE-SET-11 a template found in the text wins over the app default template, which only names a template for a record that detection cannot place', () => {
    const r = resolve({
      detectedTemplate: 'madr-4-full',
      app: app({ templates: { ADR: 'acme-tpl' } }),
    });
    expect(r.lifecycle.id).toBe('adr-default');
    const named = resolve({ app: app({ templates: { ADR: 'acme-tpl' } }) });
    expect(named.lifecycle.id).toBe('acme-arb');
  });

  it('T-NODE-SET-11 a folder or an organisation unit still wins over the template', () => {
    const { cfg, scope } = scopeOf(
      'records:\n  - { id: s, kind: ADR, path: decisions, lifecycle: adr-default }',
    );
    expect(
      resolve({ detectedTemplate: 'acme-tpl', repo: cfg, scope }).sources
        .lifecycle,
    ).toBe('scope');
    expect(
      resolve({
        detectedTemplate: 'acme-tpl',
        org: { lifecycle: { ADR: 'adr-default' } },
      }).sources.lifecycle,
    ).toBe('org');
  });

  it('T-NODE-SET-11 ignores a template that is unknown, of the other kind, or has no lifecycle of its own', () => {
    for (const detectedTemplate of ['ghost', 'rfc-rust', 'nygard', 'unknown']) {
      const r = resolve({ detectedTemplate });
      expect(r.lifecycle.id).toBe('adr-default');
      expect(r.warnings).toEqual([]);
    }
  });

  it('T-NODE-SET-11 warns, and falls back, when the lifecycle of the template is not registered', () => {
    const templatesWithGhost = templates();
    templatesWithGhost.setDefaultLifecycle('acme-tpl', 'ghost');
    const r = resolve({
      detectedTemplate: 'acme-tpl',
      templates: templatesWithGhost,
    });
    expect(r.lifecycle.id).toBe('adr-default');
    expect(r.warnings).toEqual(['UNKNOWN_LIFECYCLE']);
  });

  it('T-NODE-SET-1 RFC records use the RFC defaults', () => {
    const r = resolve({ kind: 'RFC' });
    expect(r.lifecycle.id).toBe('rfc-default');
    expect(r.template).toBe('rfc-rust');
  });

  it('T-NODE-SET-1 numbering comes from the scope', () => {
    const { cfg, scope } = scopeOf(
      'records:\n  - { id: s, kind: ADR, path: decisions, numbering: date, numberingScope: repo }',
    );
    expect(resolve({ repo: cfg, scope })).toMatchObject({
      numbering: 'date',
      numberingScope: 'repo',
      sources: { numbering: 'scope', numberingScope: 'scope' },
      scopeId: 's',
    });
  });

  it('T-NODE-SET-1 location: explicit repo value, then derived from the scopes', () => {
    expect(resolve({ repo: repoCfg('location: central') })).toMatchObject({
      location: 'central',
      sources: { location: 'repo' },
    });
    const two = repoCfg(
      'records:\n  - {kind: ADR, path: a, org: "group:default/x"}\n  - {kind: ADR, path: b, org: "group:default/y"}',
    );
    expect(resolve({ repo: two })).toMatchObject({
      location: 'central',
      sources: { location: 'builtin' },
    });
  });

  it('T-NODE-SET-1 confluence enabled and mode: repo > org > app', () => {
    expect(resolve().publish.confluence).toMatchObject({
      enabled: false,
      mode: 'auto',
    });
    expect(
      resolve({ org: { confluence: { enabled: true, mode: 'manual' } } })
        .publish.confluence,
    ).toMatchObject({ enabled: true, mode: 'manual' });
    const repo = repoCfg(
      'publish: { confluence: { enabled: false, mode: auto } }',
    );
    const r = resolve({
      repo,
      org: { confluence: { enabled: true, mode: 'manual' } },
    });
    expect(r.publish.confluence).toMatchObject({
      enabled: false,
      mode: 'auto',
    });
    expect(r.sources).toMatchObject({
      confluenceEnabled: 'repo',
      confluenceMode: 'repo',
    });
  });

  it('T-NODE-SET-1 allowPrivate is read only from the org or app layer', () => {
    expect(resolve().publish.confluence.allowPrivate).toBe(false);
    expect(
      resolve({
        app: app({ confluence: { ...app().confluence, allowPrivate: true } }),
      }).publish.confluence,
    ).toMatchObject({ allowPrivate: true });
    expect(
      resolve({ org: { confluence: { allowPrivate: true } } }).sources
        .confluenceAllowPrivate,
    ).toBe('org');
    // a repo YAML cannot enable it, even if it tries
    const sneaky = {
      ...repoCfg('publish: { confluence: { enabled: true } }'),
    } as any;
    sneaky.publish.confluence.allowPrivate = true;
    expect(resolve({ repo: sneaky }).publish.confluence.allowPrivate).toBe(
      false,
    );
  });

  it('T-NODE-SET-1 confluence space: repo value only if allow-listed, else org, else app default', () => {
    const allowed = repoCfg(
      'publish: { confluence: { space: PAY, parentPageId: "123" } }',
    );
    expect(resolve({ repo: allowed }).publish.confluence).toMatchObject({
      space: 'PAY',
      parentPageId: '123',
    });
    const rejected = repoCfg('publish: { confluence: { space: EVIL } }');
    expect(resolve({ repo: rejected }).publish.confluence.space).toBe('ARCH');
    expect(
      resolve({ repo: rejected, org: { confluence: { space: 'PAY' } } }),
    ).toMatchObject({
      publish: { confluence: { space: 'PAY' } },
      sources: { confluenceSpace: 'org' },
    });
    expect(
      resolve({
        app: app({
          confluence: { ...app().confluence, defaultSpace: undefined },
        }),
      }).publish.confluence.space,
    ).toBeUndefined();
  });

  it('T-NODE-SET-1 parentPageId comes from the repo only', () => {
    expect(resolve().publish.confluence.parentPageId).toBeUndefined();
  });

  it('T-NODE-SET-1 reports the scope id of the matched scope', () => {
    const { cfg, scope } = scopeOf(
      'records:\n  - { id: payments, kind: ADR, path: decisions }',
    );
    expect(resolve({ repo: cfg, scope }).scopeId).toBe('payments');
  });
});
