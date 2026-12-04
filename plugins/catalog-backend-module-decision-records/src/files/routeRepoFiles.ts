import type { RepoRef } from '@gautampachnanda101/plugin-decision-records-node';
import type { RepoFiles } from './types';

/** Chooses, per repository, between a local checkout reader (dev and demo) and the UrlReader. @public */
export function routeRepoFiles(parts: {
  local?: RepoFiles;
  localHost: string;
  remote: RepoFiles;
  /** repositories that are read live even on the local host (SCM-LOC-6) */
  live?: (repo: RepoRef) => boolean;
}): RepoFiles {
  const pick = (repo: RepoRef): RepoFiles =>
    parts.local && repo.host === parts.localHost && !parts.live?.(repo)
      ? parts.local
      : parts.remote;
  return {
    ref: repo => pick(repo).ref(repo),
    readText: (repo, path) => pick(repo).readText(repo, path),
    listMarkdown: (repo, dir) => pick(repo).listMarkdown(repo, dir),
  };
}
