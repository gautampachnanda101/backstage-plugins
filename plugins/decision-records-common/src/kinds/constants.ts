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

/** @public */
export const DECISION_API_VERSION = 'decisions.backstage.io/v1alpha1';
/** @public */
export const ADR_KIND = 'ADR';
/** @public */
export const RFC_KIND = 'RFC';
/** @public */
export type DecisionKind = typeof ADR_KIND | typeof RFC_KIND;

/** @public */
export const ANNOTATION_SOURCE_LOCATION =
  'decisions.backstage.io/source-location';
/** @public */
export const ANNOTATION_TEMPLATE = 'decisions.backstage.io/template';
/** @public */
export const ANNOTATION_SCOPE = 'decisions.backstage.io/scope';
/** @public */
export const ANNOTATION_REPO = 'decisions.backstage.io/repo';
/** @public */
export const ANNOTATION_CONTENT_HASH = 'decisions.backstage.io/content-hash';
/** @public */
/** @public */
export const ANNOTATION_REPO_VISIBILITY =
  'decisions.backstage.io/repo-visibility';
/** @public */
export const ANNOTATION_PUBLISH_CONFLUENCE =
  'decisions.backstage.io/publish-confluence';
/** @public */
export const ANNOTATION_CONFLUENCE_PAGE =
  'decisions.backstage.io/confluence-page-id';
/** @public */
export const LABEL_STATUS = 'decisions.backstage.io/status';
/** @public */
export const LABEL_STATUS_CATEGORY = 'decisions.backstage.io/status-category';
/** @public */
export const LABEL_LOCATION = 'decisions.backstage.io/location';
/** @public */
export const LABEL_DRAFT = 'decisions.backstage.io/draft';
/** @public */
export const LEGACY_ADR_LOCATION = 'backstage.io/adr-location';
