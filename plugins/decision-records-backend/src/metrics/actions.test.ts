import { ActionCatalogue, DEFAULT_ACTIONS, actionsFromConfig } from './actions';

describe('ActionCatalogue', () => {
  it('T-MET-CMP-3 gives a built-in label and a detail that names what is wrong, with the link', () => {
    const a = new ActionCatalogue().action(
      'MISSING_REQUIRED_SECTION',
      '"Consequences" and "Options"',
      'https://github.com/acme/r/blob/main/a.md',
    );
    expect(a).toEqual({
      code: 'MISSING_REQUIRED_SECTION',
      label: 'Add the missing sections',
      detail:
        'Add "Consequences" and "Options" and describe each in a sentence or more.',
      link: 'https://github.com/acme/r/blob/main/a.md',
    });
  });

  it('T-MET-CMP-3 lets configuration replace the label, the detail or both, and keeps the rest', () => {
    const c = new ActionCatalogue({
      NO_STATUS: { label: 'Pick a status' },
      ORPHAN: { label: 'Connect it', detail: 'Link it to {what}.' },
    });
    expect(c.action('NO_STATUS', 'x', 'l')).toMatchObject({
      label: 'Pick a status',
      detail: expect.stringContaining('status'),
    });
    expect(c.action('ORPHAN', 'an RFC', 'l')).toMatchObject({
      label: 'Connect it',
      detail: 'Link it to an RFC.',
    });
  });

  it('T-MET-CMP-3 falls back to a generic action for a code it does not know, and omits a missing link', () => {
    const a = new ActionCatalogue().action('SOMETHING_NEW', 'it is odd');
    expect(a).toEqual({
      code: 'SOMETHING_NEW',
      label: 'Fix this finding',
      detail: 'it is odd',
    });
  });

  it('T-MET-SLA-4 has the review actions for the SLA states', () => {
    const c = new ActionCatalogue();
    expect(c.action('SLA_AT_RISK', '40 hours').label).toBe('Ask for a review');
    expect(c.action('SLA_BREACHED', '60 hours').label).toBe('Ask for a review');
  });
});

describe('DEFAULT_ACTIONS', () => {
  it('T-MET-CMP-3 covers the blocking findings and the four named in the spec, each with a label and a detail', () => {
    for (const code of [
      'MISSING_REQUIRED_SECTION',
      'NO_STATUS',
      'UNKNOWN_STATUS',
      'NO_TITLE',
      'NO_NUMBER',
      'SLA_AT_RISK',
      'SLA_BREACHED',
      'ORPHAN',
      'BROKEN_LINK',
    ]) {
      const a = (
        DEFAULT_ACTIONS as Record<string, { label: string; detail: string }>
      )[code];
      expect(a.label.length).toBeGreaterThan(0);
      expect(a.detail.length).toBeGreaterThan(0);
    }
  });
});

describe('actionsFromConfig', () => {
  it('T-MET-CMP-3 accepts labels and details, and rejects anything else naming the key', () => {
    expect(actionsFromConfig(undefined)).toEqual({});
    expect(actionsFromConfig({ NO_STATUS: { label: 'x' } })).toEqual({
      NO_STATUS: { label: 'x' },
    });
    expect(() => actionsFromConfig({ NO_STATUS: { label: 5 } })).toThrow(
      /metrics\.actions/,
    );
    expect(() => actionsFromConfig('nope')).toThrow(/metrics\.actions/);
  });
});
