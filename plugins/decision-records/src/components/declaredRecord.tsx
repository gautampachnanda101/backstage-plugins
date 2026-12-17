import type { Entity } from '@backstage/catalog-model';
import { Notice, SafeLink, webUrl } from './ui';

/**
 * The file of a record that is declared in the catalog, or nothing for a record read from its file. The backend
 * reads only the file the catalog says manages an entity (BE-API-5), so asking for this one's text would be refused.
 */
export function declaredFile(entity: Entity): string | undefined {
  const a = entity.metadata.annotations ?? {};
  const source = a['decisions.backstage.io/source-location'];
  if (!source || a['backstage.io/managed-by-location'] === source)
    return undefined;
  return a['backstage.io/view-url'] ?? source.replace(/^url:/, '');
}

/** Says why there is no text, and links to the file when its address is a web address. */
export function DeclaredNotice({ file }: Readonly<{ file: string }>) {
  return (
    <Notice kind="info">
      This record is declared in the catalog, not read from its file, so its
      text is not shown here.
      {webUrl(file) && (
        <>
          {' '}
          <SafeLink href={file}>Open the file</SafeLink>
        </>
      )}
    </Notice>
  );
}
