/*
 * Copyright 2026 The Backstage Authors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreement in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { useApi } from '@backstage/core-plugin-api';
import { cbomApiRef, type ComponentName } from '../api/CbomClient';
import { useAsync } from './useAsync';

/** What the reader is told when a decision cannot be proposed (CBOM-UI-11). */
const REASONS: Record<string, string> = {
  readonly:
    'Writing is switched off here: authoring is read-only, so decisions are written in git.',
  'draft-only':
    'This Backstage keeps proposals as drafts, so it cannot open a pull request.',
  'no-repository':
    'This component has no repository that a decision can be written to.',
  'repository-not-allowed':
    "This component's repository is not on the list of repositories that may receive proposals.",
  'no-identity':
    'There is no GitHub sign-in or App to open a pull request with. Sign in with GitHub, or ask an administrator to set up an App.',
  'read-only':
    'The GitHub access available is read-only for this repository, so a pull request cannot be opened.',
  'no-permission': 'You do not have permission to propose decisions.',
};

const UNKNOWN = 'Whether you can propose a decision could not be checked.';

/** Where proposing stands for a component: still being asked, allowed, or refused with the words to show. */
export type ProposeState =
  | { state: 'checking' }
  | { state: 'allowed' }
  | { state: 'refused'; why: string };

/** Asks the backend whether this reader can open a pull request for the component. It fails closed. */
export function useCanPropose(component: ComponentName): ProposeState {
  const api = useApi(cbomApiRef);
  const ref = `component:${component.namespace}/${component.name}`;
  const answer = useAsync(() => api.canPropose(ref), [api, ref]);
  if (answer.error) return { state: 'refused', why: UNKNOWN };
  if (!answer.value) return { state: 'checking' };
  if (answer.value.canPropose) return { state: 'allowed' };
  return {
    state: 'refused',
    why: REASONS[answer.value.reason ?? ''] ?? UNKNOWN,
  };
}
