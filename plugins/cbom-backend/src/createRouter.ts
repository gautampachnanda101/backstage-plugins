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
import type { Entity } from '@backstage/catalog-model';
import { InputError, NotFoundError } from '@backstage/errors';
import type { CatalogService } from '@backstage/plugin-catalog-node';
import type {
  AssetDetails,
  AssetStatusDefinition,
  Portfolio,
  PortfolioOwner,
} from '@gpachnanda/plugin-cbom-common';
import express from 'express';
import Router from 'express-promise-router';
import { z } from 'zod';
import { type CbomService, refOf } from './CbomService';
import { type ConfiguredDecision, Decisions } from './decisions';
import { listComponents } from './listComponents';

export interface RouterOptions {
  httpAuth: HttpAuthService;
  catalog: CatalogService;
  service: CbomService;
  statuses: AssetStatusDefinition[];
  decisions: ConfiguredDecision[];
  expiryWindowDays: number;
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
const pageQuery = z.object(page);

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

  /** A component the caller can read, collected if it never was; anything else is not found (CBOM-API-1). */
  const readable = async (req: express.Request) => {
    const credentials = await user(req);
    const { namespace, name } = req.params;
    const entity = await o.catalog.getEntityByRef(
      { kind: 'Component', namespace, name },
      { credentials },
    );
    if (!entity) throw new NotFoundError('No such component');
    await o.service.ensure(entity);
    return { credentials, entity, ref: refOf(entity) };
  };

  const decisionsFor = (credentials: BackstageCredentials) =>
    Decisions.load(o.catalog, o.decisions, credentials);

  router.get('/statuses', async (req, res) => {
    await user(req);
    res.json({ items: o.statuses });
  });

  router.get('/components/:namespace/:name', async (req, res) => {
    res.json(await o.service.summary((await readable(req)).ref));
  });

  router.get('/components/:namespace/:name/file', async (req, res) => {
    const { entity } = await readable(req);
    const file = await o.service.file(entity);
    if (!file) throw new NotFoundError('No CBOM to download');
    // the component's name is a catalog name, so it is safe in a header
    res.attachment(`${entity.metadata.name}-cbom.json`);
    res.type('application/json').send(file);
  });

  router.get('/components/:namespace/:name/assets', async (req, res) => {
    const { credentials, ref } = await readable(req);
    const found = await o.service.assets(ref, parse(assetQuery, req.query));
    const decisions = await decisionsFor(credentials);
    res.json({
      total: found.total,
      items: found.items.map(a => ({
        ...a,
        decisions: decisions.of(ref, a.name),
      })),
    });
  });

  router.get('/components/:namespace/:name/assets/:id', async (req, res) => {
    const { credentials, ref } = await readable(req);
    const asset = await o.service.asset(ref, req.params.id);
    if (!asset) throw new NotFoundError('No such asset');
    const others = (await listComponents(o.catalog, credentials))
      .map(refOf)
      .filter(r => r !== ref);
    const details: AssetDetails = {
      ...asset,
      decisions: (await decisionsFor(credentials)).of(ref, asset.name),
      alsoUsedBy: await o.service.usersOf(asset.name, others),
    };
    res.json(details);
  });

  router.get('/algorithms', async (req, res) => {
    const credentials = await user(req);
    const { offset, limit } = parse(pageQuery, req.query);
    const refs = (await listComponents(o.catalog, credentials)).map(refOf);
    res.json(await o.service.algorithms(refs, offset, limit));
  });

  router.get('/certificates', async (req, res) => {
    const credentials = await user(req);
    const { offset, limit } = parse(pageQuery, req.query);
    const refs = (await listComponents(o.catalog, credentials)).map(refOf);
    const found = await o.service.expiring(refs);
    res.json({
      items: found.slice(offset, offset + limit),
      total: found.length,
    });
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
        flagged: 0,
        decided: 0,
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
    const refs = components.map(refOf);
    const decisions = await decisionsFor(credentials);
    const ownerByRef = new Map(components.map(c => [refOf(c), ownerOf(c)]));
    for (const asset of await o.service.flagged(refs)) {
      const line = owners.get(
        ownerByRef.get(asset.entity_ref) as string,
      ) as PortfolioOwner;
      line.flagged += 1;
      if (decisions.of(asset.entity_ref, asset.name).length) line.decided += 1;
    }
    const portfolio: Portfolio = {
      statuses: o.statuses,
      expiring: (await o.service.expiring(refs)).length,
      expiryWindowDays: o.expiryWindowDays,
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
