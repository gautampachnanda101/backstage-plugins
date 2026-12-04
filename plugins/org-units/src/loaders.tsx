export const loadOrgUnitsPage = () =>
  import('./components/OrgUnitsPage').then(m => <m.OrgUnitsPage />);
