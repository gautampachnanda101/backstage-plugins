import { ConfigReader } from '@backstage/config';
import { setupServer } from 'msw/node';
import { delay, http, HttpResponse } from 'msw';
import { renderersFromConfig } from './renderers';

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const build = (diagrams: Record<string, unknown>) => {
  const warn = jest.fn();
  const renderers = renderersFromConfig(
    new ConfigReader({ decisionRecords: { diagrams: diagrams as never } }),
    { warn },
  );
  return { renderers, warn };
};
const signal = () => AbortSignal.timeout(2000);

describe('diagram renderers', () => {
  it('T-BE-RMOD-1 posts the source as plain text to Kroki and to a PlantUML server', async () => {
    const seen: string[] = [];
    server.use(
      http.post('http://kroki:8000/*', async ({ request }) => {
        seen.push(
          `${request.url} ${request.headers.get(
            'content-type',
          )} ${await request.text()}`,
        );
        return new HttpResponse('img');
      }),
      http.post('http://puml:8080/*', ({ request }) => {
        seen.push(request.url);
        return new HttpResponse('img');
      }),
    );
    const {
      renderers: [kroki, puml],
    } = build({
      renderers: [
        { id: 'kroki', url: 'http://kroki:8000/' },
        { id: 'plantuml', url: 'http://puml:8080/plantuml' },
      ],
    });
    expect(
      (await kroki.render('mermaid', 'graph TD', 'png', signal())).toString(),
    ).toBe('img');
    await kroki.render('drawio', '<mxfile/>', 'svg', signal());
    await puml.render('c4plantuml', 'x', 'png', signal());
    expect(seen).toEqual([
      'http://kroki:8000/mermaid/png text/plain graph TD',
      'http://kroki:8000/diagramsnet/svg text/plain <mxfile/>',
      'http://puml:8080/plantuml/png',
    ]);
    expect(kroki.supports('mermaid')).toBe(true);
    expect(kroki.supports('image')).toBe(false);
    expect(kroki.supports('likec4')).toBe(false);
    expect(puml.supports('plantuml')).toBe(true);
    expect(puml.supports('mermaid')).toBe(false);
  });

  it('T-BE-RMOD-2 refuses a public host and says so, unless it is allowed', () => {
    const list = [
      { id: 'kroki', url: 'https://kroki.io' },
      { id: 'plantuml', url: 'https://www.plantuml.com/plantuml' },
      { id: 'kroki', url: 'https://convert.diagrams.net' },
    ];
    const refused = build({ renderers: list });
    expect(refused.renderers).toEqual([]);
    expect(refused.warn).toHaveBeenCalledTimes(3);
    expect(
      build({ renderers: list, allowPublicRenderer: true }).renderers,
    ).toHaveLength(3);
  });

  it('refuses a renderer it does not know and a url that is not http', () => {
    expect(() =>
      build({ renderers: [{ id: 'other', url: 'http://x' }] }),
    ).toThrow('kroki or plantuml');
    expect(() =>
      build({ renderers: [{ id: 'kroki', url: 'file:///x' }] }),
    ).toThrow('http');
    expect(build({}).renderers).toEqual([]);
  });

  it('T-BE-RMOD-3 stops at the size limit, on a timeout and on an error answer', async () => {
    server.use(
      http.post('http://kroki:8000/mermaid/png', () =>
        HttpResponse.arrayBuffer(new ArrayBuffer(5_242_881)),
      ),
      http.post(
        'http://kroki:8000/d2/png',
        () => new HttpResponse('no png', { status: 400 }),
      ),
      http.post('http://kroki:8000/dot/png', () => new HttpResponse(null)),
      http.post('http://kroki:8000/graphviz/png', async () => {
        await delay(500);
        return new HttpResponse('late');
      }),
    );
    const {
      renderers: [kroki],
    } = build({ renderers: [{ id: 'kroki', url: 'http://kroki:8000' }] });
    await expect(kroki.render('mermaid', 'x', 'png', signal())).rejects.toThrow(
      'too large',
    );
    await expect(kroki.render('d2', 'x', 'png', signal())).rejects.toThrow(
      '400',
    );
    await expect(
      kroki.render('graphviz', 'x', 'png', AbortSignal.timeout(20)),
    ).rejects.toThrow(/abort|timeout/i);
  });
});
