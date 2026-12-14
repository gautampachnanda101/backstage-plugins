/**
 * The ADRs and RFCs that the scopes example catalog (examples/catalog/decision-scopes.yaml) declares as entities.
 * Each one is backed by a real markdown file in a demo repository, so "Open full record" has something to read.
 * `scripts/build-demo-fixtures.mjs` writes the files. They are outside every folder the scanner reads, so no second
 * entity is made from them.
 */
export const SCOPE_RECORDS = [
  {
    name: 'order-service-adr-7',
    kind: 'ADR',
    repo: 'order-service',
    path: 'docs/scope-examples/adr/0007-use-the-outbox-pattern.md',
    title: 'Use the outbox pattern',
    status: 'accepted',
    date: '2026-02-10',
    decisionFor: ['component:default/order-service'],
  },
  {
    name: 'order-service-adr-12',
    kind: 'ADR',
    repo: 'order-service',
    path: 'docs/scope-examples/adr/0012-version-the-orders-api.md',
    title: 'Version the orders API',
    status: 'accepted',
    date: '2026-03-18',
    decisionFor: ['api:default/orders-api'],
  },
  {
    name: 'order-service-adr-15',
    kind: 'ADR',
    repo: 'order-service',
    path: 'docs/scope-examples/adr/0015-orders-database-sharding.md',
    title: 'Orders database sharding',
    status: 'proposed',
    date: '2026-11-20',
    decisionFor: ['resource:default/orders-db'],
  },
  {
    name: 'arch-adr-2',
    kind: 'ADR',
    repo: 'architecture',
    path: 'docs/scope-examples/adr/0002-use-markdown-for-records.md',
    title: 'Use Markdown for records',
    status: 'accepted',
    date: '2025-11-03',
    decisionFor: [],
  },
  {
    name: 'arch-adr-21',
    kind: 'ADR',
    repo: 'architecture',
    path: 'docs/scope-examples/adr/0021-shared-event-envelope.md',
    title: 'Shared event envelope',
    status: 'accepted',
    date: '2026-04-07',
    decisionFor: [
      'component:default/picking-api',
      'component:default/shipping-api',
    ],
  },
  {
    name: 'arch-adr-30',
    kind: 'ADR',
    repo: 'architecture',
    path: 'docs/scope-examples/adr/0030-ledger-and-invoicing-share-a-money-type.md',
    title: 'Ledger and invoicing share a money type',
    status: 'accepted',
    date: '2026-05-12',
    decisionFor: ['component:default/ledger', 'component:default/invoicing'],
  },
  {
    name: 'arch-adr-40',
    kind: 'ADR',
    repo: 'architecture',
    path: 'docs/scope-examples/adr/0040-retire-the-legacy-erp.md',
    title: 'Retire the legacy ERP',
    status: 'accepted',
    date: '2026-06-24',
    decisionFor: [
      'component:default/legacy-erp',
      'component:default/ledger',
      'system:default/ordering',
    ],
  },
  {
    name: 'arch-rfc-4',
    kind: 'RFC',
    repo: 'architecture',
    path: 'docs/scope-examples/rfc/0004-fulfilment-event-bus.md',
    title: 'Fulfilment event bus',
    status: 'draft',
    date: '2026-09-02',
    decisionFor: ['system:default/fulfilment'],
  },
  {
    name: 'arch-rfc-9',
    kind: 'RFC',
    repo: 'architecture',
    path: 'docs/scope-examples/rfc/0009-retail-observability.md',
    title: 'Retail observability',
    status: 'accepted',
    date: '2026-10-15',
    decisionFor: ['domain:default/retail'],
  },
];

/** Where a record is read from: the address the demo maps to its offline repositories. */
export const sourceLocation = r =>
  `url:https://github.com/acme/${r.repo}/blob/main/${r.path}`;
