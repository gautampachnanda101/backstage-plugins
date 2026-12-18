import { InputError, NotAllowedError } from '@backstage/errors';
import {
  DecisionKind,
  LifecycleRegistry,
  TemplateRegistry,
  DEFAULT_FILE_PATTERN,
  formatFileName,
  renderSkeleton,
  slug,
} from '@gpachnanda/plugin-decision-records-common';
import {
  OpenPullRequestResult,
  RepoRef,
  ScmProvider,
  repoKey,
} from '@gpachnanda/plugin-decision-records-node';

/** What the wizard sends to propose a record (BE-AUTH). */
export interface AuthoringRequest {
  kind: DecisionKind;
  templateId: string;
  target: 'central' | 'component' | 'both';
  componentRef?: string;
  centralRepo?: string;
  scopeId?: string;
  title: string;
  status?: string;
  owner?: string;
  decisionFor?: string[];
  /** cryptographic algorithms the record chooses */
  crypto?: string[];
  implementsRfc?: string;
  tags?: string[];
  sections: Record<string, string>;
}

export interface AuthoringDeps {
  scm: {
    forRepo(
      repo: RepoRef,
    ): Pick<ScmProvider, 'openPullRequest' | 'canOpenPullRequests'>;
  };
  lifecycles: LifecycleRegistry;
  templates: TemplateRegistry;
  mode: 'readonly' | 'pr' | 'db';
  /** repository keys (`host/owner/name`, lower case) that may receive pull requests */
  allowedRepos: string[];
  resolveRepo(
    req: Pick<AuthoringRequest, 'componentRef' | 'centralRepo'>,
    which: 'central' | 'component',
  ): Promise<RepoRef>;
  /** numbers already used in the scope, in git and in open pull requests */
  existingNumbers(repo: RepoRef, kind: DecisionKind): Promise<number[]>;
  cache: {
    get(key: string): Promise<unknown>;
    set(key: string, value: unknown, options: { ttl: number }): Promise<void>;
  };
  audit(id: string, meta: Record<string, unknown>): Promise<void>;
  recordUrl(repo: RepoRef, branch: string, path: string): string;
  now(): Date;
}

/** Why a pull request cannot be proposed (BE-AUTH-11). @public */
export type ProposeRefusal =
  | 'readonly'
  | 'draft-only'
  | 'no-repository'
  | 'repository-not-allowed'
  | 'no-identity'
  | 'read-only'
  | 'no-permission';

const RESERVE_MS = 10 * 60 * 1000;
const DIRS: Record<DecisionKind, string> = {
  ADR: 'docs/adr',
  RFC: 'docs/rfcs',
};

// a line break or another control character would add a front matter key or a commit trailer (T-BE-AUTH-10)
const hasControl = (value: string) =>
  [...value].some(ch => {
    const c = ch.codePointAt(0)!;
    // C0 controls, DEL, NEL, and the Unicode line and paragraph separators
    return c < 0x20 || c === 0x7f || c === 0x85 || c === 0x2028 || c === 0x2029;
  });
// a comma or a bracket ends an item of the flow list that a tag or a link is written in
const LIST_BREAK = /[,[\]]/;

/** Refuses what would change the shape of the front matter or the commit message instead of being a value in it. */
function assertPlain(req: AuthoringRequest): void {
  const single: Array<[string, string | undefined]> = [
    ['title', req.title],
    ['owner', req.owner],
    ['implementsRfc', req.implementsRfc],
    ['status', req.status],
  ];
  const items: Array<[string, string[] | undefined]> = [
    ['tags', req.tags],
    ['decisionFor', req.decisionFor],
    ['crypto', req.crypto],
  ];
  for (const [name, value] of single) {
    if (value !== undefined && hasControl(value))
      throw new InputError(
        `${name} must be a single line without control characters`,
      );
  }
  for (const [name, values] of items) {
    for (const value of values ?? []) {
      if (hasControl(value))
        throw new InputError(
          `${name} must be a single line without control characters`,
        );
      if (LIST_BREAK.test(value))
        throw new InputError(
          `${name} must not contain commas or square brackets`,
        );
    }
  }
}

/** Replaces the body under `heading`, which the template's skeleton always contains. */
function fillSection(markdown: string, heading: string, body: string): string {
  const lines = markdown.split('\n');
  const at = lines.findIndex(l =>
    new RegExp(
      `^#{1,6}\\s+${heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`,
      'i',
    ).test(l),
  );
  // the sentinel heading ends the last section
  const end = [...lines, '#'].findIndex(
    (l, i) => i > at && /^#{1,6}\s?/.test(l),
  );
  return [...lines.slice(0, at + 1), '', body, '', ...lines.slice(end)].join(
    '\n',
  );
}

/** Opens pull requests that add a new ADR or RFC (ADR004: git is the source of truth). */
export class AuthoringService {
  private chain: Promise<unknown> = Promise.resolve();

  constructor(private readonly deps: AuthoringDeps) {}

  /**
   * Whether a pull request can be opened for a component's repository, so a screen can switch its button off, and
   * why not (BE-AUTH-11). It never opens anything.
   */
  async capability(
    req: {
      componentRef?: string;
    },
    userToken?: string,
  ): Promise<{ canPropose: boolean; reason?: ProposeRefusal }> {
    const d = this.deps;
    if (d.mode === 'readonly') return { canPropose: false, reason: 'readonly' };
    if (d.mode === 'db') return { canPropose: false, reason: 'draft-only' };
    let repo: RepoRef;
    try {
      repo = await d.resolveRepo(req, 'component');
    } catch (e) {
      if (e instanceof InputError)
        return { canPropose: false, reason: 'no-repository' };
      throw e;
    }
    if (!d.allowedRepos.includes(repoKey(repo)))
      return { canPropose: false, reason: 'repository-not-allowed' };
    const access = await d.scm
      .forRepo(repo)
      .canOpenPullRequests?.(repo, userToken);
    if (access && !access.allowed)
      return { canPropose: false, reason: access.reason };
    return { canPropose: true };
  }

  async openPr(
    req: AuthoringRequest,
    userRef: string,
    options: { export?: boolean; userToken?: string } = {},
  ): Promise<{ prs: OpenPullRequestResult[] }> {
    const d = this.deps;
    if (d.mode === 'readonly')
      throw new NotAllowedError('Authoring is read-only for this target');
    if (d.mode === 'db' && !options.export)
      throw new InputError(
        'This target keeps proposals as a draft; save a draft, then export it',
      );

    assertPlain(req);
    const template = d.templates.get(req.templateId);
    if (!template || template.kind !== req.kind)
      throw new InputError(
        `Template "${req.templateId}" does not exist for ${req.kind}`,
      );
    const lifecycle = d.lifecycles.defaultFor(req.kind);
    const status = req.status ?? lifecycle.initial;
    // a lifecycle without transitions allows any of its statuses; otherwise only the first steps from `initial`
    const allowed = lifecycle.transitions
      ? [lifecycle.initial, ...(lifecycle.transitions[lifecycle.initial] ?? [])]
      : lifecycle.statuses.map(s => s.id);
    if (!allowed.includes(status))
      throw new InputError(
        `Status "${status}" is not allowed for a new ${
          req.kind
        }; use one of ${allowed.join(', ')}`,
      );
    const given = (heading: string, aliases: string[] = []) =>
      [heading, ...aliases].some(h => req.sections[h]?.trim());
    const missing = template.sections
      .filter(s => s.required && s.heading.toLowerCase() !== 'status')
      .filter(s => !given(s.heading, s.aliases))
      .map(s => s.heading);
    if (missing.length)
      throw new InputError(`Missing required sections: ${missing.join(', ')}`);

    const targets: Array<'component' | 'central'> =
      req.target === 'both' ? ['component', 'central'] : [req.target];
    const repos = await Promise.all(targets.map(t => d.resolveRepo(req, t)));
    for (const repo of repos) {
      if (!d.allowedRepos.includes(repoKey(repo)))
        throw new NotAllowedError(
          `Repository ${repoKey(repo)} is not allowed to receive proposals`,
        );
    }

    const number = await this.reserve(repos[0], req.kind);
    const date = d.now().toISOString().slice(0, 10);
    // the template says where its records live and how their files are named (CNV-VOC-1)
    const fileName = formatFileName(
      template.naming?.pattern ?? DEFAULT_FILE_PATTERN,
      {
        number,
        slug: slug(req.title).slice(0, 40).replace(/-+$/, ''),
        date,
      },
    );
    const stem = fileName.replace(/\.md$/, '');
    const branchName = `${req.kind.toLowerCase()}/${stem}`;
    const path = `${template.naming?.directory ?? DIRS[req.kind]}/${fileName}`;
    const id = `${req.kind.toLowerCase()}-${slug(stem)}`;

    const build = (canonical?: string) => {
      const fm = [
        '---',
        `id: ${id}`,
        `status: ${status}`,
        `date: ${date}`,
        ...(req.owner ? [`owner: ${req.owner}`] : []),
        ...(req.tags?.length ? [`tags: [${req.tags.join(', ')}]`] : []),
        ...(req.decisionFor?.length
          ? [`decision-for: [${req.decisionFor.join(', ')}]`]
          : []),
        ...(req.crypto?.length ? [`crypto: [${req.crypto.join(', ')}]`] : []),
        ...(req.implementsRfc ? [`implements-rfc: ${req.implementsRfc}`] : []),
        ...(canonical ? [`canonical: ${canonical}`] : []),
        `template: ${template.id}`,
        '---',
        '',
      ].join('\n');
      let body = renderSkeleton(template, {
        title: req.title,
        owner: req.owner ?? '',
        status,
        date,
      }).replace(/^---\n[\s\S]*?\n---\n+/, '');
      for (const s of template.sections) {
        const text = [s.heading, ...(s.aliases ?? [])]
          .map(h => req.sections[h])
          .find(v => v?.trim());
        if (text) body = fillSection(body, s.heading, text.trim());
      }
      const content = `${fm}${body.trimEnd()}\n`;
      return content;
    };

    const prs: OpenPullRequestResult[] = [];
    for (const repo of repos) {
      const content = build(prs[0]?.url);
      const coAuthor = userRef.split('/').pop();
      let pr: OpenPullRequestResult;
      try {
        pr = await d.scm.forRepo(repo).openPullRequest({
          repo,
          onBehalfOfToken: options.userToken,
          branchName,
          title: `${req.kind}: ${req.title}`,
          body: [
            `Proposed via Backstage by \`${userRef}\``,
            '',
            `Record: ${d.recordUrl(repo, branchName, path)}`,
            '',
            'Required sections:',
            ...template.sections
              .filter(s => s.required)
              .map(s => `- [ ] ${s.heading}`),
          ].join('\n'),
          commitMessage: `${req.kind.toLowerCase()}: add ${
            req.title
          }\n\nCo-authored-by: ${coAuthor} <${coAuthor}@users.noreply.backstage.io>`,
          files: [{ path, content }],
        });
      } catch {
        // the provider's message may carry a token, so it is never passed on
        throw new InputError(
          `Could not open the pull request in ${repoKey(
            repo,
          )}; check the integration settings`,
        );
      }
      prs.push(pr);
      await d.audit('record-pr-open', {
        repoKey: repoKey(repo),
        prUrl: pr.url,
        kind: req.kind,
      });
    }
    return { prs };
  }

  /** max(number in git, number in open PR branches) + 1, held for ten minutes (BE-AUTH-3). Serialised per process. */
  private reserve(repo: RepoRef, kind: DecisionKind): Promise<number> {
    const run = this.chain.then(async () => {
      const used = await this.deps.existingNumbers(repo, kind);
      let n = Math.max(0, ...used) + 1;
      for (;;) {
        const key = `reserve:${repoKey(repo)}:${kind}:${n}`;
        if (!(await this.deps.cache.get(key))) {
          await this.deps.cache.set(key, true, { ttl: RESERVE_MS });
          return n;
        }
        n += 1;
      }
    });
    this.chain = run.catch(() => undefined);
    return run;
  }
}
