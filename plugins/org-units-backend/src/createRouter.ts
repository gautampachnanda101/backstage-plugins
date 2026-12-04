import type {
  BackstageCredentials,
  HttpAuthService,
  PermissionsService,
} from '@backstage/backend-plugin-api';
import { InputError, NotAllowedError } from '@backstage/errors';
import {
  AuthorizeResult,
  BasicPermission,
} from '@backstage/plugin-permission-common';
import {
  OrgUnit,
  OrgUnitView,
  orgUnitCreateSchema,
  orgUnitManagePermission,
  orgUnitPatchSchema,
} from '@backstage-community/plugin-org-units-common';
import express from 'express';
import Router from 'express-promise-router';
import type { ZodTypeAny, z } from 'zod';
import type { OrgUnitService } from './OrgUnitService';

export interface RouterOptions {
  httpAuth: HttpAuthService;
  permissions: PermissionsService;
  userRef: (credentials: BackstageCredentials) => Promise<string>;
  service: Pick<OrgUnitService, 'list' | 'create' | 'update' | 'remove'>;
  /** Units declared in app-config; they win over database units with the same id. */
  configUnits: () => OrgUnit[];
}

function parse<S extends ZodTypeAny>(schema: S, body: unknown): z.infer<S> {
  const r = schema.safeParse(body);
  if (!r.success)
    throw new InputError(
      r.error.issues
        .map(i => `${i.path.join('.') || 'body'}: ${i.message}`)
        .join('; '),
    );
  return r.data;
}

/** Config and database units merged, config winning by id. */
async function listUnits(
  o: Pick<RouterOptions, 'service' | 'configUnits'>,
): Promise<OrgUnitView[]> {
  const fromConfig = o
    .configUnits()
    .map(u => ({ ...u, source: 'config' as const }));
  const ids = new Set(fromConfig.map(u => u.id));
  const fromDb = (await o.service.list())
    .filter(u => !ids.has(u.id))
    .map(u => ({ ...u, source: 'db' as const }));
  return [...fromConfig, ...fromDb];
}

export function createRouter(o: RouterOptions): express.Router {
  const router = Router();
  router.use(express.json({ limit: '100kb' }));

  const user = (req: express.Request) =>
    o.httpAuth.credentials(req, { allow: ['user', 'service'] });
  const authorize = async (
    req: express.Request,
    permission: BasicPermission,
  ) => {
    const credentials = await user(req);
    const [decision] = await o.permissions.authorize([{ permission }], {
      credentials,
    });
    if (decision.result !== AuthorizeResult.ALLOW)
      throw new NotAllowedError(`Missing permission ${permission.name}`);
    return credentials;
  };
  const actor = async (req: express.Request) =>
    o.userRef(await authorize(req, orgUnitManagePermission));

  router.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  router.get('/units', async (req, res) => {
    await user(req);
    res.json({ items: await listUnits(o) });
  });

  router.post('/units', async (req, res) => {
    const by = await actor(req);
    const input = parse(orgUnitCreateSchema, req.body);
    if ((await listUnits(o)).some(u => u.id === input.id))
      throw new InputError(`Org unit "${input.id}" already exists`);
    res.status(201).json(await o.service.create(input, by));
  });

  router.patch('/units/:id', async (req, res) => {
    const by = await actor(req);
    if (o.configUnits().some(u => u.id === req.params.id))
      throw new NotAllowedError(
        `Org unit "${req.params.id}" is defined in app-config; edit it there`,
      );
    await o.service.update(
      req.params.id,
      parse(orgUnitPatchSchema, req.body),
      by,
    );
    res.json({ ok: true });
  });

  router.delete('/units/:id', async (req, res) => {
    const by = await actor(req);
    if (o.configUnits().some(u => u.id === req.params.id))
      throw new NotAllowedError(
        `Org unit "${req.params.id}" is defined in app-config; edit it there`,
      );
    await o.service.remove(req.params.id, by);
    res.status(204).end();
  });

  // Other plugins read the tree here with a service token.
  router.get('/internal/units', async (req, res) => {
    await o.httpAuth.credentials(req, { allow: ['service'] });
    res.json({ items: await listUnits(o) });
  });

  return router;
}
