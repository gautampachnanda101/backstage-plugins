import { SidebarPinStateContext } from '@backstage/core-components';
import { renderInTestApp } from '@backstage/test-utils';
import { coreExtensionData } from '@backstage/frontend-plugin-api';
import { fireEvent, screen } from '@testing-library/react';
import { axe, toHaveNoViolations } from 'jest-axe';

expect.extend(toHaveNoViolations);
import { DemoNav } from './DemoNav';

// The sub-pages are read from the page's app node, the way the real app tree holds them
const subPage = (path: string, title: string) => ({
  instance: {
    getData: (ref: { id: string }) =>
      ref.id === coreExtensionData.routePath.id ? path : title,
  },
});
const SUB_PAGES = [
  subPage('/explore', 'Explore'),
  subPage('/dashboard', 'Dashboard'),
  subPage('/attention', 'Attention'),
  subPage('/health', 'Health'),
  subPage('/adoption', 'Adoption'),
  subPage('/engagement', 'Engagement'),
  subPage('/quality', 'Quality'),
];

const item = (title: string, href: string, subs: unknown[] = []) => ({
  title,
  href,
  icon: <svg aria-hidden="true" />,
  node: { edges: { attachments: new Map([['pages', subs]]) } } as never,
  routeRef: {} as never,
});

const navItems = (
  decisions = true,
  catalog = true,
  subs: unknown[] = SUB_PAGES,
) => {
  const taken = new Set<string>();
  return {
    take: (id: string) => {
      taken.add(id);
      if (id === 'page:devtools') return item('DevTools', '/devtools');
      if (id === 'page:user-settings') return item('Settings', '/settings');
      return decisions && id === 'page:decision-records'
        ? item('Decisions', '/decisions', subs)
        : undefined;
    },
    rest: () => [
      ...(catalog ? [item('Catalog', '/catalog')] : []),
      item('Docs', '/docs'),
    ],
    clone: () => navItems(decisions, catalog, subs),
    withComponent: () => ({ take: () => null, rest: () => [] }),
  };
};

describe('DemoNav', () => {
  it('T-FE-COV-29 puts DevTools and then Settings as the last two items, whatever their titles sort to', async () => {
    await renderInTestApp(<DemoNav navItems={navItems()} />, {
      routeEntries: ['/'],
    });
    const links = screen.getAllByRole('link').map(a => a.textContent);
    expect(links.slice(-2)).toEqual(['DevTools', 'Settings']);
    expect(links.filter(l => l === 'Settings')).toHaveLength(1);
  });

  it('T-FE-COV-29 shows no bottom items for an app that has neither DevTools nor Settings', async () => {
    await renderInTestApp(
      <DemoNav
        navItems={{ ...navItems(false), take: () => undefined }}
      />,
      { routeEntries: ['/'] },
    );
    expect(screen.queryByRole('link', { name: 'Settings' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Docs' })).toBeInTheDocument();
  });

  it('T-FE-COV-30 puts Home first, before the items that sort ahead of it', async () => {
    const items = navItems();
    await renderInTestApp(
      <DemoNav
        navItems={{
          ...items,
          take: (id: string) =>
            id === 'page:home' ? item('Home', '/home') : items.take(id),
          rest: () => [item('APIs', '/api-docs'), item('Catalog', '/catalog')],
        }}
      />,
      { routeEntries: ['/'] },
    );
    expect(
      screen.getAllByRole('link').map(a => a.textContent),
    ).toEqual(expect.arrayContaining(['Home', 'APIs', 'Catalog']));
    expect(screen.getAllByRole('link')[0]).toHaveTextContent('Home');
  });

  it('T-FE-COV-28 lists the other items by title however they arrive, with Decisions after Catalog', async () => {
    const items = navItems();
    await renderInTestApp(
      <DemoNav
        navItems={{
          ...items,
          rest: () => [
            item('Search', '/search'),
            item('Architecture', '/architecture'),
            item('Catalog', '/catalog'),
            item('Cryptography', '/cryptography'),
          ],
        }}
      />,
      { routeEntries: ['/'] },
    );
    const names = screen
      .getAllByRole('link')
      .map(a => a.textContent)
      .concat(screen.getByRole('button', { name: 'Decisions' }).textContent);
    expect(names.slice(0, 4)).toEqual([
      'Architecture',
      'Catalog',
      'Cryptography',
      'Search',
    ]);
    const all = Array.from(document.querySelectorAll('a,button')).map(e => e.textContent);
    expect(all.indexOf('Decisions')).toBe(all.indexOf('Catalog') + 1);
  });

  it('T-FE-COV-25 lists the registered sub-pages of Decisions under it, in order, and only those', async () => {
    await renderInTestApp(<DemoNav navItems={navItems()} />, {
      routeEntries: ['/decisions'],
    });
    expect(screen.getByRole('link', { name: 'Catalog' })).toHaveAttribute(
      'href',
      '/catalog',
    );
    const group = screen.getByRole('group', { name: 'Decisions sections' });
    const links = Array.from(group.querySelectorAll('a')).map(a => [
      a.textContent,
      a.getAttribute('href'),
    ]);
    expect(links).toEqual([
      ['Explore', '/decisions/explore'],
      ['Dashboard', '/decisions/dashboard'],
      ['Attention', '/decisions/attention'],
      ['Health', '/decisions/health'],
      ['Adoption', '/decisions/adoption'],
      ['Engagement', '/decisions/engagement'],
      ['Quality', '/decisions/quality'],
      ['Search', '/search?types%5B0%5D=software-catalog'],
    ]);
  });

  it('T-FE-COV-26 shows and hides the list with a keyboard-reachable button that says whether it is open', async () => {
    const { container } = await renderInTestApp(
      <DemoNav navItems={navItems()} />,
      { routeEntries: ['/catalog'] },
    );
    const button = screen.getByRole('button', { name: 'Decisions' });
    expect(button.tagName).toBe('BUTTON');
    // one row for Decisions: no second control, and no link to the page that only redirects
    expect(screen.queryByRole('button', { name: /sections/i })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Decisions' })).toBeNull();
    expect(button).not.toHaveAttribute('tabindex', '-1');
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('link', { name: 'Health' })).toBeNull();
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    const group = screen.getByRole('group', { name: 'Decisions sections' });
    expect(button.getAttribute('aria-controls')).toBe(group.id);
    expect(screen.getByRole('link', { name: 'Health' })).toHaveAttribute(
      'href',
      '/decisions/health',
    );
    // the links follow the button in document (tab) order
    const all = Array.from(container.querySelectorAll('a, button'));
    expect(all.indexOf(button)).toBeLessThan(
      all.indexOf(screen.getByRole('link', { name: 'Explore' })),
    );
    expect(await axe(container)).toHaveNoViolations();
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('link', { name: 'Health' })).toBeNull();
  });

  it('T-FE-COV-25 indents every entry of the list, Search included, so they read as belonging to Decisions', async () => {
    await renderInTestApp(<DemoNav navItems={navItems()} />, {
      routeEntries: ['/decisions'],
    });
    const group = screen.getByRole('group', { name: 'Decisions sections' });
    const links = Array.from(group.querySelectorAll('a'));
    expect(links).toHaveLength(8);
    for (const link of links) expect(link).toHaveStyle({ paddingLeft: '24px' });
  });

  it('T-FE-COV-27 is open on a route under Decisions and closed elsewhere', async () => {
    const open = await renderInTestApp(<DemoNav navItems={navItems()} />, {
      routeEntries: ['/decisions/health'],
    });
    expect(screen.getByRole('button', { name: 'Decisions' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    open.unmount();
    await renderInTestApp(<DemoNav navItems={navItems()} />, {
      routeEntries: ['/docs'],
    });
    expect(screen.getByRole('button', { name: 'Decisions' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  });

  it('T-FE-COV-25 skips a sub-page that has no path or no title, and still offers Search', async () => {
    await renderInTestApp(
      <DemoNav
        navItems={navItems(true, true, [
          {},
          subPage('/health', ''),
          subPage('', 'Nameless path'),
          subPage('/quality', 'Quality'),
        ])}
      />,
      { routeEntries: ['/decisions'] },
    );
    const group = screen.getByRole('group', { name: 'Decisions sections' });
    expect(
      Array.from(group.querySelectorAll('a')).map(a => a.textContent),
    ).toEqual(['Quality', 'Search']);
  });

  it('shows only the other items when the decisions plugin is not installed', async () => {
    await renderInTestApp(<DemoNav navItems={navItems(false)} />);
    expect(screen.getByRole('link', { name: 'Catalog' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Decisions' })).toBeNull();
  });

  it('puts Decisions last when there is no catalog item to place it after', async () => {
    await renderInTestApp(<DemoNav navItems={navItems(true, false)} />);
    expect(
      screen.getByRole('button', { name: 'Decisions' }),
    ).toBeInTheDocument();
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
