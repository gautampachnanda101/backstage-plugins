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
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ExportSummary } from '@gpachnanda/plugin-topologue-common';
import type { TopologueApi } from '../api/TopologueClient';
import { makeApi, passesAxe, renderWith, summary, svg, UUID } from '../testUtils';
import { ArchitectureTab } from './ArchitectureTab';

function setup(over: Partial<TopologueApi> = {}, at = '/') {
  return renderWith(
    <EntityProvider
      entity={{
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: { name: 'shop' },
      }}
    >
      <ArchitectureTab />
    </EntityProvider>,
    makeApi(over),
    at,
  );
}

const withSummary = (s: Partial<ExportSummary>) => ({
  summary: async () => ({ ...summary, ...s }),
});

// the first render can take more than the default second while every suite runs at once
const picture = () =>
  screen.findByRole('region', { name: 'Picture' }, { timeout: 10_000 });

describe('ArchitectureTab', () => {
  it('T-TOPO-UI-1 lists the pictures, shows the first and lets ?view= choose another', async () => {
    const asked: string[] = [];
    const { container } = setup({
      picture: async (_e, file) => {
        asked.push(file);
        return svg;
      },
    });
    await picture();
    const nav = screen.getByRole('navigation', { name: 'Pictures' });
    expect(within(nav).getAllByRole('link').map(a => a.textContent)).toEqual([
      'landscape',
      'containers/shop',
    ]);
    expect(within(nav).getByText('landscape')).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(asked).toEqual(['landscape.svg']);
    expect(screen.getByRole('heading', { name: 'landscape' })).toBeInTheDocument();
    await passesAxe(container);
  });

  it('T-TOPO-UI-1 shows the picture ?view= names, and the first when it names none', async () => {
    const asked: string[] = [];
    const over = {
      picture: async (_e: unknown, file: string) => {
        asked.push(file);
        return svg;
      },
    };
    const first = setup(over, '/?view=containers%2Fshop.svg');
    await picture();
    expect(asked).toEqual(['containers/shop.svg']);
    first.unmount();
    setup(over, '/?view=nothing.svg');
    await waitFor(() => expect(asked.at(-1)).toBe('landscape.svg'));
  });

  it('T-TOPO-UI-1 says so when the export holds no picture', async () => {
    setup(withSummary({ files: [{ format: 'md', path: 'shop.md' }] }));
    expect(await screen.findByText(/no SVG picture/i)).toBeInTheDocument();
    expect(screen.getByText(/--format svg/)).toBeInTheDocument();
  });

  it('T-TOPO-UI-1 cleans the picture of anything that runs', async () => {
    setup({
      picture: async () =>
        svg.replace('<title id="t">', '<script>alert(1)</script><title id="t">'),
    });
    const region = await picture();
    expect(region.querySelector('script')).toBeNull();
    expect(region.querySelector('svg')).not.toBeNull();
  });

  it('T-TOPO-UI-2 switches to the text form and back', async () => {
    const { container } = setup();
    await picture();
    const switcher = screen.getByRole('group', { name: 'Show as' });
    expect(within(switcher).getByRole('button', { name: 'Picture' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(within(switcher).getByRole('button', { name: 'Text' }));
    expect(await screen.findByText('Two boxes and a line')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Elements' })).toBeInTheDocument();
    expect(screen.getByText('places an order')).toBeInTheDocument();
    expect(screen.getByText(/Web shop to Orders/)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Picture' })).toBeNull();
    await passesAxe(container);
    fireEvent.click(within(switcher).getByRole('button', { name: 'Picture' }));
    expect(await picture()).toBeInTheDocument();
  });

  it('T-TOPO-UI-2 says a picture with nothing in it has nothing to list, and reports a failed text', async () => {
    setup({ text: async () => ({ title: '', description: '', elements: [], connections: [] }) });
    await picture();
    fireEvent.click(screen.getByRole('button', { name: 'Text' }));
    expect(await screen.findByText('No elements.')).toBeInTheDocument();
    expect(screen.getByText('No connections.')).toBeInTheDocument();
  });

  it('T-TOPO-UI-2 reports a text form that cannot be read', async () => {
    setup({
      text: async () => {
        throw new Error('text failed');
      },
    });
    await picture();
    fireEvent.click(screen.getByRole('button', { name: 'Text' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('text failed');
  });

  it('T-TOPO-UI-2 reports a picture that cannot be read', async () => {
    setup({
      picture: async () => {
        throw new Error('picture failed');
      },
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('picture failed');
  });

  it('T-TOPO-UI-3 says the export is current, with the version of topo that wrote it', async () => {
    setup();
    await picture();
    const status = screen.getByRole('status', { name: 'Export state' });
    expect(status).toHaveTextContent('✔ Current');
    expect(status).toHaveTextContent('topo 0.9.0');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('T-TOPO-UI-3 warns when the export is out of date, and says nothing about not knowing', async () => {
    setup(withSummary({ source: 'out-of-date' }));
    await picture();
    const warning = screen.getByRole('alert');
    expect(warning).toHaveTextContent('✖ Out of date');
    expect(warning).toHaveTextContent('topo 0.9.0');
    expect(warning).toHaveTextContent('topo export');
    expect(screen.queryByText(/can.t tell/i)).toBeNull();
  });

  it('T-TOPO-UI-3 says it cannot tell, and never the out-of-date warning', async () => {
    setup(withSummary({ source: 'unknown' }));
    await picture();
    const status = screen.getByRole('status', { name: 'Export state' });
    expect(status).toHaveTextContent('? Cannot tell');
    expect(screen.queryByText(/out of date/i)).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('T-TOPO-UI-3 names no version when the manifest has none, and no state when the source was not checked', async () => {
    setup(withSummary({ toolVersion: undefined, source: undefined }));
    await picture();
    expect(screen.queryByText(/topo 0/)).toBeNull();
    expect(screen.getByRole('status', { name: 'Export state' })).toHaveTextContent('? Cannot tell');
  });

  it.each([
    ['no-uuid', /topo uuid/],
    ['no-source', /source-location/],
    ['no-export', /topo export/],
    ['ambiguous', /same uuid/],
    ['unsupported', /newer version/],
    ['invalid', /cannot be read/],
    ['error', /Reading the export failed/],
  ] as const)('T-TOPO-UI-4 says why there is nothing to show: %s', async (state, words) => {
    const { container } = setup(
      withSummary({ state, message: 'detail from the backend', files: undefined, source: undefined }),
    );
    const notice = await screen.findByRole('status', { name: 'Nothing to show' });
    expect(notice).toHaveTextContent(words);
    expect(notice).toHaveTextContent('detail from the backend');
    expect(screen.queryByRole('region', { name: 'Picture' })).toBeNull();
    await passesAxe(container);
  });

  it('T-TOPO-UI-4 says why when it has no detail, and reports a summary that cannot be read', async () => {
    setup(withSummary({ state: 'no-export', message: undefined }));
    expect(await screen.findByRole('status', { name: 'Nothing to show' })).toHaveTextContent('No export was found');
  });

  it('T-TOPO-UI-4 reports a summary that cannot be read', async () => {
    setup({
      summary: async () => {
        throw new Error('backend down');
      },
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('backend down');
  });

  it('T-TOPO-UI-5 picks an element by pointer and shows its path and a link to its entity', async () => {
    const asked: unknown[][] = [];
    const { container } = setup({
      entitiesByPath: async (...args) => {
        asked.push(args);
        return { 'shop.orders': 'component:default/orders' };
      },
    });
    const region = await picture();
    expect(screen.getByText(/^Pick an element in the picture/)).toBeInTheDocument();
    fireEvent.click(region.querySelector('[data-path="shop.orders"] rect')!);
    const selected = await screen.findByRole('region', { name: 'Selected element' });
    expect(selected).toHaveTextContent('shop.orders');
    expect(await within(selected).findByRole('link', { name: 'orders' })).toHaveAttribute('href', '/catalog/default/component/orders');
    expect(selected).toHaveTextContent('Selected: Orders (shop.orders)');
    // one read marks every element; a pick asks for nothing more
    expect(asked).toEqual([[UUID]]);
    await passesAxe(container);
  });

  it('T-TOPO-SRCH-1 opens with the element that ?path= names already picked, as a search result asks', async () => {
    setup({}, '/?path=shop.web');
    await picture();
    expect(
      await screen.findByRole('region', { name: 'Selected element' }),
    ).toHaveTextContent('shop.web');
    expect(
      screen.queryByText(/^Pick an element in the picture/),
    ).not.toBeInTheDocument();
  });

  it('T-TOPO-UI-5 ignores a click that is not on an element', async () => {
    setup();
    const region = await picture();
    fireEvent.click(region.querySelector('svg')!);
    expect(screen.getByText(/^Pick an element in the picture/)).toBeInTheDocument();
  });

  it('T-TOPO-UI-5 picks an element by keyboard', async () => {
    setup();
    const region = await picture();
    const box = region.querySelector('[data-path="shop.web"]')!;
    expect(box).toHaveAttribute('tabindex', '0');
    expect(box).toHaveAttribute('role', 'button');
    fireEvent.keyDown(box, { key: 'a' });
    expect(screen.getByText(/^Pick an element in the picture/)).toBeInTheDocument();
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(await screen.findByRole('region', { name: 'Selected element' })).toHaveTextContent('shop.web');
    fireEvent.keyDown(region.querySelector('[data-path="shop.orders"]')!, { key: ' ' });
    await waitFor(() => expect(screen.getByRole('region', { name: 'Selected element' })).toHaveTextContent('shop.orders'));
  });

  it('T-TOPO-UI-5 picks an element from the text form, and says it is in the diagram only when no entity carries its path', async () => {
    setup({ entitiesByPath: async () => ({}) });
    await picture();
    fireEvent.click(screen.getByRole('button', { name: 'Text' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Select Web shop' }));
    const selected = await screen.findByRole('region', { name: 'Selected element' });
    expect(selected).toHaveTextContent('shop.web');
    expect(await within(selected).findByText(/Not in the software catalog: this element appears only in the diagram/)).toBeInTheDocument();
    expect(selected).toHaveTextContent('topologue.dev/path: shop.web');
  });

  it('T-TOPO-UI-7 marks the elements that have a catalog page in words and by an attribute, and says so in the text form', async () => {
    let release: () => void = () => undefined;
    setup({
      // the catalog answers after the picture is shown, so the boxes are marked a second time
      entitiesByPath: () =>
        new Promise(resolve => {
          release = () => resolve({ 'shop.orders': 'component:default/orders' });
        }),
    });
    const region = await picture();
    expect(region.querySelector('[data-path="shop.orders"] title')).toHaveTextContent('Orders. Diagram only');
    release();
    await waitFor(() =>
      expect(region.querySelector('[data-path="shop.orders"]')).toHaveAttribute('data-linked', 'true'),
    );
    expect(region.querySelector('[data-path="shop.orders"] title')).toHaveTextContent("Orders. In the catalog");
    expect(region.querySelector('[data-path="shop.web"]')).toHaveAttribute('data-linked', 'false');
    expect(region.querySelector('[data-path="shop.web"] title')).toHaveTextContent("Web shop. Diagram only");
    fireEvent.click(screen.getByRole('button', { name: 'Text' }));
    const list = await screen.findByRole('list', { name: 'Elements' });
    expect(list).toHaveTextContent('Orders (shop.orders), in the catalog');
    expect(list).toHaveTextContent('Web shop (shop.web), diagram only');
  });

  it('T-TOPO-UI-7 names a box that has no title by its path', async () => {
    setup({
      picture: async () =>
        '<svg xmlns="http://www.w3.org/2000/svg"><g data-path="shop.bare"><rect width="9" height="9"/></g></svg>',
    });
    const region = await picture();
    expect(region.querySelector('[data-path="shop.bare"] title')).toHaveTextContent("shop.bare. Diagram only");
    fireEvent.click(region.querySelector('[data-path="shop.bare"]')!);
    expect(await screen.findByText(/Selected: shop\.bare \(/)).toBeInTheDocument();
  });

  it('T-TOPO-UI-7 says nothing about the catalog while it is read, and marks nothing when the read fails', async () => {
    setup({
      entitiesByPath: async () => {
        throw new Error('catalog down');
      },
    });
    const region = await picture();
    fireEvent.click(region.querySelector('[data-path="shop.web"]')!);
    await waitFor(() =>
      expect(region.querySelector('[data-path="shop.web"]')).toHaveAttribute('data-linked', 'false'),
    );
    expect(await screen.findByText(/Not in the software catalog/)).toBeInTheDocument();
  });

  it('T-TOPO-UI-6 zooms with buttons, within limits, and back to the size it had', async () => {
    const { container } = setup();
    const region = await picture();
    const zoom = screen.getByRole('group', { name: 'Zoom' });
    const out = within(zoom).getByRole('button', { name: 'Zoom out' });
    const inn = within(zoom).getByRole('button', { name: 'Zoom in' });
    const reset = within(zoom).getByRole('button', { name: 'Reset zoom' });
    expect(within(zoom).getByText('100%')).toBeInTheDocument();
    fireEvent.click(inn);
    expect(within(zoom).getByText('125%')).toBeInTheDocument();
    expect(region.firstElementChild).toHaveStyle({ width: '125%' });
    for (let i = 0; i < 20; i++) fireEvent.click(inn);
    expect(within(zoom).getByText('400%')).toBeInTheDocument();
    expect(inn).toBeDisabled();
    fireEvent.click(reset);
    expect(within(zoom).getByText('100%')).toBeInTheDocument();
    for (let i = 0; i < 20; i++) fireEvent.click(out);
    expect(within(zoom).getByText('50%')).toBeInTheDocument();
    expect(out).toBeDisabled();
    await passesAxe(container);
  });

  it('T-TOPO-UI-6 zooms with the mouse wheel while Ctrl is held, and not otherwise', async () => {
    setup();
    const region = await picture();
    fireEvent.wheel(region, { deltaY: -100 });
    expect(screen.getByText('100%')).toBeInTheDocument();
    fireEvent.wheel(region, { deltaY: -100, ctrlKey: true });
    expect(screen.getByText('125%')).toBeInTheDocument();
    fireEvent.wheel(region, { deltaY: 100, ctrlKey: true });
    expect(screen.getByText('100%')).toBeInTheDocument();
  });

  it('T-TOPO-UI-1 says so when the export lists no files at all', async () => {
    setup(withSummary({ files: undefined }));
    expect(await screen.findByText(/no SVG picture/i)).toBeInTheDocument();
  });

  it('T-TOPO-UI-5 shows what is not a picture as nothing', async () => {
    setup({ picture: async () => '<p>not a picture</p>' });
    expect((await picture()).querySelector('svg')).toBeNull();
  });


  it('T-TOPO-LINK-2 links to the cryptography of the entity when it has a bill of materials', async () => {
    setup();
    const link = await screen.findByRole('link', { name: 'Cryptography (CBOM)' });
    expect(link).toHaveAttribute('href', '/catalog/default/component/shop/cryptography');
  });

  it('T-TOPO-LINK-2 shows no cryptography link when it has none, or when the answer fails', async () => {
    const first = setup({ hasCryptography: async () => false });
    await picture();
    expect(screen.queryByRole('link', { name: 'Cryptography (CBOM)' })).toBeNull();
    first.unmount();
    setup({
      hasCryptography: async () => {
        throw new Error('x');
      },
    });
    await picture();
    expect(screen.queryByRole('link', { name: 'Cryptography (CBOM)' })).toBeNull();
  });
});
