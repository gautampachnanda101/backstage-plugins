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
  await expect(page.getByRole('row').nth(1)).toContainText('SHA-1');
  await page.getByLabel('Name contains').fill('rsa');
  await expect(page.getByRole('row')).toHaveCount(2);
  await page.getByRole('link', { name: 'RSA-2048' }).click();
  await expect(page.getByText('src/auth/keys.ts:12')).toBeVisible();
  await expect(page).toHaveURL(/\?asset=/);
});

for (const [mode, emulate] of MODES) {
  for (const width of [320, 1440]) {
    test(`T-CBOM-UI-5 Cryptography has no axe violations in ${mode} at ${width}px`, async ({
      page,
    }) => {
      await page.emulateMedia({ ...emulate, reducedMotion: 'reduce' });
      await open(page, '/');
      await page.setViewportSize({ width, height: 900 });
      await page.goto(TAB);
      await expect(page.getByRole('table')).toBeVisible();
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
