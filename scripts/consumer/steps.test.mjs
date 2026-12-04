import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { applyEdit, extractSteps } from './steps.mjs';

const doc = [
  '# Guide',
  '',
  '```sh',
  'yarn start',
  '```',
  '',
  '```sh consumer-step',
  'yarn add a',
  'yarn add b',
  '```',
  '',
  '```ts consumer-edit file="packages/backend/src/index.ts" before="backend.start();"',
  "backend.add(import('x'));",
  '```',
  '',
  '```yaml consumer-edit file="app-config.local.yaml" append',
  'app:',
  '  packages: all',
  '```',
  '',
  '````md consumer-edit file="a/b.md" append',
  '```inner',
  '```',
  '````',
  '',
].join('\n');

test('T-TST-REL-2 extracts only consumer blocks, in order', () => {
  const steps = extractSteps(doc);
  assert.deepEqual(
    steps.map(s => s.type),
    ['sh', 'edit', 'edit', 'edit'],
  );
  assert.equal(steps[0].code, 'yarn add a\nyarn add b');
  assert.deepEqual(
    { file: steps[1].file, before: steps[1].before, append: steps[1].append },
    {
      file: 'packages/backend/src/index.ts',
      before: 'backend.start();',
      append: false,
    },
  );
  assert.deepEqual(
    { file: steps[2].file, before: steps[2].before, append: steps[2].append },
    { file: 'app-config.local.yaml', before: undefined, append: true },
  );
  assert.equal(steps[3].code, '```inner\n```');
});

test('T-TST-REL-2 a document with no consumer blocks gives no steps', () => {
  assert.deepEqual(extractSteps('# x\n\n```sh\nls\n```\n'), []);
});

test('T-TST-REL-2 an edit block needs a file and one of before or append', () => {
  assert.throws(
    () => extractSteps('```ts consumer-edit before="x"\ny\n```\n'),
    /file/,
  );
  assert.throws(
    () => extractSteps('```ts consumer-edit file="a"\ny\n```\n'),
    /before=.*append/,
  );
  assert.throws(
    () =>
      extractSteps('```ts consumer-edit file="a" append before="x"\ny\n```\n'),
    /before=.*append/,
  );
});

test('T-TST-REL-2 an unclosed block is an error', () => {
  assert.throws(() => extractSteps('```sh consumer-step\nls\n'), /not closed/);
});

test('T-TST-REL-2 applyEdit inserts above the first line that holds the text', () => {
  const out = applyEdit('a\nbackend.start();\nz\n', {
    before: 'backend.start();',
    append: false,
    code: 'X\n',
  });
  assert.equal(out, 'a\nX\nbackend.start();\nz\n');
  assert.equal(
    applyEdit('one\ntwo\n', { before: 'two', append: false, code: 'inserted' }),
    'one\ninserted\ntwo\n',
  );
});

test('T-TST-REL-2 applyEdit fails when the text to insert before is missing', () => {
  assert.throws(
    () =>
      applyEdit('nothing', {
        before: 'backend.start();',
        append: false,
        code: 'x',
      }),
    /backend\.start/,
  );
});

test('T-TST-REL-2 applyEdit appends, creating the file when it is missing', () => {
  assert.equal(applyEdit(undefined, { append: true, code: 'a: 1' }), 'a: 1\n');
  assert.equal(
    applyEdit('x: 1', { append: true, code: 'a: 1' }),
    'x: 1\na: 1\n',
  );
  assert.equal(
    applyEdit('x: 1\n', { append: true, code: 'a: 1\n' }),
    'x: 1\na: 1\n',
  );
});

test('T-TST-REL-2 the real install guide has the steps the Docker test needs', () => {
  const steps = extractSteps(
    readFileSync(
      new URL('../../docs/user-guide/install.md', import.meta.url),
      'utf8',
    ),
  );
  assert.equal(steps.filter(s => s.type === 'sh').length, 2);
  assert.ok(
    steps.some(
      s =>
        s.file === 'packages/backend/src/index.ts' &&
        s.before === 'backend.start();',
    ),
  );
  assert.ok(steps.some(s => s.file === 'app-config.local.yaml' && s.append));
  assert.ok(steps.some(s => /docs\/adr\/0001/.test(s.file ?? '')));
});

test('T-TST-REL-1 the generated app sends our scope, and only our scope, to the throw-away registry', async () => {
  const { existsSync, readdirSync, readFileSync } = await import('node:fs');
  const { NPM_SCOPE, registryRc } = await import('./steps.mjs');
  const root = new URL('../../plugins/', import.meta.url);
  const names = readdirSync(root)
    .filter(d => existsSync(new URL(`${d}/package.json`, root)))
    .map(
      d =>
        JSON.parse(readFileSync(new URL(`${d}/package.json`, root), 'utf8'))
          .name,
    );
  assert.ok(names.length > 0);
  for (const name of names) assert.ok(name.startsWith(`@${NPM_SCOPE}/`), name);

  const rc = registryRc('nodeLinker: node-modules\n', 'http://verdaccio:4873');
  assert.match(
    rc,
    new RegExp(
      `npmScopes:\\n  ${NPM_SCOPE}:\\n    npmRegistryServer: "http://verdaccio:4873"`,
    ),
  );
  assert.match(rc, /npmMinimalAgeGate: 0/);
  assert.match(rc, /unsafeHttpWhitelist:\n {2}- verdaccio/);
  // a stock minimum age is lowered, not duplicated
  const lowered = registryRc(
    'npmMinimalAgeGate: 3d\n',
    'http://verdaccio:4873',
  );
  assert.equal(lowered.match(/npmMinimalAgeGate/g).length, 1);
  assert.match(lowered, /npmMinimalAgeGate: 0/);
});
