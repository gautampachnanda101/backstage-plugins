/**
 * Diagrams of many kinds for the demo records, so that each way of drawing one can be seen. They are added to records
 * that would otherwise have none. Each has a caption, which is its text alternative.
 */
const fence = (lang, source, caption) =>
  `\n\`\`\`${lang}\n${source}\n\`\`\`\n\nFigure: ${caption}\n`;

export const DIAGRAMS = {
  graphviz: fence(
    'dot',
    `digraph options {
  rankdir=LR;
  node [shape=box, style=rounded];
  producers -> broker [label="events"];
  broker -> consumers [label="subscribe"];
  broker [label="Kafka or Pulsar"];
  broker -> storage [label="retention", style=dashed];
}`,
    'producers send events through the broker to consumers, and the broker keeps them in storage.',
  ),

  c4: fence(
    'plantuml',
    `@startuml
!include <C4/C4_Container>
Person(dev, "Product team")
System_Boundary(bus, "Event backbone") {
  Container(kafka, "Kafka cluster", "Kafka", "Shared event bus")
  Container(registry, "Schema registry", "HTTP", "Owns event contracts")
}
System_Ext(warehouse, "Data warehouse")
Rel(dev, kafka, "Publishes and consumes")
Rel(kafka, registry, "Validates against")
Rel(kafka, warehouse, "Streams to")
@enduml`,
    'C4 containers of the event backbone: product teams use the Kafka cluster, which checks the schema registry and feeds the data warehouse.',
  ),

  sequence: fence(
    'plantuml',
    `@startuml
actor Producer
participant "Schema registry" as Registry
queue "Event bus" as Bus
Producer -> Registry : register schema
alt compatible
  Registry --> Producer : schema id
  Producer -> Bus : publish with schema id
else breaking change
  Registry --> Producer : rejected
end
@enduml`,
    'a producer registers its schema, and publishes only when the registry accepts it.',
  ),

  entities: fence(
    'mermaid',
    `erDiagram
  SUBJECT ||--o{ SCHEMA_VERSION : has
  SCHEMA_VERSION ||--o{ EVENT : describes
  SUBJECT {
    string name
    string owner
  }
  SCHEMA_VERSION {
    int version
    string definition
  }`,
    'a subject has many schema versions, and each version describes many events.',
  ),

  regions: fence(
    'd2',
    `users -> traffic manager
traffic manager -> eu: nearest
traffic manager -> us: nearest
eu: Europe {
  api -> db
}
us: United States {
  api -> db
}
eu.db <-> us.db: replication`,
    'users are routed to the nearest region, and the two regional databases replicate to each other.',
  ),

  chart: fence(
    'vega-lite',
    `{
  "$schema": "https://vega.github.io/schema/vega-lite/v5.json",
  "width": 360,
  "height": 200,
  "data": {
    "values": [
      { "setup": "One region", "latency": 240 },
      { "setup": "Active-passive", "latency": 210 },
      { "setup": "Active-active", "latency": 95 }
    ]
  },
  "mark": "bar",
  "encoding": {
    "x": { "field": "setup", "type": "nominal", "sort": null, "title": "Setup" },
    "y": { "field": "latency", "type": "quantitative", "title": "p95 latency (ms)" }
  }
}`,
    'p95 latency by setup: one region 240 ms, active-passive 210 ms, active-active 95 ms.',
  ),

  states: fence(
    'mermaid',
    `stateDiagram-v2
  [*] --> Live
  Live --> ReadOnly : freeze writes
  ReadOnly --> Retired : traffic at zero
  ReadOnly --> Live : roll back
  Retired --> [*]`,
    'the promo service goes from live to read-only to retired, and can be rolled back while read-only.',
  ),

  classes: fence(
    'nomnoml',
    `[Cart] o-> [Promotion]
[Promotion] <:- [Percentage]
[Promotion] <:- [FixedAmount]
[Cart | total(); apply(promotion)]`,
    'a cart holds promotions, which are either a percentage or a fixed amount.',
  ),

  /** An SVG kept in the repository, shown without any renderer. */
  image:
    '\n![Checkout calls the pricing service instead of the promo service](./images/promo-replacement.svg)\n',
};

export const PROMO_REPLACEMENT_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="520" height="120" viewBox="0 0 520 120" font-family="sans-serif" font-size="14">
  <rect x="10" y="40" width="140" height="44" rx="6" fill="#e8f0fe" stroke="#1a56c4"/>
  <text x="80" y="67" text-anchor="middle">checkout-web</text>
  <rect x="340" y="10" width="170" height="44" rx="6" fill="#e6f4ea" stroke="#1e7b34"/>
  <text x="425" y="37" text-anchor="middle">pricing service</text>
  <rect x="340" y="68" width="170" height="44" rx="6" fill="#f1f1f1" stroke="#777" stroke-dasharray="5 4"/>
  <text x="425" y="95" text-anchor="middle">promo service (retired)</text>
  <path d="M150 55 L336 32" stroke="#333" stroke-width="2"/>
  <path d="M336 32 l-11 -3 l3 10 z" fill="#333"/>
  <path d="M150 70 L340 90" stroke="#999" stroke-width="2" stroke-dasharray="5 4"/>
</svg>
`;
