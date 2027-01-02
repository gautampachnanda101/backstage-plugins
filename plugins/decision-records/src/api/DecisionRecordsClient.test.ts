import {
  DecisionRecordsClient,
  decisionRecordsApiRef,
} from './DecisionRecordsClient';

function setup(
  response: { ok?: boolean; status?: number; body?: unknown } = {},
) {
  const fetch = jest.fn(async () => ({
    ok: response.ok ?? true,
    status: response.status ?? 200,
    statusText: 'x',
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => response.body ?? {},
    text: async () => JSON.stringify(response.body ?? {}),
    clone() {
      return this;
    },
  }));
  const client = new DecisionRecordsClient({
    discoveryApi: { getBaseUrl: async () => 'http://be/api/decision-records' },
    fetchApi: { fetch } as never,
  });
  return { client, fetch };
}

describe('DecisionRecordsClient', () => {
  it('has a stable API ref id', () => {
    expect(decisionRecordsApiRef.id).toBe('plugin.decision-records.service');
  });

  it('requests metrics for a unit and defaults to the company', async () => {
    const { client, fetch } = setup({ body: { unit: 'fin' } });
    await client.dashboard('fin');
    await client.dashboard();
    await client.adoption('a b');
    expect(fetch.mock.calls.map(c => (c as unknown[])[0])).toEqual([
      'http://be/api/decision-records/metrics/dashboard?unit=fin',
      'http://be/api/decision-records/metrics/dashboard',
      'http://be/api/decision-records/metrics/adoption?unit=a%20b',
    ]);
  });

  it('pages the health list', async () => {
    const { client, fetch } = setup();
    await client.healthPage({ unit: 'fin', cursor: '25', limit: 25 });
    await client.healthPage({});
    expect(fetch.mock.calls.map(c => (c as unknown[])[0])).toEqual([
      'http://be/api/decision-records/metrics/health?unit=fin&limit=25&cursor=25',
      'http://be/api/decision-records/metrics/health',
    ]);
  });

  it('reads a record body and health, escaping path segments', async () => {
    const { client, fetch } = setup({ body: { markdown: 'x' } });
    expect(
      (
        await client.recordBody({
          kind: 'ADR',
          namespace: 'default',
          name: 'a/b',
        })
      ).markdown,
    ).toBe('x');
    await client.recordHealth({
      kind: 'RFC',
      namespace: 'default',
      name: 'r1',
    });
    expect(fetch.mock.calls.map(c => (c as unknown[])[0])).toEqual([
      'http://be/api/decision-records/records/adr/default/a%2Fb/body',
      'http://be/api/decision-records/records/rfc/default/r1/health',
    ]);
  });

  it('reads the finding descriptions', async () => {
    const body = {
      items: [],
      fallback: { label: 'x', explanation: 'y', fix: 'z' },
    };
    const { client, fetch } = setup({ body });
    expect(await client.findings()).toEqual(body);
    expect((fetch.mock.calls[0] as unknown[])[0]).toBe(
      'http://be/api/decision-records/findings',
    );
  });

  it('reads how health is scored and where git data comes from', async () => {
    const scoring = { total: 100, items: [] };
    const a = setup({ body: scoring });
    expect(await a.client.scoring()).toEqual(scoring);
    expect((a.fetch.mock.calls[0] as unknown[])[0]).toBe(
      'http://be/api/decision-records/metrics/scoring',
    );
    const b = setup({ body: { dataSource: 'demo' } });
    expect(await b.client.about()).toEqual({ dataSource: 'demo' });
    expect((b.fetch.mock.calls[0] as unknown[])[0]).toBe(
      'http://be/api/decision-records/about',
    );
    const c = setup({ body: { hosts: [] } });
    expect(await c.client.scmUsage()).toEqual({ hosts: [] });
    expect((c.fetch.mock.calls[0] as unknown[])[0]).toBe(
      'http://be/api/decision-records/scm-usage',
    );
  });

  it('reads the facts of one repository by name', async () => {
    const facts = { name: 'a b', insights: {} };
    const { client, fetch } = setup({ body: facts });
    expect(await client.repository('a b')).toEqual(facts);
    expect((fetch.mock.calls[0] as unknown[])[0]).toBe(
      'http://be/api/decision-records/metrics/repositories/a%20b',
    );
  });

  it('lists org units from the decisions backend', async () => {
    const { client, fetch } = setup({ body: { items: [{ id: 'a' }] } });
    expect(await client.orgUnits()).toEqual([{ id: 'a' }]);
    expect((fetch.mock.calls[0] as unknown[])[0]).toBe(
      'http://be/api/decision-records/org-units',
    );
  });

  it('turns an error response into a thrown ResponseError', async () => {
    const { client } = setup({
      ok: false,
      status: 409,
      body: {
        error: { name: 'ConflictError', message: 'already exists' },
        response: { statusCode: 409 },
      },
    });
    await expect(client.dashboard()).rejects.toThrow(/409/);
    await expect(client.orgUnits()).rejects.toThrow(/409/);
  });

  it('T-MET-ENG-8 requests the engagement, SLA, compliance, links and impact lists with their filters and paging', async () => {
    const { client, fetch } = setup();
    await client.engagement({
      unit: 'fin',
      repo: 'acme/r',
      sort: 'title',
      limit: 10,
      cursor: 'c',
    });
    await client.engagement({});
    await client.contributors({ role: 'reviewer', limit: 5 });
    await client.sla({ status: 'breached', unit: 'a b' });
    await client.compliance({ template: 'madr', repo: 'acme/r' });
    await client.links({ kind: 'RFC', flag: 'orphan' });
    await client.impact({ kind: 'ADR', unit: 'fin', limit: 3, cursor: 'x' });
    expect(fetch.mock.calls.map(c => (c as unknown[])[0])).toEqual([
      'http://be/api/decision-records/metrics/engagement?unit=fin&repo=acme%2Fr&sort=title&limit=10&cursor=c',
      'http://be/api/decision-records/metrics/engagement',
      'http://be/api/decision-records/metrics/contributors?role=reviewer&limit=5',
      'http://be/api/decision-records/metrics/sla?unit=a%20b&status=breached',
      'http://be/api/decision-records/metrics/compliance?repo=acme%2Fr&template=madr',
      'http://be/api/decision-records/metrics/links?kind=RFC&flag=orphan',
      'http://be/api/decision-records/metrics/impact?unit=fin&kind=ADR&limit=3&cursor=x',
    ]);
  });

  it('T-FE-ATT-3 requests the attention list of a kind with its rank, unit and paging', async () => {
    const { client, fetch } = setup();
    await client.attention({
      kind: 'service',
      rank: 'score',
      unit: 'fin',
      limit: 10,
      cursor: 'x',
    });
    await client.attention({ kind: 'adr' });
    expect(fetch.mock.calls.map(c => (c as unknown[])[0])).toEqual([
      'http://be/api/decision-records/metrics/attention?kind=service&rank=score&unit=fin&limit=10&cursor=x',
      'http://be/api/decision-records/metrics/attention?kind=adr',
    ]);
  });

  it('T-MET-ENG-8 requests the engagement and links of one record', async () => {
    const { client, fetch } = setup();
    const ref = { kind: 'ADR', namespace: 'default', name: 'a b' };
    await client.recordEngagement(ref);
    await client.recordLinks(ref);
    expect(fetch.mock.calls.map(c => (c as unknown[])[0])).toEqual([
      'http://be/api/decision-records/records/adr/default/a%20b/engagement',
      'http://be/api/decision-records/records/adr/default/a%20b/links',
    ]);
  });

  it('T-SRCH-FE-3 lists, saves and deletes saved searches', async () => {
    const { client, fetch } = setup({
      body: { items: [{ id: 's1', name: 'Kafka' }] },
    });
    expect(await client.savedSearches.list()).toEqual([
      { id: 's1', name: 'Kafka' },
    ]);
    expect(fetch).toHaveBeenLastCalledWith(
      'http://be/api/decision-records/saved-searches',
    );
    await client.savedSearches.save({
      name: 'Open',
      query: { term: 'x' },
      shared: true,
    });
    expect(fetch).toHaveBeenLastCalledWith(
      'http://be/api/decision-records/saved-searches',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: 'Open',
          query: { term: 'x' },
          shared: true,
        }),
      },
    );
    const gone = setup({ status: 204 });
    expect(await gone.client.savedSearches.remove('a/b')).toBeUndefined();
    expect(gone.fetch).toHaveBeenLastCalledWith(
      'http://be/api/decision-records/saved-searches/a%2Fb',
      { method: 'DELETE' },
    );
  });

  it('T-SRCH-FE-3 says why a search could not be saved', async () => {
    const { client } = setup({
      ok: false,
      status: 400,
      body: { error: { message: 'bad' } },
    });
    await expect(
      client.savedSearches.save({ name: '', query: {}, shared: false }),
    ).rejects.toThrow();
  });

  it('T-FE-REC-14 reads the publish targets and states and publishes a record, with its kind, namespace, name and target in the path', async () => {
    const { client, fetch } = setup({ body: [] });
    const ref = { kind: 'ADR', namespace: 'default', name: 'use postgres' };
    await client.publishTargets();
    await client.publishStates(ref);
    await client.publish(ref, 'confluence');
    expect(fetch.mock.calls.map(c => (c as unknown[])[0])).toEqual([
      'http://be/api/decision-records/publish/targets',
      'http://be/api/decision-records/records/adr/default/use%20postgres/publish',
      'http://be/api/decision-records/records/adr/default/use%20postgres/publish/confluence',
    ]);
    const post = fetch.mock.calls[2] as unknown as [string, RequestInit];
    expect(post[1]).toMatchObject({ method: 'POST' });
    expect(post[1].body).toBe('{}');
  });

  it('T-FE-PUB-2 sends what was chosen to the bulk publish route', async () => {
    const { client, fetch } = setup({ body: { results: [] } });
    await client.publishMany('confluence', { orgs: [{ org: 'pay' }] });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://be/api/decision-records/publish/confluence');
    expect(init).toMatchObject({
      method: 'POST',
      body: '{"orgs":[{"org":"pay"}]}',
    });
  });
});
