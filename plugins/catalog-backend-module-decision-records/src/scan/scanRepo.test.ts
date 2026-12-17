import { buildEntity } from './toEntity';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import {
  LifecycleRegistry,
  TemplateRegistry,
  parseRepoConfig,
} from '@gpachnanda/plugin-decision-records-common';
import {
  AppDefaults,
  OrgRule,
  OrgUnit,
  RepoRef,
} from '@gpachnanda/plugin-decision-records-node';
import { LocalRepoFiles } from '../files';
import { RepoFiles } from '../files/types';
import { LocalScmProvider } from '../local';
import { createParseCache } from './parseCache';
import { DEFAULT_STUBS } from './stubs';
import { ScanDeps, scanRepo } from './scanRepo';

const FILL =
  'Lorem ipsum dolor sit amet, consectetur adipiscing elit sed do eiusmod.';
const repo: RepoRef = {
  scm: 'github',
  host: 'github.com',
  owner: 'acme',
  name: 'architecture',
  defaultBranch: 'main',
};
const adr = (fm: string, title: string, extra = '') =>
  `---\n${fm}\n---\n\n# ${title}\n\n## Context and Problem Statement\n\n${FILL}\n\n## Considered Options\n\n${FILL}\n\n## Decision Outcome\n\n${FILL}\n${extra}`;

jest.mock('./toEntity', () => {
  const actual = jest.requireActual('./toEntity');
  return { ...actual, buildEntity: jest.fn(actual.buildEntity) };
});

describe('scanRepo', () => {
  let root: string;
  let out: string;
  const put = (path: string, content: string) => {
    const abs = join(root, 'acme', 'architecture', path);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, content);
  };
  const app: AppDefaults = {
    authoring: { mode: 'pr', target: 'ask' },
    templates: { ADR: 'madr-4-full', RFC: 'rfc-rust' },
    lifecycles: {},
    confluence: {
      enabled: false,
      mode: 'auto',
      allowedSpaces: [],
      allowPrivate: false,
    },
  };
  const deps = (over: Partial<ScanDeps> = {}): ScanDeps => ({
    provider: new LocalScmProvider({ root, outDir: out, salt: 'salt' }),
    files: new LocalRepoFiles(root),
    templates: new TemplateRegistry(),
    lifecycles: new LifecycleRegistry(),
    app,
    units: [],
    rules: [],
    namespace: 'default',
    repoSlug: 'architecture',
    cache: createParseCache(100),
    logger: { warn: jest.fn() },
    ...over,
  });
  const scan = async (d = deps(), opts = {}) => {
    const r = await scanRepo(repo, d, opts);
    if (r.skipped) throw new Error('unexpected skip');
    return r;
  };
  const byName = (records: Awaited<ReturnType<typeof scan>>['records']) =>
    Object.fromEntries(records.map(r => [r.entity.metadata.name, r.entity]));

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'dr-scan-'));
    out = mkdtempSync(join(tmpdir(), 'dr-scan-out-'));
    mkdirSync(join(root, 'acme', 'architecture'), { recursive: true });
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
    rmSync(out, { recursive: true, force: true });
  });

  it('T-CAT-ENT-10 asks the provider who may see a repository that was listed without saying', async () => {
    put('docs/adr/0001-a.md', adr('status: accepted', 'A'));
    const visibility = async (provider: LocalScmProvider) =>
      (await scan(deps({ provider }))).records[0].entity.metadata.annotations![
        'decisions.backstage.io/repo-visibility'
      ];
    const local = (v?: 'internal') =>
      new LocalScmProvider({ root, outDir: out, salt: 's', visibility: v });
    expect(await visibility(local('internal'))).toBe('internal');
    expect(await visibility(local())).toBe('private');
    const broken = local('internal');
    broken.getVisibility = async () => {
      throw new Error('no access');
    };
    expect(await visibility(broken)).toBe('private');
  });

  it('T-CAT-SCAN-3 a repo without config uses the default scopes and ignores other files', async () => {
    put(
      'docs/adr/0001-first.md',
      adr('status: accepted\nowner: group:default/team-a', 'First'),
    );
    put('docs/adr/README.md', '# index');
    put(
      'rfcs/0002-second.md',
      `---\nstatus: review\nowner: team-b\n---\n# Second\n\n## Summary\n\n${FILL}\n`,
    );
    put('src/notes.md', '# not a record');
    const r = await scan();
    expect(r.records.map(x => x.entity.metadata.name).sort()).toEqual([
      'architecture-adr-0001',
      'architecture-rfc-0002',
    ]);
    const e = byName(r.records);
    expect(e['architecture-adr-0001'].spec).toMatchObject({
      number: 1,
      status: 'accepted',
      owner: 'group:default/team-a',
      location: 'service',
      scope: 'default',
    });
    expect(e['architecture-rfc-0002']).toMatchObject({
      kind: 'RFC',
      spec: {
        status: 'review',
        statusCategory: 'open',
        owner: 'group:default/team-b',
        lifecycle: 'rfc-default',
      },
    });
  });

  it('T-CAT-SCAN-9 applies the configured rules and types: the entity carries its type and the findings of its level', async () => {
    put(
      'docs/adr/0001-first.md',
      adr('status: accepted\ntype: security', 'First'),
    );
    put(
      'docs/adr/0002-second.md',
      adr(
        'status: accepted\ntype: technical\nowner: group:default/a',
        'Second',
      ),
    );
    const policy = {
      disabled: ['MISSING_REQUIRED_SECTION'],
      types: {
        security: {
          kind: 'ADR' as const,
          custom: [
            {
              code: 'SEC_OWNER',
              check: 'frontmatter-required' as const,
              field: 'owner',
            },
          ],
        },
        technical: { kind: 'ADR' as const },
      },
    };
    const e = byName((await scan(deps({ policy }))).records);
    const first = e['architecture-adr-0001'].spec as any;
    const second = e['architecture-adr-0002'].spec as any;
    expect(first.type).toBe('security');
    expect(first.warnings.map((w: any) => w.code)).toContain('SEC_OWNER');
    expect(second.type).toBe('technical');
    expect((second.warnings ?? []).map((w: any) => w.code)).not.toContain(
      'SEC_OWNER',
    );
    expect((first.warnings ?? []).map((w: any) => w.code)).not.toContain(
      'MISSING_REQUIRED_SECTION',
    );
  });

  it('T-CAT-SCAN-3 a central repo with scopes applies org, owner and per-scope identity', async () => {
    put(
      '.backstage/decisions.yaml',
      `records:
  - { id: fintech-payments, kind: ADR, path: decisions/fintech/payments, org: "group:default/fintech-payments", owner: "group:default/payments-core", tags: [payments] }
  - { id: platform-infra, kind: ADR, path: decisions/platform/infra, org: "group:default/platform-infra", owner: "group:default/infra-team" }
location: central
`,
    );
    put(
      'decisions/fintech/payments/0007-kafka.md',
      adr('status: accepted', 'Kafka'),
    );
    put(
      'decisions/platform/infra/0007-mesh.md',
      adr('status: accepted\nowner: group:default/sre', 'Mesh'),
    );
    const e = byName((await scan()).records);
    expect(Object.keys(e).sort()).toEqual([
      'architecture-fintech-payments-adr-0007',
      'architecture-platform-infra-adr-0007',
    ]);
    expect(e['architecture-fintech-payments-adr-0007'].spec).toMatchObject({
      org: 'group:default/fintech-payments',
      owner: 'group:default/payments-core',
      location: 'central',
      scope: 'fintech-payments',
    });
    expect(e['architecture-fintech-payments-adr-0007'].metadata.tags).toContain(
      'payments',
    );
    // frontmatter wins over the scope
    expect(e['architecture-platform-infra-adr-0007'].spec.owner).toBe(
      'group:default/sre',
    );
  });

  it('T-CAT-SCAN-2 inline app-config repo config is used when the repo has no file, and the file wins when valid', async () => {
    put('adr-here/0001-x.md', adr('status: accepted', 'X'));
    const inline = parseRepoConfig(
      'records:\n  - { id: inl, kind: ADR, path: adr-here, owner: "group:default/inline-owner" }',
    ).config!;
    const first = byName((await scan(deps({ inlineConfig: inline }))).records);
    expect(first['architecture-inl-adr-0001'].spec.owner).toBe(
      'group:default/inline-owner',
    );
    put(
      '.backstage/decisions.yaml',
      'records:\n  - { id: filecfg, kind: ADR, path: adr-here, owner: "group:default/file-owner" }',
    );
    const second = byName((await scan(deps({ inlineConfig: inline }))).records);
    expect(second['architecture-filecfg-adr-0001'].spec.owner).toBe(
      'group:default/file-owner',
    );
  });

  it('T-CAT-SCAN-2 an invalid config file is reported and the inline config or defaults stay in force', async () => {
    put('docs/adr/0001-x.md', adr('status: accepted', 'X'));
    put('.backstage/decisions.yaml', 'bogus: true');
    const r = await scan();
    expect(r.repoWarnings.join(' ')).toMatch(/decisions\.yaml/);
    expect(r.records).toHaveLength(1);
  });

  it('T-CAT-SCAN-1 options are optional', async () => {
    put('docs/adr/0001-x.md', adr('status: accepted', 'X'));
    const r = await scanRepo(repo, deps());
    expect(r.skipped).toBe(false);
  });

  it('T-CAT-SCAN-1 an unchanged head sha is skipped unless forced', async () => {
    put('docs/adr/0001-x.md', adr('status: accepted', 'X'));
    const d = deps();
    const first = await scan(d);
    const again = await scanRepo(repo, d, { previousHeadSha: first.headSha });
    expect(again).toEqual({ skipped: true, headSha: first.headSha });
    const forced = await scanRepo(repo, d, {
      previousHeadSha: first.headSha,
      force: true,
    });
    expect(forced.skipped).toBe(false);
    const changed = await scanRepo(repo, d, { previousHeadSha: 'different' });
    expect(changed.skipped).toBe(false);
  });

  it('T-CAT-SCAN-3 resolves shorthand and path links within the repo, adds reverse supersession and warns on unresolved links', async () => {
    put('docs/adr/0001-old.md', adr('status: superseded', 'Old'));
    put(
      'docs/adr/0002-new.md',
      adr(
        'status: accepted\nsupersedes: [ADR-0001]\nrelates-to: ["0001-old.md", ADR-0099, "rfc:default/ext"]\ndecision-for: [component:default/payments-api, ADR-0001]\nimplements-rfc: RFC-0005',
        'New',
      ),
    );
    put(
      'rfcs/0005-proposal.md',
      `---\nstatus: accepted\n---\n# Proposal\n\n## Summary\n\n${FILL}\n`,
    );
    const e = byName((await scan()).records);
    const n = e['architecture-adr-0002'].spec;
    expect(n.supersedes).toEqual(['adr:default/architecture-adr-0001']);
    expect(n.relatesTo).toEqual([
      'adr:default/architecture-adr-0001',
      'rfc:default/ext',
    ]);
    expect(n.decisionFor).toEqual(['component:default/payments-api']);
    expect(n.implementsRfc).toBe('rfc:default/architecture-rfc-0005');
    expect(n.warnings!.map(w => w.message).join('|')).toMatch(/ADR-0099/);
    expect(n.warnings!.map(w => w.message).join('|')).toMatch(/ADR-0001/);
    expect(e['architecture-adr-0001'].spec.supersededBy).toEqual([
      'adr:default/architecture-adr-0002',
    ]);
  });

  it('T-CAT-SCAN-3 a link written as superseded-by also adds the reverse supersedes', async () => {
    put(
      'docs/adr/0001-old.md',
      adr('status: superseded\nsuperseded-by: ["0002-new.md"]', 'Old'),
    );
    put('docs/adr/0002-new.md', adr('status: accepted', 'New'));
    const e = byName((await scan()).records);
    expect(e['architecture-adr-0001'].spec.supersededBy).toEqual([
      'adr:default/architecture-adr-0002',
    ]);
    expect(e['architecture-adr-0002'].spec.supersedes).toEqual([
      'adr:default/architecture-adr-0001',
    ]);
  });

  it('T-CAT-SCAN-3 shorthand references prefer the same scope, then a unique match elsewhere, never an ambiguous one', async () => {
    put(
      '.backstage/decisions.yaml',
      'records:\n  - { id: a, kind: ADR, path: a }\n  - { id: b, kind: ADR, path: b }',
    );
    put(
      'a/0001-x.md',
      adr('status: accepted\nrelates-to: [ADR-0001, ADR-0002]', 'A1'),
    );
    put('b/0001-x.md', adr('status: accepted', 'B1'));
    put('b/0002-y.md', adr('status: accepted', 'B2'));
    const e = byName((await scan()).records);
    expect(e['architecture-a-adr-0001'].spec.relatesTo).toEqual([
      'adr:default/architecture-a-adr-0001',
      'adr:default/architecture-b-adr-0002',
    ]);
    put('c/0001-x.md', adr('status: accepted\nrelates-to: [ADR-0001]', 'C1'));
    put(
      '.backstage/decisions.yaml',
      'records:\n  - { id: a, kind: ADR, path: a }\n  - { id: b, kind: ADR, path: b }\n  - { id: c, kind: ADR, path: c }',
    );
    const e2 = byName((await scan()).records);
    // c has its own ADR-0001, so the reference stays in scope c
    expect(e2['architecture-c-adr-0001'].spec.relatesTo).toEqual([
      'adr:default/architecture-c-adr-0001',
    ]);
    put('d/0009-z.md', adr('status: accepted\nrelates-to: [ADR-0001]', 'D9'));
    put(
      '.backstage/decisions.yaml',
      'records:\n  - { id: a, kind: ADR, path: a }\n  - { id: b, kind: ADR, path: b }\n  - { id: d, kind: ADR, path: d }',
    );
    rmSync(join(root, 'acme', 'architecture', 'c'), { recursive: true });
    const e3 = byName((await scan()).records);
    expect(e3['architecture-d-adr-0009'].spec.relatesTo).toBeUndefined();
    expect(
      e3['architecture-d-adr-0009'].spec.warnings!.map(w => w.message).join(),
    ).toMatch(/ADR-0001/);
  });

  it('T-CAT-SCAN-3 duplicate numbers in one scope get distinct names and a warning', async () => {
    put('docs/adr/0003-a.md', adr('status: accepted', 'A'));
    put('docs/adr/0003-b.md', adr('status: accepted', 'B'));
    const r = await scan();
    const names = r.records.map(x => x.entity.metadata.name);
    expect(new Set(names).size).toBe(2);
    expect(
      r.records.some(x =>
        x.entity.spec.warnings?.some(w => w.code === 'DUPLICATE_NUMBER'),
      ),
    ).toBe(true);
  });

  it('T-CAT-ENT-2 a missing owner becomes group:default/unknown with a warning, and invalid refs are dropped', async () => {
    put('docs/adr/0001-x.md', adr('status: accepted', 'X'));
    put(
      'docs/adr/0002-y.md',
      adr('status: accepted\nowner: "not a valid ref!"\norg: "bad org?"', 'Y'),
    );
    const e = byName((await scan()).records);
    expect(e['architecture-adr-0001'].spec.owner).toBe('group:default/unknown');
    expect(
      e['architecture-adr-0001'].spec.warnings!.some(
        w => w.code === 'BROKEN_LINK' && /owner/.test(w.message),
      ),
    ).toBe(true);
    expect(e['architecture-adr-0002'].spec.owner).toBe('group:default/unknown');
    expect(e['architecture-adr-0002'].spec.org).toBeUndefined();
  });

  it('T-CAT-ORGMAP-1 maps the org with rules when no layer names one, and applies the unit settings', async () => {
    put('decisions/payments/0001-x.md', adr('status: ratified by arb', 'X'));
    put(
      '.backstage/decisions.yaml',
      'records:\n  - { id: p, kind: ADR, path: decisions/payments, owner: "group:default/o" }',
    );
    const units: OrgUnit[] = [
      {
        id: 'fintech-payments',
        name: 'Payments',
        type: 'sub-org',
        settings: { lifecycle: { ADR: 'acme-arb' } },
      },
    ];
    const rules: OrgRule[] = [
      {
        id: 'r',
        unitId: 'fintech-payments',
        kind: 'central-path',
        value: 'github.com/acme/architecture:decisions/payments/**',
        priority: 1,
      },
    ];
    const lifecycles = new LifecycleRegistry();
    lifecycles.register({
      id: 'acme-arb',
      kind: 'ADR',
      title: 'ARB',
      initial: 'proposed',
      statuses: [
        { id: 'proposed', label: 'Proposed', category: 'open' },
        { id: 'ratified', label: 'Ratified by ARB', category: 'accepted' },
      ],
    });
    const e = byName((await scan(deps({ units, rules, lifecycles }))).records);
    expect(e['architecture-p-adr-0001'].spec).toMatchObject({
      org: 'group:default/fintech-payments',
      lifecycle: 'acme-arb',
      status: 'ratified',
      statusCategory: 'accepted',
    });
  });

  it('T-CAT-ENT-2 an owner that cannot be parsed as an entity reference is replaced', async () => {
    put('docs/adr/0001-x.md', adr('status: accepted\nowner: "group:"', 'X'));
    expect(
      byName((await scan()).records)['architecture-adr-0001'].spec.owner,
    ).toBe('group:default/unknown');
  });

  it('T-CAT-ORGMAP-3 topic rules fetch the repository metadata once, lazily', async () => {
    put('docs/adr/0001-x.md', adr('status: accepted', 'X'));
    put('docs/adr/0002-y.md', adr('status: accepted', 'Y'));
    put('.repo.json', JSON.stringify({ topics: ['team-payments'] }));
    const d = deps({
      rules: [
        {
          id: 'r',
          unitId: 'payments',
          kind: 'github-topic',
          value: 'team-payments',
          priority: 1,
        },
      ],
    });
    const meta = jest.spyOn(d.provider, 'getRepoMetadata');
    const e = byName((await scan(d)).records);
    expect(e['architecture-adr-0001'].spec.org).toBe('group:default/payments');
    expect(meta).toHaveBeenCalledTimes(1);
  });

  it('T-CAT-SCAN-3 the app default template does not override detection: a record laid out like another template is detected as that one, and an unrecognisable one is unknown (COM-PARSE-12)', async () => {
    const sec = (h: string) => `## ${h}\n\n${FILL}\n\n`;
    put(
      'rfcs/0003-design.md',
      `---\nstatus: review\nowner: team-b\n---\n# Design\n\n${[
        'Goals',
        'Non-goals',
        'Design',
        'Alternatives considered',
      ]
        .map(sec)
        .join('')}`,
    );
    put(
      'rfcs/0004-odd.md',
      `---\nstatus: review\nowner: team-b\n---\n# Odd\n\n${[
        'Intro',
        'Background',
      ]
        .map(sec)
        .join('')}`,
    );
    const e = byName((await scan()).records);
    expect(e['architecture-rfc-0003'].spec.template).toBe('rfc-design-doc');
    expect(e['architecture-rfc-0004'].spec.template).toBe('unknown');
  });

  it('T-CAT-SCAN-3 works when the app config names no default template', async () => {
    put('docs/adr/0001-x.md', adr('status: accepted', 'X'));
    const r = await scan(deps({ app: { ...app, templates: {} } }));
    expect(r.records).toHaveLength(1);
  });

  it('T-CAT-ORGMAP-1 an org unit whose settings leave the lifecycle unchanged does not re-parse', async () => {
    put(
      'docs/adr/0001-x.md',
      adr('status: accepted\norg: group:default/fin', 'X'),
    );
    const d = deps({
      units: [
        {
          id: 'fin',
          name: 'Fin',
          type: 'org',
          settings: { authoringMode: 'db' },
        },
      ],
    });
    const set = jest.spyOn(d.cache, 'set');
    const r = await scan(d);
    expect(r.records[0].entity.spec.org).toBe('group:default/fin');
    expect(set).toHaveBeenCalledTimes(1);
  });

  it('T-CAT-SCAN-3 a reference named twice, or declared from both sides, appears once', async () => {
    put(
      'docs/adr/0001-old.md',
      adr('status: superseded\nsuperseded-by: ["0002-new.md"]', 'Old'),
    );
    put(
      'docs/adr/0002-new.md',
      adr(
        'status: accepted\nsupersedes: ["0001-old.md"]\nrelates-to: ["0001-old.md", ADR-0001]',
        'New',
      ),
    );
    const e = byName((await scan()).records);
    expect(e['architecture-adr-0002'].spec.relatesTo).toEqual([
      'adr:default/architecture-adr-0001',
    ]);
    expect(e['architecture-adr-0002'].spec.supersedes).toEqual([
      'adr:default/architecture-adr-0001',
    ]);
    expect(e['architecture-adr-0001'].spec.supersededBy).toEqual([
      'adr:default/architecture-adr-0002',
    ]);
  });

  it('T-CAT-SCAN-5 attaches the activity summary of each record', async () => {
    put('docs/adr/0001-x.md', adr('status: accepted', 'X'));
    put('docs/adr/0002-y.md', adr('status: accepted', 'Y'));
    put(
      '.activity.json',
      JSON.stringify({
        cursor: 'c',
        commits: [
          {
            sha: 'a'.repeat(40),
            path: 'docs/adr/0001-x.md',
            authorHash: 'h',
            date: '2026-11-03T10:00:00Z',
          },
        ],
        pullRequests: [
          {
            number: 5,
            url: 'u',
            state: 'merged',
            title: 't',
            paths: ['docs/adr/0001-x.md'],
            openedAt: '2026-11-01T00:00:00Z',
            mergedAt: '2026-11-04T00:00:00Z',
            authorHash: 'h',
            reviewers: [],
            approvals: 2,
            commentCount: 9,
            reviewThreads: 4,
            resolvedThreads: 4,
            participants: 3,
          },
        ],
        branches: [],
      }),
    );
    const e = byName((await scan()).records);
    expect(e['architecture-adr-0001'].spec.activity).toMatchObject({
      commitCount: 1,
      prs: [{ number: 5, state: 'merged', commentCount: 9 }],
    });
    expect(e['architecture-adr-0002'].spec.activity).toBeUndefined();
  });

  it('T-CAT-SCAN-5 an activity failure is logged and does not stop the scan', async () => {
    put('docs/adr/0001-x.md', adr('status: accepted', 'X'));
    const d = deps();
    jest
      .spyOn(d.provider, 'getActivity')
      .mockRejectedValue(new Error('rate limited'));
    const r = await scan(d);
    expect(r.records).toHaveLength(1);
    expect(d.logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('activity'),
    );
  });

  it('T-CAT-SCAN-11 a redirect stub is left out and counted, and the log says which file', async () => {
    put('docs/adr/0001-first.md', adr('status: accepted', 'First'));
    put(
      'rfcs/0002-moved.md',
      'Moved to [elsewhere](https://example.com/design/2).\n',
    );
    const d = deps();
    const r = await scan(d);
    expect(r.records.map(x => x.entity.metadata.name)).toEqual([
      'architecture-adr-0001',
    ]);
    expect(r.stubsSkipped).toBe(1);
    expect(r.fileErrors).toBe(0);
    expect(d.logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('rfcs/0002-moved.md'),
    );
  });

  it('T-CAT-SCAN-11 turned off, a stub is a record like any other', async () => {
    put('rfcs/0002-moved.md', 'Moved to [elsewhere](https://example.com/2).\n');
    const r = await scan(deps({ stubs: { ...DEFAULT_STUBS, enabled: false } }));
    expect(r.records).toHaveLength(1);
    expect(r.stubsSkipped).toBe(0);
  });

  it('T-CAT-SCAN-12 a record that cannot be built is left out alone, and the log names its file and no content', async () => {
    put('docs/adr/0001-ok.md', adr('status: accepted', 'OK'));
    put('docs/adr/0002-bad.md', adr('status: accepted', 'BAD'));
    const real = jest.requireActual('./toEntity').buildEntity;
    jest.mocked(buildEntity).mockImplementation(input => {
      if (input.filePath.includes('0002-bad'))
        throw new Error('cannot build\nsecret text of the file');
      return real(input);
    });
    const d = deps();
    const warn = jest.spyOn(d.logger, 'warn');
    const r = await scan(d);
    jest.mocked(buildEntity).mockImplementation(real);
    expect(r.records.map(x => x.filePath)).toEqual(['docs/adr/0001-ok.md']);
    expect(r.fileErrors).toBe(1);
    const logged = warn.mock.calls.map(c => c[0]).join('\n');
    expect(logged).toContain('docs/adr/0002-bad.md: cannot build');
    expect(logged).not.toContain('secret text');
  });

  it('T-CAT-SCAN-6 a file that cannot be read is isolated and counted', async () => {
    put('docs/adr/0001-ok.md', adr('status: accepted', 'OK'));
    put('docs/adr/0002-bad.md', adr('status: accepted', 'BAD'));
    const real = new LocalRepoFiles(root);
    const files: RepoFiles = {
      ref: r => real.ref(r),
      listMarkdown: (r, d) => real.listMarkdown(r, d),
      readText: async (r, p) => {
        if (p.includes('0002-bad')) throw new Error('boom');
        return real.readText(r, p);
      },
    };
    const d = deps({ files });
    const r = await scan(d);
    expect(r.records.map(x => x.entity.metadata.name)).toEqual([
      'architecture-adr-0001',
    ]);
    expect(r.fileErrors).toBe(1);
    expect(d.logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('0002-bad'),
    );
  });

  it('T-CAT-SCAN-6 a file that disappears between listing and reading counts as an error', async () => {
    put('docs/adr/0001-ok.md', adr('status: accepted', 'OK'));
    const real = new LocalRepoFiles(root);
    const files: RepoFiles = {
      ref: r => real.ref(r),
      listMarkdown: async () => [
        'docs/adr/0001-ok.md',
        'docs/adr/0009-gone.md',
      ],
      readText: (r, p) => real.readText(r, p),
    };
    const r = await scan(deps({ files }));
    expect(r.records).toHaveLength(1);
    expect(r.fileErrors).toBe(1);
  });

  it('T-CAT-SCAN-4 identical content at the same path is parsed once across scans', async () => {
    put('docs/adr/0001-x.md', adr('status: accepted', 'X'));
    const cache = createParseCache(10);
    const get = jest.spyOn(cache, 'get');
    const set = jest.spyOn(cache, 'set');
    const d = deps({ cache });
    await scan(d);
    await scan(d);
    expect(set).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('T-CAT-SCAN-3 reports the frontmatter id and canonical of each record for mirror detection', async () => {
    put(
      'docs/adr/0001-x.md',
      adr(
        'status: accepted\nid: fintech/payments/adr-1\ncanonical: https://github.com/acme/payments-api/blob/main/docs/adr/0001-x.md',
        'X',
      ),
    );
    const r = await scan();
    expect(r.records[0]).toMatchObject({
      frontmatterId: 'fintech/payments/adr-1',
      canonical: expect.stringContaining('payments-api'),
      filePath: 'docs/adr/0001-x.md',
    });
    expect(r.records[0].entity.metadata.name).toBe('fintech-payments-adr-1');
  });

  it('T-CAT-SCAN-3 a glob scope lists from its literal base directory', async () => {
    put(
      '.backstage/decisions.yaml',
      'records:\n  - { id: all, kind: RFC, path: "rfcs/**" }',
    );
    put(
      'rfcs/2026/0001-x.md',
      `---\nstatus: draft\n---\n# X\n\n## Summary\n\n${FILL}\n`,
    );
    put(
      'rfcs/0002-y.md',
      `---\nstatus: draft\n---\n# Y\n\n## Summary\n\n${FILL}\n`,
    );
    expect((await scan()).records).toHaveLength(2);
  });

  it('T-CAT-SCAN-3 a repo with a glob scope rooted at the repository itself scans from the root', async () => {
    put(
      '.backstage/decisions.yaml',
      'records:\n  - { id: root, kind: ADR, path: "**/adr-*.md" }',
    );
    put('x/y/adr-0001.md', adr('status: accepted', 'Y'));
    expect((await scan()).records).toHaveLength(1);
  });
});
