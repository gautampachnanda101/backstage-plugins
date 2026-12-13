/*
 * Sets the page of the demo image on Docker Hub (TST-IMG-12): a short description and the README as the long one.
 * Docker Hub does not read them from the image, so the release job sends them after the push. The token goes only
 * into the sign-in request, never into a message, and a failure is reported without it.
 */
const HUB = 'https://hub.docker.com/v2';

async function must(res, what) {
  if (!res.ok) {
    throw new Error(`Docker Hub refused ${what} (${res.status})`);
  }
  return res;
}

/** Signs in with an access token, then patches the repository's descriptions. */
export async function describeHub(
  fetchFn,
  { username, token, repo, short, full },
) {
  const login = await must(
    await fetchFn(`${HUB}/users/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username, password: token }),
    }),
    'the sign-in',
  );
  const { token: jwt } = await login.json();
  await must(
    await fetchFn(`${HUB}/repositories/${repo}/`, {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        authorization: `JWT ${jwt}`,
      },
      body: JSON.stringify({ description: short, full_description: full }),
    }),
    'the description',
  );
}
