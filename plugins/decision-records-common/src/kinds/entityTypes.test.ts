import { entityKindSchemaValidator } from '@backstage/catalog-model';
import {
  adrEntitySchema,
  rfcEntitySchema,
  isDecisionRecordEntity,
} from './entityTypes';
import { DECISION_API_VERSION } from './constants';
import * as constants from './constants';

const validSpec = () => ({
  number: 42,
  status: 'accepted',
  statusCategory: 'accepted',
  lifecycle: 'adr-default',
  owner: 'group:default/payments-core',
  template: 'madr-4-full',
  completeness: 1,
  diagrams: [],
  scope: 'default',
  location: 'central',
});
const entity = (kind: string, spec: object = validSpec()) => ({
  apiVersion: DECISION_API_VERSION,
  kind,
  metadata: { name: 'x', namespace: 'default' },
  spec,
});
const adrValidate = entityKindSchemaValidator(adrEntitySchema);
const rfcValidate = entityKindSchemaValidator(rfcEntitySchema);

describe('entity schemas', () => {
  it('T-COM-ENT-1 accepts a valid ADR and a valid RFC', () => {
    expect(adrValidate(entity('ADR'))).toBeTruthy();
    expect(rfcValidate(entity('RFC'))).toBeTruthy();
  });

  it('T-COM-ENT-1 ignores entities of other kinds', () => {
    expect(adrValidate(entity('Component'))).toBe(false);
    expect(rfcValidate(entity('ADR'))).toBe(false);
  });

  it.each([
    'status',
    'statusCategory',
    'lifecycle',
    'template',
    'completeness',
    'diagrams',
    'scope',
    'location',
  ])('T-COM-ENT-1 rejects a missing required field: %s', field => {
    const spec: any = validSpec();
    delete spec[field];
    expect(() => adrValidate(entity('ADR', spec))).toThrow();
  });

  it('T-COM-ENT-2 accepts a custom status string and rejects a bad category', () => {
    expect(
      adrValidate(entity('ADR', { ...validSpec(), status: 'ratified-by-arb' })),
    ).toBeTruthy();
    expect(() =>
      adrValidate(entity('ADR', { ...validSpec(), statusCategory: 'weird' })),
    ).toThrow();
  });

  it('T-COM-ENT-2 accepts the optional fields', () => {
    const full = {
      ...validSpec(),
      org: 'group:default/fintech',
      date: '2026-11-01',
      reviewBy: '2027-11-01',
      deciders: ['user:default/a'],
      supersedes: ['adr:default/x'],
      relatesTo: ['rfc:default/y'],
      decisionFor: ['component:default/z'],
      implementsRfc: 'rfc:default/y',
      mirrors: ['https://example.com/x.md'],
      lifecycleState: 'draft',
      diagrams: [{ type: 'mermaid', source: 'inline', labels: ['a'] }],
    };
    expect(adrValidate(entity('ADR', full))).toBeTruthy();
  });

  it('T-COM-ENT-2 accepts warnings and an activity summary (ADR020)', () => {
    const withActivity = {
      ...validSpec(),
      warnings: [{ code: 'NO_NUMBER', message: 'no record number found' }],
      activity: {
        collectedAt: '2026-12-02T10:00:00Z',
        commitCount: 3,
        lastCommitAt: '2026-11-09T09:00:00Z',
        firstCommitAt: '2026-10-28T09:00:00Z',
        prs: [
          {
            number: 812,
            url: 'https://github.com/a/b/pull/812',
            state: 'merged',
            title: 't',
            openedAt: '2026-11-03T09:00:00Z',
            mergedAt: '2026-11-09T09:00:00Z',
            firstReviewAt: '2026-11-04T09:00:00Z',
            approvals: 2,
            commentCount: 14,
            reviewThreads: 9,
            resolvedThreads: 9,
            participants: 6,
          },
        ],
        branches: [{ name: 'adr/x', lastCommitAt: '2026-11-01T00:00:00Z' }],
      },
    };
    expect(adrValidate(entity('ADR', withActivity))).toBeTruthy();
    expect(() =>
      adrValidate(
        entity('ADR', {
          ...withActivity,
          activity: {
            ...withActivity.activity,
            prs: [{ number: 1, state: 'weird' }],
          },
        }),
      ),
    ).toThrow();
    expect(() =>
      adrValidate(entity('ADR', { ...validSpec(), warnings: [{ code: 1 }] })),
    ).toThrow();
  });

  it('T-COM-ENT-2 rejects a bad location and bad diagram type', () => {
    expect(() =>
      adrValidate(entity('ADR', { ...validSpec(), location: 'moon' })),
    ).toThrow();
    expect(() =>
      adrValidate(
        entity('ADR', {
          ...validSpec(),
          diagrams: [{ type: 'crayon', source: 'inline' }],
        }),
      ),
    ).toThrow();
  });
});

describe('isDecisionRecordEntity', () => {
  it('T-COM-ENT-3 narrows only decision kinds with the decision apiVersion', () => {
    expect(isDecisionRecordEntity(entity('ADR') as any)).toBe(true);
    expect(isDecisionRecordEntity(entity('RFC') as any)).toBe(true);
    expect(isDecisionRecordEntity(entity('Component') as any)).toBe(false);
    expect(
      isDecisionRecordEntity({
        ...entity('ADR'),
        apiVersion: 'backstage.io/v1alpha1',
      } as any),
    ).toBe(false);
  });
});

describe('constants', () => {
  it('COM-KIND-1 exposes the documented strings', () => {
    expect(constants.DECISION_API_VERSION).toBe(
      'decisions.backstage.io/v1alpha1',
    );
    expect(constants.ADR_KIND).toBe('ADR');
    expect(constants.RFC_KIND).toBe('RFC');
    expect(constants.ANNOTATION_SOURCE_LOCATION).toBe(
      'decisions.backstage.io/source-location',
    );
    expect(constants.LABEL_STATUS_CATEGORY).toBe(
      'decisions.backstage.io/status-category',
    );
    expect(constants.LEGACY_ADR_LOCATION).toBe('backstage.io/adr-location');
    const all = Object.entries(constants).filter(
      ([k]) => k.startsWith('ANNOTATION_') || k.startsWith('LABEL_'),
    );
    expect(all).toHaveLength(12);
    expect(new Set(all.map(([, v]) => v)).size).toBe(12);
  });
});
