import type { Code, Image, Link, Parent, Root } from 'mdast';
import { DiagramRef, DiagramType } from '../kinds/entityTypes';
import { nodeText, walk } from './ast';

const FENCE: Record<string, DiagramType> = {
  mermaid: 'mermaid',
  plantuml: 'plantuml',
  puml: 'plantuml',
  uml: 'plantuml',
  dot: 'graphviz',
  graphviz: 'graphviz',
  d2: 'd2',
  structurizr: 'structurizr',
  bpmn: 'bpmn',
  excalidraw: 'excalidraw',
  ditaa: 'ditaa',
  nomnoml: 'nomnoml',
  vega: 'vega',
  vegalite: 'vegalite',
  'vega-lite': 'vegalite',
  wavedrom: 'wavedrom',
  likec4: 'likec4',
  c4: 'likec4',
};

const SUFFIXES: Array<[string, DiagramType]> = [
  ['.drawio.svg', 'drawio'],
  ['.drawio.png', 'drawio'],
  ['.drawio', 'drawio'],
  ['.excalidraw.svg', 'excalidraw'],
  ['.excalidraw.png', 'excalidraw'],
  ['.excalidraw', 'excalidraw'],
  ['.puml', 'plantuml'],
  ['.plantuml', 'plantuml'],
  ['.likec4', 'likec4'],
  ['.c4', 'likec4'],
  ['.svg', 'image'],
  ['.png', 'image'],
  ['.jpeg', 'image'],
  ['.jpg', 'image'],
  ['.gif', 'image'],
  ['.webp', 'image'],
];

const MAX_LABELS = 200;
const SCHEME = /^([a-z][a-z0-9+.-]*:|\/\/)/i;

function refine(type: DiagramType, source: string): DiagramType {
  return type === 'plantuml' && /!include\s*<C4|C4_/.test(source)
    ? 'c4plantuml'
    : type;
}

export function fenceType(
  lang: string,
  source: string,
): DiagramType | undefined {
  const type = FENCE[lang.toLowerCase()];
  return type && refine(type, source);
}

function uniq(list: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of list) {
    const s = raw.trim();
    if (s && s.length <= 120 && !seen.has(s)) {
      seen.add(s);
      out.push(s);
      if (out.length === MAX_LABELS) break;
    }
  }
  return out;
}

function matches(re: RegExp, s: string, groups: number[] = [1]): string[] {
  const out: string[] = [];
  for (const m of s.matchAll(re)) {
    for (const g of groups) if (m[g]) out.push(m[g]);
  }
  return out;
}

/** Extracts node and edge labels, for search and generated alt text (COM-PARSE-25). @public */
export function extractLabels(type: DiagramType, source: string): string[] {
  if (type === 'mermaid') {
    return uniq([
      ...matches(/\[{1,2}\(?"?([^[\]"\n]+?)"?\)?\]{1,2}/g, source),
      ...matches(/\({1,3}"?([^()[\]\n"]+?)"?\){1,3}/g, source),
      ...matches(/\{{1,2}"?([^{}\n"]+?)"?\}{1,2}/g, source),
      ...matches(/\|"?([^|\n"]+?)"?\|/g, source),
      ...matches(
        /^\s*(?:participant|actor)\s+(\S+)(?:\s+as\s+(.+))?$/gm,
        source,
        [1, 2],
      ),
      ...matches(/"([^"\n]+)"/g, source),
    ]);
  }
  if (type === 'plantuml' || type === 'c4plantuml') {
    return uniq([
      ...matches(/"([^"\n]+)"/g, source),
      ...matches(
        /\b(?:participant|actor|component|database|node|queue|rectangle|class|interface|usecase|boundary|control|entity|collections|package|folder|cloud|frame|artifact|storage)\s+([A-Za-z_]\w*)/g,
        source,
      ),
      ...matches(
        /\b(?:Person|Person_Ext|System|System_Ext|SystemDb|SystemQueue|Container|ContainerDb|ContainerQueue|Container_Ext|Component|ComponentDb|ComponentQueue|Component_Ext|System_Boundary|Container_Boundary|Enterprise_Boundary|Boundary|Node|Deployment_Node)\(\s*([A-Za-z_]\w*)/g,
        source,
      ),
    ]);
  }
  return [];
}

function fromUrl(
  url: string,
): { type: DiagramType; path: string; view?: string } | undefined {
  if (!url || SCHEME.test(url)) return undefined;
  const hash = url.indexOf('#');
  const noFragment = hash < 0 ? url : url.slice(0, hash);
  const path = noFragment.split('?')[0];
  const lower = path.toLowerCase();
  const hit = SUFFIXES.find(([suffix]) => lower.endsWith(suffix));
  if (!hit) return undefined;
  const view =
    hash >= 0 && hit[1] === 'likec4'
      ? url.slice(hash + 1) || undefined
      : undefined; // fragment names a LikeC4 view
  return { type: hit[1], path, ...(view ? { view } : {}) };
}

function caption(parent: Parent, index: number): string | undefined {
  const next = parent.children[index + 1];
  if (!next || next.type !== 'paragraph') return undefined;
  const text = nodeText(next).trim();
  const m = /^Figure:\s*(.+)$/s.exec(text);
  if (m) return m[1].trim();
  return /^Figure\b/.test(text) ? text : undefined;
}

export function extractDiagrams(
  root: Root,
  sources?: Map<DiagramRef, string>,
): {
  diagrams: DiagramRef[];
  total: number;
} {
  const all: DiagramRef[] = [];
  for (const { node, parent, index } of walk(root)) {
    if (node.type === 'code') {
      const code = node as Code;
      const t = fenceType(code.lang ?? '', code.value);
      if (!t) continue;
      const view = /(?:^|\s)view=(\S+)/.exec(code.meta ?? '')?.[1];
      const alt = caption(parent!, index!); // code nodes always have a parent
      const ref: DiagramRef = {
        type: t,
        source: 'inline',
        ...(alt ? { alt } : {}),
        ...(view ? { view } : {}),
        labels: extractLabels(t, code.value),
      };
      sources?.set(ref, code.value);
      all.push(ref);
    } else if (
      node.type === 'paragraph' &&
      /^@startuml/.test(nodeText(node).trim())
    ) {
      const text = nodeText(node);
      const t = refine('plantuml', text);
      const alt = caption(parent!, index!); // paragraphs always have a parent
      const ref: DiagramRef = {
        type: t,
        source: 'inline',
        ...(alt ? { alt } : {}),
        labels: extractLabels(t, text),
      };
      sources?.set(ref, text);
      all.push(ref);
    } else if (node.type === 'image') {
      const img = node as Image;
      const hit = fromUrl(img.url);
      if (hit)
        all.push({
          type: hit.type,
          source: 'path',
          path: hit.path,
          ...(img.alt ? { alt: img.alt } : {}),
          ...(hit.view ? { view: hit.view } : {}),
        });
    } else if (node.type === 'link') {
      const link = node as Link;
      const hit = fromUrl(link.url);
      const text = nodeText(link).trim();
      if (hit)
        all.push({
          type: hit.type,
          source: 'path',
          path: hit.path,
          ...(text ? { alt: text } : {}),
          ...(hit.view ? { view: hit.view } : {}),
        });
    }
  }
  return { diagrams: all.slice(0, 50), total: all.length };
}
