import type { RepoRef } from '@backstage-community/plugin-decision-records-node';
import type { RepoFiles } from './types';

/** Chooses, per repository, between a local checkout reader (dev and demo) and the UrlReader. @public */
export function routeRepoFiles(parts: {
  local?: RepoFiles;
  localHost: string;
  remote: RepoFiles;
}): RepoFiles {
  const pick = (repo: RepoRef): RepoFiles =>
    parts.local && repo.host === parts.localHost ? parts.local : parts.remote;
  return {
    ref: repo => pick(repo).ref(repo),
    readText: (repo, path) => pick(repo).readText(repo, path),
    listMarkdown: (repo, dir) => pick(repo).listMarkdown(repo, dir),
  };
}
