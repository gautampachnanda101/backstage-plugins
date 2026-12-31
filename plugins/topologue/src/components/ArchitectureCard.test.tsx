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
import { screen, waitFor } from '@testing-library/react';
import type { ExportSummary } from '@gpachnanda/plugin-topologue-common';
import type { TopologueApi } from '../api/TopologueClient';
import { makeApi, passesAxe, renderWith, summary, svg } from '../testUtils';
import { ArchitectureCard } from './ArchitectureCard';

const setup = (over: Partial<TopologueApi> = {}) =>
  renderWith(
    <EntityProvider
      entity={{
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: { name: 'shop' },
      }}
    >
      <ArchitectureCard />
    </EntityProvider>,
    makeApi(over),
    '/',
  );

const withSummary = (s: Partial<ExportSummary>) => ({
  summary: async () => ({ ...summary, ...s }),
});

describe('ArchitectureCard', () => {
  it('T-TOPO-LINK-1 shows the first picture, says how many there are, and links to the tab', async () => {
    const asked: string[] = [];
    const { container } = setup({
      picture: async (_e, file) => {
        asked.push(file);
        return svg;
      },
    });
    const picture = await screen.findByRole('img', { name: 'landscape' }, { timeout: 10_000 });
    expect(picture.querySelector('svg')).not.toBeNull();
    // a picture wider than the card shrinks to it, and is not cut off
    const drawing = picture.querySelector('svg')!;
    expect(drawing).not.toHaveAttribute('width');
    expect(drawing).toHaveStyle({ width: '100%', height: 'auto' });
    expect(asked).toEqual(['landscape.svg']);
    expect(screen.getByText('✔ Current')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open the Architecture tab (2 pictures)' })).toHaveAttribute(
      'href',
      '/catalog/default/component/shop/architecture',
    );
    await passesAxe(container);
  });

  it('T-TOPO-LINK-1 scales the picture to the card, so that a wide one is not cut off', async () => {
    setup({
      picture: async () =>
        '<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="340" viewBox="0 0 1024 340"><title>wide</title></svg>',
    });
    const drawing = (
      await screen.findByRole('img', { name: 'landscape' }, { timeout: 10_000 })
    ).querySelector('svg')!;
    await waitFor(() => expect(drawing).not.toHaveAttribute('width'));
    expect(drawing).not.toHaveAttribute('height');
    expect(drawing.getAttribute('style')).toContain('width:100%');
  });

  it('T-TOPO-LINK-1 shows an empty box, and does not fail, when the file holds no drawing', async () => {
    setup({ picture: async () => 'not a drawing' });
    const box = await screen.findByRole('img', { name: 'landscape' }, { timeout: 10_000 });
    expect(box.querySelector('svg')).toBeNull();
  });

  it('T-TOPO-LINK-1 says one picture in the singular, and says when the export is out of date', async () => {
    setup(
      withSummary({
        files: [{ format: 'svg', path: 'a.svg' }],
        source: 'out-of-date',
      }),
    );
    expect(await screen.findByRole('link', { name: 'Open the Architecture tab (1 picture)' })).toBeInTheDocument();
    expect(screen.getByText('✖ Out of date')).toBeInTheDocument();
  });

  it('T-TOPO-LINK-1 says why there is nothing to show', async () => {
    setup(withSummary({ state: 'no-export', files: undefined }));
    expect(await screen.findByText(/No export was found/)).toBeInTheDocument();
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('T-TOPO-LINK-1 says so when the export holds no picture, and reports a picture that cannot be read', async () => {
    const first = setup(withSummary({ files: undefined }));
    expect(await screen.findByText(/no SVG picture/i)).toBeInTheDocument();
    first.unmount();
    setup({
      picture: async () => {
        throw new Error('picture failed');
      },
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('picture failed');
  });

  it('T-TOPO-LINK-1 reports a summary that cannot be read', async () => {
    setup({
      summary: async () => {
        throw new Error('backend down');
      },
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('backend down');
  });
});
