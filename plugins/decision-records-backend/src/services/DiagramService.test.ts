import { DiagramService, type DiagramServiceOptions } from './DiagramService';

const location = 'https://github.com/a/b/blob/main/docs/x.md';
const svg = (inner: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg">${inner}</svg>`;

function setup(over: Partial<DiagramServiceOptions> = {}) {
  const files: Record<string, string> = {
    'a.png': 'png-bytes',
    'b.JPG': 'jpg-bytes',
    'c.svg': svg('<script>alert(1)</script><rect/>'),
    'd.drawio.svg': svg('<rect/>'),
    'e.puml': '@startuml\nA -> B\n@enduml',
    'f.gif': 'gif',
    'g.webp': 'webp',
  };
  const render = jest.fn(
    async (_type: string, source: string, format: 'svg' | 'png') =>
      Buffer.from(`${format}:${source}`),
  );
  const warn = jest.fn();
  const service = new DiagramService({
    renderers: () => [
      { id: 'r', supports: t => t !== 'd2' && t !== 'bpmn', render },
    ],
    asset: async (_l, path) => {
      if (!(path in files)) throw new Error(`File not found: ${path}`);
      return Buffer.from(files[path]);
    },
    logger: { warn },
    ...over,
  });
  return { service, render, warn };
}

describe('DiagramService', () => {
  it('T-BE-DIA-8 takes repository images as they are, and sanitises SVG', async () => {
    const { service, render } = setup();
    const out = await service.build(
      '![a](a.png) ![b](b.JPG) ![c](c.svg) ![d](d.drawio.svg) ![f](f.gif) ![g](g.webp)',
      location,
    );
    expect(out[0].png?.toString()).toBe('png-bytes');
    expect(out[1].image?.contentType).toBe('image/jpeg');
    expect(out[2].svg?.toString()).toContain('<rect');
    expect(out[2].svg?.toString()).not.toContain('script');
    expect(out[3].svg?.toString()).toContain('<rect');
    expect(out[4].image?.contentType).toBe('image/gif');
    expect(out[5].image?.contentType).toBe('image/webp');
    expect(render).not.toHaveBeenCalled();
  });

  it('T-BE-DIA-9 draws inline diagrams and diagram files with a renderer, as png', async () => {
    const { service, render } = setup();
    const out = await service.build(
      '```mermaid\ngraph TD\n```\n\n![seq](e.puml)',
      location,
    );
    expect(out[0].png?.toString()).toBe('png:graph TD');
    expect(out[1].png?.toString()).toBe('png:@startuml\nA -> B\n@enduml');
    expect(render.mock.calls[0].slice(0, 3)).toEqual([
      'mermaid',
      'graph TD',
      'png',
    ]);
  });

  it('T-BE-DIA-9 falls back to a sanitised svg when a renderer has no png', async () => {
    const { service } = setup({
      renderers: () => [
        {
          id: 'svg-only',
          supports: () => true,
          render: async (_t, _s, format) => {
            if (format === 'png') throw new Error('no png');
            return Buffer.from(svg('<script/><circle r="1"/>'));
          },
        },
      ],
    });
    const [d] = await service.build('```d2\na -> b\n```', location);
    expect(d.png).toBeUndefined();
    expect(d.svg?.toString()).toContain('<circle');
    expect(d.svg?.toString()).not.toContain('script');
  });

  it('T-BE-DIA-10 leaves a diagram without an image when nothing can draw it, and says why', async () => {
    const { service, warn, render } = setup();
    render.mockRejectedValue(new Error('renderer down'));
    const out = await service.build(
      [
        '```d2\nx\n```',
        '```mermaid\ny\n```',
        '![gone](gone.png)',
        `\`\`\`mermaid\n${'z'.repeat(262_145)}\n\`\`\``,
      ].join('\n\n'),
      location,
    );
    expect(out.map(d => Object.keys(d))).toEqual([
      ['ref'],
      ['ref'],
      ['ref'],
      ['ref'],
    ]);
    expect(warn).toHaveBeenCalledTimes(3);
  });

  it('refuses a rendered image over the output limit', async () => {
    const { service, render } = setup();
    render.mockResolvedValue(Buffer.alloc(5_242_881));
    const [d] = await service.build('```mermaid\ny\n```', location);
    expect(d).toEqual({ ref: expect.anything() });
  });

  it('draws the same source once while it stays in the cache', async () => {
    const store = new Map<string, string>();
    const { service, render } = setup({
      cache: {
        get: async key => store.get(key),
        set: async (key, value) => {
          store.set(key, value);
        },
      },
    });
    const md = '```mermaid\ny\n```';
    const first = await service.build(md, location);
    const second = await service.build(md, location);
    expect(second[0].png).toEqual(first[0].png);
    expect(render).toHaveBeenCalledTimes(1);
  });
});
