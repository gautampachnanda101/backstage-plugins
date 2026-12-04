import type { UrlReaderService } from '@backstage/backend-plugin-api';
import {
  RepoRef,
  fileUrl,
} from '@backstage-community/plugin-decision-records-node';
import type { RepoFiles } from './types';

/** Reads repository files through Backstage's `UrlReaderService` (GitHub, GitLab, Bitbucket, Azure). @public */
export class UrlReaderRepoFiles implements RepoFiles {
  constructor(private readonly reader: UrlReaderService) {}

  ref(repo: RepoRef): string {
    return repo.defaultBranch ?? 'main';
  }

  async readText(repo: RepoRef, path: string): Promise<string | undefined> {
    try {
      const res = await this.reader.readUrl(
        fileUrl(repo, this.ref(repo), path),
      );
      return (await res.buffer()).toString('utf8');
    } catch (e) {
      if ((e as Error).name === 'NotFoundError') return undefined;
      throw e;
    }
  }

  async listMarkdown(repo: RepoRef, dir: string): Promise<string[]> {
    const ref = this.ref(repo);
    const glob = dir ? `${dir.replace(/\/+$/, '')}/**/*.md` : '**/*.md';
    const res = await this.reader.search(fileUrl(repo, ref, glob));
    const base = fileUrl(repo, ref, '');
    return res.files
      .map(f => f.url)
      .filter(u => u.startsWith(base))
      .map(u => decodeURIComponent(u.slice(base.length)))
      .filter(p => p.toLowerCase().endsWith('.md'));
  }
}
