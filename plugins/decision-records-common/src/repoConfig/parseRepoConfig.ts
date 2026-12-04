import { parseDocument } from 'yaml';
import { LIMIT_REPO_CONFIG_BYTES, utf8Length } from './limits';
import { RepoConfig, repoConfigSchema } from './schema';

/**
 * Parses `.backstage/decisions.yaml` safely: core YAML schema, bounded aliases, no custom tags,
 * strict keys, relative paths only (COM-CFG-1 … COM-CFG-4).
 * @public
 */
export function parseRepoConfig(yamlText: string): {
  config?: RepoConfig;
  errors: string[];
} {
  if (utf8Length(yamlText) > LIMIT_REPO_CONFIG_BYTES) {
    return { errors: ['REPO_CONFIG_TOO_LARGE'] };
  }
  const doc = parseDocument(yamlText, { schema: 'core', uniqueKeys: true });
  const syntax = [...doc.errors, ...doc.warnings];
  if (syntax.length) {
    return { errors: syntax.map(e => `yaml: ${e.message.split('\n')[0]}`) };
  }
  let value: unknown;
  try {
    value = doc.toJS({ maxAliasCount: 50 }) ?? {};
  } catch (e) {
    return { errors: [`yaml: ${(e as Error).message}`] };
  }
  const parsed = repoConfigSchema.safeParse(value);
  if (!parsed.success) {
    return {
      errors: parsed.error.issues.map(
        i => `${i.path.join('.') || '(root)'}: ${i.message}`,
      ),
    };
  }
  return { config: parsed.data, errors: [] };
}
