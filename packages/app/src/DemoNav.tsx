import { Fragment } from 'react';
import {
  Sidebar,
  SidebarGroup,
  SidebarItem,
  SidebarSubmenu,
  SidebarSubmenuItem,
} from '@backstage/core-components';
import type { NavContentComponentProps } from '@backstage/plugin-app-react';

const DECISIONS_PAGE = 'page:decision-records';
// The sub-pages of the decisions page, in the order of its tabs.
const DECISION_SUBPAGES = [
  ['Explore', 'explore'],
  ['Dashboard', 'dashboard'],
  ['Health', 'health'],
  ['Adoption', 'adoption'],
  ['Engagement', 'engagement'],
  ['Quality', 'quality'],
  ['Repository insights', 'repositories'],
] as const;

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

/**
 * The demo app's sidebar. Backstage builds a flat sidebar by itself; a submenu is the app's choice, so it lives here
 * and not in the plugin. Decisions gets a submenu that mirrors its sub-page tabs; everything else is left as found.
 */
export function DemoNav({ navItems }: NavContentComponentProps) {
  const decisions = navItems.take(DECISIONS_PAGE);
  const others = navItems.rest();
  const decisionsItem = decisions && (
    <SidebarItem
      to={decisions.href}
      icon={() => decisions.icon}
      text={decisions.title}
    >
      <SidebarSubmenu title={decisions.title}>
        {DECISION_SUBPAGES.map(([title, path]) => (
          <SidebarSubmenuItem
            key={path}
            title={title}
            to={`${decisions.href}/${path}`}
          />
        ))}
        <SidebarSubmenuItem title="Search" to={SEARCH_DECISIONS} />
      </SidebarSubmenu>
    </SidebarItem>
  );
  const afterCatalog = others.some(i => i.href === '/catalog');
  return (
    <Sidebar>
      <SidebarGroup label="Menu" icon={MENU_ICON}>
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
      </SidebarGroup>
    </Sidebar>
  );
}
