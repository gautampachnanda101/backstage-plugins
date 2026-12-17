import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { decisionPublishersExtensionPoint } from '@gpachnanda/plugin-decision-records-node';
import { ConfluencePublisher } from './publisher';
import { decisionRecordsModuleConfluence } from './module';
import defaultExport from './index';

const boot = async (
  confluence?: object,
  app: object = { baseUrl: 'https://backstage.acme.io' },
  others: object = {},
) => {
  const addPublisher = jest.fn();
  const logger = mockServices.logger.mock();
  await startTestBackend({
    extensionPoints: [[decisionPublishersExtensionPoint, { addPublisher }]],
    features: [
      decisionRecordsModuleConfluence,
      mockServices.rootConfig.factory({
        data: {
          app,
          decisionRecords: {
            publishers: { ...(confluence ? { confluence } : {}), ...others },
          },
        },
      }),
      logger.factory,
    ],
  });
  return { addPublisher, logger };
};

const cloud = {
  enabled: true,
  baseUrl: 'https://acme.atlassian.net/wiki',
  auth: { cloud: { email: 'svc@acme.io', apiToken: 'tok' } },
  allowedSpaces: ['ARCH'],
};

describe('decisionRecordsModuleConfluence', () => {
  it('T-CONF-CFG-13 registers the Confluence publisher when it is enabled, and is the default export', async () => {
    const { addPublisher } = await boot(cloud);
    expect(addPublisher).toHaveBeenCalledTimes(1);
    expect(addPublisher.mock.calls[0][0]).toBeInstanceOf(ConfluencePublisher);
    expect(addPublisher.mock.calls[0][0].id).toBe('confluence');
    expect(defaultExport).toBe(decisionRecordsModuleConfluence);
  });

  it('T-CONF-CFG-13 still registers when the app has no base address', async () => {
    expect((await boot(cloud, {})).addPublisher).toHaveBeenCalledTimes(1);
  });

  it('T-CONF-CFG-14 registers nothing when the section is absent or the kill switch is off', async () => {
    expect((await boot()).addPublisher).not.toHaveBeenCalled();
    expect(
      (await boot({ ...cloud, enabled: false })).addPublisher,
    ).not.toHaveBeenCalled();
  });

  it('T-CONF-CFG-26 registers one publisher for each instance, under its own id', async () => {
    const { addPublisher } = await boot(cloud, undefined, {
      'confluence-eu': { ...cloud, type: 'confluence', units: ['pay'] },
      'confluence-off': { ...cloud, type: 'confluence', enabled: false },
      wiki: { enabled: true },
    });
    expect(addPublisher.mock.calls.map(c => c[0].id)).toEqual([
      'confluence',
      'confluence-eu',
    ]);
  });

  it('T-CONF-CFG-27 names the instance whose settings are wrong', async () => {
    await expect(
      boot(undefined, undefined, {
        'confluence-eu': { ...cloud, type: 'confluence', units: [] },
      }),
    ).rejects.toThrow(/decisionRecords\.publishers\.confluence-eu\.units/);
  });

  it('T-CONF-COV-1 refuses to start when it is enabled with no allowed space', async () => {
    await expect(boot({ ...cloud, allowedSpaces: [] })).rejects.toThrow(
      /allowedSpaces/,
    );
  });

  it('T-CONF-CFG-15 refuses a Data Center site, which is not supported yet, rather than publish wrongly', async () => {
    await expect(
      boot({
        ...cloud,
        deployment: 'datacenter',
        auth: { datacenter: { pat: 'pat' } },
      }),
    ).rejects.toThrow(/Data Center/);
  });

  it('T-CONF-CFG-16 signs in with the account email and token as Basic auth, and never logs the token', async () => {
    const calls: Array<{ url: string; headers: Record<string, string> }> = [];
    const original = global.fetch;
    global.fetch = (async (url: URL, init: RequestInit) => {
      calls.push({
        url: String(url),
        headers: init.headers as Record<string, string>,
      });
      return new Response(JSON.stringify({ accountId: 'a1' }), { status: 200 });
    }) as never;
    try {
      const { addPublisher, logger } = await boot(cloud);
      const result = await addPublisher.mock.calls[0][0].testConnection();
      expect(result.ok).toBe(false); // the space is not in the canned answer; what matters is the call
      expect(calls[0].url).toBe(
        'https://acme.atlassian.net/wiki/rest/api/user/current',
      );
      expect(calls[0].headers.Authorization).toBe(
        `Basic ${Buffer.from('svc@acme.io:tok').toString('base64')}`,
      );
      const logged = JSON.stringify([
        ...logger.info.mock.calls,
        ...logger.warn.mock.calls,
        ...logger.error.mock.calls,
      ]);
      expect(logged).not.toContain('tok');
    } finally {
      global.fetch = original;
    }
  });
});

describe('signing in with OAuth', () => {
  it('T-CONF-CFG-23 gets a token and calls the gateway with it, and never logs the secret', async () => {
    const calls: Array<{ url: string; headers: Record<string, string> }> = [];
    const original = global.fetch;
    global.fetch = (async (url: URL | string, init: RequestInit) => {
      calls.push({
        url: String(url),
        headers: init.headers as Record<string, string>,
      });
      return new Response(
        JSON.stringify({ access_token: 'issued', accountId: 'a1' }),
        { status: 200 },
      );
    }) as never;
    try {
      const { addPublisher, logger } = await boot({
        ...cloud,
        auth: {
          cloud: {
            cloudId: 'c-1',
            oauth: { clientId: 'id', clientSecret: 'very-secret' },
          },
        },
      });
      await addPublisher.mock.calls[0][0].testConnection();
      expect(calls[0].url).toBe('https://auth.atlassian.com/oauth/token');
      expect(calls[1].url).toBe(
        'https://api.atlassian.com/ex/confluence/c-1/wiki/rest/api/user/current',
      );
      expect(calls[1].headers.Authorization).toBe('Bearer issued');
      expect(
        JSON.stringify([
          ...logger.info.mock.calls,
          ...logger.warn.mock.calls,
          ...logger.error.mock.calls,
        ]),
      ).not.toContain('very-secret');
    } finally {
      global.fetch = original;
    }
  });
});

describe('the link back to Backstage', () => {
  it('T-CONF-CFG-19 warns when a real site would get links only this machine can open', async () => {
    const warned = async (confluence: object, app: object) =>
      (await boot(confluence, app)).logger.warn.mock.calls.length;
    const local = { baseUrl: 'http://localhost:3000' };
    expect(await warned(cloud, local)).toBe(1);
    expect(await warned(cloud, {})).toBe(1);
    expect(
      await warned({ ...cloud, backstageUrl: 'https://b.acme.io' }, local),
    ).toBe(0);
    expect(
      await warned({ ...cloud, baseUrl: 'http://localhost:8090' }, local),
    ).toBe(0);
  });
});
