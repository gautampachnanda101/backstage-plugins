# Link decisions to services, systems and repositories

> **In short:** a decision names what it is about with `decision-for`. That can be one component, several, a system,
> a domain, an API or a resource, and the records can live in a central repository or beside the service. This page
> shows each combination with a record and the catalog it points at.

The catalog for every example is in [examples/catalog/decision-scopes.yaml](https://github.com/gautampachnanda101/backstage-plugins/blob/main/examples/catalog/decision-scopes.yaml).
The demo loads it, and scans the records shown below from its offline repositories.

**What is built today:** `decision-for` is read from the record, turned into a `decisionFor` relation, and shown on the
component's decisions card. **What is not built yet:** the step that follows a decision to the repositories behind its
components (planned for the record page). The sections below say what that step will find, so you can shape your
catalog and records to suit it.

## How a record reaches a repository

1. The record lists its subjects in `decision-for`. Any entity kind works.
2. A system or domain stands for the components inside it. An API stands for the component that provides it.
3. Each component's repository comes from its own `backstage.io/source-location` annotation, not from where the
   record is stored. A record in a central repository therefore points at the right repositories.
4. A repository is listed once, however many of the decision's components it holds.

A record with no `decision-for` is not wrong, and nothing about repository health is implied by its absence. Repository
health belongs to Tech Insights; see [Tech Insights](tech-insights.md).

## Reading the example records

The records are markdown files in git; the catalog module makes an ADR or RFC entity from each, so they are not
declared in the catalog file. The fields of those entities, in plain words:

- `decisions.backstage.io/status` is the word the record uses, such as `proposed` or `accepted`.
- `decisions.backstage.io/status-category` is the fixed group that word belongs to: open, accepted, rejected, retired
  or superseded. See [statuses and categories](use.md#statuses-and-categories). They match for `accepted` only
  because the names happen to be the same.
- `decisions.backstage.io/location` says whether the record is kept in a **central** repository or in the
  **service** repository next to the code.
- `decisions.backstage.io/repo` is the repository the record file is kept in. It is not the repository the decision
  is about. That comes from `decisionFor`.
- `spec.decisionFor` is what the decision is about. It is empty for a record that names nothing.
- `lifecycle` and `template` say which set of statuses and which section layout the record follows.

A record that you declare by hand in a catalog file is listed like any other, but its page says that it is declared
there and links to its file instead of showing the text.

## The combinations

### 1. One component, its own repository

The record sits in the service's repository and is about that service.

```yaml
# acme/order-service  docs/adr/0007-use-the-outbox-pattern.md
status: accepted
decision-for: ['component:default/order-service']
```

Finds: `acme/order-service`.

### 2. Several components, each with its own repository

One decision spans services that live apart.

```yaml
# acme/architecture  decisions/guide/0021-shared-event-envelope.md   (a central repository)
status: accepted
decision-for:
  ['component:default/picking-api', 'component:default/shipping-api']
```

Finds: `acme/picking-api` and `acme/shipping-api`, two repositories.

### 3. Several components in one monorepo

```yaml
# acme/architecture  decisions/guide/0030-ledger-and-invoicing-share-a-money-type.md
status: accepted
decision-for: ['component:default/ledger', 'component:default/invoicing']
```

Finds: `acme/finance-monorepo` once, with the paths `services/ledger` and `services/invoicing`. Repository figures cover
the whole monorepo, so they are labelled repo-wide.

### 4. A whole system

```yaml
# acme/architecture  decisions/guide-rfcs/0004-fulfilment-event-bus.md
status: draft
decision-for: ['system:default/fulfilment']
```

Finds the components of `fulfilment`: `picking-api`, `shipping-api` (their own repositories) and `label-printer`
(inside `acme/warehouse-monorepo`, path `apps/label-printer`). Three components, three repositories.

### 5. A whole domain

```yaml
# acme/architecture  decisions/guide-rfcs/0009-retail-observability.md
status: accepted
decision-for: ['domain:default/retail']
```

Finds every component of every system in `retail`. A long list shows the first 10 and links to the rest.

### 6. An API

```yaml
# acme/order-service  docs/adr/0012-version-the-orders-api.md
status: accepted
decision-for: ['api:default/orders-api']
```

Finds the component that provides the API, `order-service`, and so `acme/order-service`.

### 7. A resource

```yaml
# acme/order-service  docs/adr/0015-orders-database-sharding.md
status: proposed
decision-for: ['resource:default/orders-db']
```

A resource has no repository of its own. Finds `acme/order-service` through the component that depends on it.

### 8. A mix

```yaml
# acme/architecture  decisions/guide/0040-retire-the-legacy-erp.md
status: accepted
decision-for:
  [
    'component:default/legacy-erp',
    'component:default/ledger',
    'system:default/ordering',
  ]
```

`legacy-erp` has no source location, so the page says "no repository found" for it and carries on with the rest.

### 9. No `decision-for`

```yaml
# acme/architecture  decisions/guide/0002-use-markdown-for-records.md
status: accepted
```

Nothing is shown for repositories. The Health page lists an ADR with no subject as `noDecisionFor`.

## Rules of thumb

- Put `backstage.io/source-location` on every component. Without it a decision about that component shows no
  repository.
- In a monorepo, include the folder in the annotation (`.../tree/main/services/ledger`). The repository is found
  either way; the folder says which part is meant.
- Name the narrowest subject that is true. A system or domain is right when the decision really binds all of it.
