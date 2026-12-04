import { utf8Length } from './limits';

describe('utf8Length', () => {
  it('T-COM-CFG-3 counts ASCII, 2-byte, 3-byte and surrogate-pair characters in bytes', () => {
    expect(utf8Length('abc')).toBe(3);
    expect(utf8Length('é')).toBe(2);
    expect(utf8Length('€')).toBe(3);
    expect(utf8Length('日本語')).toBe(9);
    expect(utf8Length('🙂')).toBe(4);
    expect(utf8Length('a🙂é€')).toBe(1 + 4 + 2 + 3);
    expect(utf8Length('')).toBe(0);
  });
});
