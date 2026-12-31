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
import { entityRouteRef, useEntity } from '@backstage/plugin-catalog-react';
import { Link, useSearchParams } from 'react-router-dom';
import { topologueApiRef } from '../api/TopologueClient';
import { ExportBanner } from './ExportBanner';
import { link } from './link';
import { Notice } from './Notice';
import { PictureView } from './PictureView';
import { REASONS } from './reasons';
import { useAsync } from './useAsync';

const viewName = (file: string) => file.replace(/\.svg$/, '');

/** An entity's architecture: the pictures `topo export` wrote for its workspace (SPEC-13 §7). */
export function ArchitectureTab() {
  const api = useApi(topologueApiRef);
  const { entity } = useEntity();
  const name = {
    kind: entity.kind.toLowerCase(),
    namespace: entity.metadata.namespace ?? 'default',
    name: entity.metadata.name,
  };
  const route = useRouteRef(entityRouteRef);
  const [params] = useSearchParams();
  // optional: only when the cbom plugin is installed and has read a bill of materials for this entity
  const crypto = useAsync(
    () => api.hasCryptography(name).catch(() => false),
    [api, name.kind, name.namespace, name.name],
  );
  const loaded = useAsync(
    () => api.summary(name),
    [api, name.kind, name.namespace, name.name],
  );

  if (loaded.error) return <Notice alert>{loaded.error.message}</Notice>;
  if (!loaded.value) return <p role="status">Loading…</p>;
  const summary = loaded.value;
  if (summary.state !== 'ok') {
    return (
      <Notice label="Nothing to show">
        <p>{REASONS[summary.state]}</p>
        {summary.message && <p>{summary.message}</p>}
      </Notice>
    );
  }

  const pictures = (summary.files ?? []).filter(f => f.path.endsWith('.svg'));
  const chosen = params.get('view');
  const current = pictures.find(f => f.path === chosen) ?? pictures[0];
  return (
    <>
      <ExportBanner summary={summary} />
      {crypto.value && (
        <p>
          Related:{' '}
          <Link style={link} to={`${route(name)}/cryptography`}>
            Cryptography (CBOM)
          </Link>
        </p>
      )}
      {current ? (
        <>
          <nav aria-label="Pictures">
            <ul>
              {pictures.map(f => (
                <li key={f.path}>
                  <Link
                    style={{
                      ...link,
                      // a target of at least 24 by 24 pixels, apart from the next (WCAG 2.5.8)
                      display: 'inline-block',
                      minHeight: 24,
                      padding: '4px 8px',
                    }}
                    to={`?view=${encodeURIComponent(f.path)}`}
                    aria-current={f === current ? 'page' : undefined}
                  >
                    {viewName(f.path)}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <h3>{viewName(current.path)}</h3>
          <PictureView
            entity={name}
            file={current.path}
            workspace={summary.workspace?.uuid}
            initialPath={params.get('path') ?? undefined}
          />
        </>
      ) : (
        <Notice>
          The export has no SVG picture. Run{' '}
          <code>
            topo export &lt;workspace&gt; --format svg --out architecture
          </code>
          .
        </Notice>
      )}
    </>
  );
}
