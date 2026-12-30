import AxeBuilder from '@axe-core/playwright';
import type { ExportSummary } from '@gpachnanda/plugin-topologue-common';
import { expect, test } from './offline';
import { getJson, open } from './helpers';

/**
 * SPEC-13: the Architecture tab against real `topo export` output (examples/topologue), from the files in the
 * repository to the screen. payments-api has a current export; checkout-web's workspace changed after its export.
 */
const TAB = '/catalog/default/component/payments-api/architecture';
const STALE = '/catalog/default/component/checkout-web/architecture';
const MODES = [
  ['light', { colorScheme: 'light' }],
  ['dark', { colorScheme: 'dark' }],
  ['forced-colors', { forcedColors: 'active' }],
] as const;

test('T-TOPO-COL-1 the backend finds the export by the uuid and says it is current', async ({
  page,
}) => {
  await open(page, '/');
  const summary = await getJson<ExportSummary>(
    page,
    '/topologue/entities/default/component/payments-api',
  );
  expect(summary).toMatchObject({
    state: 'ok',
    source: 'current',
    workspace: { id: 'payments', uuid: '9c5c5a70-b502-4e4a-bc72-f7994fc91263' },
  });
  expect(summary.files?.map(f => f.path)).toContain('payments-containers.svg');
});

test('T-TOPO-LINK-1 the menu has Architecture, and its page lists each workspace and opens its tab', async ({
  page,
}) => {
  await open(page, '/');
  await page.getByRole('link', { name: 'Architecture', exact: true }).click();
  await expect(page).toHaveURL(/\/architecture$/);
  const table = page.getByRole('table', { name: 'Workspaces' });
  // the collector reads the exports a little after the app starts
  await expect(async () => {
    await page.goto('/architecture');
    for (const name of [/payments-api/, /checkout-web/])
      await expect(table.getByRole('row', { name })).toContainText(
        '✔ Export found',
        { timeout: 5_000 },
      );
  }).toPass({ timeout: 120_000 });
  const payments = table.getByRole('row', { name: /payments-api/ });
  // the list reads no source file: whether an export is current is said on the tab of the entity
  await payments.getByRole('link', { name: 'payments-api' }).click();
  await expect(page).toHaveURL(/\/payments-api\/architecture$/);
  await expect(
    page.getByRole('region', { name: 'Picture' }).locator('svg'),
  ).toBeVisible();
});

test('T-TOPO-UI-1 the tab lists the real pictures and shows the one chosen', async ({
  page,
}) => {
  await open(page, '/');
  await page.goto(TAB);
  const nav = page.getByRole('navigation', { name: 'Pictures' });
  await expect(nav.getByRole('link')).toHaveText([
    'payments-landscape',
    'payments-containers',
    'compliance',
  ]);
  await expect(
    page.getByRole('region', { name: 'Picture' }).locator('svg'),
  ).toBeVisible();
  await nav.getByRole('link', { name: 'payments-containers' }).click();
  await expect(page).toHaveURL(/view=payments-containers\.svg/);
  await expect(
    page.getByRole('heading', { name: 'payments-containers' }),
  ).toBeVisible();
});

test('T-TOPO-UI-3 a current export says so, and a changed workspace is out of date', async ({
  page,
}) => {
  await open(page, '/');
  await page.goto(TAB);
  await expect(
    page.getByRole('status', { name: 'Export state' }),
  ).toContainText('✔ Current');
  await page.goto(STALE);
  await expect(page.getByRole('alert', { name: 'Export state' })).toContainText(
    '✖ Out of date',
  );
  await expect(page.getByRole('alert')).toContainText('topo 0.1.0');
});

test('T-TOPO-UI-5 an element is picked by pointer and by keyboard and links to its entity', async ({
  page,
}) => {
  await open(page, '/');
  await page.goto(`${TAB}?view=payments-containers.svg`);
  const picture = page.getByRole('region', { name: 'Picture' });
  await picture.locator('[data-path="payments.ledger-service"]').click();
  const selected = page.getByRole('region', { name: 'Selected element' });
  await expect(selected).toContainText('payments.ledger-service');
  await expect(
    selected.getByRole('link', { name: 'ledger-service' }),
  ).toHaveAttribute('href', /\/catalog\/default\/component\/ledger-service$/);
  // the keyboard reaches the same boxes
  const api = picture.locator('[data-path="payments.payments-api"]');
  await api.focus();
  await page.keyboard.press('Enter');
  await expect(selected).toContainText('payments.payments-api');
  await expect(
    selected.getByRole('link', { name: 'payments-api' }),
  ).toBeVisible();
});

test('T-TOPO-UI-2 the text form lists the boxes and the lines between them', async ({
  page,
}) => {
  await open(page, '/');
  await page.goto(`${TAB}?view=payments-containers.svg`);
  await page.getByRole('button', { name: 'Text' }).click();
  await expect(page.getByRole('list', { name: 'Elements' })).toContainText(
    'Ledger service',
  );
  await expect(page.getByRole('list', { name: 'Connections' })).toContainText(
    'records the payment',
  );
});

test('T-TOPO-UI-6 the zoom buttons change the size', async ({ page }) => {
  await open(page, '/');
  await page.goto(TAB);
  const zoom = page.getByRole('group', { name: 'Zoom' });
  await zoom.getByRole('button', { name: 'Zoom in' }).click();
  await expect(zoom).toContainText('125%');
  await zoom.getByRole('button', { name: 'Reset zoom' }).click();
  await expect(zoom).toContainText('100%');
});

test('T-TOPO-FILE-3 what the browser is given has nothing in it that runs', async ({
  page,
}) => {
  await open(page, '/');
  await page.goto(TAB);
  const picture = page.getByRole('region', { name: 'Picture' });
  await expect(picture.locator('svg')).toBeVisible();
  expect(await picture.locator('script, foreignObject, [onclick]').count()).toBe(
    0,
  );
});

for (const [mode, emulate] of MODES)
  for (const width of [320, 1440])
    test(`T-TOPO-LINK-1 the Architecture page has no axe violations in ${mode} at ${width}px`, async ({
      page,
    }) => {
      await page.emulateMedia({ ...emulate, reducedMotion: 'reduce' });
      await open(page, '/');
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/architecture');
      await expect(page.getByRole('table', { name: 'Workspaces' })).toBeVisible();
      await page.waitForLoadState('networkidle');
      const axe = new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .exclude('[role="tablist"]');
      if (mode === 'forced-colors') axe.disableRules(['color-contrast']);
      const results = await axe.analyze();
      expect(
        results.violations.map(v => `${v.id}: ${v.nodes[0]?.target}`),
      ).toEqual([]);
    });

for (const [mode, emulate] of MODES)
  for (const width of [320, 1440])
    test(`T-TOPO-UI-6 the Architecture tab has no axe violations in ${mode} at ${width}px`, async ({
      page,
    }) => {
      await page.emulateMedia({ ...emulate, reducedMotion: 'reduce' });
      await open(page, '/');
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${TAB}?view=payments-containers.svg`);
      await expect(
        page.getByRole('region', { name: 'Picture' }).locator('svg'),
      ).toBeVisible();
      await page.waitForLoadState('networkidle');
      const axe = new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        // Backstage UI's tab bar points aria-controls at a panel it never renders (an upstream defect).
        .exclude('[role="tablist"]');
      if (mode === 'forced-colors') axe.disableRules(['color-contrast']);
      const results = await axe.analyze();
      expect(
        results.violations.map(v => `${v.id}: ${v.nodes[0]?.target}`),
      ).toEqual([]);
    });

test('T-FE-COV-29 the menu is sorted by title, with DevTools and then Settings last', async ({
  page,
}) => {
  await open(page, '/');
  const names = await page
    .getByRole('navigation')
    .first()
    .locator('a, button')
    .allInnerTexts();
  const clean = names.map(n => n.trim()).filter(Boolean);
  expect(clean.slice(-2)).toEqual(['DevTools', 'Settings']);
  const rest = clean.slice(0, -2).filter(n => n !== 'Decisions');
  expect(rest).toEqual([...rest].sort((a, b) => a.localeCompare(b)));
  expect(rest).toContain('Architecture');
});

test('T-TOPO-LINK-1 the overview of an entity shows its first picture and links to the tab', async ({
  page,
}) => {
  await open(page, '/');
  await page.goto('/catalog/default/component/payments-api');
  const card = page.getByRole('region', { name: 'Architecture' });
  await expect(card.getByRole('img', { name: 'payments-landscape' }).locator('svg')).toBeVisible();
  await card.getByRole('link', { name: /Open the 3 pictures/ }).click();
  await expect(page).toHaveURL(/\/payments-api\/architecture$/);
});

test('T-TOPO-LINK-2 the tab links to the cryptography of the same component, which has a CBOM', async ({
  page,
}) => {
  await open(page, '/');
  await page.goto(TAB);
  await page.getByRole('link', { name: 'Cryptography (CBOM)' }).click();
  await expect(page).toHaveURL(/\/payments-api\/cryptography$/);
  await expect(page.getByText(/Of 10 assets/)).toBeVisible();
});
