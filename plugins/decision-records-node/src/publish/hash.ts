import { sha256Hex } from '../hashing';
import type { PublishableRecord } from './types';

/**
 * The hash that says whether a record changed since it was last published (NODE-PUB-1):
 * `sha256(markdown + sorted diagram hashes + JSON of {title, status.id, tags, owner, deciders})`.
 * A diagram counts by its image (the png when there is one, otherwise the svg), so the hash does not move when the
 * diagrams are listed in a different order. Where the record belongs and the publisher's `layout` are included, so
 * that a page is moved when either changes. Who can read it and its status label are left out.
 * @public
 */
export function publishContentHash(
  r: Omit<PublishableRecord, 'contentHash'>,
  layout = '',
): string {
  const diagrams = r.diagrams
    .map(d => sha256Hex(d.png ?? d.svg ?? d.image?.data ?? ''))
    .sort((a, b) => a.localeCompare(b));
  const meta = JSON.stringify({
    title: r.title,
    link: r.backstageUrl,
    status: r.status.id,
    tags: r.tags,
    owner: r.owner,
    deciders: r.deciders,
    place: [r.location, r.unit, r.orgPath, layout],
  });
  return sha256Hex(r.markdown + diagrams.join('') + meta);
}
