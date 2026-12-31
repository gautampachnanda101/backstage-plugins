import {
  effectiveLocation,
  resolveScopes,
} from '@gpachnanda/plugin-decision-records-common';
import type { Lifecycle } from '@gpachnanda/plugin-decision-records-common';
import type { ResolveInput, ResolvedSettings, SettingsLayer } from './types';

type Candidate<T> = [SettingsLayer, T | undefined];

/** First defined candidate, with the layer it came from. */
function first<T>(candidates: Candidate<T>[]): {
  value?: T;
  layer?: SettingsLayer;
} {
  const hit = candidates.find(([, v]) => v !== undefined);
  return hit ? { value: hit[1], layer: hit[0] } : {};
}

const unionLower = (lists: Array<string[] | undefined>): string[] => [
  ...new Set(lists.flatMap(l => l ?? []).map(t => t.toLowerCase())),
];

/**
 * The single place where effective settings are computed (ADR004, ADR013, ADR018).
 * Precedence, highest first: frontmatter, scope, repo, org, template, app, built-in.
 * @public
 */
export function resolveSettings(input: ResolveInput): ResolvedSettings {
  const { kind, app, org, repo, scope, frontmatter: fm } = input;
  const sources: Record<string, SettingsLayer> = {};
  const record = (key: string, layer?: SettingsLayer) => {
    if (layer) sources[key] = layer;
  };
  const conf = repo?.publish?.confluence;

  const location = repo?.location ?? effectiveLocation(repo);
  record('location', repo?.location ? 'repo' : 'builtin');

  const orgRef = first([
    ['frontmatter', fm?.org],
    ['scope', scope?.org],
    ['repo', repo?.org],
  ]);
  record('org', orgRef.layer);
  const owner = first([
    ['frontmatter', fm?.owner],
    ['scope', scope?.owner],
    ['repo', repo?.owner],
  ]);
  record('owner', owner.layer);

  const template = first<string>(
    [
      ['scope', scope?.template],
      ['org', org?.defaultTemplate?.[kind]],
      ['app', app.templates[kind]],
    ].filter(
      ([, id]) =>
        id !== undefined && input.templates.get(id as string)?.kind === kind,
    ) as Candidate<string>[],
  );
  record('template', template.layer);

  let warned = false;
  // the template that is known to be the record's: the one found in its text, or else the one the layers name
  const detected =
    input.detectedTemplate &&
    input.templates.get(input.detectedTemplate)?.kind === kind
      ? input.detectedTemplate
      : undefined;
  const templateForLifecycle = detected ?? template.value;
  const lifecycleCandidates: Candidate<string>[] = [
    ['scope', scope?.lifecycle],
    ['org', org?.lifecycle?.[kind]],
    [
      'template',
      templateForLifecycle
        ? input.templates.get(templateForLifecycle)?.defaultLifecycle
        : undefined,
    ],
    ['app', app.lifecycles[kind]],
  ];
  let lifecycle: Lifecycle | undefined;
  for (const [layer, id] of lifecycleCandidates) {
    if (id === undefined) continue;
    const found = input.lifecycles.get(id);
    if (found && found.kind === kind) {
      lifecycle = found;
      record('lifecycle', layer);
      break;
    }
    warned = true;
  }
  if (!lifecycle) {
    lifecycle = input.lifecycles.defaultFor(kind);
    record('lifecycle', 'builtin');
  }

  const mode = first([
    ['repo', repo?.authoring?.mode],
    ['org', org?.authoringMode],
    ['app', app.authoring.mode],
  ]);
  const target = first([
    ['repo', repo?.authoring?.target],
    ['org', org?.authoringTarget],
    ['app', app.authoring.target],
  ]);
  record('authoringMode', mode.layer);
  record('authoringTarget', target.layer);

  const enabled = first([
    ['repo', conf?.enabled],
    ['org', org?.confluence?.enabled],
    ['app', app.confluence.enabled],
  ]);
  const cmode = first([
    ['repo', conf?.mode],
    ['org', org?.confluence?.mode],
    ['app', app.confluence.mode],
  ]);
  const repoSpace =
    conf?.space && app.confluence.allowedSpaces.includes(conf.space)
      ? conf.space
      : undefined;
  const space = first([
    ['repo', repoSpace],
    ['org', org?.confluence?.space],
    ['app', app.confluence.defaultSpace],
  ]);
  const allowPrivate = first([
    ['org', org?.confluence?.allowPrivate],
    ['app', app.confluence.allowPrivate],
  ]);
  record('confluenceEnabled', enabled.layer);
  record('confluenceMode', cmode.layer);
  record('confluenceSpace', space.layer);
  record('confluenceAllowPrivate', allowPrivate.layer);

  record('numbering', scope ? 'scope' : 'builtin');
  record('numberingScope', scope ? 'scope' : 'builtin');
  const decisionFor = [
    ...new Set([
      ...(fm?.links?.decisionFor ?? []),
      ...(scope?.decisionFor ?? []),
    ]),
  ];

  return {
    kind,
    scopeId: scope?.id ?? resolveScopes(undefined)[0].id,
    location,
    org: orgRef.value,
    owner: owner.value,
    tags: unionLower([fm?.tags, scope?.tags, repo?.tags]),
    decisionFor,
    template: template.value,
    lifecycle,
    numbering: scope?.numbering ?? 'sequential',
    numberingScope: scope?.numberingScope ?? 'scope',
    authoring: { mode: mode.value as 'pr', target: target.value as 'ask' },
    publish: {
      confluence: {
        enabled: enabled.value as boolean,
        mode: cmode.value as 'auto',
        space: space.value,
        parentPageId: conf?.parentPageId,
        allowPrivate: allowPrivate.value as boolean,
      },
    },
    sources,
    warnings: warned ? ['UNKNOWN_LIFECYCLE'] : [],
  };
}
