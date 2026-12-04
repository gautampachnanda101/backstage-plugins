import type { DiagramType } from '@backstage-community/plugin-decision-records-common';

/** Turns diagram source into an image on the server (tier 2, optional; ADR019). @public */
export interface DiagramRenderer {
  readonly id: string;
  supports(type: DiagramType): boolean;
  render(
    type: DiagramType,
    source: string,
    format: 'svg' | 'png',
    signal: AbortSignal,
  ): Promise<Buffer>;
}
