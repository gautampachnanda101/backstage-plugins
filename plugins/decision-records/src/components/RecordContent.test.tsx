import { catalogApiRef, EntityProvider } from '@backstage/plugin-catalog-react';
import { permissionApiRef } from '@backstage/plugin-permission-react';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { screen } from '@testing-library/react';
import { RecordContent } from './RecordContent';
import { expectNoA11yViolations, makeApi, renderWith } from '../testUtils';

jest.mock('./Markdown', () => ({
  Markdown: ({ source }: { source: string }) => <article>{source}</article>,
}));

const entity = (
  spec: Record<string, unknown> = {},
  relations = [
    { type: 'ownedBy', targetRef: 'group:default/payments' },
    { type: 'supersedes', targetRef: 'adr:default/old' },
    { type: 'supersedes', targetRef: 'adr:default/older' },
    { type: 'decisionFor', targetRef: 'component:default/payments-api' },
  ],
) => ({
  apiVersion: 'decisions.backstage.io/v1alpha1',
  kind: 'ADR',
  metadata: { name: 'a1', namespace: 'default' },
  relations,
  spec: {
    status: 'accepted',
    statusCategory: 'accepted',
    number: 3,
    owner: 'group:default/payments',
    org: 'group:default/payments',
    template: 'madr-4-full',
    date: '2026-06-20',
    completeness: 0.9,
    ...spec,
  },
});
const api = makeApi({
  recordBody: async () => ({
    markdown: '# Body text',
    viewUrl: 'https://github.com/a/b/blob/main/x.md',
    editUrl: 'https://github.com/a/b/edit/main/x.md',
  }),
  recordHealth: async () => ({
    score: 90,
    checks: [
      {
        id: 'links',
        label: 'Links resolve',
        passed: false,
        deduction: 5,
        detail: '1 broken link',
      },
      {
        id: 'o',
        label: 'Has an owner',
        passed: true,
        deduction: 0,
        detail: 'OK',
      },
    ],
  }),
});
const view = (e: unknown, a = api) =>
  renderWith(
    <EntityProvider entity={e as never}>
      <RecordContent />
    </EntityProvider>,
    a,
  );

describe('RecordContent', () => {
  it('T-FE-REC-6 shows the Publish panel to a reader who may publish, and not to one who may not', async () => {
    const publishable = makeApi({
      ...api,
      publishTargets: async () => ({
        publishers: [{ id: 'confluence', enabled: true, mode: 'manual' }],
      }),
    });
    const allow = {
      authorize: async () => ({ result: AuthorizeResult.ALLOW }),
    };
    const { unmount } = await renderWith(
      <EntityProvider entity={entity() as never}>
        <RecordContent />
      </EntityProvider>,
      publishable,
      [[permissionApiRef, allow]],
    );
    expect(
      await screen.findByRole('button', { name: 'Publish to Confluence' }),
    ).toBeInTheDocument();
    unmount();
    // a different record: the permission answer for a record is kept for the whole file
    await view(
      {
        ...entity(),
        metadata: { name: 'a2', namespace: 'default' },
      },
      publishable,
    );
    expect(await screen.findByText('# Body text')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Publish to Confluence' }),
    ).toBeNull();
  });

  it('T-MET-ENG-8 shows the Engagement panel on the record page', async () => {
    await view(
      entity(),
      makeApi({
        ...api,
        recordEngagement: async () => ({
          ref: 'adr:default/a1',
          kind: 'ADR',
          title: 'a1',
          comments: 2,
          commenters: 1,
          reviewers: 1,
          approvals: 1,
          participants: 2,
          unresolvedThreads: 0,
          pullRequests: [],
        }),
      }),
    );
    expect(
      await screen.findByRole('heading', { name: 'Engagement' }),
    ).toBeInTheDocument();
  });

  it('T-FE-REC-4 shows a header with title, status and tags, and a lifecycle timeline from the record', async () => {
    const e = entity({
      reviewBy: '2027-01-01',
      activity: { commitCount: 4, lastCommitAt: '2026-07-01', prs: [] },
    });
    (e.metadata as Record<string, unknown>).title = 'Adopt Kafka';
    (e.metadata as Record<string, unknown>).tags = ['messaging', 'events'];
    const { container } = await view(e);
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Adopt Kafka' }),
    ).toBeInTheDocument();
    expect(screen.getByText('#messaging')).toBeInTheDocument();
    expect(screen.getByText('#events')).toBeInTheDocument();
    const steps = screen.getAllByRole('listitem', { name: '' });
    const timeline = screen.getByRole('list', { name: 'Lifecycle' });
    expect(timeline).toHaveTextContent('Decided');
    expect(timeline).toHaveTextContent('2026-06-20');
    expect(timeline).toHaveTextContent('Last change in git');
    expect(timeline).toHaveTextContent('2026-07-01');
    expect(timeline).toHaveTextContent('Review due');
    expect(timeline).toHaveTextContent('2027-01-01');
    expect(timeline).toHaveTextContent('Current status');
    expect(steps.length).toBeGreaterThan(0);
    await expectNoA11yViolations(container);
  });

  it('shows only the current status in the timeline of a sparse record', async () => {
    await view(entity({ date: undefined }));
    const timeline = await screen.findByRole('list', { name: 'Lifecycle' });
    expect(timeline).toHaveTextContent('Current status');
    expect(timeline).not.toHaveTextContent('Decided');
    expect(
      screen.getByRole('heading', { level: 2, name: 'a1' }),
    ).toBeInTheDocument();
  });

  it('shows facts, health with reasons, the body from git, links to git and relations', async () => {
    const e = entity({
      warnings: [{ code: 'BROKEN_LINK', message: 'ADR-0099 not found' }],
      activity: {
        commitCount: 4,
        prs: [
          {
            number: 31,
            url: 'https://github.com/a/b/pull/31',
            state: 'merged',
            title: 'Adopt CQRS',
            commentCount: 14,
            approvals: 2,
          },
        ],
      },
    });
    const { container } = await view(e);
    expect(
      await screen.findByText('Body text', { exact: false }),
    ).toBeInTheDocument();
    expect(screen.getByText('Score:', { exact: false })).toHaveTextContent(
      '90',
    );
    // each check shows a mark and the word, so neither colour nor symbol carries it alone
    expect(screen.getByText('Failed')).toBeInTheDocument();
    expect(screen.getByText('Passed')).toBeInTheDocument();
    expect(screen.getByText('✗')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByText('✓')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByText('1 broken link')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View in git' })).toHaveAttribute(
      'href',
      'https://github.com/a/b/blob/main/x.md',
    );
    expect(
      screen.getByRole('link', { name: 'Propose a change in git' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Broken link')).toBeInTheDocument();
    expect(screen.getByText(/ADR-0099 not found/)).toBeInTheDocument();
    expect(screen.queryByText('BROKEN_LINK')).toBeNull();
    expect(
      screen.getByRole('link', { name: '#31 Adopt CQRS' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'payments-api' })).toHaveAttribute(
      'href',
      '/catalog/default/component/payments-api',
    );
    expect(screen.getByRole('link', { name: 'old' })).toBeInTheDocument();
    expect(screen.queryByText('ownedBy')).toBeNull();
    expect(screen.getByText('90%')).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it.each([
    ['https://git.example.com/a.md', 'https://git.example.com/a.md'],
    ['file:/repo/a.md', undefined],
  ])(
    'T-FE-REC-9 explains a record declared in the catalog (%s)',
    async (location, href) => {
      const recordBody = jest.fn();
      const { container } = await view(
        {
          apiVersion: 'decisions.backstage.io/v1alpha1',
          kind: 'ADR',
          metadata: {
            name: 'declared',
            annotations: {
              'decisions.backstage.io/source-location': `url:${location}`,
            },
          },
          spec: { status: 'accepted' },
        },
        makeApi({ recordBody }),
      );
      expect(screen.getByText(/declared in the catalog/)).toBeInTheDocument();
      expect(
        screen
          .queryByRole('link', { name: 'Open the file' })
          ?.getAttribute('href'),
      ).toBe(href);
      expect(recordBody).not.toHaveBeenCalled();
      await expectNoA11yViolations(container);
    },
  );

  it('copes with a sparse record and with the body or health being unavailable', async () => {
    const sparse = {
      apiVersion: 'decisions.backstage.io/v1alpha1',
      kind: 'RFC',
      metadata: { name: 'r1' },
      spec: { status: 'draft', statusCategory: 'open' },
    };
    const failing = makeApi({
      recordBody: async () => {
        throw new Error('git unreachable');
      },
      recordHealth: async () => {
        throw new Error('no data');
      },
    });
    const { container } = await view(sparse, failing);
    expect(
      await screen.findByText(
        'Could not read the record from git: git unreachable',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Health is not available: no data'),
    ).toBeInTheDocument();
    // the header and the facts both show the status
    expect(screen.getAllByText('Draft (Open)')).toHaveLength(2);
    expect(screen.getAllByText('none').length).toBeGreaterThan(2);
    expect(screen.queryByText('Related')).toBeNull();
    await expectNoA11yViolations(container);
  });

  it('omits the edit link when git offers none, and shows loading', async () => {
    let release: (v: unknown) => void = () => {};
    const slow = makeApi({
      recordBody: () =>
        new Promise(r => {
          release = r as never;
        }) as never,
      recordHealth: async () => ({ score: 100, checks: [] }),
    });
    await view(entity({}, []), slow);
    expect(screen.getByRole('status')).toHaveTextContent('Loading the record');
    release({
      markdown: 'x',
      viewUrl: 'https://github.com/a/b/blob/main/x.md',
    });
    expect(
      await screen.findByRole('link', { name: 'View in git' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'Propose a change in git' }),
    ).toBeNull();
  });

  it('dates the decision from git when the record has no date, and says where the date came from', async () => {
    const merged = (n: number, mergedAt: string, approvals = 1) => ({
      number: n,
      url: 'u',
      state: 'merged',
      title: 't',
      commentCount: 0,
      approvals,
      mergedAt,
    });
    const { unmount } = await view(
      entity({
        date: undefined,
        statusCategory: 'accepted',
        activity: {
          commitCount: 3,
          firstCommitAt: '2026-01-02T10:00:00Z',
          prs: [
            merged(5, '2026-03-04T09:00:00Z'),
            merged(9, '2026-05-06T09:00:00Z', 2),
            { ...merged(7, ''), state: 'open', mergedAt: undefined },
          ],
        },
      }),
    );
    expect(
      await screen.findByText('2026-05-06 (when pull request #9 merged)'),
    ).toBeInTheDocument();
    expect(screen.getByText('First commit in git')).toBeInTheDocument();
    expect(screen.getByText('#9 on 2026-05-06')).toBeInTheDocument();
    expect(
      screen.getByText(
        '#9 on 2026-05-06 (2 approvals; 2 reviewed merges in all)',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/^not set \(the record has no review-by/),
    ).toBeInTheDocument();
    unmount();
    const second = await view(
      entity({
        date: undefined,
        statusCategory: 'accepted',
        activity: {
          commitCount: 1,
          firstCommitAt: '2026-01-02T10:00:00Z',
          prs: [],
        },
      }),
    );
    expect(
      await screen.findByText('2026-01-02 (first commit in git)'),
    ).toBeInTheDocument();
    second.unmount();
    const third = await view(
      entity({ date: undefined, statusCategory: 'accepted' }),
    );
    expect(
      await screen.findByText(/^not recorded \(no date in the record/),
    ).toBeInTheDocument();
    third.unmount();
    const fourth = await view(
      entity({
        date: undefined,
        statusCategory: 'accepted',
        activity: { commitCount: 1, prs: [merged(3, '2026-02-02T00:00:00Z')] },
      }),
    );
    expect(
      await screen.findByText(
        '#3 on 2026-02-02 (1 approval; 1 reviewed merge in all)',
      ),
    ).toBeInTheDocument();
    fourth.unmount();
    await view(entity({ date: undefined, statusCategory: 'open' }));
    expect(await screen.findByText('not decided yet')).toBeInTheDocument();
  });

  it('T-FE-SUB-6 shows what the decision is about when the record names subjects, and not otherwise', async () => {
    const catalog = {
      getEntitiesByRefs: async () => ({
        items: [
          {
            kind: 'Component',
            metadata: {
              name: 'payments-api',
              annotations: {
                'backstage.io/source-location':
                  'url:https://github.com/acme/payments-api/tree/main/',
              },
            },
            relations: [],
          },
        ],
      }),
    };
    await renderWith(
      <EntityProvider
        entity={
          entity({ decisionFor: ['component:default/payments-api'] }) as never
        }
      >
        <RecordContent />
      </EntityProvider>,
      api,
      [[catalogApiRef, catalog]],
    );
    expect(
      await screen.findByRole('heading', {
        name: 'What this decision is about',
      }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText('github.com/acme/payments-api'),
    ).toBeInTheDocument();
  });

  it('T-FE-BA-1 shows before and after for an accepted record with a repository, and not for a proposal', async () => {
    const catalog = {
      getEntitiesByRefs: async () => ({
        items: [
          {
            kind: 'Component',
            metadata: {
              name: 'payments-api',
              annotations: {
                'backstage.io/source-location':
                  'url:https://github.com/acme/payments-api/tree/main/',
              },
            },
            relations: [],
          },
        ],
      }),
    };
    const asked: string[] = [];
    const withRepo = {
      ...api,
      repository: async (name: string) => {
        asked.push(name);
        return Promise.reject(new Error('404'));
      },
    };
    const show = (over: object) =>
      renderWith(
        <EntityProvider
          entity={
            entity({
              decisionFor: ['component:default/payments-api'],
              ...over,
            }) as never
          }
        >
          <RecordContent />
        </EntityProvider>,
        withRepo,
        [[catalogApiRef, catalog]],
      );
    const proposal = await show({ date: '2026-01-10', statusCategory: 'open' });
    expect(
      await screen.findByText('github.com/acme/payments-api'),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Before and after' }),
    ).not.toBeInTheDocument();
    expect(asked).toEqual([]);
    proposal.unmount();
    await show({ date: '2026-01-10', statusCategory: 'accepted' });
    expect(
      await screen.findByRole('heading', { name: 'Before and after' }),
    ).toBeInTheDocument();
    expect(asked).toEqual(['payments-api']);
  });
});
