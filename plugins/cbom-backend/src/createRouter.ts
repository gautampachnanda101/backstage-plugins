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

import type { HttpAuthService } from '@backstage/backend-plugin-api';
import type { Entity } from '@backstage/catalog-model';
import { InputError, NotFoundError } from '@backstage/errors';
import type { CatalogService } from '@backstage/plugin-catalog-node';
import type {
  AssetStatusDefinition,
  Portfolio,
  PortfolioOwner,
} from '@gpachnanda/plugin-cbom-common';
import express from 'express';
import Router from 'express-promise-router';
import { z } from 'zod';
import { type CbomService, refOf } from './CbomService';
import { listComponents } from './listComponents';

export interface RouterOptions {
  httpAuth: HttpAuthService;
  catalog: CatalogService;
  service: CbomService;
  statuses: AssetStatusDefinition[];
}

const text = z.string().min(1).max(200);
const page = {
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(25),
};
const assetQuery = z.object({
  status: text.optional(),
  type: z
    .enum(['algorithm', 'certificate', 'protocol', 'key', 'other'])
    .optional(),
  q: text.optional(),
  ...page,
});
const ownerQuery = z.object({ owner: text, ...page });

function parse<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const r = schema.safeParse(value);
  if (!r.success) {
    throw new InputError(
      r.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; '),
    );
  }
  return r.data;
}

const ownerOf = (e: Entity) => String(e.spec?.owner ?? 'unowned');

export function createRouter(o: RouterOptions): express.Router {
  const router = Router();

  const user = (req: express.Request) =>
    o.httpAuth.credentials(req, { allow: ['user'] });

  /** The reference of a component the caller can read; anything else is not found (CBOM-API-1). */
  const readable = async (req: express.Request) => {
    const credentials = await user(req);
    const { namespace, name } = req.params;
    const entity = await o.catalog.getEntityByRef(
      { kind: 'Component', namespace, name },
      { credentials },
    );
    if (!entity) throw new NotFoundError('No such component');
    await o.service.ensure(entity);
    return refOf(entity);
  };

  router.get('/statuses', async (req, res) => {
    await user(req);
    res.json({ items: o.statuses });
  });

  router.get('/components/:namespace/:name', async (req, res) => {
    res.json(await o.service.summary(await readable(req)));
  });

  router.get('/components/:namespace/:name/assets', async (req, res) => {
    const ref = await readable(req);
    res.json(await o.service.assets(ref, parse(assetQuery, req.query)));
  });

  router.get('/components/:namespace/:name/assets/:id', async (req, res) => {
    const asset = await o.service.asset(await readable(req), req.params.id);
    if (!asset) throw new NotFoundError('No such asset');
    res.json(asset);
  });

  router.get('/portfolio', async (req, res) => {
    const credentials = await user(req);
    const components = await listComponents(o.catalog, credentials);
    const summaries = new Map(
      (await o.service.summaries()).map(s => [s.entityRef, s]),
    );
    const owners = new Map<string, PortfolioOwner>();
    for (const component of components) {
      const owner = ownerOf(component);
      const line = owners.get(owner) ?? {
        owner,
        components: 0,
        unreadable: 0,
        total: 0,
        counts: {},
      };
      owners.set(owner, line);
      line.components += 1;
      const summary = summaries.get(refOf(component));
      // a CBOM that could not be read is not the same as one with nothing in it
      if (summary?.state !== 'ok') line.unreadable += 1;
      line.total += summary?.total ?? 0;
      for (const [status, n] of Object.entries(summary?.counts ?? {})) {
        line.counts[status] = (line.counts[status] ?? 0) + n;
      }
    }
    const portfolio: Portfolio = {
      statuses: o.statuses,
      owners: [...owners.values()].sort((a, b) =>
        a.owner.localeCompare(b.owner),
      ),
    };
    res.json(portfolio);
  });

  router.get('/portfolio/components', async (req, res) => {
    const credentials = await user(req);
    const { owner, offset, limit } = parse(ownerQuery, req.query);
    const refs = (await listComponents(o.catalog, credentials))
      .filter(c => ownerOf(c) === owner)
      .map(refOf)
      .sort((a, b) => a.localeCompare(b));
    const items = await Promise.all(
      refs.slice(offset, offset + limit).map(ref => o.service.summary(ref)),
    );
    res.json({ items, total: refs.length });
  });

  return router;
}
