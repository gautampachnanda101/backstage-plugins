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

import type {
  AssetStatusDefinition,
  CbomSummary,
} from '@gpachnanda/plugin-cbom-common';
import { labelOf, lookOf } from './status';

const card = {
  border: '1px solid #76767666',
  borderRadius: 8,
  padding: 16,
} as const;

/** The counts as tiles, as a bar and as a sentence (CBOM-UI-1). */
export function Posture(props: {
  summary: CbomSummary;
  statuses: AssetStatusDefinition[];
}) {
  const { summary, statuses } = props;
  const counts = Object.entries(summary.counts).sort(
    ([a], [b]) =>
      statuses.findIndex(s => s.id === a) - statuses.findIndex(s => s.id === b),
  );
  const sentence = counts
    .map(([id, n]) => `${n} ${labelOf(statuses, id)}`)
    .join(', ');
  return (
    <>
      <ul
        aria-label="Assets by status"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 12,
          listStyle: 'none',
          padding: 0,
        }}
      >
        <li style={{ ...card, flex: '1 1 140px' }}>
          <strong style={{ fontSize: 28 }}>{summary.total}</strong>
          <div>assets</div>
        </li>
        {counts.map(([id, n]) => (
          <li
            key={id}
            style={{
              ...card,
              flex: '1 1 140px',
              borderTop: `4px solid ${lookOf(id).colour}`,
            }}
          >
            <strong style={{ fontSize: 28 }}>{n}</strong>
            <div>
              <span aria-hidden="true">{lookOf(id).symbol} </span>
              {labelOf(statuses, id)}
            </div>
          </li>
        ))}
      </ul>
      <div
        aria-hidden="true"
        style={{ display: 'flex', gap: 2, height: 20, margin: '16px 0 8px' }}
      >
        {counts.map(([id, n]) => (
          <div
            key={id}
            style={{ flexGrow: n, background: lookOf(id).colour }}
          />
        ))}
      </div>
      <p>
        Of {summary.total} assets: {sentence}.
      </p>
    </>
  );
}
