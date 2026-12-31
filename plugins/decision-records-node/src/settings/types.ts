import type {
  DecisionKind,
  Lifecycle,
  LifecycleRegistry,
  ParsedRecord,
  RepoConfig,
  RepoScope,
  TemplateRegistry,
} from '@gpachnanda/plugin-decision-records-common';

/** @public */
export interface OrgUnitSettings {
  authoringMode?: 'readonly' | 'pr' | 'db';
  authoringTarget?: 'central' | 'component' | 'ask';
  defaultTemplate?: Partial<Record<DecisionKind, string>>;
  lifecycle?: Partial<Record<DecisionKind, string>>;
  confluence?: {
    space?: string;
    enabled?: boolean;
    mode?: 'auto' | 'manual';
    allowPrivate?: boolean;
    parentPageId?: string;
  };
}

/** @public */
export interface AppDefaults {
  authoring: {
    mode: 'readonly' | 'pr' | 'db';
    target: 'central' | 'component' | 'ask';
  };
  templates: Partial<Record<DecisionKind, string>>;
  lifecycles: Partial<Record<DecisionKind, string>>;
  confluence: {
    enabled: boolean;
    mode: 'auto' | 'manual';
    allowedSpaces: string[];
    defaultSpace?: string;
    allowPrivate: boolean;
  };
}

/** @public */
export type SettingsLayer =
  | 'frontmatter'
  | 'scope'
  | 'repo'
  | 'org'
  | 'template'
  | 'app'
  | 'builtin';

/** @public */
export interface ResolvedSettings {
  kind: DecisionKind;
  scopeId: string;
  location: 'central' | 'service';
  org?: string;
  owner?: string;
  tags: string[];
  decisionFor: string[];
  template?: string;
  lifecycle: Lifecycle;
  numbering: 'sequential' | 'date' | 'none';
  numberingScope: 'directory' | 'scope' | 'repo';
  authoring: {
    mode: 'readonly' | 'pr' | 'db';
    target: 'central' | 'component' | 'ask';
  };
  publish: {
    confluence: {
      enabled: boolean;
      mode: 'auto' | 'manual';
      space?: string;
      parentPageId?: string;
      allowPrivate: boolean;
    };
  };
  /** which layer supplied each resolved key (for the UI's "why is this set?") */
  sources: Record<string, SettingsLayer>;
  warnings: Array<'UNKNOWN_LIFECYCLE'>;
}

/** @public */
export interface ResolveInput {
  kind: DecisionKind;
  app: AppDefaults;
  lifecycles: LifecycleRegistry;
  templates: TemplateRegistry;
  org?: OrgUnitSettings;
  repo?: RepoConfig;
  scope?: RepoScope;
  frontmatter?: Partial<ParsedRecord>;
  /**
   * The template the parser found in the record's text. Its lifecycle reads the record's status, ahead of the app
   * default template, which only names a template for a record that detection cannot place (NODE-SET-11).
   * @public
   */
  detectedTemplate?: string;
}
