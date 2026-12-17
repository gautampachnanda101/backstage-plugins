export interface Config {
  decisionRecords?: {
    publishers?: {
      /** Mirrors records to Confluence as read-only pages. Git stays the source of truth. */
      confluence?: {
        /** Global kill switch. Nothing is published while this is false (default: false). */
        enabled?: boolean;
        /** Address of Confluence, for example https://acme.atlassian.net/wiki */
        baseUrl: string;
        /** `cloud` or `datacenter` (default: cloud). */
        deployment?: 'cloud' | 'datacenter';
        auth: {
          /** Atlassian Cloud: either `email` and `apiToken`, or `oauth`. */
          cloud?: {
            /**
             * The site's cloud id. When set, calls go through `api.atlassian.com`, which `oauth` and a scoped API
             * token need. Find it at `https://your-site.atlassian.net/_edge/tenant_info`.
             */
            cloudId?: string;
            /** The service account's email, with `apiToken`. */
            email?: string;
            /** @visibility secret */
            apiToken?: string;
            /** A service account's OAuth 2.0 credential (client credentials). */
            oauth?: {
              clientId: string;
              /** @visibility secret */
              clientSecret: string;
            };
          };
          /** Data Center: a personal access token. */
          datacenter?: {
            /** @visibility secret */
            pat: string;
          };
        };
        /** The space keys the module may write to. It never writes anywhere else. */
        allowedSpaces: string[];
        /** The space used when an org unit does not name one. It must be in allowedSpaces. */
        defaultSpace?: string;
        /** `auto` publishes changed records on the schedule below; `manual` only when someone asks (default: manual). */
        mode?: 'auto' | 'manual';
        /**
         * When `mode` is `auto`, how often changed records are published, as a Backstage schedule: a `cron` expression
         * or a `frequency` (default: every 10 minutes). An org unit can set its own `mode`, so one org can follow the
         * schedule while another is published by hand.
         */
        schedule?: unknown;
        /** Labels added to every published page, next to the record's tags (default: architecture-decision, backstage-managed). */
        labels?: string[];
        /** Where pages go below the space. Placeholders: {org} {subOrg} {team} {repo} {kind}. */
        pageTree?: string;
        /** The page title. Placeholders: {KIND} {kind} {number} {title}. */
        titlePattern?: string;
        /** Digits a record number is padded to in titles. Default 4. */
        numberWidth?: number;
        /** What to do when a page was changed in Confluence: `overwrite-and-audit` or `stop`. */
        onDrift?: 'overwrite-and-audit' | 'stop';
        /** Restrict edits of published pages to the service account (default: false). */
        lockEdits?: boolean;
        /** Draw diagrams with the draw.io macro (default: false). */
        useDrawioMacro?: boolean;
        /**
         * Where readers reach Backstage, for the link on each published page (default: `app.baseUrl`).
         * @visibility backend
         */
        backstageUrl?: string;
        /**
         * Diagram types drawn by a Confluence app instead of as an attached image: the app's macro is given the
         * diagram source as its body. Keys are diagram types such as `mermaid` or `plantuml`.
         */
        diagramMacros?: {
          [type: string]: {
            name: string;
            parameters?: { [name: string]: string };
          };
        };
        /** Where an org unit's records go, by unit id; inherited by the units below it. */
        orgs?: {
          [unit: string]: {
            space?: string;
            parentPageId?: string;
            /** Confluence groups that may read this unit's private records. */
            readGroups?: string[];
          };
        };
        /** Records of private repositories. Off unless the owner of this Backstage turns it on. */
        privateRepos?: {
          /** Publish them (default: false). */
          publish?: boolean;
          /**
           * Who may then read a page: `groups` restricts each page to the groups named here or by the org unit
           * (default); `space` adds no restriction, so everyone who can read the space can read the page.
           */
          access?: 'groups' | 'space';
          /** Confluence groups that may read private records, when the org unit names none. */
          groups?: string[];
        };
        /** How many pages are published at the same time (default: 2). */
        concurrency?: number;
      };
    };
  };
}
