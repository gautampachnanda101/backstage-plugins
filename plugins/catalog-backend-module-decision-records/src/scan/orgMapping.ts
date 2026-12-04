import { minimatch } from 'minimatch';
import {
  OrgRule,
  RepoRef,
  repoKey,
} from '@backstage-community/plugin-decision-records-node';

/** Repo facts the org rules match on. @public */
export interface RepoMetadata {
  topics: string[];
  archived: boolean;
  groupPath?: string;
  project?: string;
}

/**
 * First matching org rule by ascending priority; returns the org unit id (CAT-ORGMAP-1 … 3).
 * Repository metadata is fetched lazily, at most once.
 * @public
 */
export async function mapOrg(
  rules: OrgRule[],
  ctx: {
    repo: RepoRef;
    filePath: string;
    metadata: () => Promise<RepoMetadata>;
  },
): Promise<string | undefined> {
  let meta: RepoMetadata | undefined;
  const getMeta = async () => (meta ??= await ctx.metadata());
  for (const rule of [...rules].sort((a, b) => a.priority - b.priority)) {
    let hit: boolean;
    if (rule.kind === 'central-path') {
      hit = minimatch(`${repoKey(ctx.repo)}:${ctx.filePath}`, rule.value, {
        dot: true,
      });
    } else if (rule.kind === 'github-topic') {
      hit = (await getMeta()).topics.includes(rule.value);
    } else if (rule.kind === 'gitlab-group') {
      const group = (await getMeta()).groupPath;
      hit =
        group !== undefined &&
        (group === rule.value || group.startsWith(`${rule.value}/`));
    } else {
      hit = (await getMeta()).project === rule.value;
    }
    if (hit) return rule.unitId;
  }
  return undefined;
}
