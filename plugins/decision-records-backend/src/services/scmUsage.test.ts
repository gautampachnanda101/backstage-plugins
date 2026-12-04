import type { HostUsage } from '@gautampachnanda101/plugin-decision-records-common';
import { ScmUsageStore } from './scmUsage';

const host = (over: Partial<HostUsage> = {}): HostUsage => ({
  host: 'github.com',
  requests: 1,
  failures: 0,
  retries: 0,
  rateLimited: 0,
  circuitOpen: false,
  ...over,
});

describe('ScmUsageStore', () => {
  it('T-BE-USAGE-1 is empty until the first snapshot arrives', () => {
    expect(new ScmUsageStore().get()).toEqual({ hosts: [] });
  });

  it('T-BE-USAGE-1 keeps only the latest snapshot, and when it was received', () => {
    let t = Date.UTC(2026, 11, 4, 12, 0, 0);
    const store = new ScmUsageStore(() => t);
    store.set([host({ requests: 5 })]);
    t += 60_000;
    store.set([host({ requests: 9 }), host({ host: 'ghe.acme.io' })]);
    expect(store.get()).toEqual({
      hosts: [host({ requests: 9 }), host({ host: 'ghe.acme.io' })],
      updatedAt: '2026-12-04T12:01:00.000Z',
    });
  });
});
