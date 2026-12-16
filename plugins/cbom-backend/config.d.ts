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

export interface Config {
  /** Cryptography bills of materials (SPEC-12). */
  cbom?: {
    /** File looked for beside a component's source when it names none. Default `cbom.json`. */
    defaultPath?: string;
    /** When the files are collected: a Backstage schedule. Default every 30 minutes. */
    schedule?: {
      frequency: { minutes?: number; hours?: number } | { cron: string };
      timeout: { minutes?: number; hours?: number };
      initialDelay?: { seconds: number };
    };
    /** Larger files are not read. Default 5 MiB. */
    maxBytes?: number;
    /** Replaces the built-in statuses. A lower rank is worse. */
    statuses?: Array<{
      id: string;
      label: string;
      rank: number;
      /** An asset with this status wants a decision. */
      flagged?: boolean;
    }>;
    /** Decisions for assets, when a record's `crypto` front matter does not name them. */
    decisions?: Array<{
      names: string[];
      record: string;
      components?: string[];
    }>;
    /** Certificates that expire within this many days are reported. Default 60. */
    expiryWindowDays?: number;
    /** Replaces the built-in rules; the first that matches an asset wins. */
    rules?: Array<{
      status: string;
      id?: string;
      why?: string;
      replacement?: string;
      names?: string[];
      assetTypes?: string[];
      primitives?: string[];
      modes?: string[];
      maxQuantumLevel?: number;
      versionBelow?: string;
    }>;
  };
}
