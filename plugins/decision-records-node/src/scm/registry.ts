import { NotFoundError } from '@backstage/errors';
import type { RepoRef } from '../repoRef';
import type { ScmProvider } from './types';

/** @public */
export class ScmProviderRegistry {
  private readonly providers: ScmProvider[] = [];

  register(p: ScmProvider): void {
    this.providers.push(p);
  }

  forRepo(repo: RepoRef): ScmProvider {
    const p = this.providers.find(
      x => x.type === repo.scm && x.supports(repo.host),
    );
    if (!p) {
      throw new NotFoundError(`No SCM provider supports host "${repo.host}"`);
    }
    return p;
  }

  all(): ScmProvider[] {
    return [...this.providers];
  }
}
