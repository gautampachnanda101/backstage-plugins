import {
  DEFAULT_SCOPES,
  REPO_CONFIG_PATHS,
  effectiveLocation,
  isRecordFile,
  parseRepoConfig,
  resolveScopes,
} from './index';

const full = `
version: 1
location: central
records:
  - id: fintech-payments
    kind: ADR
    path: decisions/fintech/payments
    org: group:default/fintech-payments
    owner: group:default/payments-core
    template: madr-4-full
    lifecycle: acme-arb
    numbering: sequential
    numberingScope: scope
    decisionFor: [component:default/x]
    tags: [payments]
  - kind: RFC
    path: rfcs/**
authoring: { mode: pr, target: ask }
org: group:default/fintech
owner: group:default/a
tags: [a, b]
publish:
  confluence: { enabled: true, space: PAY, parentPageId: "123", mode: auto }
`;

describe('parseRepoConfig', () => {
  it('T-COM-CFG-1 parses a full valid config', () => {
    const r = parseRepoConfig(full);
    expect(r.errors).toEqual([]);
    expect(r.config?.records?.[0]).toMatchObject({
      id: 'fintech-payments',
      kind: 'ADR',
      numbering: 'sequential',
    });
    expect(r.config?.records?.[1]).toMatchObject({
      kind: 'RFC',
      numbering: 'sequential',
      numberingScope: 'scope',
    });
    expect(r.config?.publish?.confluence?.space).toBe('PAY');
  });

  it('T-COM-CFG-1 an empty file yields an empty valid config', () => {
    expect(parseRepoConfig('')).toEqual({ config: { version: 1 }, errors: [] });
    expect(parseRepoConfig('# just a comment\n').config).toEqual({
      version: 1,
    });
  });

  it('T-COM-CFG-2 rejects a YAML alias bomb', () => {
    const bomb = [
      'a: &a [x,x,x,x,x,x,x,x,x]',
      ...Array.from({ length: 60 }, (_, i) => `b${i}: *a`),
    ].join('\n');
    const r = parseRepoConfig(bomb);
    expect(r.config).toBeUndefined();
    expect(r.errors.length).toBeGreaterThan(0);
  });

  it('T-COM-CFG-2 rejects custom tags', () => {
    const r = parseRepoConfig(
      'records:\n  - kind: !!js/function ADR\n    path: a',
    );
    expect(r.config).toBeUndefined();
    expect(r.errors.length).toBeGreaterThan(0);
  });

  it('T-COM-CFG-2 reports YAML syntax errors', () => {
    const r = parseRepoConfig('records: [unclosed');
    expect(r.config).toBeUndefined();
    expect(r.errors[0]).toMatch(/yaml/i);
  });

  it('T-COM-CFG-3 rejects input larger than 64 KB', () => {
    const r = parseRepoConfig(`tags: [${'a,'.repeat(40000)}a]`);
    expect(r).toEqual({ errors: ['REPO_CONFIG_TOO_LARGE'] });
  });

  it('T-COM-CFG-3 measures size in bytes, not characters', () => {
    const r = parseRepoConfig(`# ${'é'.repeat(33000)}`);
    expect(r.errors).toEqual(['REPO_CONFIG_TOO_LARGE']);
  });

  it.each(['../x', 'a/../b', '/etc', 'a/..'])(
    'T-COM-CFG-4 rejects path %s',
    path => {
      const r = parseRepoConfig(
        `records:\n  - kind: ADR\n    path: ${JSON.stringify(path)}`,
      );
      expect(r.config).toBeUndefined();
      expect(r.errors.join(' ')).toMatch(/path/);
    },
  );

  it('T-COM-CFG-5 rejects unknown keys', () => {
    expect(parseRepoConfig('bogus: 1').errors.join(' ')).toMatch(
      /bogus|unrecognized/i,
    );
    expect(
      parseRepoConfig('records:\n  - kind: ADR\n    path: a\n    nope: 1')
        .config,
    ).toBeUndefined();
  });

  it('rejects a non-object top level and bad enum values', () => {
    expect(parseRepoConfig('- a\n- b').config).toBeUndefined();
    expect(parseRepoConfig('authoring: { mode: yolo }').config).toBeUndefined();
  });
});

describe('record files and defaults', () => {
  it('T-COM-CFG-6 isRecordFile truth table', () => {
    expect(isRecordFile('docs/adr/0001-x.md')).toBe(true);
    expect(isRecordFile('0001.MD')).toBe(true);
    expect(isRecordFile('docs/adr/README.md')).toBe(false);
    expect(isRecordFile('docs/adr/readme.md')).toBe(false);
    expect(isRecordFile('docs/adr/Index.md')).toBe(false);
    expect(isRecordFile('docs/adr/template.MD')).toBe(false);
    // a template is not a decision, whatever number or word the repository puts in front of "template"
    for (const t of [
      'adr-template.md',
      'adr000-template.md',
      '0000-template.md',
      'rfc-template.md',
      'ADR_Template.md',
    ])
      expect(isRecordFile(`docs/${t}`)).toBe(false);
    // but a decision that is about a template is a decision
    for (const t of [
      'use-template.md',
      '0005-use-template.md',
      'templates.md',
      'template-engine.md',
    ])
      expect(isRecordFile(`docs/${t}`)).toBe(true);
    expect(isRecordFile('docs/adr/image.png')).toBe(false);
    expect(isRecordFile('docs/adr/readme.md.txt')).toBe(false);
  });

  it('COM-CFG-5 DEFAULT_SCOPES equals the documented list', () => {
    expect(
      DEFAULT_SCOPES.filter(s => s.kind === 'ADR').map(s => s.path),
    ).toEqual([
      'docs/adr',
      'doc/adr',
      'docs/decisions',
      'docs/architecture/decisions',
      'adr',
      'decisions',
    ]);
    expect(
      DEFAULT_SCOPES.filter(s => s.kind === 'RFC').map(s => s.path),
    ).toEqual(['rfcs', 'docs/rfcs', 'rfc']);
  });

  it('REPO_CONFIG_PATHS are in the documented order', () => {
    expect(REPO_CONFIG_PATHS).toEqual([
      '.backstage/decisions.yaml',
      '.backstage/decisions.yml',
      'decisions.yaml',
    ]);
  });

  it('resolveScopes uses defaults with id "default" when no records are configured', () => {
    const scopes = resolveScopes(undefined);
    expect(scopes).toHaveLength(DEFAULT_SCOPES.length);
    expect(scopes.every(s => s.id === 'default')).toBe(true);
    expect(resolveScopes({ version: 1 })).toHaveLength(DEFAULT_SCOPES.length);
  });

  it('resolveScopes derives ids from paths and keeps configured scopes only', () => {
    const scopes = resolveScopes(parseRepoConfig(full).config);
    expect(scopes.map(s => s.id)).toEqual(['fintech-payments', 'rfcs']);
    expect(scopes[1]).toMatchObject({
      kind: 'RFC',
      numbering: 'sequential',
      numberingScope: 'scope',
    });
  });

  it('T-COM-CFG-7 location defaults to central with two orgs, otherwise service', () => {
    const two = parseRepoConfig(
      'records:\n  - {kind: ADR, path: a, org: "group:default/x"}\n  - {kind: ADR, path: b, org: "group:default/y"}',
    ).config;
    expect(effectiveLocation(two)).toBe('central');
    const same = parseRepoConfig(
      'records:\n  - {kind: ADR, path: a, org: "group:default/x"}\n  - {kind: ADR, path: b, org: "group:default/x"}',
    ).config;
    expect(effectiveLocation(same)).toBe('service');
    expect(effectiveLocation(undefined)).toBe('service');
    expect(effectiveLocation({ version: 1, location: 'central' })).toBe(
      'central',
    );
    expect(
      effectiveLocation(
        parseRepoConfig(
          'records:\n  - {kind: ADR, path: a}\n  - {kind: ADR, path: b}',
        ).config,
      ),
    ).toBe('service');
  });
});
