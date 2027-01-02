import { EntityProvider } from '@backstage/plugin-catalog-react';
import { permissionApiRef } from '@backstage/plugin-permission-react';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { screen } from '@testing-library/react';
import { DecisionCard } from './DecisionCard';
import { expectNoA11yViolations, makeApi, renderWith } from '../testUtils';

const entity = {
  apiVersion: 'decisionrecords.backstage.io/v1alpha1',
  kind: 'ADR',
  metadata: { name: 'adr-1', title: 'Use Postgres' },
  spec: { status: 'accepted', date: '2026-03-01' },
};

const FILE = 'https://github.com/acme/orders/blob/main/docs/adr/0015.md';

const declared = {
  ...entity,
  metadata: {
    name: 'adr-15',
    annotations: {
      'backstage.io/managed-by-location': 'file:/app/catalog/scopes.yaml',
      'decisions.backstage.io/source-location': `url:${FILE}`,
    },
  },
};

describe('DecisionCard', () => {
  it('T-FE-REC-5 shows the decision itself on the Overview, with its status and a link to the full record', async () => {
    const { container } = await renderWith(
      <EntityProvider entity={entity as never}>
        <DecisionCard />
      </EntityProvider>,
      makeApi({
        recordBody: async () => ({
          markdown: '## Decision\n\nWe use Postgres.',
        }),
      }),
    );
    expect(await screen.findByText('We use Postgres.')).toBeInTheDocument();
    expect(screen.getByText('Accepted')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Open full record' }),
    ).toHaveAttribute('href', '/catalog/default/adr/adr-1/decision');
    await expectNoA11yViolations(container);
  });

  it('T-FE-REC-9 explains a record declared in the catalog, without asking for its text', async () => {
    const recordBody = jest.fn();
    const { container } = await renderWith(
      <EntityProvider entity={declared as never}>
        <DecisionCard />
      </EntityProvider>,
      makeApi({ recordBody }),
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      'declared in the catalog',
    );
    expect(screen.getByRole('link', { name: 'Open the file' })).toHaveAttribute(
      'href',
      FILE,
    );
    expect(screen.queryByRole('alert')).toBeNull();
    expect(recordBody).not.toHaveBeenCalled();
    await expectNoA11yViolations(container);
  });

  it('T-FE-REC-15 offers to publish on the Overview, above the record text, to someone who may', async () => {
    const { container } = await renderWith(
      <EntityProvider
        entity={{ ...entity, metadata: { name: 'adr-publish' } } as never}
      >
        <DecisionCard />
      </EntityProvider>,
      makeApi({
        recordBody: async () => ({ markdown: 'We use Postgres.' }),
        publishTargets: async () => ({
          publishers: [{ id: 'confluence', enabled: true, mode: 'manual' }],
        }),
      }),
      [
        [
          permissionApiRef,
          { authorize: async () => ({ result: AuthorizeResult.ALLOW }) },
        ],
      ],
    );
    const button = await screen.findByRole('button', {
      name: 'Publish to Confluence',
    });
    const text = await screen.findByText('We use Postgres.');
    expect(button.compareDocumentPosition(text)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    await expectNoA11yViolations(container);
  });

  it('says when the record cannot be read from git', async () => {
    await renderWith(
      <EntityProvider
        entity={{ ...entity, metadata: { name: 'adr-1' } } as never}
      >
        <DecisionCard />
      </EntityProvider>,
      makeApi({ recordBody: () => Promise.reject(new Error('gone')) }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('gone');
    expect(screen.getByRole('heading', { name: 'adr-1' })).toBeInTheDocument();
  });
});
