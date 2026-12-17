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
import { makeApi, passesAxe, portfolio, renderWith } from '../testUtils';
import { PortfolioPage } from './PortfolioPage';

const boom = async () => {
  throw new Error('boom');
};

describe('PortfolioPage', () => {
  it('T-CBOM-UI-9 shows the organisation by owner, with what has no CBOM', async () => {
    const { container } = renderWith(<PortfolioPage />, makeApi());
    const table = await screen.findByRole('table', { name: 'By owner' });
    const tiles = screen.getByRole('list', {
      name: 'Across the organisation',
    });
    expect(within(tiles).getByText('2 / 4')).toBeInTheDocument();
    expect(
      within(tiles).getByText('certificates expiring in 60 days'),
    ).toBeInTheDocument();
    expect(within(table).getByText('2 of 3')).toBeInTheDocument();
    expect(within(table).getByText('1 of 3')).toBeInTheDocument();
    expect(
      within(table).getByText('3 quantum-vulnerable, 2 acceptable'),
    ).toBeInTheDocument();
    expect(within(table).getByText('nothing read')).toBeInTheDocument();
    expect(screen.getByText(/zero is not clean/)).toBeInTheDocument();
    await passesAxe(container);
  });

  it('T-CBOM-UI-9 opens an owner and goes back', async () => {
    const { container } = renderWith(
      <PortfolioPage />,
      makeApi({
        ownerComponents: async () => ({
          items: [
            { ...portfolioSummary('a'), total: 4 },
            { ...portfolioSummary('b'), state: 'missing' },
          ],
          total: 2,
        }),
      }),
    );
    fireEvent.click(await screen.findByRole('link', { name: 'payments' }));
    const table = await screen.findByRole('table', { name: 'Components' });
    expect(within(table).getByText('4 assets')).toBeInTheDocument();
    expect(within(table).getByText('missing')).toBeInTheDocument();
    expect(within(table).getByRole('link', { name: 'a' })).toHaveAttribute(
      'href',
      '/catalog/default/component/a/cryptography',
    );
    await passesAxe(container);
    fireEvent.click(screen.getByRole('link', { name: 'All owners' }));
    expect(
      await screen.findByRole('table', { name: 'By owner' }),
    ).toBeInTheDocument();
  });

  it('T-CBOM-UI-10 lists algorithms and expiring certificates', async () => {
    const { container } = renderWith(<PortfolioPage />, makeApi());
    fireEvent.click(await screen.findByRole('link', { name: 'By algorithm' }));
    const algorithms = await screen.findByRole('table', {
      name: 'By algorithm',
    });
    expect(within(algorithms).getAllByRole('link')).toHaveLength(2);
    await passesAxe(container);
    fireEvent.click(
      screen.getByRole('link', { name: 'Expiring certificates' }),
    );
    const certificates = await screen.findByRole('table', {
      name: 'Expiring certificates',
    });
    expect(
      within(certificates).getByText('2020-01-01 (expired)'),
    ).toBeInTheDocument();
    expect(within(certificates).getByText('2099-01-01')).toBeInTheDocument();
    expect(
      within(certificates).getByRole('link', { name: 'old.acme.io' }),
    ).toHaveAttribute(
      'href',
      '/catalog/default/component/a/cryptography?asset=2',
    );
    await passesAxe(container);
  });

  it('T-CBOM-UI-10 pages a long list', async () => {
    const algorithms = jest.fn(async () => ({
      items: [{ name: 'AES', status: 'acceptable', components: [] }],
      total: 30,
    }));
    renderWith(<PortfolioPage />, makeApi({ algorithms }), '/?view=algorithm');
    fireEvent.click(await screen.findByRole('button', { name: 'Next' }));
    await screen.findByText('26–26 of 30');
    expect(algorithms).toHaveBeenLastCalledWith(25);
  });

  it.each([
    ['?view=algorithm', 'No assets have been read yet.'],
    ['?view=certificates', 'No certificate expires soon.'],
    ['?owner=unowned', 'This owner has no components.'],
  ])('says when %s has nothing', async (at, text) => {
    const none = async () => ({ items: [], total: 0 });
    renderWith(
      <PortfolioPage />,
      makeApi({
        algorithms: none,
        certificates: none,
        ownerComponents: none,
      }),
      `/${at}`,
    );
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it('reports failures', async () => {
    renderWith(<PortfolioPage />, makeApi({ portfolio: boom }));
    expect(await screen.findByRole('alert')).toHaveTextContent('boom');
  });

  it('reports a failed list', async () => {
    renderWith(
      <PortfolioPage />,
      makeApi({ certificates: boom, portfolio: async () => portfolio }),
      '/?view=certificates',
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('boom');
  });
});

function portfolioSummary(name: string) {
  return {
    entityRef: `component:default/${name}`,
    state: 'ok' as const,
    total: 0,
    truncated: false,
    counts: { acceptable: 1 },
  };
}
