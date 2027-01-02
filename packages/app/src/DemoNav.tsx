import { Fragment, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  Sidebar,
  SidebarGroup,
  SidebarItem,
  SidebarSpace,
} from '@backstage/core-components';
import type { NavContentComponentProps } from '@backstage/plugin-app-react';
import { coreExtensionData } from '@backstage/frontend-plugin-api';

const DECISIONS_PAGE = 'page:decision-records';
// The first item, as in Backstage's own sidebar (FE-EXT-10).
const HOME_PAGE = 'page:home';
// The last two items, in this order: Backstage's own sidebar puts the tools of the app at the bottom (FE-EXT-9).
const BOTTOM_PAGES = ['page:devtools', 'page:user-settings'];
// The icon of the one button the phone-width navigation shows; the group needs a label so that button has a name.
const MENU_ICON = (
  <svg
    viewBox="0 0 24 24"
    width="24"
    height="24"
    aria-hidden="true"
    fill="currentColor"
  >
    <path d="M3 18h18v-2H3v2zm0-5h18v-2H3v2zm0-7v2h18V6H3z" />
  </svg>
);

// Backstage's own search page, on the catalog results, which is where ADRs and RFCs are indexed.
const SEARCH_DECISIONS = '/search?types%5B0%5D=software-catalog';
const SECTIONS_ID = 'decisions-sections';
// the sub-pages sit one step in from the items of the sidebar, so they read as belonging to Decisions
const INDENT = { paddingLeft: 24 } as const;

const dot = (
  <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
    <circle cx="12" cy="12" r="3" fill="currentColor" />
  </svg>
);
const chevron = (open: boolean) => (
  <svg
    viewBox="0 0 24 24"
    width="24"
    height="24"
    aria-hidden="true"
    fill="currentColor"
  >
    <path d={open ? 'M7 14l5-5 5 5z' : 'M7 10l5 5 5-5z'} />
  </svg>
);

/**
 * The demo app's sidebar. Backstage builds a flat sidebar by itself, and its `SidebarItem` opens a submenu on mouse and
 * touch only (FE-EXT-5, FE-EXT-6). So Decisions gets a disclosure: a button that shows the sub-pages the plugin has
 * registered (read from the page's app node, never listed here) as links that follow it in the tab order.
 */
export function DemoNav({ navItems }: NavContentComponentProps) {
  const decisions = navItems.take(DECISIONS_PAGE);
  const home = navItems.take(HOME_PAGE);
  // Sorted by title, as Backstage's own `rest({ sortBy: 'title' })` does (FE-EXT-8): without it the order is the one in
  // which the packages were discovered, so a new plugin lands wherever it happens to fall.
  const bottom = BOTTOM_PAGES.flatMap(id => navItems.take(id) ?? []);
  const others = [...navItems.rest()].sort((a, b) =>
    a.title.localeCompare(b.title),
  );
  const { pathname } = useLocation();
  const onDecisions =
    !!decisions &&
    (pathname === decisions.href || pathname.startsWith(`${decisions.href}/`));
  const [toggled, setToggled] = useState<boolean>();
  const open = toggled ?? onDecisions;
  // SidebarItem passes only onClick and className to its button (and its type has no ref), so the state is set on the button inside a wrapper
  const toggle = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const button = toggle.current?.querySelector('button');
    button?.setAttribute('aria-expanded', String(open));
    button?.setAttribute('aria-controls', SECTIONS_ID);
  });
  const subPages = (
    decisions?.node.edges.attachments.get('pages') ?? []
  ).flatMap(sub => {
    const path = sub.instance?.getData(coreExtensionData.routePath);
    const title = sub.instance?.getData(coreExtensionData.title);
    return path && title
      ? [{ title, to: `${decisions!.href}/${path.replace(/^\//, '')}` }]
      : [];
  });
  const decisionsItem = decisions && (
    <>
      <div ref={toggle}>
        <SidebarItem
          icon={() => decisions.icon}
          text={decisions.title}
          onClick={() => setToggled(!open)}
        >
          {chevron(open)}
        </SidebarItem>
      </div>
      {open && (
        <div
          id={SECTIONS_ID}
          role="group"
          aria-label={`${decisions.title} sections`}
        >
          {subPages.map(sub => (
            <SidebarItem
              key={sub.to}
              to={sub.to}
              icon={() => dot}
              text={sub.title}
              style={INDENT}
            />
          ))}
          <SidebarItem
            to={SEARCH_DECISIONS}
            icon={() => dot}
            text="Search"
            style={INDENT}
          />
        </div>
      )}
    </>
  );
  const afterCatalog = others.some(i => i.href === '/catalog');
  return (
    <Sidebar>
      <SidebarGroup label="Menu" icon={MENU_ICON}>
        {home && (
          <SidebarItem to={home.href} icon={() => home.icon} text={home.title} />
        )}
        {others.map(item => (
          <Fragment key={item.href}>
            <SidebarItem
              to={item.href}
              icon={() => item.icon}
              text={item.title}
            />
            {item.href === '/catalog' && decisionsItem}
          </Fragment>
        ))}
        {!afterCatalog && decisionsItem}
        <SidebarSpace />
        {bottom.map(item => (
          <SidebarItem
            key={item.href}
            to={item.href}
            icon={() => item.icon}
            text={item.title}
          />
        ))}
      </SidebarGroup>
    </Sidebar>
  );
}
