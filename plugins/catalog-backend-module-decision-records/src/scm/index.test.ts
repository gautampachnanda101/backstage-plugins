import * as scm from './index';

describe('scm exports', () => {
  it('T-SCM-ALL-4 exposes the host gate and the GitHub provider as public API', () => {
    const exported = {
      CircuitOpenError: scm.CircuitOpenError,
      GithubAppAuthor: scm.GithubAppAuthor,
      GithubScmProvider: scm.GithubScmProvider,
      HostGate: scm.HostGate,
      createAppJwt: scm.createAppJwt,
      githubWebhookSecrets: scm.githubWebhookSecrets,
      privateKeySigner: scm.privateKeySigner,
      vaultTransitSigner: scm.vaultTransitSigner,
    };
    expect(Object.keys(scm).sort()).toEqual(Object.keys(exported).sort());
    expect(Object.values(exported).every(v => typeof v === 'function')).toBe(
      true,
    );
    expect(new scm.CircuitOpenError('github.com')).toBeInstanceOf(Error);
  });
});
