import { Fragment } from 'react';
import {
  Sidebar,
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
] as const;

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
    </Sidebar>
  );
}
