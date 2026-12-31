# Publish to Confluence

> **In short:** these steps let Backstage copy ADRs and RFCs to Confluence Cloud as read-only pages. It is optional, and
> it does nothing until you turn it on. Git stays the source of truth.

You need the app from [Install and try it](install.md) first. The commands run from the top folder of your app.

## Step 1. Add the packages

The second package draws diagrams written as text, with a server you run. Without one, they are published as their
source.

```sh consumer-step
yarn --cwd packages/backend add @gpachnanda/plugin-decision-records-backend-module-confluence @gpachnanda/plugin-decision-records-backend-module-diagram-renderer
```

## Step 2. Switch them on in the backend

Open `packages/backend/src/index.ts`. Just above `backend.start();`, add:

```ts consumer-edit file="packages/backend/src/index.ts" before="backend.start();"
// Publishing to Confluence, and drawing diagrams for it
backend.add(
  import('@gpachnanda/plugin-decision-records-backend-module-confluence'),
);
backend.add(
  import('@gpachnanda/plugin-decision-records-backend-module-diagram-renderer'),
);
```

## Step 3. Turn it on

Publishing stays off until your configuration has a `decisionRecords.publishers.confluence` section. Follow
[Set up Confluence and configure it](https://github.com/gautampachnanda101/backstage-plugins/blob/main/plugins/decision-records-backend-module-confluence/README.md#set-up-confluence),
and see the [settings reference](configure.md) for private repositories and other choices.

## Several instances

One organisation can publish to more than one Confluence site. Add another entry under `publishers` with its own id and `type: confluence`, and list the org units it serves:

```yaml
decisionRecords:
  publishers:
    confluence: # no `units`, so it takes every record that no other instance lists
      enabled: true
      # ...site, credentials and spaces as above
    confluence-eu:
      type: confluence
      units: [payments] # these units and the ones below them, and only here
      enabled: true
      baseUrl: https://acme-eu.atlassian.net/wiki
      auth:
        cloud:
          email: svc-decisions@acme.io
          apiToken: ${CONFLUENCE_EU_TOKEN}
      allowedSpaces: [PAY]
      defaultSpace: PAY
```

- A record goes to the instance that lists its org unit, or the nearest unit above it.
- A listed unit's records never go to another instance, even while its own instance is switched off.
- A record in no listed unit goes to the instances with no `units` list. If every instance has a list, it is not published.
- Settings are not shared between instances: give each one all of its own.
- To publish by hand, use the instance's id: `POST /publish/confluence-eu`.
