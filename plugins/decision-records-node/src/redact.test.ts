import { redact, redactError } from './redact';
import { sha256Hex } from './hashing';
import { LIMITS } from './limits';

describe('redact', () => {
  it('T-NODE-SEC-1 replaces every occurrence of every secret', () => {
    expect(
      redact('a SECRET1 b SECRET1 c tok-2-xyz', ['SECRET1', 'tok-2-xyz']),
    ).toBe('a *** b *** c ***');
  });
  it('T-NODE-SEC-1 ignores short or empty secrets and escapes regex characters', () => {
    expect(redact('abc.def', ['abc', ''])).toBe('abc.def');
    expect(redact('x ab.cd+ef y abXcdYef', ['ab.cd+ef'])).toBe(
      'x *** y abXcdYef',
    );
  });
});

describe('redactError', () => {
  it('T-NODE-SEC-1 redacts a token in the message, a URL and a nested cause', () => {
    const inner = new Error('GET https://api.x/?token=s3cr3t-token failed');
    const outer = new Error('Authorization: Bearer s3cr3t-token rejected', {
      cause: inner,
    });
    const e = redactError(outer, ['s3cr3t-token']);
    expect(e.message).not.toContain('s3cr3t-token');
    expect((e.cause as Error).message).not.toContain('s3cr3t-token');
    expect(e.message).toContain('***');
  });
  it('T-NODE-SEC-1 handles non-Error values and errors without causes', () => {
    expect(redactError('plain s3cr3t-token', ['s3cr3t-token']).message).toBe(
      'plain ***',
    );
    expect(redactError(new Error('x'), ['s3cr3t-token']).cause).toBeUndefined();
    expect(redactError(undefined, ['s3cr3t-token']).message).toBe('undefined');
  });
});

describe('hashing and limits', () => {
  it('sha256Hex hashes strings and buffers', () => {
    expect(sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    expect(sha256Hex(Buffer.from('abc'))).toBe(sha256Hex('abc'));
  });
  it('LIMITS has the documented values', () => {
    expect(LIMITS).toMatchObject({
      recordBytes: 1_048_576,
      repoConfigBytes: 65_536,
      prFiles: 20,
      listLimitDefault: 25,
      listLimitMax: 100,
      perHostConcurrency: 4,
    });
  });
});
