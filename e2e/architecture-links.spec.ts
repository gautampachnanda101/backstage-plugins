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

const PICTURES = [
  ['/catalog/default/component/payments-api/architecture', 'payments-landscape.svg'],
  ['/catalog/default/component/payments-api/architecture', 'payments-containers.svg'],
  ['/catalog/default/component/checkout-web/architecture', 'storefront-containers.svg'],
] as const;

for (const [tab, view] of PICTURES) {
  test(`T-TOPO-UI-7 every box of ${view} either opens a page that exists or says it is in the diagram only`, async ({
    page,
  }) => {
    await open(page, '/');
    await page.goto(`${tab}?view=${view}`);
    const picture = page.getByRole('region', { name: 'Picture' });
    const selected = page.getByRole('region', { name: 'Selected element' });
    await expect(picture.locator('svg')).toBeVisible();
    const paths = await picture
      .locator('[data-path]')
      .evaluateAll(els => els.map(e => e.getAttribute('data-path')!));
    expect(paths.length).toBeGreaterThan(2);
    const hrefs: string[] = [];
    let linked = 0;
    for (const path of paths) {
      const box = picture.locator(`[data-path="${path}"]`);
      // the keyboard reaches a box that another box lies over
      await box.focus();
      await page.keyboard.press('Enter');
      await expect(selected).toContainText(`(${path})`);
      // the name of a box says whether it has a page, in words
      const name = await box.evaluate(e => e.querySelector('title')!.textContent!);
      if (name.endsWith('In the catalog')) {
        linked += 1;
        const href = await selected
          .getByRole('link')
          .first()
          .getAttribute('href');
        hrefs.push(href!);
      } else {
        expect(name, path).toMatch(/Diagram only$/);
        await expect(selected).toContainText(
          'Not in the software catalog: this element appears only in the diagram',
        );
        await expect(selected).toContainText(`topologue.dev/path: ${path}`);
      }
    }
    // the demo shows both cases, and a box with a page is never the only kind
    expect(linked).toBeGreaterThan(0);
    expect(linked).toBeLessThan(paths.length);
    for (const href of hrefs) {
      await page.goto(href);
      await expect(page.getByRole('heading').first()).toBeVisible();
      await expect(page.getByText(/page not found/i)).toHaveCount(0);
    }
  });
}

test('T-TOPO-LINK-5 the Architecture page lists no Resource, which has no Architecture tab', async ({
  page,
}) => {
  await open(page, '/');
  const table = page.getByRole('table', { name: 'Workspaces' });
  await expect(async () => {
    await page.goto('/architecture');
    await expect(table.getByRole('row', { name: /payments-api/ })).toBeVisible({
      timeout: 5_000,
    });
  }).toPass({ timeout: 120_000 });
  await expect(table.getByRole('row', { name: /ledger-db/ })).toHaveCount(0);
  await expect(table.locator('a[href*="/resource/"]')).toHaveCount(0);
});
