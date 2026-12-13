import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  coreServices,
  createServiceFactory,
} from '@backstage/backend-plugin-api';
import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { searchIndexRegistryExtensionPoint } from '@backstage/plugin-search-backend-node/alpha';
import { searchModuleDecisionRecords } from './module';
import defaultExport from './index';

const boot = async (data: object = {}, base?: string) => {
  const addCollator = jest.fn();
  const create = jest.fn((s: any) => ({
    run: jest.fn(async (t: any) =>
      t.fn(t.signal ?? new AbortController().signal),
    ),
    s,
  }));
  await startTestBackend({
    extensionPoints: [[searchIndexRegistryExtensionPoint, { addCollator }]],
    features: [
      searchModuleDecisionRecords,
      mockServices.rootConfig.factory({ data }),
      ...(base
        ? [
            createServiceFactory({
              service: coreServices.discovery,
              deps: {},
              factory: () => ({
                getBaseUrl: async (id: string) => `${base}/api/${id}`,
                getExternalBaseUrl: async (id: string) => `${base}/api/${id}`,
              }),
            }),
          ]
        : []),
      mockServices.scheduler.mock({
        createScheduledTaskRunner: create as never,
      }).factory,
    ],
  });
  return { addCollator, create };
};

describe('searchModuleDecisionRecords', () => {
  it('T-SRCH-COV-2 registers a collator for each of adr and rfc on a 10-minute schedule, and is the default export', async () => {
    const { addCollator, create } = await boot();
    expect(addCollator.mock.calls.map(c => c[0].factory.type)).toEqual([
      'adr',
      'rfc',
    ]);
    expect(create.mock.calls[0][0].frequency).toEqual({ minutes: 10 });
    expect(create.mock.calls[0][0].initialDelay).toEqual({ seconds: 3 });
    expect(defaultExport).toBe(searchModuleDecisionRecords);
  });

  it('T-SRCH-RETRY-6 repeats a start-up run that found nothing, by default 10 times 30 s apart', async () => {
    jest.useFakeTimers();
    try {
      const { addCollator } = await boot();
      const fn = jest.fn(async () => undefined);
      const done = addCollator.mock.calls[0][0].schedule.run({ id: 't', fn });
      await jest.advanceTimersByTimeAsync(30_000 * 10);
      await done;
      expect(fn).toHaveBeenCalledTimes(11);
    } finally {
      jest.useRealTimers();
    }
  });

  it('T-SRCH-RETRY-7 reads the attempts and the interval from configuration, and 0 attempts turns it off', async () => {
    const retry = (retryWhenEmpty: object) => ({
      decisionRecords: { search: { retryWhenEmpty } },
    });
    const a = await boot(retry({ attempts: 2, intervalSeconds: 0.001 }));
    const fn = jest.fn(async () => undefined);
    await a.addCollator.mock.calls[0][0].schedule.run({ id: 't', fn });
    expect(fn).toHaveBeenCalledTimes(3);
    const b = await boot(retry({ attempts: 0 }));
    const once = jest.fn(async () => undefined);
    await b.addCollator.mock.calls[0][0].schedule.run({ id: 't', fn: once });
    expect(once).toHaveBeenCalledTimes(1);
  });

  it('reads the schedule from configuration', async () => {
    const { create } = await boot({
      decisionRecords: {
        search: {
          schedule: {
            frequency: { minutes: 5 },
            timeout: { minutes: 1 },
          },
        },
      },
    });
    expect(create.mock.calls[0][0].frequency).toEqual({ minutes: 5 });
  });

  it('reads the catalog and the backend with service tokens and the registries of the configuration', async () => {
    const seen: string[] = [];
    let status = 200;
    const server: Server = createServer((req, res) => {
      seen.push(`${req.url} ${req.headers.authorization ? 'auth' : 'anon'}`);
      res.statusCode = req.url?.includes('/records/metadata') ? status : 200;
      res.setHeader('content-type', 'application/json');
      res.end(
        req.url?.includes('/records/metadata')
          ? JSON.stringify({
              items: [{ ref: 'adr:default/a', health: 70, bodyText: 'hi' }],
            })
          : JSON.stringify({
              items: [
                {
                  apiVersion: 'decisions.backstage.io/v1alpha1',
                  kind: 'ADR',
                  metadata: {
                    name: 'a',
                    namespace: 'default',
                    annotations: { 'decisions.backstage.io/content-hash': 'h' },
                  },
                  spec: {
                    status: 'open',
                    statusCategory: 'open',
                    lifecycle: 'x',
                    template: 't',
                  },
                },
              ],
              totalItems: 1,
              pageInfo: {},
            }),
      );
    });
    await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      const { addCollator } = await boot(
        {
          decisionRecords: {
            lifecycles: [],
            templates: [],
            defaults: {},
          },
        },
        base,
      );
      const factory = addCollator.mock.calls[0][0].factory;
      const docs: any[] = [];
      for await (const d of await factory.getCollator()) docs.push(d);
      expect(docs).toHaveLength(1);
      expect(docs[0]).toMatchObject({ text: 'hi', health: 70 });
      expect(seen.every(u => u.endsWith('auth'))).toBe(true);
      expect(seen.some(u => u.includes('refs=adr%3Adefault%2Fa&text='))).toBe(
        true,
      );
      status = 503;
      await expect(
        (async () => {
          for await (const _ of await factory.getCollator()) {
            // drain
          }
        })(),
      ).rejects.toThrow('answered 503');
    } finally {
      await new Promise<void>(r => server.close(() => r()));
    }
  });
});
