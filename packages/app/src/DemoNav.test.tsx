import { SidebarPinStateContext } from '@backstage/core-components';
import { renderInTestApp } from '@backstage/test-utils';
import { fireEvent, screen } from '@testing-library/react';
import { DemoNav } from './DemoNav';

const item = (title: string, href: string) => ({
  title,
  href,
  icon: <svg aria-hidden="true" />,
  node: {} as never,
  routeRef: {} as never,
});

const navItems = (decisions = true, catalog = true) => {
  const taken = new Set<string>();
  return {
    take: (id: string) => {
      taken.add(id);
      return decisions && id === 'page:decision-records'
        ? item('Decisions', '/decisions')
        : undefined;
    },
    rest: () => [
      ...(catalog ? [item('Catalog', '/catalog')] : []),
      item('Docs', '/docs'),
    ],
    clone: () => navItems(decisions, catalog),
    withComponent: () => ({ take: () => null, rest: () => [] }),
  };
};

describe('DemoNav', () => {
  it('T-FE-NAV-5 puts Decisions in the sidebar with a submenu of its sub-pages, next to the other items', async () => {
    await renderInTestApp(<DemoNav navItems={navItems()} />);
    expect(screen.getByRole('link', { name: 'Catalog' })).toHaveAttribute(
      'href',
      '/catalog',
    );
    expect(screen.getByRole('link', { name: 'Docs' })).toBeInTheDocument();
    fireEvent.mouseEnter(screen.getByRole('link', { name: 'Decisions' }));
    const expected: Array<[string, string]> = [
      ['Explore', '/decisions/explore'],
      ['Dashboard', '/decisions/dashboard'],
      ['Health', '/decisions/health'],
      ['Adoption', '/decisions/adoption'],
      ['Engagement', '/decisions/engagement'],
      ['Quality', '/decisions/quality'],
      ['Repository insights', '/decisions/repositories'],
      ['Search', '/search?types%5B0%5D=software-catalog'],
    ];
    for (const [name, href] of expected) {
      expect(await screen.findByRole('link', { name })).toHaveAttribute(
        'href',
        href,
      );
    }
  });

  it('shows only the other items when the decisions plugin is not installed', async () => {
    await renderInTestApp(<DemoNav navItems={navItems(false)} />);
    expect(screen.getByRole('link', { name: 'Catalog' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Decisions' })).toBeNull();
  });

  it('puts Decisions last when there is no catalog item to place it after', async () => {
    await renderInTestApp(<DemoNav navItems={navItems(true, false)} />);
    expect(screen.getByRole('link', { name: 'Decisions' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Catalog' })).toBeNull();
  });
  it('T-FE-NAV-6 gives the one menu button of the phone-width navigation a name, so a screen reader can tell what it opens', async () => {
    await renderInTestApp(
      <SidebarPinStateContext.Provider
        value={{
          isPinned: false,
          isMobile: true,
          toggleSidebarPinState: () => {},
        }}
      >
        <DemoNav navItems={navItems()} />
      </SidebarPinStateContext.Provider>,
    );
    expect(screen.getByRole('button', { name: 'Menu' })).toBeInTheDocument();
  });
});
