import { readFileSync } from 'fs';
import { resolve } from 'path';
import type { Config } from '@backstage/config';
import { InputError } from '@backstage/errors';
import { ScmIntegrations } from '@backstage/integration';
import type { ScmProvider } from '@gautampachnanda101/plugin-decision-records-node';
import { readModuleConfig } from './config';
import { LocalScmProvider } from './local';
import {
  GithubAppAuthor,
  GithubScmProvider,
  JwtSigner,
  privateKeySigner,
  vaultTransitSigner,
} from './scm';

const BASE = 'decisionRecords.authoring.github.app';

const signerFrom = (
  app: Config,
  readFile: (path: string, encoding: 'utf8') => string,
): JwtSigner => {
  const privateKey = app.getOptionalString('privateKey');
  const file = app.getOptionalString('privateKeyFile');
  const signer = app.getOptionalConfig('signer');
  if ([privateKey, file, signer].filter(Boolean).length !== 1) {
    throw new InputError(
      `${BASE} needs exactly one of privateKey, privateKeyFile or signer`,
    );
  }
  if (privateKey) return privateKeySigner(privateKey);
  if (file) return privateKeySigner(readFile(file, 'utf8'));
  if (signer!.getOptionalString('type') !== 'vault-transit') {
    throw new InputError(`${BASE}.signer.type must be "vault-transit"`);
  }
  const need = (key: string): string => {
    const v = signer!.getOptionalString(key);
    if (!v) throw new InputError(`${BASE}.signer.${key} is required`);
    return v;
  };
  return vaultTransitSigner({
    address: need('address'),
    keyName: need('keyName'),
    token: need('token'),
    mount: signer!.getOptionalString('mount'),
  });
};

/**
 * The dedicated App that opens pull requests (SCM-GH-2a), from `decisionRecords.authoring.github.app`. Its key is a
 * PEM in the settings or in a file, or it stays in Vault and Vault signs (T-SCM-GH-5). Without the setting, pull
 * requests need the requesting user's own token. Errors name the setting and never carry a secret.
 * @public
 */
export function readAuthoringApp(
  config: Config,
  readFile: (path: string, encoding: 'utf8') => string = readFileSync,
): GithubAppAuthor | undefined {
  const app = config.getOptionalConfig(BASE);
  if (!app) return undefined;
  const appId = app.getOptional<string | number>('appId');
  if (appId === undefined) throw new InputError(`${BASE}.appId is required`);
  return new GithubAppAuthor({
    appId: String(appId),
    signer: signerFrom(app, readFile),
    installationId: app.getOptionalNumber('installationId'),
  });
}

/**
 * The providers the backend opens pull requests with (T-SCM-GH-13): the local one first in development, so that
 * demo pull requests are written to disk, then GitHub.
 * @public
 */
export function createAuthoringProviders(o: {
  config: Config;
  env: string | undefined;
  cwd: string;
}): ScmProvider[] {
  const mc = readModuleConfig(o.config);
  const providers: ScmProvider[] = [];
  if (mc.localRepos.enabled && o.env !== 'production') {
    providers.push(
      new LocalScmProvider({
        root: resolve(o.cwd, mc.localRepos.root),
        outDir: resolve(o.cwd, mc.localRepos.outDir),
        salt: mc.salt,
        hostAlias: mc.localRepos.hostAlias,
      }),
    );
  }
  providers.push(
    new GithubScmProvider({
      integrations: ScmIntegrations.fromConfig(o.config),
      salt: mc.salt,
      authoring: readAuthoringApp(o.config),
    }),
  );
  return providers;
}
