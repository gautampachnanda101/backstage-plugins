import type { ScmIntegrationRegistry } from '@backstage/integration';
import { slug } from '@gpachnanda/plugin-decision-records-common';

/** @public */
export type ScmType =
  | 'github'
  | 'gitlab'
  | 'bitbucketCloud'
  | 'bitbucketServer'
  | 'azure';

/** @public */
export interface RepoRef {
  scm: ScmType;
  host: string;
  /** org | group path | workspace | project | "org/project" (azure) */
  owner: string;
  name: string;
  defaultBranch?: string;
  visibility?: 'public' | 'internal' | 'private';
}

/** `${host}/${owner}/${name}`, lower-cased. @public */
export function repoKey(r: RepoRef): string {
  return `${r.host}/${r.owner}/${r.name}`.toLowerCase();
}

/** @public */
export function repoSlug(
  r: RepoRef,
  collides?: (candidate: string) => boolean,
): string {
  const s = slug(r.name);
  return collides?.(s) ? slug(`${r.owner}-${r.name}`) : s;
}

const stripGit = (s: string) => s.replace(/\.git$/, '');
const GITLAB_MARKERS = new Set([
  '-',
  'tree',
  'blob',
  'raw',
  'edit',
  'commits',
  'merge_requests',
]);

function scmFor(
  url: string,
  integrations: ScmIntegrationRegistry,
): ScmType | undefined {
  if (integrations.github.byUrl(url)) return 'github';
  if (integrations.gitlab.byUrl(url)) return 'gitlab';
  if (integrations.bitbucketCloud.byUrl(url)) return 'bitbucketCloud';
  if (integrations.bitbucketServer.byUrl(url)) return 'bitbucketServer';
  if (integrations.azure.byUrl(url)) return 'azure';
  return undefined;
}

type OwnerAndName = { owner: string; name: string } | undefined;

/** github.com/owner/name and bitbucket.org/owner/name */
function twoSegments(segs: string[]): OwnerAndName {
  return segs.length >= 2
    ? { owner: segs[0], name: stripGit(segs[1]) }
    : undefined;
}

/** GitLab groups nest, so the owner is every segment before the repository, up to a route marker such as `-`. */
function gitlabOwnerAndName(segs: string[]): OwnerAndName {
  const marker = segs.findIndex((s, i) => i >= 2 && GITLAB_MARKERS.has(s));
  const repoSegs = marker < 0 ? segs : segs.slice(0, marker);
  return repoSegs.length >= 2
    ? {
        owner: repoSegs.slice(0, -1).join('/'),
        name: stripGit(repoSegs[repoSegs.length - 1]),
      }
    : undefined;
}

/** Bitbucket Server: /projects/KEY/repos/name and the clone form /scm/key/name */
function bitbucketServerOwnerAndName(segs: string[]): OwnerAndName {
  if (segs[0] === 'projects' && segs[2] === 'repos' && segs[3])
    return { owner: segs[1], name: segs[3] };
  if (segs[0] === 'scm' && segs.length >= 3)
    return { owner: segs[1], name: stripGit(segs[2]) };
  return undefined;
}

/** Azure DevOps: /org/project/_git/name */
function azureOwnerAndName(segs: string[]): OwnerAndName {
  const git = segs.indexOf('_git');
  return git >= 2 && segs[git + 1]
    ? { owner: segs.slice(0, git).join('/'), name: segs[git + 1] }
    : undefined;
}

function ownerAndName(scm: ScmType, segs: string[]): OwnerAndName {
  switch (scm) {
    case 'github':
    case 'bitbucketCloud':
      return twoSegments(segs);
    case 'gitlab':
      return gitlabOwnerAndName(segs);
    case 'bitbucketServer':
      return bitbucketServerOwnerAndName(segs);
    default:
      return azureOwnerAndName(segs);
  }
}

/** Parses a repository or file URL of any supported SCM. Returns undefined for unsupported hosts. @public */
export function parseRepoUrl(
  url: string,
  integrations: ScmIntegrationRegistry,
): RepoRef | undefined {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return undefined;
  }
  const scm = scmFor(url, integrations);
  if (!scm) return undefined;
  const parts = ownerAndName(scm, u.pathname.split('/').filter(Boolean));
  return parts ? { scm, host: u.host.toLowerCase(), ...parts } : undefined;
}

/** Browse (`blob`) or edit URL of a file in a repository. @public */
export function fileUrl(
  r: RepoRef,
  ref: string,
  path: string,
  kind: 'blob' | 'edit' = 'blob',
): string {
  const p = path.split('/').map(encodeURIComponent).join('/');
  const base = `https://${r.host}`;
  switch (r.scm) {
    case 'github':
      return `${base}/${r.owner}/${r.name}/${kind}/${ref}/${p}`;
    case 'gitlab':
      return `${base}/${r.owner}/${r.name}/-/${kind}/${ref}/${p}`;
    case 'bitbucketCloud':
      return `${base}/${r.owner}/${r.name}/src/${ref}/${p}`;
    case 'bitbucketServer':
      return `${base}/projects/${r.owner}/repos/${r.name}/browse/${p}?at=${ref}`;
    default:
      return `${base}/${r.owner}/_git/${r.name}?path=${encodeURIComponent(
        `/${path}`,
      )}&version=GB${ref}`;
  }
}
