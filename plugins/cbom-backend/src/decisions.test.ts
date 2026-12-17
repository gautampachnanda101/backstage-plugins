/*
 * Copyright 2026 The Backstage Authors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import {
  coreServices,
  createServiceFactory,
} from '@backstage/backend-plugin-api';
import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import type { Entity } from '@backstage/catalog-model';
import { NotFoundError } from '@backstage/errors';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import request from 'supertest';
import plugin from './index';
import { component } from './testEntities';

const asset = (name: string, cryptoProperties: object = {}) => ({
  type: 'cryptographic-asset',
  name,
  cryptoProperties,
});
const bom = (...components: object[]) =>
  JSON.stringify({
    bomFormat: 'CycloneDX',
    metadata: { timestamp: '2026-12-01T00:00:00Z' },
    components,
  });
const certificate = (name: string, notValidAfter: string) =>
  asset(name, {
    assetType: 'certificate',
    certificateProperties: { notValidAfter },
  });

const tls = (version: string) =>
  asset('TLS', {
    assetType: 'protocol',
    protocolProperties: { version },
  });

const files: Record<string, string> = {
  'local://acme/a/cbom.json': bom(
    asset('RSA-2048'),
    asset('MD5'),
    asset('SHA-1'),
    certificate('old.acme.example', '2020-01-01T00:00:00Z'),
    certificate('new.acme.example', '2099-01-01T00:00:00Z'),
    tls('1.3'),
  ),
  // the same name, worse here: the organisation's list shows the worst
  'local://acme/b/cbom.json': bom(
    asset('rsa-2048'),
    asset('AES-256'),
    tls('1.0'),
    certificate('older.acme.example', '2019-01-01T00:00:00Z'),
  ),
};

const reader = createServiceFactory({
  service: coreServices.urlReader,
  deps: {},
  factory: () => ({
    readUrl: async (url: string) => {
      if (!(url in files)) throw new NotFoundError('no file');
      return { buffer: async () => Buffer.from(files[url]) };
    },
    readTree: async () => {
      throw new Error('unused');
    },
    search: async () => {
      throw new Error('unused');
    },
  }),
});

const record = (name: string, spec: object): Entity => ({
  apiVersion: 'decisions.backstage.io/v1alpha1',
  kind: 'ADR',
  metadata: { name, namespace: 'default', title: `Title of ${name}` },
  spec: { status: 'accepted', date: '2026-04-11', ...spec },
});

const entities = [
  component('a'),
  component('b'),
  component('c'),
  record('tokens', {
    crypto: ['RSA'],
    decisionFor: ['component:default/a'],
    owner: 'group:default/payments',
  }),
  record('hashing', {}),
];

async function boot() {
  const { server } = await startTestBackend({
    features: [
      plugin,
      reader,
      mockServices.scheduler.factory({
        includeInitialDelayedTasksOnStartup: true,
      }),
      mockServices.rootConfig.factory({
        data: {
          cbom: {
            decisions: [
              { names: ['SHA-1', 'RSA'], record: 'adr:default/hashing' },
              { names: ['MD5'], record: 'adr:default/gone' },
            ],
          },
        },
      }),
      catalogServiceMock.factory({ entities }),
    ],
  });
  const get = (path: string) =>
    request(server)
      .get(`/api/cbom${path}`)
      .set('Authorization', mockCredentials.user.header());
  return { get };
}

describe('cbom decisions and organisation views', () => {
  it('T-CBOM-DEC-1 takes the record that names the asset, and configuration where none does', async () => {
    const { get } = await boot();
    const { body } = await get('/components/default/a/assets');
    const decisions = Object.fromEntries(
      body.items.map((a: any) => [
        a.name,
        a.decisions.map((d: any) => `${d.entityRef} ${d.source}`),
      ]),
    );
    expect(decisions).toMatchObject({
      'RSA-2048': ['adr:default/tokens record'],
      'SHA-1': ['adr:default/hashing config'],
      MD5: [],
    });
    // the record speaks only for the component it was made for
    const other = await get('/components/default/b/assets?q=rsa');
    expect(other.body.items[0].decisions[0].entityRef).toBe(
      'adr:default/hashing',
    );
  });

  it('T-CBOM-DEC-2 shows one asset with its reason and who else uses it', async () => {
    const { get } = await boot();
    const list = await get('/components/default/a/assets?q=rsa');
    const { body } = await get(
      `/components/default/a/assets/${list.body.items[0].id}`,
    );
    expect(body).toMatchObject({
      why: expect.stringContaining('Shor'),
      replacement: expect.stringContaining('ML-DSA'),
      alsoUsedBy: ['component:default/b'],
      decisions: [{ title: 'Title of tokens', status: 'accepted' }],
    });
  });

  it('T-CBOM-ORG-1 counts flagged, decided and expiring across the organisation', async () => {
    const { get } = await boot();
    const { body } = await get('/portfolio');
    expect(body).toMatchObject({ expiring: 2, expiryWindowDays: 60 });
    expect(body.owners[0]).toMatchObject({ flagged: 5, decided: 3 });
  });

  it('T-CBOM-ORG-2 lists each algorithm with who uses it, and certificates soonest first', async () => {
    const { get } = await boot();
    const names = (await get('/algorithms?limit=100')).body.items;
    expect(names[0]).toMatchObject({ status: 'deprecated' });
    expect(names.find((n: any) => n.name === 'TLS').status).toBe('deprecated');
    expect(names.find((n: any) => n.name === 'RSA-2048').components).toEqual([
      'component:default/a',
      'component:default/b',
    ]);
    expect((await get('/certificates')).body).toMatchObject({
      total: 2,
      items: [
        { name: 'older.acme.example', entityRef: 'component:default/b' },
        { name: 'old.acme.example', entityRef: 'component:default/a' },
      ],
    });
  });

  it('T-CBOM-ORG-3 downloads the file of a readable component', async () => {
    const { get } = await boot();
    const res = await get('/components/default/a/file');
    expect(res.headers['content-disposition']).toContain('a-cbom.json');
    expect(res.body.bomFormat).toBe('CycloneDX');
    expect((await get('/components/default/nope/file')).status).toBe(404);
    expect((await get('/components/default/c/file')).status).toBe(404);
  });
});
