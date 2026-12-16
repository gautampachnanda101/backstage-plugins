import type { Config } from '@backstage/config';
import { InputError } from '@backstage/errors';
import type { DiagramType } from '@gpachnanda/plugin-decision-records-common';
import {
  LIMITS,
  type DiagramRenderer,
} from '@gpachnanda/plugin-decision-records-node';

/** The path Kroki serves each diagram type at. Kroki marks draw.io (`diagramsnet`) as experimental. */
const KROKI: Partial<Record<DiagramType, string>> = {
  mermaid: 'mermaid',
  plantuml: 'plantuml',
  c4plantuml: 'c4plantuml',
  graphviz: 'graphviz',
  d2: 'd2',
  structurizr: 'structurizr',
  bpmn: 'bpmn',
  excalidraw: 'excalidraw',
  ditaa: 'ditaa',
  nomnoml: 'nomnoml',
  vega: 'vega',
  vegalite: 'vegalite',
  wavedrom: 'wavedrom',
  drawio: 'diagramsnet',
};

/** Hosts that would receive diagram source from outside the organisation (BE-RMOD-3). */
const PUBLIC_HOSTS = ['kroki.io', 'plantuml.com', 'diagrams.net'];

const isPublic = (host: string) =>
  PUBLIC_HOSTS.some(h => host === h || host.endsWith(`.${h}`));

function trimSlashes(value: string): string {
  let end = value.length;
  while (value[end - 1] === '/') end--;
  return value.slice(0, end);
}

async function post(
  url: string,
  source: string,
  signal: AbortSignal,
): Promise<Buffer> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'text/plain' },
    body: source,
    signal,
    redirect: 'error',
  });
  if (!response.ok) throw new Error(`the renderer answered ${response.status}`);
  const chunks: Uint8Array[] = [];
  let size = 0;
  // read as it arrives, so an oversize answer is dropped before it is all held (BE-RMOD-4)
  const reader = (response.body as ReadableStream<Uint8Array>).getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > LIMITS.diagramOutputBytes) {
      // not awaited: the connection is closed whenever the server notices
      void reader.cancel();
      throw new Error('the rendered image is too large');
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

const KINDS: Record<string, (base: string) => DiagramRenderer> = {
  kroki: base => ({
    id: 'kroki',
    supports: type => type in KROKI,
    render: (type, source, format, signal) =>
      post(`${base}/${KROKI[type]}/${format}`, source, signal),
  }),
  plantuml: base => ({
    id: 'plantuml',
    supports: type => type === 'plantuml' || type === 'c4plantuml',
    render: (_type, source, format, signal) =>
      post(`${base}/${format}`, source, signal),
  }),
};

/** The renderers listed in `decisionRecords.diagrams.renderers`, leaving out refused public hosts. */
export function renderersFromConfig(
  config: Config,
  logger: { warn(message: string): void },
): DiagramRenderer[] {
  const diagrams = config.getOptionalConfig('decisionRecords.diagrams');
  const allowPublic =
    diagrams?.getOptionalBoolean('allowPublicRenderer') === true;
  return (diagrams?.getOptionalConfigArray('renderers') ?? []).flatMap(c => {
    const id = c.getString('id');
    if (!Object.hasOwn(KINDS, id))
      throw new InputError(
        'decisionRecords.diagrams.renderers[].id must be kroki or plantuml',
      );
    const url = new URL(c.getString('url'));
    if (url.protocol !== 'http:' && url.protocol !== 'https:')
      throw new InputError(
        'decisionRecords.diagrams.renderers[].url must be an http or https address',
      );
    if (!allowPublic && isPublic(url.hostname)) {
      logger.warn(
        `The ${id} renderer at ${url.hostname} is public, so it is not used: diagram source would leave your network. Set decisionRecords.diagrams.allowPublicRenderer to use it.`,
      );
      return [];
    }
    return [KINDS[id](trimSlashes(url.href))];
  });
}
