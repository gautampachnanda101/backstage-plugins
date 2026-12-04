/* eslint-disable jest/no-export -- this file is a shared contract-test helper that other packages import */
import { InputError } from '@backstage/errors';
import { LIMITS } from './limits';
import type { RepoRef } from './repoRef';
import type { ScmProvider } from './scm/types';

export type * from './scm/types';
export type * from './repoRef';
export type * from './activity';

/**
 * Contract tests every `ScmProvider` must pass (SCM-ALL-1). Call it inside a Jest test file.
 * @public
 */
export function scmProviderContract(
  name: string,
  make: () => { provider: ScmProvider; repo: RepoRef },
): void {
  describe(`${name} satisfies the ScmProvider contract`, () => {
    const pr = (over: Record<string, unknown>) => ({
      branchName: 'adr/0001-x',
      title: 't',
      body: 'b',
      commitMessage: 'm',
      files: [{ path: 'docs/adr/0001-x.md', content: '# X' }],
      ...over,
    });

    it('supports the host of its repositories', () => {
      const { provider, repo } = make();
      expect(provider.supports(repo.host)).toBe(true);
      expect([
        'github',
        'gitlab',
        'bitbucketCloud',
        'bitbucketServer',
        'azure',
      ]).toContain(provider.type);
    });

    it('rejects branches that do not start with adr/ or rfc/ (never a default branch)', async () => {
      const { provider, repo } = make();
      for (const branchName of ['main', 'master', 'feature/x']) {
        await expect(
          provider.openPullRequest({ repo, ...pr({ branchName }) }),
        ).rejects.toBeInstanceOf(InputError);
      }
    });

    it('rejects too many files and oversize files', async () => {
      const { provider, repo } = make();
      const many = Array.from({ length: LIMITS.prFiles + 1 }, (_, i) => ({
        path: `f${i}.md`,
        content: 'x',
      }));
      await expect(
        provider.openPullRequest({ repo, ...pr({ files: many }) }),
      ).rejects.toBeInstanceOf(InputError);
      const big = [
        { path: 'big.md', content: 'x'.repeat(LIMITS.recordBytes + 1) },
      ];
      await expect(
        provider.openPullRequest({ repo, ...pr({ files: big }) }),
      ).rejects.toBeInstanceOf(InputError);
    });

    it('reports a visibility value and rejects unverifiable webhooks', async () => {
      const { provider, repo } = make();
      expect(['public', 'internal', 'private']).toContain(
        await provider.getVisibility(repo),
      );
      const v = provider.verifyWebhook(
        { headers: {}, rawBody: Buffer.alloc(0) },
        [],
      );
      expect(v.ok).toBe(false);
    });
  });
}
