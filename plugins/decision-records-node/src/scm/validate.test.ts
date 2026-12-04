import { InputError } from '@backstage/errors';
import { LIMITS } from '../limits';
import { assertValidPullRequest } from './validate';
import { OpenPullRequestRequest } from './types';

const req = (
  over: Partial<OpenPullRequestRequest> = {},
): OpenPullRequestRequest => ({
  repo: { scm: 'github', host: 'github.com', owner: 'a', name: 'b' },
  branchName: 'adr/0001-x',
  title: 't',
  body: 'b',
  commitMessage: 'm',
  files: [{ path: 'docs/adr/0001-x.md', content: '# X' }],
  ...over,
});

describe('assertValidPullRequest', () => {
  it('T-NODE-SCM-1 accepts adr/ and rfc/ branches', () => {
    expect(() => assertValidPullRequest(req())).not.toThrow();
    expect(() =>
      assertValidPullRequest(req({ branchName: 'rfc/0002-y' })),
    ).not.toThrow();
  });

  it.each(['main', 'master', 'feature/x', 'adr', 'ADR/x', ''])(
    'T-NODE-SCM-1 rejects branch %p',
    branchName => {
      expect(() => assertValidPullRequest(req({ branchName }))).toThrow(
        InputError,
      );
    },
  );

  it('T-NODE-SCM-1 rejects more than LIMITS.prFiles files and an empty file list is allowed', () => {
    const many = Array.from({ length: LIMITS.prFiles + 1 }, (_, i) => ({
      path: `a${i}.md`,
      content: 'x',
    }));
    expect(() => assertValidPullRequest(req({ files: many }))).toThrow(/files/);
    expect(() =>
      assertValidPullRequest(req({ files: many.slice(0, LIMITS.prFiles) })),
    ).not.toThrow();
    expect(() => assertValidPullRequest(req({ files: [] }))).not.toThrow();
  });

  it('T-NODE-SCM-1 rejects a file larger than LIMITS.recordBytes', () => {
    const big = { path: 'big.md', content: 'x'.repeat(LIMITS.recordBytes + 1) };
    expect(() => assertValidPullRequest(req({ files: [big] }))).toThrow(
      /too large/,
    );
    expect(() =>
      assertValidPullRequest(
        req({
          files: [{ path: 'ok.md', content: 'x'.repeat(LIMITS.recordBytes) }],
        }),
      ),
    ).not.toThrow();
  });

  it.each(['../evil.md', '/abs.md', 'a/../../b.md', 'a\\b.md', ''])(
    'T-NODE-SCM-1 rejects path %p',
    path => {
      expect(() =>
        assertValidPullRequest(req({ files: [{ path, content: 'x' }] })),
      ).toThrow(/path/);
    },
  );
});
