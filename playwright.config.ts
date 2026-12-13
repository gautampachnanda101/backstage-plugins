import { defineConfig, devices } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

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

// TST-CI-6: with E2E_OFFLINE=1 the backend can only reach a proxy that refuses everything and records the attempt.
const offline = process.env.E2E_OFFLINE === '1';
const proxyPort = 18999;
process.env.E2E_PROXY_LOG ??= join(
  mkdtempSync(join(tmpdir(), 'e2e-offline-')),
  'attempts.log',
);
const proxyUrl = `http://127.0.0.1:${proxyPort}`;
const offlineEnv = offline
  ? {
      NODE_USE_ENV_PROXY: '1',
      HTTP_PROXY: proxyUrl,
      HTTPS_PROXY: proxyUrl,
      NO_PROXY: 'localhost,127.0.0.1,::1',
    }
  : {};

export default defineConfig({
  globalTeardown: './e2e/offline-teardown.ts',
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
  webServer: [
    ...(offline
      ? [
          {
            command: 'node scripts/e2e/refusing-proxy.mjs',
            url: `${proxyUrl}/__health`,
            reuseExistingServer: false,
            env: {
              PROXY_PORT: String(proxyPort),
              E2E_PROXY_LOG: process.env.E2E_PROXY_LOG,
            },
          },
        ]
      : []),
    {
      command: `node .yarn/releases/yarn-4.19.0.cjs backstage-cli repo start ${config}`,
      url: 'http://localhost:17007/.backstage/health/v1/readiness',
      reuseExistingServer: !process.env.CI && !offline,
      timeout: 15 * 60_000,
      env: offlineEnv,
    },
  ],
});
