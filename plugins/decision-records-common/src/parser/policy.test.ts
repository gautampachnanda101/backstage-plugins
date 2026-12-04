import { resolveRules, rulesConfigSchema, type RulesConfig } from './policy';

const rule = (code: string, max = 80) => ({
  code,
  check: 'title-max-length' as const,
  max,
});
const policy: RulesConfig = {
  disabled: ['DIAGRAM_NO_ALT'],
  custom: [rule('ALL_LEN', 100)],
  kinds: { ADR: { disabled: ['NO_STATUS'], custom: [rule('ADR_LEN', 90)] } },
  types: {
    security: {
      kind: 'ADR',
      label: 'Security',
      custom: [rule('ALL_LEN', 60), rule('SEC_LEN')],
      disabled: ['NO_NUMBER'],
    },
    process: { kind: 'RFC', custom: [rule('RFC_LEN')] },
  },
};

describe('layered rules', () => {
  it('T-COM-POL-1 applies base, kind, type and template levels together, with the more specific level winning for a code', () => {
    const r = resolveRules(policy, {
      kind: 'ADR',
      type: 'security',
      template: {
        rules: [rule('TPL_LEN', 50), rule('SEC_LEN', 40)],
        disabledRules: ['BROKEN_LINK'],
      },
    });
    expect([...r.disabled].sort()).toEqual([
      'BROKEN_LINK',
      'DIAGRAM_NO_ALT',
      'NO_NUMBER',
      'NO_STATUS',
    ]);
    const byCode = Object.fromEntries(
      r.rules.map(x => [x.code, (x as any).max]),
    );
    expect(byCode).toEqual({
      ALL_LEN: 60,
      ADR_LEN: 90,
      SEC_LEN: 40,
      TPL_LEN: 50,
    });
  });

  it('T-COM-POL-2 ignores levels that do not apply: another kind, another type, no policy', () => {
    const r = resolveRules(policy, { kind: 'RFC' });
    expect([...r.disabled]).toEqual(['DIAGRAM_NO_ALT']);
    expect(r.rules.map(x => x.code)).toEqual(['ALL_LEN']);
    const wrongKind = resolveRules(policy, { kind: 'RFC', type: 'security' });
    expect(wrongKind.rules.map(x => x.code)).toEqual(['ALL_LEN']);
    const none = resolveRules(undefined, { kind: 'ADR' });
    expect(none.disabled.size).toBe(0);
    expect(none.rules).toEqual([]);
  });

  it('T-COM-POL-3 lets a more specific level switch a check on again by defining a rule with its code, and switch a rule off', () => {
    const p: RulesConfig = {
      custom: [rule('X')],
      kinds: { ADR: { disabled: ['X'] } },
      types: { t: { kind: 'ADR', custom: [rule('X', 5)] } },
    };
    expect(resolveRules(p, { kind: 'ADR' }).rules).toEqual([]);
    expect(resolveRules(p, { kind: 'ADR', type: 't' }).rules).toEqual([
      rule('X', 5),
    ]);
    expect(resolveRules(p, { kind: 'ADR', type: 't' }).disabled.has('X')).toBe(
      false,
    );
  });

  it('T-COM-POL-4 validates the configuration', () => {
    expect(rulesConfigSchema.safeParse(policy).success).toBe(true);
    expect(rulesConfigSchema.safeParse({}).success).toBe(true);
    expect(rulesConfigSchema.safeParse({ disabled: ['lower'] }).success).toBe(
      false,
    );
    expect(
      rulesConfigSchema.safeParse({ types: { Bad_Id: { kind: 'ADR' } } })
        .success,
    ).toBe(false);
    expect(
      rulesConfigSchema.safeParse({ types: { ok: { kind: 'NOTE' } } }).success,
    ).toBe(false);
    expect(rulesConfigSchema.safeParse({ kinds: { NOTE: {} } }).success).toBe(
      false,
    );
    expect(rulesConfigSchema.safeParse({ colour: 1 }).success).toBe(false);
  });
});
