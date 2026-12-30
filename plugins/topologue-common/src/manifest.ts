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

import { z } from 'zod';

/** The only manifest version this plugin reads. */
const MANIFEST_SCHEMA = 'topologue-manifest/1';
/** The most files a manifest may list. */
const MAX_MANIFEST_FILES = 2000;
const MAX_TEXT = 200;

/** One file `topo export` wrote, by its path below the export folder. @public */
export interface ManifestFile {
  format: string;
  path: string;
  sha256: string;
}

/** One source file the export was made from, by its path from the workspace folder. @public */
export interface ManifestSourceFile {
  path: string;
  sha256: string;
}

/** What `topo export --out` says an export folder holds (SPEC-13 §1). @public */
export interface TopologueManifest {
  workspace: { id: string; uuid?: string; title: string };
  tool: { name: string; version: string };
  formats: string[];
  source: { root: string; files: ManifestSourceFile[]; sha256: string };
  files: ManifestFile[];
}

/** The result of reading a manifest: the manifest, or why it was refused. The reason never repeats the document. @public */
export type ManifestResult =
  | { ok: true; manifest: TopologueManifest }
  | { ok: false; state: 'unsupported' | 'invalid' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const text = z.string().transform(value => value.slice(0, MAX_TEXT));
const sha = z.string().regex(/^[0-9a-f]{64}$/);
/** A path inside the export folder: relative, forward slashes, no `..` part. */
const inside = z
  .string()
  .min(1)
  .refine(
    p =>
      !p.startsWith('/') &&
      !p.includes('\\') &&
      !p.split('/').some(part => part === '..'),
  );
/** A path from the workspace: relative with forward slashes, and it may climb out with `..`. */
const fromWorkspace = z
  .string()
  .min(1)
  .refine(p => !p.startsWith('/') && !p.includes('\\'));

const schema = z.object({
  schema: z.literal(MANIFEST_SCHEMA),
  workspace: z.object({
    id: text,
    uuid: z
      .string()
      .regex(UUID)
      .nullable()
      .transform(value => value?.toLowerCase()),
    title: text,
  }),
  tool: z.object({ name: text, version: text }),
  formats: z.array(text).max(MAX_MANIFEST_FILES),
  source: z.object({
    root: fromWorkspace,
    files: z
      .array(z.object({ path: fromWorkspace, sha256: sha }))
      .max(MAX_MANIFEST_FILES),
    sha256: sha,
  }),
  files: z
    .array(z.object({ format: text, path: inside, sha256: sha }))
    .max(MAX_MANIFEST_FILES),
});

/**
 * Reads the parsed JSON of a `manifest.json`. Another version is `unsupported`; anything that is not a manifest of this
 * version, or that breaks a limit, is `invalid`.
 * @public
 */
export function parseManifest(json: unknown): ManifestResult {
  const version = (json as { schema?: unknown } | null)?.schema;
  if (
    typeof version === 'string' &&
    version.startsWith('topologue-manifest/') &&
    version !== MANIFEST_SCHEMA
  ) {
    return { ok: false, state: 'unsupported' };
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) return { ok: false, state: 'invalid' };
  const { workspace, tool, formats, source, files } = parsed.data;
  return {
    ok: true,
    manifest: { workspace, tool, formats, source, files },
  };
}
