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
import { useEntity } from '@backstage/plugin-catalog-react';
import type { DiagramUnavailableReason } from '@gpachnanda/plugin-topologue-common';
import { topologueApiRef } from '../api/TopologueClient';
import { link } from './link';
import { Notice } from './Notice';
import { PictureView } from './PictureView';
import { useAsync } from './useAsync';

/** Why there is no picture, and what to do about it (TOPO-CAT-6). */
const UNAVAILABLE: Record<DiagramUnavailableReason, string> = {
  'not-installed':
    'The package @gpachnanda/topologue is not installed where the backend runs, so the picture cannot be drawn. Install it there, or save the text below and run topo export on it.',
  failed:
    'Topologue could not draw this picture. The text below is still correct: save it and run topo check on it.',
  rejected:
    'Topologue did not accept the text below. Its reasons are listed under Warnings from Topologue.',
};

/** A System or a Domain of the catalog, drawn with Topologue (SPEC-13 §9). */
export function CatalogDiagramTab() {
  const api = useApi(topologueApiRef);
  const { entity } = useEntity();
  const name = {
    kind: entity.kind.toLowerCase(),
    namespace: entity.metadata.namespace ?? 'default',
    name: entity.metadata.name,
  };
  const loaded = useAsync(
    () => api.diagram(name),
    [api, name.kind, name.namespace, name.name],
  );

  if (loaded.error) return <Notice alert>{loaded.error.message}</Notice>;
  if (!loaded.value) return <p role="status">Loading…</p>;
  const { text, svg, problems, leftOut, reason } = loaded.value;
  return (
    <>
      <h3>Catalog diagram</h3>
      {leftOut > 0 && (
        <Notice label="Not everything is drawn">
          {leftOut} {leftOut === 1 ? 'entity is' : 'entities are'} left out,
          because the picture holds at most as many as topologue.maxEntities
          allows.
        </Notice>
      )}
      {svg ? (
        <PictureView entity={name} svg={svg} workspace={undefined} />
      ) : (
        <Notice label="No picture">
          {reason ? UNAVAILABLE[reason] : 'There is nothing to draw.'}
        </Notice>
      )}
      {problems.length > 0 && (
        <ul aria-label="Warnings from Topologue">
          {problems.map(p => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      <h4>The text of this diagram</h4>
      <p>
        <a
          style={link}
          download={`catalog-${name.name}.topo`}
          href={`data:text/plain;charset=utf-8,${encodeURIComponent(text)}`}
        >
          Download the .topo text
        </a>
      </p>
      <pre
        aria-label="Topologue text"
        // the text can be long: it scrolls, so the keyboard must reach it
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
        style={{ overflow: 'auto', maxHeight: '40vh' }}
      >
        {text}
      </pre>
    </>
  );
}
