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

import type { ReactNode } from 'react';

export const cell = {
  textAlign: 'left',
  padding: '8px 10px',
  borderBottom: '1px solid #76767666',
  verticalAlign: 'top',
} as const;

/** A table that scrolls by itself on a narrow screen, so that the page does not (WCAG 1.4.10). */
export function Table(props: {
  label: string;
  headings: string[];
  children: ReactNode;
}) {
  return (
    <div
      role="region"
      aria-label={`${props.label}, scrollable`}
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- axe: a scrollable region takes focus
      tabIndex={0}
      style={{ overflowX: 'auto', marginTop: 12 }}
    >
      <table
        aria-label={props.label}
        style={{ width: '100%', borderCollapse: 'collapse' }}
      >
        <thead>
          <tr>
            {props.headings.map(h => (
              <th key={h} scope="col" style={cell}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{props.children}</tbody>
      </table>
    </div>
  );
}
