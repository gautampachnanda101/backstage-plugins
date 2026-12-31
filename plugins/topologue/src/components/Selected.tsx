/*
 * Copyright 2026 The Backstage Authors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { parseEntityRef } from '@backstage/catalog-model';
import { useApi, useRouteRef } from '@backstage/core-plugin-api';
import { entityRouteRef } from '@backstage/plugin-catalog-react';
import { Link } from 'react-router-dom';
import { topologueApiRef } from '../api/TopologueClient';
import { link } from './link';
import { useAsync } from './useAsync';

function EntityLink(props: { entityRef: string }) {
  const route = useRouteRef(entityRouteRef);
  const { kind, namespace, name } = parseEntityRef(props.entityRef);
  return (
    <Link style={link} to={route({ kind: kind.toLowerCase(), namespace, name })}>
      {name}
    </Link>
  );
}

/** The element a person picked: its path and, when the catalog has one, the entity that carries it (TOPO-UI-5). */
export function Selected(props: {
  workspace: string | undefined;
  path: string | undefined;
  hint: string;
}) {
  const api = useApi(topologueApiRef);
  const found = useAsync(
    // a failed lookup is the same as nothing found: the path is still shown
    () =>
      props.path
        ? api.entityForPath(props.workspace, props.path).catch(() => undefined)
        : Promise.resolve(undefined),
    [api, props.workspace, props.path],
  );
  if (!props.path) return <p>{props.hint}</p>;
  return (
    <section aria-label="Selected element">
      <p>
        Selected: <code>{props.path}</code>
      </p>
      {!found.loading &&
        (found.value ? (
          <p>
            Catalog entity: <EntityLink entityRef={found.value} />
          </p>
        ) : (
          <p>No catalog entity carries this path.</p>
        ))}
    </section>
  );
}
