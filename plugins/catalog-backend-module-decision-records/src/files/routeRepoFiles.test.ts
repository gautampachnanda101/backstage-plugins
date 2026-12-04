import { RepoRef } from '@gautampachnanda101/plugin-decision-records-node';
import { RepoFiles } from './types';
import { routeRepoFiles } from './routeRepoFiles';

const fake = (tag: string): RepoFiles => ({
  ref: () => `${tag}-ref`,
  readText: async () => `${tag}-text`,
  listMarkdown: async () => [`${tag}.md`],
});
const repo = (host: string): RepoRef => ({
  scm: 'github',
  host,
  owner: 'a',
  name: 'b',
});

describe('routeRepoFiles', () => {
  it('T-CAT-DISC-5 sends the local host to the local reader and everything else to the remote one', async () => {
    const files = routeRepoFiles({
      local: fake('local'),
      localHost: 'github.com',
      remote: fake('remote'),
    });
    expect(files.ref(repo('github.com'))).toBe('local-ref');
    expect(await files.readText(repo('github.com'), 'x')).toBe('local-text');
    expect(await files.listMarkdown(repo('github.com'), '')).toEqual([
      'local.md',
    ]);
    expect(files.ref(repo('gitlab.com'))).toBe('remote-ref');
    expect(await files.readText(repo('gitlab.com'), 'x')).toBe('remote-text');
    expect(await files.listMarkdown(repo('gitlab.com'), '')).toEqual([
      'remote.md',
    ]);
  });

  it('T-CAT-DISC-5 without a local reader everything goes to the remote one', async () => {
    const files = routeRepoFiles({
      localHost: 'github.com',
      remote: fake('remote'),
    });
    expect(files.ref(repo('github.com'))).toBe('remote-ref');
  });

  it('T-SCM-LOC-4 a repository that is read live goes to the remote reader, even on the local host', async () => {
    const files = routeRepoFiles({
      local: fake('local'),
      localHost: 'github.com',
      remote: fake('remote'),
      live: r => r.owner === 'a' && r.name === 'b',
    });
    expect(files.ref(repo('github.com'))).toBe('remote-ref');
    expect(await files.readText(repo('github.com'), 'x')).toBe('remote-text');
    expect(await files.listMarkdown(repo('github.com'), '')).toEqual([
      'remote.md',
    ]);
    expect(files.ref({ ...repo('github.com'), name: 'other' })).toBe(
      'local-ref',
    );
  });
});
