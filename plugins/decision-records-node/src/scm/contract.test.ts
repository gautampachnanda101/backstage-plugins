import { scmProviderContract } from '../testUtils';
import { ScmProvider } from './types';
import { assertValidPullRequest } from './validate';

// a minimal in-memory provider proves that the contract suite itself works
const fake = (): ScmProvider => ({
  type: 'github',
  supports: h => h === 'github.com',
  async *listRepositories() {},
  getHeadSha: async () => 'a'.repeat(40),
  getVisibility: async () => 'public',
  getRepoMetadata: async () => ({ topics: [], archived: false }),
  getActivity: async () => ({
    cursor: 'c',
    commits: [],
    pullRequests: [],
    branches: [],
  }),
  openPullRequest: async req => {
    assertValidPullRequest(req);
    return {
      url: 'https://github.com/a/b/pull/1',
      number: 1,
      branch: req.branchName,
    };
  },
  verifyWebhook: () => ({ ok: false, reason: 'unsupported' }),
  toRepoEvent: () => undefined,
});

scmProviderContract('fake provider', () => ({
  provider: fake(),
  repo: { scm: 'github', host: 'github.com', owner: 'a', name: 'b' },
}));

it('is built on a fake that claims only github.com', () => {
  const provider = fake();
  expect(provider.supports('github.com')).toBe(true);
  expect(provider.supports('gitlab.com')).toBe(false);
});
