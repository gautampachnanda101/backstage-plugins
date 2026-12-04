import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseMode, requestedMode } from './techdocs-mode.mjs';

const has = tools => name => tools.includes(name);

test('prefers local mkdocs, then docker, then prebuilt', () => {
  assert.equal(chooseMode({ has: has(['mkdocs', 'docker']) }), 'local');
  assert.equal(chooseMode({ has: has(['docker']) }), 'docker');
  assert.equal(chooseMode({ has: has([]) }), 'prebuilt');
});

test('an explicit choice wins over detection', () => {
  assert.equal(
    chooseMode({ requested: 'prebuilt', has: has(['mkdocs']) }),
    'prebuilt',
  );
});

test('rejects an unknown mode', () => {
  assert.throws(
    () => chooseMode({ requested: 'cloud', has: has([]) }),
    /Unknown TechDocs mode "cloud"/,
  );
});

test('reads the requested mode from the flag, then the environment', () => {
  assert.equal(
    requestedMode(['--techdocs=docker'], { TECHDOCS_MODE: 'local' }),
    'docker',
  );
  assert.equal(requestedMode([], { TECHDOCS_MODE: 'local' }), 'local');
  assert.equal(requestedMode([], {}), undefined);
});
