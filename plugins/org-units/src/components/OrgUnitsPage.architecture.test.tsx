import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { OrgUnitsPage } from './OrgUnitsPage';
import { expectNoA11yViolations, makeApi, renderWith } from '../testUtils';

const units = [
  { id: 'acme', name: 'Acme', type: 'org' as const, source: 'config' as const },
  {
    id: 'ops',
    name: 'Ops',
    type: 'team' as const,
    parentId: 'acme',
    source: 'config' as const,
  },
  {
    id: 'idle',
    name: 'Idle',
    type: 'team' as const,
    parentId: 'acme',
    source: 'config' as const,
  },
];
const item = (name: string, state: string, workspace?: string) => ({
  entityRef: `component:default/${name}`,
  state,
  ...(workspace ? { workspace: { id: name, title: workspace } } : {}),
});

describe('OrgUnitsPage architecture', () => {
  it('T-TOPO-ORG-1 lists, under a unit, the workspaces that it and the units below it own, with their state in words and a link', async () => {
    const architecture = jest.fn(async (refs: string[]) => {
      if (refs.length === 3)
        return [
          item('shop', 'ok', 'The shop'),
          item('ledger', 'no-export'),
          item('web', 'ambiguous'),
        ];
      return refs[0] === 'group:default/ops' ? [item('own', 'ok')] : [];
    });
    const { container } = await renderWith(
      <OrgUnitsPage />,
      makeApi({
        list: async () => units,
        hasArchitecture: async () => true,
        architecture,
      }),
    );
    const acme = (await screen.findByText('Architecture (3)')).closest(
      'details',
    )!;
    expect(architecture).toHaveBeenCalledWith([
      'group:default/acme',
      'group:default/ops',
      'group:default/idle',
    ]);
    fireEvent.click(within(acme).getByText('Architecture (3)'));
    const link = within(acme).getByRole('link', { name: 'The shop' });
    expect(link).toHaveAttribute(
      'href',
      '/catalog/default/component/shop/architecture',
    );
    expect(within(acme).getByText(/Export found/)).toBeInTheDocument();
    expect(within(acme).getByText(/No export found/)).toBeInTheDocument();
    expect(
      within(acme).getByText(/Two workspaces share this id/),
    ).toBeInTheDocument();
    // a unit that owns nothing shows nothing
    expect(screen.queryByText('Architecture (0)')).toBeNull();
    expect(screen.getAllByText(/^Architecture \(/)).toHaveLength(2);
    expect(screen.getByText('Architecture (1)')).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('T-TOPO-ORG-1 uses the name of the entity when the workspace has no title, and says each other state in words', async () => {
    await renderWith(
      <OrgUnitsPage />,
      makeApi({
        list: async () => [units[0]],
        hasArchitecture: async () => true,
        architecture: async () =>
          [
            'unsupported',
            'invalid',
            'no-uuid',
            'no-source',
            'error',
            'brand-new',
          ].map(s => item(`c-${s}`, s)),
      }),
    );
    fireEvent.click(await screen.findByText('Architecture (6)'));
    expect(
      screen.getByRole('link', { name: 'c-unsupported' }),
    ).toBeInTheDocument();
    for (const words of [
      /Unsupported export version/,
      /Export cannot be read/,
      /No workspace id/,
      /No source location/,
      /Could not be read/,
      /· brand-new/,
    ]) {
      expect(screen.getByText(words)).toBeInTheDocument();
    }
  });

  it('T-TOPO-LINK-4 shows nothing, and asks for nothing, when the topologue plugin is not there', async () => {
    const architecture = jest.fn(async () => [item('shop', 'ok')]);
    await renderWith(
      <OrgUnitsPage />,
      makeApi({
        list: async () => units,
        hasArchitecture: async () => false,
        architecture,
      }),
    );
    await screen.findByRole('heading', { name: 'Organisation tree' });
    await waitFor(() =>
      expect(screen.queryByText(/^Architecture \(/)).toBeNull(),
    );
    expect(architecture).not.toHaveBeenCalled();
  });

  it('T-TOPO-LINK-4 shows nothing for a unit when the answer is an error, and the rest of the page is unchanged', async () => {
    await renderWith(
      <OrgUnitsPage />,
      makeApi({
        list: async () => units,
        hasArchitecture: async () => true,
        architecture: async () => {
          throw new Error('502');
        },
      }),
    );
    expect(
      await screen.findByRole('heading', { name: 'Organisation tree' }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByText(/^Architecture \(/)).toBeNull(),
    );
    expect(screen.queryByText(/502/)).toBeNull();
  });

  it('T-TOPO-ORG-1 asks about at most fifty groups for a unit, and for at most fifty units', async () => {
    const many = [
      {
        id: 'root',
        name: 'Root',
        type: 'org' as const,
        source: 'config' as const,
      },
      ...Array.from({ length: 60 }, (_, i) => ({
        id: `t${i}`,
        name: `T${i}`,
        type: 'team' as const,
        parentId: 'root',
        source: 'config' as const,
      })),
    ];
    const architecture = jest.fn(async (_refs: string[]) => []);
    await renderWith(
      <OrgUnitsPage />,
      makeApi({
        list: async () => many,
        hasArchitecture: async () => true,
        architecture,
      }),
    );
    await waitFor(() => expect(architecture).toHaveBeenCalled());
    await waitFor(() => expect(architecture).toHaveBeenCalledTimes(50));
    expect(Math.max(...architecture.mock.calls.map(c => c[0].length))).toBe(50);
  });

  it('T-TOPO-ORG-1 puts the links below the path the app is served from', async () => {
    await renderWith(
      <OrgUnitsPage />,
      makeApi({
        list: async () => [units[0]],
        hasArchitecture: async () => true,
        architecture: async () => [item('shop', 'ok', 'The shop')],
      }),
      true,
      'https://example.com/backstage/',
    );
    fireEvent.click(await screen.findByText('Architecture (1)'));
    expect(screen.getByRole('link', { name: 'The shop' })).toHaveAttribute(
      'href',
      '/backstage/catalog/default/component/shop/architecture',
    );
  });
});
