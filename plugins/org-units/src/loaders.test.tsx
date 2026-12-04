import { loadOrgUnitsPage } from './loaders';
import { OrgUnitsPage } from './components/OrgUnitsPage';

describe('loaders', () => {
  it('lazily loads the organisations page', async () => {
    expect((await loadOrgUnitsPage()).type).toBe(OrgUnitsPage);
  });
});
