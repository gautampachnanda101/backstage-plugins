import {
  FindingCatalogue,
  DEFAULT_FINDINGS,
  findingsConfigSchema,
} from './findings';

describe('FindingCatalogue', () => {
  it('T-COM-FIND-1 describes every parser warning code by default', () => {
    const c = new FindingCatalogue();
    const codes = [
      'RECORD_TOO_LARGE',
      'NO_TITLE',
      'NO_STATUS',
      'UNKNOWN_STATUS',
      'NO_NUMBER',
      'BAD_FRONTMATTER',
      'UNKNOWN_TEMPLATE',
      'KIND_MISMATCH',
      'NAME_MISMATCH',
      'UNKNOWN_TYPE',
      'MISSING_REQUIRED_SECTION',
      'BAD_LINK',
      'BROKEN_LINK',
      'DIAGRAM_NO_ALT',
      'TOO_MANY_DIAGRAMS',
    ];
    for (const code of codes) {
      const f = c.get(code);
      expect(f.code).toBe(code);
      expect(f.label).not.toMatch(/_/);
      expect(f.explanation).not.toBe('');
      expect(f.fix).not.toBe('');
    }
    expect(Object.keys(DEFAULT_FINDINGS).sort()).toEqual([...codes].sort());
  });

  it('T-COM-FIND-2 lets configuration rename a finding, change one field, and add a code of its own', () => {
    const c = new FindingCatalogue({
      NO_NUMBER: {
        label: 'Missing ADR number',
        fix: 'Name the file ADR-001-title.md',
      },
      ACME_NO_OWNER: {
        label: 'No owner',
        explanation: 'Every ADR needs an owner.',
        fix: 'Add owner.',
      },
    });
    expect(c.get('NO_NUMBER')).toMatchObject({
      label: 'Missing ADR number',
      fix: 'Name the file ADR-001-title.md',
      explanation: DEFAULT_FINDINGS.NO_NUMBER.explanation,
    });
    expect(c.get('ACME_NO_OWNER').label).toBe('No owner');
    expect(c.all().map(f => f.code)).toContain('ACME_NO_OWNER');
  });

  it('T-COM-FIND-3 describes an unknown code generically, keeping it out of the text', () => {
    const f = new FindingCatalogue().get('SOMETHING_NEW');
    expect(f.code).toBe('SOMETHING_NEW');
    expect(f.label).toBe('Other problem');
    expect(f.label + f.explanation + f.fix).not.toContain('SOMETHING_NEW');
    expect(new FindingCatalogue().fallback().label).toBe('Other problem');
  });

  it('T-COM-FIND-4 fills the gaps of a new code that gives only a label', () => {
    const f = new FindingCatalogue({ X: { label: 'X thing' } }).get('X');
    expect(f.explanation).not.toBe('');
    expect(f.fix).not.toBe('');
  });

  it('T-COM-FIND-5 validates the configuration shape', () => {
    expect(
      findingsConfigSchema.safeParse({ A_B: { label: 'x' } }).success,
    ).toBe(true);
    expect(findingsConfigSchema.safeParse({ a: { label: 'x' } }).success).toBe(
      false,
    );
    expect(findingsConfigSchema.safeParse({ A: { label: '' } }).success).toBe(
      false,
    );
    expect(
      findingsConfigSchema.safeParse({ A: { colour: 'red' } }).success,
    ).toBe(false);
  });
});
