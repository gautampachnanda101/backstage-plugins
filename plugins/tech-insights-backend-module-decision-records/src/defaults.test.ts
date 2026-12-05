import { readFileSync } from 'fs';
import { resolve } from 'path';
import { parse } from 'yaml';
import { createDecisionFactRetriever } from './factRetriever';

const root = resolve(__dirname, '..');
const defaults = parse(readFileSync(resolve(root, 'defaults.yaml'), 'utf8'));
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
const retriever = createDecisionFactRetriever({ staleProposalDays: 30 });
const checks = defaults.techInsights.factChecker.checks as Record<
  string,
  {
    type: string;
    name: string;
    description: string;
    factIds: string[];
    filter: { kind: string[] };
    rule: { conditions: { all: { fact: string; operator: string }[] } };
  }
>;

describe('defaults.yaml', () => {
  // T-TI-DEF-1
  it('schedules the retriever with a cadence, an initial delay and a time to live, and ships in the package', () => {
    const r = defaults.techInsights.factRetrievers.decisionRecordsFactRetriever;
    expect(r.cadence).toMatch(/\S+ \S+ \S+ \S+ \S+/);
    expect(r.initialDelay).toEqual({ minutes: 2 });
    expect(r.lifecycle).toEqual({ timeToLive: { weeks: 2 } });
    expect(pkg.files).toContain('defaults.yaml');
  });

  // T-TI-DEF-2
  it('defines exactly the default checks, on the decision retriever and its declared facts only', () => {
    expect(Object.keys(checks).sort()).toEqual([
      'decisionHasOwnerCheck',
      'decisionHasRequiredLinksCheck',
      'decisionIsCompleteCheck',
      'decisionNotStaleCheck',
      'decisionReviewNotOverdueCheck',
      'decisionReviewedBeforeMergeCheck',
    ]);
    const declared = Object.keys(retriever.schema);
    for (const [key, c] of Object.entries(checks)) {
      expect({ key, type: c.type }).toEqual({ key, type: 'json-rules-engine' });
      expect(c.factIds).toEqual(['decisionRecordsFactRetriever']);
      expect(c.filter).toEqual({ kind: ['adr', 'rfc'] });
      expect(c.name.length).toBeGreaterThan(5);
      expect(c.description.length).toBeGreaterThan(10);
      for (const cond of c.rule.conditions.all) {
        expect(declared).toContain(cond.fact);
      }
    }
  });

  it('checks the thresholds the spec names', () => {
    const only = (k: string) => checks[k].rule.conditions.all;
    expect(only('decisionIsCompleteCheck')).toEqual([
      {
        fact: 'completenessPercent',
        operator: 'greaterThanInclusive',
        value: 80,
      },
    ]);
    expect(only('decisionNotStaleCheck')).toEqual([
      { fact: 'isStaleOpen', operator: 'equal', value: false },
    ]);
  });
});
