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
    /** How pull requests are opened. */
    authoring?: {
      github?: {
        /**
         * A dedicated GitHub App that opens the pull requests (never the App that Backstage reads with). Give it
         * exactly one of `privateKey`, `privateKeyFile` or `signer`.
         */
        app?: {
          appId: string | number;
          /** the installation to use; found from the repository when it is not set */
          installationId?: number;
          /** the App's private key, in PEM form
           * @visibility secret */
          privateKey?: string;
          /** a file that holds the App's private key, for example a mounted secret */
          privateKeyFile?: string;
          /** keeps the key in a vault, and has the vault sign (nothing secret is then in these settings except the token) */
          signer?: {
            type: 'vault-transit';
            /** for example `https://vault.example.com:8200` */
            address: string;
            /** the Transit key that holds the App's private key */
            keyName: string;
            /** where the Transit engine is mounted; defaults to `transit` */
            mount?: string;
            /** a Vault token that may only sign with that key
             * @visibility secret */
            token: string;
          };
        };
      };
    };
    defaults?: {
      authoring?: {
        mode?: 'readonly' | 'pr' | 'db';
        target?: 'central' | 'component' | 'ask';
      };
      templates?: { ADR?: string; RFC?: string };
      lifecycles?: { ADR?: string; RFC?: string };
      /**
       * A template id to the id of the lifecycle that reads the status of its records, in place of the lifecycle the
       * template brings. Only `gareth-morgan` and `edgex` bring one. The lifecycle must be of the template's kind.
       */
      templateLifecycles?: { [templateId: string]: string };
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
    /** What the scan leaves out. */
    scan?: {
      /** Files that only say "Moved to ..." are not records (CAT-SCAN-11). */
      stubs?: {
        /** Default true. */
        enabled?: boolean;
        /** A longer body is always a record (default 400). */
        maxChars?: number;
        /** Replace the built-in start-of-body patterns (case-insensitive). */
        patterns?: string[];
      };
    };
    privacy?: {
      /**
       * Salt for hashing SCM logins; at least 8 characters.
       * @visibility secret
       */
      identitySalt?: string;
      /**
       * Keep the clear GitHub login of authors, reviewers and commenters next to its hash, so that the
       * engagement views can show who took part (ADR026). Default true; set false and names are shown only for people
       * that a catalog User maps to. Comment text and emails are never stored.
       */
      showLogins?: boolean;
    };
    /** Development only: read repositories from local checkouts. Ignored when NODE_ENV=production. */
    dev?: {
      localRepos?: {
        enabled?: boolean;
        root?: string;
        outDir?: string;
        hostAlias?: string;
        /** how the checkouts count for publishing; private when not set */
        visibility?: 'public' | 'internal' | 'private';
        /** `owner/name` repositories read from the real provider while the rest come from folders */
        live?: string[];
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
  /** Settings shared with Tech Insights. */
  techInsights?: {
    /** The repository facts of every Component with a source location (ADR027). */
    repositoryInsights?: {
      /** Read repositories and write their facts. @default true */
      enabled?: boolean;
      /** Days of history the facts cover, 7 to 365. @default 90 */
      windowDays?: number;
      /** Days without a commit before a branch counts as stale, 1 to 365. @default 30 */
      staleBranchDays?: number;
      /** How many hotspot files to keep per repository, 1 to 50. @default 10 */
      hotspotCount?: number;
      /** The most repositories one run reads, 1 to 1000. @default 200 */
      maxRepositories?: number;
      /** An unchanged repository is read again after this many hours, 1 to 168. @default 24 */
      refreshHours?: number;
      /** Repositories read at the same time, 1 to 16. @default 4 */
      concurrency?: number;
      /** Optional: read coverage and the quality gate from SonarQube or Codecov. Off unless configured. */
      quality?: {
        /** Which service to read. */
        kind: 'sonarqube' | 'codecov';
        /** Its base URL. */
        url: string;
        /**
         * An access token that may only read. Never logged or returned.
         * @visibility secret
         */
        token: string;
      };
    };
  };
}
