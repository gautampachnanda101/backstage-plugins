import type { RepoRef } from '@gpachnanda/plugin-decision-records-node';
import { createQualityReader } from './qualityReader';

const repo: RepoRef = {
  scm: 'github',
  host: 'github.com',
  owner: 'acme',
  name: 'svc',
};
const TOKEN = 'tok_secret_value_123';

const reply = (body: unknown, status = 200) =>
  ({ ok: status < 400, status, json: async () => body } as Response);

describe('quality reader', () => {
  it('T-REP-8 reads coverage and the quality gate from SonarQube with a bearer token, by project key or owner_name', async () => {
    const fetchFn = jest.fn(async (url: string, _init?: unknown) =>
      reply(
        String(url).includes('/api/measures/')
          ? {
              component: { measures: [{ metric: 'coverage', value: '81.25' }] },
            }
          : { projectStatus: { status: 'OK' } },
      ),
    );
    const read = createQualityReader(
      { kind: 'sonarqube', url: 'https://sonar.example.com/', token: TOKEN },
      fetchFn as never,
    );
    await expect(read({ repo, projectKey: 'my:key' })).resolves.toEqual({
      coveragePercent: 81.3,
      qualityGatePassing: true,
    });
    const urls = fetchFn.mock.calls.map(c => String(c[0]));
    expect(urls[0]).toBe(
      'https://sonar.example.com/api/measures/component?component=my%3Akey&metricKeys=coverage',
    );
    expect(urls[1]).toContain('projectKey=my%3Akey');
    expect((fetchFn.mock.calls[0][1] as any).headers.authorization).toBe(
      `Bearer ${TOKEN}`,
    );
    await read({ repo });
    expect(String(fetchFn.mock.calls[2][0])).toContain('component=acme_svc');
  });

  it('T-REP-8 leaves out coverage when SonarQube has none, and reports a failing gate', async () => {
    const fetchFn = jest.fn(async (url: string, _init?: unknown) =>
      reply(
        String(url).includes('/api/measures/')
          ? { component: { measures: [] } }
          : { projectStatus: { status: 'ERROR' } },
      ),
    );
    const read = createQualityReader(
      { kind: 'sonarqube', url: 'https://sonar.example.com', token: TOKEN },
      fetchFn as never,
    );
    await expect(read({ repo })).resolves.toEqual({
      qualityGatePassing: false,
    });
  });

  it('T-REP-8 reads coverage from Codecov, and has no gate to report', async () => {
    const fetchFn = jest.fn(async (_url: string, _init?: unknown) =>
      reply({ totals: { coverage: 77.04 } }),
    );
    const read = createQualityReader(
      { kind: 'codecov', url: 'https://codecov.example.com', token: TOKEN },
      fetchFn as never,
    );
    await expect(read({ repo })).resolves.toEqual({ coveragePercent: 77 });
    expect(String(fetchFn.mock.calls[0][0])).toBe(
      'https://codecov.example.com/api/v2/github/acme/repos/svc/',
    );
  });

  it('T-REP-8 leaves out Codecov coverage when the repository has no totals', async () => {
    const read = createQualityReader(
      { kind: 'codecov', url: 'https://codecov.example.com', token: TOKEN },
      (async () => reply({ totals: null })) as never,
    );
    await expect(read({ repo })).resolves.toEqual({});
  });

  it('T-REP-8 fails with a message that has no token and no URL when the service refuses', async () => {
    const read = createQualityReader(
      { kind: 'codecov', url: 'https://codecov.example.com', token: TOKEN },
      (async () => reply({}, 401)) as never,
    );
    const e = await read({ repo }).catch(x => x);
    expect(e).toBeInstanceOf(Error);
    expect(e.message).toBe('codecov answered 401');
    expect(e.message).not.toContain(TOKEN);
  });

  it('T-REP-8 removes the token from a network error message', async () => {
    const read = createQualityReader(
      { kind: 'sonarqube', url: 'https://sonar.example.com', token: TOKEN },
      (async () => {
        throw new Error(`connect failed for ${TOKEN}`);
      }) as never,
    );
    const e = await read({ repo }).catch(x => x);
    expect(e.message).not.toContain(TOKEN);
    expect(e.message).toContain('***');
  });
});
