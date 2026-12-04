# Upgrade

> **In short:** upgrade all the decision-records packages together, to the same version, then restart. Read the
> release notes first. Take a database backup before you upgrade if you run this in production.

## Before you upgrade

1. **Read the release notes** for every version between yours and the new one. They are on the
   [releases page](https://github.com/gautampachnanda101/backstage-plugins/releases) and in the
   `CHANGELOG.md` file of each package. Look for the words **breaking** and **settings**.
2. **Back up the database** that Backstage uses. The plugins change their tables when Backstage starts, and
   going back to an older version afterwards needs the older data.
3. **Note your current versions**, so you can go back:

   ```sh
   yarn why @gautampachnanda101/plugin-decision-records-backend
   ```

## Upgrade

Upgrade every package you have installed to the same version. Pick the new version number from the releases
page, then run this from the top folder of your app. Remove the names you do not use:

```sh
yarn --cwd packages/backend up @gautampachnanda101/plugin-decision-records-backend@NEW_VERSION @gautampachnanda101/plugin-catalog-backend-module-decision-records@NEW_VERSION @gautampachnanda101/plugin-org-units-backend@NEW_VERSION
yarn --cwd packages/app up @gautampachnanda101/plugin-decision-records@NEW_VERSION @gautampachnanda101/plugin-org-units@NEW_VERSION
```

Replace `NEW_VERSION` with the version, for example `0.1.0`. Then start Backstage and check the pages.

## Upgrading Backstage itself

These plugins are tested against one Backstage release at a time. The release is named in the notes for each
version. When you upgrade Backstage, use Backstage's own command, then upgrade these plugins to the version that
names your new Backstage release:

```sh
yarn backstage-cli versions:bump
```

## After you upgrade

- Open **Decisions** and check that your records are listed.
- Look at the Backstage log for lines that mention `decision`. A setting that is no longer valid stops Backstage
  from starting and says which one.
- Records are read again on the next scan, within 30 minutes. If you cannot wait, restart Backstage.

## Going back

1. Put the old version numbers back in `package.json`, and run `yarn install`.
2. If the new version changed the database and the old one cannot read it, restore the backup.
3. Restart.

If you have to go back, please [tell us why](https://github.com/gautampachnanda101/backstage-plugins/issues).
