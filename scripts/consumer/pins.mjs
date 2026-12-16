import { releaseVersion } from '../lib/args.mjs';

/**
 * The app's package.json with every `@backstage/cli*` package held at the version in the release manifest
 * (TST-REL-16). The CLI is split into modules with `^` ranges, so a newer Backstage release can otherwise put
 * modules into an app that its CLI cannot load.
 */
export function pinCli(app, manifest) {
  const pins = manifest.packages
    .filter(p => p.name.startsWith('@backstage/cli'))
    .map(p => [p.name, releaseVersion(p.version)]);
  return {
    ...app,
    resolutions: { ...app.resolutions, ...Object.fromEntries(pins) },
  };
}
