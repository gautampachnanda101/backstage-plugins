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

import type { AssetStatusDefinition } from '@gpachnanda/plugin-cbom-common';

/** How a built-in status looks; one that configuration adds looks neutral. Colour is never the only cue. */
const LOOKS: Record<string, { symbol: string; colour: string }> = {
  deprecated: { symbol: '✖', colour: '#c4314b' },
  'quantum-vulnerable': { symbol: '▲', colour: '#8a3ffc' },
  'not-assessed': { symbol: '?', colour: '#767676' },
  acceptable: { symbol: '✔', colour: '#2e8b57' },
};

export const lookOf = (id: string) =>
  LOOKS[id] ?? { symbol: '●', colour: '#767676' };

export const labelOf = (statuses: AssetStatusDefinition[], id: string) =>
  statuses.find(s => s.id === id)?.label ?? id;

export function StatusBadge(props: {
  id: string;
  statuses: AssetStatusDefinition[];
}) {
  const { symbol, colour } = lookOf(props.id);
  return (
    <span
      style={{
        border: `2px solid ${colour}`,
        borderRadius: 12,
        padding: '1px 8px',
        whiteSpace: 'nowrap',
      }}
    >
      <span aria-hidden="true">{symbol} </span>
      {labelOf(props.statuses, props.id)}
    </span>
  );
}
