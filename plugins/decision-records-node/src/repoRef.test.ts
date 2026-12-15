import { ConfigReader } from '@backstage/config';
import { ScmIntegrations } from '@backstage/integration';
import { RepoRef, fileUrl, parseRepoUrl, repoKey, repoSlug } from './repoRef';

const integrations = ScmIntegrations.fromConfig(
  new ConfigReader({
    integrations: {
      github: [{ host: 'github.com' }, { host: 'ghe.acme.io' }],
      gitlab: [
        { host: 'gitlab.com' },
        { host: 'gitlab.acme.io', apiBaseUrl: 'https://gitlab.acme.io/api/v4' },
      ],
      bitbucketCloud: [{ username: 'u', appPassword: 'p' }],
      bitbucketServer: [
        { host: 'bb.acme.io', apiBaseUrl: 'https://bb.acme.io/rest/api/1.0' },
      ],
      azure: [{ host: 'dev.azure.com' }, { host: 'tfs.acme.io' }],
    },
  }),
);

describe('parseRepoUrl', () => {
  const cases: Array<[string, string, Partial<RepoRef>]> = [
    [
      'github repo',
      'https://github.com/adr/madr',
      { scm: 'github', host: 'github.com', owner: 'adr', name: 'madr' },
    ],
    [
      'github tree url',
      'https://github.com/backstage/backstage/tree/master/docs/architecture-decisions',
      { scm: 'github', owner: 'backstage', name: 'backstage' },
    ],
    [
      'github blob url',
      'https://github.com/a/b/blob/main/x.md',
      { scm: 'github', owner: 'a', name: 'b' },
    ],
    [
      'github .git suffix',
      'https://github.com/a/b.git',
      { scm: 'github', name: 'b' },
    ],
    [
      'GHES',
      'https://ghe.acme.io/org/svc/tree/main',
      { scm: 'github', host: 'ghe.acme.io', owner: 'org', name: 'svc' },
    ],
    [
      'gitlab repo',
      'https://gitlab.com/acme/svc',
      { scm: 'gitlab', owner: 'acme', name: 'svc' },
    ],
    [
      'gitlab subgroups with /-/tree',
      'https://gitlab.acme.io/fin/pay/core/-/tree/main/docs',
      { scm: 'gitlab', host: 'gitlab.acme.io', owner: 'fin/pay', name: 'core' },
    ],
    [
      'gitlab blob without dash',
      'https://gitlab.com/g/s/r/blob/main/x.md',
      { scm: 'gitlab', owner: 'g/s', name: 'r' },
    ],
    [
      'bitbucket cloud',
      'https://bitbucket.org/ws/repo/src/main/doc',
      {
        scm: 'bitbucketCloud',
        host: 'bitbucket.org',
        owner: 'ws',
        name: 'repo',
      },
    ],
    [
      'bitbucket server browse',
      'https://bb.acme.io/projects/PRJ/repos/svc/browse/doc',
      { scm: 'bitbucketServer', owner: 'PRJ', name: 'svc' },
    ],
    [
      'bitbucket server scm clone',
      'https://bb.acme.io/scm/PRJ/svc.git',
      { scm: 'bitbucketServer', owner: 'PRJ', name: 'svc' },
    ],
    [
      'azure services',
      'https://dev.azure.com/acme/consumer/_git/web',
      {
        scm: 'azure',
        host: 'dev.azure.com',
        owner: 'acme/consumer',
        name: 'web',
      },
    ],
    [
      'azure server',
      'https://tfs.acme.io/DefaultCollection/proj/_git/svc?path=/docs',
      {
        scm: 'azure',
        host: 'tfs.acme.io',
        owner: 'DefaultCollection/proj',
        name: 'svc',
      },
    ],
  ];
  it.each(cases)('T-NODE-REPO-1 %s', (_n, url, expected) => {
    expect(parseRepoUrl(url, integrations)).toMatchObject(expected);
  });

  it('T-NODE-REPO-1 returns undefined for unsupported hosts, bad URLs and too-short paths', () => {
    expect(
      parseRepoUrl('https://example.org/a/b', integrations),
    ).toBeUndefined();
    expect(parseRepoUrl('not a url', integrations)).toBeUndefined();
    expect(
      parseRepoUrl('https://github.com/onlyowner', integrations),
    ).toBeUndefined();
    expect(
      parseRepoUrl('https://dev.azure.com/acme/consumer', integrations),
    ).toBeUndefined();
    expect(
      parseRepoUrl('https://bb.acme.io/projects/PRJ', integrations),
    ).toBeUndefined();
    expect(
      parseRepoUrl('https://bitbucket.org/ws', integrations),
    ).toBeUndefined();
    expect(
      parseRepoUrl('https://gitlab.com/solo', integrations),
    ).toBeUndefined();
  });
});

describe('repoKey / repoSlug', () => {
  const r = (over: Partial<RepoRef> = {}): RepoRef => ({
    scm: 'github',
    host: 'GitHub.com',
    owner: 'ACme',
    name: 'Pay_API',
    ...over,
  });
  it('T-NODE-REPO-2 repoKey is host/owner/name lower-cased', () => {
    expect(repoKey(r())).toBe('github.com/acme/pay_api');
  });
  it('T-NODE-REPO-2 repoSlug is the slugged name, or owner-name on a collision', () => {
    expect(repoSlug(r())).toBe('pay-api');
    expect(repoSlug(r(), s => s === 'pay-api')).toBe('acme-pay-api');
    expect(repoSlug(r(), () => false)).toBe('pay-api');
  });
});

describe('fileUrl', () => {
  const base = { owner: 'o', name: 'n', host: 'h.io' };
  it('T-NODE-REPO-1 builds browse and edit URLs for every SCM', () => {
    expect(fileUrl({ ...base, scm: 'github' }, 'main', 'docs/a.md')).toBe(
      'https://h.io/o/n/blob/main/docs/a.md',
    );
    expect(
      fileUrl({ ...base, scm: 'github' }, 'main', 'docs/a.md', 'edit'),
    ).toBe('https://h.io/o/n/edit/main/docs/a.md');
    expect(
      fileUrl({ ...base, scm: 'gitlab', owner: 'g/s' }, 'main', 'a.md'),
    ).toBe('https://h.io/g/s/n/-/blob/main/a.md');
    expect(fileUrl({ ...base, scm: 'gitlab' }, 'main', 'a.md', 'edit')).toBe(
      'https://h.io/o/n/-/edit/main/a.md',
    );
    expect(fileUrl({ ...base, scm: 'bitbucketCloud' }, 'main', 'a.md')).toBe(
      'https://h.io/o/n/src/main/a.md',
    );
    expect(fileUrl({ ...base, scm: 'bitbucketServer' }, 'main', 'a.md')).toBe(
      'https://h.io/projects/o/repos/n/browse/a.md?at=main',
    );
    expect(
      fileUrl({ ...base, scm: 'azure', owner: 'org/proj' }, 'main', 'a.md'),
    ).toBe('https://h.io/org/proj/_git/n?path=%2Fa.md&version=GBmain');
  });
  it('T-NODE-REPO-1 encodes unsafe characters in paths', () => {
    expect(fileUrl({ ...base, scm: 'github' }, 'main', 'docs/a b#c.md')).toBe(
      'https://h.io/o/n/blob/main/docs/a%20b%23c.md',
    );
  });
});

describe('owner and name by SCM (edge cases)', () => {
  const parse = (url: string) => parseRepoUrl(url, integrations);
  const ownerName = (url: string) => {
    const r = parse(url);
    return r && { owner: r.owner, name: r.name };
  };

  it('T-NODE-REPO-1 github and bitbucket cloud take the first two segments and drop a .git suffix', () => {
    expect(ownerName('https://github.com/acme/pay.git')).toEqual({
      owner: 'acme',
      name: 'pay',
    });
    expect(ownerName('https://github.com/acme/pay/blob/main/a.md')).toEqual({
      owner: 'acme',
      name: 'pay',
    });
    expect(ownerName('https://bitbucket.org/ws/repo.git')).toEqual({
      owner: 'ws',
      name: 'repo',
    });
  });

  it('T-NODE-REPO-1 gitlab keeps every group in the owner and stops at a route marker', () => {
    expect(ownerName('https://gitlab.com/a/b/c/repo')).toEqual({
      owner: 'a/b/c',
      name: 'repo',
    });
    expect(ownerName('https://gitlab.com/a/b/repo.git')).toEqual({
      owner: 'a/b',
      name: 'repo',
    });
    expect(
      ownerName('https://gitlab.com/a/repo/-/blob/main/docs/x.md'),
    ).toEqual({ owner: 'a', name: 'repo' });
    expect(ownerName('https://gitlab.com/a/b/repo/-/tree/main/docs')).toEqual({
      owner: 'a/b',
      name: 'repo',
    });
  });

  it('T-NODE-REPO-1 bitbucket server reads both the browse form and the clone form, and refuses a path that is too short', () => {
    expect(
      ownerName('https://bb.acme.io/projects/PRJ/repos/svc/browse'),
    ).toEqual({ owner: 'PRJ', name: 'svc' });
    expect(ownerName('https://bb.acme.io/scm/prj/svc.git')).toEqual({
      owner: 'prj',
      name: 'svc',
    });
    expect(parse('https://bb.acme.io/projects/PRJ/repos')).toBeUndefined();
    expect(parse('https://bb.acme.io/scm/prj')).toBeUndefined();
    expect(parse('https://bb.acme.io/other/x/y')).toBeUndefined();
  });

  it('T-NODE-REPO-1 azure joins the organisation and project, and needs a name after _git', () => {
    expect(ownerName('https://dev.azure.com/acme/proj/_git/repo')).toEqual({
      owner: 'acme/proj',
      name: 'repo',
    });
    expect(
      ownerName('https://dev.azure.com/acme/proj/_git/repo?path=/docs'),
    ).toEqual({ owner: 'acme/proj', name: 'repo' });
    expect(parse('https://dev.azure.com/acme/_git/repo')).toBeUndefined();
    expect(parse('https://dev.azure.com/acme/proj/_git')).toBeUndefined();
    expect(parse('https://dev.azure.com/acme/proj/repo')).toBeUndefined();
  });
});
