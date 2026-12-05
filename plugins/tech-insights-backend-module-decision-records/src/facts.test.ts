import { computeDecisionFacts } from './facts';

const now = new Date('2026-12-04T00:00:00Z');
const pr = (over: object = {}) => ({
  state: 'merged',
  openedAt: '2026-10-01T00:00:00Z',
  mergedAt: '2026-10-11T00:00:00Z',
  approvals: 1,
  commentCount: 4,
  reviewThreads: 3,
  resolvedThreads: 2,
  ...over,
});
const adr = (spec: object) => ({ kind: 'ADR', spec });

describe('computeDecisionFacts', () => {
  it('T-TI-FACT-1 describes a decided ADR from its git activity', () => {
    const f = computeDecisionFacts(
      adr({
        statusCategory: 'accepted',
        owner: 'group:default/payments',
        decisionFor: ['component:default/payments-api'],
        completeness: 0.8,
        warnings: [{}, {}],
        activity: {
          commitCount: 5,
          firstCommitAt: '2026-10-01T00:00:00Z',
          lastCommitAt: '2026-11-01T00:00:00Z',
          prs: [
            pr(),
            pr({
              state: 'open',
              mergedAt: undefined,
              openedAt: '2026-11-20T00:00:00Z',
              commentCount: 1,
              reviewThreads: 0,
              resolvedThreads: 0,
            }),
          ],
        },
      }),
      now,
      30,
    );
    expect(f).toEqual({
      statusCategory: 'accepted',
      daysSinceLastActivity: 14, // the open PR of 20 November
      daysToDecision: 10,
      commitCount: 5,
      openPullRequests: 1,
      reviewComments: 5,
      unresolvedThreads: 1,
      isStaleOpen: false,
      reviewedBeforeMerge: true,
      reviewNotOverdue: true,
      hasOwner: true,
      hasRequiredLinks: true,
      completenessPercent: 80,
      findingCount: 2,
      participantCount: 0,
      reviewerCount: 0,
      commenterCount: 0,
    });
  });

  it('T-TI-FACT-6 judges review by the latest merged pull request, whatever the order they arrive in', () => {
    const older = pr({ mergedAt: '2026-09-01T00:00:00Z', approvals: 0 });
    const newer = pr({ mergedAt: '2026-10-11T00:00:00Z', approvals: 2 });
    const spec = (prs: object[]) =>
      adr({
        statusCategory: 'accepted',
        activity: {
          commitCount: 2,
          firstCommitAt: '2026-08-30T00:00:00Z',
          prs,
        },
      });
    expect(
      computeDecisionFacts(spec([older, newer]), now, 30).reviewedBeforeMerge,
    ).toBe(true);
    expect(
      computeDecisionFacts(spec([newer, older]), now, 30).reviewedBeforeMerge,
    ).toBe(true);
    expect(
      computeDecisionFacts(spec([newer, older]), now, 30).daysToDecision,
    ).toBe(42);
  });

  it('T-TI-FACT-2 flags a stale open proposal and counts its days open', () => {
    const f = computeDecisionFacts(
      adr({
        statusCategory: 'open',
        activity: {
          commitCount: 1,
          firstCommitAt: '2026-09-01T00:00:00Z',
          lastCommitAt: '2026-09-02T00:00:00Z',
          prs: [],
        },
      }),
      now,
      30,
    );
    expect(f.isStaleOpen).toBe(true);
    expect(f.daysOpen).toBe(94);
    expect(f.daysToDecision).toBeUndefined();
    expect(f.hasOwner).toBe(false);
    expect(f.hasRequiredLinks).toBe(false);
  });

  it('T-TI-FACT-3 flags a merge without approval and an accepted record past its review date', () => {
    const f = computeDecisionFacts(
      adr({
        statusCategory: 'accepted',
        reviewBy: '2026-06-01',
        owner: 'group:default/unknown',
        activity: { commitCount: 1, prs: [pr({ approvals: 0 })] },
      }),
      now,
      30,
    );
    expect(f.reviewedBeforeMerge).toBe(false);
    expect(f.reviewNotOverdue).toBe(false);
    expect(f.hasOwner).toBe(false);
    expect(f.daysToDecision).toBeUndefined(); // no first commit known
  });

  it('T-TI-FACT-4 copes with a record with no git activity, no spec, and an RFC without links', () => {
    const none = computeDecisionFacts(
      { kind: 'RFC', spec: undefined },
      now,
      30,
    );
    expect(none).toMatchObject({
      statusCategory: 'open',
      commitCount: 0,
      openPullRequests: 0,
      isStaleOpen: false,
      reviewedBeforeMerge: true,
      reviewNotOverdue: true,
      hasRequiredLinks: true,
      completenessPercent: 0,
      findingCount: 0,
    });
    expect(none.daysSinceLastActivity).toBeUndefined();
    expect(none.daysOpen).toBeUndefined();
  });

  it('T-TI-FACT-5 never reports negative days when a date is in the future', () => {
    const f = computeDecisionFacts(
      adr({
        statusCategory: 'open',
        activity: {
          commitCount: 1,
          firstCommitAt: '2027-01-01T00:00:00Z',
          lastCommitAt: '2027-01-01T00:00:00Z',
          prs: [],
        },
      }),
      now,
      30,
    );
    expect(f.daysOpen).toBe(0);
    expect(f.daysSinceLastActivity).toBe(0);
  });
  it('T-TI-ENG-1 counts the people on a record, and reports the hours to the first review, as numbers only', () => {
    const f = computeDecisionFacts(
      adr({
        statusCategory: 'accepted',
        activity: {
          commitCount: 2,
          prs: [
            pr({
              openedAt: '2026-10-01T00:00:00Z',
              firstReviewAt: '2026-10-01T06:00:00Z',
              participants: 3,
              reviewers: [
                { hash: 'h1', approved: true },
                { hash: 'h2', approved: false },
              ],
              commenters: [
                { hash: 'h1', reviewComments: 1, conversationComments: 0 },
                { hash: 'h3', reviewComments: 2, conversationComments: 1 },
                { hash: 'h4', reviewComments: 0, conversationComments: 1 },
              ],
            }),
            pr({
              openedAt: '2026-10-05T00:00:00Z',
              firstReviewAt: '2026-10-05T12:00:00Z',
              participants: 1,
              reviewers: [{ hash: 'h1', approved: true }],
            }),
          ],
        },
      }),
      now,
      30,
    );
    expect(f.reviewerCount).toBe(2);
    expect(f.commenterCount).toBe(3);
    expect(f.participantCount).toBe(4);
    // the median of 6 and 12 hours
    expect(f.hoursToFirstReview).toBe(9);
    expect(JSON.stringify(f)).not.toMatch(/h1|login/);
  });

  it('T-TI-ENG-1 omits the engagement facts for a record without pull requests, and the review time when nothing was reviewed', () => {
    const none = computeDecisionFacts(
      adr({ statusCategory: 'open', activity: { commitCount: 1, prs: [] } }),
      now,
      30,
    );
    expect(none.participantCount).toBeUndefined();
    expect(none.reviewerCount).toBeUndefined();
    expect(none.commenterCount).toBeUndefined();
    expect(none.hoursToFirstReview).toBeUndefined();
    const unreviewed = computeDecisionFacts(
      adr({ activity: { commitCount: 1, prs: [pr({ participants: 2 })] } }),
      now,
      30,
    );
    expect(unreviewed.participantCount).toBe(2);
    expect(unreviewed.hoursToFirstReview).toBeUndefined();
    const one = computeDecisionFacts(
      adr({
        activity: {
          commitCount: 1,
          prs: [
            pr({
              openedAt: '2026-10-01T00:00:00Z',
              firstReviewAt: '2026-10-01T06:00:00Z',
            }),
          ],
        },
      }),
      now,
      30,
    );
    expect(one.hoursToFirstReview).toBe(6);
  });
});
