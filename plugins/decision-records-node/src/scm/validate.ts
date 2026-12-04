import { InputError } from '@backstage/errors';
import { LIMITS } from '../limits';
import type { OpenPullRequestRequest } from './types';

const BRANCH = /^(adr|rfc)\/\S+$/;

function assertSafePath(path: string): void {
  if (
    !path ||
    path.startsWith('/') ||
    path.includes('\\') ||
    path.split('/').includes('..')
  ) {
    throw new InputError(
      `Invalid file path "${path}": paths must be relative to the repository root`,
    );
  }
}

/**
 * Checks shared by every provider's openPullRequest (NODE-SCM-1 … NODE-SCM-3): branches are `adr/…` or
 * `rfc/…` (never a default branch), at most `LIMITS.prFiles` files, each at most `LIMITS.recordBytes`.
 * @public
 */
export function assertValidPullRequest(req: OpenPullRequestRequest): void {
  if (!BRANCH.test(req.branchName)) {
    throw new InputError(
      `Branch "${req.branchName}" must start with "adr/" or "rfc/"`,
    );
  }
  if (req.files.length > LIMITS.prFiles) {
    throw new InputError(
      `A pull request may change at most ${LIMITS.prFiles} files`,
    );
  }
  for (const f of req.files) {
    assertSafePath(f.path);
    if (f.content.length > LIMITS.recordBytes) {
      throw new InputError(`File "${f.path}" is too large`);
    }
  }
}
