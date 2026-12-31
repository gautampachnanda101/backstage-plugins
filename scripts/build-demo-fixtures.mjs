#!/usr/bin/env node
/*
 * Builds the fictional "acme" repositories used by the demo into .demo/repos/acme/*:
 *  - architecture    a central repo (ADRs for two orgs, RFCs, supersession, a broken link, diagrams)
 *  - payments-api    a per-service repo with its own ADRs
 *  - checkout-web    a per-service repo using a MADR 2 style file layout
 * Each is a real git repository with back-dated commits (so activity is real), plus a .activity.json
 * that stands in for pull-request data a plain checkout cannot contain.
 */
import { execFileSync } from 'node:child_process';
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
import { DIAGRAMS, PROMO_REPLACEMENT_SVG } from './demo-diagrams.mjs';
import { SHOWCASE_ADR, SHOWCASE_RFC } from './demo-showcase.mjs';
import { docsFiles } from './demo-docs-files.mjs';
import {
  algorithm,
  bom,
  cbomFiles,
  cryptoAsset,
  DEMO_CBOMS,
  tlsProtocol,
} from './demo-cboms.mjs';
import { SCOPE_RECORDS } from './demo-scope-records.mjs';

const root = join(process.cwd(), '.demo/repos/acme');
rmSync(root, { recursive: true, force: true });

/**
 * The files of examples/topologue/<repo>: a Topologue workspace and the export that `topo export --out architecture`
 * wrote for it, manifest included. They are real output, not made up here (SPEC-13); see examples/topologue/README.md.
 */
const topologueFiles = repo => {
  const base = join(process.cwd(), 'examples/topologue', repo);
  const out = {};
  const walk = dir =>
    readdirSync(join(base, dir), { withFileTypes: true }).forEach(e => {
      const rel = join(dir, e.name);
      if (e.isDirectory()) walk(rel);
      else out[rel] = readFileSync(join(base, rel), 'utf8');
    });
  try {
    walk('');
  } catch {
    return {};
  }
  return out;
};

const SALT = 'demo-identity-salt';
const hash = login =>
  createHash('sha256').update(`${SALT}github:${login}`).digest('hex');
const BODY = {
  ctx: 'We need a durable, well understood approach here. The team discussed the constraints in several review sessions and agreed on the drivers below.',
  opts: '* Option A, the incumbent approach with known trade-offs\n* Option B, the proposed approach\n* Option C, do nothing and revisit next quarter',
  out: 'We chose the proposed option because it best fits our operational model, keeps the blast radius small and can be reversed within one release.',
};

function madr({
  title,
  status,
  date,
  deciders,
  extra = '',
  fm = {},
  diagram,
  examples = [],
}) {
  const front = { status, date, 'decision-makers': deciders, ...fm };
  const yaml = Object.entries(front)
    .map(([k, v]) => `${k}: ${JSON.stringify(v)}`)
    .join('\n');
  return `---\n${yaml}\n---\n\n# ${title}\n\n## Context and Problem Statement\n\n${
    BODY.ctx
  }\n${extra}\n## Considered Options\n\n${
    BODY.opts
  }\n\n## Decision Outcome\n\n${BODY.out}\n${
    diagram ? `\n### Architecture\n\n\`\`\`mermaid\n${diagram}\n\`\`\`\n` : ''
  }${examples.map(e => DIAGRAMS[e]).join('')}`;
}
function rfc({ title, status, date, fm = {}, diagram, examples = [] }) {
  const front = { status, date, ...fm };
  const yaml = Object.entries(front)
    .map(([k, v]) => `${k}: ${JSON.stringify(v)}`)
    .join('\n');
  return `---\n${yaml}\n---\n\n# ${title}\n\n## Summary\n\n${
    BODY.ctx
  }\n\n## Motivation\n\nToday teams solve this independently, which costs time and produces inconsistent results across the organisation.\n\n## Detailed design\n\n${
    BODY.out
  }\n${diagram ? `\n\`\`\`mermaid\n${diagram}\n\`\`\`\n` : ''}${examples
    .map(e => DIAGRAMS[e])
    .join(
      '',
    )}\n## Drawbacks\n\nIt adds a shared dependency that needs an owner and a migration plan.\n\n## Alternatives\n\n${
    BODY.opts
  }\n\n## Unresolved questions\n\nWho owns the rollout, and how do we measure success after the first quarter?\n`;
}

// The records of the scopes example (see demo-scope-records.mjs).
const scopeFiles = repo =>
  Object.fromEntries(
    SCOPE_RECORDS.filter(r => r.repo === repo).map(r => {
      const fm = r.decisionFor.length ? { 'decision-for': r.decisionFor } : {};
      const make = r.kind === 'RFC' ? rfc : madr;
      return [
        r.path,
        make({
          title: r.title,
          status: r.status,
          date: r.date,
          deciders: ['alice'],
          fm,
        }),
      ];
    }),
  );

// One record in each of the layouts the plugin reads besides MADR and Nygard (COM-TPL-9).
const formatFiles = () => {
  const dir = join(process.cwd(), 'examples/decision-formats');
  return Object.fromEntries(
    readdirSync(dir)
      .filter(f => f.endsWith('.md'))
      .map(f => [`decisions/formats/${f}`, readFileSync(join(dir, f), 'utf8')]),
  );
};

const central = {
  '.backstage/decisions.yaml': `location: central
records:
  - { id: payments, kind: ADR, path: decisions/fintech/payments, org: "group:default/payments", owner: "group:default/payments", tags: [payments, fintech] }
  - { id: checkout, kind: ADR, path: decisions/fintech/checkout, org: "group:default/checkout", owner: "group:default/checkout", tags: [checkout] }
  - { id: commerce, kind: ADR, path: decisions/commerce, org: "group:default/fintech", owner: "group:default/fintech", tags: [commerce] }
  - { id: platform, kind: ADR, path: decisions/platform, org: "group:default/infra", owner: "group:default/infra", tags: [platform] }
  - { id: rfcs, kind: RFC, path: rfcs, org: "group:default/platform", owner: "group:default/infra", tags: [platform] }
  - { id: guide, kind: ADR, path: decisions/guide, tags: [guide] }
  - { id: formats, kind: ADR, path: decisions/formats, tags: [formats] }
  - { id: guide-rfcs, kind: RFC, path: decisions/guide-rfcs, tags: [guide] }
`,
  'decisions/fintech/payments/0001-use-postgres-for-the-ledger.md': madr({
    title: 'Use PostgreSQL for the ledger',
    status: 'accepted',
    date: '2026-03-12',
    deciders: ['alice', 'bob'],
    fm: {
      // a component, the resource it runs on, and the system they belong to
      'decision-for': [
        'component:default/ledger-service',
        'resource:default/ledger-db',
        'system:default/payments',
      ],
      tags: ['database'],
    },
    diagram:
      'flowchart LR\n  API[payments-api] --> L[ledger-service]\n  L --> PG[(PostgreSQL)]',
  }),
  'decisions/fintech/payments/0002-event-sourcing-for-payments.md': madr({
    title: 'Use event sourcing for payment state',
    status: 'superseded',
    date: '2026-04-02',
    deciders: ['alice'],
    fm: {
      'decision-for': ['component:default/payments-api'],
      'superseded-by': ['0003-adopt-cqrs-with-snapshots.md'],
    },
  }),
  'decisions/fintech/payments/0003-adopt-cqrs-with-snapshots.md': madr({
    title: 'Adopt CQRS with snapshots',
    status: 'accepted',
    date: '2026-06-20',
    deciders: ['alice', 'carol'],
    fm: {
      supersedes: ['0002-event-sourcing-for-payments.md'],
      'decision-for': ['component:default/payments-api'],
      'implements-rfc': 'rfc:default/architecture-rfcs-rfc-0002',
    },
  }),
  'decisions/fintech/payments/0004-idempotency-keys-on-every-write.md': madr({
    title: 'Require idempotency keys on every write',
    status: 'proposed',
    date: '2026-08-01',
    deciders: ['bob'],
    fm: {
      'decision-for': ['component:default/payments-api'],
      'relates-to': ['ADR-0099'],
    },
  }),
  'decisions/fintech/payments/0005-publish-ledger-events-as-an-api.md': madr({
    title: 'Publish ledger changes as an event API',
    status: 'accepted',
    date: '2026-07-02',
    deciders: ['alice', 'carol'],
    // an API (what other teams consume) and the component that provides it
    fm: {
      'decision-for': [
        'api:default/ledger-events',
        'component:default/payments-api',
      ],
    },
  }),
  'decisions/commerce/0001-one-money-model-across-commerce.md': madr({
    title: 'One money model across the commerce domain',
    status: 'accepted',
    date: '2026-02-11',
    deciders: ['alice', 'dave'],
    // a whole domain, and the systems inside it
    fm: {
      'decision-for': [
        'domain:default/commerce',
        'system:default/payments',
        'system:default/storefront',
      ],
    },
  }),
  'decisions/fintech/checkout/0001-server-side-render-the-cart.md': madr({
    title: 'Server-side render the cart',
    examples: ['classes'],
    status: 'accepted',
    date: '2026-05-08',
    deciders: ['dave'],
    fm: { 'decision-for': ['component:default/checkout-web'] },
  }),
  'decisions/fintech/checkout/0002-drop-the-legacy-promo-service.md': madr({
    title: 'Drop the legacy promo service',
    examples: ['image', 'states'],
    status: 'rejected',
    date: '2026-07-14',
    deciders: ['dave', 'erin'],
    fm: { 'decision-for': ['component:default/checkout-web'] },
  }),
  'decisions/fintech/checkout/images/promo-replacement.svg':
    PROMO_REPLACEMENT_SVG,
  'decisions/platform/0001-api-gateway-for-all-public-traffic.md': madr({
    title: 'Route all public traffic through an API gateway',
    status: 'accepted',
    date: '2026-02-03',
    deciders: ['frank', 'grace'],
    fm: {
      'decision-for': [
        'component:default/platform-gateway',
        'system:default/edge',
      ],
    },
    diagram:
      'sequenceDiagram\n  participant C as Client\n  participant G as Gateway\n  participant S as Service\n  C->>G: request\n  G->>S: authenticated call\n  S-->>G: response\n  G-->>C: response',
  }),
  'decisions/platform/0002-adopt-opentelemetry.md': madr({
    title: 'Adopt OpenTelemetry for tracing',
    status: 'accepted',
    date: '2026-09-09',
    deciders: ['grace'],
    fm: { 'decision-for': ['system:default/edge'], 'review-by': '2026-10-01' },
    // The only mention of Kafka in this record is in the diagram, so a search for it matches the diagram label (T-TST-E2E-3).
    diagram:
      'flowchart LR\n  S[service] --> C[collector]\n  C --> K[Kafka topic]',
  }),
  'decisions/platform/0004-run-kafka-as-the-event-bus.md': madr({
    title: 'Run Kafka as the shared event bus',
    examples: ['c4'],
    status: 'accepted',
    date: '2026-11-05',
    deciders: ['frank', 'grace'],
    fm: {
      'decision-for': ['resource:default/event-bus', 'system:default/edge'],
    },
  }),
  'decisions/fintech/payments/0006-transactional-outbox-for-payment-events.md':
    SHOWCASE_ADR,
  'decisions/platform/0003-kafka-or-pulsar.md': madr({
    title: 'Kafka or Pulsar for the event backbone',
    examples: ['graphviz'],
    status: 'rejected',
    date: '2026-10-21',
    deciders: ['frank'],
    fm: { 'decision-for': ['system:default/edge'] },
  }),
  'rfcs/0004-transactional-outbox.md': SHOWCASE_RFC,
  'rfcs/0001-service-mesh.md': rfc({
    title: 'RFC: Adopt a service mesh',
    status: 'review',
    date: '2026-11-02',
    fm: { 'relates-to': ['adr:default/architecture-platform-adr-0001'] },
    diagram:
      'graph TD\n  A[Service A] -- mTLS --> B[Service B]\n  A --> M{{Mesh control plane}}\n  B --> M',
  }),
  'rfcs/0002-event-schema-registry.md': rfc({
    title: 'RFC: A shared event schema registry',
    examples: ['sequence', 'entities'],
    status: 'accepted',
    date: '2026-05-25',
  }),
  'rfcs/0003-multi-region-active-active.md': rfc({
    title: 'RFC: Multi-region active-active',
    examples: ['regions', 'chart'],
    status: 'draft',
    date: '2026-11-20',
  }),
};

const payments = {
  '.backstage/decisions.yaml':
    'org: "group:default/payments"\nowner: "group:default/payments"\n',
  'docs/adr/0001-use-grpc-for-internal-calls.md': madr({
    title: 'Use gRPC for internal calls',
    status: 'accepted',
    date: '2026-01-15',
    deciders: ['alice'],
    fm: { 'decision-for': ['component:default/payments-api'] },
  }),
  'docs/adr/0002-retry-with-exponential-backoff.md': madr({
    title: 'Retry with exponential backoff and jitter',
    status: 'accepted',
    date: '2026-02-19',
    deciders: ['bob'],
    fm: { 'decision-for': ['component:default/payments-api'] },
  }),
};
const checkout = {
  '.backstage/decisions.yaml':
    'org: "group:default/checkout"\nowner: "group:default/checkout"\n',
  'docs/decisions/0001-use-feature-flags.md': madr({
    title: 'Use feature flags for risky releases',
    status: 'accepted',
    date: '2026-03-30',
    deciders: ['dave'],
    fm: { 'decision-for': ['component:default/checkout-web'] },
  }),
};

// The CBOMs of the other examples are in demo-cboms.mjs. These two are the busy ones of the payments example.
payments['cbom.json'] = bom([
  algorithm(
    'RSA-2048',
    'signature',
    { parameterSetIdentifier: '2048', nistQuantumSecurityLevel: 0 },
    ['src/auth/jwt.ts', 41, 'sign access tokens'],
    ['src/auth/keys.ts', 12, 'load the public key set'],
  ),
  algorithm('SHA-1', 'hash', {}, ['src/legacy/checksum.ts', 12]),
  algorithm('ECDH-P256', 'key-agree', { curve: 'P-256' }, [
    'deploy/gateway.yaml',
    22,
  ]),
  tlsProtocol('1.1', ['deploy/ingress.yaml', 8]),
  tlsProtocol('1.3', ['deploy/gateway.yaml', 14]),
  algorithm(
    'AES-256-GCM',
    'ae',
    { mode: 'gcm', parameterSetIdentifier: '256' },
    ['src/store/cards.ts', 88],
  ),
  algorithm('SHA-384', 'hash', {}, ['src/store/cards.ts', 90]),
  algorithm('HMAC-SHA256', 'mac', {}, ['src/webhooks/verify.ts', 17]),
  cryptoAsset(
    '*.acme.example',
    {
      assetType: 'certificate',
      certificateProperties: { notValidAfter: '2027-01-26T00:00:00Z' },
    },
    ['deploy/ingress.yaml', 31],
  ),
  algorithm('house-cipher', 'block-cipher', {}, ['src/legacy/obfuscate.ts', 3]),
]);
payments['docs/adr/0003-sign-tokens-with-rs256.md'] = madr({
  title: 'Sign tokens with RS256',
  status: 'accepted',
  date: '2026-04-11',
  deciders: ['alice'],
  fm: {
    'decision-for': ['component:default/payments-api'],
    crypto: ['RSA-2048'],
  },
});
checkout['cbom.json'] = bom([
  algorithm('RSA-2048', 'signature', { parameterSetIdentifier: '2048' }, [
    'src/session.ts',
    12,
  ]),
  algorithm('AES-256-GCM', 'ae', { mode: 'gcm' }, ['src/session.ts', 9]),
  algorithm('ECDSA-P256', 'signature', { curve: 'P-256' }, [
    'src/session.ts',
    27,
  ]),
]);

const day = n => new Date(Date.UTC(2026, 11, 3) - n * 86_400_000).toISOString();
const activity = (repo, prs) =>
  JSON.stringify(
    {
      cursor: 'demo',
      commits: [],
      branches: [],
      pullRequests: prs.map(({ author, reviewers = [], ...p }) => ({
        reviewThreads: 0,
        resolvedThreads: 0,
        participants: 2,
        // every reviewer left three comments, so the engagement views have something to show
        commentCount: reviewers.length * 3,
        ...p,
        authorHash: hash(author),
        reviewers: reviewers.map(r => ({
          hash: hash(r),
          login: r,
          approved: p.approvals > 0,
        })),
        commenters: reviewers.map(r => ({
          hash: hash(r),
          login: r,
          reviewComments: 2,
          conversationComments: 1,
        })),
        url: `https://github.com/acme/${repo}/pull/${p.number}`,
      })),
    },
    null,
    2,
  );

// Source files, so the todo, linguist and adr plugins have something real to read.
Object.assign(payments, {
  'README.md':
    '# payments-api\n\nThe public payments API. Architecture decisions are in `docs/adr`.\n',
  'src/payments.ts': `import { ledger } from './ledger';

export async function createPayment(amount: number, currency: string) {
  // TODO(alice): reject amounts above the daily limit
  if (amount <= 0) throw new Error('amount must be positive');
  // FIXME: the card processor sometimes answers 503 and we do not retry (see ADR-0002)
  return ledger.record({ amount, currency, status: 'captured' });
}
`,
  'src/ledger.ts': `export const ledger = {
  // TODO(bob): write to the event log, not only to memory
  async record(entry: { amount: number; currency: string; status: string }) {
    return { id: 'pay_' + Math.random().toString(36).slice(2, 8), ...entry };
  },
};
`,
  'src/retry.go': `package payments

import "time"

// TODO(carol): add jitter to the backoff
func Backoff(attempt int) time.Duration {
	return time.Duration(1<<attempt) * 100 * time.Millisecond
}
`,
});
Object.assign(checkout, {
  'README.md':
    '# checkout-web\n\nCart and checkout UI. Decisions are in `docs/decisions`.\n',
  'src/Cart.tsx': `export function Cart({ items }: { items: string[] }) {
  // TODO(dave): show the promotion that was applied
  return <ul>{items.map(i => <li key={i}>{i}</li>)}</ul>;
}
`,
  'src/flags.ts': `// FIXME: read flags from the flag service, not from the environment
export const skipPromotions = process.env.SKIP_PROMOTIONS === 'true';
`,
  'src/styles.css': `/* TODO: dark mode */
.cart { padding: 16px; }
`,
});

const repos = {
  architecture: {
    files: { ...central, ...formatFiles(), ...scopeFiles('architecture') },
    activity: [
      {
        number: 12,
        state: 'merged',
        title: 'ADR-0001: Use PostgreSQL for the ledger',
        paths: [
          'decisions/fintech/payments/0001-use-postgres-for-the-ledger.md',
        ],
        openedAt: day(270),
        mergedAt: day(262),
        firstReviewAt: day(268),
        approvals: 2,
        commentCount: 9,
        reviewThreads: 4,
        resolvedThreads: 4,
        participants: 4,
        author: 'alice',
        reviewers: ['bob', 'frank'],
      },
      {
        number: 31,
        state: 'merged',
        title: 'ADR-0003: Adopt CQRS with snapshots',
        paths: ['decisions/fintech/payments/0003-adopt-cqrs-with-snapshots.md'],
        openedAt: day(160),
        mergedAt: day(163 - 6),
        firstReviewAt: day(158),
        approvals: 2,
        commentCount: 14,
        reviewThreads: 6,
        resolvedThreads: 6,
        participants: 5,
        author: 'alice',
        reviewers: ['carol', 'grace'],
      },
      {
        number: 58,
        state: 'open',
        title: 'ADR-0004: Require idempotency keys on every write',
        paths: [
          'decisions/fintech/payments/0004-idempotency-keys-on-every-write.md',
        ],
        openedAt: day(125),
        approvals: 0,
        commentCount: 5,
        reviewThreads: 3,
        resolvedThreads: 1,
        participants: 3,
        author: 'bob',
        reviewers: ['alice'],
      },
      {
        number: 44,
        state: 'merged',
        title: 'ADR-0003: Kafka or Pulsar',
        paths: ['decisions/platform/0003-kafka-or-pulsar.md'],
        openedAt: day(43),
        mergedAt: day(42),
        approvals: 0,
        commentCount: 0,
        participants: 1,
        author: 'frank',
      },
      {
        number: 71,
        state: 'open',
        title: 'RFC-0001: Adopt a service mesh',
        paths: ['rfcs/0001-service-mesh.md'],
        openedAt: day(31),
        firstReviewAt: day(29),
        approvals: 1,
        commentCount: 22,
        reviewThreads: 9,
        resolvedThreads: 5,
        participants: 6,
        author: 'grace',
        reviewers: ['frank', 'alice', 'dave'],
      },
      {
        number: 80,
        state: 'open',
        title: 'RFC-0003: Multi-region active-active',
        paths: ['rfcs/0003-multi-region-active-active.md'],
        openedAt: day(13),
        approvals: 0,
        commentCount: 2,
        reviewThreads: 1,
        resolvedThreads: 0,
        participants: 2,
        author: 'frank',
        reviewers: ['grace'],
      },
    ],
  },
  'payments-api': {
    files: payments,
    activity: [
      {
        number: 5,
        state: 'merged',
        title: 'ADR-0001: Use gRPC for internal calls',
        paths: ['docs/adr/0001-use-grpc-for-internal-calls.md'],
        openedAt: day(330),
        mergedAt: day(327),
        firstReviewAt: day(329),
        approvals: 1,
        commentCount: 3,
        reviewThreads: 1,
        resolvedThreads: 1,
        participants: 2,
        author: 'alice',
        reviewers: ['bob'],
      },
    ],
  },
  'checkout-web': { files: checkout, activity: [] },
  'order-service': { files: scopeFiles('order-service'), activity: [] },
};

// Repository facts (ADR027) for the demo's Repository insights tab, read by the local provider (SCM-LOC-7).
// Each repository gets its own shape, so the charts differ: a busy one, a single-author one, a quiet one.
const insightsFor = (name, shape) => {
  const at = (days, hour = 9) =>
    new Date(Date.UTC(2026, 11, 3, hour) - days * 86_400_000).toISOString();
  const pulls = shape.pulls.map(([opened, review, approved, merged], i) => ({
    number: i + 1,
    state: merged === undefined ? 'open' : 'merged',
    openedAt: at(opened),
    ...(review === undefined ? {} : { firstReviewAt: at(opened - review) }),
    ...(approved === undefined ? {} : { approvedAt: at(opened - approved) }),
    ...(merged === undefined ? {} : { mergedAt: at(opened - merged) }),
  }));
  const commits = shape.authors.flatMap(([author, count]) =>
    Array.from({ length: count }, (_, i) => ({
      author,
      at: at(1 + ((i * 7) % 26)),
      files: [shape.files[i % shape.files.length]],
    })),
  );
  return JSON.stringify({
    headSha: hash(name).padEnd(40, '0').slice(0, 40),
    defaultBranch: 'main',
    pulls,
    workflowRuns: Array.from({ length: shape.runs }, (_, i) => ({
      branch: 'main',
      conclusion: i < shape.failing ? 'failure' : 'success',
      attempt: 1,
      startedAt: at(1 + i),
      completedAt: at(1 + i, 10),
    })),
    checkRuns: [
      { name: 'build', conclusion: shape.failing ? 'failure' : 'success' },
    ],
    branches: shape.branches.map(([n, age, ahead]) => ({
      name: n,
      lastCommitAt: at(age),
      aheadBy: ahead,
    })),
    commits,
    releases: [{ publishedAt: at(9) }],
    fileSizes: Object.fromEntries(
      shape.files.map((p, i) => [p, 1200 + i * 900]),
    ),
  });
};
const insights = {
  'payments-api': {
    pulls: [
      [25, 4, 6, 9],
      [11, 2, 3, 5],
      [3, 1, undefined, undefined],
    ],
    authors: [
      ['alice', 22],
      ['bob', 2],
    ],
    files: [
      'src/ledger.ts',
      'src/refunds.ts',
      'docs/adr/0001-use-grpc-for-internal-calls.md',
      'src/index.ts',
    ],
    runs: 16,
    failing: 4,
    branches: [['feature/refunds', 12, 6]],
  },
  'checkout-web': {
    pulls: [[18, 6, 9, 20]],
    authors: [['dave', 5]],
    files: ['src/Cart.tsx', 'src/Checkout.tsx'],
    runs: 5,
    failing: 0,
    branches: [],
  },
};

const git = (cwd, env, ...args) =>
  execFileSync('git', args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
// A repository that holds nothing but a CBOM (the repositories of the other components of the examples) needs no entry above.
for (const { repo } of DEMO_CBOMS) repos[repo] ??= { files: {}, activity: [] };
for (const [name, { files, activity: prs }] of Object.entries(repos)) {
  const dir = join(root, name);
  mkdirSync(dir, { recursive: true });
  git(dir, {}, 'init', '--quiet', '-b', 'main');
  git(dir, {}, 'config', 'user.name', 'Demo');
  git(dir, {}, 'config', 'user.email', 'demo@example.invalid');
  const entries = Object.entries({
    ...files,
    ...docsFiles(name),
    ...cbomFiles(name),
    ...topologueFiles(name),
  });
  entries.forEach(([path, content], i) => {
    const abs = join(dir, path);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, content);
    // Back-date each commit to the record's own date so "age" and "idle days" are meaningful.
    const m = /date: "(\d{4}-\d{2}-\d{2})"/.exec(content);
    const when = m ? `${m[1]}T09:00:00Z` : '2026-01-02T09:00:00Z';
    const env = {
      GIT_AUTHOR_DATE: when,
      GIT_COMMITTER_DATE: when,
      GIT_AUTHOR_NAME: 'Demo Author',
      GIT_AUTHOR_EMAIL: 'demo@example.invalid',
    };
    git(dir, env, 'add', path);
    git(dir, env, 'commit', '--quiet', '-m', `Add ${path}`);
  });
  writeFileSync(join(dir, '.activity.json'), activity(name, prs));
  if (insights[name]) {
    writeFileSync(
      join(dir, '.insights.json'),
      insightsFor(name, insights[name]),
    );
  }
  console.log(`✓ acme/${name}: ${entries.length} files`);
}
