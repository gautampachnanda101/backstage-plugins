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

/** A link must not rely on colour, or on its place, to be seen as one (WCAG 1.4.1). */
export const link = { textDecoration: 'underline' } as const;

/** A control at least 24 by 24 pixels, and apart from the next (WCAG 2.5.8). */
export const control = {
  minHeight: 24,
  minWidth: 24,
  margin: '2px 4px',
  padding: '4px 8px',
} as const;
