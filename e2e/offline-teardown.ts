import { existsSync, readFileSync } from 'node:fs';
import { attemptsIn } from '../scripts/e2e/offline.mjs';

/** TST-CI-6: the backend must not have tried to reach anything outside localhost either. */
export default function globalTeardown() {
  const log = process.env.E2E_PROXY_LOG;
  if (process.env.E2E_OFFLINE !== '1' || !log || !existsSync(log)) return;
  const attempts = attemptsIn(readFileSync(log, 'utf8'));
  if (attempts.length > 0) {
    throw new Error(
      `The backend tried to reach the network ${
        attempts.length
      } time(s):\n${attempts.join('\n')}`,
    );
  }
}
