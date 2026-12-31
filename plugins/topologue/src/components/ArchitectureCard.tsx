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

import { useApi, useRouteRef } from '@backstage/core-plugin-api';
import { useEntity, entityRouteRef } from '@backstage/plugin-catalog-react';
import { sanitiseSvg } from '@gpachnanda/plugin-topologue-common';
import { Link } from 'react-router-dom';
import { topologueApiRef } from '../api/TopologueClient';
import { link } from './link';
import { Notice } from './Notice';
import { REASONS } from './reasons';
import { stateWords } from './stateWords';
import { useAsync } from './useAsync';

/** Makes a picture shrink to the width it is given, so that a wide one is not cut off (it keeps its viewBox). */
const fit = (box: HTMLDivElement | null) => {
  const drawing = box?.querySelector('svg');
  if (!drawing) return;
  drawing.removeAttribute('width');
  drawing.removeAttribute('height');
  drawing.setAttribute('style', 'display:block;width:100%;height:auto');
};

const viewName = (file: string) => file.replace(/\.svg$/, '');

/** The first picture of an entity's architecture, on its overview, with a link to the tab (SPEC-13 §8). */
export function ArchitectureCard() {
  const api = useApi(topologueApiRef);
  const route = useRouteRef(entityRouteRef);
  const { entity } = useEntity();
  const name = {
    kind: entity.kind.toLowerCase(),
    namespace: entity.metadata.namespace ?? 'default',
    name: entity.metadata.name,
  };
  const loaded = useAsync(async () => {
    const summary = await api.summary(name);
    const pictures = (summary.files ?? []).filter(f => f.path.endsWith('.svg'));
    const first = pictures[0];
    return {
      summary,
      count: pictures.length,
      title: first && viewName(first.path),
      svg: first ? await api.picture(name, first.path) : undefined,
    };
  }, [api, name.kind, name.namespace, name.name]);

  if (loaded.error) return <Notice alert>{loaded.error.message}</Notice>;
  if (!loaded.value) return <p role="status">Loading…</p>;
  const { summary, count, title, svg } = loaded.value;
  if (summary.state !== 'ok') return <Notice>{REASONS[summary.state]}</Notice>;
  if (svg === undefined) {
    return <Notice>The export has no SVG picture.</Notice>;
  }
  return (
    <section aria-label="Architecture">
      <h3>Architecture</h3>
      <div
        ref={fit}
        role="img"
        aria-label={title}
        style={{ border: '1px solid #76767666', padding: 8, overflow: 'hidden' }}
        // sanitised again here, where it is put in the page
        // eslint-disable-next-line react/no-danger
        dangerouslySetInnerHTML={{ __html: sanitiseSvg(svg) }}
      />
      <p>
        <strong>{stateWords(summary)}</strong>{' '}
        <Link
          style={link}
          to={`${route({
            kind: name.kind,
            namespace: name.namespace,
            name: name.name,
          })}/architecture`}
        >
          {count === 1 ? 'Open the picture' : `Open the ${count} pictures`}
        </Link>
      </p>
    </section>
  );
}
