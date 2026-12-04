import { createHash } from 'crypto';
import { decisionEntityName, slug } from './entityName';

const hash = (s: string) => createHash('sha256').update(s).digest('hex');
const valid = /^[a-z0-9]([-_.]?[a-z0-9])*$/;

describe('decisionEntityName', () => {
  it('T-COM-NAME-1 uses repo, scope, kind and padded number', () => {
    expect(
      decisionEntityName({
        repoSlug: 'architecture',
        scopeId: 'fintech-payments',
        kind: 'ADR',
        number: 42,
        fileStem: 'x',
        hash,
      }),
    ).toBe('architecture-fintech-payments-adr-0042');
    expect(
      decisionEntityName({
        repoSlug: 'payments-api',
        scopeId: 'default',
        kind: 'ADR',
        number: 8,
        fileStem: 'x',
        hash,
      }),
    ).toBe('payments-api-adr-0008');
  });

  it('T-COM-NAME-1 uses the file stem when there is no number and the id when given', () => {
    expect(
      decisionEntityName({
        repoSlug: 'r',
        scopeId: 'default',
        kind: 'RFC',
        fileStem: 'Use Postgres!',
        hash,
      }),
    ).toBe('r-rfc-use-postgres');
    expect(
      decisionEntityName({
        repoSlug: 'r',
        scopeId: 'default',
        kind: 'ADR',
        number: 1,
        fileStem: 'x',
        id: 'fintech/payments/adr-0043',
        hash,
      }),
    ).toBe('fintech-payments-adr-0043');
  });

  it('T-COM-NAME-2 truncates long names deterministically with a hash suffix', () => {
    const input = {
      repoSlug: 'a'.repeat(200),
      scopeId: 'default',
      kind: 'ADR' as const,
      number: 1,
      fileStem: 'x',
      hash,
    };
    const a = decisionEntityName(input);
    expect(a.length).toBeLessThanOrEqual(63);
    expect(a).toBe(decisionEntityName(input));
    expect(a).toMatch(valid);
    expect(a.slice(-8)).toBe(
      hash(slug(`${'a'.repeat(200)}-adr-0001`)).slice(0, 8),
    );
  });

  it('T-COM-NAME-3 always yields a valid entity name, even for Unicode input', () => {
    for (const stem of ['日本語', '🙂🙂', '--__--', 'ÀÉÎ', '']) {
      const n = decisionEntityName({
        repoSlug: 'repo',
        scopeId: 'default',
        kind: 'ADR',
        fileStem: stem,
        hash,
      });
      expect(n).toMatch(valid);
    }
  });

  it('T-COM-NAME-1 falls back to "record" when the id has no usable characters', () => {
    expect(
      decisionEntityName({
        repoSlug: 'r',
        scopeId: 'default',
        kind: 'ADR',
        fileStem: 'x',
        id: '!!!',
        hash,
      }),
    ).toBe('record');
  });

  it('T-COM-NAME-1 slug trims, lowers and collapses', () => {
    expect(slug('  --Hello__World!!  ')).toBe('hello-world');
  });
});
