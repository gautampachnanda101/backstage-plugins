import { test as base, expect } from '@playwright/test';
import { isLocalUrl } from '../scripts/e2e/offline.mjs';

/**
 * TST-CI-6: with E2E_OFFLINE=1 every request that leaves localhost is aborted and fails the test, so a CDN,
 * a font host, telemetry or a public renderer cannot slip in unnoticed (ADR019 §1).
 */
export const OFFLINE = process.env.E2E_OFFLINE === '1';

export const test = base.extend<{ offlineGuard: void }>({
  offlineGuard: [
    async ({ page }, use) => {
      const blocked: string[] = [];
      if (OFFLINE) {
        await page.route('**', route => {
          const url = route.request().url();
          if (isLocalUrl(url)) return route.fallback();
          blocked.push(url);
          return route.abort('blockedbyclient');
        });
      }
      await use();
      expect(blocked, 'requests that left localhost').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
