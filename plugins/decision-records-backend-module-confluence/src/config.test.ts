import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ConfigReader } from '@backstage/config';
import { confluenceInstances, confluenceSettingsFromConfig } from './config';

const base = {
  baseUrl: 'https://acme.atlassian.net/wiki',
  auth: { cloud: { email: 'svc@acme.io', apiToken: 'tok' } },
  allowedSpaces: ['ARCH', 'PAY'],
};
const read = (confluence?: object) =>
  confluenceSettingsFromConfig(
    new ConfigReader({
      decisionRecords: { publishers: confluence ? { confluence } : {} },
    }),
  );

describe('config.d.ts', () => {
  it('T-CONF-COV-2 marks apiToken, pat and clientSecret as secret', () => {
    const schema = readFileSync(join(__dirname, '..', 'config.d.ts'), 'utf8');
    for (const field of ['apiToken', 'pat', 'clientSecret']) {
      expect(schema).toMatch(
        new RegExp(`@visibility secret\\s*\\*/\\s*${field}\\??: string`),
      );
    }
  });
});

describe('confluenceSettingsFromConfig', () => {
  it('T-CONF-CFG-1 returns nothing when the section is absent', () => {
    expect(read()).toBeUndefined();
  });

  it('T-CONF-CFG-2 applies the defaults: off, manual, and the spec page tree and title', () => {
    expect(read({ ...base })).toEqual({
      enabled: false,
      baseUrl: 'https://acme.atlassian.net/wiki',
      apiUrl: 'https://acme.atlassian.net/wiki',
      deployment: 'cloud',
      auth: { kind: 'cloud', email: 'svc@acme.io', apiToken: 'tok' },
      allowedSpaces: ['ARCH', 'PAY'],
      defaultSpace: undefined,
      mode: 'manual',
      schedule: undefined,
      labels: ['architecture-decision', 'backstage-managed'],
      pageTree: '{org}/{subOrg}/{team}/{repo}',
      titlePattern: '{unit}-{KIND}-{number} {title}',
      numberWidth: 4,
      onDrift: 'overwrite-and-audit',
      lockEdits: false,
      useDrawioMacro: false,
      concurrency: 2,
      privateRepos: { publish: false, access: 'groups', groups: [] },
    });
  });

  it('T-CONF-CFG-3 trims a trailing slash from the base address and reads a Data Center token', () => {
    const s = read({
      ...base,
      baseUrl: 'https://wiki.acme.io/',
      deployment: 'datacenter',
      auth: { datacenter: { pat: 'pat-1' } },
    });
    expect(s?.baseUrl).toBe('https://wiki.acme.io');
    expect(s?.auth).toEqual({ kind: 'datacenter', pat: 'pat-1' });
  });

  it('T-CONF-COV-1 enabled with no allowed spaces fails, and says so', () => {
    expect(() => read({ ...base, enabled: true, allowedSpaces: [] })).toThrow(
      /allowedSpaces/,
    );
  });

  it('T-CONF-CFG-4 a disabled module may have no allowed spaces', () => {
    expect(read({ ...base, allowedSpaces: [] })?.allowedSpaces).toEqual([]);
  });

  it('T-CONF-CFG-5 the default space must be an allowed space', () => {
    expect(() => read({ ...base, defaultSpace: 'OTHER' })).toThrow(
      /defaultSpace/,
    );
    expect(read({ ...base, defaultSpace: 'PAY' })?.defaultSpace).toBe('PAY');
  });

  it.each([
    ['http://acme.atlassian.net/wiki', /https/],
    ['not a url', /baseUrl/],
  ])('T-CONF-CFG-6 refuses the base address %s', (baseUrl, message) => {
    expect(() => read({ ...base, baseUrl })).toThrow(message);
  });

  it('T-CONF-CFG-7 allows plain http for localhost, for tests and a local mock', () => {
    expect(read({ ...base, baseUrl: 'http://localhost:9000' })?.baseUrl).toBe(
      'http://localhost:9000',
    );
  });

  it('T-CONF-CFG-8 the credentials must match the deployment', () => {
    expect(() => read({ ...base, deployment: 'datacenter' })).toThrow(
      /datacenter/,
    );
    expect(() => read({ ...base, auth: { datacenter: { pat: 'x' } } })).toThrow(
      /cloud/,
    );
    expect(() => read({ ...base, auth: {} })).toThrow(/auth/);
  });

  it('T-CONF-CFG-9 refuses a space key that is not a plain key, an unknown mode, and a bad concurrency', () => {
    expect(() => read({ ...base, allowedSpaces: ['A B'] })).toThrow(
      /allowedSpaces/,
    );
    expect(() => read({ ...base, mode: 'sometimes' })).toThrow(/mode/);
    expect(() => read({ ...base, concurrency: 0 })).toThrow(/concurrency/);
    expect(() => read({ ...base, concurrency: 11 })).toThrow(/concurrency/);
  });

  it('T-CONF-CFG-11 a section that is not an object is refused and named', () => {
    expect(() =>
      confluenceSettingsFromConfig(
        new ConfigReader({
          decisionRecords: { publishers: { confluence: 'on' } },
        }),
      ),
    ).toThrow(/confluence\.auth is not valid/);
  });

  it('T-CONF-CFG-12 reads a schedule and labels, so publishing can follow a cron', () => {
    const s = read({
      ...base,
      mode: 'auto',
      schedule: { cron: '0 * * * *' },
      labels: ['decision'],
    });
    expect(s?.mode).toBe('auto');
    expect(s?.schedule).toEqual({ cron: '0 * * * *' });
    expect(s?.labels).toEqual(['decision']);
    expect(() => read({ ...base, labels: [''] })).toThrow(/labels/);
  });

  it('T-CONF-CFG-10 an error never contains the token', () => {
    let message = '';
    try {
      read({ ...base, mode: 'sometimes' });
    } catch (e) {
      message = String(e);
    }
    expect(message).toContain('mode');
    expect(message).not.toContain('tok');
  });
});

describe('org destinations', () => {
  const readOrgs = (orgs: Record<string, Record<string, string>>) =>
    confluenceSettingsFromConfig(
      new ConfigReader({
        decisionRecords: {
          publishers: {
            confluence: {
              baseUrl: 'https://x.atlassian.net/wiki',
              auth: { cloud: { email: 'a@b.c', apiToken: 't' } },
              allowedSpaces: ['ARCH'],
              orgs,
            },
          },
        },
      }),
    );

  it('T-CONF-CFG-17 accepts a space on the allowlist and a parent page id, and refuses another space', () => {
    expect(
      readOrgs({ acme: { space: 'ARCH', parentPageId: '327682' } }),
    ).toBeDefined();
    expect(() => readOrgs({ acme: { space: 'HR' } })).toThrow(
      'orgs.acme.space must be one of allowedSpaces',
    );
    expect(() => readOrgs({ acme: { parentPageId: 'Acme' } })).toThrow('orgs');
  });
});

describe('diagram macros', () => {
  const readMacros = (diagramMacros: Record<string, Record<string, string>>) =>
    confluenceSettingsFromConfig(
      new ConfigReader({
        decisionRecords: {
          publishers: {
            confluence: {
              baseUrl: 'https://x.atlassian.net/wiki',
              auth: { cloud: { email: 'a@b.c', apiToken: 't' } },
              allowedSpaces: ['ARCH'],
              diagramMacros,
            },
          },
        },
      }),
    );

  it('T-CONF-CFG-18 takes a macro per diagram type and refuses an unknown type or an unsafe name', () => {
    expect(
      readMacros({ mermaid: { name: 'mermaid-cloud' } })?.diagramMacros,
    ).toEqual({ mermaid: { name: 'mermaid-cloud' } });
    expect(() => readMacros({ visio: { name: 'v' } })).toThrow('diagramMacros');
    expect(() => readMacros({ mermaid: { name: 'a"><b' } })).toThrow(
      'diagramMacros',
    );
  });
});

describe('OAuth and the Atlassian gateway', () => {
  const cloudId = '11111111-2222-3333-4444-555555555555';
  const oauth = { clientId: 'id', clientSecret: 'very-secret' };
  const readCloud = (cloud: object) => read({ ...base, auth: { cloud } });

  it('T-CONF-CFG-20 reads an OAuth client and sends the calls through the gateway, while links keep the site address', () => {
    expect(readCloud({ cloudId, oauth })).toMatchObject({
      baseUrl: 'https://acme.atlassian.net/wiki',
      apiUrl: `https://api.atlassian.com/ex/confluence/${cloudId}/wiki`,
      auth: { kind: 'cloud-oauth', ...oauth },
    });
  });

  it('T-CONF-CFG-21 a scoped API token goes through the gateway when the cloud id is set, and to the site without it', () => {
    const token = { email: 'svc@acme.io', apiToken: 'tok' };
    expect(readCloud({ cloudId, ...token })?.apiUrl).toBe(
      `https://api.atlassian.com/ex/confluence/${cloudId}/wiki`,
    );
    expect(readCloud(token)?.apiUrl).toBe('https://acme.atlassian.net/wiki');
  });

  it.each([
    ['OAuth without a cloud id', { oauth }, /cloudId/],
    [
      'OAuth and a token together',
      { cloudId, oauth, email: 'a@b.c', apiToken: 'very-secret' },
      /either/,
    ],
    ['an email without a token', { email: 'a@b.c' }, /either/],
    ['nothing', {}, /either/],
    ['a cloud id that is not one', { cloudId: 'a/../b', oauth }, /cloudId/],
  ])('T-CONF-CFG-22 refuses %s and repeats no secret', (_, cloud, message) => {
    let error = '';
    try {
      readCloud(cloud);
    } catch (e) {
      error = String(e);
    }
    expect(error).toMatch(message);
    expect(error).not.toContain('very-secret');
  });
});

describe('private repositories', () => {
  it('T-CONF-CFG-24 are off by default', () => {
    expect(read(base)?.privateRepos).toEqual({
      publish: false,
      access: 'groups',
      groups: [],
    });
  });

  it('T-CONF-CFG-25 need somebody to read them: groups, or the space when the owner says so', () => {
    expect(() => read({ ...base, privateRepos: { publish: true } })).toThrow(
      /privateRepos.groups/,
    );
    for (const ok of [
      { privateRepos: { publish: true, groups: ['eng'] } },
      { privateRepos: { publish: true, access: 'space' } },
      {
        privateRepos: { publish: true },
        orgs: { acme: { readGroups: ['acme'] } },
      },
    ]) {
      expect(read({ ...base, ...ok })?.privateRepos.publish).toBe(true);
    }
    expect(() =>
      read({ ...base, privateRepos: { publish: true, access: 'everyone' } }),
    ).toThrow(/privateRepos/);
  });
});

describe('confluenceInstances', () => {
  it('T-CONF-CFG-26 finds none when no publisher is configured', () => {
    expect(confluenceInstances(new ConfigReader({}))).toEqual([]);
  });
});
