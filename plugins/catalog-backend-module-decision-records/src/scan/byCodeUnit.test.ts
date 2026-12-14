import { byCodeUnit } from './byCodeUnit';

describe('byCodeUnit', () => {
  it('orders strings exactly as the default sort does, and says so', () => {
    const words = ['b', 'B', 'a', 'é', 'z', 'a', '10', '9'];
    expect([...words].sort(byCodeUnit)).toEqual([...words].sort());
  });

  it('returns negative, positive and zero', () => {
    expect(byCodeUnit('a', 'b')).toBeLessThan(0);
    expect(byCodeUnit('b', 'a')).toBeGreaterThan(0);
    expect(byCodeUnit('a', 'a')).toBe(0);
  });
});
