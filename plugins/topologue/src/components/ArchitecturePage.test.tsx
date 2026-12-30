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

import { fireEvent, screen, within } from '@testing-library/react';
import type { TopologueApi } from '../api/TopologueClient';
import { makeApi, passesAxe, renderWith } from '../testUtils';
import { ArchitecturePage } from './ArchitecturePage';

const setup = (over: Partial<TopologueApi> = {}) =>
  renderWith(<ArchitecturePage />, makeApi(over), '/');

const table = () =>
  screen.findByRole('table', { name: 'Workspaces' }, { timeout: 10_000 });

describe('ArchitecturePage', () => {
  it('T-TOPO-LINK-1 lists every entity that names a workspace, with its export in words and a link to its tab', async () => {
    const { container } = setup();
    const t = await table();
    const rows = within(t).getAllByRole('row');
    expect(rows).toHaveLength(4);
    expect(within(rows[1]).getByRole('link', { name: 'shop' })).toHaveAttribute(
      'href',
      '/catalog/default/component/shop/architecture',
    );
    expect(rows[1]).toHaveTextContent('Shop');
    expect(rows[1]).toHaveTextContent('✔ Current');
    expect(rows[1]).toHaveTextContent('topo 0.9.0');
    expect(rows[2]).toHaveTextContent('✖ Out of date');
    expect(rows[3]).toHaveTextContent('– No export found');
    expect(rows[3]).toHaveTextContent('system');
    await passesAxe(container);
  });

  it('T-TOPO-LINK-1 says an export is found when the list has not read its source, and names each state that is not an export', async () => {
    setup({
      workspaces: async () => ({
        items: [
          { entityRef: 'component:default/a', state: 'ok', source: 'unknown' },
          { entityRef: 'component:default/b', state: 'ambiguous', message: 'Found in two places' },
          { entityRef: 'component:default/c', state: 'error' },
        ],
        total: 3,
        offset: 0,
        limit: 25,
      }),
    });
    const rows = within(await table()).getAllByRole('row');
    expect(rows[1]).toHaveTextContent('✔ Export found');
    expect(rows[2]).toHaveTextContent('– Two workspaces share the uuid');
    expect(rows[2]).toHaveTextContent('Found in two places');
    expect(rows[3]).toHaveTextContent('– Could not be read');
  });

  it('T-TOPO-LINK-1 turns the pages', async () => {
    const asked: number[] = [];
    setup({
      workspaces: async offset => {
        asked.push(offset);
        return { items: [{ entityRef: 'component:default/a', state: 'no-uuid' }], total: 30, offset, limit: 25 };
      },
    });
    await table();
    expect(screen.getByText('1–1 of 30')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByText('26–26 of 30');
    expect(asked).toEqual([0, 25]);
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Previous' }));
    await screen.findByText('1–1 of 30');
  });

  it('T-TOPO-LINK-1 says how to begin when no entity names a workspace', async () => {
    setup({ workspaces: async () => ({ items: [], total: 0, offset: 0, limit: 25 }) });
    expect(await screen.findByText(/No entity names a workspace/)).toBeInTheDocument();
    expect(screen.getByText(/topologue\.dev\/workspace/)).toBeInTheDocument();
  });

  it('T-TOPO-LINK-1 reports a list that cannot be read', async () => {
    setup({
      workspaces: async () => {
        throw new Error('backend down');
      },
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('backend down');
  });
});
