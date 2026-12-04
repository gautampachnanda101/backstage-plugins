import type { ParsedRecord } from '@backstage-community/plugin-decision-records-common';

/** A small LRU cache: a record is parsed at most once per content hash (CAT-SCAN-4). @public */
export interface ParseCache<T = ParsedRecord> {
  get(key: string): T | undefined;
  set(key: string, value: T): void;
  size(): number;
}

/** @public */
export function createParseCache<T = ParsedRecord>(
  maxEntries = 5000,
): ParseCache<T> {
  const map = new Map<string, T>();
  return {
    get(key) {
      if (!map.has(key)) return undefined;
      const value = map.get(key) as T;
      map.delete(key);
      map.set(key, value);
      return value;
    },
    set(key, value) {
      map.delete(key);
      map.set(key, value);
      if (map.size > maxEntries) {
        map.delete(map.keys().next().value as string);
      }
    },
    size: () => map.size,
  };
}
