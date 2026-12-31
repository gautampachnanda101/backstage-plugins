# Upgrade

> **In short:** upgrade all the `@gpachnanda` packages together, then restart. Each package has its own version number,
> so you upgrade to the newest of each, not to one shared number. Read the release notes first. Take a database backup before you upgrade if you run this in production.

## Before you upgrade

1. **Read the release notes** for every version between yours and the new one. They are on the
   [releases page](https://github.com/gautampachnanda101/backstage-plugins/releases) and in the
   `CHANGELOG.md` file of each package. Look for the words **breaking** and **settings**.
2. **Back up the database** that Backstage uses. The plugins change their tables when Backstage starts, and
   going back to an older version afterwards needs the older data.
3. **Note your current versions**, so you can go back:

   ```sh
   yarn why @gpachnanda/plugin-decision-records-backend
   ```

## Upgrade

Each package has its own version, and they are released together when they change. Upgrade every package you have
installed from this suite to its newest version in one go, so that they stay in step. Run this from the top folder of
your app. The quotes stop your shell from expanding the star:

```sh
yarn --cwd packages/backend up '@gpachnanda/*'
yarn --cwd packages/app up '@gpachnanda/*'
```

Yarn upgrades the packages with that scope that you already have, whichever of the decision records, organisation
units, cryptography and architecture plugins they belong to. To go to a particular version instead, name the package
and the version, for example `yarn --cwd packages/backend up @gpachnanda/plugin-decision-records-backend@0.7.2`. Then
start Backstage and check the pages.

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
