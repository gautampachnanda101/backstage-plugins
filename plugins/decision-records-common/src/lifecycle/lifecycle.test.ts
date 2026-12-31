import { InputError } from '@backstage/errors';
import {
  BUILTIN_LIFECYCLES,
  Lifecycle,
  LifecycleRegistry,
  STATUS_CATEGORIES,
  categoryOf,
  isAllowedTransition,
  lifecycleSchema,
  resolveStatus,
} from './index';
import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';

const acmeArb: Lifecycle = {
  id: 'acme-arb',
  kind: 'ADR',
  title: 'ARB',
  initial: 'proposed',
  statuses: [
    { id: 'proposed', label: 'Proposed', category: 'open' },
    { id: 'trial', label: 'In trial', category: 'open', synonyms: ['pilot'] },
    {
      id: 'ratified',
      label: 'Ratified by ARB',
      category: 'accepted',
      synonyms: ['approved by arb'],
    },
    {
      id: 'on-hold',
      label: 'On hold',
      category: 'rejected',
      synonyms: ['parked'],
    },
    { id: 'retired', label: 'Retired', category: 'retired' },
    { id: 'superseded', label: 'Superseded', category: 'superseded' },
  ],
  transitions: {
    proposed: ['trial', 'ratified', 'on-hold'],
    trial: ['ratified', 'on-hold'],
    ratified: ['retired', 'superseded'],
  },
};

const adr = () => new LifecycleRegistry().defaultFor('ADR');
const rfc = () => new LifecycleRegistry().defaultFor('RFC');

describe('lifecycleSchema', () => {
  const base = () => JSON.parse(JSON.stringify(acmeArb)) as Lifecycle;

  it('T-COM-LIFE-1 accepts a valid lifecycle', () => {
    expect(lifecycleSchema.safeParse(base()).success).toBe(true);
  });

  it('T-COM-LIFE-1 rejects a lifecycle with no open status', () => {
    const l = base();
    l.statuses = l.statuses.filter(s => s.category !== 'open');
    l.initial = 'ratified';
    l.transitions = undefined;
    expect(lifecycleSchema.safeParse(l).success).toBe(false);
  });

  it('T-COM-LIFE-1 rejects duplicate status ids', () => {
    const l = base();
    l.statuses.push({ id: 'trial', label: 'Dup', category: 'open' });
    expect(lifecycleSchema.safeParse(l).success).toBe(false);
  });

  it('T-COM-LIFE-1 rejects an initial status that is not in the list', () => {
    const l = base();
    l.initial = 'nope';
    expect(lifecycleSchema.safeParse(l).success).toBe(false);
  });

  it('T-COM-LIFE-1 rejects a transition source that is unknown', () => {
    const l = base();
    l.transitions = { ghost: ['trial'] };
    expect(lifecycleSchema.safeParse(l).success).toBe(false);
  });

  it('T-COM-LIFE-1 rejects a transition target that is unknown', () => {
    const l = base();
    l.transitions = { proposed: ['ghost'] };
    expect(lifecycleSchema.safeParse(l).success).toBe(false);
  });

  it('T-COM-LIFE-1 rejects a non kebab-case id and an unknown category', () => {
    const l = base();
    l.statuses[0].id = 'Not Kebab';
    expect(lifecycleSchema.safeParse(l).success).toBe(false);
    const m = base();
    (m.statuses[0] as any).category = 'weird';
    expect(lifecycleSchema.safeParse(m).success).toBe(false);
  });
});

describe('LifecycleRegistry', () => {
  it('T-COM-LIFE-2 ships adr-default and rfc-default', () => {
    const r = new LifecycleRegistry();
    expect(r.get('adr-default')?.kind).toBe('ADR');
    expect(r.get('rfc-default')?.kind).toBe('RFC');
    expect(r.list('RFC').map(l => l.id)).toEqual(['rfc-default']);
    expect(r.list().length).toBe(BUILTIN_LIFECYCLES.length);
  });

  it('T-COM-LIFE-2 rejects duplicate registration and invalid lifecycles', () => {
    const r = new LifecycleRegistry();
    r.register(acmeArb);
    expect(() => r.register(acmeArb)).toThrow(InputError);
    expect(() => r.register({ ...acmeArb, id: 'x', initial: 'nope' })).toThrow(
      InputError,
    );
  });

  it('T-COM-LIFE-2 lets a custom lifecycle become the default', () => {
    const r = new LifecycleRegistry();
    r.register(acmeArb);
    r.setDefault('ADR', 'acme-arb');
    expect(r.defaultFor('ADR').id).toBe('acme-arb');
    expect(() => r.setDefault('ADR', 'missing')).toThrow(InputError);
    expect(() => r.setDefault('RFC', 'acme-arb')).toThrow(InputError);
  });

  it('T-COM-LIFE-2 can be constructed with an explicit list', () => {
    const r = new LifecycleRegistry([acmeArb, ...BUILTIN_LIFECYCLES]);
    expect(r.get('acme-arb')).toBeDefined();
  });
});

describe('resolveStatus', () => {
  const adrRows: Array<[string, string, string]> = [
    ['proposed', 'proposed', 'open'],
    ['draft', 'proposed', 'open'],
    ['open', 'proposed', 'open'],
    ['in review', 'proposed', 'open'],
    ['under review', 'proposed', 'open'],
    ['accepted', 'accepted', 'accepted'],
    ['approved', 'accepted', 'accepted'],
    ['adopted', 'accepted', 'accepted'],
    ['decided', 'accepted', 'accepted'],
    ['rejected', 'rejected', 'rejected'],
    ['declined', 'rejected', 'rejected'],
    ['deprecated', 'deprecated', 'retired'],
    ['obsolete', 'deprecated', 'retired'],
    ['superseded', 'superseded', 'superseded'],
    ['replaced', 'superseded', 'superseded'],
  ];
  it.each(adrRows)('T-COM-LIFE-3 adr: %s → %s (%s)', (raw, id, category) => {
    const r = resolveStatus(adr(), raw);
    expect(r.id).toBe(id);
    expect(r.category).toBe(category);
    expect(r.matched).toBe(true);
  });

  const rfcRows: Array<[string, string, string]> = [
    ['draft', 'draft', 'open'],
    ['wip', 'draft', 'open'],
    ['review', 'review', 'open'],
    ['in review', 'review', 'open'],
    ['discussion', 'review', 'open'],
    ['fcp', 'fcp', 'open'],
    ['final comment period', 'fcp', 'open'],
    ['accepted', 'accepted', 'accepted'],
    ['merged', 'accepted', 'accepted'],
    ['rejected', 'rejected', 'rejected'],
    ['postponed', 'rejected', 'rejected'],
    ['withdrawn', 'withdrawn', 'rejected'],
    ['abandoned', 'withdrawn', 'rejected'],
    ['implemented', 'implemented', 'retired'],
    ['shipped', 'implemented', 'retired'],
  ];
  it.each(rfcRows)('T-COM-LIFE-3 rfc: %s → %s (%s)', (raw, id, category) => {
    const r = resolveStatus(rfc(), raw);
    expect(r.id).toBe(id);
    expect(r.category).toBe(category);
  });

  it('T-COM-LIFE-4 normalises markdown emphasis, links and trailing text', () => {
    expect(resolveStatus(adr(), '**Accepted** (2024-01-01)')).toMatchObject({
      id: 'accepted',
      category: 'accepted',
      source: 'synonym',
    });
    expect(
      resolveStatus(adr(), 'Superseded by [ADR-0005](0005-x.md)'),
    ).toMatchObject({
      id: 'superseded',
      category: 'superseded',
    });
    expect(resolveStatus(adr(), '  `Accepted`.\nsecond line ')).toMatchObject({
      id: 'accepted',
    });
  });

  it('T-COM-LIFE-4 reports an exact match by id and by label', () => {
    expect(resolveStatus(adr(), 'accepted')).toMatchObject({ source: 'exact' });
    expect(resolveStatus(acmeArb, 'Ratified by ARB')).toMatchObject({
      id: 'ratified',
      source: 'exact',
    });
  });

  it('T-COM-LIFE-4 falls back to initial without throwing', () => {
    expect(resolveStatus(adr(), 'banana')).toMatchObject({
      id: 'proposed',
      category: 'open',
      source: 'initial',
      matched: false,
    });
    expect(resolveStatus(adr(), undefined)).toMatchObject({
      matched: false,
      source: 'initial',
    });
    expect(resolveStatus(adr(), '')).toMatchObject({ matched: false });
  });

  it('T-COM-LIFE-4 resolves a custom lifecycle and does not leak built-in words', () => {
    expect(resolveStatus(acmeArb, 'Approved by ARB')).toMatchObject({
      id: 'ratified',
      category: 'accepted',
      source: 'synonym',
    });
    expect(resolveStatus(acmeArb, 'accepted')).toMatchObject({
      id: 'proposed',
      matched: false,
      source: 'initial',
    });
    expect(resolveStatus(acmeArb, 'parked')).toMatchObject({ id: 'on-hold' });
  });

  it('T-COM-LIFE-4 prefers the longest matching prefix', () => {
    const l: Lifecycle = {
      id: 'l',
      kind: 'ADR',
      title: 'l',
      initial: 'a',
      statuses: [
        { id: 'a', label: 'A', category: 'open', synonyms: ['in'] },
        {
          id: 'b',
          label: 'B',
          category: 'accepted',
          synonyms: ['in progress'],
        },
      ],
    };
    expect(resolveStatus(l, 'in progress now').id).toBe('b');
  });
});

describe('helpers', () => {
  it('T-COM-LIFE-5 categoryOf finds a category or undefined', () => {
    expect(categoryOf(adr(), 'accepted')).toBe('accepted');
    expect(categoryOf(adr(), 'zzz')).toBeUndefined();
  });

  it('T-COM-LIFE-5 isAllowedTransition without transitions is always true', () => {
    expect(isAllowedTransition(adr(), 'accepted', 'proposed')).toBe(true);
  });

  it('T-COM-LIFE-5 isAllowedTransition honours defined transitions', () => {
    expect(isAllowedTransition(acmeArb, 'proposed', 'trial')).toBe(true);
    expect(isAllowedTransition(acmeArb, 'proposed', 'retired')).toBe(false);
    expect(isAllowedTransition(acmeArb, 'retired', 'proposed')).toBe(false);
  });

  it('exposes exactly five categories', () => {
    expect([...STATUS_CATEGORIES]).toEqual([
      'open',
      'accepted',
      'rejected',
      'retired',
      'superseded',
    ]);
  });
});

describe('no hard-coded status vocabulary (COM-LIFE-8)', () => {
  const srcRoot = join(__dirname, '..');
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const f of readdirSync(dir)) {
      const p = join(dir, f);
      if (statSync(p).isDirectory()) {
        if (f !== '__fixtures__') walk(p);
      } else if (f.endsWith('.ts') && !f.endsWith('.test.ts')) {
        files.push(p);
      }
    }
  };
  walk(srcRoot);

  it('T-COM-LIFE-6 no file except builtins.ts and templates data contains a built-in status id literal', () => {
    // 'accepted' and 'superseded' are also category names (allowed everywhere), so only
    // status ids that are NOT categories are checked here.
    const literals = [
      "'proposed'",
      "'deprecated'",
      "'implemented'",
      "'withdrawn'",
      "'fcp'",
    ];
    const offenders: string[] = [];
    for (const f of files) {
      if (f.endsWith('lifecycle/builtins.ts')) continue;
      const text = readFileSync(f, 'utf8');
      for (const lit of literals) {
        if (text.includes(lit)) offenders.push(`${f}: ${lit}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('T-COM-LIFE-9 reads the status words of Gareth Morgan and EdgeX as their own', () => {
    const r = new LifecycleRegistry();
    const morgan = r.get('gareth-morgan')!;
    expect(morgan.kind).toBe('ADR');
    expect(resolveStatus(morgan, 'ACTIVE, agreed at the forum')).toMatchObject({
      id: 'active',
      category: 'accepted',
      matched: true,
    });
    expect(resolveStatus(morgan, 'DEPRECATED by [0007]').category).toBe(
      'retired',
    );
    expect(resolveStatus(morgan, 'DRAFT').category).toBe('open');
    const edgex = r.get('edgex')!;
    expect(resolveStatus(edgex, 'approved').category).toBe('accepted');
    expect(resolveStatus(edgex, 'amended').id).toBe('amended');
    expect(resolveStatus(edgex, 'pending').category).toBe('open');
  });

  it('T-COM-LIFE-9 leaves the default lifecycle of each kind as it was', () => {
    const r = new LifecycleRegistry();
    expect(r.defaultFor('ADR').id).toBe('adr-default');
    expect(r.defaultFor('RFC').id).toBe('rfc-default');
  });
});
