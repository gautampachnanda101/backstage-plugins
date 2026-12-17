import { entityKindSchemaValidator } from '@backstage/catalog-model';
import {
  LifecycleRegistry,
  TemplateRegistry,
  adrEntitySchema,
  parseRecord,
  resolveScopes,
} from '@gpachnanda/plugin-decision-records-common';
import {
  AppDefaults,
  RepoRef,
  resolveSettings,
  sha256Hex,
} from '@gpachnanda/plugin-decision-records-node';
import { buildEntity, sanitizeTags } from './toEntity';

const repo: RepoRef = {
  scm: 'github',
  host: 'github.com',
  owner: 'acme',
  name: 'architecture',
  defaultBranch: 'main',
};
const app: AppDefaults = {
  authoring: { mode: 'pr', target: 'ask' },
  templates: { ADR: 'madr-4-full' },
  lifecycles: {},
  confluence: {
    enabled: false,
    mode: 'auto',
    allowedSpaces: [],
    allowPrivate: false,
  },
};
const lifecycles = new LifecycleRegistry();
const templates = new TemplateRegistry();
const FILL = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit.';
const content = `---
status: accepted
date: 2026-11-09
tags: [Messaging, Event Bus!]
decision-makers: payments-core
---

# Adopt Kafka

## Context and Problem Statement

${FILL} This is the context paragraph that should become the description of the entity.

## Considered Options

${FILL}

## Decision Outcome

${FILL}
`;
const parsed = () =>
  parseRecord({
    content,
    path: 'decisions/fintech/0042-adopt-kafka.md',
    kind: 'ADR',
    lifecycle: lifecycles.defaultFor('ADR'),
    registry: templates,
  });
const validate = entityKindSchemaValidator(adrEntitySchema);

const build = (over: Record<string, unknown> = {}) => {
  const p = parsed();
  const settings = resolveSettings({
    kind: 'ADR',
    app,
    lifecycles,
    templates,
    scope: resolveScopes(undefined)[0],
    frontmatter: p,
  });
  return buildEntity({
    parsed: p,
    settings,
    repo,
    ref: 'main',
    filePath: 'decisions/fintech/0042-adopt-kafka.md',
    name: 'architecture-adr-0042',
    namespace: 'default',
    ownerRef: 'group:default/payments-core',
    orgRef: 'group:default/fintech-payments',
    contentHash: sha256Hex(content),
    links: { supersedes: [], supersededBy: [], relatesTo: [], decisionFor: [] },
    ...over,
  } as Parameters<typeof buildEntity>[0]);
};

describe('sanitizeTags', () => {
  it('T-CAT-ENT-1 lower-cases, replaces illegal characters, de-duplicates and limits to 30', () => {
    expect(
      sanitizeTags([
        'Messaging',
        'Event Bus!',
        'event-bus',
        '',
        '---',
        'C++ ',
        'a'.repeat(80),
      ]),
    ).toEqual(['messaging', 'event-bus', 'c++', 'a'.repeat(63)]);
    expect(
      sanitizeTags(Array.from({ length: 40 }, (_, i) => `t${i}`)),
    ).toHaveLength(30);
  });
});

describe('buildEntity', () => {
  it('T-CAT-ENT-1 produces an entity that validates against the ADR schema', () => {
    const e = build();
    expect(validate(e)).toBeTruthy();
    expect(e).toMatchObject({
      apiVersion: 'decisions.backstage.io/v1alpha1',
      kind: 'ADR',
      metadata: {
        name: 'architecture-adr-0042',
        namespace: 'default',
        title: 'Adopt Kafka',
        tags: ['messaging', 'event-bus', 'kafka'],
      },
      spec: {
        number: 42,
        status: 'accepted',
        statusCategory: 'accepted',
        lifecycle: 'adr-default',
        owner: 'group:default/payments-core',
        org: 'group:default/fintech-payments',
        template: 'madr-4-minimal',
        scope: 'default',
        location: 'service',
        deciders: ['payments-core'],
        date: '2026-11-09',
      },
    });
  });

  it("T-COM-TAG-5 adds the tags found from IT terms after the author's own, without duplicates", () => {
    const tags = build().metadata.tags as string[];
    expect(tags.slice(0, 2)).toEqual(['messaging', 'event-bus']);
    expect(tags).toContain('kafka');
    expect(new Set(tags).size).toBe(tags.length);
  });

  it('T-CAT-ENT-1 sets labels, annotations and links', () => {
    const m = build().metadata;
    expect(m.labels).toEqual({
      'decisions.backstage.io/status': 'accepted',
      'decisions.backstage.io/status-category': 'accepted',
      'decisions.backstage.io/location': 'service',
    });
    expect(m.annotations).toMatchObject({
      'backstage.io/view-url':
        'https://github.com/acme/architecture/blob/main/decisions/fintech/0042-adopt-kafka.md',
      'backstage.io/edit-url':
        'https://github.com/acme/architecture/edit/main/decisions/fintech/0042-adopt-kafka.md',
      'backstage.io/source-location':
        'url:https://github.com/acme/architecture/tree/main/decisions/fintech/',
      'backstage.io/managed-by-location':
        'url:https://github.com/acme/architecture/blob/main/decisions/fintech/0042-adopt-kafka.md',
      'backstage.io/managed-by-origin-location':
        'url:https://github.com/acme/architecture/blob/main/decisions/fintech/0042-adopt-kafka.md',
      'decisions.backstage.io/source-location':
        'url:https://github.com/acme/architecture/blob/main/decisions/fintech/0042-adopt-kafka.md',
      'decisions.backstage.io/repo': 'github.com/acme/architecture',
      'decisions.backstage.io/scope': 'default',
      'decisions.backstage.io/template': 'madr-4-minimal',
    });
    expect(m.annotations!['decisions.backstage.io/content-hash']).toBe(
      sha256Hex(content),
    );
  });

  it('T-CAT-ENT-1 the description is the start of the first section, capped at 300 characters', () => {
    const d = build().metadata.description!;
    expect(d.startsWith('Lorem ipsum dolor sit amet')).toBe(true);
    expect(d.length).toBeLessThanOrEqual(300);
  });

  it('T-CAT-ENT-1 falls back to the body text for a record without sections, and omits an empty description', () => {
    const noSections = parseRecord({
      content: '# T\n\nJust a paragraph of prose here.\n',
      path: 'docs/adr/0001-x.md',
      kind: 'ADR',
      lifecycle: lifecycles.defaultFor('ADR'),
      registry: templates,
    });
    const e = build({ parsed: noSections });
    expect(e.metadata.description).toBe('T Just a paragraph of prose here.');
    const empty = parseRecord({
      content: '',
      path: 'docs/adr/0001-x.md',
      kind: 'ADR',
      lifecycle: lifecycles.defaultFor('ADR'),
      registry: templates,
    });
    expect(build({ parsed: empty }).metadata.description).toBeUndefined();
  });

  it('T-CAT-ENT-1 omits undefined values and sets warnings from the parse', () => {
    const p = parseRecord({
      content: '# T\n',
      path: 'docs/adr/x.md',
      kind: 'ADR',
      lifecycle: lifecycles.defaultFor('ADR'),
      registry: templates,
    });
    const e = build({ parsed: p, orgRef: undefined });
    expect(JSON.stringify(e)).not.toContain('undefined');
    expect('org' in e.spec).toBe(false);
    expect(e.spec.warnings!.map(w => w.code)).toEqual(
      expect.arrayContaining(['NO_NUMBER', 'NO_STATUS']),
    );
    expect(validate(e)).toBeTruthy();
  });

  it('T-CAT-ENT-1 carries resolved links, extra warnings and the activity summary', () => {
    const activity = {
      collectedAt: '2026-12-02T00:00:00Z',
      commitCount: 1,
      prs: [],
      branches: [],
    };
    const e = build({
      links: {
        supersedes: ['adr:default/a'],
        supersededBy: ['adr:default/b'],
        relatesTo: ['rfc:default/c'],
        decisionFor: ['component:default/d'],
        implementsRfc: 'rfc:default/e',
      },
      extraWarnings: [
        { code: 'BROKEN_LINK', message: 'unresolved reference "ADR-0099"' },
      ],
      activity,
    });
    expect(e.spec).toMatchObject({
      supersedes: ['adr:default/a'],
      supersededBy: ['adr:default/b'],
      relatesTo: ['rfc:default/c'],
      decisionFor: ['component:default/d'],
      implementsRfc: 'rfc:default/e',
      activity,
    });
    expect(e.spec.warnings!.map(w => w.code)).toContain('BROKEN_LINK');
    expect(validate(e)).toBeTruthy();
  });

  it('T-CAT-ENT-1 mirrors, diagrams and a custom namespace', () => {
    const e = build({ namespace: 'decisions', mirrors: ['https://x/y.md'] });
    expect(e.metadata.namespace).toBe('decisions');
    expect(e.spec.mirrors).toEqual(['https://x/y.md']);
    expect(Array.isArray(e.spec.diagrams)).toBe(true);
  });

  it('T-CAT-ENT-1 carries the algorithms a record chose', () => {
    const p = parseRecord({
      content: `---\nstatus: accepted\ncrypto: [RSA-2048]\n---\n# T\n`,
      path: 'docs/adr/0001-x.md',
      kind: 'ADR',
      lifecycle: lifecycles.defaultFor('ADR'),
      registry: templates,
    });
    expect(build({ parsed: p }).spec.crypto).toEqual(['RSA-2048']);
  });
  it('T-CAT-ENT-1 carries consulted and informed people', () => {
    const p = parseRecord({
      content: `---\nstatus: accepted\nconsulted: [a, b]\ninformed: [c]\n---\n# T\n`,
      path: 'docs/adr/0001-x.md',
      kind: 'ADR',
      lifecycle: lifecycles.defaultFor('ADR'),
      registry: templates,
    });
    expect(build({ parsed: p }).spec).toMatchObject({
      consulted: ['a', 'b'],
      informed: ['c'],
    });
  });

  it('T-CAT-ENT-1 RFC records produce kind RFC', () => {
    const e = build({ parsed: { ...parsed(), kind: 'RFC' } });
    expect(e.kind).toBe('RFC');
  });

  it('T-CAT-ENT-1 repo-root records have a root directory URL', () => {
    const e = build({ filePath: '0001-x.md' });
    expect(e.metadata.annotations!['backstage.io/source-location']).toBe(
      'url:https://github.com/acme/architecture/tree/main/',
    );
  });
});

describe('buildEntity publishing annotations (CAT-ENT-7)', () => {
  it('T-CAT-ENT-9 records the visibility of the repository and what its config says about publishing', () => {
    const a = build({
      repo: { ...repo, visibility: 'internal' },
      publish: { space: 'PAY', mode: 'auto' },
    }).metadata.annotations!;
    expect(a['decisions.backstage.io/repo-visibility']).toBe('internal');
    expect(JSON.parse(a['decisions.backstage.io/publish-confluence'])).toEqual({
      space: 'PAY',
      mode: 'auto',
    });
  });

  it('T-CAT-ENT-9 a repository of unknown visibility counts as private, and no publish block means no annotation', () => {
    const a = build().metadata.annotations!;
    expect(a['decisions.backstage.io/repo-visibility']).toBe('private');
    expect(a).not.toHaveProperty(['decisions.backstage.io/publish-confluence']);
  });
});
