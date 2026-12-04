import type { DiagramType } from '../kinds/entityTypes';

/** @public */
export type RenderTier =
  | 'repo'
  | 'client'
  | 'client-experimental'
  | 'client-license-gated'
  | 'server';

/** @public */
export interface DiagramRendererInfo {
  type: DiagramType;
  tier: RenderTier;
  /** npm package that renders it in the browser */
  library?: string;
  license?: string;
  /** the library also renders in Node, so the server can produce an image */
  nodeCapable: boolean;
}

/** ADR019 §2 as data (CNV-VOC-1). @public */
export const DIAGRAM_RENDERERS: ReadonlyArray<DiagramRendererInfo> = [
  { type: 'image', tier: 'repo', nodeCapable: true },
  {
    type: 'drawio',
    tier: 'client-experimental',
    library: 'draw.io viewer (vendored)',
    license: 'Apache-2.0',
    nodeCapable: false,
  },
  {
    type: 'excalidraw',
    tier: 'client',
    library: '@excalidraw/utils',
    license: 'MIT',
    nodeCapable: false,
  },
  {
    type: 'mermaid',
    tier: 'client',
    library: 'mermaid',
    license: 'MIT',
    nodeCapable: false,
  },
  {
    type: 'plantuml',
    tier: 'client',
    library: '@plantuml/core',
    license: 'MIT',
    nodeCapable: false,
  },
  {
    type: 'c4plantuml',
    tier: 'client',
    library: '@plantuml/core',
    license: 'MIT',
    nodeCapable: false,
  },
  {
    type: 'likec4',
    tier: 'client',
    library: '@likec4/language-services',
    license: 'MIT',
    nodeCapable: false,
  },
  {
    type: 'graphviz',
    tier: 'client',
    library: '@viz-js/viz',
    license: 'MIT',
    nodeCapable: true,
  },
  {
    type: 'nomnoml',
    tier: 'client',
    library: 'nomnoml',
    license: 'MIT',
    nodeCapable: true,
  },
  {
    type: 'vega',
    tier: 'client',
    library: 'vega-embed',
    license: 'BSD-3-Clause',
    nodeCapable: true,
  },
  {
    type: 'vegalite',
    tier: 'client',
    library: 'vega-embed',
    license: 'BSD-3-Clause',
    nodeCapable: true,
  },
  {
    type: 'wavedrom',
    tier: 'client',
    library: 'wavedrom',
    license: 'MIT',
    nodeCapable: false,
  },
  {
    type: 'structurizr',
    tier: 'client-experimental',
    library: 'structurizr-parser',
    license: 'MIT',
    nodeCapable: false,
  },
  {
    type: 'd2',
    tier: 'client-license-gated',
    library: '@terrastruct/d2',
    license: 'MPL-2.0',
    nodeCapable: true,
  },
  {
    type: 'bpmn',
    tier: 'client-license-gated',
    library: 'bpmn-js',
    license: 'bpmn.io license',
    nodeCapable: false,
  },
  { type: 'ditaa', tier: 'server', nodeCapable: false },
];

/**
 * Renderer for a type. For `drawio` and `excalidraw` the file name matters: exported
 * `.drawio.svg/.png` and `.excalidraw.svg/.png` files are plain repo images (tier 0).
 * @public
 */
export function rendererFor(
  type: DiagramType,
  path?: string,
): DiagramRendererInfo {
  const exported = path && /\.(drawio|excalidraw)\.(svg|png)$/i.test(path);
  if (exported) {
    return { type, tier: 'repo', nodeCapable: true };
  }
  return DIAGRAM_RENDERERS.find(r => r.type === type)!; // the catalogue has an entry for every DiagramType (tested)
}
