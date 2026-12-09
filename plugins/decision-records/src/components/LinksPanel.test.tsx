import { screen, within } from '@testing-library/react';
import { LinksPanel } from './LinksPanel';
import { expectNoA11yViolations, makeApi, renderWith } from '../testUtils';
import type { Neighbour } from '../api/types';

const ref = { kind: 'ADR', namespace: 'default', name: 'a1' };
const items: Neighbour[] = [
  {
    ref: 'rfc:default/r1',
    kind: 'RFC',
    title: 'Proposal',
    statusCategory: 'accepted',
    relation: 'implements',
    direction: 'out',
    depth: 1,
  },
  {
    ref: 'component:default/c1',
    kind: 'component',
    title: 'c1',
    relation: 'decisionFor',
    direction: 'out',
    depth: 1,
  },
  {
    ref: 'adr:default/b2',
    kind: 'ADR',
    title: 'Later decision',
    relation: 'supersedes',
    direction: 'in',
    depth: 2,
  },
];
const withLinks = (list: Neighbour[]) =>
  makeApi({
    recordLinks: async () => ({ ref: 'adr:default/a1', items: list }),
  });

describe('LinksPanel', () => {
  it('T-MET-LNK-5 draws the graph and lists the same relations, and passes axe', async () => {
    const { container } = await renderWith(
      <LinksPanel recordRef={ref} title="Use Postgres" />,
      withLinks(items),
    );
    const graph = await screen.findByRole('img', {
      name: /Use Postgres has 3 connections: 2 direct and 1 at two links/,
    });
    expect(graph.querySelectorAll('[data-node]')).toHaveLength(4);
    const table = screen.getByRole('table', { name: 'Connected records' });
    const rows = within(table)
      .getAllByRole('row')
      .map(r => r.textContent);
    expect(rows).toEqual([
      'RecordKindRelationDistance',
      'ProposalRFCImplements (this record points to it)1',
      'c1componentDecision for (this record points to it)1',
      'Later decisionADRSupersedes (it points to this record)2',
    ]);
    expect(
      within(table).getByRole('link', { name: 'Proposal' }),
    ).toHaveAttribute('href', '/catalog/default/rfc/r1');
    await expectNoA11yViolations(container);
  });

  it('T-MET-LNK-5 says so when the record has no links, and when links are not available', async () => {
    const empty = await renderWith(
      <LinksPanel recordRef={ref} title="Use Postgres" />,
      withLinks([]),
    );
    expect(
      await screen.findByText('This record is not linked to anything yet.'),
    ).toBeInTheDocument();
    empty.unmount();
    await renderWith(
      <LinksPanel recordRef={ref} title="Use Postgres" />,
      makeApi({ recordLinks: async () => Promise.reject(new Error('down')) }),
    );
    expect(
      await screen.findByText(/Links are not available: down/),
    ).toBeInTheDocument();
  });

  it('T-MET-LNK-5 uses the singular for one connection', async () => {
    await renderWith(
      <LinksPanel recordRef={ref} title="Use Postgres" />,
      withLinks([items[0]]),
    );
    expect(
      await screen.findByRole('img', {
        name: 'Use Postgres has 1 connection: 1 direct and 0 at two links.',
      }),
    ).toBeInTheDocument();
  });
});
