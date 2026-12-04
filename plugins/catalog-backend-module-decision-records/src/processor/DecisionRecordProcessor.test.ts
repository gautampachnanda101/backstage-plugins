import { Entity } from '@backstage/catalog-model';
import { CatalogProcessorResult } from '@backstage/plugin-catalog-node';
import { LifecycleRegistry } from '@backstage-community/plugin-decision-records-common';
import { DecisionRecordProcessor } from './DecisionRecordProcessor';

const location = { type: 'url', target: 'https://example.com/x.md' };
const spec = (over: Record<string, unknown> = {}) => ({
  number: 7,
  status: 'accepted',
  statusCategory: 'accepted',
  lifecycle: 'adr-default',
  template: 'madr-4-full',
  completeness: 1,
  diagrams: [],
  scope: 'default',
  location: 'service',
  ...over,
});
const entity = (
  specOver: Record<string, unknown> = {},
  kind = 'ADR',
  meta: Record<string, unknown> = {},
): Entity => ({
  apiVersion: 'decisions.backstage.io/v1alpha1',
  kind,
  metadata: {
    name: 'a-adr-0007',
    namespace: 'default',
    labels: {
      'decisions.backstage.io/status': 'accepted',
      'decisions.backstage.io/status-category': 'accepted',
    },
    ...meta,
  },
  spec: spec(specOver),
});
const processor = (taxonomy?: string[]) =>
  new DecisionRecordProcessor({
    lifecycles: new LifecycleRegistry(),
    taxonomy,
  });
const relations = async (e: Entity) => {
  const out: CatalogProcessorResult[] = [];
  await processor().postProcessEntity(e, location, r => out.push(r));
  return out.map(r =>
    r.type === 'relation'
      ? `${r.relation.source.kind}:${r.relation.source.name} -${r.relation.type}-> ${r.relation.target.kind}:${r.relation.target.namespace}/${r.relation.target.name}`
      : r.type,
  );
};

describe('DecisionRecordProcessor', () => {
  it('T-CAT-PROC-1 has a stable name', () => {
    expect(processor().getProcessorName()).toBe('DecisionRecordProcessor');
  });

  describe('validateEntityKind', () => {
    it('T-CAT-PROC-1 accepts valid ADR and RFC entities', async () => {
      expect(await processor().validateEntityKind(entity())).toBe(true);
      expect(await processor().validateEntityKind(entity({}, 'RFC'))).toBe(
        true,
      );
    });
    it('T-CAT-PROC-1 throws a helpful error for an invalid decision entity', async () => {
      const bad = entity();
      delete (bad.spec as any).status;
      await expect(processor().validateEntityKind(bad)).rejects.toThrow(
        /status/,
      );
    });
    it('T-CAT-PROC-1 ignores other kinds and other apiVersions', async () => {
      expect(
        await processor().validateEntityKind({
          ...entity(),
          kind: 'Component',
        }),
      ).toBe(false);
      expect(
        await processor().validateEntityKind({
          ...entity(),
          apiVersion: 'backstage.io/v1alpha1',
        }),
      ).toBe(false);
      expect(
        await processor().validateEntityKind({ ...entity(), kind: 'Thing' }),
      ).toBe(false);
    });
  });

  describe('preProcessEntity', () => {
    it('T-CAT-PROC-2 leaves a valid entity untouched (same object)', async () => {
      const e = entity();
      expect(
        await processor().preProcessEntity(e, location, () => {}, location),
      ).toBe(e);
    });
    it('T-CAT-PROC-2 passes through other kinds', async () => {
      const c: Entity = {
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: { name: 'x' },
        spec: {},
      };
      expect(
        await processor().preProcessEntity(c, location, () => {}, location),
      ).toBe(c);
    });
    it('T-CAT-PROC-2 rewrites an unknown status to the lifecycle initial status with a warning, and fixes labels', async () => {
      const r: any = await processor().preProcessEntity(
        entity({ status: 'ratified', statusCategory: 'accepted' }),
        location,
        () => {},
        location,
      );
      expect(r.spec).toMatchObject({
        status: 'proposed',
        statusCategory: 'open',
      });
      expect(r.spec.warnings).toEqual([
        {
          code: 'UNKNOWN_STATUS',
          message: expect.stringContaining('ratified'),
        },
      ]);
      expect(r.metadata.labels).toMatchObject({
        'decisions.backstage.io/status': 'proposed',
        'decisions.backstage.io/status-category': 'open',
      });
    });
    it('T-CAT-PROC-2 corrects a status category that disagrees with the lifecycle', async () => {
      const r: any = await processor().preProcessEntity(
        entity({ status: 'accepted', statusCategory: 'open' }),
        location,
        () => {},
        location,
      );
      expect(r.spec.statusCategory).toBe('accepted');
      expect(r.metadata.labels['decisions.backstage.io/status-category']).toBe(
        'accepted',
      );
      expect(r.spec.warnings).toBeUndefined();
    });
    it('T-CAT-PROC-2 an unknown lifecycle adds a warning but never fails', async () => {
      const r: any = await processor().preProcessEntity(
        entity({ lifecycle: 'ghost' }),
        location,
        () => {},
        location,
      );
      expect(r.spec.warnings).toEqual([
        {
          code: 'UNKNOWN_LIFECYCLE',
          message: expect.stringContaining('ghost'),
        },
      ]);
      expect(r.spec.status).toBe('accepted');
    });
    it('T-CAT-PROC-2 keeps existing warnings when adding new ones', async () => {
      const r: any = await processor().preProcessEntity(
        entity({
          status: 'zzz',
          warnings: [{ code: 'NO_NUMBER', message: 'm' }],
        }),
        location,
        () => {},
        location,
      );
      expect(r.spec.warnings.map((w: any) => w.code)).toEqual([
        'NO_NUMBER',
        'UNKNOWN_STATUS',
      ]);
    });
    it('T-CAT-PROC-8 warns about tags outside the configured taxonomy only', async () => {
      const e = entity({}, 'ADR', { tags: ['security', 'weird'] });
      const r: any = await processor(['security']).preProcessEntity(
        e,
        location,
        () => {},
        location,
      );
      expect(r.spec.warnings).toEqual([
        { code: 'UNKNOWN_TAG', message: expect.stringContaining('weird') },
      ]);
      expect(
        await processor().preProcessEntity(e, location, () => {}, location),
      ).toBe(e);
      const noTags = entity();
      expect(
        await processor(['security']).preProcessEntity(
          noTags,
          location,
          () => {},
          location,
        ),
      ).toBe(noTags);
    });
  });

  describe('postProcessEntity', () => {
    it('T-CAT-PROC-4 emits both directions of every relation', async () => {
      const rels = await relations(
        entity({
          owner: 'group:default/payments-core',
          org: 'group:default/fintech',
          decisionFor: ['component:default/api'],
          supersedes: ['adr:default/old'],
          supersededBy: ['adr:default/newer'],
          relatesTo: ['rfc:default/r'],
          implementsRfc: 'rfc:default/impl',
        }),
      );
      expect(rels.sort()).toEqual(
        [
          'ADR:a-adr-0007 -decisionFor-> component:default/api',
          'ADR:a-adr-0007 -implements-> rfc:default/impl',
          'ADR:a-adr-0007 -ownedBy-> group:default/payments-core',
          'ADR:a-adr-0007 -partOfOrg-> group:default/fintech',
          'ADR:a-adr-0007 -relatesTo-> rfc:default/r',
          'ADR:a-adr-0007 -supersededBy-> adr:default/newer',
          'ADR:a-adr-0007 -supersedes-> adr:default/old',
          'adr:old -supersededBy-> ADR:default/a-adr-0007',
          'adr:newer -supersedes-> ADR:default/a-adr-0007',
          'component:api -hasDecision-> ADR:default/a-adr-0007',
          'group:fintech -hasRecord-> ADR:default/a-adr-0007',
          'group:payments-core -ownerOf-> ADR:default/a-adr-0007',
          'rfc:impl -implementedBy-> ADR:default/a-adr-0007',
          'rfc:r -relatesTo-> ADR:default/a-adr-0007',
        ].sort(),
      );
    });
    it('T-CAT-PROC-4 emits nothing for an entity without links, and for other kinds', async () => {
      expect(await relations(entity())).toEqual([]);
      expect(
        await relations({
          apiVersion: 'backstage.io/v1alpha1',
          kind: 'Component',
          metadata: { name: 'x' },
          spec: { owner: 'group:default/a' },
        }),
      ).toEqual([]);
    });
    it('T-CAT-PROC-4 uses the entity namespace for unqualified refs and skips malformed refs without failing', async () => {
      const rels = await relations(
        entity(
          {
            relatesTo: [
              'rfc:default/ok',
              'not a ref',
              'ADR-0005',
              'path:docs/x.md',
            ],
          },
          'ADR',
          { namespace: 'decisions' },
        ),
      );
      expect(rels).toEqual([
        'ADR:a-adr-0007 -relatesTo-> rfc:default/ok',
        'rfc:ok -relatesTo-> ADR:decisions/a-adr-0007',
      ]);
    });
    it('T-CAT-PROC-7 a broken link never emits an error result', async () => {
      const out: CatalogProcessorResult[] = [];
      await processor().postProcessEntity(
        entity({ relatesTo: ['rfc:default/missing', 'junk'] }),
        location,
        r => out.push(r),
      );
      expect(out.every(r => r.type === 'relation')).toBe(true);
    });
    it('T-CAT-PROC-4 de-duplicates identical relations', async () => {
      const rels = await relations(
        entity({
          relatesTo: ['rfc:default/r', 'rfc:default/r'],
          supersedes: ['adr:default/old'],
          supersededBy: ['adr:default/old'],
        }),
      );
      expect(rels.sort()).toEqual(
        [
          'ADR:a-adr-0007 -relatesTo-> rfc:default/r',
          'rfc:r -relatesTo-> ADR:default/a-adr-0007',
          'ADR:a-adr-0007 -supersededBy-> adr:default/old',
          'ADR:a-adr-0007 -supersedes-> adr:default/old',
          'adr:old -supersededBy-> ADR:default/a-adr-0007',
          'adr:old -supersedes-> ADR:default/a-adr-0007',
        ].sort(),
      );
    });
    it('T-CAT-PROC-4 an entity without a namespace resolves refs in the default namespace', async () => {
      const e = entity({ relatesTo: ['rfc:r'] });
      delete (e.metadata as any).namespace;
      expect(await relations(e)).toEqual([
        'ADR:a-adr-0007 -relatesTo-> rfc:default/r',
        'rfc:r -relatesTo-> ADR:default/a-adr-0007',
      ]);
    });
  });
});
