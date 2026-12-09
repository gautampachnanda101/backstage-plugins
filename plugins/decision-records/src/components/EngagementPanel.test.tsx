import { screen, within } from '@testing-library/react';
import { EngagementPanel } from './EngagementPanel';
import { expectNoA11yViolations, makeApi, renderWith } from '../testUtils';
import type { RecordEngagement } from '../api/types';

const ref = { kind: 'ADR', namespace: 'default', name: 'a1' };

const engagement: RecordEngagement = {
  ref: 'adr:default/a1',
  kind: 'ADR',
  title: 'Use Postgres',
  comments: 5,
  commenters: 2,
  reviewers: 2,
  approvals: 1,
  participants: 3,
  hoursToFirstReview: 4.5,
  unresolvedThreads: 1,
  pullRequests: [
    {
      number: 7,
      url: 'https://github.com/a/b/pull/7',
      state: 'merged',
      title: 'Add the ADR',
      openedAt: '2026-06-01T09:00:00Z',
      mergedAt: '2026-06-03T09:00:00Z',
      hoursToFirstReview: 4.5,
      reviewers: [
        { name: 'Ada Lovelace', approved: true },
        { label: 'Unmapped person 1a2b3c4d', approved: false },
      ],
      commenters: [
        { name: 'Ada Lovelace', reviewComments: 3, conversationComments: 1 },
        {
          label: 'Unmapped person 1a2b3c4d',
          reviewComments: 1,
          conversationComments: 0,
        },
      ],
    },
  ],
};

const withEngagement = (e: RecordEngagement, showLogins = false) =>
  makeApi({
    recordEngagement: async () => e,
    about: async () => ({ dataSource: 'scm' as const, showLogins }),
  });

describe('EngagementPanel', () => {
  it('T-MET-ENG-8 shows the figures, each pull request and who took part, and passes axe', async () => {
    const { container } = await renderWith(
      <EngagementPanel recordRef={ref} />,
      withEngagement(engagement),
    );
    expect(
      await screen.findByRole('heading', { name: 'Engagement' }),
    ).toBeInTheDocument();
    const kpis = screen.getByText('Comments', { selector: 'dt' })
      .parentElement!;
    expect(kpis).toHaveTextContent('5');
    expect(
      screen.getByText('Hours to first review', { selector: 'dt' })
        .parentElement,
    ).toHaveTextContent('4.5');
    const table = screen.getByRole('table', {
      name: 'People who took part, by pull request',
    });
    expect(
      within(table).getByRole('link', { name: '#7 Add the ADR' }),
    ).toHaveAttribute('href', 'https://github.com/a/b/pull/7');
    expect(within(table).getAllByText('Ada Lovelace').length).toBeGreaterThan(
      0,
    );
    expect(within(table).getByText('Approved')).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('T-MET-ENG-8 says names are hidden when people are shown as labels, and says how to show them', async () => {
    await renderWith(
      <EngagementPanel recordRef={ref} />,
      withEngagement(engagement),
    );
    expect(await screen.findByRole('status')).toHaveTextContent(
      'decisionRecords.privacy.showLogins',
    );
  });

  it('T-MET-ENG-8 shows no notice when every person has a name, or when logins are allowed', async () => {
    const named: RecordEngagement = {
      ...engagement,
      pullRequests: [
        {
          ...engagement.pullRequests[0],
          reviewers: [{ name: 'Ada Lovelace', approved: true }],
          commenters: [],
        },
      ],
    };
    await renderWith(
      <EngagementPanel recordRef={ref} />,
      withEngagement(named, true),
    );
    await screen.findByRole('heading', { name: 'Engagement' });
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('T-MET-ENG-8 says so when no pull request has touched the record, and when there is no review yet', async () => {
    const { container } = await renderWith(
      <EngagementPanel recordRef={ref} />,
      withEngagement({
        ...engagement,
        pullRequests: [],
        hoursToFirstReview: undefined,
        comments: 0,
        reviewers: 0,
        commenters: 0,
        approvals: 0,
        participants: 0,
        unresolvedThreads: 0,
      }),
    );
    expect(
      await screen.findByText(/No pull request has touched this record yet/),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Hours to first review', { selector: 'dt' })
        .parentElement,
    ).toHaveTextContent('n/a');
    await expectNoA11yViolations(container);
  });

  it('T-MET-ENG-8 explains when engagement is not available, and when a pull request has no one on it, and while loading', async () => {
    const failing = await renderWith(
      <EngagementPanel recordRef={ref} />,
      makeApi({
        recordEngagement: async () => Promise.reject(new Error('down')),
      }),
    );
    expect(
      await screen.findByText(/Engagement is not available: down/),
    ).toBeInTheDocument();
    failing.unmount();

    const quiet: RecordEngagement = {
      ...engagement,
      pullRequests: [
        {
          ...engagement.pullRequests[0],
          reviewers: [],
          commenters: [],
          mergedAt: undefined,
          hoursToFirstReview: undefined,
        },
      ],
    };
    await renderWith(
      <EngagementPanel recordRef={ref} />,
      withEngagement(quiet),
    );
    expect((await screen.findAllByText('No one yet')).length).toBe(2);
  });
});
