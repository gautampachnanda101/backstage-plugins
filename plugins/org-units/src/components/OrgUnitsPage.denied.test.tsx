import { screen, waitFor } from '@testing-library/react';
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

// Separate file: the permission hook caches its answer per module registry, so a denial needs a fresh one.
describe('OrgUnitsPage without permission', () => {
  it('hides adding and deleting when the user may not manage units', async () => {
    const { container } = await renderWith(
      <OrgUnitsPage />,
      makeApi({ list: async () => units }),
      false,
    );
    await screen.findByRole('heading', { name: 'Organisation tree' });
    await waitFor(() =>
      expect(screen.getByText(/do not have permission/)).toBeInTheDocument(),
    );
    expect(screen.queryByRole('button', { name: 'Delete Ops' })).toBeNull();
    expect(screen.queryByLabelText('Identifier')).toBeNull();
    await expectNoA11yViolations(container);
  });
});
