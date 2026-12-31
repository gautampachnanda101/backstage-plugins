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
import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { topologueApiRef } from '../api/TopologueClient';
import { fitDrawing } from './fitDrawing';
import { link } from './link';
import { Notice } from './Notice';
import { REASONS } from './reasons';
import { stateWords } from './stateWords';
import { useAsync } from './useAsync';

const viewName = (file: string) => file.replace(/\.svg$/, '');

/** A picture that is sanitised again where it is put in the page, and scaled to the width of its box. */
function Drawing(props: { svg: string; title: string | undefined }) {
  const box = useRef<HTMLDivElement>(null);
  const html = sanitiseSvg(props.svg);
  useEffect(() => {
    const drawing = box.current!.querySelector('svg');
    if (drawing) fitDrawing(drawing);
  }, [html]);
  return (
    <div
      ref={box}
      role="img"
      aria-label={props.title}
      style={{ border: '1px solid #76767666', padding: 8, overflow: 'hidden' }}
      // eslint-disable-next-line react/no-danger
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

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
      <Drawing svg={svg} title={title} />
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
          {`Open the Architecture tab (${
            count === 1 ? '1 picture' : `${count} pictures`
          })`}
        </Link>
      </p>
    </section>
  );
}
