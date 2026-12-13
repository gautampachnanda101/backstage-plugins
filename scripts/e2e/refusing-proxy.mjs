// Started by playwright.config.ts for the offline run. Its log is checked by e2e/offline-teardown.ts.
import { startRefusingProxy } from './offline.mjs';

const { PROXY_PORT, E2E_PROXY_LOG } = process.env;
await startRefusingProxy({ port: Number(PROXY_PORT), log: E2E_PROXY_LOG });
