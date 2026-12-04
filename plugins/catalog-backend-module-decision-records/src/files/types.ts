import type { RepoRef } from '@backstage-community/plugin-decision-records-node';

/** Read access to the files of a repository (via UrlReader, or from disk for the local provider). @public */
export interface RepoFiles {
  /** branch or ref the files are read from */
  ref(repo: RepoRef): string;
  /** file content, or undefined when the file does not exist */
  readText(repo: RepoRef, path: string): Promise<string | undefined>;
  /** repo-relative paths of all markdown files under a directory ('' = repository root) */
  listMarkdown(repo: RepoRef, dir: string): Promise<string[]>;
}
