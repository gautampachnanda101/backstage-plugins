import type { Entity } from '@backstage/catalog-model';

/** A component as the catalog holds it, with its source and, optionally, where its CBOM is. */
export const component = (
  name: string,
  over: { source?: string | null; location?: string; owner?: string } = {},
): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Component',
  metadata: {
    name,
    namespace: 'default',
    annotations: {
      ...(over.source === null
        ? {}
        : {
            'backstage.io/source-location':
              over.source ?? `url:local://acme/${name}/`,
          }),
      ...(over.location ? { 'cbom.backstage.io/location': over.location } : {}),
    },
  },
  spec: {
    type: 'service',
    owner: over.owner ?? 'group:default/payments',
    lifecycle: 'production',
  },
});

export const cbom = (...names: string[]) =>
  JSON.stringify({
    bomFormat: 'CycloneDX',
    specVersion: '1.6',
    components: names.map(name => ({
      type: 'cryptographic-asset',
      name,
      cryptoProperties: { assetType: 'algorithm' },
    })),
  });
