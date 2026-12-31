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

import type {
  BackstageCredentials,
  HttpAuthService,
} from '@backstage/backend-plugin-api';
import { CATALOG_FILTER_EXISTS } from '@backstage/catalog-client';
import type { Entity } from '@backstage/catalog-model';
import { InputError, NotFoundError } from '@backstage/errors';
import type { CatalogService } from '@backstage/plugin-catalog-node';
import {
  ARCHITECTURE_KINDS,
  WORKSPACE_ANNOTATION,
} from '@gpachnanda/plugin-topologue-common';
import express from 'express';
import Router from 'express-promise-router';
import { z } from 'zod';
import type { CatalogDiagramService } from './CatalogDiagramService';
import type { ExportService, PictureResult } from './ExportService';
import { elementsOf, factsOf, type Warner } from './insights';

/** What the router needs of the service, so a test can stand one in. */
export type RouterService = Pick<
  ExportService,
  'summary' | 'summaries' | 'picture' | 'text'
>;

/** What the router needs of the catalog diagrams. */
export type RouterDiagrams = Pick<CatalogDiagramService, 'diagram'>;

export interface RouterOptions {
  httpAuth: HttpAuthService;
  logger?: Warner;
  catalog: CatalogService;
  service: RouterService;
  diagrams: RouterDiagrams;
}

const pageQuery = z.object({
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
const ownersQuery = z.object({
  owner: z
    .union([
      z.string().min(1).max(300),
      z.array(z.string().min(1).max(300)).max(50),
    ])
    .transform(v => (Array.isArray(v) ? v : [v]))
    .optional(),
});
const fileQuery = z.object({ file: z.string().min(1).max(500) });

function parse<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const r = schema.safeParse(value);
  if (!r.success) {
    throw new InputError(
      r.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; '),
    );
  }
  return r.data;
}

/** How a file that could not be served is answered (TOPO-FILE-1, TOPO-FILE-2). */
const FAILED: Record<
  Extract<PictureResult, { ok: false }>['reason'] | 'not-a-picture',
  [number, string]
> = {
  'no-export': [404, 'This entity has no export'],
  'not-listed': [404, 'The export does not list this file'],
  unreadable: [502, 'The file could not be read from its source'],
  'too-large': [413, 'The file is too large to show'],
  integrity: [409, 'The file is not the one the manifest lists'],
  invalid: [422, 'The file is not a picture that can be shown safely'],
  'not-a-picture': [422, 'The file is not a picture'],
};

/** Everything below a Component, System or Domain that names a workspace (SPEC-13 §5). */
export function createRouter(o: RouterOptions): express.Router {
  const router = Router();

  const user = (req: express.Request) =>
    o.httpAuth.credentials(req, { allow: ['user'] });

  /** An entity the caller can read; anything else is not found, as one that does not exist is (TOPO-FILE-4). */
  const readableAs = async (
    req: express.Request,
    credentials: BackstageCredentials,
  ) => {
    const { namespace, kind, name } = req.params;
    const entity = await o.catalog.getEntityByRef(
      { kind, namespace, name },
      { credentials },
    );
    if (!entity) throw new NotFoundError('No such entity');
    return entity;
  };
  const readable = async (req: express.Request) =>
    readableAs(req, await user(req));

  const failed = (res: express.Response, reason: keyof typeof FAILED): void => {
    const [status, message] = FAILED[reason];
    res.status(status).json({ error: { name: reason, message } });
  };

  /** A page of the entities that name a workspace the credentials can read, perhaps only those owned by some groups. */
  const named = (
    credentials: BackstageCredentials,
    offset: number,
    limit: number,
    owners?: string[],
  ) =>
    o.catalog.queryEntities(
      {
        filter: {
          [`metadata.annotations.${WORKSPACE_ANNOTATION}`]:
            CATALOG_FILTER_EXISTS,
          ...(owners?.length ? { 'relations.ownedby': owners } : {}),
          kind: [...ARCHITECTURE_KINDS],
        },
        orderFields: { field: 'metadata.name', order: 'asc' },
        fields: [
          'kind',
          'metadata.name',
          'metadata.namespace',
          'metadata.annotations',
          'spec.owner',
        ],
        offset,
        limit,
      },
      { credentials },
    );

  router.get('/workspaces', async (req, res) => {
    const credentials = await user(req);
    const { offset, limit } = parse(pageQuery, req.query);
    const { owner } = parse(ownersQuery, req.query);
    const found = await named(credentials, offset, limit, owner);
    res.json({
      items: await o.service.summaries(found.items),
      total: found.totalItems,
      offset,
      limit,
    });
  });

  /** For Tech Insights and search, which call with a service credential (TOPO-API-1). */
  const forOtherPlugins =
    (
      make: (entities: Entity[]) => Promise<unknown[]>,
    ): express.RequestHandler =>
    async (req, res) => {
      const credentials = await o.httpAuth.credentials(req, {
        allow: ['user', 'service'],
      });
      const { offset, limit } = parse(pageQuery, req.query);
      const found = await named(credentials, offset, limit);
      res.json({
        items: await make(found.items),
        total: found.totalItems,
        offset,
        limit,
      });
    };
  router.get(
    '/facts',
    forOtherPlugins(entities => factsOf(o.service, entities, o.logger)),
  );
  router.get(
    '/elements',
    forOtherPlugins(entities => elementsOf(o.service, entities, o.logger)),
  );

  router.get('/entities/:namespace/:kind/:name', async (req, res) => {
    res.json(await o.service.summary(await readable(req)));
  });

  router.get('/entities/:namespace/:kind/:name/files/*', async (req, res) => {
    const entity = await readable(req);
    const path = (req.params as Record<string, string>)['0'];
    const result = await o.service.picture(entity, path);
    if (!result.ok) return failed(res, result.reason);
    const name = path.slice(path.lastIndexOf('/') + 1).replace(/[^\w.-]/g, '_');
    res.setHeader('Content-Type', result.contentType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox",
    );
    res.setHeader(
      'Content-Disposition',
      `${result.disposition}; filename="${name}"`,
    );
    res.setHeader('Cache-Control', 'private, max-age=60');
    return res.send(result.body);
  });

  router.get('/entities/:namespace/:kind/:name/diagram', async (req, res) => {
    const credentials = await user(req);
    const entity = await readableAs(req, credentials);
    const diagram = await o.diagrams.diagram(entity, credentials);
    if (!diagram) throw new NotFoundError('This kind of entity has no diagram');
    res.setHeader('Cache-Control', 'private, no-store');
    res.json(diagram);
  });

  router.get('/entities/:namespace/:kind/:name/text', async (req, res) => {
    const entity = await readable(req);
    const { file } = parse(fileQuery, req.query);
    const result = await o.service.text(entity, file);
    if (!result.ok) return failed(res, result.reason);
    return res.json(result.text);
  });

  return router;
}
