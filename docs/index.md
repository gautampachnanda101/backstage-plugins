# Backstage plugins

Plugins that keep your decisions, your organisation, your cryptography and your architecture pictures where they
already are, in git, and show them in [Backstage](https://backstage.io). Your files stay in git. Backstage only reads
them.

<div class="grid cards" markdown>

- **Decision records**

  Every ADR and RFC in your repositories in one place: a Decisions page, a page for each record, home widgets, search
  and Tech Insights facts.

  [Install and try it](user-guide/install.md)

- **Organisation units**

  An organisation tree, so that numbers roll up by team, and a team's architecture on its own page.

  [See the packages](user-guide/README.md#organisation-units)

- **Cryptography (CBOM)**

  A Cryptography tab on each component and an organisation page, read from CycloneDX cryptography bills of materials.

  [Add cryptography](user-guide/cryptography.md)

- **Architecture pictures**

  The pictures that [Topologue](https://gautampachnanda101.github.io/topologue/) exports, on an Architecture tab, with
  each box saying whether the catalog has a page for it.

  [Add architecture pictures](user-guide/architecture.md)

</div>

## Try it in one command

```sh
docker run -p 7007:7007 gautampachnanda/decision-records-demo
```

Then open <http://localhost:7007>. The demo has every plugin on this site, with sample data. See
[Run it in Docker](user-guide/docker.md) for the settings that make it work behind another address.

## What to read first

- New here? Start with [the plugins and where to begin](user-guide/README.md), then
  [install and try it](user-guide/install.md).
- Running it for real? [Connect your repositories](user-guide/connect-github.md) and read the
  [settings reference](user-guide/configure.md).
- Something is wrong? See [troubleshooting](user-guide/troubleshooting.md), or
  [open an issue](https://github.com/gautampachnanda101/backstage-plugins/issues).

The plugins are Apache-2.0. The source, the specification and the decision records are in the
[repository](https://github.com/gautampachnanda101/backstage-plugins).
