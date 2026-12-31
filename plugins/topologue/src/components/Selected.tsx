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
import { useRouteRef } from '@backstage/core-plugin-api';
import { entityRouteRef } from '@backstage/plugin-catalog-react';
import { Link } from 'react-router-dom';
import { link } from './link';

function EntityLink(props: { entityRef: string }) {
  const route = useRouteRef(entityRouteRef);
  const { kind, namespace, name } = parseEntityRef(props.entityRef);
  return (
    <Link
      style={link}
      to={route({ kind: kind.toLowerCase(), namespace, name })}
    >
      {name}
    </Link>
  );
}

/** The element a person picked: its path and, when the catalog has one, the entity that carries it (TOPO-UI-5). */
export function Selected(props: {
  path: string | undefined;
  /** the name the picture gives the element; the path stands in when there is none */
  label?: string;
  /** the entity for each element path; not known yet while it loads (TOPO-UI-7) */
  entities: Record<string, string> | undefined;
  hint: string;
}) {
  const { path, entities } = props;
  const name = props.label || path;
  const entity = path && entities ? entities[path] : undefined;
  return (
    <section aria-label="Selected element" aria-live="polite">
      {!path && <p>{props.hint}</p>}
      {path && (
        <p>
          Selected: {name} (<code>{path}</code>)
        </p>
      )}
      {path && entity && (
        <p>
          In the catalog: <EntityLink entityRef={entity} />
        </p>
      )}
      {path && entities && !entity && (
        <p>
          Not in the software catalog: this element appears only in the diagram.
          To link it, give a catalog entity the annotations{' '}
          <code>topologue.dev/workspace</code> and{' '}
          <code>topologue.dev/path: {path}</code>.
        </p>
      )}
    </section>
  );
}
