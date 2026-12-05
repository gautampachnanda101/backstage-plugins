import { InputError } from '@backstage/errors';
import type { DecisionRecordEntity } from '@gpachnanda/plugin-decision-records-common';
import { z } from 'zod';
import type { Action, ActionCatalogue } from './actions';

/** `decisionRecords.metrics.compliance` (MET-CMP-1). */
export interface ComplianceConfig {
  /** completeness against the record's template, as a whole percent */
  minCompleteness: number;
  /** finding codes that make a record non-compliant whatever its completeness */
  blockingFindings: string[];
}

export const DEFAULT_COMPLIANCE: ComplianceConfig = {
  minCompleteness: 80,
  blockingFindings: [
    'MISSING_REQUIRED_SECTION',
    'NO_STATUS',
    'UNKNOWN_STATUS',
    'NO_TITLE',
    'NO_NUMBER',
  ],
};

const schema = z
  .object({
    minCompleteness: z.number().min(0).max(100).optional(),
    blockingFindings: z.array(z.string()).optional(),
  })
  .strict();

/** Validates `decisionRecords.metrics.compliance`, filling in the defaults. */
export function complianceFromConfig(raw: unknown): ComplianceConfig {
  if (raw === undefined) return DEFAULT_COMPLIANCE;
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new InputError(
      `decisionRecords.metrics.compliance is not valid: ${parsed.error.issues[0].message}`,
    );
  }
  return { ...DEFAULT_COMPLIANCE, ...parsed.data };
}

export interface NonCompliantRecord {
  ref: string;
  title: string;
  repo?: string;
  template: string;
  completeness: number;
  missingSections: string[];
  findings: string[];
  fileUrl?: string;
  actions: Action[];
}

export interface ComplianceReport {
  summary: {
    total: number;
    compliant: number;
    compliance: number | null;
    byTemplate: Array<{
      template: string;
      total: number;
      compliant: number;
      compliance: number;
    }>;
  };
  items: NonCompliantRecord[];
}

const pct = (n: number, d: number) => Math.round((n / d) * 100);

/** Which records do not follow their template, and what to do about each (MET-CMP-1..3). The caller filters by unit. */
export function complianceReport(
  records: DecisionRecordEntity[],
  cfg: ComplianceConfig,
  actions: ActionCatalogue,
  opts: { repo?: string; template?: string },
): ComplianceReport {
  const items: NonCompliantRecord[] = [];
  const perTemplate = new Map<string, { total: number; compliant: number }>();
  let total = 0;
  for (const r of records) {
    const repo = r.metadata.annotations?.['decisions.backstage.io/repo'];
    if (opts.repo && repo !== opts.repo) continue;
    if (opts.template && r.spec.template !== opts.template) continue;
    const completeness = Math.round(r.spec.completeness * 100);
    const warnings = r.spec.warnings ?? [];
    const findings = [...new Set(warnings.map(w => w.code))];
    const blocking = findings.filter(c => cfg.blockingFindings.includes(c));
    const ok = completeness >= cfg.minCompleteness && !blocking.length;
    const t = perTemplate.get(r.spec.template) ?? { total: 0, compliant: 0 };
    t.total += 1;
    if (ok) t.compliant += 1;
    perTemplate.set(r.spec.template, t);
    total += 1;
    if (ok) continue;

    const fileUrl = r.metadata.annotations?.['backstage.io/view-url'];
    const missingSections = warnings
      .filter(w => w.code === 'MISSING_REQUIRED_SECTION')
      .map(w => /"([^"]+)"/.exec(w.message)?.[1] ?? w.message);
    const acts = blocking.map(code => {
      const what =
        code === 'MISSING_REQUIRED_SECTION'
          ? missingSections.map(s => `"${s}"`).join(' and ')
          : warnings.find(w => w.code === code)!.message;
      return actions.action(code, what, fileUrl);
    });
    if (!acts.length) {
      acts.push(
        actions.action(
          'LOW_COMPLETENESS',
          `It is ${completeness}% complete; its template asks for ${cfg.minCompleteness}%.`,
          fileUrl,
        ),
      );
    }
    items.push({
      ref: `${r.kind.toLowerCase()}:default/${r.metadata.name}`,
      title: r.metadata.title ?? r.metadata.name,
      ...(repo ? { repo } : {}),
      template: r.spec.template,
      completeness,
      missingSections,
      findings,
      ...(fileUrl ? { fileUrl } : {}),
      actions: acts,
    });
  }
  return {
    summary: {
      total,
      compliant: total - items.length,
      compliance: total ? pct(total - items.length, total) : null,
      byTemplate: [...perTemplate.entries()]
        .map(([template, t]) => ({
          template,
          ...t,
          compliance: pct(t.compliant, t.total),
        }))
        .sort((a, b) => a.template.localeCompare(b.template)),
    },
    items: items.sort(
      (a, b) => a.completeness - b.completeness || a.ref.localeCompare(b.ref),
    ),
  };
}
