import { normaliseHeading } from './headings';

describe('normaliseHeading (COM-PARSE-38)', () => {
  it('T-COM-PARSE-38 lower-cases, trims and drops a trailing colon', () => {
    expect(normaliseHeading('  Decision Outcome: ')).toBe('decision outcome');
  });

  it.each([
    ['1. Context', 'context'],
    ['2) Considered Options', 'considered options'],
    ['2.1. Types', 'types'],
    ['3.2.1 Mime of .mjs files', 'mime of .mjs files'],
  ])('T-COM-PARSE-38 drops the number in front of %j', (raw, want) => {
    expect(normaliseHeading(raw)).toBe(want);
  });

  it.each([
    ['📝 Context and Problem Statement', 'context and problem statement'],
    ['⚖️ Considered Options', 'considered options'],
    ['👨‍👩‍👧 Decision', 'decision'],
  ])('T-COM-PARSE-38 drops the emoji in front of %j', (raw, want) => {
    expect(normaliseHeading(raw)).toBe(want);
  });

  it('T-COM-PARSE-38 drops a number and an emoji in either order', () => {
    expect(normaliseHeading('📝 1. Context')).toBe('context');
    expect(normaliseHeading('1. 📝 Context')).toBe('context');
  });

  it('T-COM-PARSE-38 keeps digits that are part of the name and text after the name', () => {
    expect(normaliseHeading('2024 plan')).toBe('2024 plan');
    expect(normaliseHeading('Options (v2)')).toBe('options (v2)');
    expect(normaliseHeading('2024')).toBe('2024');
  });

  it('T-COM-PARSE-38 keeps a heading that is only a number or an emoji', () => {
    expect(normaliseHeading('1.')).toBe('1.');
    expect(normaliseHeading('📝')).toBe('');
  });
});
