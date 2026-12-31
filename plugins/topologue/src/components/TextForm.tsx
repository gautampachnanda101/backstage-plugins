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

import { useApi } from '@backstage/core-plugin-api';
import { describeSvg, sanitiseSvg } from '@gpachnanda/plugin-topologue-common';
import { topologueApiRef, type EntityName } from '../api/TopologueClient';
import { control } from './link';
import { Notice } from './Notice';
import { useAsync } from './useAsync';

/** What the picture says in words: its boxes and the lines between them (TOPO-TEXT-1, CNV-A11Y-9). */
export function TextForm(props: {
  entity: EntityName;
  file: string;
  /** a picture in hand: its words are read from it, not asked of the backend */
  svg?: string;
  /** the entity for each element path, so that the list says which elements are in the catalog (TOPO-UI-7) */
  entities?: Record<string, string>;
  onPick(path: string, label: string): void;
}) {
  const api = useApi(topologueApiRef);
  const loaded = useAsync(
    () =>
      props.svg === undefined
        ? api.text(props.entity, props.file)
        : Promise.resolve(describeSvg(sanitiseSvg(props.svg))),
    [
      api,
      props.entity.namespace,
      props.entity.kind,
      props.entity.name,
      props.file,
      props.svg,
    ],
  );
  if (loaded.error) return <Notice alert>{loaded.error.message}</Notice>;
  if (!loaded.value) return <p role="status">Loading…</p>;
  const { title, description, elements, connections } = loaded.value;
  return (
    <div>
      {title && <p>{title}</p>}
      {description && <p>{description}</p>}
      <h4>Elements</h4>
      {elements.length ? (
        <ul aria-label="Elements">
          {elements.map(e => (
            <li key={e.path}>
              {e.label} (<code>{e.path}</code>),{' '}
              {props.entities?.[e.path] ? 'in the catalog' : 'diagram only'}{' '}
              <button
                type="button"
                style={control}
                onClick={() => props.onPick(e.path, e.label)}
              >
                Select {e.label}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p>No elements.</p>
      )}
      <h4>Connections</h4>
      {connections.length ? (
        <ul aria-label="Connections">
          {connections.map((c, i) => (
            <li key={i}>
              {c.from} to {c.to}: <span>{c.label}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p>No connections.</p>
      )}
    </div>
  );
}
