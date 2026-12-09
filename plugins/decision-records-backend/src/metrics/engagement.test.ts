import type {
  DecisionRecordEntity,
  PullRequestSummary,
} from '@gpachnanda/plugin-decision-records-common';
import {
  EngagementContext,
  contributors,
  engagementRows,
  paginate,
  recordEngagement,
} from './engagement';

const ctx = (over: Partial<EngagementContext> = {}): EngagementContext => ({
  showLogins: false,
  users: new Map(),
  ...over,
});

const pr = (
  n: number,
  over: Partial<PullRequestSummary> = {},
): PullRequestSummary => ({
  number: n,
  url: `https://github.com/acme/repo/pull/${n}`,
  state: 'merged',
  title: `PR ${n}`,
  openedAt: '2026-11-03T00:00:00Z',
  approvals: 0,
  commentCount: 0,
  reviewThreads: 0,
  resolvedThreads: 0,
  participants: 0,
  ...over,
});

function rec(
  name: string,
  prs: PullRequestSummary[] | undefined,
  repo: string | null = 'acme/repo',
  kind: 'ADR' | 'RFC' = 'ADR',
): DecisionRecordEntity {
  return {
    apiVersion: 'decisions.backstage.io/v1alpha1',
    kind,
    metadata: {
      name,
      title: `Title ${name}`,
      ...(repo ? { annotations: { 'decisions.backstage.io/repo': repo } } : {}),
    },
    spec: {
      status: 'accepted',
      statusCategory: 'accepted',
      lifecycle: 'l',
      template: 'madr',
      completeness: 1,
      diagrams: [],
      scope: 's',
      location: 'central',
      ...(prs
        ? {
            activity: {
              collectedAt: '2026-11-10T00:00:00Z',
              commitCount: 1,
              prs,
              branches: [],
            },
          }
        : {}),
    },
  };
}

// a: two reviewers (ada approves), three commenters, 3 PRs of which one has no review
const a = rec('a', [
  pr(1, {
    mergedAt: '2026-11-05T00:00:00Z',
    firstReviewAt: '2026-11-03T10:00:00Z', // 10 h
    approvals: 1,
    commentCount: 5,
    reviewThreads: 3,
    resolvedThreads: 1,
    participants: 4,
    reviewers: [
      {
        hash: 'h-ada-0000',
        login: 'ada',
        ref: 'user:default/ada',
        approved: true,
      },
      { hash: 'h-bob-0000', login: 'bob', approved: false },
    ],
    commenters: [
      {
        hash: 'h-ada-0000',
        login: 'ada',
        ref: 'user:default/ada',
        reviewComments: 2,
        conversationComments: 1,
      },
      {
        hash: 'h-cy-00000',
        login: 'cy',
        reviewComments: 1,
        conversationComments: 0,
      },
      { hash: 'h-di-00000', reviewComments: 0, conversationComments: 1 },
    ],
  }),
  pr(2, {
    firstReviewAt: '2026-11-04T00:00:00Z', // 24 h
    approvals: 0,
    commentCount: 2,
    reviewThreads: 1,
    resolvedThreads: 1,
    participants: 2,
  }),
  pr(3, { state: 'open', commentCount: 0, participants: 1 }), // no review
]);
const b = rec('b', undefined, null, 'RFC'); // no activity, no repo
const c = rec('c', [pr(9, { commentCount: 1, participants: 5 })], 'acme/other');

describe('recordEngagement', () => {
  it('T-MET-ENG-2 adds up the figures of a record from its pull requests', () => {
    expect(recordEngagement(a, ctx())).toEqual({
      ref: 'adr:default/a',
      kind: 'ADR',
      title: 'Title a',
      repo: 'acme/repo',
      pullRequests: [
        {
          number: 1,
          url: 'https://github.com/acme/repo/pull/1',
          state: 'merged',
        },
        {
          number: 2,
          url: 'https://github.com/acme/repo/pull/2',
          state: 'merged',
        },
        {
          number: 3,
          url: 'https://github.com/acme/repo/pull/3',
          state: 'open',
        },
      ],
      comments: 7,
      commenters: 3,
      reviewers: 2,
      approvals: 1,
      participants: 4,
      hoursToFirstReview: 17,
      unresolvedThreads: 2,
    });
  });

  it('T-MET-ENG-6 takes the median hours to first review, and leaves it out without a review', () => {
    expect(recordEngagement(a, ctx()).hoursToFirstReview).toBe(17);
    const one = rec('one', [pr(1, { firstReviewAt: '2026-11-03T05:30:00Z' })]);
    expect(recordEngagement(one, ctx()).hoursToFirstReview).toBe(5.5);
    expect(recordEngagement(c, ctx())).not.toHaveProperty('hoursToFirstReview');
    expect(recordEngagement(b, ctx())).not.toHaveProperty('hoursToFirstReview');
  });

  it('T-MET-ENG-2 handles a record with no activity and no repository', () => {
    expect(recordEngagement(b, ctx())).toEqual({
      ref: 'rfc:default/b',
      kind: 'RFC',
      title: 'Title b',
      pullRequests: [],
      comments: 0,
      commenters: 0,
      reviewers: 0,
      approvals: 0,
      participants: 0,
      unresolvedThreads: 0,
    });
  });

  it('T-MET-ENG-2 uses the stored participant count when it is larger than the people it can list', () => {
    expect(recordEngagement(c, ctx()).participants).toBe(5);
  });

  it('T-MET-ENG-2 falls back to the record name when there is no title', () => {
    const noTitle = rec('t', undefined);
    delete noTitle.metadata.title;
    expect(recordEngagement(noTitle, ctx()).title).toBe('t');
  });
});

describe('engagementRows', () => {
  const records = [a, b, c];
  it('T-MET-ENG-2 sorts by comments by default, and by the other keys', () => {
    expect(engagementRows(records, ctx(), {}).map(r => r.ref)).toEqual([
      'adr:default/a',
      'adr:default/c',
      'rfc:default/b',
    ]);
    expect(
      engagementRows(records, ctx(), { sort: 'participants' }).map(r => r.ref),
    ).toEqual(['adr:default/c', 'adr:default/a', 'rfc:default/b']);
    expect(
      engagementRows(records, ctx(), { sort: 'title' }).map(r => r.ref),
    ).toEqual(['adr:default/a', 'rfc:default/b', 'adr:default/c']);
  });

  it('T-MET-ENG-2 sorts the slowest first review first, with records that have none last', () => {
    const slow = rec('slow', [
      pr(1, { firstReviewAt: '2026-11-05T00:00:00Z' }),
    ]);
    expect(
      engagementRows([b, a, slow], ctx(), { sort: 'hoursToFirstReview' }).map(
        r => r.ref,
      ),
    ).toEqual(['adr:default/slow', 'adr:default/a', 'rfc:default/b']);
  });

  it('T-MET-ENG-2 breaks ties by title, then by reference', () => {
    const x = rec('x', undefined);
    const y = rec('y', undefined);
    y.metadata.title = 'Title x';
    const w = rec('w', undefined);
    w.metadata.title = 'Title x';
    const order = (sort: string) =>
      engagementRows([y, x, w], ctx(), { sort }).map(r => r.ref);
    for (const sort of ['comments', 'title', 'hoursToFirstReview']) {
      expect(order(sort)).toEqual([
        'adr:default/w',
        'adr:default/x',
        'adr:default/y',
      ]);
    }
  });

  it('T-MET-ENG-2 filters by repository', () => {
    expect(
      engagementRows(records, ctx(), { repo: 'acme/other' }).map(r => r.ref),
    ).toEqual(['adr:default/c']);
  });

  it('T-MET-ENG-2 rejects a sort key it does not know', () => {
    expect(() => engagementRows(records, ctx(), { sort: 'nope' })).toThrow(
      /sort must be one of/,
    );
  });
});

describe('paginate', () => {
  const all = Array.from({ length: 7 }, (_, i) => i);
  it('T-MET-ENG-2 pages with an opaque cursor, defaulting to 25 per page', () => {
    const first = paginate(all, { limit: '3' });
    expect(first.items).toEqual([0, 1, 2]);
    expect(first.total).toBe(7);
    expect(first.nextCursor).toBeDefined();
    const second = paginate(all, { limit: '3', cursor: first.nextCursor });
    expect(second.items).toEqual([3, 4, 5]);
    const last = paginate(all, { limit: '3', cursor: second.nextCursor });
    expect(last.items).toEqual([6]);
    expect(last.nextCursor).toBeUndefined();
    expect(paginate(all, {}).items).toHaveLength(7);
  });

  it('T-MET-ENG-2 rejects limits outside 1 to 100 and a cursor that is not ours', () => {
    expect(() => paginate(all, { limit: '101' })).toThrow(/limit/);
    expect(() => paginate(all, { limit: '0' })).toThrow(/limit/);
    expect(() => paginate(all, { limit: 'x' })).toThrow(/limit/);
    expect(() => paginate(all, { cursor: 'not-a-cursor' })).toThrow(/cursor/);
    expect(paginate(all, { limit: '100' }).items).toHaveLength(7);
  });
});

describe('record detail and people', () => {
  const people = (context: EngagementContext) => {
    const d = recordEngagement(a, context, true);
    return d.pullRequests;
  };

  it('T-MET-ENG-3 lists each pull request with its reviewers and commenters', () => {
    const [first, second] = people(ctx());
    expect(first).toMatchObject({
      number: 1,
      title: 'PR 1',
      state: 'merged',
      openedAt: '2026-11-03T00:00:00Z',
      mergedAt: '2026-11-05T00:00:00Z',
      hoursToFirstReview: 10,
    });
    expect(first.reviewers).toHaveLength(2);
    expect(first.commenters).toHaveLength(3);
    expect(second.reviewers).toEqual([]);
    expect(second).not.toHaveProperty('mergedAt');
  });

  it('T-MET-ENG-5 names a mapped user always, a login only when showLogins is on, otherwise a label with the short hash', () => {
    const users = new Map([['user:default/ada', 'Ada Lovelace']]);
    const off = people(ctx({ users }))[0];
    expect(off.reviewers![0]).toEqual({ name: 'Ada Lovelace', approved: true });
    expect(off.reviewers![1]).toEqual({
      label: 'Unmapped person h-bob-00',
      approved: false,
    });
    expect(JSON.stringify(off)).not.toMatch(/"(bob|cy)"/);

    const on = people(ctx({ users, showLogins: true }))[0];
    expect(on.reviewers![0]).toEqual({ name: 'Ada Lovelace', approved: true });
    expect(on.reviewers![1]).toEqual({ name: 'bob', approved: false });
    expect(on.commenters![2]).toEqual({
      label: 'Unmapped person h-di-000',
      reviewComments: 0,
      conversationComments: 1,
    });
  });

  it('T-MET-ENG-5 never shows a login stored earlier when showLogins is now off', () => {
    const json = JSON.stringify(people(ctx()));
    for (const login of ['"ada"', '"bob"', '"cy"']) {
      expect(json).not.toContain(login);
    }
  });

  it('T-MET-ENG-7 returns no comment bodies, emails or diffs', () => {
    const json = JSON.stringify([
      recordEngagement(a, ctx({ showLogins: true }), true),
      engagementRows([a, b, c], ctx()),
      contributors([a, b, c], ctx(), {}),
    ]);
    expect(json).not.toMatch(/"(body|email|diff)"/);
  });
});

describe('contributors', () => {
  it('T-MET-ENG-4 ranks people by comments and counts each person once per record', () => {
    const rows = contributors([a, b, c], ctx({ showLogins: true }), {});
    expect(
      rows.map(r => [
        r.name ?? r.label,
        r.comments,
        r.reviews,
        r.approvals,
        r.records,
      ]),
    ).toEqual([
      ['ada', 3, 1, 1, 1],
      ['cy', 1, 0, 0, 1],
      ['Unmapped person h-di-000', 1, 0, 0, 1],
      ['bob', 0, 1, 0, 1],
    ]);
  });

  it('T-MET-ENG-4 honours the role', () => {
    const only = (role: string) =>
      contributors([a], ctx({ showLogins: true }), { role }).map(
        r => r.name ?? r.label,
      );
    expect(only('reviewer')).toEqual(['ada', 'bob']);
    expect(only('commenter')).toEqual([
      'ada',
      'cy',
      'Unmapped person h-di-000',
    ]);
    expect(only('any')).toHaveLength(4);
    expect(() => only('boss')).toThrow(/role must be/);
  });

  it('T-MET-ENG-4 counts one person across records once each', () => {
    const second = rec('a2', [
      pr(7, {
        commenters: [
          {
            hash: 'h-ada-0000',
            ref: 'user:default/ada',
            reviewComments: 4,
            conversationComments: 0,
          },
        ],
      }),
    ]);
    const rows = contributors([a, second], ctx(), {});
    const ada = rows.find(r => r.id === 'h-ada-0000'.slice(0, 12))!;
    expect(ada).toMatchObject({ comments: 7, records: 2 });
  });
});
