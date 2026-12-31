import { InputError } from '@backstage/errors';
import { LifecycleRegistry } from '../lifecycle';
import {
  BUILTIN_TEMPLATES,
  TemplateDefinition,
  TemplateRegistry,
  renderSkeleton,
} from './index';

const custom: TemplateDefinition = {
  id: 'acme-custom',
  kind: 'ADR',
  title: 'Acme',
  description: 'd',
  source: 'custom',
  sections: [{ heading: 'Why', required: true }],
  skeleton: '# {{title}}\n\n## Why\n',
  statusFrom: 'frontmatter',
};

describe('TemplateRegistry', () => {
  it('T-COM-TPL-1 rejects duplicate ids', () => {
    const r = new TemplateRegistry();
    r.register(custom);
    expect(() => r.register(custom)).toThrow(InputError);
  });

  it.each([
    ['bad id', { ...custom, id: 'Bad Id' }],
    ['no sections and no phrases', { ...custom, id: 'empty', sections: [] }],
    ['empty skeleton', { ...custom, id: 'noskel', skeleton: '' }],
    ['bad kind', { ...custom, id: 'badkind', kind: 'XYZ' as any }],
  ])('T-COM-TPL-1 rejects an invalid definition: %s', (_n, def) => {
    expect(() =>
      new TemplateRegistry().register(def as TemplateDefinition),
    ).toThrow(InputError);
  });

  it('T-COM-TPL-1 accepts minChars and rejects a zero minimum', () => {
    const r = new TemplateRegistry();
    r.register({
      ...custom,
      id: 'short',
      sections: [{ heading: 'Status', required: true, minChars: 1 }],
    });
    expect(() =>
      r.register({
        ...custom,
        id: 'zero',
        sections: [{ heading: 'Status', required: true, minChars: 0 }],
      }),
    ).toThrow(InputError);
  });

  it('T-COM-TPL-3 required Status sections of the built-ins need only one character', () => {
    for (const t of new TemplateRegistry().list()) {
      for (const s of t.sections.filter(x => x.heading === 'Status')) {
        expect(s.minChars).toBe(1);
      }
    }
  });

  it('T-COM-TPL-5 validates the naming settings of a template', () => {
    const r = new TemplateRegistry();
    r.register({
      ...custom,
      id: 'named',
      naming: {
        directory: 'docs/decisions',
        pattern: 'ADR-{number:3}-{slug}.md',
      },
    });
    expect(r.get('named')?.naming?.directory).toBe('docs/decisions');
    const bad = (naming: unknown, id: string) =>
      expect(() =>
        r.register({ ...custom, id, naming } as TemplateDefinition),
      ).toThrow(InputError);
    bad({ pattern: '{slug}.md' }, 'no-number');
    bad({ directory: '/etc' }, 'absolute');
    bad({ directory: 'a/../b' }, 'escape');
    bad({ colour: 'red' }, 'extra');
  });

  it('T-COM-TPL-6 validates the rules and disabled checks of a template', () => {
    const r = new TemplateRegistry();
    const rule = {
      code: 'ACME_NO_OWNER',
      check: 'frontmatter-required',
      field: 'owner',
    };
    r.register({
      ...custom,
      id: 'ruled',
      rules: [rule],
      disabledRules: ['NO_NUMBER'],
    } as TemplateDefinition);
    expect(r.get('ruled')?.rules).toHaveLength(1);
    const bad = (extra: unknown, id: string) =>
      expect(() =>
        r.register({
          ...custom,
          id,
          ...(extra as object),
        } as TemplateDefinition),
      ).toThrow(InputError);
    bad({ rules: [rule, rule] }, 'dup');
    bad({ rules: [{ code: 'x', check: 'nope' }] }, 'unknown');
    bad({ disabledRules: ['lower'] }, 'lower');
  });

  it('T-COM-TPL-1 accepts a phrase-only template', () => {
    const r = new TemplateRegistry();
    r.register({
      ...custom,
      id: 'phrasey',
      sections: [],
      phrases: ['we decided'],
    });
    expect(r.get('phrasey')).toBeDefined();
  });

  it('T-COM-TPL-3 lists 18 ADR and 4 RFC built-ins', () => {
    const r = new TemplateRegistry();
    expect(r.list({ kind: 'ADR' })).toHaveLength(18);
    expect(r.list({ kind: 'RFC' })).toHaveLength(4);
    expect(r.list()).toHaveLength(22);
    expect(BUILTIN_TEMPLATES).toHaveLength(22);
  });

  it('T-COM-TPL-3 includes every adr.github.io template family', () => {
    const ids = new TemplateRegistry().list().map(t => t.id);
    for (const id of [
      'madr-4-full',
      'madr-4-full-bare',
      'madr-4-minimal',
      'madr-4-minimal-bare',
      'nygard',
      'y-statement-short',
      'y-statement-long',
      'iso-42010',
      'tyree-akerman',
      'merson',
      'alexandrian',
      'business-case',
      'planguage',
      'arc42',
      'edgex',
      'gareth-morgan',
      'gig-cymru',
      'itd',
      'rfc-rust',
      'rfc-design-doc',
      'rfc-rust-legacy',
      'rfc-proposal',
    ]) {
      expect(ids).toContain(id);
    }
  });

  it('T-COM-TPL-3 get returns undefined for unknown ids and honours an explicit list', () => {
    expect(new TemplateRegistry().get('zzz')).toBeUndefined();
    expect(new TemplateRegistry([custom]).list()).toEqual([custom]);
  });

  it('T-COM-TPL-3 built-ins carry attribution for MADR and Nygard', () => {
    const r = new TemplateRegistry();
    expect(r.get('madr-4-full')!.description).toMatch(/MADR/);
    expect(r.get('nygard')!.description).toMatch(/Nygard/);
  });
});

describe('template lifecycles', () => {
  it('T-COM-TPL-10 names a lifecycle only where the template needs words of its own, and the lifecycle exists for the same kind', () => {
    const lifecycles = new LifecycleRegistry();
    const named = BUILTIN_TEMPLATES.filter(t => t.defaultLifecycle).map(t => [
      t.id,
      t.defaultLifecycle,
    ]);
    expect(named).toEqual([
      ['edgex', 'edgex'],
      ['gareth-morgan', 'gareth-morgan'],
    ]);
    const kinds = BUILTIN_TEMPLATES.filter(t => t.defaultLifecycle).map(t => [
      lifecycles.get(t.defaultLifecycle!)?.kind,
      t.kind,
    ]);
    expect(kinds).toEqual([
      ['ADR', 'ADR'],
      ['ADR', 'ADR'],
    ]);
  });

  it('T-COM-TPL-10 gives one registry another lifecycle for a template without changing the built-in or another registry', () => {
    const a = new TemplateRegistry();
    const b = new TemplateRegistry();
    a.setDefaultLifecycle('nygard', 'acme');
    expect(a.get('nygard')?.defaultLifecycle).toBe('acme');
    expect(b.get('nygard')?.defaultLifecycle).toBeUndefined();
    expect(
      BUILTIN_TEMPLATES.find(t => t.id === 'nygard')?.defaultLifecycle,
    ).toBeUndefined();
    expect(a.list().map(t => t.id)).toEqual(b.list().map(t => t.id));
    expect(() => a.setDefaultLifecycle('nope', 'acme')).toThrow(
      /Template "nope"/,
    );
  });
});

describe('renderSkeleton', () => {
  it('T-COM-TPL-2 replaces known variables and blanks unknown ones', () => {
    const t = { ...custom, skeleton: '# {{title}} by {{owner}} {{unknown}}|' };
    expect(renderSkeleton(t, { title: 'T', owner: 'me' })).toBe('# T by me |');
  });

  it('T-COM-TPL-2 is logic-less: no other syntax is interpreted', () => {
    const t = {
      ...custom,
      skeleton: '{{#if x}}hi{{/if}} {{ title }} {{{title}}}',
    };
    expect(renderSkeleton(t, { title: 'T', x: 'y' })).toBe(
      '{{#if x}}hi{{/if}} {{ title }} {T}',
    );
  });

  it('T-COM-TPL-2 does not re-expand injected placeholders', () => {
    const t = { ...custom, skeleton: '{{title}}' };
    expect(renderSkeleton(t, { title: '{{owner}}', owner: 'x' })).toBe(
      '{{owner}}',
    );
  });
});
