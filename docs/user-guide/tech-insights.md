# Add Tech Insights

> **In short:** Tech Insights turns facts about your catalog into checks and scorecards. These steps add it to your
> Backstage app, together with facts about decisions, such as how long a proposal has waited. It is optional. The
> Docker demo already has it.

You need the app from [Install and try it](install.md) first. The commands run from the top folder of your app.

## Step 1. Add the packages

The backend gets Tech Insights itself, the checker that runs the rules, and the decision facts:

```sh consumer-step
yarn --cwd packages/backend add @backstage-community/plugin-tech-insights-backend@3.1.0 @backstage-community/plugin-tech-insights-backend-module-jsonfc@^0.10.0 @gpachnanda/plugin-tech-insights-backend-module-decision-records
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
  import('@gpachnanda/plugin-tech-insights-backend-module-decision-records'),
);
```

## Step 3. Add the ready-made settings

Tech Insights runs only the fact retrievers and checks that your configuration lists, and a plugin cannot switch them
on for you. The decision-records package therefore ships a ready set: it schedules the facts about decisions to
refresh every ten minutes, and adds six checks, such as "Not a stale proposal" and "Reviewed before it was merged".
This step copies it into `app-config.local.yaml`:

```sh consumer-step
cat node_modules/@gpachnanda/plugin-tech-insights-backend-module-decision-records/defaults.yaml >> app-config.local.yaml
```

If `app-config.local.yaml` already has a `techInsights:` section, do not append a second one. Open
`node_modules/@gpachnanda/plugin-tech-insights-backend-module-decision-records/defaults.yaml` and merge its
`factRetrievers` and `checks` into yours. You can change any value afterwards; your settings are the ones that count.

Restart Backstage. Open a component or a decision and look for the **Scorecard** tab. The first facts appear
after the first run, a few minutes after the start.

## What next

- The facts about decisions, and more checks: [Use it](use.md#tech-insights-optional).
- Every setting: the [settings reference](configure.md).
