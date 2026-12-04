/*
 * Chooses how the demo serves TechDocs, so `yarn dev` works on a machine with no extra tools.
 *   local     mkdocs is installed          (pip install mkdocs-techdocs-core)
 *   docker    Docker is running            (the techdocs image builds the docs)
 *   prebuilt  neither; serve the committed HTML in examples/techdocs-site
 * An explicit choice (env TECHDOCS_MODE or --techdocs=<mode>) always wins.
 */
export const MODES = ['local', 'docker', 'prebuilt'];

export function chooseMode({ requested, has }) {
  if (requested) {
    if (!MODES.includes(requested)) {
      throw new Error(
        `Unknown TechDocs mode "${requested}". Use one of: ${MODES.join(
          ', ',
        )}.`,
      );
    }
    return requested;
  }
  if (has('mkdocs')) return 'local';
  if (has('docker')) return 'docker';
  return 'prebuilt';
}

export function requestedMode(argv, env) {
  const arg = argv.find(a => a.startsWith('--techdocs='));
  return arg ? arg.slice('--techdocs='.length) : env.TECHDOCS_MODE || undefined;
}
