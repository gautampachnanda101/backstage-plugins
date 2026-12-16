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
import { useSearchParams } from 'react-router-dom';
import { cbomApiRef } from '../api/CbomClient';
import { AssetDetail } from './AssetDetail';
import { AssetTable } from './AssetTable';
import { Notice } from './Notice';
import { Posture } from './Posture';
import { useAsync } from './useAsync';

/** A component's cryptography: its posture, its assets and one asset (SPEC-12 §5). */
export function CryptographyTab() {
  const api = useApi(cbomApiRef);
  const { entity } = useEntity();
  const component = {
    namespace: entity.metadata.namespace ?? 'default',
    name: entity.metadata.name,
  };
  const [params] = useSearchParams();
  const loaded = useAsync(
    () => Promise.all([api.summary(component), api.statuses()]),
    [api, component.namespace, component.name],
  );

  if (loaded.error) return <Notice alert>{loaded.error.message}</Notice>;
  if (!loaded.value) return <p role="status">Loading…</p>;
  const [summary, statuses] = loaded.value;
  const id = params.get('asset');
  if (id) {
    return <AssetDetail component={component} id={id} statuses={statuses} />;
  }

  if (summary.state === 'missing') {
    return (
      <Notice>
        No CBOM found. Put a CycloneDX <code>cbom.json</code> beside this
        component's source, or name one with the{' '}
        <code>cbom.backstage.io/location</code> annotation.
      </Notice>
    );
  }
  // a link only for an address a browser can open
  const web = summary.sourceUrl?.startsWith('http');
  return (
    <>
      {summary.message && <Notice alert>{summary.message}</Notice>}
      {summary.total > 0 ? (
        <>
          <Posture summary={summary} statuses={statuses} />
          <p>
            {summary.collectedAt &&
              `Collected ${new Date(summary.collectedAt).toLocaleString()}. `}
            {summary.specVersion && `CycloneDX ${summary.specVersion}. `}
            {summary.truncated &&
              'The file is very large: only the first assets are shown. '}
            {web && <a href={summary.sourceUrl}>CBOM file</a>}
          </p>
          <AssetTable component={component} statuses={statuses} />
        </>
      ) : (
        summary.state === 'ok' && (
          <Notice>The CBOM lists no cryptographic assets.</Notice>
        )
      )}
    </>
  );
}
