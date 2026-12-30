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
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { topologueApiRef } from '../api/TopologueClient';
import { link } from './link';
import { Notice } from './Notice';
import { Pager } from './Pager';
import { stateWords } from './stateWords';
import { cell, Table } from './Table';
import { useAsync } from './useAsync';

/** Every entity that names a Topologue workspace, and whether its export can be shown (SPEC-13 §8). */
export function ArchitecturePage() {
  const api = useApi(topologueApiRef);
  const route = useRouteRef(entityRouteRef);
  const [offset, setOffset] = useState(0);
  const loaded = useAsync(() => api.workspaces(offset), [api, offset]);

  return (
    <main>
      <h1>Architecture</h1>
      <p>
        The pictures that Topologue exported, for every entity that names a
        workspace.
      </p>
      {loaded.error && <Notice alert>{loaded.error.message}</Notice>}
      {!loaded.value && !loaded.error && <p role="status">Loading…</p>}
      {loaded.value &&
        (loaded.value.items.length ? (
          <>
            <Table
              label="Workspaces"
              headings={['Entity', 'Kind', 'Workspace', 'Export', 'Written by']}
            >
              {loaded.value.items.map(s => {
                const { kind, namespace, name } = parseEntityRef(s.entityRef);
                return (
                  <tr key={s.entityRef}>
                    <td style={cell}>
                      <Link
                        style={link}
                        to={`${route({
                          kind: kind.toLowerCase(),
                          namespace,
                          name,
                        })}/architecture`}
                      >
                        {name}
                      </Link>
                    </td>
                    <td style={cell}>{kind.toLowerCase()}</td>
                    <td style={cell}>{s.workspace?.title}</td>
                    <td style={cell}>
                      {stateWords(s)}
                      {s.message && (
                        <>
                          <br />
                          <small>{s.message}</small>
                        </>
                      )}
                    </td>
                    <td style={cell}>
                      {s.toolVersion && `topo ${s.toolVersion}`}
                    </td>
                  </tr>
                );
              })}
            </Table>
            <Pager
              offset={offset}
              shown={loaded.value.items.length}
              total={loaded.value.total}
              onTurn={setOffset}
            />
          </>
        ) : (
          <Notice>
            No entity names a workspace. Run <code>topo uuid</code> in a
            workspace, then put the uuid it prints in the entity's{' '}
            <code>topologue.dev/workspace</code> annotation.
          </Notice>
        ))}
    </main>
  );
}
