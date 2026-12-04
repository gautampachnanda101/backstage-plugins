import { entityPath } from './entityLink';

describe('entityPath', () => {
  it('maps an entity ref to the catalog page', () => {
    expect(entityPath('adr:default/payments-adr-0001')).toBe(
      '/catalog/default/adr/payments-adr-0001',
    );
    expect(entityPath('RFC:team-a/x')).toBe('/catalog/team-a/rfc/x');
  });
  it('falls back to the catalog index for a malformed ref', () => {
    expect(entityPath('nonsense')).toBe('/catalog');
  });
});
