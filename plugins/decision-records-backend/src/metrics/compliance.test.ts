import type {
  DecisionRecordEntity,
  DecisionRecordSpec,
} from '@gpachnanda/plugin-decision-records-common';
import { ActionCatalogue } from './actions';
import {
  complianceFromConfig,
  complianceReport,
  DEFAULT_COMPLIANCE,
} from './compliance';

function rec(
  name: string,
  completeness: number,
  over: Partial<DecisionRecordSpec> = {},
  repo = 'acme/repo',
): DecisionRecordEntity {
  return {
    apiVersion: 'decisions.backstage.io/v1alpha1',
    kind: 'ADR',
    metadata: {
      name,
      title: `Title ${name}`,
      annotations: {
        'decisions.backstage.io/repo': repo,
        'backstage.io/view-url': `https://github.com/${repo}/blob/main/${name}.md`,
      },
    },
    spec: {
      status: 'accepted',
      statusCategory: 'accepted',
      lifecycle: 'l',
      template: 'madr',
      completeness,
      diagrams: [],
      scope: 's',
      location: 'central',
      ...over,
    },
  };
}
const missing = (s: string) => ({
  code: 'MISSING_REQUIRED_SECTION',
  message: `required section "${s}" is missing or too short`,
});

const records = [
  rec('r79', 0.79),
  rec('r80', 0.8),
  rec('blocked', 1, {
    warnings: [{ code: 'NO_STATUS', message: 'no status' }],
  }),
  rec(
    'gaps',
    0.5,
    {
      template: 'nygard',
      warnings: [missing('Options'), missing('Consequences')],
    },
    'acme/other',
  ),
  rec('fine', 1, { warnings: [{ code: 'NAME_MISMATCH', message: 'x' }] }),
];
const run = (opts = {}, cfg = DEFAULT_COMPLIANCE) =>
  complianceReport(records, cfg, new ActionCatalogue(), opts);

describe('complianceReport', () => {
  it('T-MET-CMP-1 calls a record at 79% non-compliant, one at 80% compliant, and one with a blocking finding non-compliant even at 100%', () => {
    expect(run().items.map(i => i.ref)).toEqual([
      'adr:default/gaps',
      'adr:default/r79',
      'adr:default/blocked',
    ]);
  });

  it('T-MET-CMP-1 uses the configured threshold and blocking list', () => {
    const cfg = { minCompleteness: 50, blockingFindings: ['NAME_MISMATCH'] };
    expect(run({}, cfg).items.map(i => i.ref)).toEqual(['adr:default/fine']);
  });

  it('T-MET-CMP-2 summarises compliance overall and per template, with the share as a whole percent', () => {
    expect(run().summary).toEqual({
      total: 5,
      compliant: 2,
      compliance: 40,
      byTemplate: [
        { template: 'madr', total: 4, compliant: 2, compliance: 50 },
        { template: 'nygard', total: 1, compliant: 0, compliance: 0 },
      ],
    });
  });

  it('T-MET-CMP-2 has no percentage when there are no records', () => {
    const r = complianceReport(
      [],
      DEFAULT_COMPLIANCE,
      new ActionCatalogue(),
      {},
    );
    expect(r.summary).toEqual({
      total: 0,
      compliant: 0,
      compliance: null,
      byTemplate: [],
    });
    expect(r.items).toEqual([]);
  });

  it('T-MET-CMP-2 filters by repository and template, and describes each record', () => {
    const other = run({ repo: 'acme/other' });
    expect(other.summary.total).toBe(1);
    expect(other.items[0]).toEqual({
      ref: 'adr:default/gaps',
      title: 'Title gaps',
      repo: 'acme/other',
      template: 'nygard',
      completeness: 50,
      missingSections: ['Options', 'Consequences'],
      findings: ['MISSING_REQUIRED_SECTION'],
      fileUrl: 'https://github.com/acme/other/blob/main/gaps.md',
      actions: [expect.objectContaining({ code: 'MISSING_REQUIRED_SECTION' })],
    });
    expect(run({ template: 'nygard' }).items).toHaveLength(1);
    expect(run({ template: 'none' }).summary.total).toBe(0);
  });

  it('T-MET-CMP-3 names the exact missing sections in the action, and links to the file', () => {
    const [gaps] = run().items;
    expect(gaps.actions[0]).toEqual({
      code: 'MISSING_REQUIRED_SECTION',
      label: 'Add the missing sections',
      detail:
        'Add "Options" and "Consequences" and describe each in a sentence or more.',
      link: 'https://github.com/acme/other/blob/main/gaps.md',
    });
  });

  it('T-MET-CMP-3 gives a blocking finding its own action, and a low score with no finding a generic one', () => {
    const items = run().items;
    const blocked = items.find(i => i.ref.endsWith('/blocked'))!;
    expect(blocked.actions.map(a => a.code)).toEqual(['NO_STATUS']);
    const low = items.find(i => i.ref.endsWith('/r79'))!;
    expect(low.actions).toEqual([
      expect.objectContaining({
        code: 'LOW_COMPLETENESS',
        label: 'Complete the record',
        detail: 'It is 79% complete; its template asks for 80%.',
      }),
    ]);
  });

  it('T-MET-CMP-3 works without a file address or a repository', () => {
    const bare = rec('bare', 0.1);
    delete bare.metadata.annotations;
    const [item] = complianceReport(
      [bare],
      DEFAULT_COMPLIANCE,
      new ActionCatalogue(),
      {},
    ).items;
    expect(item).not.toHaveProperty('fileUrl');
    expect(item).not.toHaveProperty('repo');
    expect(item.actions[0]).not.toHaveProperty('link');
  });
});

describe('complianceReport edge cases', () => {
  it('T-MET-CMP-2 falls back to the whole message for a section it cannot find in quotes, to the name for a missing title, and orders equal scores by reference', () => {
    const odd = (name: string) =>
      rec(name, 0.4, {
        warnings: [
          { code: 'MISSING_REQUIRED_SECTION', message: 'a section is missing' },
        ],
      });
    const second = odd('b-second');
    const first = odd('a-first');
    delete first.metadata.title;
    const { items } = complianceReport(
      [second, first],
      DEFAULT_COMPLIANCE,
      new ActionCatalogue(),
      {},
    );
    expect(items.map(i => i.ref)).toEqual([
      'adr:default/a-first',
      'adr:default/b-second',
    ]);
    expect(items[0].title).toBe('a-first');
    expect(items[0].missingSections).toEqual(['a section is missing']);
  });
});

describe('complianceFromConfig', () => {
  it('T-MET-CMP-1 defaults to 80 and the five blocking findings, and rejects bad values naming the key', () => {
    expect(complianceFromConfig(undefined)).toEqual(DEFAULT_COMPLIANCE);
    expect(DEFAULT_COMPLIANCE.minCompleteness).toBe(80);
    expect(DEFAULT_COMPLIANCE.blockingFindings).toEqual([
      'MISSING_REQUIRED_SECTION',
      'NO_STATUS',
      'UNKNOWN_STATUS',
      'NO_TITLE',
      'NO_NUMBER',
    ]);
    expect(complianceFromConfig({ minCompleteness: 60 })).toEqual({
      ...DEFAULT_COMPLIANCE,
      minCompleteness: 60,
    });
    expect(() => complianceFromConfig({ minCompleteness: 101 })).toThrow(
      /metrics\.compliance/,
    );
    expect(() => complianceFromConfig({ blockingFindings: 'x' })).toThrow(
      /metrics\.compliance/,
    );
  });
});
