/*
 * Copyright 2026 The Backstage Authors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/** What a picture says in words: its title, its description, the boxes in it and the lines between them (TOPO-TEXT-1). @public */
export interface SvgText {
  title: string;
  description: string;
  elements: { id?: string; path: string; label: string }[];
  connections: { from: string; to: string; label: string }[];
}

type Token =
  | { type: 'text'; value: string }
  | { type: 'end'; name: string }
  | {
      type: 'start';
      name: string;
      attrs: { name: string; value: string }[];
      selfClosing: boolean;
    };

const SVG_NS = 'http://www.w3.org/2000/svg';
const XLINK_NS = 'http://www.w3.org/1999/xlink';

/** The elements a picture may hold. Anything else is dropped with what is inside it. */
const ELEMENTS = new Set(
  [
    'svg',
    'g',
    'defs',
    'symbol',
    'use',
    'path',
    'rect',
    'circle',
    'ellipse',
    'line',
    'polyline',
    'polygon',
    'text',
    'tspan',
    'textpath',
    'title',
    'desc',
    'style',
    'marker',
    'lineargradient',
    'radialgradient',
    'stop',
    'clippath',
    'mask',
    'pattern',
    'image',
  ].map(name => name.toLowerCase()),
);

const NAMED: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  tab: '\t',
  newline: '\n',
  colon: ':',
};

/** Reads character references, so a value is checked as the browser would read it. An unknown one stays as written. */
function decode(value: string): string {
  return value.replace(
    /&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi,
    (whole, ref: string) => {
      if (ref[0] === '#') {
        const code =
          ref[1].toLowerCase() === 'x'
            ? parseInt(ref.slice(2), 16)
            : parseInt(ref.slice(1), 10);
        return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
      }
      return NAMED[ref.toLowerCase()] ?? whole;
    },
  );
}

const escapeText = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeAttr = (value: string): string =>
  escapeText(value).replace(/"/g, '&quot;');

/** Splits a document into tokens, leaving out comments, processing instructions and the doctype. `undefined` when it breaks off. */
function tokenise(input: string): Token[] | undefined {
  const tokens: Token[] = [];
  let i = 0;
  while (i < input.length) {
    if (input.charAt(i) !== '<') {
      const next = input.indexOf('<', i);
      const end = next < 0 ? input.length : next;
      tokens.push({ type: 'text', value: input.slice(i, end) });
      i = end;
    } else if (input.startsWith('<!--', i)) {
      const end = input.indexOf('-->', i + 4);
      if (end < 0) return undefined;
      i = end + 3;
    } else if (input.startsWith('<![CDATA[', i)) {
      const end = input.indexOf(']]>', i + 9);
      if (end < 0) return undefined;
      tokens.push({ type: 'text', value: escapeText(input.slice(i + 9, end)) });
      i = end + 3;
    } else if (input.startsWith('<?', i)) {
      const end = input.indexOf('?>', i + 2);
      if (end < 0) return undefined;
      i = end + 2;
    } else if (input.startsWith('<!', i)) {
      const open = input.indexOf('[', i);
      const close = input.indexOf('>', i);
      const end =
        open >= 0 && (close < 0 || open < close)
          ? input.indexOf(']>', open) + 1
          : close;
      if (end <= 0) return undefined;
      i = end + 1;
    } else if (input.charAt(i + 1) === '/') {
      const end = input.indexOf('>', i);
      if (end < 0) return undefined;
      tokens.push({ type: 'end', name: input.slice(i + 2, end).trim() });
      i = end + 1;
    } else if (/[A-Za-z_]/.test(input.charAt(i + 1))) {
      const tag = /^[^\s/>]+/.exec(input.slice(i + 1))![0];
      const attrs: { name: string; value: string }[] = [];
      i += 1 + tag.length;
      for (;;) {
        while (/\s/.test(input.charAt(i))) i++;
        if (i >= input.length) return undefined;
        if (input.charAt(i) === '>' || input.startsWith('/>', i)) break;
        const name = /^[^\s=/>]+/.exec(input.slice(i))?.[0];
        if (name === undefined) {
          i++;
          continue;
        }
        i += name.length;
        while (/\s/.test(input.charAt(i))) i++;
        let value = '';
        if (input.charAt(i) === '=') {
          i++;
          while (/\s/.test(input.charAt(i))) i++;
          const quote = input.charAt(i);
          if (quote === '"' || quote === "'") {
            const end = input.indexOf(quote, i + 1);
            if (end < 0) return undefined;
            value = input.slice(i + 1, end);
            i = end + 1;
          } else {
            value = /^[^\s>]*/.exec(input.slice(i))![0];
            i += value.length;
          }
        }
        attrs.push({ name, value });
      }
      const selfClosing = input.charAt(i) === '/';
      i += selfClosing ? 2 : 1;
      tokens.push({ type: 'start', name: tag, attrs, selfClosing });
    } else {
      tokens.push({ type: 'text', value: '<' });
      i++;
    }
  }
  return tokens;
}

/** A value with its whitespace and control characters taken out, in lower case, so `jav&#9;ascript:` is seen for what it is. */
const squash = (value: string): string =>
  // eslint-disable-next-line no-control-regex
  value.replace(/[\s\u0000-\u001f]/g, '').toLowerCase();

/** Whether a value could fetch something from outside the document, or run something. */
function fetches(value: string): boolean {
  const flat = squash(value);
  return (
    /url\((?!['"]?#)/.test(flat) ||
    /javascript:|expression\(|@import|-moz-binding|behavior:|vbscript:/.test(
      flat,
    )
  );
}

const INLINE_IMAGE = /^data:image\/(png|jpeg|jpg|gif|webp)[;,]/;

/** The attributes of one element that may stay, with their values as plain text. */
function keepAttrs(tag: string, attrs: { name: string; value: string }[]) {
  const kept: { name: string; value: string }[] = [];
  for (const { name, value: raw } of attrs) {
    const lower = name.toLowerCase();
    const value = decode(raw);
    if (!/^[A-Za-z_][\w:.-]*$/.test(name) || lower.startsWith('on')) continue;
    if (lower === 'xmlns' || lower.startsWith('xmlns:')) {
      if (value !== (lower === 'xmlns' ? SVG_NS : XLINK_NS)) continue;
    } else if (lower === 'href' || lower === 'xlink:href') {
      const flat = squash(value);
      const inline = tag === 'image' && INLINE_IMAGE.test(flat);
      if (!flat.startsWith('#') && !inline) continue;
    } else if (fetches(value)) continue;
    kept.push({ name, value });
  }
  return kept;
}

/**
 * Makes a picture safe to put in a page (TOPO-FILE-3). It keeps only the elements and attributes a Topologue picture
 * uses, drops anything that runs code or fetches from outside, and writes the result again from what it read, so what
 * comes out is well formed whatever came in. Gives an empty string when the text is not a picture.
 * @public
 */
export function sanitiseSvg(input: string): string {
  const tokens = tokenise(input);
  if (!tokens) return '';
  const out: string[] = [];
  const open: { name: string; at: number }[] = [];
  let pending = false; // the last start tag is still open: `<g` with no `>` yet
  let skip = 0;
  let rooted = false;
  let finished = false;
  let style: string[] | undefined;

  const close = () => {
    if (pending) out.push('>');
    pending = false;
  };
  for (const token of tokens) {
    if (finished) break;
    if (skip > 0) {
      if (token.type === 'start' && !token.selfClosing) skip++;
      else if (token.type === 'end') skip--;
      continue;
    }
    if (token.type === 'text') {
      if (open.length === 0) continue;
      if (style) style.push(token.value);
      else {
        close();
        out.push(escapeText(decode(token.value)));
      }
      continue;
    }
    if (token.type === 'start') {
      const tag = token.name.toLowerCase();
      if (!ELEMENTS.has(tag) || (!rooted && tag !== 'svg')) {
        if (!rooted) return '';
        if (!token.selfClosing) skip = 1;
        continue;
      }
      const attrs = keepAttrs(tag, token.attrs);
      if (tag === 'image' && !attrs.some(a => /href$/i.test(a.name))) {
        if (!token.selfClosing) skip = 1;
        continue;
      }
      rooted = true;
      close();
      out.push(
        `<${token.name}${attrs
          .map(a => ` ${a.name}="${escapeAttr(a.value)}"`)
          .join('')}`,
      );
      pending = true;
      if (token.selfClosing) {
        close();
        out[out.length - 1] = out[out.length - 1].replace(/>$/, '/>');
        if (open.length === 0) finished = true;
      } else {
        open.push({ name: token.name, at: out.length - 1 });
        if (tag === 'style') style = [];
      }
      continue;
    }
    // an end tag closes the nearest open element of that name, and what is open inside it; one that matches none is ignored
    const at = open
      .map(n => n.name.toLowerCase())
      .lastIndexOf(token.name.toLowerCase());
    if (at < 0) continue;
    while (open.length > at) {
      const { name, at: start } = open.pop()!;
      if (name.toLowerCase() === 'style' && style) {
        const css = style.join('');
        style = undefined;
        if (fetches(css)) {
          // drop the whole element: take back its start tag
          out.length = start;
          pending = false;
          continue;
        }
        close();
        out.push(escapeText(css));
      }
      if (pending) {
        out[out.length - 1] += '/>';
        pending = false;
      } else out.push(`</${name}>`);
    }
    if (open.length === 0) finished = true;
  }
  while (open.length) {
    const { name } = open.pop()!;
    if (pending) {
      out[out.length - 1] += '/>';
      pending = false;
    } else out.push(`</${name}>`);
  }
  return rooted ? out.join('') : '';
}

/** The words of a picture: what `sanitiseSvg` leaves of it, read as a title, a description, boxes and lines. @public */
export function describeSvg(input: string): SvgText {
  const result: SvgText = {
    title: '',
    description: '',
    elements: [],
    connections: [],
  };
  const tokens = tokenise(sanitiseSvg(input))!;
  type Frame = { name: string; target?: { label: string } };
  const stack: Frame[] = [];
  const edges: { from: string; to: string; target: { label: string } }[] = [];
  const paths = new Map<string, string>();
  let text: { into: (value: string) => void; value: string } | undefined;
  for (const token of tokens) {
    if (token.type === 'text') {
      if (text) text.value += decode(token.value);
    } else if (token.type === 'start') {
      const attr = (name: string) =>
        token.attrs.find(a => a.name === name)?.value;
      const tag = token.name.toLowerCase();
      const frame: Frame = { name: tag };
      const owner = [...stack].reverse().find(f => f.target && !f.target.label);
      if ((tag === 'title' || tag === 'desc') && stack.length === 1) {
        const field = tag === 'title' ? 'title' : 'description';
        text = { into: v => (result[field] = v), value: '' };
      } else if (tag === 'title' && owner?.target) {
        const target = owner.target;
        text = { into: v => (target.label = v), value: '' };
      }
      if (tag === 'g' && attr('data-path') !== undefined) {
        const element = {
          id: attr('data-id'),
          path: decode(attr('data-path')!),
          label: '',
        };
        if (element.id === undefined) delete element.id;
        result.elements.push(element);
        if (element.id !== undefined) paths.set(element.id, element.path);
        frame.target = element;
      } else if (
        tag === 'g' &&
        attr('data-from') !== undefined &&
        attr('data-to') !== undefined
      ) {
        const target = { label: '' };
        edges.push({ from: attr('data-from')!, to: attr('data-to')!, target });
        frame.target = target;
      }
      if (!token.selfClosing) stack.push(frame);
    } else {
      const frame = stack.pop();
      if (text && frame && (frame.name === 'title' || frame.name === 'desc')) {
        text.into(text.value.trim());
        text = undefined;
      }
    }
  }
  result.connections = edges.map(e => ({
    from: paths.get(e.from) ?? e.from,
    to: paths.get(e.to) ?? e.to,
    label: e.target.label,
  }));
  return result;
}
