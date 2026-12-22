import { LifecycleRegistry, Lifecycle } from '../lifecycle';
import { TemplateRegistry, renderSkeleton } from '../templates';
import { BUILTIN_TEMPLATES } from '../templates/builtins';
import { parseRecord, ParseInput } from './parseRecord';

const registry = new TemplateRegistry();
const lifecycles = new LifecycleRegistry();
const adrLife = lifecycles.defaultFor('ADR');
const rfcLife = lifecycles.defaultFor('RFC');

const run = (content: string, extra: Partial<ParseInput> = {}) =>
  parseRecord({
    content,
    path: 'docs/adr/0042-adopt-kafka.md',
    kind: 'ADR',
    lifecycle: adrLife,
    registry,
    ...extra,
  });
const codes = (r: ReturnType<typeof run>) => r.warnings.map(w => w.code);
const FILL = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit sed do.';

const madrDoc = `---
status: accepted
date: 2026-11-09
decision-makers: payments-core
---

# Adopt Kafka as the event backbone

## Context and Problem Statement

${FILL}

## Considered Options

* Apache Kafka (managed service)
* AWS SNS with SQS fan-out

## Decision Outcome

Chosen option: Kafka, because ${FILL}

### Consequences

* Good, because replay works for every consumer in the system.
`;

describe('frontmatter, title, number', () => {
  it('T-COM-PARSE-6 reads a MADR 4 record fully', () => {
    const r = run(madrDoc);
    expect(r.title).toBe('Adopt Kafka as the event backbone');
    expect(r.number).toBe(42);
    expect(r.status).toMatchObject({
      id: 'accepted',
      category: 'accepted',
      matched: true,
    });
    expect(r.statusSource).toBe('frontmatter');
    expect(r.date).toBe('2026-11-09');
    expect(r.deciders).toEqual(['payments-core']);
    expect(r.template).toBe('madr-4-minimal');
    expect(r.completeness).toBe(1);
    expect(r.warnings).toEqual([]);
  });

  it('T-COM-PARSE-5 accepts kebab-case and camelCase keys', () => {
    const kebab = run(
      `---\nreview-by: 2027-01-01\nsuperseded-by: ADR-0050\nrelates-to: [RFC-12]\ndecision-for: [component:default/x]\nimplements-rfc: RFC-0012\ntitle: T\nstatus: accepted\n---\n# H\n`,
    );
    const camel = run(
      `---\nreviewBy: 2027-01-01\nsupersededBy: ADR-0050\nrelatesTo: [RFC-12]\ndecisionFor: [component:default/x]\nimplementsRfc: RFC-0012\ntitle: T\nstatus: accepted\n---\n# H\n`,
    );
    for (const r of [kebab, camel]) {
      expect(r.reviewBy).toBe('2027-01-01');
      expect(r.links.supersededBy).toEqual(['ADR-0050']);
      expect(r.links.relatesTo).toEqual(['RFC-12']);
      expect(r.links.decisionFor).toEqual(['component:default/x']);
      expect(r.links.implementsRfc).toBe('RFC-0012');
      expect(r.title).toBe('T');
    }
  });

  it('reads the algorithms a record chose, and none when it names none', () => {
    const read = (front: string) => run(`---\n${front}---\n# T\n`).crypto;
    expect(read('crypto: [RSA-2048, SHA-1]\n')).toEqual(['RSA-2048', 'SHA-1']);
    expect(read('tags: [a]\n')).toEqual([]);
  });

  it('T-COM-PARSE-5 reads deciders alias, consulted, informed, tags, owner, org, id, canonical', () => {
    const r = run(
      `---\ndeciders: [a, b]\nconsulted: x, y\ninformed: [z]\ntags: [Security, " Events "]\nowner: group:default/o\norg: group:default/g\nid: fintech/adr-1\ncanonical: https://x/y.md\nnumber: "7"\nunknown-key: 1\n---\n# T\n`,
    );
    expect(r.deciders).toEqual(['a', 'b']);
    expect(r.consulted).toEqual(['x', 'y']);
    expect(r.informed).toEqual(['z']);
    expect(r.tags).toEqual(['security', 'events']);
    expect(r.owner).toBe('group:default/o');
    expect(r.org).toBe('group:default/g');
    expect(r.id).toBe('fintech/adr-1');
    expect(r.canonical).toBe('https://x/y.md');
    expect(r.number).toBe(7);
    expect(r.frontmatter['unknown-key']).toBe(1);
  });

  it('T-COM-PARSE-5 log4brains style frontmatter', () => {
    const r = run(
      `---\nstatus: "accepted"\ndate: 2020-01-02\ndeciders: ["A"]\ntags: [db]\n---\n\n# Use Postgres\n`,
    );
    expect(r.status.id).toBe('accepted');
    expect(r.tags).toEqual(['db']);
  });

  it("T-COM-TAG-4 finds tags from well-known IT terms and keeps them apart from the author's tags", () => {
    const r = run(
      `---\ntags: [db]\n---\n\n# Use Postgres\n\nPostgres runs on Kubernetes, and we deploy it to Kubernetes with Helm.\n`,
    );
    expect(r.tags).toEqual(['db']);
    expect(r.detectedTags).toEqual(['postgresql', 'kubernetes']);
  });

  it('T-COM-PARSE-5 broken YAML adds BAD_FRONTMATTER and continues', () => {
    const r = run(
      `---\nstatus: [unclosed\n---\n# Title here\n\nStatus: accepted\n`,
    );
    expect(codes(r)).toContain('BAD_FRONTMATTER');
    expect(r.title).toBe('Title here');
    expect(r.status.id).toBe('accepted');
  });

  it('T-COM-PARSE-5 non-object frontmatter adds BAD_FRONTMATTER', () => {
    const r = run(`---\n- a\n- b\n---\n# T\n`);
    expect(codes(r)).toContain('BAD_FRONTMATTER');
    expect(r.frontmatter).toEqual({});
  });

  it('T-COM-PARSE-6 title falls back to H1 then to the humanised filename', () => {
    expect(run('# From H1\n').title).toBe('From H1');
    const r = run('just text', { path: 'docs/adr/use-postgres.md' });
    expect(r.title).toBe('Use postgres');
    expect(codes(r)).toEqual(
      expect.arrayContaining(['NO_TITLE', 'NO_NUMBER', 'NO_STATUS']),
    );
    expect(run('x', { path: 'docs/adr/0003_use_mysql.md' }).title).toBe(
      'Use mysql',
    );
  });

  it('T-COM-PARSE-6 strips ADR-/RFC-/numeric prefixes from the title', () => {
    expect(run('# ADR-0042: Adopt Kafka\n').title).toBe('Adopt Kafka');
    expect(
      run('# RFC 12 - New thing\n', { kind: 'RFC', lifecycle: rfcLife }).title,
    ).toBe('New thing');
    expect(run('# 5. Use X\n').title).toBe('Use X');
  });

  it('T-COM-PARSE-6 number sources: frontmatter, filename, title', () => {
    expect(
      run('---\nnumber: 9\n---\n# T\n', { path: 'docs/adr/0042-x.md' }).number,
    ).toBe(9);
    expect(run('# T\n', { path: 'docs/adr/0042-x.md' }).number).toBe(42);
    const t = run('# ADR-0077: Title\n', { path: 'docs/adr/title.md' });
    expect(t.number).toBe(77);
    expect(codes(t)).not.toContain('NO_NUMBER');
  });

  it('T-COM-PARSE-6 numbering "none" suppresses NO_NUMBER', () => {
    expect(
      codes(run('# T\n', { path: 'x/a.md', numbering: 'none' })),
    ).not.toContain('NO_NUMBER');
    expect(
      codes(run('# T\n', { path: 'x/a.md', numbering: 'sequential' })),
    ).toContain('NO_NUMBER');
  });
});

describe('status', () => {
  it('T-COM-PARSE-7 Status section (Nygard / adr-tools) with supersededBy link', () => {
    const r = run(
      `# 3. Use X\n\nDate: 2020-01-01\n\n## Status\n\nSuperseded by [5. Use Y](0005-use-y.md)\n\n## Context\n\n${FILL}\n\n## Decision\n\n${FILL}\n\n## Consequences\n\n${FILL}\n`,
      { path: 'doc/adr/0003-use-x.md' },
    );
    expect(r.status).toMatchObject({
      id: 'superseded',
      category: 'superseded',
    });
    expect(r.statusSource).toBe('section');
    expect(r.links.supersededBy).toEqual(['path:doc/adr/0005-use-y.md']);
    expect(r.links.relatesTo).toEqual([]);
    expect(r.template).toBe('nygard');
    expect(r.completeness).toBe(1);
  });

  it('T-COM-PARSE-7 MADR 2 style "* Status:" bullet', () => {
    const r = run(
      `# Use Z\n\n* Status: accepted\n* Deciders: a, b\n* Date: 2019-05-05\n\n## Context and Problem Statement\n\n${FILL}\n`,
    );
    expect(r.status.id).toBe('accepted');
    expect(r.statusSource).toBe('section');
  });

  it('T-COM-PARSE-7 plain "Status: x" line within the first 20 lines only', () => {
    expect(run('# T\n\nStatus: rejected\n').status.id).toBe('rejected');
    const late = run(`# T\n${'\n'.repeat(25)}Status: rejected\n`);
    expect(late.status.id).toBe('proposed');
    expect(codes(late)).toContain('NO_STATUS');
  });

  it('T-COM-PARSE-7 unknown status adds UNKNOWN_STATUS and uses the initial status', () => {
    const r = run('---\nstatus: banana\n---\n# T\n');
    expect(codes(r)).toContain('UNKNOWN_STATUS');
    expect(r.status).toMatchObject({ id: 'proposed', matched: false });
  });

  it('T-COM-PARSE-7 a status with no source is the lifecycle initial with NO_STATUS', () => {
    const r = run('# T\n');
    expect(r.statusSource).toBe('default');
    expect(codes(r)).toContain('NO_STATUS');
  });

  it('T-COM-PARSE-7 non-string status values are treated as unknown', () => {
    const r = run('---\nstatus: 42\n---\n# T\n');
    expect(codes(r)).toContain('UNKNOWN_STATUS');
  });

  it('T-COM-PARSE-7 a custom lifecycle resolves to custom statuses', () => {
    const arb: Lifecycle = {
      id: 'acme-arb',
      kind: 'ADR',
      title: 'ARB',
      initial: 'proposed',
      statuses: [
        { id: 'proposed', label: 'Proposed', category: 'open' },
        {
          id: 'ratified',
          label: 'Ratified by ARB',
          category: 'accepted',
          synonyms: ['approved by arb'],
        },
      ],
    };
    const r = run('---\nstatus: Approved by ARB\n---\n# T\n', {
      lifecycle: arb,
    });
    expect(r.status).toMatchObject({ id: 'ratified', category: 'accepted' });
    const built = run('---\nstatus: accepted\n---\n# T\n', { lifecycle: arb });
    expect(built.status).toMatchObject({ id: 'proposed', matched: false });
  });

  it('T-COM-PARSE-7 RFC lifecycle', () => {
    const r = run('---\nstatus: final comment period\n---\n# T\n', {
      kind: 'RFC',
      lifecycle: rfcLife,
      path: 'rfcs/0012-x.md',
    });
    expect(r.status.id).toBe('fcp');
  });
});

describe('template detection and completeness', () => {
  it('T-COM-PARSE-12 explicit template in frontmatter wins (confidence 1)', () => {
    const r = run(
      `---\ntemplate: nygard\nstatus: accepted\n---\n# T\n\n## Context\n\n${FILL}\n`,
    );
    expect(r.template).toBe('nygard');
    expect(r.templateConfidence).toBe(1);
  });

  it('T-COM-PARSE-12 templateHint is used when registered and of the same kind', () => {
    expect(run('# T\n', { templateHint: 'merson' }).template).toBe('merson');
    expect(run('# T\n', { templateHint: 'rfc-rust' }).template).toBe('unknown');
    expect(run('# T\n', { templateHint: 'nope' }).template).toBe('unknown');
    expect(run('---\ntemplate: rfc-rust\n---\n# T\n').template).toBe('unknown');
  });

  it('T-COM-PARSE-12 an unknown template when nothing matches, with fallback completeness', () => {
    const none = run('# T\n\nplain text only\n');
    expect(none.template).toBe('unknown');
    expect(none.completeness).toBe(0.5);
    expect(codes(none)).toContain('UNKNOWN_TEMPLATE');
    const some = run('# T\n\n## Alpha\n\ntext\n\n## Beta\n\nmore\n');
    expect(some.template).toBe('unknown');
    expect(some.completeness).toBe(1);
    const empty = run('# T\n\n## Alpha\n\n## Beta\n');
    expect(empty.completeness).toBe(0.5);
  });

  it('T-COM-PARSE-12 completeness counts only sections with at least 20 characters', () => {
    const r = run(
      `---\nstatus: accepted\n---\n# T\n\n## Context and Problem Statement\n\nshort\n\n## Considered Options\n\n${FILL}\n\n## Decision Outcome\n\n${FILL}\n`,
    );
    expect(r.template).toBe('madr-4-minimal');
    expect(r.completeness).toBe(0.67);
    expect(
      r.warnings.filter(w => w.code === 'MISSING_REQUIRED_SECTION'),
    ).toHaveLength(1);
  });

  it('T-COM-PARSE-12 a one-word Status section counts as filled (minChars)', () => {
    const doc = `# T\n\n## Status\n\nAccepted\n\n## Context\n\n${FILL}\n\n## Decision\n\n${FILL}\n\n## Consequences\n\n${FILL}\n`;
    const r = run(doc);
    expect(r.template).toBe('nygard');
    expect(r.completeness).toBe(1);
  });

  it('T-COM-PARSE-12 aliases and trailing colons match headings', () => {
    const r = run(
      `---\nstatus: accepted\n---\n# T\n\n## Context:\n\n${FILL}\n\n## Considered Options\n\n${FILL}\n\n## Decision Outcome\n\n${FILL}\n`,
    );
    expect(r.completeness).toBe(1);
  });

  it('T-COM-PARSE-12 Y-statement short and long are phrase-detected', () => {
    const short =
      'In the context of the payments platform,\nfacing slow retries,\nwe decided for Kafka,\nto achieve replay,\naccepting operational cost.';
    expect(run(`# T\n\n${short}\n`).template).toBe('y-statement-short');
    const long = `${short}\nbecause the team already runs it.`;
    const r = run(`# T\n\n${long}\n`);
    expect(r.template).toBe('y-statement-long');
    expect(r.completeness).toBe(1);
    const partial = run(
      '# T\n\nIn the context of x, facing y, we decided for z.\n',
    );
    expect(partial.template).toBe('y-statement-short');
    expect(partial.completeness).toBe(0.6);
  });

  it('T-COM-TPL-7 RFC layouts in the wild are detected: pre-2018 Rust, current Rust and a free-form proposal', () => {
    const rfc = (headings: string[]) =>
      run(`# T\n\n${headings.map(h => `## ${h}\n\n${FILL}\n`).join('\n')}`, {
        kind: 'RFC',
        lifecycle: rfcLife,
      });
    const legacy = rfc([
      'Summary',
      'Motivation',
      'Detailed design',
      'Drawbacks',
      'Alternatives',
      'Unresolved questions',
    ]);
    expect(legacy.template).toBe('rfc-rust-legacy');
    expect(legacy.completeness).toBe(1);
    expect(
      rfc([
        'Summary',
        'Motivation',
        'Guide-level explanation',
        'Reference-level explanation',
        'Drawbacks',
        'Rationale and alternatives',
        'Prior art',
        'Unresolved questions',
        'Future possibilities',
      ]).template,
    ).toBe('rfc-rust');
    // a Kotlin KEEP: Abstract, Motivation, Proposal, Alternatives and Open questions
    const keep = rfc([
      'Abstract',
      'Motivation',
      'The proposal',
      'Alternatives',
      'Open questions',
    ]);
    expect(keep.template).toBe('rfc-proposal');
    expect(keep.completeness).toBe(1);
    // a document with only an introduction is still not forced onto any template
    expect(rfc(['Introduction', 'Appendix']).template).toBe('unknown');
  });

  it('T-COM-PARSE-12 ties are broken by required sections matched, then registry order', () => {
    // a document with exactly the minimal sections matches minimal at 1.0 and full only at 0.65
    expect(run(madrDoc).template).toBe('madr-4-minimal');
    // a document with every full section matches both at 1.0: full is earlier in the registry
    const all = [
      'Context and Problem Statement',
      'Decision Drivers',
      'Considered Options',
      'Decision Outcome',
      'Consequences',
      'Confirmation',
      'Pros and Cons of the Options',
      'More Information',
    ];
    const doc = `---\nstatus: accepted\n---\n# T\n\n${all
      .map(h => `## ${h}\n\n${FILL}\n`)
      .join('\n')}`;
    expect(run(doc).template).toBe('madr-4-full');
    // nygard is a subset of merson: a merson document must not be detected as nygard
    const merson = [
      'Status',
      'Context',
      'Decision',
      'Rationale',
      'Consequences',
    ];
    expect(
      run(`# T\n\n${merson.map(h => `## ${h}\n\n${FILL}\n`).join('\n')}`)
        .template,
    ).toBe('merson');
  });

  it('T-COM-PARSE-12 RFC records only consider RFC templates', () => {
    const r = run(
      `---\nstatus: draft\n---\n# T\n\n## Summary\n\n${FILL}\n\n## Motivation\n\n${FILL}\n\n## Guide-level explanation\n\n${FILL}\n\n## Drawbacks\n\n${FILL}\n\n## Rationale and alternatives\n\n${FILL}\n`,
      { kind: 'RFC', lifecycle: rfcLife, path: 'rfcs/0001-x.md' },
    );
    expect(r.template).toBe('rfc-rust');
    expect(r.completeness).toBe(1);
  });
});

describe('T-COM-TPL-4 every built-in skeleton round-trips', () => {
  const lifeFor = (k: 'ADR' | 'RFC') => (k === 'ADR' ? adrLife : rfcLife);
  it.each(BUILTIN_TEMPLATES.map(t => [t.id, t] as const))(
    '%s detects itself with completeness 1',
    (_id, t) => {
      const rendered = renderSkeleton(t, {
        title: 'Example title',
        status: t.kind === 'ADR' ? 'proposed' : 'draft',
        date: '2026-01-01',
        owner: 'team',
      });
      // fill every heading with a paragraph of >= 20 chars so that required sections are "present"
      const filled = rendered.replace(/^(#{2,3} .+)$/gm, `$1\n\n${FILL}`);
      const r = run(filled, {
        kind: t.kind,
        lifecycle: lifeFor(t.kind),
        path: `docs/adr/0001-x.md`,
      });
      expect(r.template).toBe(t.id);
      expect(r.completeness).toBe(1);
    },
  );
});

describe('links', () => {
  it('T-COM-PARSE-9 accepts entity refs, shorthand and relative paths', () => {
    const r = run(
      `---\nsupersedes: [ADR-0005, "0004-old.md", "component:default/x"]\nrelates-to: ["../rfcs/0012-x.md#frag"]\n---\n# T\n`,
      { path: 'docs/adr/0042-x.md' },
    );
    expect(r.links.supersedes).toEqual([
      'ADR-0005',
      'path:docs/adr/0004-old.md',
      'component:default/x',
    ]);
    expect(r.links.relatesTo).toEqual(['path:docs/rfcs/0012-x.md']);
  });

  it('T-COM-PARSE-9 invalid refs produce BAD_LINK and are dropped', () => {
    const r = run(
      '---\ndecision-for: ["bare-name", "component:default/ok", 42]\n---\n# T\n',
    );
    expect(r.links.decisionFor).toEqual(['component:default/ok']);
    expect(r.warnings.filter(w => w.code === 'BAD_LINK')).toHaveLength(2);
  });

  it('T-COM-PARSE-9 collects body links from Related / Links / More Information sections', () => {
    const r = run(
      `---\nstatus: accepted\n---\n# T\n\n## More Information\n\nSee [ADR 7](0007-x.md) and [supersedes ADR 3](0003-old.md) and [site](https://example.com/x.md).\n\n## Related\n\n* [RFC](../rfcs/0001-r.md)\n`,
      { path: 'docs/adr/0042-x.md' },
    );
    expect(r.links.relatesTo).toEqual([
      'path:docs/adr/0007-x.md',
      'path:docs/rfcs/0001-r.md',
    ]);
    expect(r.links.supersedes).toEqual(['path:docs/adr/0003-old.md']);
  });

  it('T-COM-PARSE-9 a status section mentioning "supersedes" yields supersedes links', () => {
    const r = run(
      `# T\n\n## Status\n\nAccepted. Supersedes [ADR 2](0002-a.md).\n`,
      { path: 'docs/adr/0003-b.md' },
    );
    expect(r.links.supersedes).toEqual(['path:docs/adr/0002-a.md']);
    expect(r.links.supersededBy).toEqual([]);
  });

  it('T-COM-PARSE-9 MADR 2 superseded bullet', () => {
    const r = run(
      '# T\n\n* Status: superseded by [ADR-0005](0005-example.md)\n',
      { path: 'docs/adr/0001-x.md' },
    );
    expect(r.links.supersededBy).toEqual(['path:docs/adr/0005-example.md']);
  });
});

describe('diagrams', () => {
  const doc = (body: string) =>
    run(`---\nstatus: accepted\n---\n# T\n\n${body}\n`);
  it.each([
    ['mermaid', 'flowchart LR\n  a[Client] --> b[Server]', 'mermaid'],
    ['plantuml', '@startuml\nA -> B\n@enduml', 'plantuml'],
    ['puml', '@startuml\nA -> B\n@enduml', 'plantuml'],
    ['uml', '@startuml\nA -> B\n@enduml', 'plantuml'],
    ['dot', 'digraph { a -> b }', 'graphviz'],
    ['graphviz', 'digraph { a -> b }', 'graphviz'],
    ['d2', 'a -> b', 'd2'],
    ['structurizr', 'workspace {}', 'structurizr'],
    ['bpmn', '<x/>', 'bpmn'],
    ['excalidraw', '{}', 'excalidraw'],
    ['ditaa', '+--+', 'ditaa'],
    ['nomnoml', '[a]->[b]', 'nomnoml'],
    ['vega', '{}', 'vega'],
    ['vegalite', '{}', 'vegalite'],
    ['vega-lite', '{}', 'vegalite'],
    ['wavedrom', '{}', 'wavedrom'],
    ['likec4', 'model { }', 'likec4'],
    ['c4', 'model { }', 'likec4'],
  ])('T-COM-PARSE-8 fence %s → %s', (lang, src, type) => {
    const r = doc(`\`\`\`${lang}\n${src}\n\`\`\``);
    expect(r.diagrams).toHaveLength(1);
    expect(r.diagrams[0]).toMatchObject({ type, source: 'inline' });
  });

  it('T-COM-PARSE-8 C4-PlantUML is detected from includes and macros', () => {
    expect(
      doc(
        '```plantuml\n@startuml\n!include <C4/C4_Container>\nPerson(u, "User")\n@enduml\n```',
      ).diagrams[0].type,
    ).toBe('c4plantuml');
    expect(
      doc('```plantuml\n@startuml\nContainer(a, "A")\nC4_Foo\n@enduml\n```')
        .diagrams[0].type,
    ).toBe('c4plantuml');
  });

  it('T-COM-PARSE-8 ignores unrelated fences', () => {
    expect(doc('```ts\nconst a = 1;\n```\n\n```\nplain\n```').diagrams).toEqual(
      [],
    );
  });

  it('T-COM-PARSE-8 a paragraph starting with @startuml is plantuml', () => {
    const r = doc('@startuml\nAlice -> Bob: hi\n@enduml');
    expect(r.diagrams[0]).toMatchObject({ type: 'plantuml', source: 'inline' });
  });

  it.each([
    ['a.drawio.svg', 'drawio'],
    ['a.drawio.png', 'drawio'],
    ['a.drawio', 'drawio'],
    ['a.excalidraw', 'excalidraw'],
    ['a.excalidraw.svg', 'excalidraw'],
    ['a.excalidraw.png', 'excalidraw'],
    ['a.puml', 'plantuml'],
    ['a.plantuml', 'plantuml'],
    ['a.c4', 'likec4'],
    ['a.likec4', 'likec4'],
    ['a.svg', 'image'],
    ['a.png', 'image'],
    ['a.jpg', 'image'],
    ['a.jpeg', 'image'],
    ['a.gif', 'image'],
    ['a.webp', 'image'],
  ])('T-COM-PARSE-8 image target %s → %s (path source)', (file, type) => {
    const r = doc(`![alt text](./diagrams/${file})`);
    expect(r.diagrams[0]).toMatchObject({
      type,
      source: 'path',
      path: `./diagrams/${file}`,
      alt: 'alt text',
    });
  });

  it('T-COM-PARSE-8 links to diagram files count, external URLs and other files do not', () => {
    const r = doc(
      '[source](model.c4#context) [pic](https://x.io/a.png) ![d](data:image/png;base64,AA) [doc](notes.txt)',
    );
    expect(r.diagrams).toHaveLength(1);
    expect(r.diagrams[0]).toMatchObject({
      type: 'likec4',
      path: 'model.c4',
      view: 'context',
    });
  });

  it('T-COM-PARSE-8 likec4 fences may name a view', () => {
    expect(
      doc('```likec4 view=overview\nmodel {}\n```').diagrams[0],
    ).toMatchObject({ type: 'likec4', view: 'overview' });
  });

  it('T-COM-PARSE-8 alt from a following Figure caption, otherwise DIAGRAM_NO_ALT', () => {
    const withCap = doc(
      '```mermaid\nflowchart LR\n a-->b\n```\n\nFigure: Request flow between a and b',
    );
    expect(withCap.diagrams[0].alt).toBe('Request flow between a and b');
    expect(codes(withCap)).not.toContain('DIAGRAM_NO_ALT');
    const star = doc(
      '```mermaid\nflowchart LR\n a-->b\n```\n\n*Figure 1: Starred caption*',
    );
    expect(star.diagrams[0].alt).toBe('Figure 1: Starred caption');
    const none = doc('```mermaid\nflowchart LR\n a-->b\n```');
    expect(codes(none)).toContain('DIAGRAM_NO_ALT');
    expect(codes(doc('![](x.png)'))).toContain('DIAGRAM_NO_ALT');
  });

  it('T-COM-PARSE-8 extracts Mermaid labels', () => {
    const r = doc(
      '```mermaid\nflowchart LR\n  api[payments-api] -- "payment.settled" --> k([Kafka topic])\n  k --> ledger{Ledger?}\n  sequenceDiagram\n  participant Alice as Alice A\n  actor Bob\n  a -->|calls| b((Db))\n```',
    );
    expect(r.diagrams[0].labels).toEqual(
      expect.arrayContaining([
        'payments-api',
        'Kafka topic',
        'Ledger?',
        'Alice',
        'Alice A',
        'Bob',
        'calls',
        'Db',
      ]),
    );
  });

  it('T-COM-PARSE-8 extracts PlantUML labels', () => {
    const r = doc(
      '```plantuml\n@startuml\n!include <C4/C4_Container>\nPerson(customer, "Customer")\nContainer(api, "payments-api", "Go")\nparticipant Alice\ncomponent Billing\nAlice -> Billing : "pay now"\n@enduml\n```',
    );
    expect(r.diagrams[0].labels).toEqual(
      expect.arrayContaining([
        'Customer',
        'customer',
        'payments-api',
        'api',
        'Alice',
        'Billing',
        'pay now',
      ]),
    );
  });

  it('T-COM-PARSE-8 deduplicates labels and caps them at 200', () => {
    const many = Array.from(
      { length: 300 },
      (_, i) => `n${i}[Label ${i}]`,
    ).join('\n');
    const r = doc(`\`\`\`mermaid\nflowchart LR\n${many}\n${many}\n\`\`\``);
    expect(r.diagrams[0].labels).toHaveLength(200);
    expect(new Set(r.diagrams[0].labels).size).toBe(200);
  });

  it('T-COM-PARSE-8 keeps at most 50 diagrams and warns', () => {
    const r = doc(
      Array.from({ length: 51 }, (_, i) => `![fig ${i}](d${i}.png)`).join(
        '\n\n',
      ),
    );
    expect(r.diagrams).toHaveLength(50);
    expect(codes(r)).toContain('TOO_MANY_DIAGRAMS');
    expect(
      codes(
        doc(
          Array.from({ length: 50 }, (_, i) => `![f](d${i}.png)`).join('\n\n'),
        ),
      ),
    ).not.toContain('TOO_MANY_DIAGRAMS');
  });
});

describe('body text and limits', () => {
  it('T-COM-PARSE-11 bodyText excludes code blocks but includes diagram labels', () => {
    const r = run(
      `---\nstatus: accepted\n---\n# Title\n\nSome **bold** prose with \`inline\` code.\n\n\`\`\`ts\nconst secret = 1;\n\`\`\`\n\n\`\`\`mermaid\nflowchart LR\n a[Alpha Node] --> b[Beta Node]\n\`\`\`\n`,
    );
    expect(r.bodyText).toContain('Some bold prose with inline code.');
    expect(r.bodyText).not.toContain('const secret');
    expect(r.bodyText).toContain('Alpha Node');
    expect(r.bodyText).not.toMatch(/\s{2,}/);
  });

  it('T-COM-PARSE-11 bodyText is capped at 100 KB', () => {
    const r = run(`# T\n\n${'word '.repeat(60000)}`);
    expect(r.bodyText.length).toBeLessThanOrEqual(100_000);
  });

  it('T-COM-PARSE-10 content over 1 MB yields RECORD_TOO_LARGE and an empty record', () => {
    const r = run(`# T\n\n${'x'.repeat(1_048_577)}`);
    expect(codes(r)).toEqual(['RECORD_TOO_LARGE']);
    expect(r.bodyText).toBe('');
    expect(r.template).toBe('unknown');
    expect(r.title).toBe('Adopt kafka');
    const exact = run(`# T\n\n${'x'.repeat(1_048_576 - 5)}`);
    expect(codes(exact)).not.toContain('RECORD_TOO_LARGE');
  });

  it('T-COM-PARSE-1 never throws on random input', () => {
    let seed = 7;
    const rnd = () =>
      (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    const alphabet = '#-*_`[]()!{}|<>\n\t :"\'abcXYZ019@.\\/';
    for (let i = 0; i < 300; i++) {
      const len = Math.floor(rnd() * 200);
      let s = '';
      for (let j = 0; j < len; j++)
        s += alphabet[Math.floor(rnd() * alphabet.length)];
      expect(() => run(s)).not.toThrow();
      expect(() => run(`---\n${s}\n---\n${s}`)).not.toThrow();
    }
  });

  it('T-COM-PARSE-3 parses the markdown exactly once per call', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { unified } = require('unified');
    const proto = Object.getPrototypeOf(unified());
    const spy = jest.spyOn(proto, 'parse');
    run(madrDoc);
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });
});

describe('template naming', () => {
  const acme = {
    id: 'acme-adr',
    kind: 'ADR' as const,
    title: 'Acme ADR',
    description: 'Our ADR',
    source: 'custom' as const,
    sections: [{ heading: 'Decision', required: true }],
    skeleton: '# {{title}}\n\n## Decision\n',
    statusFrom: 'frontmatter' as const,
    naming: { pattern: 'ADR-{number:3}-{slug}.md' },
  };
  const dated = {
    ...acme,
    id: 'acme-dated',
    naming: { pattern: '{date}-{slug}.md' },
  };
  const reg = new TemplateRegistry([...BUILTIN_TEMPLATES, acme, dated]);
  const doc = (template: string) =>
    `---\ntemplate: ${template}\nstatus: accepted\n---\n\n# Use Kafka\n\n## Decision\n\n${FILL}\n`;

  it('T-COM-PARSE-30 reads the number with the template pattern and raises no finding for a matching name', () => {
    const r = run(doc('acme-adr'), {
      registry: reg,
      path: 'docs/adr/ADR-012-USE_KAFKA.md',
    });
    expect(r.template).toBe('acme-adr');
    expect(r.number).toBe(12);
    expect(codes(r)).not.toContain('NAME_MISMATCH');
    expect(codes(r)).not.toContain('NO_NUMBER');
  });

  it('T-COM-PARSE-31 raises NAME_MISMATCH, naming the pattern, when the file name breaks it', () => {
    const r = run(doc('acme-adr'), {
      registry: reg,
      path: 'docs/adr/0012-use-kafka.md',
    });
    const w = r.warnings.find(x => x.code === 'NAME_MISMATCH');
    expect(w?.message).toContain('ADR-{number:3}-{slug}.md');
    expect(r.number).toBe(12); // still found the usual way
  });

  it('T-COM-PARSE-32 does not ask for a number when the pattern has none', () => {
    const r = run(doc('acme-dated'), {
      registry: reg,
      path: 'docs/adr/2026-12-04-use-kafka.md',
    });
    expect(r.number).toBeUndefined();
    expect(codes(r)).not.toContain('NO_NUMBER');
    expect(codes(r)).not.toContain('NAME_MISMATCH');
  });

  it('T-COM-PARSE-33 leaves templates without a pattern alone', () => {
    expect(codes(run(madrDoc))).not.toContain('NAME_MISMATCH');
  });
});

describe('template rules and disabled checks', () => {
  const rules = {
    id: 'acme-ruled',
    kind: 'ADR' as const,
    title: 'Acme ruled',
    description: 'with rules',
    source: 'custom' as const,
    sections: [{ heading: 'Decision', required: true }],
    skeleton: '# {{title}}\n\n## Decision\n',
    statusFrom: 'frontmatter' as const,
    rules: [
      {
        code: 'ACME_NO_OWNER',
        check: 'frontmatter-required' as const,
        field: 'owner',
      },
    ],
    disabledRules: ['NO_NUMBER'],
  };
  const reg = new TemplateRegistry([...BUILTIN_TEMPLATES, rules]);
  const doc = `---\ntemplate: acme-ruled\nstatus: accepted\n---\n\n# Use Kafka\n\n## Decision\n\n${FILL}\n`;

  it('T-COM-PARSE-34 runs the rules of the template and reports them under their own code', () => {
    const r = run(doc, { registry: reg, path: 'x/use-kafka.md' });
    expect(r.warnings.find(w => w.code === 'ACME_NO_OWNER')?.message).toMatch(
      /owner/,
    );
  });

  it('T-COM-PARSE-36 takes the type from the frontmatter or the template, checks it against the configured types, and applies the rules of its level', () => {
    const policy = {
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
    const sec = run(`---\ntype: Security\nstatus: accepted\n---\n\n# T\n`, {
      policy,
      path: 'x/0001-a.md',
    });
    expect(sec.type).toBe('security');
    expect(codes(sec)).toContain('SEC_OWNER');
    expect(codes(sec)).not.toContain('UNKNOWN_TYPE');
    const passing = run(`---\ntype: security\nowner: team-a\n---\n\n# T\n`, {
      policy,
      path: 'x/0001-a.md',
    });
    expect(codes(passing)).not.toContain('SEC_OWNER'); // the rule ran and passed
    const other = run(`---\ntype: technical\n---\n\n# T\n`, {
      policy,
      path: 'x/0001-a.md',
    });
    expect(codes(other)).not.toContain('SEC_OWNER');
    const odd = run(`---\ntype: weird\n---\n\n# T\n`, {
      policy,
      path: 'x/0001-a.md',
    });
    expect(odd.warnings.find(w => w.code === 'UNKNOWN_TYPE')?.message).toMatch(
      /security, technical/,
    );
    expect(
      codes(run(`---\ntype: weird\n---\n\n# T\n`, { path: 'x/0001-a.md' })),
    ).not.toContain('UNKNOWN_TYPE'); // no types configured
    expect(
      codes(
        run(`---\ntype: weird\n---\n\n# T\n`, {
          policy: { types: { p: { kind: 'RFC' } } },
          path: 'x/0001-a.md',
        }),
      ),
    ).not.toContain('UNKNOWN_TYPE'); // types of another kind
    expect(run('# T\n', { path: 'x/0001-a.md' }).type).toBeUndefined();
  });

  it('T-COM-PARSE-37 a template can give its records a default type', () => {
    const typed = {
      ...BUILTIN_TEMPLATES[0],
      id: 'acme-typed',
      defaultType: 'security',
      source: 'custom' as const,
    };
    const r = run(`---\ntemplate: acme-typed\n---\n\n# T\n`, {
      registry: new TemplateRegistry([...BUILTIN_TEMPLATES, typed]),
      path: 'x/0001-a.md',
    });
    expect(r.type).toBe('security');
  });

  it('T-COM-PARSE-35 leaves out the base checks a template or the configuration switches off', () => {
    const r = run(doc, { registry: reg, path: 'x/use-kafka.md' });
    expect(codes(r)).not.toContain('NO_NUMBER'); // switched off by the template
    const plain = run('# T\n', {
      path: 'x/a.md',
      policy: { disabled: ['NO_NUMBER', 'NO_STATUS'] },
    });
    expect(codes(plain)).not.toContain('NO_NUMBER');
    expect(codes(plain)).not.toContain('NO_STATUS');
    expect(codes(run('# T\n', { path: 'x/a.md' }))).toContain('NO_NUMBER');
  });

  it('uses the file name as the title when the only H1 is a template section name, such as "Summary"', () => {
    const r = run(`# Summary\n\n${FILL}\n\n## Motivation\n\n${FILL}\n`, {
      kind: 'RFC',
      lifecycle: rfcLife,
      path: 'text/0063-use-mutable-source.md',
      templateHint: 'rfc-rust',
    });
    expect(r.title).toBe('Use mutable source');
    expect(codes(r)).not.toContain('NO_TITLE');
  });

  it('keeps a frontmatter title even when it matches a section name', () => {
    const r = run(`---\ntitle: Summary\n---\n\n# Summary\n\n${FILL}\n`, {
      kind: 'RFC',
      lifecycle: rfcLife,
    });
    expect(r.title).toBe('Summary');
  });
});

describe('headings written with a number or an emoji in front (COM-PARSE-38, COM-PARSE-39)', () => {
  const doc = (heads: string[], extra = '') =>
    `---\nstatus: accepted\ndate: 2026-11-09\n---\n\n# Adopt Kafka\n\n${heads
      .map(h => `${h}\n\n${FILL}\n`)
      .join('\n')}${extra}`;
  const madr = [
    'Context and Problem Statement',
    'Considered Options',
    'Decision Outcome',
  ];

  it('T-COM-PARSE-39 numbered headings are matched, so the template and completeness are found', () => {
    const r = run(doc(madr.map((h, i) => `## ${i + 1}. ${h}`)));
    expect(r.template).toBe('madr-4-minimal');
    expect(r.completeness).toBe(1);
    expect(codes(r)).not.toContain('UNKNOWN_TEMPLATE');
  });

  it('T-COM-PARSE-39 headings with an emoji in front are matched', () => {
    const r = run(
      doc(
        [
          '📝 Context and Problem Statement',
          '⚖️ Considered Options',
          '✅ Decision Outcome',
        ].map(h => `## ${h}`),
      ),
    );
    expect(r.template).toBe('madr-4-minimal');
    expect(r.completeness).toBe(1);
  });

  it('T-COM-PARSE-39 a numbered Status section gives the status', () => {
    const body = `# Use Postgres\n\n## 1. Status\n\nAccepted\n\n## 2. Context\n\n${FILL}\n\n## 3. Decision\n\n${FILL}\n\n## 4. Consequences\n\n${FILL}\n`;
    const r = run(body, { path: 'doc/adr/0002-use-postgres.md' });
    expect(r.template).toBe('nygard');
    expect(r.statusSource).toBe('section');
    expect(r.status.category).toBe('accepted');
  });

  it('T-COM-PARSE-39 links in a numbered Related section are collected', () => {
    const r = run(
      doc(
        madr.map(h => `## ${h}`),
        '\n## 4. Related\n\nSee [the old one](0007-old.md).\n',
      ),
    );
    expect(r.links.relatesTo).toContain('path:docs/adr/0007-old.md');
  });

  it('T-COM-PARSE-39 an H1 that is only a numbered section name says nothing about the title', () => {
    const r = run(
      `---\nstatus: accepted\n---\n\n# 1. Summary\n\n${FILL}\n\n## Motivation\n\n${FILL}\n\n## Proposal\n\n${FILL}\n`,
      {
        kind: 'RFC',
        lifecycle: rfcLife,
        path: 'rfcs/0042-adopt-kafka.md',
      },
    );
    expect(r.title).toBe('Adopt kafka');
  });
});

describe('rfc-proposal aliases (T-COM-TPL-8)', () => {
  it('T-COM-TPL-8 use cases and a proposed solution are read as the motivation and the proposal', () => {
    const body = `# Type aliases\n\n## Summary\n\n${FILL}\n\n## Use cases / motivation\n\n${FILL}\n\n## Proposed solution\n\n${FILL}\n`;
    const r = run(body, {
      kind: 'RFC',
      lifecycle: rfcLife,
      path: 'proposals/KEEP-0004-type-aliases.md',
    });
    expect(r.template).toBe('rfc-proposal');
    expect(r.completeness).toBe(1);
  });

  it.each(['Use cases', 'Motivation / use cases'])(
    'T-COM-TPL-8 %j is read as the motivation',
    h => {
      const body = `# T\n\n## Summary\n\n${FILL}\n\n## ${h}\n\n${FILL}\n\n## Proposal\n\n${FILL}\n`;
      const r = run(body, {
        kind: 'RFC',
        lifecycle: rfcLife,
        path: 'proposals/KEEP-0004-t.md',
      });
      expect(r.template).toBe('rfc-proposal');
      expect(r.completeness).toBe(1);
    },
  );
});

describe('a record filed under the other kind (COM-PARSE-40)', () => {
  const rustLegacy = `---\nstatus: accepted\n---\n\n# Fulfilment event bus\n\n## Summary\n\n${FILL}\n\n## Motivation\n\n${FILL}\n\n## Detailed design\n\n${FILL}\n\n## Drawbacks\n\n${FILL}\n\n## Alternatives\n\n${FILL}\n\n## Unresolved questions\n\n${FILL}\n`;
  const nygardDoc = `---\nstatus: accepted\n---\n\n# Use Postgres\n\n## Status\n\nAccepted\n\n## Context\n\n${FILL}\n\n## Decision\n\n${FILL}\n\n## Consequences\n\n${FILL}\n`;

  it('T-COM-PARSE-40 an ADR with the layout of an RFC template stays unknown and says which template it fits', () => {
    const r = run(rustLegacy, {
      path: 'docs/adr/0004-fulfilment-event-bus.md',
    });
    expect(r.template).toBe('unknown');
    expect(codes(r)).toEqual(
      expect.arrayContaining(['UNKNOWN_TEMPLATE', 'KIND_MISMATCH']),
    );
    const w = r.warnings.find(x => x.code === 'KIND_MISMATCH');
    expect(w?.message).toContain('rfc-rust-legacy');
    expect(w?.message).toContain('RFC');
    expect(w?.message).toContain('ADR');
  });

  it('T-COM-PARSE-40 an RFC with the layout of an ADR template says so too', () => {
    const r = run(nygardDoc, {
      kind: 'RFC',
      lifecycle: rfcLife,
      path: 'rfcs/0002-use-postgres.md',
    });
    expect(r.template).toBe('unknown');
    const w = r.warnings.find(x => x.code === 'KIND_MISMATCH');
    expect(w?.message).toContain('nygard');
    expect(w?.message).toContain('ADR');
  });

  it('T-COM-PARSE-40 a record that fits a template of its own kind has no kind warning', () => {
    const r = run(nygardDoc, { path: 'docs/adr/0002-use-postgres.md' });
    expect(r.template).toBe('nygard');
    expect(codes(r)).not.toContain('KIND_MISMATCH');
  });

  it('T-COM-PARSE-40 a record that fits no template of either kind has no kind warning', () => {
    const r = run('# T\n\n## Alpha\n\ntext\n\n## Beta\n\nmore\n');
    expect(r.template).toBe('unknown');
    expect(codes(r)).toContain('UNKNOWN_TEMPLATE');
    expect(codes(r)).not.toContain('KIND_MISMATCH');
  });
});
