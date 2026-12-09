import type { RepoRef } from '@gpachnanda/plugin-decision-records-node';

/** `techInsights.repositoryInsights.quality`: the optional reader of coverage and the quality gate (MET-REP-9, ADR019). */
export interface QualityConfig {
  kind: 'sonarqube' | 'codecov';
  url: string;
  /** a secret: sent as a bearer token, never logged or returned */
  token: string;
}

/** What the reader finds out; a value it could not read is left out. @public */
export interface Quality {
  coveragePercent?: number;
  qualityGatePassing?: boolean;
}

/** Reads the quality of one repository. Throws when the service cannot be reached or refuses. @public */
export type QualityReader = (c: {
  repo: RepoRef;
  /** the SonarQube project key, when the Component names one */
  projectKey?: string;
}) => Promise<Quality>;

/** The part of `fetch` the reader uses, so the module's own `fetch` fits. */
export type QualityFetch = (
  url: string,
  init: { headers: Record<string, string> },
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

const round1 = (n: number) => Math.round(n * 10) / 10;

/** A reader for SonarQube or Codecov. Nothing here runs unless the module was configured with a URL and a token. */
export function createQualityReader(
  cfg: QualityConfig,
  fetchFn: QualityFetch,
): QualityReader {
  const base = cfg.url.replace(/\/+$/, '');
  const get = async (path: string): Promise<any> => {
    // the services answer with JSON whose shape is checked where it is used
    let res: Awaited<ReturnType<QualityFetch>>;
    try {
      res = await fetchFn(`${base}${path}`, {
        headers: {
          authorization: `Bearer ${cfg.token}`,
          accept: 'application/json',
        },
      });
    } catch (e) {
      throw new Error((e as Error).message.split(cfg.token).join('***'));
    }
    if (!res.ok) throw new Error(`${cfg.kind} answered ${res.status}`);
    return res.json();
  };
  if (cfg.kind === 'codecov') {
    return async ({ repo }) => {
      const body = await get(
        `/api/v2/${repo.scm}/${encodeURIComponent(
          repo.owner,
        )}/repos/${encodeURIComponent(repo.name)}/`,
      );
      const coverage = body.totals?.coverage;
      return typeof coverage === 'number'
        ? { coveragePercent: round1(coverage) }
        : {};
    };
  }
  return async ({ repo, projectKey }) => {
    const key = encodeURIComponent(projectKey ?? `${repo.owner}_${repo.name}`);
    const [measures, gate] = await Promise.all([
      get(`/api/measures/component?component=${key}&metricKeys=coverage`),
      get(`/api/qualitygates/project_status?projectKey=${key}`),
    ]);
    const value = measures.component?.measures?.find(
      (m: { metric: string }) => m.metric === 'coverage',
    )?.value;
    return {
      ...(value === undefined
        ? {}
        : { coveragePercent: round1(Number(value)) }),
      qualityGatePassing: gate.projectStatus?.status === 'OK',
    };
  };
}
