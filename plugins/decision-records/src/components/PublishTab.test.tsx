import { catalogApiRef } from '@backstage/plugin-catalog-react';
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { PublishTab } from './PublishTab';
import {
  exerciseTables,
  expectNoA11yViolations,
  makeApi,
  renderWith,
} from '../testUtils';
import type { PublishTargets } from '../api/types';

const confluence = {
  id: 'confluence',
  enabled: true,
  mode: 'manual' as const,
};
const wiki = { id: 'wiki', enabled: true, mode: 'manual' as const };

const unit = (id: string, parentId?: string, publishers = ['confluence']) => ({
  id,
  name: id.toUpperCase(),
  parentId,
  publishers: Object.fromEntries(publishers.map(p => [p, {}])),
});

const TARGETS: PublishTargets = {
  publishers: [confluence],
  orgs: [unit('acme'), unit('pay', 'acme'), unit('other', 'acme', ['wiki'])],
};

const record = (n: number) => ({
  apiVersion: 'decisions.backstage.io/v1alpha1',
  kind: 'ADR',
  metadata: { name: `a${n}`, title: `Decision ${n}` },
});

const loaded = () =>
  waitFor(() => expect(screen.queryByText('Loading…')).toBeNull());

async function show(
  o: {
    targets?: () => Promise<PublishTargets>;
    publishMany?: jest.Mock;
    pages?: Array<{ items: object[]; next?: string }>;
  } = {},
) {
  const publishMany = o.publishMany ?? jest.fn(async () => ({ results: [] }));
  const pages = o.pages ?? [{ items: [record(1), record(2)] }];
  const queryEntities = jest.fn(async (q: { cursor?: string }) => {
    const page = pages[q.cursor ? Number(q.cursor) : 0];
    return {
      items: page.items,
      totalItems: 0,
      pageInfo: { nextCursor: page.next },
    };
  });
  const view = await renderWith(
    <PublishTab />,
    makeApi({
      publishTargets: o.targets ?? (async () => TARGETS),
      publishMany,
    }),
    [[catalogApiRef, { queryEntities }]],
  );
  await loaded();
  return { publishMany, queryEntities, ...view };
}

const press = (name: string | RegExp) =>
  act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });
const tick = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole('checkbox', { name }));
const chooseRecords = () =>
  act(async () => {
    fireEvent.click(screen.getByRole('radio', { name: 'Single records' }));
  });

describe('PublishTab', () => {
  it('T-FE-PUB-1 says when no publisher is enabled', async () => {
    const { container } = await show({
      targets: async () => ({
        publishers: [{ ...confluence, enabled: false }],
      }),
    });
    expect(screen.getByRole('status')).toHaveTextContent(
      'No publisher is turned on',
    );
    await expectNoA11yViolations(container);
  });

  it('T-FE-PUB-1 says why the publishers cannot be listed', async () => {
    await show({
      targets: () => Promise.reject(new Error('Missing permission')),
    });
    expect(screen.getByRole('alert')).toHaveTextContent('Missing permission');
  });

  it('T-FE-PUB-1 lets a publisher be chosen, and offers only the units it serves', async () => {
    await show({
      targets: async () => ({ ...TARGETS, publishers: [confluence, wiki] }),
    });
    expect(screen.queryByRole('checkbox', { name: 'OTHER' })).toBeNull();
    tick('PAY');
    fireEvent.change(screen.getByRole('combobox', { name: 'Publish to' }), {
      target: { value: 'wiki' },
    });
    expect(screen.getByRole('checkbox', { name: 'OTHER' })).not.toBeChecked();
    // a choice made for one publisher is not carried to another
    expect(screen.getByRole('button', { name: /^Publish/ })).toBeDisabled();
  });

  it('T-FE-PUB-2 sends the ticked units, shown nested', async () => {
    const { publishMany, container } = await show();
    const acme = screen.getByRole('checkbox', { name: 'ACME' });
    expect(acme.closest('li')).toContainElement(
      screen.getByRole('checkbox', { name: 'PAY' }),
    );
    await expectNoA11yViolations(container);
    tick('ACME');
    tick('PAY');
    tick('PAY');
    await press('Publish 1 unit to Confluence');
    await press('Confirm publish');
    expect(publishMany).toHaveBeenCalledWith('confluence', {
      orgs: [{ org: 'acme' }],
    });
  });

  it('T-FE-PUB-3 ticks records across searches, removes them and sends the rest', async () => {
    const { publishMany, queryEntities, container } = await show({
      pages: [
        { items: [record(1), record(2)], next: '1' },
        { items: [record(3)] },
      ],
    });
    await chooseRecords();
    tick(/Decision 1/);
    tick(/Decision 2/);
    await press('Show more records');
    tick(/Decision 3/);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Find records' }), {
      target: { value: 'grpc' },
    });
    await press('Search');
    expect(queryEntities).toHaveBeenLastCalledWith(
      expect.objectContaining({
        limit: 25,
        fullTextFilter: expect.objectContaining({ term: 'grpc' }),
      }),
    );
    await press('Remove Decision 2');
    await expectNoA11yViolations(container);
    await press('Publish 2 records to Confluence');
    await press('Confirm publish');
    expect(publishMany).toHaveBeenCalledWith('confluence', {
      records: ['adr:default/a1', 'adr:default/a3'],
    });
  });

  it('T-FE-PUB-3 names a record without a title by its name, and keeps its namespace', async () => {
    await show({
      pages: [
        {
          items: [
            { kind: 'RFC', metadata: { name: 'untitled', namespace: 'pay' } },
          ],
        },
      ],
    });
    await chooseRecords();
    expect(
      screen.getByRole('checkbox', { name: /untitled \(rfc:pay\/untitled\)/ }),
    ).toBeInTheDocument();
  });

  it('T-FE-PUB-2 offers no unit when the backend lists none', async () => {
    await show({ targets: async () => ({ publishers: [confluence] }) });
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('T-FE-PUB-3 stops at 100 records and says so', async () => {
    await show({
      pages: [{ items: Array.from({ length: 101 }, (_, i) => record(i)) }],
    });
    await chooseRecords();
    const boxes = screen.getAllByRole('checkbox');
    boxes.slice(0, 100).forEach(b => fireEvent.click(b));
    expect(boxes[100]).toBeDisabled();
    expect(boxes[0]).not.toBeDisabled();
    expect(
      screen.getByText(/100 records is the most in one go/),
    ).toBeInTheDocument();
    fireEvent.click(boxes[0]);
    expect(boxes[100]).not.toBeDisabled();
  });

  it('T-FE-PUB-3 says when the records cannot be listed', async () => {
    await renderWith(
      <PublishTab />,
      makeApi({ publishTargets: async () => TARGETS }),
      [
        [
          catalogApiRef,
          { queryEntities: () => Promise.reject(new Error('catalog down')) },
        ],
      ],
    );
    await loaded();
    await chooseRecords();
    expect(await screen.findByRole('alert')).toHaveTextContent('catalog down');
  });

  it('T-FE-PUB-4 sends nothing when nothing is chosen, or before confirmation', async () => {
    const { publishMany } = await show();
    expect(
      screen.getByRole('button', { name: 'Publish 0 units to Confluence' }),
    ).toBeDisabled();
    tick('PAY');
    await press('Publish 1 unit to Confluence');
    expect(screen.getByRole('group', { name: 'Confirm' })).toHaveTextContent(
      'PAY',
    );
    await press('Cancel');
    expect(screen.queryByRole('group', { name: 'Confirm' })).toBeNull();
    expect(publishMany).not.toHaveBeenCalled();
  });

  it('T-FE-PUB-5 shows the counts and what happened to each record', async () => {
    let finish!: (v: object) => void;
    const publishMany = jest.fn(
      () => new Promise(resolve => (finish = resolve)),
    );
    const { container } = await show({ publishMany });
    tick('PAY');
    await press('Publish 1 unit to Confluence');
    await press('Confirm publish');
    expect(screen.getByRole('status')).toHaveTextContent('Publishing');
    expect(
      screen.getByRole('button', { name: 'Publish 1 unit to Confluence' }),
    ).toBeDisabled();
    await act(async () => {
      finish({
        results: [
          {
            entityRef: 'adr:default/a',
            status: 'published',
            externalUrl: 'https://c/p',
          },
          { entityRef: 'adr:default/b', status: 'skipped-unchanged' },
          {
            entityRef: 'adr:default/c',
            status: 'refused',
            reason: 'private',
          },
          { entityRef: 'adr:default/d', status: 'failed' },
        ],
      });
    });
    expect(
      screen.getByText(
        '1 published, 1 already up to date, 1 refused, 1 failed.',
      ),
    ).toBeInTheDocument();
    const table = screen.getByRole('table');
    expect(
      within(table).getByRole('link', { name: 'adr:default/c' }),
    ).toHaveAttribute('href', '/catalog/default/adr/c/decision');
    expect(table).toHaveTextContent('private');
    exerciseTables();
    expect(
      within(table).getByRole('link', { name: 'Open the page' }),
    ).toHaveAttribute('href', 'https://c/p');
    await expectNoA11yViolations(container);
  });

  it('T-FE-PUB-5 shows a request that fails as an error', async () => {
    await show({
      publishMany: jest.fn(() => Promise.reject(new Error('timed out'))),
    });
    tick('PAY');
    await press('Publish 1 unit to Confluence');
    await press('Confirm publish');
    expect(screen.getByRole('alert')).toHaveTextContent('timed out');
    expect(
      screen.getByRole('button', { name: 'Publish 1 unit to Confluence' }),
    ).toBeEnabled();
  });
});
