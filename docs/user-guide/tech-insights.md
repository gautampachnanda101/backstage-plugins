# Add Tech Insights

> **In short:** Tech Insights turns facts about your catalog into checks and scorecards. These steps add it to your
> Backstage app, together with facts about decisions, such as how long a proposal has waited. It is optional. The
> Docker demo already has it.

You need the app from [Install and try it](install.md) first. The commands run from the top folder of your app.

## Step 1. Add the packages

The backend gets Tech Insights itself, the checker that runs the rules, and the decision facts:

```sh consumer-step
yarn --cwd packages/backend add @backstage-community/plugin-tech-insights-backend@3.1.0 @backstage-community/plugin-tech-insights-backend-module-jsonfc@^0.10.0 @gautampachnanda101/plugin-tech-insights-backend-module-decision-records
```

The app gets the Tech Insights pages:

```sh consumer-step
yarn --cwd packages/app add @backstage-community/plugin-tech-insights@1.5.0
```

## Step 2. Switch them on in the backend

Open `packages/backend/src/index.ts`. Just above `backend.start();`, add:

```ts consumer-edit file="packages/backend/src/index.ts" before="backend.start();"
// Tech Insights, its rules checker, and the facts about decisions
backend.add(import('@backstage-community/plugin-tech-insights-backend'));
backend.add(
  import('@backstage-community/plugin-tech-insights-backend-module-jsonfc'),
);
backend.add(
  import(
    '@gautampachnanda101/plugin-tech-insights-backend-module-decision-records'
  ),
);
```

## Step 3. Add your settings

Tech Insights runs only the fact retrievers you list. Add this to `app-config.local.yaml`:

```yaml consumer-edit file="app-config.local.yaml" append
techInsights:
  factRetrievers:
    entityOwnershipFactRetriever:
      cadence: '*/10 * * * *'
      lifecycle: { timeToLive: { weeks: 2 } }
    # Git activity, review and quality facts for every ADR and RFC
    decisionRecordsFactRetriever:
      cadence: '*/10 * * * *'
      # The catalog is still loading just after a start; wait, or the first run stores no facts.
      initialDelay: { minutes: 2 }
      lifecycle: { timeToLive: { weeks: 2 } }
  factChecker:
    checks:
      groupOwnerCheck:
        type: json-rules-engine
        name: Owned by a group
        description: The entity names a group as its owner.
        factIds: [entityOwnershipFactRetriever]
        filter: { kind: [component, system, api, resource, domain] }
        rule:
          conditions:
            all:
              - { fact: hasGroupOwner, operator: equal, value: true }
      decisionNotStaleCheck:
        type: json-rules-engine
        name: Not a stale proposal
        description: An open decision has seen activity within the stale limit.
        factIds: [decisionRecordsFactRetriever]
        filter: { kind: [adr, rfc] }
        rule:
          conditions:
            all:
              - { fact: isStaleOpen, operator: equal, value: false }
```

Restart Backstage. Open a component or a decision and look for the **Scorecard** tab. The first facts appear
after the first run, a few minutes after the start.

## What next

- The facts about decisions, and more checks: [Use it](use.md#tech-insights-optional).
- Every setting: the [settings reference](configure.md).
