import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { readdirSync } from 'node:fs';
import { applyEdit, extractSteps } from './steps.mjs';
import { FORMAT_TEMPLATES } from './smoke.mjs';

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

test('T-TST-REL-7 the harness drops our own packages from the Yarn cache and keeps everything else', async () => {
  const { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } =
    await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { dropOwnPackages, NPM_SCOPE } = await import('./steps.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'yarn-cache-'));
  try {
    const ours = [
      `@${NPM_SCOPE}-plugin-org-units-npm-0.0.1-aaaaaaaaaa-1.zip`,
      `@${NPM_SCOPE}-plugin-decision-records-npm-0.0.1-bbbbbbbbbb-2.zip`,
    ];
    const others = [
      '@backstage-core-components-npm-1.0.0-cccccccccc-3.zip',
      'express-npm-4.21.0-dddddddddd-4.zip',
      `${NPM_SCOPE}-lookalike-npm-1.0.0-eeeeeeeeee-5.zip`,
    ];
    for (const f of [...ours, ...others]) writeFileSync(join(dir, f), 'x');
    assert.deepEqual(dropOwnPackages(dir).sort(), [...ours].sort());
    assert.deepEqual(readdirSync(dir).sort(), [...others].sort());
    // an empty or missing cache folder is fine
    assert.deepEqual(dropOwnPackages(dir), []);
    assert.deepEqual(dropOwnPackages(join(dir, 'missing')), []);
    assert.ok(!existsSync(join(dir, 'missing')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }

  const compose = readFileSync(
    new URL('../../docker/consumer/compose.yaml', import.meta.url),
    'utf8',
  );
  assert.match(compose, /yarn-cache[^\n]*:\/root\/\.yarn\/berry\/cache/);
});

test('T-TST-REL-2 make-app.mjs imports every steps.mjs function it calls (it only runs inside Docker, so a missing import would otherwise show up as a 15 minute wait)', async () => {
  const steps = await import('./steps.mjs');
  const src = readFileSync(new URL('./make-app.mjs', import.meta.url), 'utf8');
  const imported = new Set(
    (src.match(/import\s*\{([^}]*)\}\s*from\s*'\.\/steps\.mjs'/)?.[1] ?? '')
      .split(',')
      .map(s => s.trim())
      .filter(Boolean),
  );
  for (const name of Object.keys(steps)) {
    if (new RegExp(`\\b${name}\\s*\\(`).test(src)) {
      assert.ok(imported.has(name), `${name} is called but not imported`);
    }
  }
  assert.ok(imported.has('dropOwnPackages'));
});

test('T-TST-REL-12 the search guide page installs the module and switches it on, and the consumer app asks for it', async () => {
  const { extraGuides } = await import('./steps.mjs');
  assert.deepEqual(extraGuides('search'), ['docs/user-guide/search.md']);
  const steps = extractSteps(
    readFileSync(
      new URL('../../docs/user-guide/search.md', import.meta.url),
      'utf8',
    ),
  );
  assert.ok(
    steps.some(
      s =>
        s.type === 'sh' &&
        /plugin-search-backend-module-decision-records/.test(s.code),
    ),
    'installs the module',
  );
  assert.ok(
    steps.some(
      s =>
        s.type === 'edit' &&
        s.file === 'packages/backend/src/index.ts' &&
        /search-backend-module-decision-records/.test(s.code),
    ),
    'adds it to the backend',
  );
  assert.ok(
    steps.some(
      s =>
        s.type === 'edit' &&
        s.file === 'app-config.yaml' &&
        /collators:/.test(s.code) &&
        /kind:/.test(s.code),
    ),
    'limits the catalog collator (SRCH-COL-5)',
  );
  const read = p =>
    readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
  assert.match(
    read('docker/consumer/Dockerfile'),
    /docs\/user-guide\/search\.md/,
  );
  assert.match(
    read('docker/consumer/compose.yaml'),
    /CONSUMER_EXTRAS: search,cryptography,confluence/,
  );
  for (const f of ['run', 'released']) {
    assert.match(
      read(`scripts/consumer/${f}.mjs`),
      /smoke\(\{ search: true \}\)/,
    );
  }
});

test('T-TST-REL-13 a search answer counts only when it holds the sample record once', async () => {
  const { foundOnce } = await import('./smoke.mjs');
  const hit = title => ({ document: { title } });
  assert.equal(
    foundOnce({ results: [hit('Use PostgreSQL'), hit('Other')] }, 'PostgreSQL'),
    true,
  );
  assert.equal(foundOnce({ results: [hit('Other')] }, 'PostgreSQL'), false);
  assert.equal(
    foundOnce(
      { results: [hit('Use PostgreSQL'), hit('PostgreSQL again')] },
      'PostgreSQL',
    ),
    false,
  );
  assert.equal(foundOnce({}, 'PostgreSQL'), false);
});

test('T-TST-REL-14 search must answer within its budget counted from readiness, and the wait left shrinks as time passes', async () => {
  const { searchWait } = await import('./smoke.mjs');
  // no budget: the generous default of five minutes
  assert.equal(searchWait(1000, 2000, undefined), 5 * 60_000);
  // a budget of 45 s that started at 1 000 ms: with 10 s gone, 35 s are left
  assert.equal(searchWait(1000, 11_000, 45_000), 35_000);
  // already over budget: nothing left, so the check fails at once instead of waiting
  assert.equal(searchWait(1000, 60_000, 45_000), 0);
});

test('T-TST-IMG-16 the demo image has to answer search within 45 seconds of being ready', () => {
  const run = readFileSync(
    new URL('../image/run.mjs', import.meta.url),
    'utf8',
  );
  assert.match(run, /searchWithinMs: 45_000/);
});

test('T-TST-REL-15 the consumer image holds every local file that make-app.mjs and steps.mjs import', () => {
  const read = p =>
    readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
  const dockerfile = read('docker/consumer/Dockerfile');
  for (const file of ['make-app', 'steps']) {
    const source = read(`scripts/consumer/${file}.mjs`);
    for (const [, spec] of source.matchAll(/from '(\.[^']+)'/g)) {
      // ./steps.mjs from scripts/consumer, ../lib/args.mjs from scripts/lib, and so on
      const path = new URL(
        spec,
        new URL('../consumer/x.mjs', import.meta.url),
      ).pathname.replace(/^.*\/scripts\//, 'scripts/');
      assert.ok(
        dockerfile.includes(path),
        `docker/consumer/Dockerfile does not copy ${path}, which ${file}.mjs imports`,
      );
    }
  }
});

test('T-TST-REL-2 an edit block that is wrong says which line of the guide its opening fence is on', () => {
  const guide = 'intro\n\n```ts consumer-edit before="x"\ny\n```\n';
  assert.throws(
    () => extractSteps(guide),
    /^Error: the edit at line 3 has no file/,
  );
  const both = 'a\n```ts consumer-edit file="f"\ny\n```\n';
  assert.throws(
    () => extractSteps(both),
    /the edit at line 2 needs exactly one of before="…" or append/,
  );
});

test('T-TST-REL-2 an edit step keeps its file, anchor and code, and an append step has no anchor', () => {
  const [edit, append] = extractSteps(
    '```ts consumer-edit file="a.ts" before="export"\nline\n```\n```ts consumer-edit file="b.ts" append\nmore\n```\n',
  );
  assert.deepEqual(edit, {
    type: 'edit',
    file: 'a.ts',
    before: 'export',
    append: false,
    code: 'line',
  });
  assert.deepEqual(append, {
    type: 'edit',
    file: 'b.ts',
    before: undefined,
    append: true,
    code: 'more',
  });
});

test('T-TST-REL-19 the smoke check names the template of each example record, and there is one example for each', () => {
  const examples = readdirSync('examples/decision-formats').filter(f =>
    f.endsWith('.md'),
  );
  assert.equal(examples.length, FORMAT_TEMPLATES.length);
  const named = [];
  for (const name of examples) {
    const text = readFileSync(`examples/decision-formats/${name}`, 'utf8');
    // one example has no front matter on purpose: it says ACTIVE under Status, as people write it, so the
    // template is found from its headings and its own lifecycle reads the status (COM-LIFE-9)
    named.push(
      /^template: (.+)$/m.exec(text)?.[1] ??
        (text.includes('## Decided Approach') ? 'gareth-morgan' : name),
    );
  }
  assert.deepEqual([...named].sort(), [...FORMAT_TEMPLATES].sort());
});

test('T-TST-IMG-38 the smoke check publishes the sample record and finds its page', async () => {
  const { publishSample } = await import('./smoke.mjs');
  const sent = [];
  const get = async () => ({
    items: [
      { metadata: { namespace: 'default', name: 'other', title: 'Other' } },
      { metadata: { namespace: 'default', name: 'g', title: 'Use gRPC' } },
    ],
  });
  const bodies = [];
  const post = async (path, body) => {
    sent.push(path);
    bodies.push(body);
    return path.endsWith('/publish/confluence') && body?.records
      ? { results: [{ status: 'skipped-unchanged' }] }
      : { status: 'published' };
  };
  const url = 'http://localhost:8099';
  await publishSample({ sample: 'gRPC', get, post, url, read: async () => '<li>Use gRPC</li>' });
  assert.deepEqual(sent, [
    '/api/decision-records/records/adr/default/g/publish/confluence',
    '/api/decision-records/publish/confluence',
  ]);
  assert.deepEqual(bodies[1], { records: ['adr:default/g'] });
  await assert.rejects(
    publishSample({
      sample: 'gRPC',
      get,
      url,
      read: async () => 'Use gRPC',
      post: async (_path, body) =>
        body?.records ? { results: [] } : { status: 'published' },
    }),
    /publishing many/,
  );
  await assert.rejects(
    publishSample({ sample: 'gRPC', get, url, read: async () => '', post }),
    /not shown/,
  );
  await assert.rejects(
    publishSample({
      sample: 'gRPC',
      get,
      url,
      read: async () => 'Use gRPC',
      post: async () => ({ status: 'refused', reason: 'PRIVATE' }),
    }),
    /refused PRIVATE/,
  );
});

test('T-TST-IMG-39 the smoke check publishes a superseded record and waits for its banner', async () => {
  const { bannerSample } = await import('./smoke.mjs');
  const run = (status, page) =>
    bannerSample({
      sample: 'event sourcing',
      url: 'http://localhost:8099',
      timeoutMs: 30,
      everyMs: 1,
      get: async path =>
        path.includes('/publish')
          ? [{ target: 'confluence', externalId: '1007', lastStatus: status }]
          : {
              items: [
                {
                  metadata: { namespace: 'default', name: 'es', title: 'Use event sourcing' },
                },
              ],
            },
      post: async () => ({ status: 'published' }),
      read: async address => {
        assert.equal(address, 'http://localhost:8099/wiki/preview/pages/1007');
        return page;
      },
    });
  await run('retired', '<aside>This decision is superseded.</aside>');
  await assert.rejects(run('published', ''), /banner/);
  await assert.rejects(run('retired', '<p>no notice</p>'), /does not say/);
});
