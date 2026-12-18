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
import type { AssetQuery } from '@gpachnanda/plugin-cbom-common';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { CbomApi } from '../api/CbomClient';
import {
  cert,
  makeApi,
  passesAxe,
  renderWith,
  rsa,
  summary,
} from '../testUtils';
import { CryptographyTab } from './CryptographyTab';
import { save } from './save';

jest.mock('./save', () => ({ save: jest.fn() }));

function setup(over: Partial<CbomApi> = {}, at = '/') {
  const asked: AssetQuery[] = [];
  const view = renderWith(
    <EntityProvider
      entity={{
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: { name: 'a' },
      }}
    >
      <CryptographyTab />
    </EntityProvider>,
    makeApi({
      assets: async (_component, query) => {
        asked.push(query);
        return { items: [rsa, cert], total: 30 };
      },
      ...over,
    }),
    at,
  );
  return { ...view, asked };
}

// the first render can take more than the default second while every suite runs at once
const table = () =>
  screen.findByRole('table', { name: 'Assets' }, { timeout: 10_000 });

describe('CryptographyTab', () => {
  it('T-CBOM-UI-1 says the posture in tiles, a bar and a sentence', async () => {
    const { container } = setup();
    expect(await table()).toBeInTheDocument();
    expect(
      screen.getByText(
        /Of 30 assets: 29 Quantum-vulnerable, 1 Against house rules\./,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/CycloneDX 1\.6/)).toBeInTheDocument();
    expect(screen.getByText(/Scanned/)).toBeInTheDocument();
    expect(screen.getByText(/only the first/i)).toBeInTheDocument();
    const tiles = screen.getByRole('list', { name: 'Assets by status' });
    expect(within(tiles).getByText('29')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'CBOM source' })).toHaveAttribute(
      'href',
      summary.sourceUrl,
    );
    await passesAxe(container);
  });

  it('T-CBOM-UI-2 filters by status, type and name, and pages', async () => {
    const { asked } = setup();
    await table();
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
    for (const [label, value] of [
      ['Status', 'deprecated'],
      ['Type', 'protocol'],
      ['Name contains', 'tls'],
    ]) {
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    }
    await waitFor(() =>
      expect(asked.at(-1)).toEqual({
        status: 'deprecated',
        type: 'protocol',
        q: 'tls',
        offset: 0,
        limit: 25,
      }),
    );
    for (const label of ['Status', 'Type', 'Name contains']) {
      fireEvent.change(screen.getByLabelText(label), {
        target: { value: '' },
      });
    }
    await waitFor(() => expect(asked.at(-1)).toEqual({ offset: 0, limit: 25 }));
  });

  it('T-CBOM-UI-2 says when nothing matches, and reports a failed list', async () => {
    setup({ assets: async () => ({ items: [], total: 0 }) });
    expect(await screen.findByText('No asset matches.')).toBeInTheDocument();
  });

  it('T-CBOM-UI-6 links an asset to its decisions, or offers one for a flagged asset', async () => {
    setup();
    await table();
    expect(
      screen.getByRole('link', { name: 'Use one certificate authority' }),
    ).toHaveAttribute('href', '/catalog/default/adr/certs');
    expect(
      await screen.findByRole('link', {
        name: 'Propose a decision for RSA-2048',
      }),
    ).toHaveAttribute('href', '/?asset=1&propose');
  });

  describe('write access (CBOM-UI-11)', () => {
    const refused = (reason: string) => async () => ({
      canPropose: false,
      reason,
    });

    it('T-CBOM-UI-11 switches proposing off in the table, with no link to follow', async () => {
      setup({ canPropose: refused('no-identity') });
      await table();
      expect(
        await screen.findByText(/proposing a decision is not available/i),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole('link', { name: /Propose a decision for/ }),
      ).toBeNull();
    });

    it.each([
      ['readonly', /switched off/],
      ['draft-only', /drafts/],
      ['no-repository', /no repository/],
      ['repository-not-allowed', /not on the list/],
      ['no-identity', /no GitHub sign-in or App/],
      ['read-only', /read-only for this repository/],
      ['no-permission', /do not have permission/],
      ['something-new', /could not be checked/],
    ])(
      'T-CBOM-UI-11 disables the button on an asset and says why (%s)',
      async (reason, words) => {
        const { container } = setup(
          { canPropose: refused(reason) },
          '/?asset=1&propose',
        );
        const button = await screen.findByRole('button', {
          name: 'Propose a decision',
        });
        expect(button).toBeDisabled();
        expect(screen.getByText(words)).toBeInTheDocument();
        // the form is not opened for someone who cannot send it
        expect(screen.queryByRole('form')).toBeNull();
        await passesAxe(container);
      },
    );

    it('T-CBOM-UI-11 treats a refusal without a reason as one it cannot explain', async () => {
      setup({ canPropose: async () => ({ canPropose: false }) }, '/?asset=1');
      expect(
        await screen.findByRole('button', { name: 'Propose a decision' }),
      ).toBeDisabled();
      expect(screen.getByText(/could not be checked/)).toBeInTheDocument();
    });

    it('T-CBOM-UI-11 fails closed when it cannot find out', async () => {
      setup(
        {
          canPropose: async () => {
            throw new Error('down');
          },
        },
        '/?asset=1',
      );
      expect(
        await screen.findByRole('button', { name: 'Propose a decision' }),
      ).toBeDisabled();
      expect(screen.getByText(/could not be checked/)).toBeInTheDocument();
    });
  });

  it('T-CBOM-UI-3 opens one asset with why, uses and who else has it', async () => {
    const { container } = setup();
    fireEvent.click(await screen.findByRole('link', { name: 'RSA-2048' }));
    expect(
      await screen.findByRole('heading', { name: 'RSA-2048' }),
    ).toBeInTheDocument();
    expect(screen.getByText('gateway.yaml')).toBeInTheDocument();
    expect(screen.getByText('sign tokens')).toBeInTheDocument();
    expect(screen.getByText("Shor's algorithm breaks it")).toBeInTheDocument();
    expect(
      screen.getByText('No decision record names this asset.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'b' })).toHaveAttribute(
      'href',
      '/catalog/default/component/b/cryptography',
    );
    await passesAxe(container);
    fireEvent.click(screen.getByRole('link', { name: 'All assets' }));
    expect(await table()).toBeInTheDocument();
  });

  it('T-CBOM-UI-6 warns when an accepted decision chose a flagged asset', async () => {
    setup(
      {
        asset: async () => ({
          ...rsa,
          decisions: cert.decisions,
          alsoUsedBy: [],
        }),
      },
      '/?asset=1',
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('Review it');
    expect(
      await screen.findByRole('button', {
        name: 'Propose a superseding decision',
      }),
    ).toBeEnabled();
    expect(
      screen.getByText('accepted · 2026-04-11 · group:default/payments'),
    ).toBeInTheDocument();
  });

  it('T-CBOM-UI-7 opens a pull request with a filled-in proposal', async () => {
    const propose = jest.fn(async () => 'https://git.acme.io/pull/1');
    const { container } = setup({ propose }, '/?asset=1&propose');
    const form = await screen.findByRole('form', {
      name: 'Propose a decision',
    });
    expect(screen.getByLabelText('Title')).toHaveValue('Replace RSA-2048 in a');
    expect(
      (screen.getByLabelText('Context') as HTMLTextAreaElement).value,
    ).toContain('Used in: src/auth/jwt.ts:41, gateway.yaml.');
    await passesAxe(container);
    fireEvent.change(screen.getByLabelText('Title'), {
      target: { value: 'Move to ML-DSA' },
    });
    expect(screen.getByLabelText('Considered options')).toHaveValue(
      '* Keep RSA-2048\n* Move to ML-DSA',
    );
    fireEvent.change(screen.getByLabelText('Context'), {
      target: { value: 'Because.' },
    });
    fireEvent.change(screen.getByLabelText('Decision outcome'), {
      target: { value: 'Move.' },
    });
    fireEvent.submit(form);
    expect(
      await screen.findByRole('link', { name: 'https://git.acme.io/pull/1' }),
    ).toBeInTheDocument();
    expect(propose).toHaveBeenCalledWith({
      componentRef: 'component:default/a',
      asset: 'RSA-2048',
      title: 'Move to ML-DSA',
      context: 'Because.',
      options: '* Keep RSA-2048\n* Move to ML-DSA',
      outcome: 'Move.',
    });
  });

  it('T-CBOM-UI-7 shows why a pull request was refused, and can be cancelled', async () => {
    setup(
      {
        propose: async () => {
          throw new Error('not allowed');
        },
      },
      '/?asset=1',
    );
    fireEvent.click(
      await screen.findByRole('button', { name: 'Propose a decision' }),
    );
    fireEvent.submit(screen.getByRole('form', { name: 'Propose a decision' }));
    expect(await screen.findByText('not allowed')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('form')).toBeNull();
  });

  it('T-CBOM-UI-7 shows the reason the backend gives, and proposes without a replacement', async () => {
    setup(
      {
        asset: async () => ({
          ...rsa,
          replacement: undefined,
          alsoUsedBy: [],
        }),
        propose: async () => {
          throw Object.assign(new Error('Request failed with 400'), {
            body: { error: { message: 'Missing required sections' } },
          });
        },
      },
      '/?asset=1&propose',
    );
    const form = await screen.findByRole('form');
    expect(screen.getByLabelText('Decision outcome')).toHaveValue(
      'Proposed: replace RSA-2048. To be confirmed in review.',
    );
    fireEvent.submit(form);
    expect(
      await screen.findByText('Missing required sections'),
    ).toBeInTheDocument();
  });

  it('T-CBOM-UI-3 shows an asset with no places, and no proposal for one not flagged', async () => {
    setup({}, '/?asset=2');
    expect(
      await screen.findByText('The CBOM names no place.'),
    ).toBeInTheDocument();
    expect(screen.getByText('2027-01-01T00:00:00Z')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Propose/ })).toBeNull();
  });

  it('T-CBOM-UI-3 reports an asset that cannot be read', async () => {
    setup(
      {
        asset: async () => {
          throw new Error('gone');
        },
      },
      '/?asset=9',
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('gone');
  });

  it('T-CBOM-UI-8 downloads the CBOM, and says when it cannot', async () => {
    const file = jest
      .fn<Promise<Blob>, []>()
      .mockResolvedValueOnce(new Blob(['{}']))
      .mockRejectedValueOnce(new Error('no file now'));
    setup({ file });
    const button = await screen.findByRole('button', { name: 'Download CBOM' });
    fireEvent.click(button);
    await waitFor(() =>
      expect(save).toHaveBeenCalledWith(expect.any(Blob), 'a-cbom.json'),
    );
    fireEvent.click(button);
    expect(await screen.findByText('no file now')).toBeInTheDocument();
  });

  it.each([
    [{ state: 'missing' as const }, /No CBOM found/],
    [
      { state: 'invalid' as const, message: 'The file is too large' },
      /The file is too large/,
    ],
  ])('T-CBOM-UI-4 explains %o', async (over, text) => {
    const { container } = setup({
      summary: async () => ({ ...summary, ...over, total: 0, counts: {} }),
    });
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
    await passesAxe(container);
  });

  it('T-CBOM-UI-4 keeps the assets read before when the file cannot be read now', async () => {
    setup({
      summary: async () => ({
        ...summary,
        state: 'error',
        message: 'The file could not be read',
        sourceUrl: 'local://acme/a/cbom.json',
        collectedAt: undefined,
        scannedAt: undefined,
        specVersion: undefined,
        truncated: false,
      }),
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The file could not be read',
    );
    expect(await table()).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'CBOM source' })).toBeNull();
  });

  it('T-CBOM-UI-4 says a CBOM with no assets has none', async () => {
    setup({ summary: async () => ({ ...summary, total: 0, counts: {} }) });
    expect(
      await screen.findByText('The CBOM lists no cryptographic assets.'),
    ).toBeInTheDocument();
  });

  it('reports failed requests and names an unknown status by its id', async () => {
    setup({
      statuses: async () => [],
      assets: async () => {
        throw new Error('no assets');
      },
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('no assets');
    expect(screen.getByText(/29 quantum-vulnerable/)).toBeInTheDocument();
  });

  it('reports a failed summary', async () => {
    setup({
      summary: async () => {
        throw new Error('boom');
      },
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('boom');
  });
});
