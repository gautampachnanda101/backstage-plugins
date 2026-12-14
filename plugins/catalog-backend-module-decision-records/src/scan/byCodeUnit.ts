/**
 * Orders strings by UTF-16 code unit, which is what `Array.prototype.sort` does without a comparator. It is spelled out
 * where the order must be the same on every machine (hashes, stored refs, ISO dates), and it is not locale dependent.
 */
export const byCodeUnit = (a: string, b: string): number => {
  if (a < b) return -1;
  return a > b ? 1 : 0;
};
