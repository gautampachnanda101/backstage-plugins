import type { Config } from 'dompurify';

const HREF_OK = /^(?:#|data:image\/(?:png|jpeg|gif))/i;

/**
 * The one SVG sanitising policy, shared by browser and server (ADR019 §3).
 * Documented as a frozen constant; each call passes DOMPurify a fresh copy because DOMPurify
 * mutates the arrays it is given.
 * @public
 */
const FORBID_TAGS = Object.freeze([
  'script',
  'foreignObject',
  'iframe',
  'embed',
  'object',
]);
const FORBID_ATTR = Object.freeze([
  'onload',
  'onclick',
  'onerror',
  'onmouseover',
  'onfocus',
  'onbegin',
  'onend',
  'onrepeat',
]);
// <use> is safe once href/xlink:href are limited to same-document fragments (hook below)
const ADD_TAGS = Object.freeze(['use']);

/** DOMPurify settings for SVG (COM-SVG-1). @public */
export const SVG_SANITIZE_CONFIG: Readonly<Config> = Object.freeze({
  USE_PROFILES: Object.freeze({ svg: true, svgFilters: true }),
  FORBID_TAGS: FORBID_TAGS as unknown as string[],
  FORBID_ATTR: FORBID_ATTR as unknown as string[],
  ADD_TAGS: ADD_TAGS as unknown as string[],
  ALLOW_DATA_ATTR: false,
}) as Readonly<Config>;

/** An element or attribute DOMPurify removed. @public */
export interface RemovedItem {
  element?: { nodeName: string };
  attribute?: unknown;
}

/** Minimal shape of a DOMPurify instance, so `common` stays isomorphic (COM-SVG-3). @public */
export interface PurifyLike {
  sanitize(dirty: string, config: Config): unknown;
  addHook(
    name: 'uponSanitizeAttribute',
    fn: (
      node: Element,
      data: { attrName: string; attrValue: string; keepAttr: boolean },
    ) => void,
  ): void;
  removed: ReadonlyArray<RemovedItem>;
}

const hooked = new WeakSet<object>();

function ensureHook(purify: PurifyLike): void {
  if (hooked.has(purify)) return;
  hooked.add(purify);
  purify.addHook('uponSanitizeAttribute', (_node, data) => {
    const name = data.attrName.toLowerCase();
    if (
      (name === 'href' || name === 'xlink:href') &&
      !HREF_OK.test(data.attrValue.trim())
    ) {
      data.keepAttr = false;
    }
  });
}

function freshConfig(): Config {
  return {
    ...SVG_SANITIZE_CONFIG,
    USE_PROFILES: { svg: true, svgFilters: true },
    FORBID_TAGS: [...FORBID_TAGS],
    FORBID_ATTR: [...FORBID_ATTR],
    ADD_TAGS: [...ADD_TAGS],
  };
}

/**
 * Sanitises an SVG string with the shared policy. The caller supplies the DOMPurify instance:
 * the browser passes `DOMPurify(window)`, the server passes `DOMPurify(new JSDOM('').window)`.
 * `removed` counts the elements and attributes that were dropped.
 * @public
 */
export function sanitizeSvg(
  svg: string,
  purify: PurifyLike,
): { svg: string; removed: number } {
  ensureHook(purify);
  const clean = String(purify.sanitize(svg, freshConfig()));
  // DOMPurify always reports its implicit <body> wrapper
  const removed = purify.removed.filter(
    r => r.element?.nodeName !== 'BODY',
  ).length;
  return { svg: clean, removed };
}
