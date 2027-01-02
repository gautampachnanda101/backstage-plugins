import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './offline';
import { API, open, token, waitForDecisions } from './helpers';

/**
 * TST-A11Y-2: axe on every page of the decision records plugin, in light, dark and forced-colors mode, at 320 and
 * 1440 px. Each page is checked once its own content has appeared and motion is off, so axe never reads a half-drawn page.
 */
const PAGES = [
  ['explore', 'Explore', 'Decision records'],
  ['dashboard', 'Dashboard', 'Key figures'],
  ['adoption', 'Adoption', 'Coverage'],
  ['engagement', 'Engagement', 'Engagement by record'],
  ['quality', 'Quality', 'Template compliance'],
  ['health', 'Health', 'Records that need attention'],
  ['publish', 'Publish', 'Publish records'],
] as const;
const MODES = [
  ['light', { colorScheme: 'light' }],
  ['dark', { colorScheme: 'dark' }],
  ['forced-colors', { forcedColors: 'active' }],
] as const;
const WIDTHS = [320, 1440] as const;
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

for (const [path, name, heading] of PAGES) {
  for (const [mode, emulate] of MODES) {
    for (const width of WIDTHS) {
      test(`T-TST-A11Y-2 ${name} has no axe violations in ${mode} at ${width}px`, async ({
        page,
      }) => {
        await page.emulateMedia({ ...emulate, reducedMotion: 'reduce' });
        // sign in on a wide screen, where the sidebar is visible, then narrow it
        await open(page, '/');
        await page.setViewportSize({ width, height: 900 });
        await page.goto(`/decisions/${path}`);
        await expect(
          page.getByRole('heading', { name: heading }).first(),
        ).toBeVisible();
        await page.waitForLoadState('networkidle');
        if (width === 320) {
          // FE-VIS-11 (WCAG 1.4.10): nothing makes the page itself wider than the screen
          const wider = await page.evaluate(
            () => document.documentElement.scrollWidth - window.innerWidth,
          );
          expect(wider).toBeLessThanOrEqual(1);
        }
        const axe = new AxeBuilder({ page })
          .withTags(TAGS)
          // Backstage UI's tab bar points aria-controls at a panel it never renders (an upstream defect, not ours).
          .exclude('[role="tablist"]');
        // Forced colours replace every colour with a system colour, so axe cannot judge contrast there; the other rules still run.
        if (mode === 'forced-colors') axe.disableRules(['color-contrast']);
        const results = await axe.analyze();
        expect(
          results.violations.map(v => `${v.id}: ${v.nodes[0]?.target}`),
        ).toEqual([]);
      });
    }
  }
}

// The search page with decision results and the decision facets open (SRCH-FE-6).
for (const [mode, emulate] of MODES) {
  for (const width of WIDTHS) {
    test(`T-TST-A11Y-2 Search has no axe violations in ${mode} at ${width}px`, async ({
      page,
    }) => {
      // the first test on a fresh server waits for the first index run
      test.setTimeout(240_000);
      await page.emulateMedia({ ...emulate, reducedMotion: 'reduce' });
      await open(page, '/');
      await waitForDecisions(page);
      // Lunr answers 500 until its first index run
      await expect
        .poll(
          async () => {
            const r = await page.request.get(
              `${API}/search/query?term=kafka&types%5B0%5D=adr`,
              { headers: { Authorization: `Bearer ${await token(page)}` } },
            );
            return r.ok() ? (await r.json()).results.length : 0;
          },
          { timeout: 120_000, intervals: [2_000, 5_000] },
        )
        .toBeGreaterThanOrEqual(1);
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/search?query=kafka');
      await expect(
        page.getByRole('link', { name: 'Run Kafka as the shared event bus' }),
      ).toBeVisible();
      // Backstage's search page leaves out every filter on a narrow screen, so there are no facets to open at 320 px
      if (width > 320)
        await page.getByRole('button', { name: 'Kind and status' }).click();
      await page.waitForLoadState('networkidle');
      const axe = new AxeBuilder({ page })
        .withTags(TAGS)
        // Backstage's own result rows: an <li> outside a list, and the low-contrast secondary text of the catalog item (upstream
        // defects). The facets, chips and saved searches are checked in full, and our result item has its own axe unit test.
        .exclude('.MuiListItem-divider')
        .exclude('[role="tablist"]');
      if (mode === 'forced-colors') axe.disableRules(['color-contrast']);
      const results = await axe.analyze();
      expect(
        results.violations.map(v => `${v.id}: ${v.nodes[0]?.target}`),
      ).toEqual([]);
    });
  }
}

test('T-TST-A11Y-2 a selected Tech Radar entry is readable in dark mode', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await open(page, '/tech-radar');
  await page.getByText('GitHub Actions').first().click();
  await page.waitForLoadState('networkidle');
  const results = await new AxeBuilder({ page })
    .include('[class*="RadarAccordion_container"]')
    .withRules(['color-contrast'])
    .analyze();
  expect(results.violations.map(v => `${v.id}: ${v.nodes[0]?.target}`)).toEqual(
    [],
  );
});
