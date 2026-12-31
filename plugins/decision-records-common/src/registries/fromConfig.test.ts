import { LifecycleRegistry } from '../lifecycle';
import { TemplateRegistry } from '../templates';
import { applyTemplateLifecycles, registriesFromConfig } from './fromConfig';

const arb = {
  id: 'acme-arb',
  kind: 'ADR',
  title: 'Architecture Review Board',
  initial: 'proposed',
  statuses: [
    { id: 'proposed', label: 'Proposed', category: 'open' },
    {
      id: 'ratified',
      label: 'Ratified',
      category: 'accepted',
      synonyms: ['approved by arb'],
    },
  ],
};
const template = {
  id: 'acme-adr',
  kind: 'ADR',
  title: 'Acme ADR',
  description: 'Our ADR',
  sections: [{ heading: 'Decision', required: true }],
  skeleton: '# {{title}}\n\n## Decision\n',
  statusFrom: 'frontmatter',
};

describe('registriesFromConfig', () => {
  it('T-COM-REG-1 gives the built-in lifecycles and templates when nothing is configured', () => {
    const { lifecycles, templates } = registriesFromConfig({});
    expect(lifecycles.defaultFor('ADR').id).toBe('adr-default');
    expect(templates.get('madr-4-full')).toBeDefined();
  });

  it('T-COM-REG-2 adds configured lifecycles and templates, marking templates as custom', () => {
    const { lifecycles, templates } = registriesFromConfig({
      lifecycles: [arb],
      templates: [template],
    });
    expect(lifecycles.get('acme-arb')?.statuses).toHaveLength(2);
    expect(templates.get('acme-adr')?.source).toBe('custom');
  });

  it('T-COM-REG-3 makes a configured lifecycle the default for a kind', () => {
    const { lifecycles } = registriesFromConfig({
      lifecycles: [arb],
      defaults: { lifecycles: { ADR: 'acme-arb' } },
    });
    expect(lifecycles.defaultFor('ADR').id).toBe('acme-arb');
    expect(lifecycles.defaultFor('RFC').id).toBe('rfc-default');
  });

  it('T-COM-REG-4 rejects a bad lifecycle, a bad template, a duplicate id and an unknown default', () => {
    expect(() => registriesFromConfig({ lifecycles: [{ id: 'x' }] })).toThrow(
      /lifecycle "x"/,
    );
    expect(() => registriesFromConfig({ templates: [{ id: 'y' }] })).toThrow(
      /template "y"/,
    );
    expect(() =>
      registriesFromConfig({ lifecycles: [{ ...arb, id: 'adr-default' }] }),
    ).toThrow(/already registered/);
    expect(() =>
      registriesFromConfig({ defaults: { lifecycles: { ADR: 'nope' } } }),
    ).toThrow(/nope/);
    expect(() =>
      registriesFromConfig({ defaults: { templates: { RFC: 'nope' } } }),
    ).toThrow(/Template "nope"/);
  });

  it('T-COM-REG-5 checks that a default template exists and is for the right kind', () => {
    const ok = registriesFromConfig({
      templates: [template],
      defaults: { templates: { ADR: 'acme-adr' } },
    });
    expect(ok.defaultTemplates.ADR).toBe('acme-adr');
    expect(ok.defaultTemplates.RFC).toBeUndefined();
    expect(() =>
      registriesFromConfig({ defaults: { templates: { RFC: 'madr-4-full' } } }),
    ).toThrow(/not an RFC template/);
  });

  it('T-COM-REG-6 gives a template another lifecycle from configuration, for either kind', () => {
    const { templates } = registriesFromConfig({
      lifecycles: [arb],
      defaults: {
        templateLifecycles: { 'gareth-morgan': 'acme-arb', nygard: 'acme-arb' },
      },
    });
    expect(templates.get('gareth-morgan')?.defaultLifecycle).toBe('acme-arb');
    expect(templates.get('nygard')?.defaultLifecycle).toBe('acme-arb');
    expect(templates.get('edgex')?.defaultLifecycle).toBe('edgex');
    const none = registriesFromConfig({});
    expect(none.templates.get('gareth-morgan')?.defaultLifecycle).toBe(
      'gareth-morgan',
    );
  });

  it('T-COM-REG-6 stops at a template or lifecycle that is not registered, or a lifecycle of the other kind', () => {
    const bad = (templateLifecycles: Record<string, string>) =>
      registriesFromConfig({
        lifecycles: [arb],
        defaults: { templateLifecycles },
      });
    expect(() => bad({ nope: 'acme-arb' })).toThrow(
      /Template "nope" is not registered/,
    );
    expect(() => bad({ nygard: 'nope' })).toThrow(
      /Lifecycle "nope" is not registered/,
    );
    expect(() => bad({ 'rfc-rust': 'acme-arb' })).toThrow(
      /is an ADR lifecycle, and "rfc-rust" is an RFC template/,
    );
  });

  it('T-COM-REG-6 applies a map of template lifecycles to the registries it is given, and nothing for an empty map', () => {
    const lifecycles = new LifecycleRegistry();
    lifecycles.register(arb as never);
    const templates = new TemplateRegistry();
    applyTemplateLifecycles(templates, lifecycles, {});
    expect(templates.get('nygard')?.defaultLifecycle).toBeUndefined();
    applyTemplateLifecycles(templates, lifecycles, { nygard: 'acme-arb' });
    expect(templates.get('nygard')?.defaultLifecycle).toBe('acme-arb');
  });
});
