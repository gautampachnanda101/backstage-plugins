# Decision records demo

A ready-to-run Backstage with the [decision records plugins](https://github.com/gautampachnanda101/backstage-plugins):
architecture decision records (ADRs) and requests for comments (RFCs) read from git, with search, health checks, an
organisation tree and Tech Insights. Everything is in memory, so there is nothing to set up.

```sh
docker run --rm -p 7007:7007 gautampachnanda/decision-records-demo
```

Open <http://localhost:7007> and choose **Enter** to sign in as a guest. Search of ADRs and RFCs shows an error for up to a minute after the start, while the first index builds.

It shows example records from Backstage, MADR, React, Rust, Node.js, Kotlin, Go and a made-up company. To start without
them:

```sh
docker run --rm -p 7007:7007 \
  -e APP_CONFIG_decisionRecords_discovery_repos='[]' \
  -e APP_CONFIG_catalog_locations='[]' \
  gautampachnanda/decision-records-demo
```

- Tags: the version of `@gpachnanda/plugin-decision-records`, and `latest`. Intel and Arm.
- Also at `ghcr.io/gautampachnanda101/decision-records-demo`.
- Guide: <https://github.com/gautampachnanda101/backstage-plugins/blob/main/docs/user-guide/docker.md>
- Source and licence (Apache-2.0): <https://github.com/gautampachnanda101/backstage-plugins>
