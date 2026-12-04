# Troubleshooting

> **In short:** find your symptom below. Most problems come from four things: the catalog does not allow the
> record kinds, Backstage cannot log in to GitHub, the records are not where Backstage looks, or you have not
> waited for the next read.

## Backstage will not start

**It says `identitySalt` is missing or too short.**
You must set `decisionRecords.privacy.identitySalt`, at least 8 characters. See
[install](install.md#step-3-add-your-settings).

**It names another setting.** Backstage checks your settings when it starts, and refuses a wrong one with the
name of the key. Check that key in the [settings reference](configure.md). A common slip is bad indentation in
YAML: two spaces per level, and no tab characters.

## Yarn says a version is "quarantined"

Newer versions of Yarn can refuse packages that were published very recently (the `npmMinimalAgeGate` setting).
Right after a release, `yarn add` may say that the version for tag "latest" is quarantined. Wait until the
release is old enough, or choose a version you trust by hand with `yarn add <package>@<version>`. Do not switch the
protection off for your whole project.

## The Decisions page is not in the sidebar

- Check that `app.packages` is set to `all` in your settings.
- Check that `@gautampachnanda101/plugin-decision-records` is in `packages/app/package.json`, and that you ran
  `yarn install` after adding it.
- Restart `yarn start`. The browser may need a full reload.

## The Decisions page is empty

Work through these in order.

1. **Did you wait?** The first time Backstage starts, records appear about 15 seconds later. After that they are
   read again every 30 minutes. Backstage remembers when it last read them, so restarting does not read them sooner,
   and a repository you add shows up at the next read. To start again from nothing, remove the database (in the
   Docker demo, `yarn docker:down` does this).
2. **Does the catalog allow the kinds?** `catalog.rules` must list `ADR` and `RFC`. Without them, records are
   found and silently dropped. See [install](install.md#step-3-add-your-settings).
3. **Is the repository listed?** It must be in `decisionRecords.discovery.repos`, or found through
   `decisionRecords.discovery.targets`, and not matched by `decisionRecords.discovery.exclude`.
4. **Are the records where Backstage looks?** By default: `docs/adr`, `doc/adr`, `docs/decisions`,
   `docs/architecture/decisions`, `adr`, `decisions` for ADRs, and `rfcs`, `docs/rfcs`, `rfc` for RFCs. Files
   named `README.md`, `index.md` or `template.md` are skipped. If yours are elsewhere, say where in
   `.backstage/decisions.yaml`. See [use it](use.md#tell-backstage-who-owns-the-records).
5. **Can Backstage read the repository?** See the next section.

## Backstage cannot read GitHub

| You see…                                                | It means, and what to do                                                                                                                          |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Not Found` for a repository you know exists            | The login cannot see it. For an App: install it on the organisation, with access to that repository. For a token: add the repository to the token |
| `No app installation found`                             | The GitHub App was created but not installed. Open it on GitHub and press **Install** (you need the Owner role)                                   |
| `This endpoint requires you to be authenticated`        | Usually the same as above: the App is not installed for that organisation                                                                         |
| `Bad credentials`                                       | The token or key is wrong, or has expired. Make a new one                                                                                         |
| Your repositories belong to a person, and the App fails | Backstage's GitHub App login only works for organisations. Use a [token](connect-github.md#for-a-personal-account-use-a-token)                    |
| `Resource not accessible by integration`                | The App lacks a permission. Add it in the App's settings, and approve the email GitHub sends the owner                                            |
| Reads stop for about a minute, then carry on            | GitHub was not answering, so Backstage paused calls to it on purpose. It tries again by itself                                                    |
| Reads are slow, and the log mentions limits             | GitHub told Backstage to slow down, and it waited. An App has higher limits than a token                                                          |

Never paste a token, a private key or a client secret into an issue, a chat or the log. If you did, make a new
one.

## Numbers say "Demo data"

Some figures (pull requests, approvals, review comments) come from sample data when Backstage reads from a local
folder instead of GitHub. Once you [connect GitHub](connect-github.md) and remove `dev.localRepos`, they come
from your real repositories.

## Everything disappears when I restart

By default, Backstage keeps its data in memory while you try it. For real use, give it a PostgreSQL database.
This is a Backstage setting (`backend.database`), explained in
[Backstage's own guide](https://backstage.io/docs/tutorials/switching-sqlite-postgres/).

## The Organisations page is empty

Nothing creates the tree for you. Add units in the page (you need the `orgUnits.manage` permission), or list them
under `orgUnits.units` in your settings. See [use it](use.md#the-organisation-tree).

## One record shows problems

Open the record. The page lists what is wrong and how to fix it. The message wording can be changed in your
settings. See `decisionRecords.findings` in the [settings reference](configure.md).

## Still stuck

Open an issue at
[github.com/gautampachnanda101/backstage-plugins/issues](https://github.com/gautampachnanda101/backstage-plugins/issues).
Say which version of the plugins and of Backstage you use, what you expected, and what you saw. Copy the
relevant lines of the Backstage log, and check them for secrets first.
