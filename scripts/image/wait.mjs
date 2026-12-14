/*
 * The demo image is built from the packages as they are on npm (TST-IMG-12), straight after they are published.
 * npmjs.com and the mirror that the builder installs from (registry.yarnpkg.com) can each take a minute or two to
 * serve a new version, so the build first waits until both do (TST-IMG-20).
 */
const REGISTRIES = ['https://registry.npmjs.org', 'https://registry.yarnpkg.com'];
const INTERVAL_MS = 10_000;
const TIMEOUT_MS = 10 * 60_000;

/** Where each registry serves the tarball of a version. */
export const tarballUrls = ({ name, version }) =>
  REGISTRIES.map(
    registry =>
      `${registry}/${name}/-/${name.split('/')[1]}-${version}.tgz`,
  );

const headStatus = async url => (await fetch(url, { method: 'HEAD' })).status;

/**
 * Waits until every registry serves the version, polling every ten seconds, and throws naming the version and the
 * registries that did not when `timeoutMs` has passed. A request that fails counts as not served yet.
 */
export async function waitForVersion(
  pkg,
  {
    head = headStatus,
    sleep = ms => new Promise(done => setTimeout(done, ms)),
    now = Date.now,
    timeoutMs = TIMEOUT_MS,
  } = {},
) {
  const start = now();
  for (;;) {
    const missing = [];
    for (const url of tarballUrls(pkg)) {
      const status = await head(url).catch(() => 0);
      if (status !== 200) missing.push(`${url} (${status})`);
    }
    if (missing.length === 0) return;
    if (now() - start >= timeoutMs)
      throw new Error(
        `${pkg.name}@${pkg.version} is not served yet after ${timeoutMs / 1000} s: ${missing.join(', ')}`,
      );
    console.log(
      `Waiting for ${pkg.name}@${pkg.version} on ${missing.length} registr${missing.length === 1 ? 'y' : 'ies'} ...`,
    );
    await sleep(INTERVAL_MS);
  }
}
