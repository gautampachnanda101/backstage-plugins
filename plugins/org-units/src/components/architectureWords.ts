/** Every state of an export in words, so the list never relies on colour (TOPO-ORG-1, ADR017). A list reads no source file, so an export that is found is not said to be current. */
export const STATE_WORDS: Record<string, string> = {
  ok: 'Export found',
  'no-export': 'No export found',
  ambiguous: 'Two workspaces share this id',
  unsupported: 'Unsupported export version',
  invalid: 'Export cannot be read',
  'no-uuid': 'No workspace id',
  'no-source': 'No source location',
  error: 'Could not be read',
};

/** The most groups asked about for one unit: the topologue backend refuses more (TOPO-API-2). */
export const MAX_GROUPS = 50;

/** The most units that ask for their workspaces on one page: each asks once (ADR011). */
export const MAX_UNITS = 50;
