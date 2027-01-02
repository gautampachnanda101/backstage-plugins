/*
 * What the consumer test checks once the app is up (TST-REL-3). It uses only HTTP, the way a browser would:
 * the frontend is served, a guest can sign in, the catalog lists the sample record of the guide as an ADR,
 * and the decision-records and org-units backends answer.
 */
/** Where the app is. Read when the checks run, not when this file is loaded, so a caller can set it first. */
export function addresses(env, given) {
  return {
    front: given.front ?? env.CONSUMER_FRONTEND ?? 'http://localhost:13000',
    back: given.back ?? env.CONSUMER_BACKEND ?? 'http://localhost:17007',
  };
}
/** The templates added from the architecture-decision-record repository, each with an example record in the demo (COM-TPL-9). */
export const FORMAT_TEMPLATES = [
  'arc42',
  'edgex',
  'gareth-morgan',
  'gig-cymru',
  'itd',
];

/** True when a search answer holds the sample record, and holds it once (SRCH-COL-5). */
export function foundOnce(answer, sample) {
  const hits = (answer.results ?? []).filter(r =>
    String(r.document?.title ?? '').includes(sample),
  );
  return hits.length === 1;
}

/**
 * How long the search check may still wait (SRCH-COL-5, TST-IMG-16). The budget counts from the moment the backend was
 * ready, so time spent on earlier checks is not free. Without a budget the wait is generous: five minutes.
 */
export function searchWait(readyAt, now, withinMs) {
  return withinMs === undefined
    ? 5 * 60_000
    : Math.max(0, readyAt + withinMs - now);
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function until(what, fn, { timeoutMs, everyMs = 3000 }) {
  const end = Date.now() + timeoutMs;
  let last;
  while (Date.now() < end) {
    try {
      const out = await fn();
      if (out) return out;
    } catch (e) {
      last = e;
    }
    await sleep(everyMs);
  }
  throw new Error(
    `gave up waiting for ${what}${last ? `: ${last.message}` : ''}`,
  );
}

/** Publishes the sample record, then again through the bulk route, and reads its page back from the stand-in Confluence (TST-IMG-38). */
export async function publishSample({ sample, get, post, url, read }) {
  const out = await get(
    '/api/catalog/entities/by-query?filter=kind=adr&limit=500',
  );
  const found = out.items.find(e =>
    String(e.metadata.title ?? e.metadata.name).includes(sample),
  );
  const { namespace, name } = found.metadata;
  const result = await post(
    `/api/decision-records/records/adr/${namespace}/${name}/publish/confluence`,
  );
  if (!['published', 'skipped-unchanged'].includes(result.status))
    throw new Error(
      `publishing the sample ADR: ${result.status} ${result.reason ?? ''}`,
    );
  const many = await post('/api/decision-records/publish/confluence', {
    records: [`adr:${namespace}/${name}`],
  });
  if (many.results?.[0]?.status !== 'skipped-unchanged')
    throw new Error(
      `publishing many: ${many.results?.[0]?.status ?? 'no result'}`,
    );
  if (!(await read(`${url}/wiki/preview`)).includes(sample))
    throw new Error('the published page is not shown by the stand-in');
}

/** Publishes a superseded record and waits for the scheduled run to put the banner on its page (TST-IMG-39). */
export async function bannerSample({
  sample,
  get,
  post,
  url,
  read,
  timeoutMs = 5 * 60_000,
  everyMs = 5000,
}) {
  const out = await get(
    '/api/catalog/entities/by-query?filter=kind=adr,spec.statusCategory=superseded&limit=500',
  );
  const { namespace, name } = out.items.find(e =>
    String(e.metadata.title).includes(sample),
  ).metadata;
  const path = `/api/decision-records/records/adr/${namespace}/${name}/publish`;
  await post(`${path}/confluence`);
  const state = await until(
    'the superseded banner',
    async () => (await get(path)).find(s => s.lastStatus === 'retired'),
    { timeoutMs, everyMs },
  );
  const page = await read(`${url}/wiki/preview/pages/${state.externalId}`);
  if (!page.includes('This decision is superseded.'))
    throw new Error('the page does not say the decision is superseded');
}

/** Runs every check; returns the list of what passed. Throws on the first failure. */
export async function smoke({
  sample = 'PostgreSQL',
  rich = false,
  search = false,
  searchWithinMs,
  confluence,
  front,
  back,
} = {}) {
  const { front: FRONT, back: BACK } = addresses(process.env, { front, back });
  const passed = [];
  const ok = name => {
    passed.push(name);
    console.log(`✓ ${name}`);
  };

  await until(
    'the backend to be ready',
    async () => (await fetch(`${BACK}/.backstage/health/v1/readiness`)).ok,
    {
      timeoutMs: 15 * 60_000,
    },
  );
  const readyAt = Date.now();
  ok('the backend is ready');

  const page = await until(
    'the frontend',
    async () => {
      const r = await fetch(FRONT);
      return r.ok ? r.text() : undefined;
    },
    { timeoutMs: 10 * 60_000 },
  );
  if (!/id="root"/.test(page))
    throw new Error('the frontend does not serve the Backstage page');
  ok('the frontend is served');

  const token = await until(
    'a guest sign-in',
    async () => {
      const r = await fetch(`${BACK}/api/auth/guest/refresh`, {
        headers: { 'x-requested-with': 'XMLHttpRequest' },
      });
      return r.ok ? (await r.json()).backstageIdentity?.token : undefined;
    },
    { timeoutMs: 2 * 60_000 },
  );
  ok('a guest can sign in');
  const get = async path => {
    const r = await fetch(`${BACK}${path}`, {
      headers: { authorization: `Bearer ${token}` },
    });
    if (!r.ok) throw new Error(`${path} answered ${r.status}`);
    return r.json();
  };

  // records are read about 15 seconds after the backend starts
  // the scan adds records as it goes, so wait for the sample itself, not for the first record of any kind
  await until(
    'the sample ADR to reach the catalog',
    async () => {
      const out = await get(
        '/api/catalog/entities/by-query?filter=kind=adr&limit=500',
      );
      return JSON.stringify(out.items ?? []).includes(sample) || undefined;
    },
    { timeoutMs: 5 * 60_000 },
  );
  ok('the catalog lists the sample ADR');

  if (rich) {
    // the full demo: records of both kinds, and an organisation tree
    const rfcs = await until(
      'RFCs to reach the catalog',
      async () => {
        const out = await get(
          '/api/catalog/entities/by-query?filter=kind=rfc&limit=10',
        );
        return out.items?.length ? out.items : undefined;
      },
      { timeoutMs: 5 * 60_000 },
    );
    ok(`the catalog lists RFCs (${rfcs.length}+)`);
    // one example record in each layout that was added from the architecture-decision-record repository (COM-TPL-9)
    await until(
      'a record in each added layout to reach the catalog',
      async () => {
        const out = await get(
          '/api/catalog/entities/by-query?filter=kind=adr&limit=1000',
        );
        const found = new Set(
          (out.items ?? []).map(
            e => e.metadata?.annotations?.['decisions.backstage.io/template'],
          ),
        );
        // the Gareth Morgan example has no front matter and says ACTIVE: it is read as active only if the template's own
        // lifecycle was used (COM-LIFE-9, NODE-SET-11)
        const morgan = (out.items ?? []).find(
          e =>
            e.metadata?.annotations?.['decisions.backstage.io/template'] ===
            'gareth-morgan',
        );
        return (
          (FORMAT_TEMPLATES.every(t => found.has(t)) &&
            morgan?.spec?.status === 'active') ||
          undefined
        );
      },
      { timeoutMs: 5 * 60_000 },
    );
    ok(
      `the catalog lists a record in each of ${FORMAT_TEMPLATES.join(
        ', ',
      )}, and reads ACTIVE as active`,
    );
  }

  if (search) {
    // the collator first runs a few seconds after start, then indexes the records; each is found once
    await until(
      'the sample ADR in search',
      async () =>
        foundOnce(
          await get(`/api/search/query?term=${sample}&types[0]=adr`),
          sample,
        ) || undefined,
      { timeoutMs: searchWait(readyAt, Date.now(), searchWithinMs) },
    );
    ok('search finds the sample ADR once');
  }

  await get('/api/decision-records/health');
  ok('the decision-records backend answers');
  await get('/api/decision-records/metrics/dashboard');
  ok('the dashboard numbers are served');
  const units = await get('/api/org-units/units');
  ok('the org-units backend answers');
  if (rich && !(units.items?.length > 0))
    throw new Error('the demo organisation tree is empty');
  if (rich) ok(`the organisation tree has ${units.items.length} units`);
  if (rich) {
    // Tech Insights is in the demo image (TST-IMG-8): its checks are served, and the decision facts are registered
    const checks = await get('/api/tech-insights/checks');
    if (!Array.isArray(checks) || checks.length === 0)
      throw new Error('Tech Insights has no checks');
    ok(`Tech Insights serves ${checks.length} checks`);
    const schemas = await get(
      '/api/tech-insights/fact-schemas?ids[]=decisionRecordsFactRetriever',
    );
    if (!JSON.stringify(schemas).includes('isStaleOpen'))
      throw new Error('the decision facts are not registered in Tech Insights');
    ok('the decision facts are registered in Tech Insights');
    // cryptography is in the demo image (TST-IMG-26): the demo's files are read and add up
    await until(
      'the demo components to report their cryptography',
      async () => {
        const out = await get('/api/cbom/portfolio');
        return out.owners?.some(o => o.total > 0) || undefined;
      },
      { timeoutMs: 3 * 60_000 },
    );
    ok('the organisation cryptography page has assets');
    // architecture pictures are in the demo image (TST-IMG-31): the catalog is drawn with the real library
    const drawn = await until(
      'the payments System to be drawn from the catalog',
      async () => {
        const out = await get(
          '/api/topologue/entities/default/system/payments/diagram',
        );
        return out.renderer === 'available' && out.svg ? out : undefined;
      },
      { timeoutMs: 3 * 60_000 },
    );
    if (!drawn.text.includes('system system-payments'))
      throw new Error('the diagram text does not hold the payments System');
    ok('the payments System is drawn from the catalog');
  }
  if (confluence) {
    const publishing = {
      get,
      url: confluence,
      read: async address => (await fetch(address)).text(),
      post: async (path, body = {}) => {
        const r = await fetch(`${BACK}${path}`, {
          method: 'POST',
          headers: {
            authorization: `Bearer ${token}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify(body),
        });
        if (!r.ok) throw new Error(`${path} answered ${r.status}`);
        return r.json();
      },
    };
    await publishSample({ ...publishing, sample });
    ok('the sample ADR is published to the stand-in Confluence');
    await bannerSample({ ...publishing, sample: 'event sourcing' });
    ok('the page of a superseded record says so');
  }
  return passed;
}
