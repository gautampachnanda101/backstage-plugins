import {
  DEFAULT_FILE_PATTERN,
  formatFileName,
  matchFileName,
  validateFilePattern,
} from './filePattern';

describe('file name patterns', () => {
  it('T-COM-FILE-1 formats a name with a zero-padded number and a slug', () => {
    expect(
      formatFileName('ADR-{number:3}-{slug}.md', {
        number: 7,
        slug: 'use-postgres',
      }),
    ).toBe('ADR-007-use-postgres.md');
    expect(
      formatFileName(DEFAULT_FILE_PATTERN, { number: 42, slug: 'x' }),
    ).toBe('0042-x.md');
    expect(formatFileName('{number}-{slug}.md', { number: 5, slug: 'x' })).toBe(
      '5-x.md',
    );
    expect(formatFileName('{number}-{slug}.md', { slug: 'x' })).toBe('-x.md');
    expect(
      formatFileName('{date}-{slug}.md', { slug: 'x', date: '2026-12-04' }),
    ).toBe('2026-12-04-x.md');
  });

  it('T-COM-FILE-2 reads the number, slug and date back out of a matching name', () => {
    expect(
      matchFileName('ADR-{number:3}-{slug}.md', 'ADR-012-SOME_ADR.md'),
    ).toEqual({ number: 12, slug: 'SOME_ADR' });
    expect(
      matchFileName(
        '{number:4}-{slug}.md',
        '0001-record-architecture-decisions.md',
      ),
    ).toEqual({
      number: 1,
      slug: 'record-architecture-decisions',
    });
    expect(
      matchFileName('{date}-{slug}.md', '2026-12-04-use-kafka.md'),
    ).toEqual({ slug: 'use-kafka', date: '2026-12-04' });
    expect(matchFileName('rfc-{number}.md', 'rfc-9.md')).toEqual({ number: 9 });
  });

  it('T-COM-FILE-3 does not match a name that breaks the pattern, and treats literal text literally', () => {
    expect(
      matchFileName('ADR-{number:3}-{slug}.md', 'adr-012-x.md'),
    ).toBeUndefined();
    expect(
      matchFileName('ADR-{number:3}-{slug}.md', 'ADR-12-x.md'),
    ).toBeUndefined();
    expect(
      matchFileName('ADR-{number:3}-{slug}.md', 'ADR-012-x.txt'),
    ).toBeUndefined();
    expect(matchFileName('a.b-{slug}.md', 'aXb-x.md')).toBeUndefined();
    expect(matchFileName('{number:3}-{slug}.md', '01-x.md')).toBeUndefined();
  });

  it('T-COM-FILE-4 accepts only well-formed patterns', () => {
    expect(validateFilePattern('ADR-{number:3}-{slug}.md')).toBeUndefined();
    expect(validateFilePattern('{number}.md')).toBeUndefined();
    expect(validateFilePattern('{slug}.md')).toMatch(/number or a date/);
    expect(validateFilePattern('{number}-{slug}.txt')).toMatch(/\.md/);
    expect(validateFilePattern('{number}-{number}.md')).toMatch(/once/);
    expect(validateFilePattern('{number}-{title}.md')).toMatch(/\{title\}/);
    expect(validateFilePattern('a/{number}.md')).toMatch(/folder/);
    expect(validateFilePattern('{number:0}.md')).toMatch(/\{number:0\}/);
    expect(validateFilePattern('{number}-{slug}-{slug}.md')).toMatch(/once/);
    expect(validateFilePattern('{number}{slug}.md')).toMatch(/separat/);
  });
});
