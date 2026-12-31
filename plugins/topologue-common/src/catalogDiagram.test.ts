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
  domainToTopo,
  diagramViewId,
  systemToTopo,
  type GraphEntity,
  type SystemGraph,
} from './catalogDiagram';

const entity = (
  kind: string,
  name: string,
  more: Partial<GraphEntity> = {},
): GraphEntity => ({
  ref: `${kind}:default/${name}`,
  kind,
  name,
  relations: [],
  ...more,
});

const payments = entity('system', 'payments', {
  title: 'Payments',
  description: 'Moves money',
});
const api = entity('component', 'payments-api', {
  title: 'Payments API',
  description: 'Public API',
  type: 'service',
  relations: [
    { type: 'dependsOn', targetRef: 'component:default/ledger' },
    { type: 'providesApi', targetRef: 'api:default/payments-api' },
    { type: 'consumesApi', targetRef: 'api:default/gateway-admin' },
  ],
});
const ledger = entity('component', 'ledger', {
  relations: [{ type: 'dependsOn', targetRef: 'resource:default/ledger-db' }],
});
const apiEntity = entity('api', 'payments-api', { type: 'openapi' });
const db = entity('resource', 'ledger-db', { type: 'database' });
const gateway = entity('api', 'gateway-admin', { type: 'openapi' });

const graph: SystemGraph = {
  system: payments,
  members: [api, ledger, apiEntity, db],
  neighbours: [gateway],
  decisions: [
    { ref: 'adr:default/use-outbox', decides: ['component:default/ledger'] },
    { ref: 'adr:default/elsewhere', decides: ['component:default/other'] },
  ],
};

describe('systemToTopo', () => {
  it('T-TOPO-CAT-1 gives every kind its own id, so a Component and an API of one name do not collide', () => {
    const text = systemToTopo(graph);
    expect(text).toContain('container component-payments-api "Payments API"');
    expect(text).toContain('container api-payments-api "payments-api"');
    expect(text).toContain('datastore resource-ledger-db "ledger-db"');
  });

  it('T-TOPO-CAT-1 gives the same text for the same graph, however the entities are ordered', () => {
    const shuffled: SystemGraph = {
      ...graph,
      members: [...graph.members].reverse(),
      decisions: [...graph.decisions].reverse(),
    };
    expect(systemToTopo(shuffled)).toBe(systemToTopo(graph));
  });

  it('T-TOPO-CAT-1 keeps a hostile name as text', () => {
    const text = systemToTopo({
      ...graph,
      members: [
        entity('component', 'x', {
          title: 'a" }\nsystem evil "b\\\u0000</title><script>',
          description: 'line one\r\nline two\ttab',
        }),
      ],
      decisions: [],
    });
    expect(text).toContain(
      'container component-x "a\\" }\\nsystem evil \\"b\\\\ </title><script>"',
    );
    expect(text).toContain('"line one\\nline two tab"');
    expect(text.match(/^\s*system /gm)).toHaveLength(1);
  });

  it('T-TOPO-CAT-1 cuts a long name, and tells two ids that would be the same apart', () => {
    const text = systemToTopo({
      ...graph,
      members: [
        entity('component', 'a.b', { title: 'x'.repeat(500) }),
        entity('component', 'a-b'),
      ],
      decisions: [],
    });
    // the references are sorted, and `-` comes before `.`, so a-b has the plain id
    expect(text).toContain('container component-a-b "a-b"');
    expect(text).toContain(`container component-a-b-2 "${'x'.repeat(299)}…"`);
  });

  it('T-TOPO-CAT-1 starts with a workspace of the system and ends with its container view', () => {
    const text = systemToTopo(graph);
    expect(text.startsWith('workspace catalog-payments "Payments"\n')).toBe(
      true,
    );
    expect(text).toContain(
      'view payments-containers "Payments: containers" {\n  type container\n  scope system-payments\n}',
    );
  });

  it('T-TOPO-CAT-2 draws the relations of a system, with the others as external', () => {
    const text = systemToTopo(graph);
    expect(text).toContain('external api-gateway-admin "gateway-admin"');
    expect(text).toContain(
      'system-payments.component-payments-api -> system-payments.component-ledger "depends on"',
    );
    expect(text).toContain(
      'system-payments.component-payments-api -> system-payments.api-payments-api "provides"',
    );
    expect(text).toContain(
      'system-payments.component-payments-api -> api-gateway-admin "consumes"',
    );
    expect(text).toContain(
      'system-payments.component-ledger -> system-payments.resource-ledger-db "depends on"',
    );
  });

  it('T-TOPO-CAT-2 leaves out a relation to something that is neither a member nor a neighbour, and draws each once', () => {
    const text = systemToTopo({
      ...graph,
      members: [
        entity('component', 'a', {
          relations: [
            { type: 'dependsOn', targetRef: 'component:default/gone' },
            { type: 'ownedBy', targetRef: 'group:default/team' },
            { type: 'dependsOn', targetRef: 'component:default/b' },
            { type: 'dependsOn', targetRef: 'component:default/b' },
          ],
        }),
        entity('component', 'b'),
      ],
      neighbours: [],
      decisions: [],
    });
    expect(text).not.toContain('gone');
    expect(text).not.toContain('team');
    expect(
      text.match(/component-a -> system-payments\.component-b/g),
    ).toHaveLength(1);
  });

  it('T-TOPO-CAT-4 draws a decision for what it decides, and not one that decides nothing in the diagram', () => {
    const text = systemToTopo(graph);
    expect(text).toContain(
      'decision "adr:default/use-outbox" {\n  affects [system-payments.component-ledger]\n}',
    );
    expect(text).not.toContain('elsewhere');
  });

  it('T-TOPO-CAT-4 lets a decision affect an external neighbour too', () => {
    const text = systemToTopo({
      ...graph,
      decisions: [
        {
          ref: 'adr:default/two',
          decides: ['api:default/gateway-admin', 'component:default/ledger'],
        },
      ],
    });
    expect(text).toContain(
      'affects [api-gateway-admin, system-payments.component-ledger]',
    );
  });

  it('T-TOPO-CAT-1 uses the name when a system has no title, and draws a system with nothing in it', () => {
    const text = systemToTopo({
      system: entity('system', 'empty'),
      members: [],
      neighbours: [],
      decisions: [],
    });
    expect(text).toContain('workspace catalog-empty "empty"');
    expect(text).toContain('system system-empty "empty" {\n}');
  });
});

describe('domainToTopo', () => {
  const shop = entity('system', 'shop', { title: 'Shop' });
  const web = entity('component', 'web', {
    relations: [
      { type: 'dependsOn', targetRef: 'component:default/ledger' },
      { type: 'consumesApi', targetRef: 'api:default/payments-api' },
      { type: 'dependsOn', targetRef: 'component:default/web2' },
    ],
  });
  const web2 = entity('component', 'web2');
  const domain = {
    domain: entity('domain', 'commerce', { title: 'Commerce' }),
    systems: [
      { system: shop, members: [web, web2] },
      { system: payments, members: [api, ledger, apiEntity] },
    ],
    decisions: [
      { ref: 'adr:default/use-outbox', decides: ['component:default/ledger'] },
      { ref: 'adr:default/nothing', decides: ['component:default/other'] },
    ],
  };

  it('T-TOPO-CAT-3 draws the systems and one connection from one to another, with the number of relations', () => {
    const text = domainToTopo(domain);
    expect(text.startsWith('workspace catalog-commerce "Commerce"\n')).toBe(
      true,
    );
    expect(text).toContain('system system-payments "Payments" "Moves money"');
    expect(text).toContain('system system-shop "Shop"');
    expect(text).toContain('system-shop -> system-payments "2 relations"');
    expect(text).not.toContain('system-payments -> system-shop');
    expect(text).toContain(
      'view commerce-landscape "Commerce: landscape" {\n  type landscape\n}',
    );
  });

  it('T-TOPO-CAT-3 lists the connections in the same order every time', () => {
    const audit = entity('system', 'audit');
    const log = entity('component', 'log');
    const other = entity('component', 'caller', {
      relations: [{ type: 'dependsOn', targetRef: 'component:default/log' }],
    });
    const text = domainToTopo({
      ...domain,
      systems: [
        { system: shop, members: [web, web2, other] },
        domain.systems[1],
        { system: audit, members: [log] },
      ],
    });
    const lines = text.split('\n').filter(l => l.includes(' -> '));
    expect(lines).toEqual([...lines].sort((a, b) => a.localeCompare(b, 'en')));
    expect(lines.length).toBeGreaterThan(1);
  });

  it('T-TOPO-CAT-3 says one relation in the singular, and draws nothing between systems that are not related', () => {
    const one = domainToTopo({
      ...domain,
      systems: [
        {
          system: shop,
          members: [
            entity('component', 'web', {
              relations: [
                { type: 'dependsOn', targetRef: 'component:default/ledger' },
              ],
            }),
          ],
        },
        { system: payments, members: [ledger] },
      ],
    });
    expect(one).toContain('system-shop -> system-payments "1 relation"');
    const none = domainToTopo({
      ...domain,
      systems: [
        { system: shop, members: [web2] },
        { system: payments, members: [ledger] },
      ],
    });
    expect(none).not.toContain('->');
  });

  it('T-TOPO-CAT-4 draws a decision for the system that holds what it decides', () => {
    const text = domainToTopo(domain);
    expect(text).toContain(
      'decision "adr:default/use-outbox" {\n  affects [system-payments]\n}',
    );
    expect(text).not.toContain('nothing');
  });

  it('T-TOPO-CAT-3 uses the name when a domain has no title', () => {
    const text = domainToTopo({
      domain: entity('domain', 'plain'),
      systems: [{ system: entity('system', 'bare'), members: [] }],
      decisions: [],
    });
    expect(text).toContain('workspace catalog-plain "plain"');
    expect(text).toContain('system system-bare "bare"\n');
  });
});

describe('diagramViewId', () => {
  it('names the view that systemToTopo and domainToTopo write', () => {
    expect(diagramViewId('system', 'Payments API')).toBe(
      'payments-api-containers',
    );
    expect(diagramViewId('domain', 'commerce')).toBe('commerce-landscape');
    expect(
      systemToTopo({
        system: payments,
        members: [],
        neighbours: [],
        decisions: [],
      }),
    ).toContain(`view ${diagramViewId('system', 'payments')} `);
    expect(
      domainToTopo({
        domain: entity('domain', 'commerce'),
        systems: [],
        decisions: [],
      }),
    ).toContain(`view ${diagramViewId('domain', 'commerce')} `);
  });
});
