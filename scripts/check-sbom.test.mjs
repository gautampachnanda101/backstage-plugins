import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkSbom } from './check-sbom.mjs';

const good = {
  bomFormat: 'CycloneDX',
  specVersion: '1.6',
  components: [
    {
      type: 'library',
      name: '@backstage/backend-plugin-api',
      version: '1.0.0',
    },
    { type: 'library', name: 'zod', version: '3.25.0' },
  ],
};

test('T-TST-CI-11 a CycloneDX document with components, including a Backstage package, is accepted', () => {
  assert.deepEqual(checkSbom(good), []);
});

test('T-TST-CI-11 an SBOM that is empty, has the wrong format, or lacks the Backstage packages is refused with a reason', () => {
  assert.match(
    checkSbom({ ...good, bomFormat: 'SPDX' }).join(' '),
    /CycloneDX/,
  );
  assert.match(
    checkSbom({ ...good, specVersion: undefined }).join(' '),
    /specVersion/,
  );
  assert.match(
    checkSbom({ ...good, components: [] }).join(' '),
    /no components/,
  );
  assert.match(
    checkSbom({ ...good, components: undefined }).join(' '),
    /no components/,
  );
  assert.match(
    checkSbom({ ...good, components: [{ name: 'zod' }] }).join(' '),
    /@backstage\//,
  );
  assert.match(checkSbom(null).join(' '), /not a JSON object/);
});
