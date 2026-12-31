import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkDocs, declaredConfigKeys, slugify } from './check-docs.mjs';

const packages = [
  '@gpachnanda/plugin-decision-records',
  '@gpachnanda/plugin-org-units',
];
const base = {
  packages,
  declaredKeys: new Set(['decisionRecords', 'decisionRecords.catalog']),
  files: new Map([
    [
      'README.md',
      '# Title\n\nInstall `@gpachnanda/plugin-decision-records`.\n\nSee [guide](docs/user-guide/README.md#install-it).\n',
    ],
    ['docs/user-guide/README.md', '# Guide\n\n## Install it\n\ntext\n'],
    [
      'docs/user-guide/configure.md',
      '# Configure\n\n`decisionRecords` and `decisionRecords.catalog`.\n',
    ],
  ]),
  exists: p =>
    [
      'README.md',
      'docs/user-guide/README.md',
      'docs/user-guide/configure.md',
      'docs',
    ].includes(p),
};
const run = (over = {}, files = []) =>
  checkDocs({ ...base, ...over, files: new Map([...base.files, ...files]) });

test('T-TST-DOC-2 the sample documents pass', () => {
  assert.deepEqual(run(), []);
});

test('T-TST-DOC-2 the optional package that draws pictures is named in a guide without being one of ours', () => {
  assert.deepEqual(
    run({}, [['README.md', '# T\n\nOptional: `@gpachnanda/topologue`.\n']]),
    [],
  );
});

test('T-TST-DOC-2 slugify follows GitHub heading anchors', () => {
  assert.equal(slugify('Install it'), 'install-it');
  assert.equal(slugify('What is `x`? (really)'), 'what-is-x-really');
  assert.equal(slugify('Café – tea'), 'café--tea');
});

test('T-TST-DOC-2 an unknown package in a user-facing document fails', () => {
  const problems = run({}, [
    [
      'docs/user-guide/install.md',
      '# I\n\n`yarn add @gpachnanda/plugin-nope`\n',
    ],
  ]);
  assert.ok(problems.some(p => /plugin-nope/.test(p) && /install\.md/.test(p)));
});

test('T-TST-DOC-2 a planned package in a spec document is not an error, but the old scope is', () => {
  assert.deepEqual(
    run({}, [['docs/spec/x.md', '# S\n\n`@gpachnanda/plugin-future`\n']]),
    [],
  );
  const problems = run({}, [
    [
      'docs/spec/y.md',
      '# S\n\n`@backstage-community/plugin-decision-records`\n',
    ],
    [
      'docs/spec/z.md',
      '# S\n\n`@backstage-community/plugin-adr` and `@backstage-community/plugin-tech-insights-node`\n',
    ],
  ]);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /y\.md.*old scope/s);
});

test('T-TST-DOC-2 a link to another copy of this repository fails', () => {
  const problems = run({}, [
    [
      'docs/a.md',
      '# A\n\n[x](https://github.com/someone/backstage-plugins/blob/main/a.md) [ok](https://github.com/gautampachnanda101/backstage-plugins/blob/main/a.md) [other](https://github.com/backstage/backstage)\n',
    ],
  ]);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /someone\/backstage-plugins/);
});

test('T-TST-DOC-2 a broken file link, folder link and anchor fail; web links, mail links and fenced code are ignored', () => {
  const problems = run({}, [
    [
      'docs/b.md',
      '# B\n\n[a](nope.md) [b](../docs) [c](../README.md#missing) [d](#nowhere) [e](#b) [f](https://example.com) [g](mailto:a@b.c)\n\n```md\n[x](ghost.md)\n```\n',
    ],
  ]);
  assert.equal(problems.length, 3);
  assert.ok(problems.some(p => /nope\.md/.test(p)));
  assert.ok(problems.some(p => /#missing/.test(p)));
  assert.ok(problems.some(p => /#nowhere/.test(p)));
});

test('T-TST-DOC-2 a link to a file that is not a Markdown file only needs to exist', () => {
  const problems = run(
    { exists: p => p === 'docs/chart.png' || base.exists(p) },
    [['docs/c.md', '# C\n\n![x](chart.png#frag)\n']],
  );
  assert.deepEqual(problems, []);
});

test('T-TST-DOC-3 a declared key that the guide does not mention fails, and so does a documented key that is not declared', () => {
  const missing = run({
    declaredKeys: new Set([...base.declaredKeys, 'decisionRecords.privacy']),
  });
  assert.ok(
    missing.some(p => /decisionRecords\.privacy.*not documented/.test(p)),
  );
  const extra = run({}, [
    [
      'docs/user-guide/configure.md',
      '# Configure\n\n`decisionRecords` `decisionRecords.catalog` `decisionRecords.bogus` `orgUnits.units` `integrations.github`\n',
    ],
  ]);
  assert.ok(extra.some(p => /decisionRecords\.bogus.*not declared/.test(p)));
  assert.ok(extra.some(p => /orgUnits\.units.*not declared/.test(p)));
  assert.equal(extra.filter(p => /integrations\.github/.test(p)).length, 0);
});

test('T-TST-DOC-3 follows an interface declared in the same file, once per path', () => {
  const keys = declaredConfigKeys(`
    interface Instance { units?: string[]; child?: Instance }
    export interface Config {
      publishers?: { one?: Instance; [id: string]: Instance | undefined };
    }
  `);
  assert.deepEqual([...keys].sort(), [
    'publishers',
    'publishers.one',
    'publishers.one.child',
    'publishers.one.units',
  ]);
});

test('T-TST-DOC-3 reads declared keys from a config.d.ts, through arrays, unions and optional members', () => {
  const keys = declaredConfigKeys(`
    export interface Config {
      /** doc */
      decisionRecords?: {
        a?: string;
        list?: { id: string; nested?: { deep: number } }[];
        either?: ({ x: string } | { y: string });
        'quoted-key'?: boolean;
      };
      orgUnits?: { units?: string[] };
    }
    interface Other { ignored: string }
  `);
  assert.deepEqual([...keys].sort(), [
    'decisionRecords',
    'decisionRecords.a',
    'decisionRecords.either',
    'decisionRecords.either.x',
    'decisionRecords.either.y',
    'decisionRecords.list',
    'decisionRecords.list.id',
    'decisionRecords.list.nested',
    'decisionRecords.list.nested.deep',
    'decisionRecords.quoted-key',
    'orgUnits',
    'orgUnits.units',
  ]);
});
