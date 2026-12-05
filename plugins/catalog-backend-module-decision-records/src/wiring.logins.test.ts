import { ConfigReader } from '@backstage/config';
import { createDecisionRecordsCatalog, WiringDeps } from './wiring';
import { GithubScmProvider } from './scm';

jest.mock('./scm', () => {
  const actual = jest.requireActual('./scm');
  return {
    ...actual,
    GithubScmProvider: jest.fn(function make(o: unknown) {
      return new actual.GithubScmProvider(o);
    }),
  };
});

const wire = (privacy: Record<string, unknown>) =>
  createDecisionRecordsCatalog({
    config: new ConfigReader({
      integrations: { github: [{ host: 'github.com' }] },
      decisionRecords: {
        privacy: { identitySalt: 'unit-test-salt', ...privacy },
      },
    }),
    logger: { warn: jest.fn(), info: jest.fn(), debug: jest.fn() },
    createTaskRunner: jest.fn(() => ({ run: jest.fn(async () => {}) })) as any,
    urlReader: {} as any,
    catalogApi: {} as any,
    auth: {} as any,
    discovery: {} as any,
    fetch: jest.fn() as any,
    extraProviders: [],
    env: undefined,
    cwd: '/tmp',
  } as WiringDeps);

describe('createDecisionRecordsCatalog and privacy.showLogins', () => {
  beforeEach(() => (GithubScmProvider as unknown as jest.Mock).mockClear());

  it('T-MET-ENG-1 gives the GitHub provider the showLogins setting, off by default', () => {
    wire({});
    expect(GithubScmProvider).toHaveBeenLastCalledWith(
      expect.objectContaining({ showLogins: false }),
    );
    wire({ showLogins: true });
    expect(GithubScmProvider).toHaveBeenLastCalledWith(
      expect.objectContaining({ showLogins: true }),
    );
  });
});
