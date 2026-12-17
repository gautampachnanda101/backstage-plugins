import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { decisionPublishersExtensionPoint } from '@gpachnanda/plugin-decision-records-node';
import type {
  DecisionRecordPublisher,
  PublishableRecord,
  PublishSettings,
} from '@gpachnanda/plugin-decision-records-node';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setupServer } from 'msw/node';
import { OAuthClientCredentials } from './auth';
import { decisionRecordsModuleConfluence } from './module';
import {
  BASE,
  ConfluenceStub,
  OAuthStub,
} from './__testUtils__/confluenceStub';

const GATEWAY = 'https://api.atlassian.com/ex/confluence/cloud-eu/wiki';

/** Two sites: one signed in with an email and API token, one with an OAuth client through Atlassian's gateway. */
const main = new ConfluenceStub();
const oauth = new OAuthStub('eu-client', 'eu-secret');
const eu = new ConfluenceStub({ base: GATEWAY, authorize: oauth.allows });
const server = setupServer(
  ...main.handlers(),
  ...eu.handlers(),
  ...oauth.handlers(),
);
const publishers = new Map<string, DecisionRecordPublisher>();

const site = {
  enabled: true,
  allowedSpaces: ['ARCH', 'PAY'],
  defaultSpace: 'ARCH',
  privateRepos: { publish: true, groups: ['platform'] },
};

beforeAll(async () => {
  server.listen({ onUnhandledRequest: 'error' });
  await startTestBackend({
    extensionPoints: [
      [
        decisionPublishersExtensionPoint,
        {
          addPublisher: (p: DecisionRecordPublisher) => publishers.set(p.id, p),
        },
      ],
    ],
    features: [
      decisionRecordsModuleConfluence,
      mockServices.rootConfig.factory({
        data: {
          app: { baseUrl: 'https://backstage.acme.io' },
          decisionRecords: {
            publishers: {
              confluence: {
                ...site,
                baseUrl: BASE,
                auth: { cloud: { email: 'svc@acme.io', apiToken: 'tok' } },
              },
              'confluence-eu': {
                ...site,
                type: 'confluence',
                units: ['payments'],
                baseUrl: 'https://acme-eu.atlassian.net/wiki',
                auth: {
                  cloud: {
                    cloudId: 'cloud-eu',
                    oauth: {
                      clientId: 'eu-client',
                      clientSecret: 'eu-secret',
                    },
                  },
                },
              },
            },
          },
        },
      }),
      mockServices.logger.factory(),
    ],
  });
});
afterAll(() => {
  // for the check against Atlassian's definitions (scripts/check-confluence-contract.mjs)
  writeFileSync(
    process.env.CONFLUENCE_EXCHANGES ??
      join(tmpdir(), 'confluence-exchanges.json'),
    JSON.stringify([...main.exchanges, ...eu.exchanges]),
  );
  server.close();
});

const record = (
  number: number,
  over: Partial<PublishableRecord> = {},
): PublishableRecord => ({
  entityRef: `adr:default/rec-${number}`,
  kind: 'ADR',
  title: `Decision ${number}`,
  number,
  status: { id: 'accepted', label: 'Accepted', category: 'accepted' },
  orgPath: ['Acme'],
  location: 'service',
  unit: 'Acme',
  repo: { scm: 'github', host: 'github.com', owner: 'acme', name: 'svc' },
  sourceUrl: 'https://github.com/acme/svc/blob/main/adr/1.md',
  backstageUrl: `https://backstage.acme.io/catalog/default/adr/rec-${number}`,
  gitSha: 'sha-1',
  markdown: '# Context\n\n```mermaid\nflowchart LR\n  a --> b\n```\n',
  diagrams: [
    {
      ref: { type: 'mermaid', source: 'inline' },
      png: Buffer.from('png-bytes'),
    },
  ],
  tags: ['events'],
  owner: 'team',
  deciders: ['ana'],
  visibility: 'private',
  contentHash: `hash-${number}`,
  ...over,
});

const to: PublishSettings = {
  enabled: true,
  mode: 'manual',
  target: { allowPrivate: true, access: 'groups', readGroups: ['platform'] },
} as PublishSettings;

const publishTo = async (id: string) => {
  const publisher = publishers.get(id)!;
  // the second is numbered first, so it has to be moved above the other
  const two = await publisher.publish(record(2), to);
  const one = await publisher.publish(record(1), to);
  const again = await publisher.publish(
    record(2, { title: 'Decision 2, revised', contentHash: 'hash-2b' }),
    to,
    {
      externalId: two.externalId!,
      contentHash: 'hash-2',
      version: two.version!,
    },
  );
  await publisher.testConnection!();
  return [two, one, again].map(r => r.status);
};

describe('two instances against the stub', () => {
  it('T-CONF-STUB-1 each instance signs in its own way and writes only to its own site', async () => {
    expect(await publishTo('confluence')).toEqual([
      'published',
      'published',
      'published',
    ]);
    expect(eu.calls).toEqual([]);
    expect(oauth.requests).toBe(0);
    const before = main.calls.length;

    expect(await publishTo('confluence-eu')).toEqual([
      'published',
      'published',
      'published',
    ]);
    expect(main.calls).toHaveLength(before);
    expect(oauth.requests).toBe(1);
    expect(eu.pages.size).toBeGreaterThan(2);
  });

  it('T-CONF-STUB-2 a withdrawn token is replaced and the call is sent again', async () => {
    oauth.revoke();
    const result = await publishers
      .get('confluence-eu')!
      .publish(record(3), to);
    expect(result.status).toBe('published');
    expect(oauth.requests).toBe(2);
  });

  it('T-CONF-STUB-2 the token endpoint refuses a wrong client, and the error holds no secret', async () => {
    const error = await new OAuthClientCredentials('eu-client', 'wrong-secret')
      .header()
      .catch((e: Error) => e.message);
    expect(error).toMatch(/401/);
    expect(error).not.toMatch(/wrong-secret/);
    // a call with no token, or one the endpoint never issued, is not let in either
    expect([oauth.allows(null), oauth.allows('Bearer forged')]).toEqual([
      false,
      false,
    ]);
  });

  it('T-CONF-STUB-3 the run exercises every operation the client uses', () => {
    const seen = new Set(
      [...main.exchanges, ...eu.exchanges].map(
        e =>
          `${e.method} ${e.path
            .replace(/\/(\d+)(?=\/|$)/g, '/{id}')
            .replace(/att-\d+/g, '{id}')}`,
      ),
    );
    expect([...seen].sort()).toEqual([
      'GET /api/v2/pages/{id}',
      'GET /api/v2/pages/{id}/attachments',
      'GET /api/v2/pages/{id}/children',
      'GET /api/v2/pages/{id}/properties',
      'GET /api/v2/spaces',
      'GET /rest/api/content/{id}/restriction/byOperation/read',
      'GET /rest/api/group/picker',
      'GET /rest/api/user/current',
      'POST /api/v2/pages',
      'POST /api/v2/pages/{id}/properties',
      'POST /rest/api/content/{id}/label',
      'POST /rest/api/content/{id}/permission/check',
      'PUT /api/v2/pages/{id}',
      'PUT /api/v2/pages/{id}/properties/{id}',
      'PUT /rest/api/content/{id}/child/attachment',
      'PUT /rest/api/content/{id}/move/before/{id}',
      'PUT /rest/api/content/{id}/restriction',
    ]);
  });
});
