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
import { TestApiProvider } from '@backstage/test-utils';
import {
  DEFAULT_STATUSES,
  type AssetQuery,
  type CbomSummary,
  type JudgedAsset,
} from '@gpachnanda/plugin-cbom-common';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { axe } from 'jest-axe';
import { MemoryRouter } from 'react-router-dom';
import { cbomApiRef, type CbomApi } from '../api/CbomClient';
import { CryptographyTab } from './CryptographyTab';

const rsa: JudgedAsset = {
  id: '1',
  name: 'RSA-2048',
  type: 'algorithm',
  primitive: 'signature',
  parameterSet: '2048',
  quantumLevel: 0,
  locations: [{ path: 'src/auth/jwt.ts', line: 41 }, { path: 'gateway.yaml' }],
  status: 'quantum-vulnerable',
};
const cert: JudgedAsset = {
  id: '2',
  name: 'acme.io',
  type: 'certificate',
  expires: '2027-01-01T00:00:00Z',
  locations: [],
  status: 'house-rule',
};

const ok: CbomSummary = {
  entityRef: 'component:default/a',
  state: 'ok',
  sourceUrl: 'https://git.acme.io/a/cbom.json',
  collectedAt: '2026-12-16T10:00:00Z',
  specVersion: '1.6',
  total: 30,
  truncated: true,
  counts: { 'quantum-vulnerable': 29, 'house-rule': 1 },
};

function setup(over: Partial<CbomApi> = {}, at = '/') {
  const asked: AssetQuery[] = [];
  const api: CbomApi = {
    statuses: async () => [
      ...DEFAULT_STATUSES,
      { id: 'house-rule', label: 'Against house rules', rank: 9 },
    ],
    summary: async () => ok,
    assets: async (_ref, query) => {
      asked.push(query);
      return { items: [rsa, cert], total: 30 };
    },
    asset: async (_ref, id) => (id === '1' ? rsa : cert),
    ...over,
  };
  const view = render(
    <TestApiProvider apis={[[cbomApiRef, api]]}>
      <MemoryRouter initialEntries={[at]}>
        <EntityProvider
          entity={{
            apiVersion: 'backstage.io/v1alpha1',
            kind: 'Component',
            metadata: { name: 'a' },
          }}
        >
          <CryptographyTab />
        </EntityProvider>
      </MemoryRouter>
    </TestApiProvider>,
  );
  return { ...view, asked };
}

const passesAxe = async (container: HTMLElement) =>
  expect(await axe(container)).toHaveNoViolations();

describe('CryptographyTab', () => {
  it('T-CBOM-UI-1 says the posture in tiles, a bar and a sentence', async () => {
    const { container } = setup();
    expect(await screen.findByRole('table')).toBeInTheDocument();
    expect(
      screen.getByText(
        /Of 30 assets: 29 Quantum-vulnerable, 1 Against house rules\./,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/CycloneDX 1\.6/)).toBeInTheDocument();
    expect(screen.getByText(/only the first/i)).toBeInTheDocument();
    const tiles = screen.getByRole('list', { name: 'Assets by status' });
    expect(within(tiles).getByText('29')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'CBOM file' })).toHaveAttribute(
      'href',
      ok.sourceUrl,
    );
    await passesAxe(container);
  });

  it('T-CBOM-UI-2 filters by status, type and name, and pages', async () => {
    const { asked } = setup();
    await screen.findByRole('table');
    expect(screen.getByText('1–2 of 30')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    expect(
      screen.getByRole('cell', { name: 'src/auth/jwt.ts:41 and 1 more' }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByText('26–27 of 30');
    expect(asked.at(-1)).toMatchObject({ offset: 25, limit: 25 });
    fireEvent.click(screen.getByRole('button', { name: 'Previous' }));
    await screen.findByText('1–2 of 30');
    fireEvent.change(screen.getByLabelText('Status'), {
      target: { value: 'deprecated' },
    });
    fireEvent.change(screen.getByLabelText('Type'), {
      target: { value: 'protocol' },
    });
    fireEvent.change(screen.getByLabelText('Name contains'), {
      target: { value: 'tls' },
    });
    await screen.findByRole('table');
    expect(asked.at(-1)).toEqual({
      status: 'deprecated',
      type: 'protocol',
      q: 'tls',
      offset: 0,
      limit: 25,
    });
    // back to everything
    for (const label of ['Status', 'Type', 'Name contains']) {
      fireEvent.change(screen.getByLabelText(label), {
        target: { value: '' },
      });
    }
    await screen.findByRole('table');
    expect(asked.at(-1)).toEqual({ offset: 0, limit: 25 });
  });

  it('T-CBOM-UI-2 says when nothing matches', async () => {
    setup({ assets: async () => ({ items: [], total: 0 }) });
    expect(await screen.findByText('No asset matches.')).toBeInTheDocument();
  });

  it('T-CBOM-UI-3 opens one asset with every place it is used', async () => {
    const { container } = setup();
    fireEvent.click(await screen.findByRole('link', { name: 'RSA-2048' }));
    expect(
      await screen.findByRole('heading', { name: 'RSA-2048' }),
    ).toBeInTheDocument();
    expect(screen.getByText('gateway.yaml')).toBeInTheDocument();
    expect(screen.getByText('signature')).toBeInTheDocument();
    await passesAxe(container);
    fireEvent.click(screen.getByRole('link', { name: 'All assets' }));
    expect(await screen.findByRole('table')).toBeInTheDocument();
  });

  it('T-CBOM-UI-3 shows an asset with no places from its address', async () => {
    setup({}, '/?asset=2');
    expect(
      await screen.findByText('The CBOM names no place.'),
    ).toBeInTheDocument();
    expect(screen.getByText('2027-01-01T00:00:00Z')).toBeInTheDocument();
  });

  it.each([
    [{ state: 'missing' as const }, /No CBOM found/],
    [
      { state: 'invalid' as const, message: 'The file is too large' },
      /The file is too large/,
    ],
  ])('T-CBOM-UI-4 explains %o', async (over, text) => {
    const { container } = setup({
      summary: async () => ({ ...ok, ...over, total: 0, counts: {} }),
    });
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
    await passesAxe(container);
  });

  it('T-CBOM-UI-4 keeps the assets read before when the file cannot be read now', async () => {
    setup({
      summary: async () => ({
        ...ok,
        state: 'error',
        message: 'The file could not be read',
        sourceUrl: 'local://acme/a/cbom.json',
        collectedAt: undefined,
        specVersion: undefined,
        truncated: false,
      }),
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The file could not be read',
    );
    expect(await screen.findByRole('table')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'CBOM file' })).toBeNull();
  });

  it('T-CBOM-UI-4 says a CBOM with no assets has none', async () => {
    setup({ summary: async () => ({ ...ok, total: 0, counts: {} }) });
    expect(
      await screen.findByText('The CBOM lists no cryptographic assets.'),
    ).toBeInTheDocument();
  });

  it('reports a failed asset list and names an unknown status by its id', async () => {
    setup({
      statuses: async () => [],
      assets: async () => {
        throw new Error('no assets');
      },
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('no assets');
    expect(screen.getByText(/29 quantum-vulnerable/)).toBeInTheDocument();
  });

  it('reports a failed request', async () => {
    setup({
      summary: async () => {
        throw new Error('boom');
      },
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('boom');
  });
});
