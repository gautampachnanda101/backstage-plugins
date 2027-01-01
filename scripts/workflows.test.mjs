import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parse } from 'yaml';
import { STEPS } from './verify.mjs';

const load = name =>
  parse(
    readFileSync(
      new URL(`../.github/workflows/${name}`, import.meta.url),
      'utf8',
    ),
  );
const runs = wf =>
  Object.values(wf.jobs)
    .flatMap(j => (j.steps ?? []).map(s => s.run).filter(Boolean))
    .join('\n');
const uses = wf =>
  Object.values(wf.jobs).flatMap(j =>
    (j.steps ?? []).map(s => s.uses).filter(Boolean),
  );

const release = load('release.yml');
const imageWf = load('image.yml');
const ci = load('ci.yml');
const consumer = load('consumer.yml');
const security = load('security.yml');

test('T-TST-REL-6 the release workflow runs only on pushes to main, never on a pull request', () => {
  assert.deepEqual(Object.keys(release.on).sort(), ['push']);
  assert.deepEqual(release.on.push.branches, ['main']);
});

test('T-TST-REL-6 publishing waits for the consumer test on the same commit', () => {
  assert.equal(release.jobs.consumer.uses, './.github/workflows/consumer.yml');
  assert.ok([release.jobs.release.needs].flat().includes('consumer'));
});

test('T-TST-REL-8 the plan runs first, and a push that raises no version skips the consumer test and the release', () => {
  assert.ok([release.jobs.consumer.needs].flat().includes('plan'));
  assert.ok([release.jobs.release.needs].flat().includes('plan'));
  for (const name of ['consumer', 'release']) {
    assert.match(
      String(release.jobs[name].if),
      /needs\.plan\.outputs\.publish == 'true'/,
      name,
    );
  }
  assert.match(
    String(release.jobs.plan.outputs.publish),
    /steps\.plan\.outputs\.publish/,
  );
  assert.match(
    String(release.jobs.pack.steps.map(s => s.env?.PACKAGES).join('')),
    /needs\.plan\.outputs\.packages/,
  );
  assert.equal(release.jobs.plan.permissions['id-token'], undefined);
});

test('T-TST-REL-6 publishing uses npm trusted publishing: provenance, an OIDC token, and no stored npm secret', () => {
  const job = release.jobs.release;
  assert.equal(job.permissions['id-token'], 'write');
  assert.equal(job.permissions.contents, 'read');
  const text = JSON.stringify(release);
  assert.doesNotMatch(text, /NPM_TOKEN|NODE_AUTH_TOKEN|changesets\/action/);
  // setup-node's registry-url exports a placeholder NODE_AUTH_TOKEN, which npm then uses instead of the OIDC identity
  assert.doesNotMatch(JSON.stringify(release), /registry-url/);
  assert.match(runs(release), /release-plan\.mjs/);
  assert.match(runs(release), /publish-packs\.mjs/);
  const publisher = readFileSync(
    new URL('./publish-packs.mjs', import.meta.url),
    'utf8',
  );
  for (const flag of ['--provenance', '--ignore-scripts', '--dry-run'])
    assert.ok(publisher.includes(flag), flag);
  assert.match(String(job.if), /steps\.|gautampachnanda101\/backstage-plugins/);
  assert.match(String(job.if), /gautampachnanda101\/backstage-plugins/);
});

test('T-TST-REL-11 dependency install scripts never run in the job that can publish', () => {
  // an install runs the lifecycle scripts of every dependency, and the publish job holds the npm OIDC identity
  for (const [name, job] of Object.entries(release.jobs)) {
    const text = (job.steps ?? []).map(s => s.run ?? '').join('\n');
    if (job.permissions?.['id-token'] === 'write') {
      assert.doesNotMatch(text, /yarn|npm (ci|install)|build:all|tsc/, name);
    }
  }
  const pack = release.jobs.pack;
  assert.equal(pack.permissions['id-token'], undefined);
  assert.match(
    (pack.steps ?? []).map(s => s.run ?? '').join('\n'),
    /yarn.* install --immutable/,
  );
  const upload = pack.steps.find(s =>
    String(s.uses).startsWith('actions/upload-artifact@'),
  );
  const download = release.jobs.release.steps.find(s =>
    String(s.uses).startsWith('actions/download-artifact@'),
  );
  assert.ok(upload && download, 'the tarballs travel as an artifact');
  assert.equal(upload.with.name, download.with.name);
  for (const need of ['plan', 'consumer', 'pack'])
    assert.ok([release.jobs.release.needs].flat().includes(need), need);
  assert.ok([pack.needs].flat().includes('consumer'));
});

test('T-TST-REL-6 the release compares against the previous push and does not keep the checkout token', () => {
  const steps = release.jobs.plan.steps;
  const checkout = steps.find(s =>
    String(s.uses).startsWith('actions/checkout@'),
  );
  assert.equal(checkout.with['persist-credentials'], false);
  assert.equal(checkout.with['fetch-depth'], 0);
  assert.match(JSON.stringify(steps), /github\.event\.before/);
});

test('T-TST-REL-6 every workflow sets least-privilege permissions and never uses pull_request_target', () => {
  for (const [name, wf] of [
    ['release', release],
    ['image', imageWf],
    ['ci', ci],
    ['consumer', consumer],
  ]) {
    assert.ok(
      wf.permissions !== undefined,
      `${name} sets permissions at the top`,
    );
    assert.doesNotMatch(JSON.stringify(wf.on), /pull_request_target/, name);
  }
  assert.deepEqual(ci.permissions, { contents: 'read' });
});

test('T-TST-REL-6 checkouts do not keep the token, except the release job that pushes', () => {
  for (const [name, wf] of [
    ['ci', ci],
    ['consumer', consumer],
  ]) {
    for (const j of Object.values(wf.jobs)) {
      for (const s of j.steps ?? []) {
        if (String(s.uses).startsWith('actions/checkout@')) {
          assert.equal(s.with?.['persist-credentials'], false, name);
        }
      }
    }
  }
});

test('T-TST-REL-6 no step puts event data straight into a shell command', () => {
  for (const wf of [release, ci, consumer, imageWf]) {
    assert.doesNotMatch(runs(wf), /\$\{\{\s*github\.(event|head_ref)/);
  }
});

test('T-TST-REL-6 CI runs every gate of TST-CI-1 and TST-CI-3', () => {
  // the job runs `node scripts/verify.mjs`, which holds the list (CNV-GATE-1); T-GATE-1 checks it
  const text = [runs(ci), STEPS.map(s => s.script).join('\n')].join('\n');
  assert.match(runs(ci), /node scripts\/verify\.mjs/);
  for (const gate of [
    'tsc',
    'lint:all',
    'lint:docs',
    'check:deps',
    'check:docs',
    'test:scripts',
    'test:all',
    'build:api-reports',
    'npm audit',
  ]) {
    assert.ok(text.includes(gate), gate);
  }
  assert.ok(
    ci.jobs.verify.services.postgres,
    'a Postgres service container for TST-CI-2',
  );
});

test('T-TST-CI-8 CI runs the Playwright end-to-end suite on every pull request, against offline fixtures, and keeps the report when it fails', () => {
  const job = ci.jobs.e2e;
  assert.ok(job, 'an e2e job');
  const text = (job.steps ?? []).map(s => s.run ?? '').join('\n');
  assert.match(text, /build-demo-fixtures/);
  assert.match(text, /playwright install --with-deps chromium/);
  assert.match(text, /\be2e\b/);
  const upload = job.steps.find(s =>
    String(s.uses).startsWith('actions/upload-artifact@'),
  );
  assert.ok(upload, 'uploads the report');
  assert.equal(upload.if, "steps.scope.outputs.code == 'true' && failure()");
  assert.equal(upload.with.path, 'playwright-report');
});

test('T-TST-REL-6 the consumer test runs weekly, when called, and on every pull request', () => {
  assert.ok(consumer.on.schedule[0].cron);
  assert.ok('workflow_call' in consumer.on);
  assert.ok('pull_request' in consumer.on);
  assert.match(runs(consumer), /test:consumer/);
});

test('T-TST-CI-9 the consumer check reports on every pull request, and skips its work when no relevant path changed', () => {
  // a path filter on the trigger would leave the required check unreported, and the pull request blocked
  assert.equal(consumer.on.pull_request?.paths, undefined);
  const steps = consumer.jobs.consumer.steps;
  const scope = steps.find(s => s.id === 'scope');
  assert.match(scope.run, /scripts\/consumer\/scope\.mjs/);
  const later = steps.slice(steps.indexOf(scope) + 1);
  assert.ok(later.length > 0);
  for (const s of later) {
    assert.match(s.if, /steps\.scope\.outputs\.run == 'true'/, s.run ?? s.uses);
  }
});

test('T-TST-REL-4 the weekly run does not gate releases', () => {
  assert.ok(!('schedule' in release.on));
  assert.equal(
    consumer.jobs.consumer['continue-on-error'],
    "${{ github.event_name == 'schedule' }}",
  );
});

test('T-TST-REL-6 every third-party action is pinned to a full commit SHA', () => {
  for (const wf of [release, ci, consumer, imageWf]) {
    for (const u of uses(wf)) {
      if (!u.startsWith('./')) assert.match(u, /@[0-9a-f]{40}$/, u);
    }
  }
});

const SHA = /^[^@]+@[0-9a-f]{40}$/;
const allUses = wf =>
  uses(wf).concat(
    Object.values(wf.jobs).flatMap(j =>
      (j.steps ?? []).map(s => s.uses).filter(Boolean),
    ),
  );

test('T-TST-CI-10 the security workflow runs CodeQL on pull requests, on main and weekly, with write access only in the CodeQL job', () => {
  assert.deepEqual(Object.keys(security.on).sort(), [
    'pull_request',
    'push',
    'schedule',
  ]);
  assert.deepEqual(security.on.push.branches, ['main']);
  assert.ok(security.on.schedule[0].cron);
  assert.doesNotMatch(JSON.stringify(security.on), /pull_request_target/);
  assert.deepEqual(security.permissions, { contents: 'read' });
  assert.deepEqual(security.jobs.codeql.permissions, {
    contents: 'read',
    'security-events': 'write',
  });
  for (const [name, job] of Object.entries(security.jobs)) {
    if (name !== 'codeql')
      assert.equal(job.permissions?.['security-events'], undefined, name);
    assert.equal(job.permissions?.['id-token'], undefined, name);
  }
  const text = JSON.stringify(security.jobs.codeql);
  assert.match(text, /github\/codeql-action\/init@/);
  assert.match(text, /github\/codeql-action\/analyze@/);
  assert.match(text, /javascript-typescript/);
});

test('T-TST-CI-10 dependency review runs on pull requests only, and fails on a high severity finding', () => {
  const job = security.jobs['dependency-review'];
  assert.match(String(job.if), /github\.event_name == 'pull_request'/);
  const step = job.steps.find(s =>
    String(s.uses).startsWith('actions/dependency-review-action@'),
  );
  assert.equal(step.with['fail-on-severity'], 'high');
  assert.equal(step.with['comment-summary-in-pr'], 'never');
});

test('T-TST-CI-11 an SBOM in CycloneDX is built and checked on every run of the security workflow, and with each release', () => {
  const steps = security.jobs.sbom.steps;
  const gen = steps.find(s =>
    String(s.uses).startsWith('anchore/sbom-action@'),
  );
  assert.equal(gen.with.format, 'cyclonedx-json');
  assert.match(
    steps.map(s => s.run ?? '').join('\n'),
    /scripts\/check-sbom\.mjs/,
  );
  const pack = release.jobs.pack.steps;
  assert.ok(
    pack.some(s => String(s.uses).startsWith('anchore/sbom-action@')),
    'the release attaches an SBOM',
  );
  // the release SBOM is the one an adopter's review asks for, so it is kept for 90 days; the per-run one for a week
  const kept = steps =>
    steps.find(s => String(s.uses).startsWith('anchore/sbom-action@')).with[
      'upload-artifact-retention'
    ];
  assert.equal(kept(pack), 90);
  assert.equal(kept(security.jobs.sbom.steps), 7);
});

test('T-TST-CI-10 every action in the security workflow is pinned to a full commit SHA, and no checkout keeps the token', () => {
  for (const u of allUses(security)) assert.match(u.split(' ')[0], SHA, u);
  for (const j of Object.values(security.jobs))
    for (const s of j.steps ?? [])
      if (String(s.uses).startsWith('actions/checkout@'))
        assert.equal(s.with?.['persist-credentials'], false);
});

test('T-TST-CI-15 Trivy scans the repository and Gitleaks scans its whole history, each with read-only access and no stored token', () => {
  const trivy = security.jobs.trivy;
  const leaks = security.jobs.gitleaks;
  for (const j of [trivy, leaks]) {
    assert.deepEqual(j.permissions, { contents: 'read' });
    assert.doesNotMatch(JSON.stringify(j), /secrets\./);
  }
  const t = trivy.steps.find(s =>
    String(s.uses).startsWith('aquasecurity/trivy-action@'),
  );
  assert.equal(t.with['scan-type'], 'fs');
  assert.equal(t.with.severity, 'HIGH,CRITICAL');
  assert.equal(t.with['exit-code'], '1');
  assert.equal(t.with.trivyignores, '.trivyignore.yaml');
  assert.equal(t.with['ignore-unfixed'], true);
  assert.deepEqual(t.with.scanners, 'vuln,secret,misconfig');
  const checkout = leaks.steps.find(s =>
    String(s.uses).startsWith('actions/checkout@'),
  );
  assert.equal(checkout.with['fetch-depth'], 0);
  const run = leaks.steps.map(s => s.run ?? '').join('\n');
  assert.match(run, /curl --proto '=https'/);
  assert.match(run, /sha256sum --check/);
  assert.match(run, /gitleaks"? git[^\n]*--redact/);
  assert.doesNotMatch(JSON.stringify(leaks), /gitleaks\/gitleaks-action/);
});

test('T-TST-CI-12 CI runs on main are never cancelled by a later push; pull request runs are', () => {
  assert.match(
    String(ci.concurrency['cancel-in-progress']),
    /github\.event_name == 'pull_request'/,
  );
  assert.match(
    String(security.concurrency['cancel-in-progress']),
    /github\.event_name == 'pull_request'/,
  );
});

test('T-TST-CI-13 the e2e job runs the suite a second time with the network blocked', () => {
  const steps = ci.jobs.e2e.steps;
  const plain = steps.findIndex(s => s.run?.endsWith(' e2e'));
  const offline = steps.findIndex(s => s.env?.E2E_OFFLINE === '1');
  assert.ok(plain >= 0, 'the normal e2e run');
  assert.ok(offline > plain, 'the offline run follows the normal one');
  assert.match(steps[offline].run, / e2e$/);
});

test('T-TST-IMG-13 the release workflow publishes the demo image after the packages, smoke-tested before it is pushed', () => {
  const caller = release.jobs.image;
  assert.equal(caller.uses, './.github/workflows/image.yml');
  assert.equal(caller.secrets, 'inherit');
  assert.ok([caller.needs].flat().includes('release'));
  assert.match(String(caller.if), /needs\.plan\.outputs\.publish == 'true'/);
  assert.deepEqual(caller.permissions, { contents: 'read', packages: 'write' });
  const job = imageWf.jobs.image;
  assert.match(
    String(job.if),
    /github\.repository == 'gautampachnanda101\/backstage-plugins'/,
  );
  assert.deepEqual(job.permissions, { contents: 'read', packages: 'write' });
  const names = job.steps.map(s => s.name ?? s.uses);
  const text = job.steps.map(s => s.run ?? '').join('\n');
  assert.match(text, /scripts\/image\/run\.mjs image/);
  assert.ok(
    text.indexOf('image') < text.indexOf('push'),
    'build and test come before the push',
  );
  const test_ = names.findIndex(n => /Smoke/i.test(n));
  const push = names.findIndex(n => /Push/i.test(n));
  assert.ok(test_ >= 0 && push > test_, 'the smoke test is before the push');
});

test('T-TST-IMG-13 the image goes to GHCR with the workflow token, and to Docker Hub only when both secrets exist', () => {
  const steps = imageWf.jobs.image.steps;
  const ghcr = steps.find(s => /ghcr\.io/.test(s.with?.registry ?? ''));
  assert.equal(ghcr.with.password, '${{ secrets.GITHUB_TOKEN }}');
  const hub = steps.find(s =>
    /DOCKERHUB_TOKEN/.test(JSON.stringify(s.with ?? {})),
  );
  assert.equal(hub.with.username, '${{ secrets.DOCKERHUB_USERNAME }}');
  // `if` cannot read secrets, so the job env records whether both exist
  const has = imageWf.jobs.image.env.HAS_DOCKERHUB;
  assert.match(has, /secrets\.DOCKERHUB_USERNAME/);
  assert.match(has, /secrets\.DOCKERHUB_TOKEN/);
  assert.match(String(hub.if), /HAS_DOCKERHUB == 'true'/);
  const warn = steps.find(s => /::warning/.test(s.run ?? ''));
  assert.match(String(warn.if), /HAS_DOCKERHUB != 'true'/);
  const all = JSON.stringify(imageWf.jobs.image);
  assert.doesNotMatch(all, /GH_PAT|DOCKER_PAT/);
  for (const [name, other] of Object.entries(release.jobs)) {
    if (name !== 'image')
      assert.notEqual(other.permissions?.packages, 'write', name);
  }
});

test('T-TST-IMG-13 the image job pins its actions and keeps no checkout token', () => {
  for (const s of imageWf.jobs.image.steps) {
    if (s.uses) assert.match(s.uses, /@[0-9a-f]{40}( |$)/, s.uses);
    if (String(s.uses).startsWith('actions/checkout'))
      assert.equal(s.with['persist-credentials'], false);
  }
});

test('T-TST-CI-16 SonarQube Cloud leaves out the generated TechDocs site', () => {
  const props = readFileSync(
    new URL('../.sonarcloud.properties', import.meta.url),
    'utf8',
  );
  assert.match(props, /^sonar\.exclusions=.*examples\/techdocs-site\/\*\*/m);
});

test('T-TST-IMG-34 the demo image can be rebuilt and pushed on demand, without a release, by the same workflow that the release calls', () => {
  assert.deepEqual(Object.keys(imageWf.on).sort(), [
    'workflow_call',
    'workflow_dispatch',
  ]);
  assert.equal(release.jobs.image.uses, './.github/workflows/image.yml');
  // built from npm, so a run by hand needs no version bump
  const text = imageWf.jobs.image.steps.map(s => s.run ?? '').join('\n');
  assert.match(text, /scripts\/image\/run\.mjs image-push/);
});
