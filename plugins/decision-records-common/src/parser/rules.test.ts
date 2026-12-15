import { ruleSchema, evaluateRule, type TemplateRule } from './rules';
import { buildSections, parseMarkdown } from './ast';

const sectionsOf = (md: string) => buildSections(parseMarkdown(md));
const ctx = (md: string, fm: Record<string, unknown> = {}, title = 'T') => ({
  fm,
  title,
  sections: sectionsOf(md),
});
const doc =
  '# T\n\n## Considered Options\n\n* Kafka\n* SNS\n\n## Decision\n\nUse Kafka because replay.\n';

describe('template rules', () => {
  it('T-COM-RULE-1 frontmatter-required reports an absent or empty field', () => {
    const r: TemplateRule = {
      code: 'ACME_NO_OWNER',
      check: 'frontmatter-required',
      field: 'owner',
    };
    expect(evaluateRule(r, ctx(doc, { owner: 'team-a' }))).toBeUndefined();
    expect(evaluateRule(r, ctx(doc, {}))).toMatch(/owner/);
    expect(evaluateRule(r, ctx(doc, { owner: '  ' }))).toMatch(/owner/);
    expect(evaluateRule(r, ctx(doc, { owner: ['a'] }))).toBeUndefined();
    expect(evaluateRule(r, ctx(doc, { owner: [] }))).toMatch(/owner/);
  });

  it('T-COM-RULE-2 frontmatter-matches checks a present field against a pattern, and ignores an absent one', () => {
    const r: TemplateRule = {
      code: 'ACME_BAD_DATE',
      check: 'frontmatter-matches',
      field: 'date',
      pattern: '^\\d{4}-\\d{2}-\\d{2}$',
    };
    expect(evaluateRule(r, ctx(doc, { date: '2026-12-04' }))).toBeUndefined();
    expect(evaluateRule(r, ctx(doc, { date: 'yesterday' }))).toMatch(/date/);
    expect(evaluateRule(r, ctx(doc, {}))).toBeUndefined();
  });

  it('T-COM-RULE-3 section-min-items counts the list items in a section, matched by heading in any case', () => {
    const r: TemplateRule = {
      code: 'ACME_TWO_OPTIONS',
      check: 'section-min-items',
      section: 'considered options',
      min: 2,
    };
    expect(evaluateRule(r, ctx(doc))).toBeUndefined();
    expect(evaluateRule({ ...r, min: 3 }, ctx(doc))).toMatch(/at least 3/);
    expect(evaluateRule({ ...r, section: 'Missing' }, ctx(doc))).toMatch(
      /Missing/,
    );
    expect(
      evaluateRule(r, ctx('# T\n\n## Considered Options\n\nKafka and SNS.\n')),
    ).toMatch(/at least 2/);
  });

  it('T-COM-RULE-4 section-matches checks the text of a section against a pattern', () => {
    const r: TemplateRule = {
      code: 'ACME_BECAUSE',
      check: 'section-matches',
      section: 'Decision',
      pattern: 'because',
    };
    expect(evaluateRule(r, ctx(doc))).toBeUndefined();
    expect(evaluateRule(r, ctx('# T\n\n## Decision\n\nUse Kafka.\n'))).toMatch(
      /Decision/,
    );
    expect(evaluateRule({ ...r, section: 'Absent' }, ctx(doc))).toMatch(
      /Absent/,
    );
  });

  it('T-COM-RULE-5 title-max-length counts characters', () => {
    const r: TemplateRule = {
      code: 'ACME_LONG',
      check: 'title-max-length',
      max: 10,
    };
    expect(evaluateRule(r, ctx(doc, {}, 'Short'))).toBeUndefined();
    expect(evaluateRule(r, ctx(doc, {}, 'A much too long title'))).toMatch(
      /10/,
    );
  });

  it('T-COM-RULE-8 section-min-items passes at exactly the minimum, adds up several lists, and ignores paragraphs', () => {
    const r: TemplateRule = {
      code: 'ACME_OPTIONS',
      check: 'section-min-items',
      section: 'Considered Options',
      min: 3,
    };
    expect(evaluateRule(r, ctx(doc))).toMatch(/at least 3 list items/);
    const three = ctx(
      '# T\n\n## Considered Options\n\n* A\n* B\n\nA paragraph between.\n\n* C\n',
    );
    expect(evaluateRule(r, three)).toBeUndefined();
    expect(evaluateRule({ ...r, min: 4 }, three)).toBe(
      'the section "Considered Options" needs at least 4 list items',
    );
  });

  it('T-COM-RULE-8 a rule on a section that is not there says the section is missing, naming it', () => {
    const rules: TemplateRule[] = [
      { code: 'ACME_X', check: 'section-min-items', section: 'Risks', min: 1 },
      {
        code: 'ACME_X',
        check: 'section-matches',
        section: 'Risks',
        pattern: '.',
      },
    ];
    for (const rule of rules)
      expect(evaluateRule(rule, ctx(doc))).toBe(
        'the section "Risks" is missing',
      );
  });

  it('T-COM-RULE-9 section-matches looks only inside the named section', () => {
    const r: TemplateRule = {
      code: 'ACME_WHY',
      check: 'section-matches',
      section: 'Decision',
      pattern: 'Kafka',
    };
    expect(evaluateRule(r, ctx(doc))).toBeUndefined();
    // "Kafka" is in the options list but not in the decision text
    const other = ctx(
      '# T\n\n## Considered Options\n\n* Kafka\n\n## Decision\n\nUse SNS.\n',
    );
    expect(evaluateRule(r, other)).toBe(
      'the section "Decision" does not match Kafka',
    );
  });

  it('T-COM-RULE-10 title-max-length allows exactly the maximum and refuses one more, saying what the limit is', () => {
    const r: TemplateRule = {
      code: 'ACME_LONG',
      check: 'title-max-length',
      max: 5,
    };
    expect(evaluateRule(r, ctx(doc, {}, '12345'))).toBeUndefined();
    expect(evaluateRule(r, ctx(doc, {}, '123456'))).toBe(
      'the title is longer than 5 characters',
    );
    expect(evaluateRule(r, ctx(doc, {}, ''))).toBeUndefined();
  });

  it('T-COM-RULE-11 the frontmatter messages name the field and the pattern', () => {
    expect(
      evaluateRule(
        { code: 'ACME_A', check: 'frontmatter-required', field: 'owner' },
        ctx(doc),
      ),
    ).toBe('the frontmatter field "owner" is required');
    expect(
      evaluateRule(
        {
          code: 'ACME_B',
          check: 'frontmatter-matches',
          field: 'date',
          pattern: '^[0-9]+$',
        },
        ctx(doc, { date: 'x' }),
      ),
    ).toBe('the frontmatter field "date" does not match ^[0-9]+$');
  });

  it('T-COM-RULE-6 validates rules: code shape, known check, safe patterns, sensible numbers', () => {
    const ok = (r: unknown) => ruleSchema.safeParse(r).success;
    expect(ok({ code: 'ACME_X', check: 'title-max-length', max: 80 })).toBe(
      true,
    );
    expect(
      ok({
        code: 'ACME_X',
        check: 'section-matches',
        section: 'S',
        pattern: '^Use \\w+',
      }),
    ).toBe(true);
    expect(
      ok({
        code: 'ACME_X',
        check: 'frontmatter-matches',
        field: 'f',
        pattern: 'x',
      }),
    ).toBe(true);
    expect(ok({ code: 'acme', check: 'title-max-length', max: 80 })).toBe(
      false,
    );
    expect(ok({ code: 'ACME_X', check: 'unknown' })).toBe(false);
    expect(ok({ code: 'ACME_X', check: 'title-max-length', max: 0 })).toBe(
      false,
    );
    expect(
      ok({ code: 'ACME_X', check: 'section-min-items', section: 'S', min: 0 }),
    ).toBe(false);
    expect(
      ok({
        code: 'ACME_X',
        check: 'section-matches',
        section: 'S',
        pattern: '(',
      }),
    ).toBe(false);
    expect(
      ok({
        code: 'ACME_X',
        check: 'section-matches',
        section: 'S',
        pattern: 'x'.repeat(201),
      }),
    ).toBe(false);
    expect(
      ok({
        code: 'ACME_X',
        check: 'section-matches',
        section: 'S',
        pattern: '(a+)+$',
      }),
    ).toBe(false);
    expect(
      ok({
        code: 'ACME_X',
        check: 'frontmatter-required',
        field: 'owner',
        extra: 1,
      }),
    ).toBe(false);
  });

  it('T-COM-RULE-7 limits the text a pattern runs over, so a huge section cannot stall a scan', () => {
    const r: TemplateRule = {
      code: 'ACME_Z',
      check: 'section-matches',
      section: 'Decision',
      pattern: 'zzz$',
    };
    const big = `# T\n\n## Decision\n\n${'a '.repeat(50_000)}zzz\n`;
    expect(evaluateRule(r, ctx(big))).toMatch(/Decision/); // the match at the end is beyond the limit
  });
});
