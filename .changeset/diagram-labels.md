---
'@gpachnanda/plugin-decision-records': patch
---

Diagrams in records now show their labels. Mermaid drew each label as HTML inside an SVG `foreignObject`, which the SVG sanitiser removes on purpose, so a flowchart showed its boxes with no text. Mermaid now draws the labels as SVG text (`htmlLabels: false`, as the spec requires).
