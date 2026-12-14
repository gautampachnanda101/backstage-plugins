import { DEFAULT_STUBS, isRedirectStub, stubsFromConfig } from './stubs';

// built from parts, so a scanner does not read it as a pattern that is run
const REPEATED_REPEAT = ['(a', '+)', '+$'].join('');

const cfg = DEFAULT_STUBS;

describe('isRedirectStub', () => {
  it('T-CAT-SCAN-11 recognises the redirect files of real repositories', () => {
    for (const text of [
      'Moved to [golang.org/design/25530-sumdb](https://golang.org/design/25530-sumdb).\n',
      'Moved to [2071-impl-trait-existential-types.md](2071-impl-trait-existential-types.md).',
      'moved to the wiki',
      'This RFC has been moved to another repository.',
      'This document has moved to docs/adr/0007.md',
      '# Type Parameters - Draft Design\n\nThis draft design has [become a\nproposal](https://go.googlesource.com/proposal/+/refs/heads/master/design/43651-type-parameters.md).\n',
    ]) {
      expect(isRedirectStub(text, cfg)).toBe(true);
    }
  });

  it('T-CAT-SCAN-11 reads the body after the front matter, so a stub with front matter is still a stub', () => {
    expect(
      isRedirectStub(
        '---\nstatus: accepted\n---\nMoved to somewhere else.',
        cfg,
      ),
    ).toBe(true);
  });

  it('T-CAT-SCAN-11 ignores a byte-order mark before the front matter', () => {
    const bom = String.fromCharCode(0xfeff);
    expect(
      isRedirectStub(`${bom}---\nstatus: x\n---\nMoved to elsewhere.`, cfg),
    ).toBe(true);
  });

  it('T-CAT-SCAN-11 keeps a record that only mentions a move, or is long, or says something else first', () => {
    for (const text of [
      '# Use Postgres\n\nWe moved to Postgres because the ledger needs transactions.',
      `Moved to a new section. ${'The reasons are long. '.repeat(40)}`,
      '# Use Postgres\n\n## Context\n\nWe need a ledger store.',
      '',
      '   \n\n',
    ]) {
      expect(isRedirectStub(text, cfg)).toBe(false);
    }
  });

  it('T-CAT-SCAN-11 skips nothing when it is turned off', () => {
    expect(
      isRedirectStub('Moved to somewhere else.', { ...cfg, enabled: false }),
    ).toBe(false);
  });

  it('T-CAT-SCAN-11 uses the size limit and the patterns that are configured', () => {
    const own = {
      enabled: true,
      maxChars: 20,
      patterns: [/^see the wiki\b/i],
    };
    expect(isRedirectStub('See the wiki.', own)).toBe(true);
    // the built-in patterns are replaced, not added to
    expect(isRedirectStub('Moved to the wiki.', own)).toBe(false);
    // a body over the limit is a record, whatever it starts with
    expect(isRedirectStub('See the wiki for the whole story of it.', own)).toBe(
      false,
    );
  });
});

describe('stubsFromConfig', () => {
  it('T-CAT-SCAN-11 defaults to skipping, with the built-in patterns and a limit of 400 characters', () => {
    expect(stubsFromConfig(undefined)).toEqual(DEFAULT_STUBS);
    expect(DEFAULT_STUBS.enabled).toBe(true);
    expect(DEFAULT_STUBS.maxChars).toBe(400);
    expect(DEFAULT_STUBS.patterns.length).toBeGreaterThan(0);
  });

  it('T-CAT-SCAN-11 merges what is set over the defaults, and keeps the patterns as expressions', () => {
    const out = stubsFromConfig({ enabled: false, maxChars: 100 });
    expect(out).toMatchObject({ enabled: false, maxChars: 100 });
    expect(out.patterns).toEqual(DEFAULT_STUBS.patterns);
    const withOwn = stubsFromConfig({ patterns: ['^see the wiki'] });
    expect(withOwn.patterns).toHaveLength(1);
    expect(withOwn.patterns[0].test('See the wiki')).toBe(true);
  });

  it('T-CAT-SCAN-11 refuses a pattern that is not a valid expression, or that could take exponential time', () => {
    expect(() => stubsFromConfig({ patterns: ['(['] })).toThrow(
      /decisionRecords\.scan\.stubs\.patterns/,
    );
    expect(() => stubsFromConfig({ patterns: [REPEATED_REPEAT] })).toThrow(
      /decisionRecords\.scan\.stubs\.patterns/,
    );
    expect(() => stubsFromConfig({ maxChars: 0 })).toThrow(/maxChars/);
  });
});
