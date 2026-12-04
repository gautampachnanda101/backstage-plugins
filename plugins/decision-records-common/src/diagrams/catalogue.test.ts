import { DIAGRAM_TYPES } from '../kinds/entityTypes';
import { DIAGRAM_RENDERERS, rendererFor } from './catalogue';

describe('diagram renderer catalogue', () => {
  it('T-COM-DIA-1 every DiagramType has exactly one entry', () => {
    for (const t of DIAGRAM_TYPES) {
      expect(DIAGRAM_RENDERERS.filter(r => r.type === t)).toHaveLength(1);
    }
    expect(DIAGRAM_RENDERERS).toHaveLength(DIAGRAM_TYPES.length);
  });

  it('T-COM-DIA-1 matches the ADR019 table', () => {
    const t = (type: string) => rendererFor(type as any);
    expect(t('mermaid')).toMatchObject({
      tier: 'client',
      library: 'mermaid',
      nodeCapable: false,
    });
    expect(t('plantuml')).toMatchObject({
      tier: 'client',
      library: '@plantuml/core',
    });
    expect(t('c4plantuml')).toMatchObject({
      tier: 'client',
      library: '@plantuml/core',
    });
    expect(t('likec4')).toMatchObject({ tier: 'client' });
    expect(t('graphviz')).toMatchObject({
      tier: 'client',
      library: '@viz-js/viz',
      nodeCapable: true,
    });
    expect(t('nomnoml')).toMatchObject({ tier: 'client', nodeCapable: true });
    expect(t('vega')).toMatchObject({ tier: 'client', nodeCapable: true });
    expect(t('vegalite')).toMatchObject({ tier: 'client', nodeCapable: true });
    expect(t('wavedrom')).toMatchObject({ tier: 'client', nodeCapable: false });
    expect(t('structurizr')).toMatchObject({ tier: 'client-experimental' });
    expect(t('image')).toMatchObject({ tier: 'repo', nodeCapable: true });
    expect(t('d2')).toMatchObject({
      tier: 'client-license-gated',
      license: 'MPL-2.0',
    });
    expect(t('bpmn')).toMatchObject({ tier: 'client-license-gated' });
    expect(t('ditaa')).toMatchObject({ tier: 'server' });
  });

  it('T-COM-DIA-1 raw drawio and excalidraw files are client-rendered while exported ones are repo images', () => {
    expect(rendererFor('drawio', 'a.drawio.svg').tier).toBe('repo');
    expect(rendererFor('drawio', 'a.drawio.png').tier).toBe('repo');
    expect(rendererFor('drawio', 'a.drawio').tier).toBe('client-experimental');
    expect(rendererFor('drawio').tier).toBe('client-experimental');
    expect(rendererFor('excalidraw', 'a.excalidraw.svg').tier).toBe('repo');
    expect(rendererFor('excalidraw', 'a.excalidraw').tier).toBe('client');
  });
});
