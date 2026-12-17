# Add cryptography (CBOM)

> **In short:** these steps add a **Cryptography** tab to your components and a page for the whole organisation, read
> from CycloneDX cryptography bills of materials. It is optional.

You need the app from [Install and try it](install.md) first. The commands run from the top folder of your app.

## Step 1. Add the packages

```sh consumer-step
yarn --cwd packages/backend add @gpachnanda/plugin-cbom-backend
yarn --cwd packages/app add @gpachnanda/plugin-cbom
```

## Step 2. Switch it on in the backend

The app finds the frontend package by itself. For the backend, open `packages/backend/src/index.ts`. Just above
`backend.start();`, add:

```ts consumer-edit file="packages/backend/src/index.ts" before="backend.start();"
// Cryptography bills of materials
backend.add(import('@gpachnanda/plugin-cbom-backend'));
```

## Check that it works

Start the app and open a component. It has a **Cryptography** tab, which reads `cbom.json` beside the component's
source. See [see your cryptography](use.md#see-your-cryptography) and the [settings](configure.md#cryptography-cbom).
