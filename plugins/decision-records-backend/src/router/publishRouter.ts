import type {
  HttpAuthService,
  PermissionsService,
} from '@backstage/backend-plugin-api';
import { InputError, NotAllowedError } from '@backstage/errors';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { decisionRecordPublishPermission } from '@gpachnanda/plugin-decision-records-common';
import express from 'express';
import Router from 'express-promise-router';
import { z } from 'zod';
import type { PublishService } from '../services/PublishService';

export interface PublishRouterOptions {
  httpAuth: HttpAuthService;
  permissions: PermissionsService;
  publishing: Pick<
    PublishService,
    'targets' | 'states' | 'publishRecord' | 'publishMany'
  >;
}

const parent = z
  .string()
  .regex(/^\d{1,20}$/, 'parent is the id of a page')
  .optional();
const one = z
  .object({ space: z.string().max(255).optional(), parent })
  .strict();
const many = one
  .extend({
    orgs: z
      .array(
        z
          .object({
            org: z.string().max(255),
            space: z.string().max(255).optional(),
            parent,
          })
          .strict(),
      )
      .max(100)
      .optional(),
    // never empty: an empty choice must not fall back to every record (BE-PUB-20)
    records: z
      .array(
        z
          .string()
          .max(600)
          .regex(/^(adr|rfc):[^/]+\/[^/]+$/, 'records are ADR or RFC refs'),
      )
      .min(1)
      .max(100)
      .optional(),
  })
  .strict()
  .refine(b => !(b.records && b.orgs), 'choose records or org units, not both');

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new InputError(parsed.error.issues[0].message);
  return parsed.data;
}

function recordRef(p: { kind: string; namespace: string; name: string }) {
  const kind = p.kind.toLowerCase();
  if (kind !== 'adr' && kind !== 'rfc')
    throw new InputError('Only ADR or RFC records can be published');
  return `${kind}:${p.namespace}/${p.name}`;
}

/** The publishing endpoints (SPEC-04 §4.7 and §5). */
export function publishRouter(o: PublishRouterOptions): express.Router {
  const router = Router();
  router.use(express.json({ limit: '100kb' }));

  const user = (req: express.Request) =>
    o.httpAuth.credentials(req, { allow: ['user', 'service'] });
  const publisher = async (req: express.Request) => {
    const credentials = await user(req);
    // whether the caller may publish anything at all; each record is then checked by itself in the service
    const [decision] = await o.permissions.authorizeConditional(
      [{ permission: decisionRecordPublishPermission }],
      { credentials },
    );
    if (decision.result === AuthorizeResult.DENY)
      throw new NotAllowedError(
        `Missing permission ${decisionRecordPublishPermission.name}`,
      );
    return credentials;
  };

  router.get('/publish/targets', async (req, res) => {
    await publisher(req);
    res.json(await o.publishing.targets());
  });

  router.post('/publish/:target', async (req, res) => {
    const credentials = await publisher(req);
    res.json(
      await o.publishing.publishMany(
        credentials,
        req.params.target,
        parse(many, req.body),
      ),
    );
  });

  router.get('/records/:kind/:namespace/:name/publish', async (req, res) => {
    const credentials = await user(req);
    res.json(await o.publishing.states(credentials, recordRef(req.params)));
  });

  router.post(
    '/records/:kind/:namespace/:name/publish/:target',
    async (req, res) => {
      const credentials = await publisher(req);
      res.json(
        await o.publishing.publishRecord(
          credentials,
          req.params.target,
          recordRef(req.params),
          parse(one, req.body),
        ),
      );
    },
  );

  return router;
}
