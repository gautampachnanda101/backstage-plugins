import { RELATION_OWNED_BY } from '@backstage/catalog-model';
import * as r from './relations';

describe('relations', () => {
  it('T-COM-REL-1 DECISION_RELATION_PAIRS contains every relation constant exactly once', () => {
    const consts = Object.entries(r)
      .filter(([k]) => k.startsWith('RELATION_'))
      .map(([, v]) => v as string);
    const inPairs = r.DECISION_RELATION_PAIRS.flat();
    for (const c of consts) {
      expect(inPairs).toContain(c);
    }
    expect(r.DECISION_RELATION_PAIRS).toEqual([
      ['decisionFor', 'hasDecision'],
      ['supersedes', 'supersededBy'],
      ['relatesTo', 'relatesTo'],
      ['implements', 'implementedBy'],
      ['partOfOrg', 'hasRecord'],
    ]);
  });

  it('T-COM-REL-2 does not redefine ownership relations', () => {
    expect(Object.values(r)).not.toContain(RELATION_OWNED_BY);
  });
});
