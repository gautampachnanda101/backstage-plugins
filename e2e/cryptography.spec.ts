import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './offline';
import { open } from './helpers';

/** SPEC-12: the Cryptography tab against the demo's CBOM, from the file in the repository to the screen. */
const TAB = '/catalog/default/component/payments-api/cryptography';
const MODES = [
  ['light', { colorScheme: 'light' }],
  ['dark', { colorScheme: 'dark' }],
  ['forced-colors', { forcedColors: 'active' }],
] as const;

test('T-CBOM-UI-3 a deprecated asset is listed first and opens with its places', async ({
  page,
}) => {
  await open(page, '/');
  await page.goto(TAB);
  await expect(page.getByText(/Of 10 assets: 2 Deprecated/)).toBeVisible();
  await expect(
    page.getByRole('table', { name: 'Assets' }).getByRole('row').nth(1),
  ).toContainText('SHA-1');
  await page.getByLabel('Name contains').fill('rsa');
  await expect(
    page.getByRole('table', { name: 'Assets' }).getByRole('row'),
  ).toHaveCount(2);
  await page.getByRole('link', { name: 'RSA-2048' }).click();
  await expect(page.getByText('src/auth/keys.ts:12')).toBeVisible();
  await expect(page).toHaveURL(/\?asset=/);
});

test('T-CBOM-UI-6 an asset links to the ADR that chose it, and a flagged one can be proposed', async ({
  page,
}) => {
  // the ADR reaches the catalog a little after the app starts
  test.setTimeout(240_000);
  await open(page, '/');
  await expect(async () => {
    await page.goto(TAB);
    await expect(
      page.getByRole('link', { name: 'Sign tokens with RS256' }),
    ).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 180_000 });
  await page
    .getByRole('link', { name: 'Propose a decision for SHA-1' })
    .click();
  await expect(page.getByLabel('Title')).toHaveValue(
    'Replace SHA-1 in payments-api',
  );
  await page.getByRole('button', { name: 'Open pull request' }).click();
  await expect(page.getByText(/Pull request opened/)).toBeVisible();
});

test('T-CBOM-UI-9 the organisation page compares owners and lists algorithms', async ({
  page,
}) => {
  await open(page, '/');
  await page.getByRole('link', { name: 'Cryptography', exact: true }).click();
  const owners = page.getByRole('table', { name: 'By owner' });
  await expect(owners).toContainText('payments');
  await page.getByRole('link', { name: 'By algorithm' }).click();
  await expect(page.getByRole('table', { name: 'By algorithm' })).toContainText(
    'RSA-2048',
  );
});

const PAGES = [
  ['the tab', TAB, 'Assets'],
  ['the organisation page', '/cryptography', 'By owner'],
  ['the algorithm view', '/cryptography?view=algorithm', 'By algorithm'],
] as const;

for (const [what, path, table] of PAGES)
  for (const [mode, emulate] of MODES) {
    for (const width of [320, 1440]) {
      test(`T-CBOM-UI-5 Cryptography, ${what}, has no axe violations in ${mode} at ${width}px`, async ({
        page,
      }) => {
        await page.emulateMedia({ ...emulate, reducedMotion: 'reduce' });
        await open(page, '/');
        await page.setViewportSize({ width, height: 900 });
        await page.goto(path);
        await expect(page.getByRole('table', { name: table })).toBeVisible();
        await page.waitForLoadState('networkidle');
        const axe = new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
          // Backstage UI's tab bar points aria-controls at a panel it never renders (an upstream defect).
          .exclude('[role="tablist"]');
        // forced colours replace every colour with a system colour, so contrast cannot be judged there
        if (mode === 'forced-colors') axe.disableRules(['color-contrast']);
        const results = await axe.analyze();
        expect(
          results.violations.map(v => `${v.id}: ${v.nodes[0]?.target}`),
        ).toEqual([]);
      });
    }
  }
