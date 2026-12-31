/*
 * Copyright 2026 The Backstage Authors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import {
  applyTemplateLifecycles,
  LifecycleRegistry,
  TemplateRegistry,
} from '@gpachnanda/plugin-decision-records-common';
import { AppDefaults, RepoRef } from '@gpachnanda/plugin-decision-records-node';
import { LocalRepoFiles } from '../files';
import { LocalScmProvider } from '../local';
import { createParseCache } from './parseCache';
import { ScanDeps, scanRepo } from './scanRepo';

const FILL =
  'Lorem ipsum dolor sit amet, consectetur adipiscing elit sed do eiusmod.';
const repo: RepoRef = {
  scm: 'github',
  host: 'github.com',
  owner: 'acme',
  name: 'arch',
  defaultBranch: 'main',
};
/** a record as Gareth Morgan's template has it, and as people write it: no front matter, the status in its own section */
const morgan = (title: string, status: string) =>
  `# ${title}\n\n## Status\n\n${status}\n\n## Context\n\n${FILL}\n\n## Decided Approach\n\n${FILL}\n\n## Consequences\n\n${FILL}\n`;
const EXAMPLES = join(__dirname, '../../../../examples/decision-formats');

describe('the lifecycle that a template brings, in every layout of repository', () => {
  let root: string;
  let out: string;
  const put = (path: string, content: string) => {
    const abs = join(root, 'acme', 'arch', path);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, content);
  };
  const app: AppDefaults = {
    authoring: { mode: 'pr', target: 'ask' },
    templates: { ADR: 'madr-4-full', RFC: 'rfc-rust' },
    lifecycles: {},
    confluence: {
      enabled: false,
      mode: 'auto',
      allowedSpaces: [],
      allowPrivate: false,
    },
  };
  const scan = async (over: Partial<ScanDeps> = {}) => {
    const r = await scanRepo(
      repo,
      {
        provider: new LocalScmProvider({ root, outDir: out, salt: 'salt' }),
        files: new LocalRepoFiles(root),
        templates: new TemplateRegistry(),
        lifecycles: new LifecycleRegistry(),
        app,
        units: [],
        rules: [],
        namespace: 'default',
        repoSlug: 'arch',
        cache: createParseCache(100),
        logger: { warn: jest.fn() },
        ...over,
      },
      {},
    );
    if (r.skipped) throw new Error('unexpected skip');
    return Object.fromEntries(
      r.records.map(x => [x.entity.metadata.name, x.entity.spec]),
    );
  };

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'dr-tl-'));
    out = mkdtempSync(join(tmpdir(), 'dr-tl-out-'));
    mkdirSync(join(root, 'acme', 'arch'), { recursive: true });
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
    rmSync(out, { recursive: true, force: true });
  });

  it('T-CAT-SCAN-14 reads ACTIVE as accepted in a component repository, where the ADRs are in docs/adr and nothing is configured', async () => {
    put('docs/adr/0001-use-queues.md', morgan('Use queues', 'ACTIVE'));
    put(
      'docs/adr/0002-old-way.md',
      morgan('The old way', 'DEPRECATED by [0001]'),
    );
    put('docs/adr/0003-maybe.md', morgan('Maybe', 'DRAFT'));
    const r = await scan();
    expect(r['arch-adr-0001']).toMatchObject({
      template: 'gareth-morgan',
      lifecycle: 'gareth-morgan',
      status: 'active',
      statusCategory: 'accepted',
      location: 'service',
    });
    expect(r['arch-adr-0002']).toMatchObject({
      status: 'deprecated',
      statusCategory: 'retired',
    });
    expect(r['arch-adr-0003']).toMatchObject({
      status: 'draft',
      statusCategory: 'open',
    });
    for (const spec of Object.values(r)) {
      expect(spec.warnings ?? []).not.toContainEqual(
        expect.objectContaining({ code: 'UNKNOWN_STATUS' }),
      );
    }
  });

  it('T-CAT-SCAN-14 reads ACTIVE as accepted in a central repository that lists its folders', async () => {
    put(
      '.backstage/decisions.yaml',
      'location: central\nrecords:\n  - { id: payments, kind: ADR, path: decisions/payments }\n  - { id: rfcs, kind: RFC, path: rfcs }\n',
    );
    put(
      'decisions/payments/0001-use-queues.md',
      morgan('Use queues', 'ACTIVE'),
    );
    put(
      'rfcs/0002-a-proposal.md',
      `---\nstatus: review\n---\n# A proposal\n\n## Summary\n\n${FILL}\n\n## Motivation\n\n${FILL}\n`,
    );
    const r = await scan();
    expect(r['arch-payments-adr-0001']).toMatchObject({
      template: 'gareth-morgan',
      status: 'active',
      statusCategory: 'accepted',
      location: 'central',
      scope: 'payments',
    });
    // an RFC next to it keeps the RFC lifecycle
    expect(r['arch-rfcs-rfc-0002']).toMatchObject({
      lifecycle: 'rfc-default',
      status: 'review',
    });
  });

  it('T-CAT-SCAN-14 reads every layout of the examples, in a component repository and in a central one', async () => {
    const files = readdirSync(EXAMPLES).filter(f => f.endsWith('.md'));
    expect(files).toHaveLength(5);
    for (const f of files) {
      put(`docs/adr/${f}`, readFileSync(join(EXAMPLES, f), 'utf8'));
    }
    const component = await scan();
    rmSync(join(root, 'acme', 'arch', 'docs'), { recursive: true });
    put(
      '.backstage/decisions.yaml',
      'location: central\nrecords:\n  - { id: formats, kind: ADR, path: decisions/formats }\n',
    );
    for (const f of files) {
      put(`decisions/formats/${f}`, readFileSync(join(EXAMPLES, f), 'utf8'));
    }
    const central = await scan({ cache: createParseCache(100) });
    const expected = ['edgex', 'gareth-morgan', 'gig-cymru', 'itd', 'arc42'];
    for (const [layout, found] of [
      ['service', component],
      ['central', central],
    ] as const) {
      expect(
        Object.values(found)
          .map(s => s.template)
          .sort(),
      ).toEqual([...expected].sort());
      for (const spec of Object.values(found)) {
        expect(spec.location).toBe(layout);
        expect(spec.completeness).toBe(1);
        expect(spec.statusCategory).toMatch(/accepted|open/);
        expect((spec.warnings ?? []).map(w => w.code)).not.toContain(
          'UNKNOWN_STATUS',
        );
      }
      // this example has no front matter: ACTIVE under Status is all it says
      expect(
        Object.values(found).find(s => s.template === 'gareth-morgan')?.status,
      ).toBe('active');
    }
  });

  it('T-CAT-SCAN-14 leaves a record in another layout on the default lifecycle', async () => {
    put(
      'docs/adr/0001-use-x.md',
      `---\nstatus: accepted\n---\n# Use X\n\n## Context and Problem Statement\n\n${FILL}\n\n## Considered Options\n\n${FILL}\n\n## Decision Outcome\n\n${FILL}\n`,
    );
    const r = await scan();
    expect(r['arch-adr-0001']).toMatchObject({
      template: 'madr-4-minimal',
      lifecycle: 'adr-default',
      status: 'accepted',
    });
  });

  it('T-CAT-SCAN-14 lets configuration give a template another lifecycle, and lets a folder choose its own over both', async () => {
    const lifecycles = new LifecycleRegistry([
      ...new LifecycleRegistry().list(),
      {
        id: 'acme-flow',
        kind: 'ADR',
        title: 'Acme flow',
        initial: 'raised',
        statuses: [
          { id: 'raised', label: 'Raised', category: 'open' },
          { id: 'active', label: 'Live', category: 'accepted' },
        ],
      },
    ]);
    const templates = new TemplateRegistry();
    applyTemplateLifecycles(templates, lifecycles, {
      'gareth-morgan': 'acme-flow',
    });
    put('docs/adr/0001-use-queues.md', morgan('Use queues', 'ACTIVE'));
    const configured = await scan({ lifecycles, templates });
    expect(configured['arch-adr-0001']).toMatchObject({
      lifecycle: 'acme-flow',
      status: 'active',
    });

    put(
      '.backstage/decisions.yaml',
      'records:\n  - { id: here, kind: ADR, path: docs/adr, lifecycle: adr-default }\n',
    );
    const folder = await scan({
      lifecycles,
      templates,
      cache: createParseCache(100),
    });
    expect(folder['arch-here-adr-0001'].lifecycle).toBe('adr-default');
  });
});
