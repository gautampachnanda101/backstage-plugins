import { failureCause } from '@gpachnanda/plugin-decision-records-node';
import {
  diagramSources,
  sanitizeSvg,
  type DiagramSource,
  type DiagramType,
  type PurifyLike,
} from '@gpachnanda/plugin-decision-records-common';
import {
  LIMITS,
  sha256Hex,
  type DiagramRenderer,
  type PublishableRecord,
} from '@gpachnanda/plugin-decision-records-node';
import createDOMPurify from 'dompurify';
import { JSDOM } from 'jsdom';
import type { AssetReader } from './assetReader';

type Diagram = PublishableRecord['diagrams'][number];

export interface DiagramServiceOptions {
  renderers: () => DiagramRenderer[];
  asset: AssetReader;
  logger: { warn(message: string): void };
  /** rendered images by the hash of what they were drawn from */
  cache?: {
    get(key: string): Promise<string | undefined>;
    set(key: string, value: string): Promise<void>;
  };
}

const RASTER = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
} as const;

const extensionOf = (path: string) =>
  path.slice(path.lastIndexOf('.')).toLowerCase();

let purifier: PurifyLike | undefined;
/** One jsdom window for the process (BE-DIA-2). */
function purify(): PurifyLike {
  purifier ??= createDOMPurify(
    new JSDOM('').window as unknown as Parameters<typeof createDOMPurify>[0],
  ) as unknown as PurifyLike;
  return purifier;
}

const clean = (svg: Buffer) =>
  Buffer.from(sanitizeSvg(svg.toString('utf8'), purify()).svg);

/** Turns the diagrams of a record into the images a publisher attaches (CONF-PUB-8). */
export class DiagramService {
  constructor(private readonly o: DiagramServiceOptions) {}

  /** One entry for every diagram, in order; one that cannot be drawn has no image, so its source is shown. */
  async build(
    markdown: string,
    location: string,
  ): Promise<PublishableRecord['diagrams']> {
    const out: PublishableRecord['diagrams'] = [];
    // one at a time: a renderer is a shared service
    for (const diagram of diagramSources(markdown)) {
      try {
        out.push(await this.image(diagram, location));
      } catch (e) {
        this.o.logger.warn(
          `A ${
            diagram.ref.type
          } diagram of ${location} has no image: ${failureCause(e)}`,
        );
        out.push({ ref: diagram.ref });
      }
    }
    return out;
  }

  private async image(
    { ref, source }: DiagramSource,
    location: string,
  ): Promise<Diagram> {
    if (source !== undefined) return this.draw(ref.type, source, { ref });
    const path = ref.path as string;
    const extension = extensionOf(path);
    const data = () => this.o.asset(location, path);
    if (extension === '.png') return { ref, png: await data() };
    if (extension === '.svg') return { ref, svg: clean(await data()) };
    const contentType = RASTER[extension as keyof typeof RASTER];
    if (contentType) return { ref, image: { data: await data(), contentType } };
    return this.draw(ref.type, (await data()).toString('utf8'), { ref });
  }

  private async draw(
    type: DiagramType,
    source: string,
    diagram: Diagram,
  ): Promise<Diagram> {
    const renderer = this.o.renderers().find(r => r.supports(type));
    if (!renderer) return diagram;
    if (Buffer.byteLength(source) > LIMITS.diagramSourceBytes)
      throw new Error('its source is too large');
    const drawnFrom = [renderer.id, type, source].join('\n');
    const key = `diagram-${sha256Hex(drawnFrom)}`;
    const cached = await this.o.cache?.get(key);
    if (cached) {
      const [format, base64] = cached.split(':');
      return { ...diagram, [format]: Buffer.from(base64, 'base64') };
    }
    const render = async (format: 'svg' | 'png') => {
      const data = await renderer.render(
        type,
        source,
        format,
        AbortSignal.timeout(LIMITS.renderTimeoutMs),
      );
      if (data.length > LIMITS.diagramOutputBytes)
        throw new Error('its image is too large');
      return data;
    };
    let format: 'svg' | 'png' = 'png';
    let data: Buffer;
    try {
      data = await render('png');
    } catch {
      format = 'svg';
      data = clean(await render('svg'));
    }
    await this.o.cache?.set(key, `${format}:${data.toString('base64')}`);
    return { ...diagram, [format]: data };
  }
}
