/** Path of an entity page in the catalog plugin's default mount point. */
export function entityPath(ref: string): string {
  const m = /^([^:]+):([^/]+)\/(.+)$/.exec(ref);
  return m ? `/catalog/${m[2]}/${m[1].toLowerCase()}/${m[3]}` : '/catalog';
}
