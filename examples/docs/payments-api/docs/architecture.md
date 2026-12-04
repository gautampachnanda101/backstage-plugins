# Architecture

![How a payment flows: client, platform gateway, payments-api, then the ledger and the card processor](img/architecture.svg)

TechDocs does not draw Mermaid, so the diagram above is a pre-rendered image. Decision records in the portal do render Mermaid, PlantUML and C4 from their markdown.

| Concern     | Approach                                      |
| ----------- | --------------------------------------------- |
| Idempotency | `Idempotency-Key` header, stored for 24 hours |
| Money       | Integer minor units, never floating point     |
| Events      | `payment.captured` published to the ledger    |
