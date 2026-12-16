import type { Content, Parent, Root, RootContent, TableRow } from 'mdast';
import { diagramTypeOfFence } from '@gpachnanda/plugin-decision-records-common';
import { toString } from 'mdast-util-to-string';
import remarkFrontmatter from 'remark-frontmatter';
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import { unified } from 'unified';

/** The five status categories and the Confluence lozenge colour each one gets (CONF-RND-3). */
const COLOUR = {
  open: 'Blue',
  accepted: 'Green',
  rejected: 'Red',
  retired: 'Grey',
  superseded: 'Yellow',
} as const;

/** A diagram image that is, or will be, attached to the page. */
export interface DiagramImage {
  filename: string;
  alt: string;
  /** Show it with the draw.io macro instead of as an image (only when `useDrawioMacro` is on). */
  drawio?: boolean;
}

/** A Confluence app's macro that draws a diagram from its source. */
export interface DiagramMacro {
  name: string;
  parameters?: Record<string, string>;
}

export interface RenderInput {
  markdown: string;
  title: string;
  status: { label: string; category: keyof typeof COLOUR };
  owner?: string;
  deciders: string[];
  date?: string;
  repoUrl: string;
  backstageUrl: string;
  useDrawioMacro?: boolean;
  /** Diagram types an installed app draws, by type; the others are attached as images (CONF-RND-7). */
  diagramMacros?: Partial<Record<string, DiagramMacro>>;
  /** Finds the attachment for a fenced diagram (key = its source, lang = its language) or a markdown image (key = its path). */
  diagramImage?: (key: string, lang: string) => DiagramImage | undefined;
  /** An extra notice at the top, for a record that is superseded or removed (CONF-PUB-11). */
  banner?: string;
}

type BlockNode = Extract<
  RootContent,
  {
    type:
      | 'heading'
      | 'paragraph'
      | 'blockquote'
      | 'list'
      | 'code'
      | 'table'
      | 'thematicBreak'
      | 'yaml'
      | 'definition'
      | 'footnoteDefinition'
      | 'html';
  }
>;
type PhraseNode = Extract<
  RootContent,
  {
    type:
      | 'text'
      | 'emphasis'
      | 'strong'
      | 'delete'
      | 'inlineCode'
      | 'break'
      | 'link'
      | 'linkReference'
      | 'image'
      | 'imageReference'
      | 'footnoteReference'
      | 'html';
  }
>;

const processor = unified()
  .use(remarkParse)
  .use(remarkFrontmatter, ['yaml'])
  .use(remarkGfm);

/** XML-escapes text, so nothing in repo content can become markup (CONF-RND-2). */
function escapeXml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/** Only http, https and mailto links are kept (CONF-RND-4). Relative and protocol-relative links are not. */
function safeUrl(url: string): string | undefined {
  try {
    const u = new URL(url);
    return ['http:', 'https:', 'mailto:'].includes(u.protocol)
      ? url
      : undefined;
  } catch {
    return undefined;
  }
}

function link(url: string, text: string): string {
  const safe = safeUrl(url);
  return safe
    ? `<a href="${escapeXml(safe)}">${escapeXml(text)}</a>`
    : escapeXml(text);
}

function macro(
  name: string,
  params: Record<string, string>,
  body?: string,
): string {
  const p = Object.entries(params)
    .map(
      ([k, v]) => `<ac:parameter ac:name="${k}">${escapeXml(v)}</ac:parameter>`,
    )
    .join('');
  return `<ac:structured-macro ac:name="${name}">${p}${
    body ?? ''
  }</ac:structured-macro>`;
}

const info = (inner: string) =>
  macro('info', {}, `<ac:rich-text-body><p>${inner}</p></ac:rich-text-body>`);

function taskBox(checked: boolean | null | undefined): string {
  if (checked === true) return '☑ ';
  if (checked === false) return '☐ ';
  return '';
}

function cdata(text: string): string {
  return `<![CDATA[${text.replaceAll(']]>', ']]]]><![CDATA[>')}]]>`;
}

class Renderer {
  private readonly definitions = new Map<string, string>();

  constructor(private readonly input: RenderInput) {}

  render(tree: Root): string {
    const walk = (n: RootContent | Content) => {
      if (n.type === 'definition') this.definitions.set(n.identifier, n.url);
      if ('children' in n)
        (n as Parent).children.forEach(c => walk(c as Content));
    };
    tree.children.forEach(walk);
    return tree.children.map(c => this.block(c as BlockNode)).join('');
  }

  private blocks(parent: Parent): string {
    return parent.children.map(c => this.block(c as BlockNode)).join('');
  }

  private inline(parent: Parent): string {
    return parent.children.map(c => this.phrase(c as PhraseNode)).join('');
  }

  /** One handler per block type: the compiler fails the build when a type has none. */
  private readonly blockHandlers: {
    [K in BlockNode['type']]: (n: Extract<BlockNode, { type: K }>) => string;
  } = {
    heading: n => {
      const level = Math.min(n.depth + 1, 6);
      return `<h${level}>${this.inline(n)}</h${level}>`;
    },
    paragraph: n => {
      const text = toString(n);
      return text.trim().startsWith('@startuml')
        ? this.code(text, 'plantuml')
        : `<p>${this.inline(n)}</p>`;
    },
    blockquote: n => `<blockquote>${this.blocks(n)}</blockquote>`,
    list: n => {
      const tag = n.ordered ? 'ol' : 'ul';
      return `<${tag}>${n.children.map(i => this.item(i)).join('')}</${tag}>`;
    },
    code: n => this.code(n.value, n.lang ?? ''),
    table: n =>
      `<table><tbody>${n.children
        .map((r, i) => this.row(r, i === 0))
        .join('')}</tbody></table>`,
    thematicBreak: () => '<hr />',
    yaml: () => '',
    definition: () => '',
    footnoteDefinition: n =>
      `<p>[${escapeXml(n.identifier)}] ${this.inline(
        n.children[0] as Parent,
      )}</p>`,
    html: n => `<p>${escapeXml(n.value)}</p>`,
  };

  private block(n: BlockNode): string {
    return (this.blockHandlers[n.type] as (b: BlockNode) => string)(n);
  }

  private item(n: Parent & { checked?: boolean | null }): string {
    const box = taskBox(n.checked);
    const [first, ...rest] = n.children;
    if (!first) return `<li>${box}</li>`;
    const head =
      first.type === 'paragraph'
        ? this.inline(first as Parent)
        : this.block(first as BlockNode);
    return `<li>${box}${head}${rest
      .map(c => this.block(c as BlockNode))
      .join('')}</li>`;
  }

  private row(r: TableRow, header: boolean): string {
    const tag = header ? 'th' : 'td';
    return `<tr>${r.children
      .map(c => `<${tag}>${this.inline(c)}</${tag}>`)
      .join('')}</tr>`;
  }

  private code(source: string, lang: string): string {
    const type = diagramTypeOfFence(lang, source);
    const app = type && this.input.diagramMacros?.[type];
    if (app) {
      return macro(
        app.name,
        app.parameters ?? {},
        `<ac:plain-text-body>${cdata(source)}</ac:plain-text-body>`,
      );
    }
    const image = this.input.diagramImage?.(source, lang);
    if (image) return this.image(image);
    const code = macro(
      'code',
      lang ? { language: lang } : {},
      `<ac:plain-text-body>${cdata(source)}</ac:plain-text-body>`,
    );
    return type
      ? `${code}<p>${link(
          this.input.backstageUrl,
          'View diagram in Backstage',
        )}</p>`
      : code;
  }

  private image(image: DiagramImage): string {
    if (image.drawio && this.input.useDrawioMacro) {
      return macro('drawio', { diagramName: image.filename });
    }
    return `<ac:image ac:alt="${escapeXml(
      image.alt,
    )}"><ri:attachment ri:filename="${escapeXml(
      image.filename,
    )}" /></ac:image>`;
  }

  private readonly phraseHandlers: {
    [K in PhraseNode['type']]: (n: Extract<PhraseNode, { type: K }>) => string;
  } = {
    text: n => escapeXml(n.value),
    emphasis: n => `<em>${this.inline(n)}</em>`,
    strong: n => `<strong>${this.inline(n)}</strong>`,
    delete: n =>
      `<span style="text-decoration: line-through;">${this.inline(n)}</span>`,
    inlineCode: n => `<code>${escapeXml(n.value)}</code>`,
    break: () => '<br />',
    link: n => this.anchor(n.url, this.inline(n)),
    linkReference: n =>
      this.anchor(this.definitions.get(n.identifier) as string, this.inline(n)),
    image: n => this.picture(n.url, n.alt as string),
    imageReference: n =>
      this.picture(
        this.definitions.get(n.identifier) as string,
        n.alt as string,
      ),
    footnoteReference: n => `[${escapeXml(n.identifier)}]`,
    html: n => escapeXml(n.value),
  };

  private phrase(n: PhraseNode): string {
    return (this.phraseHandlers[n.type] as (p: PhraseNode) => string)(n);
  }

  private anchor(url: string, inner: string): string {
    const safe = safeUrl(url);
    return safe ? `<a href="${escapeXml(safe)}">${inner}</a>` : inner;
  }

  /** Images come from attachments only (CONF-RND-4): anything else is shown as its alt text. */
  private picture(url: string, alt: string): string {
    const image = this.input.diagramImage?.(url, 'image');
    return image ? this.image(image) : escapeXml(alt);
  }
}

/** The body of a folder page: the pages beneath it, so it reads as a table of contents (CONF-PUB-3). */
export function folderPage(): string {
  return macro('children', { all: 'true' });
}

/** The notice put at the top of a page whose record is superseded or removed (CONF-PUB-11). */
export function retireBanner(text: string): string {
  return info(escapeXml(text));
}

function metadataTable(input: RenderInput): string {
  const dash = '—';
  const rows: Array<[string, string]> = [
    [
      'Status',
      macro('status', {
        colour: COLOUR[input.status.category],
        title: input.status.label,
      }),
    ],
    ['Owner', input.owner ? escapeXml(input.owner) : dash],
    [
      'Deciders',
      input.deciders.length ? escapeXml(input.deciders.join(', ')) : dash,
    ],
    ['Date', input.date ? escapeXml(input.date) : dash],
    ['Repository', link(input.repoUrl, input.repoUrl)],
    ['Backstage', link(input.backstageUrl, input.backstageUrl)],
  ];
  return `<table><tbody>${rows
    .map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`)
    .join('')}</tbody></table>`;
}

/**
 * Converts a record to Confluence storage format with an allowlist renderer built on the markdown tree (CONF-RND-1).
 * It emits only the `status`, `info`, `toc`, `code` and (when asked) `drawio` macros (CONF-RND-3), and every text node
 * is XML-escaped (CONF-RND-2).
 */
export function renderStorage(input: RenderInput): string {
  const tree = processor.parse(input.markdown) as Root;
  const banner = info(
    `The source of truth for this decision is git. Edit it there: changes made here are overwritten the next time it is published. ${link(
      input.backstageUrl,
      'Open in Backstage',
    )}`,
  );
  const notice = input.banner ? info(escapeXml(input.banner)) : '';
  return [
    metadataTable(input),
    banner,
    notice,
    macro('toc', {}),
    new Renderer(input).render(tree),
  ].join('');
}
