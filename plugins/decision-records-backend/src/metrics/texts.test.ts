import {
  fill,
  overridesFromConfig,
  pageNotesFromConfig,
  PAGE_NOTES,
  pageNotes,
} from './texts';

describe('fill', () => {
  it('T-MET-TXT-1 replaces known placeholders and leaves unknown ones as written', () => {
    expect(fill('{n} of {cap}, {oops}', { n: 3, cap: '5' })).toBe(
      '3 of 5, {oops}',
    );
    expect(fill('no placeholders', {})).toBe('no placeholders');
  });
});

describe('overridesFromConfig', () => {
  const ids = ['a', 'b'] as const;
  it('T-MET-TXT-2 accepts nothing, or a label and sentences for known names', () => {
    expect(overridesFromConfig(undefined, 'x', ids, false)).toEqual({});
    expect(
      overridesFromConfig(
        { a: { label: 'Alpha', detail: 'Is {n}' }, b: {} },
        'x',
        ids,
        false,
      ),
    ).toEqual({ a: { label: 'Alpha', detail: 'Is {n}' }, b: {} });
    expect(
      overridesFromConfig({ a: { detailNotMet: 'No' } }, 'x', ids, true),
    ).toEqual({ a: { detailNotMet: 'No' } });
  });

  it('T-MET-TXT-2 rejects an unknown name, an unknown key, a long label and an empty sentence, naming the setting', () => {
    expect(() =>
      overridesFromConfig({ c: {} }, 'the.path', ids, false),
    ).toThrow(/the\.path is not valid/);
    expect(() =>
      overridesFromConfig({ a: { detailNotMet: 'x' } }, 'p', ids, false),
    ).toThrow(/p is not valid/);
    expect(() =>
      overridesFromConfig({ a: { label: 'x'.repeat(81) } }, 'p', ids, false),
    ).toThrow(/p is not valid/);
    expect(() =>
      overridesFromConfig({ a: { detail: '' } }, 'p', ids, false),
    ).toThrow(/p is not valid/);
  });
});

describe('pageNotesFromConfig', () => {
  it('T-MET-TXT-3 accepts the five notes and rejects anything else', () => {
    expect(pageNotesFromConfig(undefined)).toEqual({});
    expect(pageNotesFromConfig({ impact: 'Our own words.' })).toEqual({
      impact: 'Our own words.',
    });
    expect([...PAGE_NOTES]).toEqual([
      'compliance',
      'sla',
      'links',
      'impact',
      'beforeAfter',
    ]);
    expect(() => pageNotesFromConfig({ other: 'x' })).toThrow(
      /decisionRecords\.metrics\.pages is not valid/,
    );
  });
});

describe('pageNotes', () => {
  it('T-MET-TXT-3 gives the built-in wording with the completeness limit filled in, and a configured note in its place', () => {
    const notes = pageNotes(
      { impact: 'Our words, limit {minCompleteness}.' },
      { minCompleteness: 70 },
    );
    expect(notes.compliance).toMatch(
      /^Records that are less than 70% complete/,
    );
    expect(notes.impact).toBe('Our words, limit 70.');
    expect(Object.keys(notes)).toEqual([
      'compliance',
      'sla',
      'links',
      'impact',
      'beforeAfter',
    ]);
    expect(notes.sla).toMatch(/Weekends do not count/);
    expect(notes.links).toMatch(/no links, not implemented/);
    // T-MET-BA-4: a built-in paragraph for the comparison, which settings can replace
    expect(notes.beforeAfter).toMatch(/does not show that the decision caused/);
    expect(
      pageNotes({ beforeAfter: 'Ours.' }, { minCompleteness: 70 }).beforeAfter,
    ).toBe('Ours.');
  });
});
