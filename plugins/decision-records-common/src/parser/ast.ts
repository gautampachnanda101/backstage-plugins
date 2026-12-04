import { toString } from 'mdast-util-to-string';
import type { Heading, Link, Parent, Root, RootContent } from 'mdast';
import remarkFrontmatter from 'remark-frontmatter';
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import { unified } from 'unified';

const processor = unified()
  .use(remarkParse)
  .use(remarkFrontmatter, ['yaml'])
  .use(remarkGfm);

/** Parses markdown once into an mdast tree (COM-PARSE-3). */
export function parseMarkdown(content: string): Root {
  return processor.parse(content) as Root;
}

export type AnyNode = Root | RootContent;

function isParent(n: AnyNode): n is Parent & AnyNode {
  return 'children' in n;
}

export function nodeText(n: AnyNode): string {
  return toString(n);
}

/** Text of a subtree including fenced code (used for completeness measurements). */
function textWithCode(n: AnyNode): string {
  if (n.type === 'code') return n.value;
  if (isParent(n) && n.type !== 'paragraph' && n.type !== 'heading') {
    return n.children.map(c => textWithCode(c)).join('\n');
  }
  return toString(n);
}

/** Text of a subtree excluding fenced code blocks and raw HTML (used for search text). */
export function textWithoutCode(n: AnyNode): string {
  if (n.type === 'code' || n.type === 'html' || (n.type as string) === 'yaml')
    return '';
  if (isParent(n) && n.type !== 'paragraph' && n.type !== 'heading') {
    return n.children.map(c => textWithoutCode(c)).join(' ');
  }
  return toString(n);
}

export function* walk(
  n: AnyNode,
  parent?: Parent,
  index?: number,
): Generator<{ node: AnyNode; parent?: Parent; index?: number }> {
  yield { node: n, parent, index };
  if (isParent(n)) {
    for (let i = 0; i < n.children.length; i++) {
      yield* walk(n.children[i], n, i);
    }
  }
}

export interface Section {
  heading: string;
  depth: number;
  text: string;
  textWithCode: string;
  nodes: RootContent[];
  /** nodes up to the next heading of any depth (own content only) */
  ownNodes: RootContent[];
}

/** Builds sections: a section runs to the next heading of the same or higher level (nested included). */
export function buildSections(root: Root): Section[] {
  const kids = root.children;
  const out: Section[] = [];
  kids.forEach((n, i) => {
    if (n.type !== 'heading') return;
    const h = n as Heading;
    let end = kids.length;
    let ownEnd = kids.length;
    for (let j = i + 1; j < kids.length; j++) {
      const k = kids[j];
      if (k.type === 'heading') {
        if (ownEnd === kids.length) ownEnd = j;
        if ((k as Heading).depth <= h.depth) {
          end = j;
          break;
        }
      }
    }
    const nodes = kids.slice(i + 1, end);
    out.push({
      heading: toString(h).trim(),
      depth: h.depth,
      text: nodes.map(textWithoutCode).join(' ').replace(/\s+/g, ' ').trim(),
      textWithCode: nodes
        .map(textWithCode)
        .join('\n')
        .replace(/\s+/g, ' ')
        .trim(),
      nodes,
      ownNodes: kids.slice(i + 1, Math.min(ownEnd, end)),
    });
  });
  return out;
}

export function linksIn(nodes: ReadonlyArray<AnyNode>): Link[] {
  const links: Link[] = [];
  for (const n of nodes) {
    for (const { node } of walk(n)) {
      if (node.type === 'link') links.push(node);
    }
  }
  return links;
}
