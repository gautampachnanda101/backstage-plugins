import { z } from 'zod';
import type { Section } from './ast';
import { asString, pick } from './frontmatter';

const CODE = /^[A-Z][A-Z0-9_]*$/;
/** Patterns are written by administrators but run over repository text, so both are bounded. */
const MAX_PATTERN = 200;
const MAX_TEXT = 5_000;

function patternProblem(p: string): string | undefined {
  if (p.length > MAX_PATTERN)
    return `a pattern is at most ${MAX_PATTERN} characters`;
  try {
    RegExp(p);
  } catch {
    return 'the pattern is not a valid regular expression';
  }
  // a group that repeats, followed by another repeat, is the classic way to make a pattern take forever
  if (/\([^)]*[+*][^)]*\)[+*{]/.test(p))
    return 'the pattern repeats a repeated group, which can be very slow; simplify it';
  return undefined;
}

const pattern = z
  .string()
  .min(1)
  .superRefine((p, ctx) => {
    const problem = patternProblem(p);
    if (problem) ctx.addIssue({ code: 'custom', message: problem });
  });

const base = { code: z.string().regex(CODE) };

/** A check a template makes on every record that uses it. Findings take the rule's code. @public */
export type TemplateRule =
  | { code: string; check: 'frontmatter-required'; field: string }
  | {
      code: string;
      check: 'frontmatter-matches';
      field: string;
      pattern: string;
    }
  | { code: string; check: 'section-min-items'; section: string; min: number }
  | { code: string; check: 'section-matches'; section: string; pattern: string }
  | { code: string; check: 'title-max-length'; max: number };

/** @public */
export const ruleSchema: z.ZodType<TemplateRule> = z.discriminatedUnion(
  'check',
  [
    z
      .object({
        ...base,
        check: z.literal('frontmatter-required'),
        field: z.string().min(1),
      })
      .strict(),
    z
      .object({
        ...base,
        check: z.literal('frontmatter-matches'),
        field: z.string().min(1),
        pattern,
      })
      .strict(),
    z
      .object({
        ...base,
        check: z.literal('section-min-items'),
        section: z.string().min(1),
        min: z.number().int().min(1).max(100),
      })
      .strict(),
    z
      .object({
        ...base,
        check: z.literal('section-matches'),
        section: z.string().min(1),
        pattern,
      })
      .strict(),
    z
      .object({
        ...base,
        check: z.literal('title-max-length'),
        max: z.number().int().min(1).max(500),
      })
      .strict(),
  ],
) as z.ZodType<TemplateRule>;

/** What a rule looks at. */
interface RuleContext {
  fm: Record<string, unknown>;
  title: string;
  sections: Section[];
}

const sectionNamed = (c: RuleContext, name: string) =>
  c.sections.find(s => s.heading.toLowerCase() === name.toLowerCase());

const countItems = (s: Section) =>
  s.nodes.reduce(
    (n, node) => n + (node.type === 'list' ? node.children.length : 0),
    0,
  );

type RuleOf<K extends TemplateRule['check']> = Extract<
  TemplateRule,
  { check: K }
>;

function frontmatterRequired(
  rule: RuleOf<'frontmatter-required'>,
  c: RuleContext,
): string | undefined {
  const v = pick(c.fm, rule.field);
  const filled = Array.isArray(v) ? v.length > 0 : asString(v) !== undefined;
  return filled
    ? undefined
    : `the frontmatter field "${rule.field}" is required`;
}

function frontmatterMatches(
  rule: RuleOf<'frontmatter-matches'>,
  c: RuleContext,
): string | undefined {
  const v = asString(pick(c.fm, rule.field));
  return v === undefined || new RegExp(rule.pattern).test(v.slice(0, MAX_TEXT))
    ? undefined
    : `the frontmatter field "${rule.field}" does not match ${rule.pattern}`;
}

function sectionMinItems(
  rule: RuleOf<'section-min-items'>,
  c: RuleContext,
): string | undefined {
  const s = sectionNamed(c, rule.section);
  if (!s) return `the section "${rule.section}" is missing`;
  return countItems(s) >= rule.min
    ? undefined
    : `the section "${rule.section}" needs at least ${rule.min} list items`;
}

function sectionMatches(
  rule: RuleOf<'section-matches'>,
  c: RuleContext,
): string | undefined {
  const s = sectionNamed(c, rule.section);
  if (!s) return `the section "${rule.section}" is missing`;
  return new RegExp(rule.pattern).test(s.text.slice(0, MAX_TEXT))
    ? undefined
    : `the section "${rule.section}" does not match ${rule.pattern}`;
}

function titleMaxLength(
  rule: RuleOf<'title-max-length'>,
  c: RuleContext,
): string | undefined {
  return c.title.length <= rule.max
    ? undefined
    : `the title is longer than ${rule.max} characters`;
}

/** Runs one rule; returns what is wrong, or undefined when the record passes. */
export function evaluateRule(
  rule: TemplateRule,
  c: RuleContext,
): string | undefined {
  switch (rule.check) {
    case 'frontmatter-required':
      return frontmatterRequired(rule, c);
    case 'frontmatter-matches':
      return frontmatterMatches(rule, c);
    case 'section-min-items':
      return sectionMinItems(rule, c);
    case 'section-matches':
      return sectionMatches(rule, c);
    default:
      return titleMaxLength(rule, c);
  }
}
