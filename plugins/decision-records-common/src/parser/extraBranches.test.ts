import { LifecycleRegistry } from '../lifecycle';
import { TemplateRegistry } from '../templates';
import { extractLabels } from './diagrams';
import { parseRecord, ParseInput } from './parseRecord';
import { dirname, resolveRelative } from './posix';

const lifecycles = new LifecycleRegistry();
const FILL = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit sed do.';
const run = (content: string, extra: Partial<ParseInput> = {}) =>
  parseRecord({
    content,
    path: 'docs/adr/0042-x.md',
    kind: 'ADR',
    lifecycle: lifecycles.defaultFor('ADR'),
    registry: new TemplateRegistry(),
    ...extra,
  });
const codes = (r: ReturnType<typeof run>) => r.warnings.map(w => w.code);

describe('posix helpers', () => {
  it('dirname and resolveRelative edge cases', () => {
    expect(dirname('x.md')).toBe('');
    expect(dirname('a/b/x.md')).toBe('a/b');
    expect(resolveRelative('a/b', './c.md')).toBe('a/b/c.md');
    expect(resolveRelative('a/b', 'x//y.md')).toBe('a/b/x/y.md');
    expect(resolveRelative('a/b', '/root/c.md')).toBe('root/c.md');
    expect(resolveRelative('a', '../b.md')).toBe('b.md');
    expect(resolveRelative('a', '../../b.md')).toBeUndefined();
    expect(resolveRelative('', '../b.md')).toBeUndefined();
  });
});

describe('links: edge cases', () => {
  it('T-COM-PARSE-9 a frontmatter path that escapes the repo root is a BAD_LINK', () => {
    const r = run('---\nrelates-to: ["../../../outside.md"]\n---\n# T\n');
    expect(r.links.relatesTo).toEqual([]);
    expect(codes(r)).toContain('BAD_LINK');
  });

  it('T-COM-PARSE-9 body links that escape the root, or are not markdown files, are ignored', () => {
    const r = run(
      '# T\n\n## Related\n\n* [a](../../../x.md)\n* [b](notes.txt)\n* [c](https://x.io/y.md)\n',
    );
    expect(r.links.relatesTo).toEqual([]);
  });

  it('T-COM-PARSE-9 duplicate references are collapsed', () => {
    const r = run(
      '---\nrelates-to: ["0007-a.md", "0007-a.md"]\n---\n# T\n\n## Related\n\n* [a](0007-a.md)\n* [again](0007-a.md)\n',
    );
    expect(r.links.relatesTo).toEqual(['path:docs/adr/0007-a.md']);
  });

  it('T-COM-PARSE-9 an invalid implements-rfc is a BAD_LINK, a valid one is kept', () => {
    expect(codes(run('---\nimplements-rfc: bare\n---\n# T\n'))).toContain(
      'BAD_LINK',
    );
    expect(
      run('---\nimplements-rfc: rfc:default/x\n---\n# T\n').links.implementsRfc,
    ).toBe('rfc:default/x');
  });

  it('T-COM-PARSE-9 a superseded status linking to an external page records no supersededBy path', () => {
    const r = run(
      '# T\n\n* Status: superseded by [ADR](https://example.com/adr)\n',
    );
    expect(r.status.category).toBe('superseded');
    expect(r.links.supersededBy).toEqual([]);
  });

  it('T-COM-PARSE-9 an empty Status section falls through to a Status: line', () => {
    const r = run('# T\n\n## Status\n\n## Context\n\nStatus: rejected\n');
    expect(r.status.id).toBe('rejected');
  });

  it('T-COM-PARSE-9 a repo-root record resolves relative links from the root', () => {
    const r = run('# T\n\n## Related\n\n* [a](other.md)\n', {
      path: '0001-root.md',
    });
    expect(r.links.relatesTo).toEqual(['path:other.md']);
  });
});

describe('frontmatter: edge cases', () => {
  it('T-COM-PARSE-5 a YAML alias bomb inside frontmatter is BAD_FRONTMATTER', () => {
    const bomb = [
      'a: &a [x,x,x,x,x,x,x,x,x]',
      ...Array.from({ length: 60 }, (_, i) => `b${i}: *a`),
    ].join('\n');
    const r = run(`---\n${bomb}\n---\n# T\n`);
    expect(codes(r)).toContain('BAD_FRONTMATTER');
    expect(r.frontmatter).toEqual({});
  });

  it('T-COM-PARSE-5 empty frontmatter is not an error', () => {
    const r = run('---\n---\n# T\n');
    expect(codes(r)).not.toContain('BAD_FRONTMATTER');
  });

  it('T-COM-PARSE-5 empty string values are ignored, and lists keep only strings and numbers', () => {
    const r = run(
      '---\nowner: ""\ntags: [1, true, {a: 1}, x, " "]\ndeciders: [7, y]\n---\n# T\n',
    );
    expect(r.owner).toBeUndefined();
    expect(r.tags).toEqual(['1', 'x']);
    expect(r.deciders).toEqual(['7', 'y']);
  });
});

describe('detection: edge cases', () => {
  it('T-COM-PARSE-12 a registry without templates of the record kind yields unknown', () => {
    const rfcOnly = new TemplateRegistry(
      new TemplateRegistry().list({ kind: 'RFC' }),
    );
    const r = run(`# T\n\n## Context\n\n${FILL}\n`, { registry: rfcOnly });
    expect(r.template).toBe('unknown');
    expect(r.templateConfidence).toBe(0);
  });

  it('T-COM-PARSE-12 a custom template with only optional sections is complete when matched', () => {
    const registry = new TemplateRegistry();
    registry.register({
      id: 'optional-only',
      kind: 'ADR',
      title: 'o',
      description: 'd',
      source: 'custom',
      statusFrom: 'frontmatter',
      sections: [
        { heading: 'Alpha', required: false },
        { heading: 'Beta', required: false },
      ],
      skeleton: '# {{title}}\n\n## Alpha\n\n## Beta\n',
    });
    const r = run(`# T\n\n## Alpha\n\n${FILL}\n\n## Beta\n\n${FILL}\n`, {
      registry,
    });
    expect(r.template).toBe('optional-only');
    expect(r.completeness).toBe(1);
  });
});

describe('diagrams: edge cases', () => {
  const doc = (body: string) =>
    run(`---\nstatus: accepted\n---\n# T\n\n${body}\n`);

  it('T-COM-PARSE-8 a diagram followed by an ordinary paragraph gets no caption', () => {
    const r = doc(
      '```mermaid\nflowchart LR\n a-->b\n```\n\nJust a normal paragraph.',
    );
    expect(r.diagrams[0].alt).toBeUndefined();
  });

  it('T-COM-PARSE-8 @startuml paragraphs accept a caption', () => {
    const r = doc('@startuml\nA -> B\n@enduml\n\nFigure: A talks to B');
    expect(r.diagrams[0].alt).toBe('A talks to B');
  });

  it('T-COM-PARSE-8 likec4 fragments: empty fragment, image with view, plain link without view, empty link text', () => {
    expect(doc('[m](model.c4#)').diagrams[0].view).toBeUndefined();
    expect(doc('![m](model.c4#ctx)').diagrams[0]).toMatchObject({
      type: 'likec4',
      view: 'ctx',
      alt: 'm',
    });
    expect(doc('[pic](a.png)').diagrams[0]).toMatchObject({
      type: 'image',
      alt: 'pic',
    });
    expect(doc('[](a.png)').diagrams[0].alt).toBeUndefined();
  });

  it('T-COM-PARSE-8 query strings are stripped from diagram paths', () => {
    expect(doc('![x](a.svg?raw=true)').diagrams[0].path).toBe('a.svg');
  });
});

describe('extractLabels', () => {
  it('T-COM-PARSE-8 skips empty, over-long and duplicate labels', () => {
    const long = 'x'.repeat(130);
    const labels = extractLabels(
      'mermaid',
      `flowchart LR\n a[Same] --> b[Same]\n c["${long}"] --> d[ ]\n e[Other]`,
    );
    expect(labels).toEqual(['Same', 'Other']);
  });

  it('T-COM-PARSE-8 returns nothing for formats without label extraction', () => {
    expect(extractLabels('graphviz', 'digraph { a -> b }')).toEqual([]);
    expect(extractLabels('image', '')).toEqual([]);
  });
});
