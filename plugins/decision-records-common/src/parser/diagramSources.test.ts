import { diagramSources, diagramTypeOfFence } from './diagramSources';

describe('diagram sources', () => {
  it('T-COM-PARSE-16 gives each inline diagram its source, and each file diagram none, in document order', () => {
    const md = [
      '```puml',
      'A -> B',
      '```',
      '',
      '![flow](./flow.drawio.svg)',
      '',
      '@startuml',
      'B -> C',
      '@enduml',
      '',
      '```sh',
      'ls',
      '```',
    ].join('\n');
    expect(
      diagramSources(md).map(d => [d.ref.type, d.ref.source, d.source]),
    ).toEqual([
      ['plantuml', 'inline', 'A -> B'],
      ['drawio', 'path', undefined],
      ['plantuml', 'inline', '@startuml\nB -> C\n@enduml'],
    ]);
  });

  it('T-COM-PARSE-17 names the diagram type of a fence by its language and source', () => {
    expect(diagramTypeOfFence('DOT', 'digraph {}')).toBe('graphviz');
    expect(diagramTypeOfFence('puml', '!include <C4/C4_Context>')).toBe(
      'c4plantuml',
    );
    expect(diagramTypeOfFence('sh', 'ls')).toBeUndefined();
    expect(diagramTypeOfFence('', 'ls')).toBeUndefined();
  });
});
