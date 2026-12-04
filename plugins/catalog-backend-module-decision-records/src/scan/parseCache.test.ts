import { createParseCache } from './parseCache';

describe('createParseCache', () => {
  it('T-CAT-SCAN-4 stores and returns values', () => {
    const c = createParseCache<number>(2);
    c.set('a', 1);
    expect(c.get('a')).toBe(1);
    expect(c.get('zzz')).toBeUndefined();
  });

  it('T-CAT-SCAN-4 evicts the least recently used entry beyond its capacity', () => {
    const c = createParseCache<number>(2);
    c.set('a', 1);
    c.set('b', 2);
    c.get('a'); // a is now most recent
    c.set('c', 3);
    expect(c.get('b')).toBeUndefined();
    expect(c.get('a')).toBe(1);
    expect(c.get('c')).toBe(3);
  });

  it('T-CAT-SCAN-4 defaults to a capacity of 5000 entries', () => {
    const c = createParseCache<number>();
    for (let i = 0; i < 5001; i++) c.set(`k${i}`, i);
    expect(c.size()).toBe(5000);
    expect(c.get('k0')).toBeUndefined();
  });

  it('T-CAT-SCAN-4 overwriting a key does not grow the cache', () => {
    const c = createParseCache<number>(1);
    c.set('a', 1);
    c.set('a', 2);
    expect(c.get('a')).toBe(2);
    expect(c.size()).toBe(1);
  });
});
