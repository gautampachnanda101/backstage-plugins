import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './offline';
import { API, getJson, open, token } from './helpers';

/**
 * SPEC-13 section 10: what the architecture exports tell Tech Insights, search and the organisation page, from the
 * files in examples/topologue to the screen. Each needs time after the app starts (the collector, the fact retriever
 * and the search index each run on a schedule), so each waits for its own result.
 */
const SLOW = { timeout: 240_000, intervals: [2_000, 5_000, 10_000] };
// each test waits for a schedule, so it may take longer than the usual minute
test.setTimeout(300_000);

type Facts = Record<string, { facts: Record<string, unknown> } | undefined>;
const facts = (page: Parameters<typeof getJson>[0], name: string) =>
  getJson<Facts>(
    page,
    `/tech-insights/facts/latest?entity=component:default/${name}&ids[]=topologueFactRetriever`,
  );

test('T-TOPO-INS-1 Tech Insights has the facts of each export, and an export that changed is not current', async ({
  page,
}) => {
  await open(page, '/');
  await expect
    .poll(
      async () =>
        (
          await facts(page, 'payments-api')
        ).topologueFactRetriever?.facts.hasExport,
      SLOW,
    )
    .toBe(true);
  const current = (await facts(page, 'payments-api')).topologueFactRetriever!
    .facts;
  expect(current.exportState).toBe('ok');
  expect(current.exportCurrent).toBe(true);
  expect(current.hasOwner).toBe(true);
  // checkout-web's workspace changed after its export
  const stale = (await facts(page, 'checkout-web')).topologueFactRetriever!
    .facts;
  expect(stale.hasExport).toBe(true);
  expect(stale.exportCurrent).toBe(false);
});

test('T-TOPO-SRCH-1 search finds a workspace and an element, and the element opens the tab with it picked', async ({
  page,
}) => {
  await open(page, '/');
  type Result = {
    document: { title: string; location: string; kind: string };
  };
  // the search index is built after the first collator run, and a query before that answers 500 (see app-config.yaml)
  const query = async (term: string) => {
    const res = await page.request.get(
      `${API}/search/query?term=${encodeURIComponent(
        term,
      )}&types[0]=architecture`,
      { headers: { Authorization: `Bearer ${await token(page)}` } },
    );
    if (!res.ok()) return [];
    return ((await res.json()) as { results: Result[] }).results.map(
      r => r.document,
    );
  };
  await expect
    .poll(
      async () =>
        (await query('Ledger')).some(d => d.kind === 'element') &&
        (await query('payments')).some(d => d.kind === 'workspace'),
      SLOW,
    )
    .toBe(true);
  const element = (await query('Ledger')).find(d => d.kind === 'element')!;
  expect(element.location).toMatch(
    /^\/catalog\/default\/component\/[a-z-]+\/architecture\?view=.+&path=.+/,
  );
  await page.goto(element.location);
  const path = new URL(element.location, 'http://x').searchParams.get('path')!;
  await expect(
    page.getByRole('region', { name: 'Selected element' }),
  ).toContainText(path);
  await expect(
    page.getByRole('region', { name: 'Picture' }).locator('svg'),
  ).toBeVisible();
});

test('T-TOPO-ORG-1 a unit lists the workspaces its group owns, with the state in words, and a link to the tab', async ({
  page,
}) => {
  await open(page, '/organisations');
  // the collector reads the exports a little after the app starts
  await expect(async () => {
    await page.goto('/organisations');
    await expect(page.getByText(/^Architecture \(\d+\)$/).first()).toBeVisible({
      timeout: 5_000,
    });
  }).toPass({ timeout: 180_000 });
  const unit = page
    .locator('li')
    .filter({ has: page.locator('strong', { hasText: /^Payments$/ }) })
    .first();
  await unit
    .getByText(/^Architecture \(\d+\)$/)
    .first()
    .click();
  const link = unit.getByRole('link', { name: /payments/i }).first();
  await expect(link).toBeVisible();
  await expect(unit).toContainText('Export found');
  // the list of this feature; the page around it is the organisation page, which has its own checks
  const results = await new AxeBuilder({ page }).include('details').analyze();
  expect(results.violations).toEqual([]);
  await link.click();
  await expect(page).toHaveURL(
    /\/catalog\/default\/component\/.+\/architecture$/,
  );
  await expect(
    page.getByRole('region', { name: 'Picture' }).locator('svg'),
  ).toBeVisible();
});

test('T-TOPO-API-1 the facts and elements routes answer a service and refuse the others', async ({
  page,
}) => {
  await open(page, '/');
  const headers = { Authorization: `Bearer ${await token(page)}` };
  for (const route of ['facts', 'elements']) {
    const res = await page.request.get(`${API}/topologue/${route}?limit=5`, {
      headers,
    });
    expect(res.status()).toBe(200);
    expect((await res.json()).items).toBeInstanceOf(Array);
  }
  const noToken = await page.request.get(`${API}/topologue/facts`);
  expect(noToken.status()).toBe(401);
});
