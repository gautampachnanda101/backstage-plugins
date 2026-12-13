import assert from 'node:assert/strict';
import { test } from 'node:test';
import { publishPacks } from './publish-packs.mjs';

const pack = (name, version) => ({
  file: `/p/${name.replace(/\W/g, '_')}.tgz`,
  name,
  version,
});
const harness = ({ served = [], failOn } = {}) => {
  const calls = [];
  return {
    calls,
    deps: {
      isServed: async p => served.includes(`${p.name}@${p.version}`),
      run: async args => {
        calls.push(args);
        if (failOn && args.includes(failOn)) throw new Error('npm failed');
      },
      log: () => {},
    },
  };
};
const flags = (calls, file) =>
  calls
    .filter(c => c.includes(file))
    .map(c => c.filter(a => a.startsWith('--')));

test('T-REL-5 every package is checked with a dry run before any is published, and then published with provenance', async () => {
  const a = pack('@s/a', '1.0.0');
  const b = pack('@s/b', '2.0.0');
  const { calls, deps } = harness();
  const r = await publishPacks([a, b], deps);
  assert.deepEqual(r, { published: ['@s/a@1.0.0', '@s/b@2.0.0'], skipped: [] });
  assert.deepEqual(
    calls.map(c => [c.includes('--dry-run'), c.includes('--provenance'), c[1]]),
    [
      [true, false, a.file],
      [true, false, b.file],
      [false, true, a.file],
      [false, true, b.file],
    ],
  );
  for (const c of calls) {
    assert.equal(c[0], 'publish');
    assert.ok(c.includes('--ignore-scripts'));
    assert.ok(c.includes('--access') && c.includes('public'));
  }
  assert.ok(flags(calls, a.file).length === 2);
});

test('T-REL-5 a version that npm already serves is skipped, so a release can be run again', async () => {
  const a = pack('@s/a', '1.0.0');
  const b = pack('@s/b', '2.0.0');
  const { calls, deps } = harness({ served: ['@s/a@1.0.0'] });
  const r = await publishPacks([a, b], deps);
  assert.deepEqual(r, { published: ['@s/b@2.0.0'], skipped: ['@s/a@1.0.0'] });
  assert.ok(calls.every(c => c[1] === b.file));
});

test('T-REL-5 when a dry run fails, nothing is published', async () => {
  const a = pack('@s/a', '1.0.0');
  const b = pack('@s/b', '2.0.0');
  const { calls, deps } = harness({ failOn: b.file });
  await assert.rejects(publishPacks([a, b], deps), /npm failed/);
  assert.ok(calls.every(c => c.includes('--dry-run')));
});

test('T-REL-5 a release with nothing to publish is an error, not a silent success', async () => {
  const { deps } = harness();
  await assert.rejects(publishPacks([], deps), /no package/i);
});
