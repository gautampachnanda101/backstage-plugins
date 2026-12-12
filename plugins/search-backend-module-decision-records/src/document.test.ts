import { LifecycleRegistry } from '@gpachnanda/plugin-decision-records-common';
import { toDocument } from './document';

const NOW = new Date('2026-12-01T00:00:00Z');
const lifecycles = new LifecycleRegistry();
const entity = (extra: any = {}, meta: any = {}) =>
  ({
    apiVersion: 'decisions.backstage.io/v1alpha1',
    kind: 'ADR',
    metadata: {
      name: 'use-kafka',
      namespace: 'default',
      title: 'Use Kafka',
      tags: ['events'],
      annotations: {
        'decisions.backstage.io/repo': 'github.com/acme/arch',
        'decisions.backstage.io/confluence-page-id': '42',
      },
      ...meta,
    },
    spec: {
      number: 4,
      status: 'accepted',
      statusCategory: 'accepted',
      lifecycle: 'adr-default',
      owner: 'group:default/platform',
      org: 'group:default/payments',
      template: 'madr',
      completeness: 1,
      scope: 's',
      location: 'central',
      decisionFor: ['component:default/checkout', 'system:default/pay'],
      diagrams: [
        { type: 'mermaid', source: 'inline', labels: ['Kafka', 'Broker'] },
        { type: 'plantuml', source: 'inline' },
        { type: 'mermaid', source: 'inline', labels: ['Topic'] },
      ],
      activity: {
        collectedAt: '2026-11-30T00:00:00Z',
        commitCount: 3,
        lastCommitAt: '2026-11-29T00:00:00Z',
        prs: [
          { state: 'open', approvals: 0, commentCount: 2 },
          { state: 'merged', approvals: 0, commentCount: 1 },
        ],
        branches: [],
      },
      ...extra,
    },
  } as any);

describe('toDocument', () => {
  it('T-SRCH-COL-3 / COV-1 maps a record to a document with authorization, diagram text and the page route', () => {
    const d = toDocument(entity(), {
      lifecycles,
      now: NOW,
      health: 80,
      bodyText: 'We use Kafka.',
    });
    expect(d).toMatchObject({
      title: 'Use Kafka',
      text: 'We use Kafka.',
      location: '/catalog/default/adr/use-kafka',
      authorization: { resourceRef: 'adr:default/use-kafka' },
      kind: 'ADR',
      entityRef: 'adr:default/use-kafka',
      number: 4,
      status: 'accepted',
      statusCategory: 'accepted',
      lifecycle: 'adr-default',
      org: 'group:default/payments',
      orgPath: ['group:default/payments'],
      owner: 'group:default/platform',
      tags: ['events'],
      template: 'madr',
      linkedKinds: ['component', 'system'],
      placement: 'central',
      repo: 'github.com/acme/arch',
      scm: 'github',
      updatedAt: '2026-11-29T00:00:00Z',
      health: 80,
      openPr: true,
      noReview: true,
      commentCount: 3,
      reviewOverdue: false,
      hasDiagrams: true,
      diagramTypes: ['mermaid', 'plantuml'],
      diagramText: 'Kafka Broker Topic',
      published: 'yes',
    });
    expect(d.statusLabel).toBeTruthy();
  });

  it('copes with a bare record: no activity, no diagrams, no body, unknown host, overdue review', () => {
    const d = toDocument(
      entity(
        {
          activity: undefined,
          diagrams: [],
          decisionFor: undefined,
          org: undefined,
          reviewBy: '2026-01-01',
          lifecycle: 'nope',
          status: 'weird',
        },
        {
          title: undefined,
          tags: undefined,
          annotations: { 'decisions.backstage.io/repo': 'git.corp/x/y' },
        },
      ),
      { lifecycles, now: NOW },
    );
    expect(d).toMatchObject({
      title: 'use-kafka',
      text: '',
      tags: [],
      orgPath: [],
      linkedKinds: [],
      openPr: false,
      noReview: false,
      commentCount: 0,
      hasDiagrams: false,
      diagramText: '',
      published: 'no',
      reviewOverdue: true,
      statusLabel: 'weird',
    });
    expect(d.scm).toBeUndefined();
    expect(d.updatedAt).toBeUndefined();
    expect(d.health).toBeUndefined();
  });

  it('knows other hosts and caps the text', () => {
    const at = (repo: string) =>
      toDocument(
        entity({}, { annotations: { 'decisions.backstage.io/repo': repo } }),
        { lifecycles, now: NOW, bodyText: 'x'.repeat(200_000) },
      );
    expect(at('gitlab.com/a/b').scm).toBe('gitlab');
    expect(at('bitbucket.org/a/b').scm).toBe('bitbucketCloud');
    expect(at('dev.azure.com/a/b').scm).toBe('azure');
    expect(at('github.com/a/b').text).toHaveLength(100_000);
    expect(
      toDocument(entity({}, { annotations: {} }), { lifecycles, now: NOW })
        .repo,
    ).toBe('');
  });

  it('defaults the namespace, annotations and diagrams of a minimal entity', () => {
    const d = toDocument(
      {
        apiVersion: 'decisions.backstage.io/v1alpha1',
        kind: 'RFC',
        metadata: { name: 'r1' },
        spec: { status: 'open', statusCategory: 'open', lifecycle: 'x' },
      } as any,
      { lifecycles, now: NOW },
    );
    expect(d.entityRef).toBe('rfc:default/r1');
    expect(d.location).toBe('/catalog/default/rfc/r1');
    expect(d.hasDiagrams).toBe(false);
    expect(d.reviewOverdue).toBe(false);
  });

  it('T-SRCH-COL-4 puts health, discussion and age into bands that a filter can match exactly (SRCH-DOC-4)', () => {
    const at = (health: number | undefined, comments: number, last: string) =>
      toDocument(
        entity({
          activity: {
            lastCommitAt: last,
            prs: [{ state: 'open', approvals: 1, commentCount: comments }],
          },
        }),
        { lifecycles, now: NOW, health },
      );
    const recent = '2026-11-20T00:00:00Z';
    expect(at(49, 0, recent)).toMatchObject({
      healthBand: 'low',
      discussionBand: 'none',
      updatedBand: 'last-30-days',
    });
    expect(at(50, 1, '2026-10-10T00:00:00Z')).toMatchObject({
      healthBand: 'medium',
      discussionBand: 'some',
      updatedBand: 'last-90-days',
    });
    expect(at(80, 6, '2026-01-01T00:00:00Z')).toMatchObject({
      healthBand: 'high',
      discussionBand: 'busy',
      updatedBand: 'older',
    });
    const none = at(undefined, 0, recent);
    expect(none.healthBand).toBeUndefined();
    const bare = toDocument(entity({ activity: undefined }), {
      lifecycles,
      now: NOW,
    });
    expect(bare.updatedBand).toBeUndefined();
    expect(bare.discussionBand).toBe('none');
  });
});
