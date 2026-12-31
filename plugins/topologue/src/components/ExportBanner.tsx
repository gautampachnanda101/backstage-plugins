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

import type { ExportSummary } from '@gpachnanda/plugin-topologue-common';
import { Notice } from './Notice';

/**
 * Whether the export still matches its source (TOPO-UI-3). Out of date is a warning; not being able to tell is a
 * different, quiet message, because a warning that may be false teaches people to ignore it. Each has a symbol and a
 * word, so none relies on colour (TOPO-UI-6).
 */
export function ExportBanner(props: { summary: ExportSummary }) {
  const { source, toolVersion } = props.summary;
  const by = toolVersion ? ` Written by topo ${toolVersion}.` : '';
  if (source === 'out-of-date') {
    return (
      <Notice alert label="Export state">
        <strong>✖ Out of date.</strong> The source changed after this export
        was made.{by} Run <code>topo export</code> and commit the result.
      </Notice>
    );
  }
  return (
    <Notice label="Export state">
      {source === 'current' ? (
        <strong>✔ Current.</strong>
      ) : (
        <strong>? Cannot tell.</strong>
      )}{' '}
      {source === 'current'
        ? 'The export matches its source.'
        : 'A source file could not be read, so it is not known whether the export still matches its source.'}
      {by}
    </Notice>
  );
}
