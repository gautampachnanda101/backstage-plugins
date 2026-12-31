# @gpachnanda/plugin-cbom-backend

Collects each component's CycloneDX cryptography bill of materials and serves it.

> **User guide:** how to install, set up and use this plugin is in the [user guide](https://gautampachnanda101.github.io/backstage-plugins/user-guide/cryptography/), and the other plugins are listed [there](https://gautampachnanda101.github.io/backstage-plugins/user-guide/).

## Install

```ts
backend.add(import('@gpachnanda/plugin-cbom-backend'));
```

## Where the file is

By default `cbom.json` beside the component's source (`backstage.io/source-location`). To name another file or a
URL, such as a CI release asset, annotate the component with `cbom.backstage.io/location`. Files are read through
Backstage's `UrlReader`, so your integrations and `backend.reading.allow` apply.

## Settings

All are optional, under `cbom`: `defaultPath`, `schedule`, `maxBytes`, `statuses` and `rules`.
