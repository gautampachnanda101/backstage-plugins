import { promises as fs } from 'fs';
import { join, relative, resolve, sep } from 'path';
import type { RepoRef } from '@backstage-community/plugin-decision-records-node';
import type { RepoFiles } from './types';

const SKIP = new Set(['.git', 'node_modules']);

/** Reads repositories checked out under `<root>/<owner>/<name>` (dev and demo only). @public */
export class LocalRepoFiles implements RepoFiles {
  constructor(private readonly root: string) {}

  ref(repo: RepoRef): string {
    return repo.defaultBranch ?? 'main';
  }

  /** Absolute path inside the repo, or undefined when it would escape the repo directory. */
  private inside(repo: RepoRef, path: string): string | undefined {
    const base = resolve(this.root, repo.owner, repo.name);
    const abs = resolve(base, path);
    return abs === base || abs.startsWith(base + sep) ? abs : undefined;
  }

  async readText(repo: RepoRef, path: string): Promise<string | undefined> {
    const abs = this.inside(repo, path);
    if (!abs) return undefined;
    try {
      return await fs.readFile(abs, 'utf8');
    } catch {
      return undefined;
    }
  }

  async listMarkdown(repo: RepoRef, dir: string): Promise<string[]> {
    const start = this.inside(repo, dir);
    if (!start) return [];
    const base = resolve(this.root, repo.owner, repo.name);
    const out: string[] = [];
    const walk = async (current: string): Promise<void> => {
      let entries;
      try {
        entries = await fs.readdir(current, { withFileTypes: true });
      } catch {
        return;
      }
      for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
        if (SKIP.has(e.name)) continue;
        const abs = join(current, e.name);
        if (e.isDirectory()) await walk(abs);
        else if (e.name.toLowerCase().endsWith('.md'))
          out.push(relative(base, abs).split(sep).join('/'));
      }
    };
    await walk(start);
    return out;
  }
}
