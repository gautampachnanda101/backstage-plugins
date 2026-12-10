import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { screen, within } from '@testing-library/react';
import { SubjectsPanel } from './SubjectsPanel';
import { expectNoA11yViolations, makeApi, renderWith } from '../testUtils';

const comp = (name: string, url?: string) => ({
  kind: 'Component',
  metadata: {
    name,
    annotations: url ? { 'backstage.io/source-location': url } : {},
  },
  relations: [],
});
const system = (name: string, parts: string[]) => ({
  kind: 'System',
  metadata: { name },
  relations: parts.map(p => ({ type: 'hasPart', targetRef: p })),
});

function catalogOf(entities: unknown[]) {
  return {
    getEntitiesByRefs: async ({ entityRefs }: { entityRefs: string[] }) => ({
      items: entityRefs.map(r =>
        (entities as Array<{ kind: string; metadata: { name: string } }>).find(
          e => `${e.kind}:default/${e.metadata.name}`.toLowerCase() === r,
        ),
      ),
    }),
  };
}

const show = (subjects: string[], entities: unknown[]) =>
  renderWith(<SubjectsPanel subjects={subjects} />, makeApi(), [
    [catalogApiRef, catalogOf(entities)],
  ]);

describe('SubjectsPanel', () => {
  it('T-FE-SUB-1 shows nothing for a record with no subject', async () => {
    const { container } = await show([], []);
    expect(container).toBeEmptyDOMElement();
  });

  it('T-FE-SUB-2 names the subjects and lists each repository once, with its components and whether it is shared', async () => {
    const { container } = await show(
      ['system:default/billing', 'component:default/own'],
      [
        comp('ledger', 'url:https://github.com/acme/mono/tree/main/ledger'),
        comp(
          'invoicing',
          'url:https://github.com/acme/mono/tree/main/invoicing',
        ),
        comp('own', 'url:https://github.com/acme/own/tree/main/'),
        system('billing', [
          'component:default/ledger',
          'component:default/invoicing',
        ]),
      ],
    );
    expect(
      await screen.findByRole('heading', {
        name: 'What this decision is about',
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'billing' })).toHaveAttribute(
      'href',
      '/catalog/default/system/billing',
    );
    const table = await screen.findByRole('table', {
      name: 'Repositories behind this decision',
    });
    const rows = within(table)
      .getAllByRole('row')
      .slice(1)
      .map(r => r.textContent);
    expect(rows).toEqual([
      'github.com/acme/monoledger (ledger), invoicing (invoicing)Shared by 2 components: figures cover the whole repository',
      'github.com/acme/ownownThe whole repository',
    ]);
    expect(
      screen.getByRole('link', { name: 'github.com/acme/mono' }),
    ).toHaveAttribute('href', 'https://github.com/acme/mono');
    await expectNoA11yViolations(container);
  });

  it('T-FE-SUB-2 shows a local repository as text and one folder of a monorepo as shared', async () => {
    await show(
      ['component:default/a', 'component:default/b'],
      [
        comp('a', 'url:local://acme/payments-api/'),
        comp('b', 'url:https://github.com/acme/mono/tree/main/b'),
      ],
    );
    const table = await screen.findByRole('table', {
      name: 'Repositories behind this decision',
    });
    expect(within(table).getByText('acme/payments-api')).not.toHaveAttribute(
      'href',
    );
    expect(
      within(table).getByText(
        'Shared by 1 component: figures cover the whole repository',
      ),
    ).toBeInTheDocument();
  });

  it('T-FE-SUB-3 says which components have no repository, and when a named entity holds no component', async () => {
    await show(['component:default/legacy'], [comp('legacy')]);
    expect(
      await screen.findByText(/No repository found for legacy/),
    ).toBeInTheDocument();
  });

  it('T-FE-SUB-3 says when nothing named is or holds a component', async () => {
    await show(['system:default/empty'], [system('empty', [])]);
    expect(
      await screen.findByText(
        /None of the named entities is, or contains, a component/,
      ),
    ).toBeInTheDocument();
  });

  it('T-FE-SUB-4 caps what it lists at ten, with the rest counted', async () => {
    const comps = Array.from({ length: 12 }, (_, i) =>
      comp(`c${i}`, `url:https://github.com/acme/r${i}/tree/main/`),
    );
    const none = Array.from({ length: 12 }, (_, i) => comp(`n${i}`));
    const subjects = [...comps, ...none].map(
      c => `component:default/${c.metadata.name}`,
    );
    await show(subjects, [...comps, ...none]);
    expect(
      await screen.findByText('and 2 more repositories'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Named by the record:').closest('p'),
    ).toHaveTextContent(/and 14 more$/);
    expect(
      screen.getByText(/No repository found for .* and 2 more\./),
    ).toBeInTheDocument();
  });

  it('T-FE-SUB-5 reports a lookup that fails and a domain too large to look up in full', async () => {
    await renderWith(
      <SubjectsPanel subjects={['component:default/x']} />,
      makeApi(),
      [
        [
          catalogApiRef,
          {
            getEntitiesByRefs: async () =>
              Promise.reject(new Error('catalog down')),
          },
        ],
      ],
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not look up the repositories: catalog down',
    );
    const parts = Array.from(
      { length: 205 },
      (_, i) => `component:default/p${i}`,
    );
    await show(['system:default/huge'], [system('huge', parts)]);
    expect(
      await screen.findByText(
        /This decision covers 205 components. The first 200 were looked up./,
      ),
    ).toBeInTheDocument();
  });
});
