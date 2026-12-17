/*
 * One RFC and one ADR written the way a real design is: the problem in numbers, the options weighed, the design with
 * diagrams, how it fails, and how it is rolled out. They show what Backstage and the Confluence publisher do with a
 * demanding record. Every diagram has a caption that says the same in words (CNV-A11Y-9). The organisation is fictional.
 */
const fence = (lang, source, caption) =>
  `\n\`\`\`${lang}\n${source}\n\`\`\`\n\nFigure: ${caption}\n`;

const front = fields =>
  `---\n${Object.entries(fields)
    .map(([k, v]) => `${k}: ${JSON.stringify(v)}`)
    .join('\n')}\n---\n`;

export const SHOWCASE_RFC = `${front({
  status: 'accepted',
  date: '2026-09-14',
  'relates-to': ['adr:default/architecture-payments-adr-0006'],
})}
# RFC: Publish payment events through a transactional outbox

## Summary

The payments API writes a payment to PostgreSQL and then publishes an event to the broker. The two writes are not
atomic. This RFC proposes that the event is written to an **outbox table in the same transaction** as the payment, and
that a relay publishes it to Kafka afterwards, so an event is published if, and only if, its payment was committed.

## Motivation

In the third quarter the ledger and the payments API disagreed on 412 of 9.6 million payments.

| Cause | Payments | How it was found |
| --- | ---: | --- |
| Broker timeout after the commit | 301 | Nightly reconciliation |
| Process stopped between the commit and the publish | 87 | Nightly reconciliation |
| Event published for a rolled back transaction | 24 | A customer complaint |

Each one is repaired by hand, which takes about 25 minutes. A settlement can be late by up to a day.

### Goals

- [x] No committed payment without its event.
- [x] No event without a committed payment.
- [x] The event for one payment reaches consumers in the order it was written.
- [ ] Exactly-once effects in every consumer (each consumer stays responsible, see below).

### Non-goals

Replacing PostgreSQL, changing the public payments API, and event sourcing of the ledger.

## Detailed design

### Components
${fence(
  'mermaid',
  `flowchart LR
  client([Merchant]) -->|POST /payments| api[payments-api]
  subgraph db[PostgreSQL]
    payments[(payments)]
    outbox[(outbox)]
  end
  api -->|one transaction| payments
  api -->|one transaction| outbox
  relay[outbox-relay] -->|SKIP LOCKED batches| outbox
  relay -->|idempotent producer| kafka{{Kafka: payments.v1}}
  registry[[Schema registry]] -.validates.-> relay
  kafka --> ledger[ledger-service]
  kafka --> fraud[fraud-scoring]
  kafka --> notify[notifications]
  ledger --> dlq{{payments.v1.dlq}}`,
  'the payments API writes the payment and the outbox row in one transaction; a relay reads the outbox in locked batches, checks each event against the schema registry and publishes it to Kafka, which the ledger, fraud scoring and notifications consume; events the ledger cannot process go to a dead-letter topic.',
)}
### The write path
${fence(
  'plantuml',
  `@startuml
actor Merchant
participant "payments-api" as API
database PostgreSQL as DB
participant "outbox-relay" as Relay
queue Kafka
participant "ledger-service" as Ledger

Merchant -> API : POST /payments (Idempotency-Key)
API -> DB : BEGIN
API -> DB : INSERT payments
API -> DB : INSERT outbox
API -> DB : COMMIT
API --> Merchant : 201 Created

loop every 200 ms
  Relay -> DB : SELECT ... FOR UPDATE SKIP LOCKED
  Relay -> Kafka : produce (key = payment_id)
  alt broker acknowledges
    Relay -> DB : DELETE published rows
  else timeout or error
    Relay -> DB : ROLLBACK (rows stay, sent again)
  end
end
Kafka -> Ledger : PaymentAuthorised
Ledger -> Ledger : skip if event_id already applied
@enduml`,
  'the merchant is answered as soon as the transaction commits; the relay later publishes the rows and deletes them only after the broker acknowledges, so a failure sends them again and the ledger skips events it has already applied.',
)}
### The data
${fence(
  'mermaid',
  `erDiagram
  PAYMENT ||--o{ OUTBOX : produces
  PAYMENT {
    uuid payment_id PK
    bigint amount_minor
    char currency
    text state
    timestamptz created_at
  }
  OUTBOX {
    uuid event_id PK
    uuid payment_id FK
    bigint sequence
    text type
    jsonb payload
    timestamptz written_at
  }
  APPLIED_EVENT {
    uuid event_id PK
    timestamptz applied_at
  }`,
  'each payment has any number of outbox rows, ordered by sequence; consumers keep the ids of the events they applied.',
)}
\`\`\`sql
CREATE TABLE outbox (
  event_id   uuid        PRIMARY KEY,
  payment_id uuid        NOT NULL REFERENCES payments (payment_id),
  sequence   bigint      GENERATED ALWAYS AS IDENTITY,
  type       text        NOT NULL,
  payload    jsonb       NOT NULL,
  written_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX outbox_publish_order ON outbox (sequence);
\`\`\`

### The relay

\`\`\`ts
async function publishBatch(db: Database, producer: Producer) {
  await db.transaction(async tx => {
    const rows = await tx.query<OutboxRow>(
      \`SELECT * FROM outbox ORDER BY sequence LIMIT 500 FOR UPDATE SKIP LOCKED\`,
    );
    if (rows.length === 0) return;
    await producer.sendBatch(rows.map(toMessage)); // throws: the rows stay
    await tx.query('DELETE FROM outbox WHERE event_id = ANY($1)', [
      rows.map(r => r.event_id),
    ]);
  });
}
\`\`\`

> [!IMPORTANT]
> Delivery is **at least once**. A consumer that is not idempotent will apply a payment twice after a relay restart.

## Failure modes

| Failure | What happens | Detected by | Recovery |
| --- | --- | --- | --- |
| Broker unavailable | Rows accumulate in the outbox | \`outbox_oldest_age_seconds > 30\` | Automatic when the broker returns |
| Relay stops | Same as above | Missing heartbeat | A second relay takes over; locked rows are skipped |
| Schema rejected | The batch is not sent | \`relay_schema_rejections_total\` | Fix the producer; rows are not lost |
| Consumer cannot process | Event goes to the dead-letter topic | Dead-letter depth | Replay after the fix |

## Rollout
${fence(
  'mermaid',
  `stateDiagram-v2
  [*] --> Shadow: relay writes to a shadow topic
  Shadow --> Compare: 7 days
  Compare --> Shadow: any difference
  Compare --> Dual: no difference
  Dual --> Outbox: consumers moved
  Outbox --> [*]
  Dual --> Shadow: roll back`,
  'the rollout starts in shadow, compares for seven days, then runs both paths until consumers have moved; a difference or a problem returns it to shadow.',
)}
## Drawbacks

The database takes about 18% more writes, and the relay is one more service to run and to be paged for.

## Alternatives

| Option | Atomic | Operational cost | Why not |
| --- | :---: | --- | --- |
| Two-phase commit across database and broker | Yes | High | Kafka does not take part in XA transactions |
| Change data capture (Debezium) | Yes | Medium | Couples consumers to our table layout |
| **Transactional outbox** | Yes | Medium | Chosen |
| Retry the publish in the API | No | Low | Still loses events when the process stops |

## Unresolved questions

Whether rows should be kept for seven days for replay, instead of deleted once published.
`;

export const SHOWCASE_ADR = `${front({
  status: 'accepted',
  date: '2026-09-28',
  'decision-makers': ['alice', 'carol', 'frank'],
  'implements-rfc': 'rfc:default/architecture-rfcs-rfc-0004',
  'decision-for': ['component:default/payments-api'],
  tags: ['events', 'reliability'],
})}
# Use a transactional outbox with a polling relay for payment events

## Context and Problem Statement

A payment and its event are written to two systems that cannot share a transaction. The
[outbox RFC](../../../rfcs/0004-transactional-outbox.md) set out the problem: 412 payments in one quarter whose
ledger entry and payment record disagreed. We need one way to publish payment events that cannot lose or invent one.

## Decision Drivers

1. Correctness before latency: an event may be late, never lost or invented.
2. A publish delay under **2 seconds at the 99th percentile** at 1,200 payments a second.
3. The payments team can run it without a new platform.

## Considered Options

- Transactional outbox with a polling relay
- Change data capture on the payments tables
- Publish from the API with retries

## Decision Outcome

Chosen option: **transactional outbox with a polling relay**, because it is the only option that meets the first
driver without coupling consumers to our table layout.

### Deployment
${fence(
  'plantuml',
  `@startuml
node "eu-west-1" {
  node "Kubernetes" {
    [payments-api x6] as API
    [outbox-relay x2] as Relay
  }
  database "PostgreSQL primary" as PG
  database "PostgreSQL standby" as STANDBY
  queue "Kafka (3 zones)" as KAFKA
}
API --> PG : writes
Relay --> PG : reads and deletes
Relay --> KAFKA : publishes
PG ..> STANDBY : synchronous replication
@enduml`,
  'six API instances and two relays run in Kubernetes in one region, writing to a PostgreSQL primary with a synchronous standby, and publishing to Kafka spread over three zones.',
)}
### Order of one payment's events
${fence(
  'mermaid',
  `sequenceDiagram
  participant R1 as relay 1
  participant DB as outbox
  participant R2 as relay 2
  participant K as partition (payment_id)
  R1->>DB: lock rows 1-500
  R2->>DB: lock the next free rows
  R1->>K: event for payment 7 (sequence 12)
  R1->>DB: delete and commit
  R2->>K: event for payment 7 (sequence 913)
  R2->>DB: delete and commit`,
  'two relays take different rows; because events of one payment share a partition key and a later event is written only after the earlier one is committed, consumers read them in order.',
)}
### How we decide between the options
${fence(
  'dot',
  `digraph choice {
  rankdir=LR;
  node [shape=box, style=rounded];
  q1 [label="Can an event be lost or invented?", shape=diamond];
  q2 [label="Do consumers see our tables?", shape=diamond];
  retry [label="Publish with retries"];
  cdc [label="Change data capture"];
  outbox [label="Transactional outbox", style="rounded,bold"];
  q1 -> retry [label="yes"];
  q1 -> q2 [label="no"];
  q2 -> cdc [label="yes"];
  q2 -> outbox [label="no"];
}`,
  'publishing with retries is ruled out because it can lose or invent events; of the rest, change data capture exposes our tables to consumers, which leaves the outbox.',
)}
### Consequences

- Good: reconciliation differences from publishing are expected to go to zero.
- Good: the event contract is separate from the tables, and checked by the schema registry.
- Bad: delivery is at least once, so every consumer must be idempotent.
- Bad: the outbox needs vacuuming; we alert when dead rows pass 20%.

### Confirmation

The relay exports \`outbox_oldest_age_seconds\`. A nightly job compares payments with ledger entries and fails on any
difference. We revisit this decision if the 99th percentile delay passes 2 seconds for a week.
`;
