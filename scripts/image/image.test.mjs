import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parse } from 'yaml';
import { bakeConfig, builderArgs,
  stubBundleArgs, imageTags, stockBuildArgs } from './plan.mjs';
import { describeHub } from './describe.mjs';

const compose = parse(
  readFileSync(
    new URL('../../docker/stock/compose.yaml', import.meta.url),
    'utf8',
  ),
);

test('T-TST-IMG-1 the image is built with the Dockerfile that create-app generated, from the generated app only', () => {
  const args = stockBuildArgs('/work/out', 'decisions-stock:test');
  assert.equal(
    args[args.indexOf('-f') + 1],
    '/work/out/app/packages/backend/Dockerfile',
  );
  assert.equal(
    args.at(-1),
    '/work/out/app',
    'the build context is the generated app, not this repository',
  );
  assert.equal(args[args.indexOf('-t') + 1], 'decisions-stock:test');
});

test('T-TST-IMG-1 nothing from plugins/ goes into the builder, and the packages come from the registry', () => {
  const args = builderArgs({
    outDir: '/work/out',
    registry: 'http://host.docker.internal:4873',
    image: 'b:1',
  });
  const text = args.join(' ');
  assert.doesNotMatch(text, /plugins\//);
  assert.match(text, /CONSUMER_REGISTRY=http:\/\/host\.docker\.internal:4873/);
  assert.ok(
    args.includes('/work/out:/out'),
    'the generated app is handed back through /out',
  );
});

test('T-TST-IMG-1 without a registry the builder uses npmjs.com', () => {
  const args = builderArgs({ outDir: '/o', registry: undefined, image: 'b:1' });
  assert.doesNotMatch(args.join(' '), /CONSUMER_REGISTRY/);
});

test('T-TST-IMG-2 compose has Postgres with a health check, an app that waits for it, a configurable port, and read-only samples', () => {
  const { postgres, app } = compose.services;
  assert.ok(postgres.healthcheck, 'postgres health check');
  assert.equal(app.depends_on.postgres.condition, 'service_healthy');
  assert.ok(
    app.ports.some(p => String(p).includes('${DECISIONS_PORT:-7007}:7007')),
  );
  const samples = app.volumes.find(v => String(v).includes('/data/repos'));
  assert.ok(samples?.endsWith(':ro'), 'sample records are mounted read-only');
});

test('T-TST-IMG-2 the demo and real use run the same image, only configuration differs', () => {
  assert.equal(
    compose.services.app.image,
    '${DECISIONS_IMAGE:-decisions-stock:local}',
  );
  assert.equal(compose.services.app.build, undefined);
});

test('T-TST-IMG-2 a variable that is not set is passed through unset, never as an empty string (Backstage rejects "")', () => {
  const env = compose.services.app.environment;
  assert.ok(
    'GITHUB_TOKEN' in env,
    'GITHUB_TOKEN is passed through when the host sets it',
  );
  assert.equal(env.GITHUB_TOKEN, null);
});

test('T-TST-IMG-5 the demo configuration comes from the repository demo app: its organisation tree, repositories and rules, with only the folders changed for the container', async () => {
  const { demoConfig } = await import('./demo-config.mjs');
  const out = demoConfig(
    {
      app: {
        title: 'not copied',
        extensions: [{ 'home-page-widget:home/random-joke': false }],
      },
      catalog: {
        rules: [{ allow: ['Component', 'ADR'] }],
        locations: [{ type: 'file', target: '../../examples/examples.yaml' }],
      },
      orgUnits: { units: [{ id: 'acme', name: 'Acme', type: 'org' }] },
      decisionRecords: {
        privacy: { identitySalt: 'demo' },
        discovery: { repos: ['https://github.com/acme/architecture'] },
        dev: {
          localRepos: {
            enabled: true,
            root: '../../.demo/repos',
            outDir: '../../.demo/pull-requests',
            hostAlias: 'github.com',
          },
        },
      },
    },
    {
      builder: 'external',
      publisher: { type: 'local', local: { publishDirectory: '../../x' } },
    },
  );
  assert.deepEqual(Object.keys(out).sort(), [
    'app',
    'catalog',
    'decisionRecords',
    'orgUnits',
    'techdocs',
  ]);
  // the same example entities as the demo app, from the folder mounted into the container, so that records
  // resolve their `decision-for` references (the systems, components and users), and the same kinds are allowed
  assert.deepEqual(out.catalog, {
    rules: [{ allow: ['Component', 'ADR'] }],
    locations: [{ type: 'file', target: '/data/examples/examples.yaml' }],
  });
  // TechDocs are the pre-built pages of the examples, so Docs pages are not empty and nothing is built
  assert.equal(out.techdocs.builder, 'external');
  assert.equal(
    out.techdocs.publisher.local.publishDirectory,
    '/data/examples/techdocs-site',
  );
  // CNV-APP-1: the demo does not load the widget that calls a third-party web service
  assert.deepEqual(out.app.extensions, [
    { 'home-page-widget:home/random-joke': false },
  ]);
  assert.equal(out.orgUnits.units[0].id, 'acme');
  assert.deepEqual(out.decisionRecords.discovery.repos, [
    'https://github.com/acme/architecture',
  ]);
  assert.deepEqual(out.decisionRecords.dev.localRepos, {
    enabled: true,
    root: '/data/repos',
    outDir: '/data/pull-requests',
    hostAlias: 'github.com',
    // public projects and made-up ones: without this they count as private and cannot be published (TST-IMG-37)
    visibility: 'public',
  });
});

test('T-TST-IMG-5 a repository demo app without decision records is refused, not silently emptied', async () => {
  const { demoConfig } = await import('./demo-config.mjs');
  assert.throws(() => demoConfig({ app: {} }), /decisionRecords/);
});

test('T-TST-IMG-6 the demo has Vault, a setup job the app waits for, and a signer that carries no private key', () => {
  const { vault, 'vault-setup': setup, app } = compose.services;
  assert.match(
    vault.image,
    /^hashicorp\/vault:\d+\.\d+/,
    'a pinned image, never latest',
  );
  assert.ok(vault.healthcheck, 'vault health check');
  assert.equal(setup.depends_on.vault.condition, 'service_healthy');
  assert.equal(
    app.depends_on['vault-setup'].condition,
    'service_completed_successfully',
  );
  const authoring = JSON.parse(
    app.environment.APP_CONFIG_decisionRecords_authoring_github_app,
  );
  assert.equal(authoring.signer.type, 'vault-transit');
  assert.equal(authoring.signer.keyName, 'github-app');
  assert.doesNotMatch(JSON.stringify(authoring), /BEGIN|privateKey/);
});

test('T-TST-IMG-7 the signer token may sign with one key and do nothing else', () => {
  const script = readFileSync(
    new URL('../../docker/stock/vault-setup.sh', import.meta.url),
    'utf8',
  );
  const policy =
    script.match(
      /vault policy write backstage-signer - <<'EOF'\n([\s\S]*?)\nEOF/,
    )?.[1] ?? '';
  const paths = [...policy.matchAll(/path "([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(paths, ['transit/sign/github-app/*']);
  assert.match(policy, /capabilities = \["update"\]/);
  assert.doesNotMatch(policy, /read|list|delete|sudo|export/);
  assert.match(
    script,
    /-no-default-policy/,
    'no default policy that could read other things',
  );
});

test('T-TST-IMG-9 the image builder asks for the Tech Insights steps, and the consumer test does not', async () => {
  const args = builderArgs({ outDir: '/o', registry: undefined, image: 'b:1' });
  assert.ok(
    args.includes(
      'CONSUMER_EXTRAS=tech-insights,search,cryptography,confluence,architecture,demo-topologue,demo-readers',
    ),
  );
  const { extraGuides } = await import('../consumer/steps.mjs');
  assert.deepEqual(extraGuides(undefined), []);
  assert.deepEqual(extraGuides(''), []);
  assert.deepEqual(extraGuides('tech-insights'), [
    'docs/user-guide/tech-insights.md',
  ]);
  assert.throws(() => extraGuides('nope'), /unknown extra "nope"/);
});

test('T-TST-IMG-9 the Tech Insights guide page has steps that install and switch the plugins on', async () => {
  const { extractSteps } = await import('../consumer/steps.mjs');
  const steps = extractSteps(
    readFileSync(
      new URL('../../docs/user-guide/tech-insights.md', import.meta.url),
      'utf8',
    ),
  );
  const shell = steps
    .filter(s => s.type === 'sh')
    .map(s => s.code)
    .join('\n');
  for (const pkg of [
    '@backstage-community/plugin-tech-insights-backend',
    '@backstage-community/plugin-tech-insights-backend-module-jsonfc',
    '@gpachnanda/plugin-tech-insights-backend-module-decision-records',
    '@backstage-community/plugin-tech-insights',
  ])
    assert.match(shell, new RegExp(`${pkg}(@|\\s|$)`));
  const edits = steps.filter(s => s.type !== 'sh');
  assert.ok(edits.some(e => e.file === 'packages/backend/src/index.ts'));
  // the settings come from the preset the package ships (MET-TI-6), appended to app-config.local.yaml
  assert.match(
    shell,
    /cat node_modules\/@gpachnanda\/plugin-tech-insights-backend-module-decision-records\/defaults\.yaml >> app-config\.local\.yaml/,
  );
});

test('T-TST-IMG-9 the demo configuration carries the techInsights section of the demo app', async () => {
  const { demoConfig } = await import('./demo-config.mjs');
  const techInsights = { factRetrievers: { decisionRecordsFactRetriever: {} } };
  const out = demoConfig(
    { decisionRecords: { privacy: {} }, techInsights },
    undefined,
  );
  assert.deepEqual(out.techInsights, techInsights);
  assert.equal(
    demoConfig({ decisionRecords: { privacy: {} } }).techInsights,
    undefined,
  );
});

test('T-TST-IMG-4 the smoke checks use the address they are given, not one fixed when the file is loaded', async () => {
  const { addresses } = await import('../consumer/smoke.mjs');
  assert.deepEqual(addresses({}, {}), {
    front: 'http://localhost:13000',
    back: 'http://localhost:17007',
  });
  assert.deepEqual(
    addresses(
      { CONSUMER_FRONTEND: 'http://f', CONSUMER_BACKEND: 'http://b' },
      {},
    ),
    { front: 'http://f', back: 'http://b' },
  );
  // an address passed to the call wins over the environment: the demo passes its own port
  assert.deepEqual(
    addresses(
      { CONSUMER_BACKEND: 'http://b' },
      { front: 'http://localhost:7100', back: 'http://localhost:7100' },
    ),
    { front: 'http://localhost:7100', back: 'http://localhost:7100' },
  );
});

test('T-TST-IMG-4 the demo passes the address of its own port to the smoke checks', () => {
  const run = readFileSync(new URL('./run.mjs', import.meta.url), 'utf8');
  assert.match(run, /smoke\(\{[^}]*front: `http:\/\/localhost:\$\{port\}`/s);
});

test('T-TST-IMG-10 the public example repositories are the ones that can be read live; the made-up Acme ones never are', async () => {
  const { liveRepos } = await import('./demo-config.mjs');
  assert.deepEqual(
    liveRepos({
      decisionRecords: {
        discovery: {
          repos: [
            'https://github.com/acme/architecture',
            { url: 'https://github.com/backstage/backstage', ref: 'master' },
            'https://github.com/adr/madr',
            { url: 'https://github.com/acme/payments-api' },
          ],
        },
      },
    }),
    ['backstage/backstage', 'adr/madr'],
  );
  assert.deepEqual(liveRepos({ decisionRecords: {} }), []);
});

test('T-TST-IMG-10 with a GitHub token the demo reads the public repositories live, and without one it stays on the sample files', async () => {
  const { liveEnv } = await import('./plan.mjs');
  assert.deepEqual(liveEnv({ GITHUB_TOKEN: 'x' }, ['a/b', 'c/d']), {
    DECISIONS_LIVE_REPOS: '["a/b","c/d"]',
  });
  assert.deepEqual(liveEnv({}, ['a/b']), {});
  assert.deepEqual(
    liveEnv({ GITHUB_TOKEN: 'x', DECISIONS_LIVE: '0' }, ['a/b']),
    {},
  );
  assert.deepEqual(liveEnv({ GITHUB_TOKEN: 'x' }, []), {});
  assert.equal(
    compose.services.app.environment
      .APP_CONFIG_decisionRecords_dev_localRepos_live,
    '${DECISIONS_LIVE_REPOS:-[]}',
  );
});

// comments explain the file; only what it does is checked
const demoDockerfile = readFileSync(
  new URL('../../docker/demo/Dockerfile', import.meta.url),
  'utf8',
)
  .split('\n')
  .filter(l => !l.startsWith('#'))
  .join('\n');
const imageConfig = parse(
  readFileSync(
    new URL('../../docker/demo/app-config.image.yaml', import.meta.url),
    'utf8',
  ),
);

test('T-TST-IMG-11 the demo layer sits on the unmodified stock image and adds the samples and the demo settings', () => {
  assert.match(demoDockerfile, /^FROM base$/m);
  assert.match(demoDockerfile, /COPY .*repos \/data\/repos/);
  assert.match(demoDockerfile, /COPY .*examples \/data\/examples/);
  assert.match(demoDockerfile, /app-config\.demo\.yaml/);
  assert.match(demoDockerfile, /NODE_ENV=development/);
  assert.match(demoDockerfile, /EXPOSE 7007/);
});

test('T-TST-IMG-11 the demo names its own in-memory database, because the stock template now asks for embedded-postgres, which the image does not carry', () => {
  assert.deepEqual(imageConfig.backend.database, {
    client: 'better-sqlite3',
    connection: ':memory:',
  });
});

test('T-TST-IMG-11 it starts Backstage with the demo settings, and neither Postgres nor Vault nor a mount is needed', () => {
  const cmd = /^CMD (\[.*\])$/m.exec(demoDockerfile);
  const words = JSON.parse(cmd[1]);
  assert.deepEqual(words.slice(0, 2), ['sh', '-c']);
  assert.match(words[2], /exec node packages\/backend /);
  assert.ok(words[2].includes('app-config.demo.yaml'));
  assert.ok(
    !words[2].includes('app-config.production.yaml'),
    'the production file would switch to Postgres',
  );
  assert.doesNotMatch(demoDockerfile, /VOLUME|vault|POSTGRES/i);
  assert.equal(imageConfig.backend.listen, ':7007');
  assert.equal(imageConfig.backend.baseUrl, 'http://localhost:7007');
  assert.equal(imageConfig.app.baseUrl, 'http://localhost:7007');
  assert.deepEqual(imageConfig.auth.providers.guest, {});
  assert.equal(
    imageConfig.decisionRecords.search.retryWhenEmpty.intervalSeconds,
    10,
    'the first search index is retried quickly',
  );
});

test('T-TST-IMG-11 the image carries no secret of ours', () => {
  // the stand-in Confluence's made-up sign-in is no secret (TST-IMG-26); it is checked for exactly in T-TST-IMG-37
  const { publishers, ...rest } = imageConfig.decisionRecords;
  assert.deepEqual(Object.keys(publishers), ['confluence']);
  assert.doesNotMatch(
    demoDockerfile + JSON.stringify({ ...imageConfig, decisionRecords: rest }),
    /token|secret|password|ghp_/i,
  );
});

test('T-TST-IMG-12 the builder asks for the search extra, as well as Tech Insights', () => {
  const args = builderArgs({ outDir: '/o', registry: undefined, image: 'b' });
  assert.ok(
    args.includes(
      'CONSUMER_EXTRAS=tech-insights,search,cryptography,confluence,architecture,demo-topologue,demo-readers',
    ),
  );
});

test('T-TST-IMG-13 the image is named and tagged by the plugin version and latest, in both registries', () => {
  assert.deepEqual(
    imageTags('0.5.1', [
      'ghcr.io/gautampachnanda101',
      'docker.io/gautampachnanda',
    ]),
    [
      'ghcr.io/gautampachnanda101/decision-records-demo:0.5.1',
      'ghcr.io/gautampachnanda101/decision-records-demo:latest',
      'docker.io/gautampachnanda/decision-records-demo:0.5.1',
      'docker.io/gautampachnanda/decision-records-demo:latest',
    ],
  );
});

test('T-TST-IMG-13 the demo is built from the stock image in one build, for both architectures, with an SBOM and provenance', () => {
  const bake = bakeConfig({
    stock: '/w/app',
    demo: '/w/demo',
    dockerfile: '/r/docker/demo/Dockerfile',
    tags: ['a:1'],
    platforms: ['linux/amd64', 'linux/arm64'],
  });
  assert.equal(
    bake.target.stock.dockerfile,
    '/w/app/packages/backend/Dockerfile',
  );
  assert.equal(bake.target.demo.contexts.base, 'target:stock');
  assert.deepEqual(bake.target.demo.platforms, ['linux/amd64', 'linux/arm64']);
  assert.deepEqual(bake.target.stock.platforms, bake.target.demo.platforms);
  assert.deepEqual(bake.target.demo.tags, ['a:1']);
  assert.deepEqual(bake.target.demo.attest, [
    'type=sbom',
    'type=provenance,mode=max',
  ]);
  assert.deepEqual(bake.group.default.targets, ['demo']);
});

test('T-TST-IMG-14 the guide says how to switch the examples off, or keep only some, with settings the image already reads', () => {
  const guide = readFileSync(
    new URL('../../docs/user-guide/docker.md', import.meta.url),
    'utf8',
  );
  assert.match(guide, /## Turn the examples off/);
  assert.match(guide, /^APP_CONFIG_decisionRecords_discovery_repos=\[\]$/m);
  assert.match(guide, /^APP_CONFIG_catalog_locations=\[\]$/m);
  assert.match(guide, /--env-file no-examples\.env/);
  assert.match(guide, /"kind":"RFC"/, 'an example of keeping one repository');
});

test('T-TST-IMG-15 the image says what it is: OCI labels and an index annotation carry the description and the source', () => {
  const bake = bakeConfig({
    stock: '/s',
    demo: '/d',
    dockerfile: '/f',
    tags: ['a:1'],
    platforms: ['linux/amd64'],
    version: '0.5.2',
  });
  const labels = bake.target.demo.labels;
  assert.equal(labels['org.opencontainers.image.version'], '0.5.2');
  assert.equal(labels['org.opencontainers.image.licenses'], 'Apache-2.0');
  assert.match(
    labels['org.opencontainers.image.source'],
    /github\.com\/gautampachnanda101\/backstage-plugins/,
  );
  assert.ok(labels['org.opencontainers.image.description'].length > 20);
  assert.ok(
    bake.target.demo.annotations.includes(
      `index:org.opencontainers.image.description=${labels['org.opencontainers.image.description']}`,
    ),
    'registries read the description from the index of a multi-platform image',
  );
});

test('T-TST-IMG-15 the Docker Hub page is set from docker/demo/README.md, with the token only in the sign-in request', async () => {
  const calls = [];
  const fetchFn = async (url, init) => {
    calls.push({ url, init });
    return url.endsWith('/users/login')
      ? { ok: true, json: async () => ({ token: 'jwt-1' }) }
      : { ok: true, json: async () => ({}) };
  };
  await describeHub(fetchFn, {
    username: 'u',
    token: 'secret-token',
    repo: 'u/decision-records-demo',
    short: 'short text',
    full: '# full',
  });
  assert.equal(calls[0].url, 'https://hub.docker.com/v2/users/login');
  assert.deepEqual(JSON.parse(calls[0].init.body), {
    username: 'u',
    password: 'secret-token',
  });
  assert.equal(
    calls[1].url,
    'https://hub.docker.com/v2/repositories/u/decision-records-demo/',
  );
  assert.equal(calls[1].init.method, 'PATCH');
  assert.equal(calls[1].init.headers.authorization, 'JWT jwt-1');
  assert.deepEqual(JSON.parse(calls[1].init.body), {
    description: 'short text',
    full_description: '# full',
  });
  assert.doesNotMatch(JSON.stringify(calls[1]), /secret-token/);
});

test('T-TST-IMG-15 a refused sign-in or update is reported without the token', async () => {
  const refuse = async () => ({
    ok: false,
    status: 401,
    text: async () => 'no',
  });
  await assert.rejects(
    describeHub(refuse, {
      username: 'u',
      token: 'tok-xyz',
      repo: 'u/r',
      short: 's',
      full: 'f',
    }),
    err => /401/.test(err.message) && !/tok-xyz/.test(err.message),
  );
});

test('T-TST-IMG-15 the workflow sets the Docker Hub page after the push, only when the secrets exist, and a failure does not fail the release', () => {
  const wf = parse(
    readFileSync(
      new URL('../../.github/workflows/image.yml', import.meta.url),
      'utf8',
    ),
  );
  const steps = wf.jobs.image.steps;
  const push = steps.findIndex(s => /Push the image/.test(s.name ?? ''));
  const step = steps.findIndex(s => /Describe/.test(s.name ?? ''));
  assert.ok(step > push, 'after the push');
  assert.match(steps[step].if, /HAS_DOCKERHUB == 'true'/);
  assert.equal(steps[step]['continue-on-error'], true);
  assert.match(steps[step].run, /image-describe/);
  const readme = readFileSync(
    new URL('../../docker/demo/README.md', import.meta.url),
    'utf8',
  );
  assert.match(
    readme,
    /docker run --rm -p 7007:7007 -p 127\.0\.0\.1:8099:8099 gautampachnanda\/decision-records-demo/,
  );
});

test('T-TST-IMG-17 the run commands in the guide and the Docker Hub README work in Bash, PowerShell and cmd: one line, no quoting, no continuation', () => {
  for (const f of ['docs/user-guide/docker.md', 'docker/demo/README.md']) {
    const text = readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
    const blocks = [...text.matchAll(/```sh\n([\s\S]*?)```/g)].map(m => m[1]);
    const runs = blocks.filter(b => /docker run/.test(b));
    assert.ok(runs.length > 0, f);
    for (const b of runs) {
      assert.equal(b.trim().split('\n').length, 1, `${f}: one line`);
      assert.doesNotMatch(b, /['"\\]/, `${f}: no quotes or continuation`);
    }
  }
});

test('T-TST-IMG-18 the docs explain that search errors briefly after a start because it is Backstage search building its first index', () => {
  for (const f of [
    'docs/user-guide/search.md',
    'docs/user-guide/docker.md',
    'docker/demo/README.md',
  ]) {
    const text = readFileSync(
      new URL(`../../${f}`, import.meta.url),
      'utf8',
    ).replace(/\s+/g, ' ');
    assert.match(text, /Error encountered while fetching search results/, f);
    assert.match(text, /Backstage'?s? (own )?search/i, f);
    assert.match(text, /first index/i, f);
  }
});

test('T-TST-IMG-15 the describe step prints nothing taken from the environment, where the Docker Hub secrets are', () => {
  const run = readFileSync(new URL('./run.mjs', import.meta.url), 'utf8');
  const step = run.slice(
    run.indexOf("command === 'image-describe'"),
    run.indexOf("command === 'down'"),
  );
  assert.ok(step.includes('describeHub'), 'found the step');
  assert.doesNotMatch(step, /console\.\w+\([^)]*(username|token|process\.env)/);
});

test('T-TST-IMG-21 the pushed image carries the plugin version in its labels, not "local"', () => {
  const run = readFileSync(new URL('./run.mjs', import.meta.url), 'utf8');
  const push = run.slice(run.indexOf("command === 'image-push'"));
  assert.match(
    push,
    /bake\(\s*imageTags\(version, registries\),\s*\[[^\]]*\],\s*\['--push'\],\s*version,?\s*\)/,
  );
});

test('T-TST-IMG-20 the image build waits for the published version before it installs it', () => {
  const run = readFileSync(new URL('./run.mjs', import.meta.url), 'utf8');
  assert.match(
    run,
    /await waitForVersion\([^)]*pluginVersion\(\)[^)]*\);\s*await buildImage\(\)/s,
  );
});

test('T-TST-IMG-26 the catalog graph page follows the org hierarchy far enough to reach the top-level org', () => {
  const app = parse(
    readFileSync(new URL('../../app-config.yaml', import.meta.url), 'utf8'),
  );
  const page = app.app.extensions.find(e => e['page:catalog-graph'])[
    'page:catalog-graph'
  ].config;
  assert.ok(
    page.relationPairs.some(([a, b]) => a === 'parentOf' && b === 'childOf'),
    'groups link to their parent org',
  );
  // system -> owning team -> sub-org -> org is three steps
  assert.ok(page.maxDepth >= 3);
});

test('T-TST-IMG-27 the catalog graph page opens filtered to the organisation structure, so the organisations are readable', () => {
  const app = parse(
    readFileSync(new URL('../../app-config.yaml', import.meta.url), 'utf8'),
  );
  const page = app.app.extensions.find(e => e['page:catalog-graph'])[
    'page:catalog-graph'
  ].config;
  assert.deepEqual(page.selectedKinds, ['System', 'Group', 'Domain']);
  assert.deepEqual(page.selectedRelations, [
    'ownedBy',
    'ownerOf',
    'parentOf',
    'childOf',
    'partOf',
    'hasPart',
  ]);
  // every default is also offered in the filter, so the viewer can widen it
  const offered = page.relationPairs.flat();
  for (const r of page.selectedRelations) assert.ok(offered.includes(r), r);
});

test('T-TST-IMG-28 the demo writes its pull requests to a folder only the app user owns, not to /tmp, and runs as that user', () => {
  const lines = demoDockerfile.split('\n');
  const mk = lines.findIndex(l => /mkdir -p \/data\/pull-requests/.test(l));
  assert.ok(mk > 0, 'the folder is created');
  assert.match(lines[mk], /chown node:node \/data\/pull-requests/);
  assert.equal(lines[mk - 1], 'USER root', 'only that step runs as root');
  assert.ok(
    lines.findIndex((l, i) => i > mk && l === 'USER node') > mk,
    'back to node before the app starts',
  );
});

test('T-TST-IMG-29 the cryptography and Confluence guide pages have steps that install and switch the plugins on', async () => {
  const { extractSteps, extraGuides } = await import('../consumer/steps.mjs');
  for (const [name, packages] of [
    [
      'cryptography',
      ['@gpachnanda/plugin-cbom-backend', '@gpachnanda/plugin-cbom'],
    ],
    [
      'architecture',
      ['@gpachnanda/plugin-topologue-backend', '@gpachnanda/topologue'],
    ],
    [
      'confluence',
      [
        '@gpachnanda/plugin-decision-records-backend-module-confluence',
        '@gpachnanda/plugin-decision-records-backend-module-diagram-renderer',
      ],
    ],
  ]) {
    const [guide] = extraGuides(name);
    const steps = extractSteps(
      readFileSync(new URL(`../../${guide}`, import.meta.url), 'utf8'),
    );
    const shell = steps.filter(s => s.type === 'sh').map(s => s.code);
    for (const pkg of packages)
      assert.match(shell.join('\n'), new RegExp(`${pkg}(\\s|$)`, 'm'));
    assert.ok(steps.some(s => s.file === 'packages/backend/src/index.ts'));
  }
});

test('T-TST-IMG-31 the image has the architecture extra, so the published demo draws the catalog', async () => {
  const { builderArgs } = await import('./plan.mjs');
  const args = builderArgs({ outDir: '/o', image: 'i' });
  const extras = args.find(a => a.startsWith('CONSUMER_EXTRAS='));
  assert.match(extras, /(^|,)architecture(,|$)/);
  assert.match(
    readFileSync(
      new URL('../../docker/consumer/Dockerfile', import.meta.url),
      'utf8',
    ),
    /COPY [^\n]*docs\/user-guide\/architecture\.md/,
  );
});

test('T-TST-IMG-30 the image reads the demo repositories for the cryptography page: its steps register the local reader, and the builder has them', async () => {
  const { extraGuides, extractSteps } = await import('../consumer/steps.mjs');
  const [guide] = extraGuides('demo-readers');
  assert.equal(guide, 'docker/demo/local-readers.md');
  const steps = extractSteps(
    readFileSync(new URL(`../../${guide}`, import.meta.url), 'utf8'),
  );
  const edits = steps.filter(
    s => s.type === 'edit' && s.file === 'packages/backend/src/index.ts',
  );
  assert.ok(
    edits.some(s =>
      /import \{ localUrlReaderService \} from '@gpachnanda\/plugin-catalog-backend-module-decision-records'/.test(
        s.code,
      ),
    ),
    'imports the reader',
  );
  assert.ok(
    edits.some(
      s =>
        /backend\.add\(localUrlReaderService\)/.test(s.code) &&
        s.before === 'backend.start();',
    ),
    'registers it before the start',
  );
  assert.match(
    readFileSync(
      new URL('../../docker/consumer/Dockerfile', import.meta.url),
      'utf8',
    ),
    /COPY [^\n]*docker\/demo\/local-readers\.md/,
  );
});

test('T-TST-IMG-32 the demo image adds the Topologue Tech Insights and search modules, and the builder has their steps', async () => {
  const { builderArgs } = await import('./plan.mjs');
  const extras = builderArgs({ outDir: '/o', image: 'i' }).find(a =>
    a.startsWith('CONSUMER_EXTRAS='),
  );
  const names = extras.replace('CONSUMER_EXTRAS=', '').split(',');
  // they need Tech Insights, search and the architecture plugin installed first
  for (const before of ['tech-insights', 'search', 'architecture'])
    assert.ok(names.indexOf(before) < names.indexOf('demo-topologue'), before);
  const { extraGuides, extractSteps } = await import('../consumer/steps.mjs');
  const [guide] = extraGuides('demo-topologue');
  assert.equal(guide, 'docker/demo/topologue-modules.md');
  const code = extractSteps(
    readFileSync(new URL(`../../${guide}`, import.meta.url), 'utf8'),
  )
    .filter(
      s => s.type === 'edit' && s.file === 'packages/backend/src/index.ts',
    )
    .map(s => s.code)
    .join('\n');
  assert.match(code, /plugin-topologue-backend\/tech-insights/);
  assert.match(code, /plugin-topologue-backend\/search/);
  assert.match(
    readFileSync(
      new URL('../../docker/consumer/Dockerfile', import.meta.url),
      'utf8',
    ),
    /COPY docker\/demo\/topologue-modules\.md/,
  );
});

/**
 * Parts of the dev app that the demo image leaves out on purpose, each with the reason. Anything else that the dev
 * backend loads MUST be in the image, so a part that works in `yarn dev` cannot be missing from what people run.
 */
const NOT_IN_THE_IMAGE = {};

test('T-TST-IMG-33 every plugin and module that the dev app loads is also in the demo image, unless it is listed with a reason', async () => {
  const { extraGuides, extractSteps } = await import('../consumer/steps.mjs');
  const { builderArgs } = await import('./plan.mjs');
  const extras = builderArgs({ outDir: '/o', image: 'i' })
    .find(a => a.startsWith('CONSUMER_EXTRAS='))
    .replace('CONSUMER_EXTRAS=', '');
  const read = file =>
    readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');
  // what the image builder runs: the install guide, then each extra
  const inTheImage = ['docs/user-guide/install.md', ...extraGuides(extras)]
    .flatMap(g => extractSteps(read(g)))
    .map(s => s.code)
    .join('\n');
  const dev = read('packages/backend/src/index.ts');
  const loaded = [...dev.matchAll(/import\('(@gpachnanda\/[^']+)'\)/g)].map(
    m => m[1],
  );
  assert.ok(loaded.length >= 10, 'the dev backend list was read');
  const missing = loaded.filter(
    name => !inTheImage.includes(`'${name}'`) && !NOT_IN_THE_IMAGE[name],
  );
  assert.deepEqual(
    missing,
    [],
    `loaded by packages/backend/src/index.ts but not added by any step of the demo image: add a step in a guide or in docker/demo, or list it in NOT_IN_THE_IMAGE with the reason`,
  );
  for (const [name, reason] of Object.entries(NOT_IN_THE_IMAGE)) {
    assert.ok(reason.length > 10, `${name} needs a reason`);
    assert.ok(
      loaded.includes(name),
      `${name} is listed but the dev app does not load it`,
    );
  }
});

test('T-TST-IMG-39 the image runs the publisher often enough to show a superseded banner', () => {
  const { confluence } = imageConfig.decisionRecords.publishers;
  assert.deepEqual(confluence.schedule, {
    frequency: { minutes: 1 },
    timeout: { minutes: 10 },
  });
});

test('T-TST-IMG-37 the image publishes to a stand-in Confluence that runs beside the backend', () => {
  const { confluence } = imageConfig.decisionRecords.publishers;
  assert.equal(confluence.enabled, true);
  assert.equal(confluence.baseUrl, 'http://localhost:8099/wiki');
  assert.deepEqual(confluence.auth.cloud, {
    email: 'svc@acme.io',
    apiToken: 'tok',
  });
  assert.equal(confluence.mode, 'manual');
  assert.match(demoDockerfile, /COPY .*confluence\.mjs \/data\/confluence\.mjs/);
  assert.match(demoDockerfile, /CONFLUENCE_LOCAL_HOST=0\.0\.0\.0/);
  assert.match(demoDockerfile, /EXPOSE 7007 8099/);
  assert.match(demoDockerfile, /node \/data\/confluence\.mjs & exec/);
});

test('T-TST-IMG-37 the stand-in is bundled into one file, because the image has neither its source nor msw', () => {
  const args = stubBundleArgs('/o/confluence.mjs');
  assert.equal(args[0], 'scripts/confluence-local.mjs');
  for (const flag of ['--bundle', '--platform=node', '--format=esm', '--outfile=/o/confluence.mjs'])
    assert.ok(args.includes(flag), flag);
});
