import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { open, waitForRepositoryFacts } from './helpers';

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
  ['repositories', 'Repository insights', 'Compare repositories'],
  ['health', 'Health', 'Records that need attention'],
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
        if (path === 'repositories') await waitForRepositoryFacts(page);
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
