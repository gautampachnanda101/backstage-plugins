import { minimatch } from 'minimatch';
import {
  RepoConfig,
  RepoScope,
  isRecordFile,
  resolveScopes,
} from '@backstage-community/plugin-decision-records-common';

const GLOB = /[*?[\]{}]/;

/** Number of literal (non-glob) leading path segments. */
function specificityOf(path: string): number {
  const segs = path.split('/').filter(Boolean);
  const firstGlob = segs.findIndex(s => GLOB.test(s));
  return firstGlob < 0 ? segs.length : firstGlob;
}

function patternOf(path: string): string {
  return GLOB.test(path) ? path : `${path.replace(/\/+$/, '')}/**/*.md`;
}

/**
 * The most specific scope that contains a record file. A directory path `p` means `p/**&#47;*.md`;
 * ties go to the earlier entry (NODE-SET-1, NODE-SET-2).
 * @public
 */
export function matchScope(
  repoConfig: RepoConfig | undefined,
  filePath: string,
): { scope: RepoScope; specificity: number } | undefined {
  if (!isRecordFile(filePath)) {
    return undefined;
  }
  let best: { scope: RepoScope; specificity: number } | undefined;
  for (const scope of resolveScopes(repoConfig)) {
    if (!minimatch(filePath, patternOf(scope.path), { dot: true })) continue;
    const specificity = specificityOf(scope.path);
    if (!best || specificity > best.specificity) {
      best = { scope, specificity };
    }
  }
  return best;
}
