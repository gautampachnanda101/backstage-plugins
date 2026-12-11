import { tableSettingsFromConfig } from './tables';

describe('tableSettingsFromConfig', () => {
  it('T-MET-TBL-1 accepts a default sort and hidden columns, and none at all', () => {
    expect(tableSettingsFromConfig(undefined)).toEqual({});
    expect(
      tableSettingsFromConfig({
        impact: { defaultSort: { column: 'score', descending: true } },
        links: { hide: ['kind', 'todo'] },
        'review-waits': { defaultSort: { column: 'waited' } },
      }),
    ).toEqual({
      impact: { defaultSort: { column: 'score', descending: true } },
      links: { hide: ['kind', 'todo'] },
      'review-waits': { defaultSort: { column: 'waited' } },
    });
  });

  it.each([
    ['a bad table id', { 'Bad Id': {} }],
    ['an unknown key', { impact: { colour: 'red' } }],
    ['an unknown sort key', { impact: { defaultSort: { column: 'a', x: 1 } } }],
    ['an empty column', { impact: { defaultSort: { column: '' } } }],
    ['a bad column id', { impact: { hide: ['Not Ok'] } }],
    ['too many hidden columns', { impact: { hide: Array(21).fill('a') } }],
    ['a table that is not an object', { impact: 'score' }],
  ])('T-MET-TBL-1 rejects %s, naming the setting', (_name, raw) => {
    expect(() => tableSettingsFromConfig(raw)).toThrow(
      /decisionRecords\.tables is not valid/,
    );
  });
});
