/** @public */
export const RELATION_DECISION_FOR = 'decisionFor';
/** @public */
export const RELATION_HAS_DECISION = 'hasDecision';
/** @public */
export const RELATION_SUPERSEDES = 'supersedes';
/** @public */
export const RELATION_SUPERSEDED_BY = 'supersededBy';
/** @public */
export const RELATION_RELATES_TO = 'relatesTo';
/** @public */
export const RELATION_IMPLEMENTS = 'implements';
/** @public */
export const RELATION_IMPLEMENTED_BY = 'implementedBy';
/** @public */
export const RELATION_PART_OF_ORG = 'partOfOrg';
/** @public */
export const RELATION_HAS_RECORD = 'hasRecord';

/** Relation pairs for the catalog graph. Ownership uses the standard catalog-model relations. @public */
export const DECISION_RELATION_PAIRS: ReadonlyArray<[string, string]> = [
  [RELATION_DECISION_FOR, RELATION_HAS_DECISION],
  [RELATION_SUPERSEDES, RELATION_SUPERSEDED_BY],
  [RELATION_RELATES_TO, RELATION_RELATES_TO],
  [RELATION_IMPLEMENTS, RELATION_IMPLEMENTED_BY],
  [RELATION_PART_OF_ORG, RELATION_HAS_RECORD],
];
