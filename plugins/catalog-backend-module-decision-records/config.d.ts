export interface Config {
  /** Settings of the decision-records plugins. */
  decisionRecords?: {
    catalog?: { /** @default default */ namespace?: string };
    /** Scan schedule of the entity provider (default: every 30 minutes). */
    schedule?: unknown;
    discovery?: {
      /** @default 8 */ concurrency?: number;
      /** Repositories to scan: a URL, or a URL with an optional ref and an inline repo config (same schema as .backstage/decisions.yaml). */
      repos?: Array<string | { url: string; ref?: string; config?: unknown }>;
      /** Globs on `host/owner/name` to leave out. */
      exclude?: string[];
      targets?: Array<
        | { kind: 'github-org'; host: string; org: string; topics?: string[] }
        | {
            kind: 'gitlab-group';
            host: string;
            group: string;
            includeSubgroups?: boolean;
          }
        | {
            kind: 'bitbucket-workspace';
            host: string;
            workspace: string;
            project?: string;
          }
        | {
            kind: 'azure-project';
            host: string;
            organization: string;
            project: string;
          }
      >;
    };
    defaults?: {
      authoring?: {
        mode?: 'readonly' | 'pr' | 'db';
        target?: 'central' | 'component' | 'ask';
      };
      templates?: { ADR?: string; RFC?: string };
      lifecycles?: { ADR?: string; RFC?: string };
    };
    /** Extra lifecycles (statuses are configuration, ADR018). */
    lifecycles?: unknown[];
    /** Extra templates. */
    templates?: unknown[];
    taxonomy?: { tags?: string[] };
    /**
     * Checks on records, from the widest level to the narrowest: `disabled` and `custom` apply to all records,
     * `kinds.ADR` / `kinds.RFC` to a kind, and `types.<id>` (with its `kind`) to a record type. A template adds its own.
     */
    rules?: unknown;
    publishers?: {
      confluence?: {
        enabled?: boolean;
        mode?: 'auto' | 'manual';
        allowedSpaces?: string[];
        defaultSpace?: string;
      };
    };
    privacy?: {
      /**
       * Salt for hashing SCM logins; at least 8 characters.
       * @visibility secret
       */
      identitySalt?: string;
    };
    /** Development only: read repositories from local checkouts. Ignored when NODE_ENV=production. */
    dev?: {
      localRepos?: {
        enabled?: boolean;
        root?: string;
        outDir?: string;
        hostAlias?: string;
      };
    };
    /** Org units defined in config (merged with those managed in the UI). */
    orgRules?: Array<{
      unit: string;
      kind:
        | 'central-path'
        | 'github-topic'
        | 'gitlab-group'
        | 'bitbucket-project'
        | 'azure-project';
      value: string;
      priority?: number;
    }>;
  };
}
