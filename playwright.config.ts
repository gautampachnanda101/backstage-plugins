import { defineConfig, devices } from '@playwright/test';
import { resolve } from 'node:path';

/**
 * End-to-end tests with axe (TST-CI-1, TST-A11Y-2). They run against the demo app started with config/e2e.yaml,
 * which reads only the fictional "acme" repositories built offline by `node scripts/build-demo-fixtures.mjs`.
 */
// Absolute paths: each package runs from its own folder, so relative ones would not resolve (as in scripts/dev.mjs).
const config = [
  'app-config.yaml',
  'config/techdocs-prebuilt.yaml',
  'config/e2e.yaml',
]
  .flatMap(c => ['--config', resolve(c)])
  .join(' ');

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  timeout: 60_000,
  expect: { timeout: 30_000 },
  use: {
    baseURL: 'http://localhost:13000',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `node .yarn/releases/yarn-4.19.0.cjs backstage-cli repo start ${config}`,
    url: 'http://localhost:17007/.backstage/health/v1/readiness',
    reuseExistingServer: !process.env.CI,
    timeout: 15 * 60_000,
  },
});
