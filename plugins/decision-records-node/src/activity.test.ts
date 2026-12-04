import { identityHash } from './activity';

describe('identityHash', () => {
  it('T-NODE-ACT-1 is deterministic, hex, and changes with salt, scm and login', () => {
    const a = identityHash('salt', 'github', 'octocat');
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(identityHash('salt', 'github', 'octocat')).toBe(a);
    expect(identityHash('other', 'github', 'octocat')).not.toBe(a);
    expect(identityHash('salt', 'gitlab', 'octocat')).not.toBe(a);
    expect(identityHash('salt', 'github', 'monalisa')).not.toBe(a);
  });
  it('T-NODE-ACT-1 does not expose the login', () => {
    expect(identityHash('salt', 'github', 'octocat')).not.toContain('octocat');
  });
});
