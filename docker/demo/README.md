# Decision records demo

A ready-to-run Backstage with the [decision records plugins](https://github.com/gautampachnanda101/backstage-plugins):
architecture decision records (ADRs) and requests for comments (RFCs) read from git, with search, health checks, an
organisation tree and Tech Insights, and the cryptography and architecture plugins with sample data. Everything is in memory, so there is nothing to set up.

The [user guide](https://gautampachnanda101.github.io/backstage-plugins/) shows how to put these plugins in your own Backstage.

```sh
docker run --rm -p 7007:7007 -p 127.0.0.1:8099:8099 gautampachnanda/decision-records-demo
```

Open <http://localhost:7007> and choose **Enter** to sign in as a guest.

**Publish a record.** Search for a record, open it and choose **Publish to Confluence**. It goes to a stand-in inside the container, not to
Confluence; <http://localhost:8099/wiki/preview> shows what arrived. To publish many at once, open **Decisions**, then **Publish**, and tick org units or records. A superseded record's page, such as the one for event sourcing, gets a banner within a minute of being published.

**Wait a minute before you search.** Search is Backstage's own search. It builds its first index after the app starts, once the catalog has filled, so for the first minute or so the search page can show "Error encountered while fetching search results" for ADRs and RFCs. Wait a moment and search again; it does not come back.

It shows example records from Backstage, MADR, React, Rust, Node.js, Kotlin, Go and a made-up company. To start
without them, make a file called `no-examples.env` with these two lines:

```text
APP_CONFIG_decisionRecords_discovery_repos=[]
APP_CONFIG_catalog_locations=[]
```

and run (the same single line works in Bash, PowerShell and `cmd`):

```sh
docker run --rm -p 7007:7007 -p 127.0.0.1:8099:8099 --env-file no-examples.env gautampachnanda/decision-records-demo
```

It runs on Linux, macOS and Windows with Docker Desktop, on Intel and Arm.

- Tags: the version of `@gpachnanda/plugin-decision-records`, and `latest`. Intel and Arm.
- Also at `ghcr.io/gautampachnanda101/decision-records-demo`.
- Guide: <https://github.com/gautampachnanda101/backstage-plugins/blob/main/docs/user-guide/docker.md>
- Source and licence (Apache-2.0): <https://github.com/gautampachnanda101/backstage-plugins>
