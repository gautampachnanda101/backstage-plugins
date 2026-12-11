import { compare, mondayOf } from './comparison';

const week = (monday: string, merged: number, hours?: number) => ({
  week: monday,
  merged,
  ...(hours === undefined ? {} : { medianHoursToMerge: hours }),
});

// Mondays from 2026-01-05, ten weeks, then the decision on Wednesday 2026-03-18 (week of 2026-03-16)
const mondays = [
  '2026-01-05',
  '2026-01-12',
  '2026-01-19',
  '2026-01-26',
  '2026-02-02',
  '2026-02-09',
  '2026-02-16',
  '2026-02-23',
  '2026-03-02',
  '2026-03-09',
  '2026-03-16',
  '2026-03-23',
  '2026-03-30',
  '2026-04-06',
  '2026-04-13',
  '2026-04-20',
];
const now = new Date('2026-04-22T10:00:00Z'); // the week of 2026-04-20 is the current one

describe('mondayOf', () => {
  it('gives the Monday of the week, UTC, for every day', () => {
    expect(mondayOf(new Date('2026-03-16T00:00:00Z'))).toBe('2026-03-16');
    expect(mondayOf(new Date('2026-03-18T12:00:00Z'))).toBe('2026-03-16');
    expect(mondayOf(new Date('2026-03-22T23:59:59Z'))).toBe('2026-03-16');
  });
});

describe('compare', () => {
  it('T-MET-BA-1 compares the same number of complete weeks each side, nearest the decision, leaving out the decision week and the current week', () => {
    const weekly = mondays.map((m, i) => week(m, i, 10 + i));
    const r = compare(weekly, '2026-03-18', now);
    if (!r.enough) throw new Error('expected a comparison');
    // 10 weeks before (2026-01-05..03-09) and 4 after (03-23..04-13): 4 each, the 4 nearest the decision
    expect(r.weeks).toBe(4);
    // before: weeks index 6..9 merged 6,7,8,9 -> mean 7.5; after: index 11..14 -> 11,12,13,14 -> 12.5
    expect(r.before.merged).toBe(7.5);
    expect(r.after.merged).toBe(12.5);
  });

  it('takes at most 8 weeks a side', () => {
    const many = Array.from({ length: 40 }, (_, i) =>
      week(
        new Date(Date.parse('2025-12-29') + i * 7 * 86_400_000)
          .toISOString()
          .slice(0, 10),
        1,
      ),
    );
    const r = compare(many, '2026-03-18', new Date('2026-10-01T00:00:00Z'));
    expect(r.enough && r.weeks).toBe(8);
  });

  it('T-MET-BA-2 says there is not enough history, with the counts, for too few weeks, no date or no series', () => {
    const weekly = mondays.map(m => week(m, 1));
    const few = compare(weekly, '2026-04-08', now);
    expect(few).toMatchObject({ enough: false, before: 13, after: 1 });
    expect(few.sentence).toBe(
      'Not enough history: 13 complete weeks before the decision and 1 after, and 3 of each are needed.',
    );
    expect(compare(weekly, 'not a date', now)).toMatchObject({
      enough: false,
      before: 0,
      after: 0,
    });
    expect(compare(undefined, '2026-03-18', now)).toMatchObject({
      enough: false,
    });
  });

  it('T-MET-BA-3 gives the mean, the median hours and the change in words, and "not enough data" for a figure it cannot work out', () => {
    const weekly = [
      week('2026-02-23', 2, 40),
      week('2026-03-02', 4, 20),
      week('2026-03-09', 6, 30),
      week('2026-03-23', 6, 10),
      week('2026-03-30', 6, 20),
      week('2026-04-06', 6, 30),
    ];
    const r = compare(weekly, '2026-03-18', now);
    expect(r.sentence).toBe(
      'Over 3 weeks either side. Pull requests merged a week: 4 before, 6 after, up 50%. Median hours to merge: 30 before, 20 after, down 33%.',
    );

    const same = compare(
      weekly.map(w => ({ ...w, merged: 3, medianHoursToMerge: 5 })),
      '2026-03-18',
      now,
    );
    expect(same.sentence).toContain('3 before, 3 after, no change.');

    const none = compare(
      weekly.map(w => ({ week: w.week, merged: 0 })),
      '2026-03-18',
      now,
    );
    expect(none.sentence).toBe(
      'Over 3 weeks either side. Pull requests merged a week: 0 before, 0 after. Median hours to merge: not enough data.',
    );

    const even = compare(
      [
        week('2026-02-16', 1, 10),
        week('2026-02-23', 1, 20),
        week('2026-03-02', 1, 30),
        week('2026-03-09', 1, 40),
        week('2026-03-23', 1, 10),
        week('2026-03-30', 1, 10),
        week('2026-04-06', 1, 10),
        week('2026-04-13', 1, 10),
      ],
      '2026-03-18',
      now,
    );
    // four weeks each side: before median of 10,20,30,40 = 25
    expect(even.sentence).toContain('25 before, 10 after, down 60%.');
  });
});
