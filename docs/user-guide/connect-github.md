# Connect your real repositories

> **In short:** tell Backstage how to log in to GitHub, then list the repositories (or the whole organisation)
> that hold your records. Backstage only ever reads. Use a **GitHub App** for an organisation, or a **token**
> for a personal account.

Version 0.0.1 reads from GitHub and GitHub Enterprise Server. Other hosts are planned.

## Which way should I log in?

| Your repositories are in…     | Use                                                   | Why                                                         |
| ----------------------------- | ----------------------------------------------------- | ----------------------------------------------------------- |
| a GitHub **organisation**     | a [GitHub App](#for-an-organisation-use-a-github-app) | Higher limits, no personal login, access you can switch off |
| your **own personal account** | a [token](#for-a-personal-account-use-a-token)        | Backstage's GitHub App login only works for organisations   |
| GitHub Enterprise Server      | an App, made by hand                                  | See [Enterprise Server](#github-enterprise-server)          |

These plugins do not have a login setting of their own. They use the GitHub login that Backstage already has in
`integrations.github`, the same one the catalog uses. If your Backstage already reads from GitHub, you may
not need to change anything.

## For an organisation: use a GitHub App

A GitHub App is a small identity that you create for your organisation and allow to see only some things.

1. **Create the App.** For github.com, run this in your app's folder and follow the browser steps. Replace
   `your-org` with the name of your GitHub organisation:

   ```sh
   yarn backstage-cli create-github-app your-org
   ```

   It writes a file with the App's secrets into the folder. **Do not commit that file to git.** If you cannot
   use the command, make the App by hand in GitHub, then generate a private key for it.

2. **Give it these permissions, all read-only.** The App only needs to read:

   | Permission      | Access    | Used for                             |
   | --------------- | --------- | ------------------------------------ |
   | Contents        | Read-only | The record files                     |
   | Metadata        | Read-only | Repository names, topics, visibility |
   | Commit statuses | Read-only | What Backstage's own catalog needs   |
   | Pull requests   | Read-only | Review activity on records           |

   You can change permissions later in the App's settings on GitHub. GitHub emails the owner, and the change
   only applies once the owner approves it.

3. **Install it.** Open the App's page on GitHub and press **Install**. You need the **Owner** role to see
   that button. A new App is not installed for you, and Backstage reports "No app installation found" until you
   do it. An organisation can only have **one** Backstage GitHub App installed.

4. **Tell Backstage about it.** Keep the secrets in their own file, outside git, and include it:

   ```yaml
   integrations:
     github:
       - host: github.com
         apps:
           - $include: github-app-credentials.yaml
   ```

   Or read them from environment variables:

   ```yaml
   integrations:
     github:
       - host: github.com
         apps:
           - appId: ${GITHUB_APP_ID}
             clientId: ${GITHUB_APP_CLIENT_ID}
             clientSecret: ${GITHUB_APP_CLIENT_SECRET}
             privateKey: ${GITHUB_APP_PRIVATE_KEY}
   ```

## For a personal account: use a token

Backstage's GitHub App login does not work for repositories that belong to a person. Use a **fine-grained
personal access token** instead:

1. On GitHub, open **Settings → Developer settings → Personal access tokens → Fine-grained tokens** and create one.
2. Under **Repository access**, choose only the repositories that hold your records.
3. Under **Permissions**, give it **Contents**, **Metadata** and **Pull requests**, all **Read-only**.
4. Put the token in an environment variable, not in a file you commit, and refer to it:

   ```yaml
   integrations:
     github:
       - host: github.com
         token: ${GITHUB_TOKEN}
   ```

A token belongs to a person. If that person leaves, or the token runs out, reading stops. For anything shared
by a team, an organisation with an App is the better choice. In production, Backstage writes a warning to the
log when it sees a classic token, because those are not limited to chosen repositories.

## GitHub Enterprise Server

Make the App by hand (GitHub Enterprise Server cannot create Apps from the command). Then add the address of
the server and its API:

```yaml
integrations:
  github:
    - host: ghe.example.com
      apiBaseUrl: https://ghe.example.com/api/v3
      apps:
        - $include: github-app-credentials.yaml
```

## Choose what to read

Tell the plugins which repositories to read. There are two ways, and you can use both.

**List them.** Each entry is a web address. Add `ref` to read a branch other than the default, and `config`
to say where the records are when the repository does not follow the usual folders:

```yaml
decisionRecords:
  discovery:
    repos:
      - https://github.com/your-org/payments-api
      - https://github.com/your-org/checkout-web
      - url: https://github.com/your-org/architecture
        ref: main
```

**Find them.** Name an organisation, or your own user name. Backstage lists its repositories itself. Add
`topics` to read only repositories that carry one of those GitHub topics:

```yaml
decisionRecords:
  discovery:
    targets:
      - kind: github-org
        host: github.com
        org: your-org
        topics: [decisions]
```

For a personal account, put your user name in `org`. With a token that belongs to you, private repositories
you own are listed too. Without one, only public ones are.

Leave out repositories with `decisionRecords.discovery.exclude`. See the [settings reference](configure.md).

## Stop using the sample folder

Remove the `dev.localRepos` block and the fake `acme` repository from your settings, and restart. The
`dev` settings are ignored in production anyway.

## How fresh is the data?

Backstage re-reads the repositories **every 30 minutes**, and a short time after it starts. It reads only
what changed since last time. Backstage reads a limited number of repositories at once (8 by default), and
waits when GitHub says "slow down". If GitHub stops answering, it pauses calls to GitHub for a minute rather
than piling on.

To change how often it reads, set `decisionRecords.schedule`. See the [settings reference](configure.md).

## What Backstage reads, and what it keeps

It reads the record files and the **counts and dates** of commits, pull requests and reviews that touch them.
It does not keep comment text, email addresses or file differences. Names of people are scrambled with your
`identitySalt` before they are stored, so the stored data cannot be turned back into names.
