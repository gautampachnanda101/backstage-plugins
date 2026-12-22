import { matchFileName } from '../naming/filePattern';
import { detectTags } from './autoTags';
import type { Link, Paragraph, Root } from 'mdast';
import type { DecisionKind } from '../kinds/constants';
import type { DiagramRef } from '../kinds/entityTypes';
import { Lifecycle, ResolvedStatus, resolveStatus } from '../lifecycle';
import type { TemplateRegistry } from '../templates/registry';
import {
  buildSections,
  linksIn,
  nodeText,
  parseMarkdown,
  textWithoutCode,
  walk,
  Section,
} from './ast';
import { computeCompleteness } from './completeness';
import { detectOtherKind, detectTemplate } from './detect';
import { resolveRules, type RulesConfig } from './policy';
import { evaluateRule } from './rules';
import { extractDiagrams } from './diagrams';
import { asString, asStringList, pick, readFrontmatter } from './frontmatter';
import {
  linkToPath,
  mentionsSupersede,
  normaliseRef,
  pushUnique,
} from './links';
import { normaliseHeading } from './headings';
import { basename } from './posix';

/** @public */
export type ParseWarningCode =
  | 'RECORD_TOO_LARGE'
  | 'NO_TITLE'
  | 'NO_STATUS'
  | 'UNKNOWN_STATUS'
  | 'NO_NUMBER'
  | 'NAME_MISMATCH'
  | 'UNKNOWN_TYPE'
  | 'BAD_FRONTMATTER'
  | 'UNKNOWN_TEMPLATE'
  | 'KIND_MISMATCH'
  | 'MISSING_REQUIRED_SECTION'
  | 'BAD_LINK'
  | 'DIAGRAM_NO_ALT'
  | 'TOO_MANY_DIAGRAMS';

/** @public */
export interface ParseWarning {
  /** A built-in code, or the code of a rule a template adds. */
  code: ParseWarningCode | (string & {});
  message: string;
  line?: number;
}

/** @public */
export interface ParseInput {
  content: string;
  path: string;
  kind: DecisionKind;
  lifecycle: Lifecycle;
  templateHint?: string;
  numbering?: 'sequential' | 'date' | 'none';
  registry: TemplateRegistry;
  /** The configured checks and record types (`decisionRecords.rules`); see resolveRules for how the levels combine. */
  policy?: RulesConfig;
}

/** @public */
export interface ParsedRecord {
  kind: DecisionKind;
  /** the record's category, such as `security`; set in the frontmatter or by its template */
  type?: string;
  title: string;
  number?: number;
  status: ResolvedStatus;
  statusSource: 'frontmatter' | 'section' | 'default';
  frontmatter: Record<string, unknown>;
  template: string;
  templateConfidence: number;
  completeness: number;
  sections: { heading: string; level: number; text: string }[];
  links: {
    supersedes: string[];
    supersededBy: string[];
    relatesTo: string[];
    decisionFor: string[];
    implementsRfc?: string;
  };
  diagrams: DiagramRef[];
  tags: string[];
  /** tags found from well-known IT terms in the title and body; separate from the author's own `tags` */
  detectedTags: string[];
  date?: string;
  reviewBy?: string;
  owner?: string;
  org?: string;
  id?: string;
  canonical?: string;
  deciders: string[];
  consulted: string[];
  informed: string[];
  /** the cryptographic algorithms the record chose */
  crypto: string[];
  bodyText: string;
  warnings: ParseWarning[];
}

const MAX_CONTENT = 1_048_576;
const MAX_BODY_TEXT = 100_000;
const STATUS_LINE = /^status\s*:\s*(.+)$/im;
const RELATED = new Set(['related', 'links', 'more information']);

function toList(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  return value === undefined ? [] : [value];
}

function humanise(path: string): string {
  const stem = basename(path)
    .replace(/\.[^.]+$/, '')
    .replace(/^\d+[-_]/, '')
    .replace(/[-_]+/g, ' ')
    .trim();
  return stem.charAt(0).toUpperCase() + stem.slice(1);
}

function stripPrefix(title: string): string {
  return title
    .replace(/^(?:ADR|RFC)[-\s]?\d+\s*[:.\-–—]\s*/i, '')
    .replace(/^\d{1,6}\.\s+/, '')
    .trim();
}

function numberFrom(
  fm: Record<string, unknown>,
  path: string,
  rawTitle: string,
  named?: { number?: number },
): number | undefined {
  const fromFm = asString(pick(fm, 'number'));
  if (fromFm && /^\d+$/.test(fromFm)) return parseInt(fromFm, 10);
  // a name that follows the template's pattern is the whole answer, including "no number"
  if (named) return named.number;
  const fromFile = /^(\d{1,6})[-_]/.exec(basename(path));
  if (fromFile) return parseInt(fromFile[1], 10);
  const fromTitle = /\b(?:ADR|RFC)[-\s]?(\d{1,6})\b/i.exec(rawTitle);
  return fromTitle ? parseInt(fromTitle[1], 10) : undefined;
}

function emptyRecord(
  input: ParseInput,
  warnings: ParseWarning[],
): ParsedRecord {
  return {
    kind: input.kind,
    title: humanise(input.path),
    status: resolveStatus(input.lifecycle, undefined),
    statusSource: 'default',
    frontmatter: {},
    template: 'unknown',
    templateConfidence: 0,
    completeness: 0,
    sections: [],
    links: { supersedes: [], supersededBy: [], relatesTo: [], decisionFor: [] },
    diagrams: [],
    tags: [],
    detectedTags: [],
    deciders: [],
    consulted: [],
    informed: [],
    crypto: [],
    bodyText: '',
    warnings,
  };
}

/** Finds the status raw text and the nodes it came from (COM-PARSE-8). */
function findStatus(
  fm: Record<string, unknown>,
  root: Root,
  sections: Section[],
  bodyStartLine: number,
): { raw?: string; source: ParsedRecord['statusSource']; links: Link[] } {
  const fromFm = pick(fm, 'status');
  if (fromFm !== undefined) {
    return { raw: String(fromFm), source: 'frontmatter', links: [] };
  }
  const sec = sections.find(s => normaliseHeading(s.heading) === 'status');
  if (sec) {
    const first = sec.ownNodes
      .map(nodeText)
      .join('\n')
      .split('\n')
      .find(l => l.trim());
    if (first) {
      return { raw: first, source: 'section', links: linksIn(sec.ownNodes) };
    }
  }
  for (const { node } of walk(root)) {
    if (node.type !== 'paragraph') continue;
    const line = node.position!.start.line; // parsed paragraphs always carry a position
    if (line - bodyStartLine >= 20) continue;
    const m = STATUS_LINE.exec(nodeText(node));
    if (m) {
      return {
        raw: m[1],
        source: 'section',
        links: linksIn([node as Paragraph]),
      };
    }
  }
  return { source: 'default', links: [] };
}

/**
 * Parses an ADR/RFC markdown file. Pure; content problems become warnings and never throw (COM-PARSE-1).
 * @public
 */
export function parseRecord(input: ParseInput): ParsedRecord {
  const { content, path, kind, lifecycle, registry } = input;
  const warnings: ParseWarning[] = [];
  if (content.length > MAX_CONTENT) {
    return emptyRecord(input, [
      { code: 'RECORD_TOO_LARGE', message: 'record exceeds 1 MB' },
    ]);
  }

  const root = parseMarkdown(content);
  const fmRes = readFrontmatter(root);
  const fm = fmRes.data;
  if (fmRes.bad)
    warnings.push({
      code: 'BAD_FRONTMATTER',
      message: 'frontmatter is not a valid YAML mapping',
    });

  const sections = buildSections(root);

  // title and number
  const fmTitle = asString(pick(fm, 'title'));
  const h1 = sections.find(s => s.depth === 1);
  const rawTitle = fmTitle ?? h1?.heading ?? '';
  let title = stripPrefix(rawTitle);
  if (!title) {
    title = humanise(path);
    warnings.push({
      code: 'NO_TITLE',
      message: 'no title in frontmatter or H1',
    });
  }
  // status
  const found = findStatus(fm, root, sections, fmRes.bodyStartLine);
  const status = resolveStatus(lifecycle, found.raw);
  if (found.raw === undefined) {
    warnings.push({
      code: 'NO_STATUS',
      message: 'no status found; using the lifecycle initial status',
    });
  } else if (!status.matched) {
    warnings.push({
      code: 'UNKNOWN_STATUS',
      message: `unknown status "${found.raw.slice(0, 60)}"`,
    });
  }

  // links
  const links: ParsedRecord['links'] = {
    supersedes: [],
    supersededBy: [],
    relatesTo: [],
    decisionFor: [],
  };
  const addFm = (value: unknown, target: string[]) => {
    const list = toList(value);
    for (const v of list) {
      const ref = normaliseRef(v, path);
      if (ref) pushUnique(target, ref);
      else
        warnings.push({
          code: 'BAD_LINK',
          message: `invalid reference ${JSON.stringify(v)}`,
        });
    }
  };
  addFm(pick(fm, 'supersedes'), links.supersedes);
  addFm(pick(fm, 'superseded-by', 'supersededBy'), links.supersededBy);
  addFm(pick(fm, 'relates-to', 'relatesTo'), links.relatesTo);
  addFm(pick(fm, 'decision-for', 'decisionFor'), links.decisionFor);
  const impl = pick(fm, 'implements-rfc', 'implementsRfc');
  if (impl !== undefined) {
    const ref = normaliseRef(impl, path);
    if (ref) links.implementsRfc = ref;
    else
      warnings.push({
        code: 'BAD_LINK',
        message: `invalid reference ${JSON.stringify(impl)}`,
      });
  }
  if (status.category === 'superseded') {
    for (const l of found.links) {
      const ref = linkToPath(l.url, path);
      if (ref) pushUnique(links.supersededBy, ref);
    }
  }
  for (const sec of sections) {
    const name = normaliseHeading(sec.heading);
    const isStatus = name === 'status' && status.category !== 'superseded';
    if (!isStatus && !RELATED.has(name)) continue;
    for (const l of linksIn(sec.nodes)) {
      const ref = linkToPath(l.url, path);
      if (!ref) continue;
      pushUnique(
        mentionsSupersede(l, content) ? links.supersedes : links.relatesTo,
        ref,
      );
    }
  }

  // diagrams
  const extracted = extractDiagrams(root);
  if (extracted.total > 50)
    warnings.push({
      code: 'TOO_MANY_DIAGRAMS',
      message: `${extracted.total} diagrams found; keeping 50`,
    });
  for (const d of extracted.diagrams) {
    if (!d.alt)
      warnings.push({
        code: 'DIAGRAM_NO_ALT',
        message: `${d.type} diagram has no alt text or caption`,
      });
  }

  // body text for search
  const labels = extracted.diagrams.flatMap(d => d.labels ?? []);
  const bodyText = [...root.children.map(textWithoutCode), ...labels]
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_BODY_TEXT);

  // template and completeness
  const detection = detectTemplate({
    kind,
    registry,
    headings: sections.map(s => s.heading),
    bodyText,
    frontmatterTemplate: asString(pick(fm, 'template')),
    templateHint: input.templateHint,
  });
  const templateDef = registry.get(detection.id);
  // an H1 that is only a section name of the template ("Summary") says nothing; the file name does
  if (
    fmTitle === undefined &&
    h1 !== undefined &&
    normaliseHeading(title) === normaliseHeading(h1.heading) &&
    templateDef?.sections.some(s =>
      [s.heading, ...(s.aliases ?? [])].some(
        n => normaliseHeading(n) === normaliseHeading(title),
      ),
    )
  )
    title = humanise(path);
  if (!templateDef) {
    warnings.push({ code: 'UNKNOWN_TEMPLATE', message: 'no template matched' });
    const other = detectOtherKind({
      kind,
      registry,
      headings: sections.map(s => s.heading),
      bodyText,
    });
    if (other)
      warnings.push({
        code: 'KIND_MISMATCH',
        message: `filed as an ${kind}, but its layout is that of the ${other.kind} template "${other.id}"`,
      });
  }

  // number and file name: the template's naming pattern when it has one (COM-PARSE-7)
  const pattern = templateDef?.naming?.pattern;
  const named = pattern ? matchFileName(pattern, basename(path)) : undefined;
  if (pattern && !named)
    warnings.push({
      code: 'NAME_MISMATCH',
      message: `the file name "${basename(
        path,
      )}" does not follow the pattern ${pattern}`,
    });
  const number = numberFrom(fm, path, rawTitle, named);
  // a pattern with a date and no number numbers nothing, and that is what it asks for
  const numberless = named !== undefined && !/\{number/.test(pattern!);
  if (number === undefined && input.numbering !== 'none' && !numberless) {
    warnings.push({ code: 'NO_NUMBER', message: 'no record number found' });
  }
  const completeness = computeCompleteness(
    templateDef,
    sections,
    bodyText.toLowerCase(),
  );
  // the record's type, and the checks that apply to its kind, type and template
  const rawType = asString(pick(fm, 'type')) ?? templateDef?.defaultType;
  const type = rawType?.toLowerCase();
  const typesOfKind = Object.entries(input.policy?.types ?? {}).filter(
    ([, t]) => t.kind === kind,
  );
  if (type && typesOfKind.length && !typesOfKind.some(([id]) => id === type))
    warnings.push({
      code: 'UNKNOWN_TYPE',
      message: `"${type}" is not a configured type for ${kind}; use one of ${typesOfKind
        .map(([id]) => id)
        .join(', ')}`,
    });
  const applied = resolveRules(input.policy, {
    kind,
    type,
    template: templateDef,
  });
  const ruleContext = { fm, title, sections };
  for (const rule of applied.rules) {
    const problem = evaluateRule(rule, ruleContext);
    if (problem) warnings.push({ code: rule.code, message: problem });
  }
  for (const m of completeness.missing) {
    warnings.push({
      code: 'MISSING_REQUIRED_SECTION',
      message: `required section "${m}" is missing or too short`,
    });
  }

  return {
    kind,
    type,
    title,
    number,
    status,
    statusSource: found.source,
    frontmatter: fm,
    template: detection.id,
    templateConfidence: detection.confidence,
    completeness: completeness.value,
    sections: sections.map(s => ({
      heading: s.heading,
      level: s.depth,
      text: s.text,
    })),
    links,
    diagrams: extracted.diagrams,
    tags: asStringList(pick(fm, 'tags')).map(t => t.toLowerCase()),
    detectedTags: detectTags(title, bodyText),
    date: asString(pick(fm, 'date')),
    reviewBy: asString(pick(fm, 'review-by', 'reviewBy')),
    owner: asString(pick(fm, 'owner')),
    org: asString(pick(fm, 'org')),
    id: asString(pick(fm, 'id')),
    canonical: asString(pick(fm, 'canonical')),
    deciders: asStringList(pick(fm, 'decision-makers', 'deciders')),
    consulted: asStringList(pick(fm, 'consulted')),
    informed: asStringList(pick(fm, 'informed')),
    crypto: asStringList(pick(fm, 'crypto')),
    bodyText,
    warnings: warnings.filter(w => !applied.disabled.has(w.code)),
  };
}
