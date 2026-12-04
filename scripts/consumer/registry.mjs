/*
 * The throw-away npm registry (Verdaccio) that the consumer test and the image build publish our packages to.
 * `run(cmd, args, env)` is the caller's runner, which throws when a command fails.
 */
export const REGISTRY = 'http://localhost:4873';

/** Publishes every non-private workspace package to the registry, which must already be running. */
export async function publishToRegistry(run) {
  // Verdaccio gives a token to whoever signs up. It only lives as long as the container.
  const signup = await fetch(`${REGISTRY}/-/user/org.couchdb.user:consumer`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      name: 'consumer',
      password: 'consumer-test-only',
      email: 'consumer@example.invalid',
    }),
  });
  const { token } = await signup.json();
  if (!token) throw new Error('the throw-away registry gave no token');

  run(
    'node',
    [
      '.yarn/releases/yarn-4.19.0.cjs',
      'workspaces',
      'foreach',
      '--all',
      '--no-private',
      'npm',
      'publish',
      '--tolerate-republish',
    ],
    {
      YARN_NPM_REGISTRY_SERVER: REGISTRY,
      YARN_NPM_PUBLISH_REGISTRY: REGISTRY,
      YARN_NPM_AUTH_TOKEN: token,
      YARN_UNSAFE_HTTP_WHITELIST: 'localhost',
    },
  );
}
