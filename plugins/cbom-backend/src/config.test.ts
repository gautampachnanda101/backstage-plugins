import { ConfigReader } from '@backstage/config';
import {
  DEFAULT_RULES,
  DEFAULT_STATUSES,
} from '@gpachnanda/plugin-cbom-common';
import { cbomSettingsFromConfig } from './config';

describe('cbomSettingsFromConfig', () => {
  it('has built-in defaults', () => {
    expect(cbomSettingsFromConfig(new ConfigReader({}))).toEqual({
      defaultPath: 'cbom.json',
      maxBytes: 5 * 1024 * 1024,
      statuses: DEFAULT_STATUSES,
      rules: DEFAULT_RULES,
      decisions: [],
      expiryWindowDays: 60,
      schedule: {
        frequency: { minutes: 30 },
        timeout: { minutes: 10 },
        initialDelay: { seconds: 15 },
      },
    });
  });

  it('takes statuses, rules, path, size and schedule from config', () => {
    const settings = cbomSettingsFromConfig(
      new ConfigReader({
        cbom: {
          defaultPath: 'docs/crypto.json',
          maxBytes: 10,
          statuses: [
            { id: 'ok', label: 'Fine', rank: 2 },
            { id: 'no', label: 'No', rank: 1 },
            { id: 'not-assessed', label: '?', rank: 3 },
          ],
          rules: [{ status: 'no', names: ['RSA'] }],
          schedule: { frequency: { hours: 1 }, timeout: { minutes: 2 } },
        },
      }),
    );
    expect(settings).toMatchObject({
      defaultPath: 'docs/crypto.json',
      maxBytes: 10,
      rules: [{ status: 'no', names: ['RSA'] }],
      schedule: { frequency: { hours: 1 }, timeout: { minutes: 2 } },
    });
    expect(settings.statuses.map(s => s.id)).toEqual([
      'no',
      'ok',
      'not-assessed',
    ]);
  });

  it('T-CBOM-COL-4 refuses a rule naming an unknown status, and statuses without not-assessed', () => {
    expect(() =>
      cbomSettingsFromConfig(
        new ConfigReader({ cbom: { rules: [{ status: 'nope' }] } }),
      ),
    ).toThrow('unknown status "nope"');
    expect(() =>
      cbomSettingsFromConfig(
        new ConfigReader({
          cbom: { statuses: [{ id: 'x', label: 'X', rank: 1 }], rules: [] },
        }),
      ),
    ).toThrow('not-assessed');
  });
});
