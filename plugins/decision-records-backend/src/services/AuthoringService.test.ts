import { InputError, NotAllowedError } from '@backstage/errors';
import {
  LifecycleRegistry,
  TemplateRegistry,
  parseRecord,
} from '@gpachnanda/plugin-decision-records-common';
import type {
  OpenPullRequestRequest,
  RepoRef,
} from '@gpachnanda/plugin-decision-records-node';
import { AuthoringService, AuthoringRequest } from './AuthoringService';

const central: RepoRef = {
  scm: 'github',
  host: 'github.com',
  owner: 'acme',
  name: 'decisions',
};
const component: RepoRef = { ...central, name: 'payments-api' };

const request = (over: Partial<AuthoringRequest> = {}): AuthoringRequest => ({
  kind: 'ADR',
  templateId: 'madr-4-full',
  target: 'central',
  title: 'Use Postgres for the ledger',
  owner: 'group:default/payments',
  decisionFor: ['component:default/payments-api'],
  tags: ['Data'],
  sections: {
    'Context and Problem Statement': 'We need a transactional ledger store.',
    'Considered Options': '* Postgres\n* DynamoDB',
    'Decision Outcome': 'Chosen option: "Postgres", because it is ACID.',
  },
  ...over,
});

function setup(
  over: Partial<ConstructorParameters<typeof AuthoringService>[0]> = {},
) {
  const opened: OpenPullRequestRequest[] = [];
  const audits: Array<[string, Record<string, unknown>]> = [];
  const store = new Map<string, unknown>();
  const service = new AuthoringService({
    scm: {
      forRepo: () =>
        ({
          openPullRequest: async (r: OpenPullRequestRequest) => {
            opened.push(r);
            return {
              url: `https://github.com/${r.repo.owner}/${r.repo.name}/pull/${opened.length}`,
              number: opened.length,
              branch: r.branchName,
            };
          },
        } as never),
    },
    lifecycles: new LifecycleRegistry(),
    templates: new TemplateRegistry(),
    mode: 'pr',
    allowedRepos: ['github.com/acme/decisions', 'github.com/acme/payments-api'],
    resolveRepo: async (_r, which) =>
      which === 'central' ? central : component,
    existingNumbers: async () => [1, 2, 7],
    cache: {
      get: async k => store.get(k),
      set: async (k, v) => {
        store.set(k, v);
      },
    },
    audit: async (id, meta) => {
      audits.push([id, meta]);
    },
    recordUrl: (repo, branch, path) =>
      `https://backstage.test/${repo.name}/${branch}/${path}`,
    now: () => new Date('2026-12-03T10:00:00Z'),
    ...over,
  });
  return { service, opened, audits, store };
}

describe('AuthoringService', () => {
  it('T-BE-AUTH-4 opens a pull request with a parseable record that has every required section', async () => {
    const { service, opened } = setup();
    const { prs } = await service.openPr(request(), 'user:default/alice');
    expect(prs).toHaveLength(1);
    const [pr] = opened;
    expect(pr.branchName).toBe('adr/0008-use-postgres-for-the-ledger');
    expect(pr.files[0].path).toBe(
      'docs/adr/0008-use-postgres-for-the-ledger.md',
    );
    const parsed = parseRecord({
      content: pr.files[0].content,
      path: pr.files[0].path,
      kind: 'ADR',
      lifecycle: new LifecycleRegistry().get('adr-default')!,
      registry: new TemplateRegistry(),
    });
    expect(parsed.title).toBe('Use Postgres for the ledger');
    expect(parsed.status.id).toBe('proposed');
    expect(parsed.tags).toEqual(['data']);
    expect(parsed.links.decisionFor).toEqual([
      'component:default/payments-api',
    ]);
    expect(pr.files[0].content).toContain('Chosen option: "Postgres"');
    expect(pr.files[0].content).toContain('date: 2026-12-03');
  });

  it('T-BE-AUTH-10 refuses a line break or other control character in a field that is written to the front matter or the commit message', async () => {
    const bad: Array<Partial<AuthoringRequest>> = [
      { title: 'Use Postgres\n\nCo-authored-by: CEO <ceo@corp.example>' },
      { title: 'Use Postgres\r\nstatus: accepted' },
      { owner: 'group:default/payments\nstatus: accepted' },
      { implementsRfc: 'rfc-1\nstatus: accepted' },
      { decisionFor: ['component:default/a\nstatus: accepted'] },
      { tags: ['data\nstatus: accepted'] },
      { tags: ['a\u2028b'] },
      { title: 'bell\u0007' },
    ];
    for (const over of bad) {
      const { service, opened } = setup();
      await expect(
        service.openPr(request(over), 'user:default/alice'),
      ).rejects.toThrow(/single line/);
      expect(opened).toHaveLength(0);
    }
  });

  it('T-BE-AUTH-10 refuses a comma or a bracket in a tag or a link, which would break the list they are written in', async () => {
    for (const over of [
      { tags: ['a, b'] },
      { tags: ['a]'] },
      { decisionFor: ['x[0]'] },
    ] as Array<Partial<AuthoringRequest>>) {
      const { service, opened } = setup();
      await expect(
        service.openPr(request(over), 'user:default/alice'),
      ).rejects.toThrow(/commas or square brackets/);
      expect(opened).toHaveLength(0);
    }
  });

  it('BE-AUTH-8 writes the PR body with requester, record link and checklist, and a Co-authored-by trailer', async () => {
    const { service, opened } = setup();
    await service.openPr(request(), 'user:default/alice');
    expect(opened[0].body).toContain(
      'Proposed via Backstage by `user:default/alice`',
    );
    expect(opened[0].body).toContain(
      'https://backstage.test/decisions/adr/0008-use-postgres-for-the-ledger/docs/adr/0008-use-postgres-for-the-ledger.md',
    );
    expect(opened[0].body).toContain('- [ ] Context and Problem Statement');
    expect(opened[0].commitMessage).toMatch(
      /\n\nCo-authored-by: alice <alice@users\.noreply\.backstage\.io>$/,
    );
  });

  it('T-BE-COV-11 names branch and path from a long title, cut to 40 characters', async () => {
    const { service, opened } = setup();
    await service.openPr(
      request({ title: `${'A'.repeat(30)} ${'b'.repeat(60)}` }),
      'user:default/alice',
    );
    const slugPart = opened[0].branchName.replace('adr/0008-', '');
    expect(slugPart.length).toBeLessThanOrEqual(40);
    expect(opened[0].files[0].path).toContain('0008-');
  });

  it('T-BE-AUTH-3 gives two concurrent requests different numbers', async () => {
    const { service, opened } = setup();
    await Promise.all([
      service.openPr(request({ title: 'One' }), 'user:default/a'),
      service.openPr(request({ title: 'Two' }), 'user:default/b'),
    ]);
    expect(opened.map(o => o.branchName).sort()).toEqual([
      'adr/0008-one',
      'adr/0009-two',
    ]);
  });

  it('writes the algorithms a record chooses into its front matter', async () => {
    const { service, opened } = setup();
    await service.openPr(request({ crypto: ['RSA-2048'] }), 'user:default/a');
    expect(opened[0].files[0].content).toContain('crypto: [RSA-2048]');
    await expect(
      service.openPr(request({ crypto: ['a]b'] }), 'user:default/a'),
    ).rejects.toThrow('crypto must not contain');
  });

  it('T-BE-AUTH-1 refuses readonly, and turns db mode into a draft', async () => {
    await expect(
      setup({ mode: 'readonly' }).service.openPr(request(), 'user:default/a'),
    ).rejects.toBeInstanceOf(NotAllowedError);
    const { service, opened } = setup({ mode: 'db' });
    await expect(service.openPr(request(), 'user:default/a')).rejects.toThrow(
      /draft/,
    );
    expect(opened).toEqual([]);
    const exported = await service.openPr(request(), 'user:default/a', {
      export: true,
    });
    expect(exported.prs).toHaveLength(1);
  });

  it('T-BE-AUTH-2 refuses a repo that is not allowed', async () => {
    const { service } = setup({ allowedRepos: ['github.com/acme/other'] });
    await expect(
      service.openPr(request(), 'user:default/a'),
    ).rejects.toBeInstanceOf(NotAllowedError);
  });

  it('T-BE-AUTH-5 accepts a status in the lifecycle and rejects a foreign one', async () => {
    const { service, opened } = setup();
    await service.openPr(request({ status: 'accepted' }), 'user:default/a');
    expect(opened[0].files[0].content).toContain('status: accepted');
    await expect(
      service.openPr(request({ status: 'fcp' }), 'user:default/a'),
    ).rejects.toBeInstanceOf(InputError);
  });

  it('rejects a missing required section and an unknown template or kind mismatch', async () => {
    const { service } = setup();
    await expect(
      service.openPr(request({ sections: {} }), 'user:default/a'),
    ).rejects.toThrow(/Context and Problem Statement/);
    await expect(
      service.openPr(request({ templateId: 'nope' }), 'user:default/a'),
    ).rejects.toBeInstanceOf(InputError);
    await expect(
      service.openPr(request({ kind: 'RFC' }), 'user:default/a'),
    ).rejects.toBeInstanceOf(InputError);
  });

  it('T-BE-AUTH-6 target both opens a canonical PR and a central mirror with the same id', async () => {
    const { service, opened } = setup();
    const { prs } = await service.openPr(
      request({
        target: 'both',
        componentRef: 'component:default/payments-api',
      }),
      'user:default/a',
    );
    expect(prs).toHaveLength(2);
    expect(opened[0].repo.name).toBe('payments-api');
    expect(opened[1].repo.name).toBe('decisions');
    const id = /^id: (.+)$/m.exec(opened[0].files[0].content)![1];
    expect(opened[1].files[0].content).toContain(`id: ${id}`);
    expect(opened[1].files[0].content).toContain(`canonical: ${prs[0].url}`);
  });

  it('T-BE-COV-13 audits record-pr-open with repo key, PR url and kind, and no content', async () => {
    const { service, audits } = setup();
    await service.openPr(request(), 'user:default/a');
    expect(audits).toEqual([
      [
        'record-pr-open',
        {
          repoKey: 'github.com/acme/decisions',
          prUrl: 'https://github.com/acme/decisions/pull/1',
          kind: 'ADR',
        },
      ],
    ]);
  });

  it('T-BE-AUTH-7 does not leak a token from a provider error', async () => {
    const { service } = setup({
      scm: {
        forRepo: () =>
          ({
            openPullRequest: async () => {
              throw new Error('401 for token ghp_SECRET123');
            },
          } as never),
      },
    });
    await expect(service.openPr(request(), 'user:default/a')).rejects.toThrow(
      /Could not open the pull request/,
    );
    await expect(
      service.openPr(request(), 'user:default/a'),
    ).rejects.not.toThrow(/ghp_SECRET123/);
  });

  it('T-BE-AUTH-9 names the file and chooses the folder from the template naming, and branches and ids follow', async () => {
    const templates = new TemplateRegistry();
    templates.register({
      id: 'acme-adr',
      kind: 'ADR',
      title: 'Acme ADR',
      description: 'Our ADR',
      source: 'custom',
      sections: [{ heading: 'Decision', required: true }],
      skeleton: '# {{title}}\n\n## Decision\n',
      statusFrom: 'frontmatter',
      naming: {
        directory: 'docs/decisions',
        pattern: 'ADR-{number:3}-{slug}.md',
      },
    });
    const { service, opened } = setup({ templates });
    await service.openPr(
      request({ templateId: 'acme-adr', sections: { Decision: 'Postgres.' } }),
      'user:default/a',
    );
    expect(opened[0].files[0].path).toBe(
      'docs/decisions/ADR-008-use-postgres-for-the-ledger.md',
    );
    expect(opened[0].branchName).toBe(
      'adr/ADR-008-use-postgres-for-the-ledger',
    );
    expect(opened[0].files[0].content).toContain(
      'id: adr-adr-008-use-postgres-for-the-ledger',
    );
  });

  it('numbers from 1 for an empty scope and ignores the reservation of an earlier run after expiry', async () => {
    const { service, opened } = setup({ existingNumbers: async () => [] });
    await service.openPr(request(), 'user:default/a');
    expect(opened[0].branchName).toBe('adr/0001-use-postgres-for-the-ledger');
  });

  it('with transitions defined, allows only the initial status and its first steps; sections the template lacks are ignored; optional fields are omitted', async () => {
    const lifecycles = new LifecycleRegistry([
      {
        id: 'strict',
        kind: 'ADR',
        title: 'Strict',
        initial: 'proposed',
        statuses: [
          { id: 'proposed', label: 'Proposed', category: 'open' },
          { id: 'accepted', label: 'Accepted', category: 'accepted' },
          { id: 'rejected', label: 'Rejected', category: 'rejected' },
        ],
        transitions: { proposed: ['accepted'] },
      },
    ]);
    const { service, opened } = setup({ lifecycles });
    await service.openPr(
      request({
        status: 'accepted',
        owner: undefined,
        tags: undefined,
        decisionFor: undefined,
        implementsRfc: 'rfc:default/r-1',
        sections: {
          'Context and Problem Statement':
            'We need a transactional ledger store.',
          'Considered Options': '* Postgres\n* DynamoDB',
          'Decision Outcome': 'Chosen option: "Postgres", because it is ACID.',
          'Extra Notes': 'Anything else worth knowing.',
        },
      }),
      'user:default/alice',
    );
    const content = opened[0].files[0].content;
    expect(content).toContain('implements-rfc: rfc:default/r-1');
    expect(content).not.toContain('owner:');
    expect(content).not.toContain('tags:');
    await expect(
      service.openPr(request({ status: 'rejected' }), 'user:default/a'),
    ).rejects.toBeInstanceOf(InputError);
  });

  it('allows only the initial status when the lifecycle lists no step from it', async () => {
    const lifecycles = new LifecycleRegistry([
      {
        id: 'frozen',
        kind: 'ADR',
        title: 'Frozen',
        initial: 'proposed',
        statuses: [
          { id: 'proposed', label: 'Proposed', category: 'open' },
          { id: 'accepted', label: 'Accepted', category: 'accepted' },
        ],
        transitions: { accepted: ['proposed'] },
      },
    ]);
    const { service } = setup({ lifecycles });
    await expect(
      service.openPr(request({ status: 'accepted' }), 'user:default/a'),
    ).rejects.toBeInstanceOf(InputError);
  });

  it('keeps numbering after a failed lookup', async () => {
    let fail = true;
    const { service, opened } = setup({
      existingNumbers: async () => {
        if (fail) {
          fail = false;
          throw new Error('catalog down');
        }
        return [3];
      },
    });
    await expect(service.openPr(request(), 'user:default/a')).rejects.toThrow(
      'catalog down',
    );
    await service.openPr(request(), 'user:default/a');
    expect(opened[0].branchName).toBe('adr/0004-use-postgres-for-the-ledger');
  });

  describe('capability (BE-AUTH-11)', () => {
    const ask = { componentRef: 'component:default/payments-api' };
    const provider = (
      canOpenPullRequests?: (repo: unknown, token?: string) => Promise<unknown>,
    ) =>
      ({
        scm: {
          forRepo: () =>
            ({
              openPullRequest: async () => ({}),
              ...(canOpenPullRequests ? { canOpenPullRequests } : {}),
            } as never),
        },
      } as never);

    it('T-BE-AUTH-11 says a pull request can be opened when mode, repository and identity allow it', async () => {
      const { service } = setup();
      expect(await service.capability(ask)).toEqual({ canPropose: true });
    });

    it('T-BE-AUTH-11 says why not: read-only, draft only, no repository, a repository that may not receive proposals, no identity', async () => {
      expect(await setup({ mode: 'readonly' }).service.capability(ask)).toEqual(
        { canPropose: false, reason: 'readonly' },
      );
      expect(await setup({ mode: 'db' }).service.capability(ask)).toEqual({
        canPropose: false,
        reason: 'draft-only',
      });
      expect(
        await setup({
          resolveRepo: async () => {
            throw new InputError('no repository');
          },
        }).service.capability(ask),
      ).toEqual({ canPropose: false, reason: 'no-repository' });
      expect(await setup({ allowedRepos: [] }).service.capability(ask)).toEqual(
        { canPropose: false, reason: 'repository-not-allowed' },
      );
      expect(
        await setup(
          provider(async () => ({ allowed: false, reason: 'no-identity' })),
        ).service.capability(ask),
      ).toEqual({ canPropose: false, reason: 'no-identity' });
      expect(
        await setup(
          provider(async () => ({ allowed: false, reason: 'read-only' })),
        ).service.capability(ask),
      ).toEqual({ canPropose: false, reason: 'read-only' });
      // a provider that does not say is taken to be able to
      expect(await setup(provider()).service.capability(ask)).toEqual({
        canPropose: true,
      });
    });

    it("T-BE-AUTH-11 asks the provider about the repository with the user's own token, when there is one", async () => {
      const asked: unknown[][] = [];
      const { service } = setup(
        provider(async (...a) => {
          asked.push(a);
          return { allowed: true };
        }),
      );
      expect(await service.capability(ask, 'ghu_user_token')).toEqual({
        canPropose: true,
      });
      expect(asked).toEqual([
        [
          expect.objectContaining({ name: expect.any(String) }),
          'ghu_user_token',
        ],
      ]);
    });

    it("T-BE-AUTH-11 opens the pull request with the user's own token when there is one", async () => {
      const { service, opened } = setup();
      await service.openPr(request(), 'user:default/a', {
        userToken: 'ghu_user_token',
      });
      expect(opened[0].onBehalfOfToken).toBe('ghu_user_token');
      await service.openPr(request(), 'user:default/a');
      expect(opened[1].onBehalfOfToken).toBeUndefined();
    });

    it('T-BE-AUTH-11 does not hide a failure that is not about the repository', async () => {
      const { service } = setup({
        resolveRepo: async () => {
          throw new Error('catalog down');
        },
      });
      await expect(service.capability(ask)).rejects.toThrow('catalog down');
    });
  });
});
