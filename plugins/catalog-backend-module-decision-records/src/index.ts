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

/**
 * Catalog module for the decision-records plugins.
 *
 * @packageDocumentation
 */

export { default, decisionRecordsFeatures } from './feature';
export { catalogModuleDecisionRecords } from './module';
export { decisionRecordsAuthoringModule } from './authoringModule';
export * from './authoring';
export * from './scan';
export * from './files';
export * from './local';
export * from './org';
export * from './processor';
export * from './scm';
export * from './provider';
export * from './insights';
export * from './config';
export * from './wiring';
