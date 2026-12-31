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

import { EntityProvider } from '@backstage/plugin-catalog-react';
import { fireEvent, screen, within } from '@testing-library/react';
import type { CatalogDiagram } from '@gpachnanda/plugin-topologue-common';
import type { TopologueApi } from '../api/TopologueClient';
import { makeApi, passesAxe, renderWith, svg } from '../testUtils';
import { CatalogDiagramTab } from './CatalogDiagramTab';

const drawn: CatalogDiagram = {
  text: 'workspace catalog-shop "Shop"\n',
  svg,
  problems: [],
  leftOut: 0,
  renderer: 'available',
};

function setup(
  diagram: Partial<CatalogDiagram> | Error | undefined,
  kind = 'System',
) {
  const asked: string[] = [];
  const over: Partial<TopologueApi> = {
    ...(diagram && {
      diagram: async e => {
        asked.push(`${e.kind}/${e.namespace}/${e.name}`);
        if (diagram instanceof Error) throw diagram;
        return { ...drawn, ...diagram };
      },
    }),
    text: async () => {
      throw new Error('the words come from the picture');
    },
  };
  return {
    asked,
    ...renderWith(
      <EntityProvider
        entity={{
          apiVersion: 'backstage.io/v1alpha1',
          kind,
          metadata: { name: 'shop' },
        }}
      >
        <CatalogDiagramTab />
      </EntityProvider>,
      makeApi(over),
      '/',
    ),
  };
}

const picture = () =>
  screen.findByRole('region', { name: 'Picture' }, { timeout: 10_000 });

describe('CatalogDiagramTab', () => {
  it('T-TOPO-CAT-9 draws the System of the catalog as a picture', async () => {
    const { container, asked } = setup({});
    await picture();
    expect(asked).toEqual(['system/default/shop']);
    expect(
      screen.getByRole('heading', { name: 'Catalog diagram' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /^Web shop/ }),
    ).toBeInTheDocument();
    await passesAxe(container);
  });

  it('T-TOPO-CAT-9 says the same in words, from the picture itself', async () => {
    const { container } = setup({});
    await picture();
    fireEvent.click(screen.getByRole('button', { name: 'Text' }));
    const list = await screen.findByRole('list', { name: 'Connections' });
    expect(within(list).getByText(/places an order/)).toBeInTheDocument();
    await passesAxe(container);
  });

  it('T-TOPO-CAT-9 gives the text of the workspace to read and to download', async () => {
    const { container } = setup({});
    await picture();
    expect(screen.getByLabelText('Topologue text')).toHaveTextContent(
      'workspace catalog-shop "Shop"',
    );
    const download = screen.getByRole('link', {
      name: 'Download the .topo text',
    });
    expect(download).toHaveAttribute('download', 'catalog-shop.topo');
    expect(decodeURIComponent(download.getAttribute('href')!)).toContain(
      'workspace catalog-shop',
    );
    await passesAxe(container);
  });

  it('T-TOPO-CAT-9 uses the name of a Domain for the file', async () => {
    setup({}, 'Domain');
    await picture();
    expect(
      screen.getByRole('link', { name: 'Download the .topo text' }),
    ).toHaveAttribute('download', 'catalog-shop.topo');
  });

  it('T-TOPO-CAT-6 says why there is no picture and still gives the text', async () => {
    const { container } = setup({
      renderer: 'unavailable',
      reason: 'not-installed',
      svg: undefined,
    });
    expect(
      await screen.findByRole(
        'status',
        { name: 'No picture' },
        { timeout: 10_000 },
      ),
    ).toHaveTextContent('@gpachnanda/topologue');
    expect(screen.queryByRole('region', { name: 'Picture' })).toBeNull();
    expect(screen.getByLabelText('Topologue text')).toHaveTextContent(
      'workspace',
    );
    await passesAxe(container);
  });

  it.each([
    ['failed', /could not draw/i],
    ['rejected', /did not accept/i],
  ] as const)(
    'T-TOPO-CAT-6 says why when the reason is %s',
    async (reason, words) => {
      setup({ renderer: 'unavailable', reason, svg: undefined });
      expect(
        await screen.findByRole(
          'status',
          { name: 'No picture' },
          { timeout: 10_000 },
        ),
      ).toHaveTextContent(words);
    },
  );

  it('T-TOPO-CAT-5 says how many entities were left out, and what Topologue warned of', async () => {
    const { container } = setup({
      leftOut: 12,
      problems: ['workspace.topo warning [unknown-thing] something real'],
    });
    await picture();
    expect(
      screen.getByRole('status', { name: 'Not everything is drawn' }),
    ).toHaveTextContent('12 entities');
    expect(
      screen.getByRole('list', { name: 'Warnings from Topologue' }),
    ).toHaveTextContent('something real');
    await passesAxe(container);
  });

  it('T-TOPO-CAT-5 says one entity in the singular', async () => {
    setup({ leftOut: 1 });
    await picture();
    expect(
      screen.getByRole('status', { name: 'Not everything is drawn' }),
    ).toHaveTextContent('1 entity');
  });

  it('T-TOPO-CAT-9 shows an error as an alert', async () => {
    setup(new Error('Forbidden'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Forbidden');
  });

  it('T-TOPO-CAT-9 says there is nothing to draw when no view came back', async () => {
    setup({ svg: undefined });
    expect(
      await screen.findByRole(
        'status',
        { name: 'No picture' },
        { timeout: 10_000 },
      ),
    ).toHaveTextContent('nothing to draw');
  });

  it('T-TOPO-CAT-9 draws with what the api gives', async () => {
    setup(undefined);
    expect(await picture()).toBeInTheDocument();
  });

  it('T-TOPO-CAT-9 says it is loading', () => {
    setup({});
    expect(screen.getByRole('status')).toHaveTextContent('Loading');
  });
});
