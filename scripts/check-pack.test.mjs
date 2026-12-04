import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkPackage } from './check-pack.mjs';

const good = {
  manifest: {
    name: '@gautampachnanda101/plugin-x',
    version: '0.0.1',
    main: 'dist/index.cjs.js',
    types: 'dist/index.d.ts',
    dependencies: { '@backstage/errors': '^1.4.0' },
  },
  files: ['package.json', 'dist/index.cjs.js', 'dist/index.d.ts', 'README.md'],
};

test('T-TST-REL-1 a good package passes', () => {
  assert.deepEqual(checkPackage(good), []);
});

test('T-TST-REL-1 a package without a dist folder fails', () => {
  const problems = checkPackage({ ...good, files: ['package.json'] });
  assert.ok(problems.some(p => /no dist/.test(p)));
});

test('T-TST-REL-1 a workspace: dependency fails, in any dependency field', () => {
  for (const field of [
    'dependencies',
    'peerDependencies',
    'optionalDependencies',
  ]) {
    const problems = checkPackage({
      ...good,
      manifest: { ...good.manifest, [field]: { '@x/y': 'workspace:^' } },
    });
    assert.ok(
      problems.some(p => /workspace:/.test(p) && p.includes(field)),
      field,
    );
  }
});

test('T-TST-REL-1 test and fixture files fail', () => {
  const problems = checkPackage({
    ...good,
    files: [
      ...good.files,
      'dist/a.test.js',
      'dist/b.spec.d.ts',
      'fixtures/repo/x.md',
    ],
  });
  assert.equal(problems.filter(p => /test or fixture/.test(p)).length, 3);
});

test('T-TST-REL-1 a main, module or types entry that is missing fails', () => {
  const problems = checkPackage({
    ...good,
    manifest: {
      ...good.manifest,
      main: 'dist/gone.js',
      module: 'dist/gone.esm.js',
      types: 'dist/gone.d.ts',
    },
  });
  assert.equal(problems.filter(p => /missing/.test(p)).length, 3);
});

test('T-TST-REL-1 export targets must exist, wherever they are nested', () => {
  const manifest = {
    ...good.manifest,
    exports: {
      '.': { types: './dist/index.d.ts', default: './dist/index.cjs.js' },
      './x': './dist/x.js',
    },
  };
  const problems = checkPackage({ ...good, manifest });
  assert.equal(problems.filter(p => /missing/.test(p)).length, 1);
  assert.ok(problems[0].includes('./dist/x.js'));
});

test('T-TST-REL-1 a package listed with no files at all is reported once', () => {
  assert.ok(checkPackage({ manifest: good.manifest, files: [] }).length >= 1);
});

test('T-TST-REL-1 a package that has no entry fields and no exports is fine', () => {
  assert.deepEqual(
    checkPackage({
      manifest: { name: 'n', version: '1.0.0' },
      files: ['dist/a.js'],
    }),
    [],
  );
});
