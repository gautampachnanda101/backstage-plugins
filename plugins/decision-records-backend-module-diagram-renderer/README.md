# Diagram renderer module for Decision Records

Draws the diagrams of ADRs and RFCs with a [Kroki](https://kroki.io/) or PlantUML server **that you run**, so that they
are published as pictures. Add it next to `@gpachnanda/plugin-decision-records-backend`:

> **User guide:** how to install, set up and use this plugin is in the [user guide](https://gautampachnanda101.github.io/backstage-plugins/user-guide/configure/), and the other plugins are listed [there](https://gautampachnanda101.github.io/backstage-plugins/user-guide/).

```ts
backend.add(
  import('@gpachnanda/plugin-decision-records-backend-module-diagram-renderer'),
);
```

```yaml
decisionRecords:
  diagrams:
    renderers:
      - { id: kroki, url: http://localhost:8000 }
```

Kroki draws Mermaid, BPMN, Excalidraw and draw.io with companion containers; see its
[installation guide](https://docs.kroki.io/kroki/setup/install/). Kroki marks draw.io support as experimental: a
`.drawio.svg` or `.drawio.png` export kept in the repository needs no renderer at all.

Public servers are refused unless `decisionRecords.diagrams.allowPublicRenderer` is `true`, because the source of
your diagrams would be sent to them.
