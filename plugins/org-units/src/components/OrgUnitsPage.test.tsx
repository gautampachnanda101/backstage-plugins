import { fireEvent, screen, waitFor } from '@testing-library/react';
import { OrgUnitsPage } from './OrgUnitsPage';
import { expectNoA11yViolations, makeApi, renderWith } from '../testUtils';

const units = [
  { id: 'acme', name: 'Acme', type: 'org' as const, source: 'config' as const },
  {
    id: 'fin',
    name: 'Fintech',
    type: 'sub-org' as const,
    parentId: 'acme',
    source: 'config' as const,
  },
  {
    id: 'ops',
    name: 'Ops',
    type: 'team' as const,
    parentId: 'acme',
    source: 'db' as const,
  },
  {
    id: 'orphan',
    name: 'Orphan',
    type: 'team' as const,
    parentId: 'missing',
    source: 'db' as const,
  },
];

describe('OrgUnitsPage', () => {
  it('shows the tree with its origin and lets people delete only leaf units they created', async () => {
    const remove = jest.fn(async () => {});
    const { container } = await renderWith(
      <OrgUnitsPage />,
      makeApi({ list: async () => units, remove }),
    );
    expect(
      await screen.findByRole('heading', { name: 'Organisation tree' }),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/from app-config/)).toHaveLength(2);
    expect(
      screen.getByText('Fintech', { selector: 'strong' }),
    ).toBeInTheDocument();
    // the picture has a text equivalent: each unit says its type, origin and how many units are below it
    expect(
      screen.getAllByText(/Organisation, from app-config/),
    ).not.toHaveLength(0);
    expect(screen.getByText('· contains 2')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete Acme' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete Fintech' })).toBeNull();
    await expectNoA11yViolations(container);
    fireEvent.click(screen.getByRole('button', { name: 'Delete Ops' }));
    await waitFor(() => expect(remove).toHaveBeenCalledWith('ops'));
  });

  it('creates a unit, clears the form and refreshes the tree', async () => {
    const create = jest.fn(async (u: any) => u);
    const list = jest.fn(async () => units);
    await renderWith(<OrgUnitsPage />, makeApi({ list, create }));
    await screen.findByRole('heading', { name: 'Organisation tree' });
    fireEvent.change(screen.getByLabelText('Identifier'), {
      target: { value: 'sre' },
    });
    fireEvent.change(screen.getByLabelText('Name'), {
      target: { value: 'SRE' },
    });
    fireEvent.change(screen.getByLabelText('Type'), {
      target: { value: 'sub-org' },
    });
    fireEvent.change(screen.getByLabelText('Parent'), {
      target: { value: 'acme' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add unit' }));
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith({
        id: 'sre',
        name: 'SRE',
        type: 'sub-org',
        parentId: 'acme',
      }),
    );
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
    expect(screen.getByLabelText('Identifier')).toHaveValue('');
  });

  it('creates a top-level unit without a parent', async () => {
    const create = jest.fn(async (u: any) => u);
    await renderWith(<OrgUnitsPage />, makeApi({ create }));
    fireEvent.change(await screen.findByLabelText('Identifier'), {
      target: { value: 'solo' },
    });
    fireEvent.change(screen.getByLabelText('Name'), {
      target: { value: 'Solo' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add unit' }));
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith({
        id: 'solo',
        name: 'Solo',
        type: 'team',
      }),
    );
  });

  it('shows the backend message when creating or deleting fails, and when loading fails', async () => {
    const api = makeApi({
      list: async () => units,
      create: async () => {
        throw new Error('already exists');
      },
      remove: async () => {
        throw new Error('has children');
      },
    });
    await renderWith(<OrgUnitsPage />, api);
    fireEvent.change(await screen.findByLabelText('Identifier'), {
      target: { value: 'x' },
    });
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'X' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add unit' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'already exists',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Delete Ops' }));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('has children'),
    );
  });

  it('reports a load failure and shows loading', async () => {
    let release: (v: unknown) => void = () => {};
    const view = await renderWith(
      <OrgUnitsPage />,
      makeApi({
        list: () =>
          new Promise(r => {
            release = r as never;
          }) as never,
      }),
    );
    expect(screen.getByRole('status')).toHaveTextContent('Loading');
    release([]);
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull());
    view.unmount();
    await renderWith(
      <OrgUnitsPage />,
      makeApi({
        list: async () => {
          throw new Error('offline');
        },
      }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('offline');
  });
});
