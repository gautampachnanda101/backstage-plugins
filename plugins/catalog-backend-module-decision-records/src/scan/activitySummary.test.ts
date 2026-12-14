import { RepoActivity } from '@gpachnanda/plugin-decision-records-node';
import { summarizeActivity } from './activitySummary';

const pr = (n: number, paths: string[], openedAt: string, extra = {}) => ({
  number: n,
  url: `https://x/pull/${n}`,
  state: 'merged' as const,
  title: `PR ${n}`,
  paths,
  openedAt,
  authorHash: 'h',
  reviewers: [],
  approvals: 1,
  commentCount: 3,
  reviewThreads: 2,
  resolvedThreads: 1,
  participants: 4,
  ...extra,
});
const activity = (over: Partial<RepoActivity> = {}): RepoActivity => ({
  cursor: 'c',
  commits: [],
  pullRequests: [],
  branches: [],
  ...over,
});
const NOW = '2026-12-02T10:00:00Z';
const P = 'docs/adr/0001-a.md';

describe('summarizeActivity', () => {
  it('T-CAT-ENT-6 is undefined when nothing touched the record', () => {
    expect(summarizeActivity(activity(), P)).toBeUndefined();
    expect(
      summarizeActivity(
        activity({
          commits: [{ sha: 's', path: 'other.md', authorHash: 'h', date: NOW }],
        }),
        P,
      ),
    ).toBeUndefined();
  });

  it('T-CAT-ENT-6 counts distinct commits and reports first and last commit dates', () => {
    const a = activity({
      commits: [
        { sha: 's2', path: P, authorHash: 'h', date: '2026-11-09T09:00:00Z' },
        { sha: 's1', path: P, authorHash: 'h', date: '2026-10-28T09:00:00Z' },
        { sha: 's1', path: P, authorHash: 'h', date: '2026-10-28T09:00:00Z' },
        {
          sha: 's3',
          path: 'other.md',
          authorHash: 'h',
          date: '2027-01-01T00:00:00Z',
        },
      ],
    });
    expect(summarizeActivity(a, P)).toEqual({
      collectedAt: '2026-11-09T09:00:00Z',
      commitCount: 2,
      firstCommitAt: '2026-10-28T09:00:00Z',
      lastCommitAt: '2026-11-09T09:00:00Z',
      prs: [],
      branches: [],
    });
  });

  it('T-CAT-ENT-6 includes only PRs touching the record, newest first, as count-only summaries', () => {
    const a = activity({
      pullRequests: [
        pr(1, [P], '2026-10-01T00:00:00Z', {
          mergedAt: '2026-10-03T00:00:00Z',
          firstReviewAt: '2026-10-02T00:00:00Z',
        }),
        pr(2, ['other.md'], '2026-10-05T00:00:00Z'),
        pr(3, [P, 'x.md'], '2026-11-01T00:00:00Z', {
          state: 'closed',
          closedAt: '2026-11-02T00:00:00Z',
        }),
      ],
    });
    const s = summarizeActivity(a, P)!;
    expect(s.prs.map(p => p.number)).toEqual([3, 1]);
    expect(s.prs[1]).toMatchObject({
      mergedAt: '2026-10-03T00:00:00Z',
      firstReviewAt: '2026-10-02T00:00:00Z',
      approvals: 1,
      commentCount: 3,
      reviewThreads: 2,
      resolvedThreads: 1,
      participants: 4,
    });
    expect(s.prs[0]).toMatchObject({ closedAt: '2026-11-02T00:00:00Z' });
    expect(JSON.stringify(s)).not.toContain('authorHash');
    expect(s.commitCount).toBe(0);
    expect(s.firstCommitAt).toBeUndefined();
  });

  it('T-CAT-ENT-6 collectedAt is deterministic: the latest event timestamp, so entities do not churn between scans', () => {
    const a = activity({
      commits: [
        { sha: 's', path: P, authorHash: 'h', date: '2026-10-01T00:00:00Z' },
      ],
      pullRequests: [
        pr(1, [P], '2026-10-05T00:00:00Z', {
          mergedAt: '2026-10-09T00:00:00Z',
          closedAt: '2026-10-08T00:00:00Z',
          firstReviewAt: '2026-10-06T00:00:00Z',
        }),
      ],
      branches: [
        { name: 'adr/x', paths: [P], lastCommitDate: '2026-10-12T00:00:00Z' },
      ],
    });
    expect(summarizeActivity(a, P)!.collectedAt).toBe('2026-10-12T00:00:00Z');
    expect(summarizeActivity(a, P)).toEqual(summarizeActivity(a, P));
  });

  it('T-CAT-ENT-6 keeps at most 20 PRs', () => {
    const prs = Array.from({ length: 25 }, (_, i) =>
      pr(
        i + 1,
        [P],
        `2026-10-${String((i % 28) + 1).padStart(2, '0')}T00:00:00Z`,
      ),
    );
    expect(
      summarizeActivity(activity({ pullRequests: prs }), P)!.prs,
    ).toHaveLength(20);
  });

  it('T-CAT-ENT-6 lists unmerged branches that touch the record', () => {
    const a = activity({
      branches: [
        { name: 'adr/x', paths: [P], lastCommitDate: '2026-11-01T00:00:00Z' },
        {
          name: 'other',
          paths: ['y.md'],
          lastCommitDate: '2026-11-02T00:00:00Z',
        },
      ],
    });
    expect(summarizeActivity(a, P)!.branches).toEqual([
      { name: 'adr/x', lastCommitAt: '2026-11-01T00:00:00Z' },
    ]);
  });

  it('T-CAT-ACT-1 carries the reviewers and commenters of a pull request, and leaves both out when there are none', () => {
    const a = activity({
      pullRequests: [
        pr(1, [P], '2026-10-05T00:00:00Z', {
          reviewers: [{ hash: 'r1', ref: 'user:default/a', approved: true }],
          commenters: [
            { hash: 'c1', reviewComments: 2, conversationComments: 1 },
          ],
        }),
        pr(2, [P], '2026-10-04T00:00:00Z'),
      ],
    });
    const [first, second] = summarizeActivity(a, P)!.prs;
    expect(first.reviewers).toEqual([
      { hash: 'r1', ref: 'user:default/a', approved: true },
    ]);
    expect(first.commenters).toEqual([
      { hash: 'c1', reviewComments: 2, conversationComments: 1 },
    ]);
    expect(second).not.toHaveProperty('reviewers');
    expect(second).not.toHaveProperty('commenters');
  });

  it('T-CAT-ACT-1 passes a login through only when the scanner set one', () => {
    const a = activity({
      pullRequests: [
        pr(1, [P], '2026-10-05T00:00:00Z', {
          reviewers: [{ hash: 'r1', login: 'ada', approved: false }],
          commenters: [
            {
              hash: 'c1',
              login: 'bob',
              reviewComments: 1,
              conversationComments: 0,
            },
            { hash: 'c2', reviewComments: 0, conversationComments: 1 },
          ],
        }),
      ],
    });
    const [p] = summarizeActivity(a, P)!.prs;
    expect(p.reviewers![0].login).toBe('ada');
    expect(p.commenters!.map(c => c.login)).toEqual(['bob', undefined]);
    expect(p.commenters![1]).not.toHaveProperty('login');
  });

  it('T-CAT-ACT-1 keeps the 20 commenters with the most comments, and at most 20 reviewers', () => {
    const commenters = Array.from({ length: 25 }, (_, i) => ({
      hash: `c${i}`,
      reviewComments: i,
      conversationComments: 0,
    }));
    const reviewers = Array.from({ length: 25 }, (_, i) => ({
      hash: `r${i}`,
      approved: false,
    }));
    const a = activity({
      pullRequests: [
        pr(1, [P], '2026-10-05T00:00:00Z', { commenters, reviewers }),
      ],
    });
    const [p] = summarizeActivity(a, P)!.prs;
    expect(p.commenters).toHaveLength(20);
    expect(p.commenters![0].hash).toBe('c24');
    expect(p.commenters!.map(c => c.hash)).not.toContain('c0');
    expect(p.reviewers).toHaveLength(20);
  });
});
