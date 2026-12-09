import type { RepositorySnapshot } from '@gpachnanda/plugin-decision-records-node';
import type { Octokit } from '@octokit/rest';

/** Largest numbers of vendor objects read per repository, so that no query is unbounded (ADR011, MET-REP-2). */
const MAX_INSIGHT_PULLS = 50;
const MAX_INSIGHT_BRANCHES = 30;
const MAX_INSIGHT_COMMIT_PAGES = 3;
const MAX_INSIGHT_COMMIT_FILES = 50;
const PAGE = 100;
const RELEASES = 10;
const CI_DAYS = 30;
const DAY = 86_400_000;
const EPOCH = new Date(0).toISOString();
const UNKNOWN = 'unknown';

const stateOf = (p: {
  merged_at: string | null;
  state: string;
}): RepositorySnapshot['pulls'][number]['state'] => {
  if (p.merged_at) return 'merged';
  return p.state === 'closed' ? 'closed' : 'open';
};

type Coords = { owner: string; repo: string };

/** Reads the raw facts of one repository (MET-REP-1). Authors are hashed here, so nothing downstream sees a login. */
export async function readSnapshot(o: {
  octokit: Octokit;
  coords: Coords;
  defaultBranch: string;
  headSha: string;
  windowDays: number;
  now: Date;
  hash: (login: string) => string;
}): Promise<RepositorySnapshot> {
  const { rest } = o.octokit;
  const { coords, defaultBranch, headSha, hash } = o;
  const since = new Date(o.now.getTime() - o.windowDays * DAY).toISOString();
  const ciSince = new Date(o.now.getTime() - CI_DAYS * DAY)
    .toISOString()
    .slice(0, 10);

  // pull requests, newest activity first, each with its reviews (one request each, at most MAX_INSIGHT_PULLS)
  const { data: pulled } = await rest.pulls.list({
    ...coords,
    state: 'all',
    sort: 'updated',
    direction: 'desc',
    per_page: MAX_INSIGHT_PULLS,
  });
  const pulls: RepositorySnapshot['pulls'] = [];
  for (const p of pulled) {
    const { data: reviews } = await rest.pulls.listReviews({
      ...coords,
      pull_number: p.number,
      per_page: PAGE,
    });
    const others = reviews
      .filter(r => r.user?.login !== p.user?.login && r.submitted_at)
      .map(r => ({
        at: r.submitted_at as string,
        approved: r.state === 'APPROVED',
      }))
      .sort((a, b) => a.at.localeCompare(b.at));
    const approvedAt = others.find(r => r.approved)?.at;
    pulls.push({
      number: p.number,
      state: stateOf(p),
      openedAt: p.created_at,
      ...(others.length ? { firstReviewAt: others[0].at } : {}),
      ...(approvedAt ? { approvedAt } : {}),
      ...(p.merged_at ? { mergedAt: p.merged_at } : {}),
    });
  }

  // workflow runs and check runs
  const { data: runs } = await rest.actions.listWorkflowRunsForRepo({
    ...coords,
    branch: defaultBranch,
    status: 'completed',
    created: `>=${ciSince}`,
    per_page: PAGE,
  });
  const workflowRuns = runs.workflow_runs.flatMap(r =>
    r.conclusion
      ? [
          {
            branch: r.head_branch ?? defaultBranch,
            conclusion: r.conclusion,
            attempt: r.run_attempt ?? 1,
            startedAt: r.run_started_at ?? r.created_at,
            completedAt: r.updated_at,
          },
        ]
      : [],
  );
  const { data: checks } = await rest.checks.listForRef({
    ...coords,
    ref: headSha,
    per_page: PAGE,
  });
  const checkRuns = checks.check_runs.flatMap(c =>
    c.conclusion ? [{ name: c.name, conclusion: c.conclusion }] : [],
  );

  // branches: when each was last committed to, and how far ahead of the default branch (at most MAX_INSIGHT_BRANCHES)
  const { data: listed } = await rest.repos.listBranches({
    ...coords,
    per_page: PAGE,
  });
  const branches: RepositorySnapshot['branches'] = [];
  for (const b of listed
    .filter(x => x.name !== defaultBranch)
    .slice(0, MAX_INSIGHT_BRANCHES)) {
    const { data: tip } = await rest.repos.getCommit({
      ...coords,
      ref: b.commit.sha,
    });
    const { data: cmp } = await rest.repos.compareCommitsWithBasehead({
      ...coords,
      basehead: `${headSha}...${b.commit.sha}`,
    });
    branches.push({
      name: b.name,
      lastCommitAt:
        tip.commit.committer?.date ?? tip.commit.author?.date ?? EPOCH,
      aheadBy: cmp.ahead_by,
    });
  }

  // commits in the window, at most MAX_INSIGHT_COMMIT_PAGES pages; the newest MAX_INSIGHT_COMMIT_FILES also list their files
  const commits: RepositorySnapshot['commits'] = [];
  const shas: string[] = [];
  for (let page = 1; page <= MAX_INSIGHT_COMMIT_PAGES; page++) {
    const { data } = await rest.repos.listCommits({
      ...coords,
      sha: defaultBranch,
      since,
      per_page: PAGE,
      page,
    });
    for (const cm of data) {
      shas.push(cm.sha);
      commits.push({
        author: hash(cm.author?.login ?? cm.commit.author?.name ?? UNKNOWN),
        at: cm.commit.author?.date ?? EPOCH,
      });
    }
    if (data.length < PAGE) break;
  }
  const wanted = new Set<string>();
  for (let i = 0; i < Math.min(shas.length, MAX_INSIGHT_COMMIT_FILES); i++) {
    const { data } = await rest.repos.getCommit({ ...coords, ref: shas[i] });
    const files = (data.files ?? []).map(f => f.filename);
    commits[i].files = files;
    files.forEach(f => wanted.add(f));
  }

  // releases
  const { data: rel } = await rest.repos.listReleases({
    ...coords,
    per_page: RELEASES,
  });
  const releases = rel.flatMap(r =>
    r.published_at ? [{ publishedAt: r.published_at }] : [],
  );

  // sizes of the files that changed, from one read of the tree
  const fileSizes: Record<string, number> = {};
  if (wanted.size) {
    const { data: tree } = await rest.git.getTree({
      ...coords,
      tree_sha: headSha,
      recursive: 'true',
    });
    for (const t of tree.tree) {
      if (
        t.type === 'blob' &&
        t.path &&
        t.size !== undefined &&
        wanted.has(t.path)
      ) {
        fileSizes[t.path] = t.size;
      }
    }
  }

  return {
    headSha,
    defaultBranch,
    pulls,
    workflowRuns,
    checkRuns,
    branches,
    commits,
    releases,
    fileSizes,
  };
}
