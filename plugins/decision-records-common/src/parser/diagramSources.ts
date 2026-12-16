import type { DiagramRef, DiagramType } from '../kinds/entityTypes';
import { parseMarkdown } from './ast';
import { extractDiagrams, fenceType } from './diagrams';

/** A diagram of a record, with its source when it is written in the record itself. @public */
export interface DiagramSource {
  ref: DiagramRef;
  /** the text of an inline diagram; a diagram kept in a file has none */
  source?: string;
}

/** The diagram type a fenced block holds, or `undefined` when it is ordinary code. @public */
export function diagramTypeOfFence(
  lang: string,
  source: string,
): DiagramType | undefined {
  return fenceType(lang, source);
}

/** Every diagram in the markdown, in document order. @public */
export function diagramSources(markdown: string): DiagramSource[] {
  const sources = new Map<DiagramRef, string>();
  return extractDiagrams(parseMarkdown(markdown), sources).diagrams.map(ref => {
    const source = sources.get(ref);
    return source === undefined ? { ref } : { ref, source };
  });
}
