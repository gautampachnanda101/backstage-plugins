# Add architecture pictures (Topologue)

> **In short:** these steps add an **Architecture** page to the menu, an **Architecture** tab to every entity that
> names a Topologue workspace, and a **Catalog diagram** tab to your Systems and Domains. It is optional.

You need the app from [Install and try it](install.md) first. The commands run from the top folder of your app.

## Step 1. Add the packages

The last package draws a picture from text. It is optional, and it is under the Business Source License 1.1, so its
terms apply to using it. Without it the Catalog diagram tab gives the text of the diagram and says why there is no
picture. The plugins themselves stay Apache-2.0.

```sh consumer-step
yarn --cwd packages/backend add @gpachnanda/plugin-topologue-backend @gpachnanda/topologue
yarn --cwd packages/app add @gpachnanda/plugin-topologue
```

## Step 2. Switch it on in the backend

The app finds the frontend package by itself. For the backend, open `packages/backend/src/index.ts`. Just above
`backend.start();`, add:

```ts consumer-edit file="packages/backend/src/index.ts" before="backend.start();"
// Architecture pictures from Topologue
backend.add(import('@gpachnanda/plugin-topologue-backend'));
```

## Check that it works

Start the app. The menu has **Architecture**, which lists every entity that names a workspace. Open a System or a
Domain and choose **Catalog diagram**. See [the settings](configure.md#architecture-pictures-topologue).

To feed Tech Insights, search and the organisation page from the same data, see [Architecture with Tech Insights, search and organisation units](topologue-integrations.md).
