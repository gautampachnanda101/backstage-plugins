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

import type { Config } from '@backstage/config';
import { InputError } from '@backstage/errors';
import {
  DEFAULT_RULES,
  DEFAULT_STATUSES,
  ruleSchema,
  type AssetRule,
  type AssetStatusDefinition,
} from '@gpachnanda/plugin-cbom-common';
import { z } from 'zod';
import type { ConfiguredDecision } from './decisions';

/** When the files are collected. */
export interface CbomSchedule {
  frequency: { minutes?: number; hours?: number } | { cron: string };
  timeout: { minutes?: number; hours?: number };
  initialDelay: { seconds: number };
}

export interface CbomSettings {
  defaultPath: string;
  maxBytes: number;
  statuses: AssetStatusDefinition[];
  rules: AssetRule[];
  schedule: CbomSchedule;
  decisions: ConfiguredDecision[];
  /** a certificate that expires within this many days is reported */
  expiryWindowDays: number;
}

const statusSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  rank: z.number(),
  flagged: z.boolean().optional(),
});

const decisionSchema = z
  .object({
    names: z.array(z.string().min(1)).min(1),
    record: z.string().min(1),
    components: z.array(z.string().min(1)).optional(),
  })
  .strict();

/** Reads `cbom` from app-config, checking that every rule gives a status that exists (CBOM-COL-4). */
export function cbomSettingsFromConfig(config: Config): CbomSettings {
  const configured = z
    .array(statusSchema)
    .parse(config.getOptional('cbom.statuses') ?? []);
  const statuses = [
    ...(configured.length ? configured : DEFAULT_STATUSES),
  ].sort((a, b) => a.rank - b.rank);
  const given = z
    .array(ruleSchema)
    .parse(config.getOptional('cbom.rules') ?? []);
  const rules = config.has('cbom.rules') ? given : DEFAULT_RULES;
  const ids = new Set(statuses.map(s => s.id));
  // what an asset gets when no rule matches it
  if (!ids.has('not-assessed')) {
    throw new InputError('cbom.statuses must include "not-assessed"');
  }
  const unknown = rules.find(r => !ids.has(r.status));
  if (unknown) {
    throw new InputError(
      `cbom.rules names the unknown status "${unknown.status}"`,
    );
  }
  return {
    defaultPath: config.getOptionalString('cbom.defaultPath') ?? 'cbom.json',
    maxBytes: config.getOptionalNumber('cbom.maxBytes') ?? 5 * 1024 * 1024,
    statuses,
    rules,
    decisions: z
      .array(decisionSchema)
      .parse(config.getOptional('cbom.decisions') ?? []),
    expiryWindowDays: config.getOptionalNumber('cbom.expiryWindowDays') ?? 60,
    schedule: {
      frequency: { minutes: 30 },
      timeout: { minutes: 10 },
      initialDelay: { seconds: 15 },
      ...config.getOptional<Partial<CbomSchedule>>('cbom.schedule'),
    },
  };
}
