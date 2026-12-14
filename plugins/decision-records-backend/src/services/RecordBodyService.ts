import type { BackstageCredentials } from '@backstage/backend-plugin-api';
import type { Entity } from '@backstage/catalog-model';
import { InputError, NotFoundError } from '@backstage/errors';

const FRONTMATTER = /^---\r?\n[\s\S]*?\r?\n---\r?\n/;

export interface BodyCatalog {
  getEntityByRef(
    ref: { kind: string; namespace: string; name: string },
    options: { credentials: BackstageCredentials },
  ): Promise<Entity | undefined>;
}

/** Fetches the markdown of a record from git on demand, using the caller's catalog visibility (ADR004: git is the source of truth). */
export class RecordBodyService {
  constructor(
    private readonly catalog: BodyCatalog,
    private readonly read: (location: string) => Promise<string>,
  ) {}

  async get(
    credentials: BackstageCredentials,
    kind: string,
    namespace: string,
    name: string,
  ) {
    const upper = kind.toUpperCase();
    if (upper !== 'ADR' && upper !== 'RFC')
      throw new InputError('Only ADR or RFC records have a body');
    const entity = await this.catalog.getEntityByRef(
      { kind: upper, namespace, name },
      { credentials },
    );
    if (!entity)
      throw new NotFoundError(`${upper} ${namespace}/${name} not found`);
    const a = entity.metadata.annotations ?? {};
    const location = a['decisions.backstage.io/source-location'];
    if (!location)
      throw new NotFoundError(
        `${upper} ${namespace}/${name} has no source location`,
      );
    // only the file the catalog says manages the entity may be read (BE-API-5)
    if (a['backstage.io/managed-by-location'] !== location)
      throw new NotFoundError(
        `${upper} ${namespace}/${name} is not managed by the location it names`,
      );
    const text = await this.read(location);
    return {
      markdown: text.replace(FRONTMATTER, ''),
      viewUrl: a['backstage.io/view-url'],
      editUrl: a['backstage.io/edit-url'],
    };
  }
}
