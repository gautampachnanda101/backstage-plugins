import { catalogApiRef, EntityProvider } from '@backstage/plugin-catalog-react';
import { screen } from '@testing-library/react';
import { DecisionsCard } from './DecisionsCard';
import { expectNoA11yViolations, makeApi, renderWith } from '../testUtils';

const entity = (kind: string, name: string, relations: unknown[] = []) => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind,
  metadata: { name },
  relations,
});
const record = (kind: string, name: string, status: string, title = true) => ({
  apiVersion: 'decisionrecords.backstage.io/v1alpha1',
  kind,
  metadata: { name, ...(title ? { title: `Title ${name}` } : {}) },
  spec: { status },
});
const hasPart = (targetRef: string) => ({ type: 'hasPart', targetRef });

const render = async (subject: unknown, catalog: Record<string, unknown>) => {
  const out = await renderWith(
    <EntityProvider entity={subject as never}>
      <DecisionsCard />
    </EntityProvider>,
    makeApi(),
    [[catalogApiRef, catalog]],
  );
  return out;
};

describe('DecisionsCard', () => {
  it('T-FE-REL-1 lists the decisions made for a component, with their status', async () => {
    const queryEntities = jest.fn().mockResolvedValue({
      items: [record('ADR', 'arch-adr-3', 'accepted')],
      pageInfo: {},
    });
    const { container } = await render(entity('Component', 'payments-api'), {
      queryEntities,
    });
    expect(
      await screen.findByRole('link', { name: 'Title arch-adr-3' }),
    ).toHaveAttribute('href', '/catalog/default/adr/arch-adr-3');
    expect(screen.getByText('ADR · Accepted')).toBeInTheDocument();
    expect(queryEntities).toHaveBeenCalledWith(
      expect.objectContaining({
        filter: {
          kind: ['ADR', 'RFC'],
          'relations.decisionFor': ['component:default/payments-api'],
        },
        limit: 50,
      }),
    );
    await expectNoA11yViolations(container);
  });

  it('T-FE-REL-2 rolls a system up to its components', async () => {
    const queryEntities = jest
      .fn()
      .mockResolvedValue({ items: [], pageInfo: {} });
    await render(
      entity('System', 'payments', [hasPart('component:default/ledger')]),
      { queryEntities },
    );
    expect(await screen.findByRole('status')).toHaveTextContent(
      'No decision records are linked',
    );
    expect(queryEntities.mock.calls[0][0].filter).toEqual({
      kind: ['ADR', 'RFC'],
      'relations.decisionFor': [
        'system:default/payments',
        'component:default/ledger',
      ],
    });
  });

  it('T-FE-REL-3 rolls a domain up to its systems and their components', async () => {
    const queryEntities = jest.fn().mockResolvedValue({
      items: [record('RFC', 'rfc-1', 'review')],
      pageInfo: {},
    });
    const getEntitiesByRefs = jest.fn().mockResolvedValue({
      items: [
        entity('System', 'payments', [hasPart('component:default/ledger')]),
        undefined,
        entity('System', 'storefront'),
      ],
    });
    await render(
      entity('Domain', 'commerce', [
        hasPart('system:default/payments'),
        hasPart('system:default/storefront'),
      ]),
      { queryEntities, getEntitiesByRefs },
    );
    expect(await screen.findByText('RFC · Review')).toBeInTheDocument();
    expect(getEntitiesByRefs).toHaveBeenCalledWith(
      expect.objectContaining({
        entityRefs: ['system:default/payments', 'system:default/storefront'],
      }),
    );
    expect(
      queryEntities.mock.calls[0][0].filter['relations.decisionFor'],
    ).toEqual([
      'domain:default/commerce',
      'system:default/payments',
      'system:default/storefront',
      'component:default/ledger',
    ]);
  });

  it('T-FE-REL-4 shows a group the records it owns or is the org for', async () => {
    const queryEntities = jest.fn().mockResolvedValue({
      items: [record('ADR', 'a', 'accepted', false)],
      pageInfo: { nextCursor: 'more' },
    });
    await render(entity('Group', 'payments'), { queryEntities });
    expect(await screen.findByRole('link', { name: 'a' })).toBeInTheDocument();
    expect(queryEntities.mock.calls[0][0].filter).toEqual([
      { kind: ['ADR', 'RFC'], 'relations.partOfOrg': 'group:default/payments' },
      { kind: ['ADR', 'RFC'], 'relations.ownedBy': 'group:default/payments' },
    ]);
    expect(
      screen.getByRole('link', { name: 'See all in Explore' }),
    ).toHaveAttribute(
      'href',
      '/decisions/explore?org=group%3Adefault%2Fpayments',
    );
  });

  it('shows an error when the catalog fails', async () => {
    await render(entity('Component', 'x'), {
      queryEntities: jest.fn().mockRejectedValue(new Error('boom')),
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('boom');
  });
});
