import { permissionApiRef } from '@backstage/plugin-permission-react';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { PublishPanel } from './PublishPanel';
import { expectNoA11yViolations, makeApi, renderWith } from '../testUtils';
import type {
  PublishPublisher,
  PublishResult,
  PublishState,
} from '../api/types';

// usePermission keeps answers in a cache shared by the whole file, so each test asks about its own record
let counter = 0;
const entityRef = 'adr:default/use-postgres';

const confluence: PublishPublisher = {
  id: 'confluence',
  enabled: true,
  mode: 'manual',
};

async function show(
  o: {
    allowed?: boolean;
    publishers?: PublishPublisher[];
    states?: PublishState[][];
    publish?: () => Promise<PublishResult>;
    targetsFail?: boolean;
  } = {},
) {
  counter += 1;
  const name = `use-postgres-${counter}`;
  const ref = { kind: 'ADR', namespace: 'default', name };
  const asked = `adr:default/${name}`;
  const states = [...(o.states ?? [[]])];
  const calls = { authorize: 0, targets: 0 };
  const api = makeApi({
    publishTargets: async () => {
      calls.targets += 1;
      if (o.targetsFail) throw new Error('down');
      return { publishers: o.publishers ?? [confluence] };
    },
    publishStates: async () => (states.length > 1 ? states.shift()! : states[0]),
    publish:
      o.publish ??
      (async () => ({ entityRef, status: 'published', version: 1 })),
  });
  const permission = {
    authorize: async () => {
      calls.authorize += 1;
      return {
      result:
        o.allowed === false ? AuthorizeResult.DENY : AuthorizeResult.ALLOW,
      };
    },
  };
  const view = await renderWith(
    <PublishPanel record={ref} entityRef={asked} />,
    api,
    [[permissionApiRef, permission]],
  );
  // waits until the question that decides whether there is a panel has been asked and answered
  const settled = async () => {
    await waitFor(() =>
      expect(o.allowed === false ? calls.authorize : calls.targets).toBeGreaterThan(0),
    );
    await act(async () => {});
  };
  return { api, settled, ...view };
}

describe('PublishPanel', () => {
  it('T-FE-REC-10 is not on the page without the permission', async () => {
    const { container, settled } = await show({ allowed: false });
    await settled();
    expect(container).toBeEmptyDOMElement();
  });

  it('T-FE-REC-10 is not on the page when no publisher is enabled', async () => {
    const { container, settled } = await show({
      publishers: [{ ...confluence, enabled: false }],
    });
    await settled();
    expect(container).toBeEmptyDOMElement();
  });

  it('T-FE-REC-10 is not on the page when the look-up fails, and shows no error', async () => {
    const { container, settled } = await show({ targetsFail: true });
    await settled();
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('T-FE-REC-11 names a button for each enabled publisher, and says where the record was last published', async () => {
    const { container } = await show({
      publishers: [
        confluence,
        { id: 'wiki', enabled: true, mode: 'manual' },
        { id: 'off', enabled: false, mode: 'manual' },
      ],
      states: [
        [
          {
            entityRef,
            target: 'confluence',
            lastStatus: 'published',
            version: 3,
            externalUrl: 'https://wiki.example/pages/7',
          },
        ],
      ],
    });
    expect(
      await screen.findByRole('button', { name: 'Publish to Confluence' }),
    ).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Publish to Wiki' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Publish to Off' })).toBeNull();
    expect(
      await screen.findByText(/Last published: version 3, published/),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: /Open the page/ })).toHaveAttribute(
      'href',
      'https://wiki.example/pages/7',
    );
    expect(screen.getByText('Not published yet.')).toBeVisible();
    await expectNoA11yViolations(container);
  });

  it('T-FE-REC-12 disables the button and sets aria-busy while it works, then announces the result in words', async () => {
    let finish: (r: PublishResult) => void = () => {};
    const { container } = await show({
      publish: () => new Promise(resolve => (finish = resolve)),
    });
    const button = await screen.findByRole('button', {
      name: 'Publish to Confluence',
    });
    fireEvent.click(button);
    await waitFor(() => expect(button).toBeDisabled());
    expect(button).toHaveAttribute('aria-busy', 'true');
    finish({ entityRef, status: 'published', version: 4 });
    const live = await screen.findByText('Published to Confluence, version 4.');
    expect(live.closest('[aria-live]')).toHaveAttribute('aria-live', 'polite');
    expect(button).toBeEnabled();
    expect(button).not.toHaveAttribute('aria-busy', 'true');
    await expectNoA11yViolations(container);
  });

  it.each([
    [
      { entityRef, status: 'published' as const },
      'Published to Confluence.',
    ],
    [
      { entityRef, status: 'refused' as const },
      'Confluence refused it.',
    ],
    [
      { entityRef, status: 'skipped-unchanged' as const },
      'Already up to date in Confluence. Nothing was sent.',
    ],
    [
      { entityRef, status: 'refused' as const, reason: 'other-instance' },
      'Confluence refused it: other-instance.',
    ],
    [
      { entityRef, status: 'failed' as const },
      'Publishing to Confluence failed.',
    ],
  ])('T-FE-REC-12 says %j in words', async (result, words) => {
    await show({ publish: async () => result });
    fireEvent.click(
      await screen.findByRole('button', { name: 'Publish to Confluence' }),
    );
    expect(await screen.findByText(words)).toBeVisible();
  });

  it('T-FE-REC-12 shows a failed request as an error, and the button works again', async () => {
    await show({
      publish: async () => {
        throw new Error('502 bad gateway');
      },
    });
    const button = await screen.findByRole('button', {
      name: 'Publish to Confluence',
    });
    fireEvent.click(button);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not publish to Confluence: 502 bad gateway',
    );
    expect(button).toBeEnabled();
  });

  it('T-FE-REC-10 says the last result when there is no version, and links to the page when there is one', async () => {
    await show({
      states: [
        [
          {
            entityRef,
            target: 'confluence',
            lastStatus: 'failed',
            externalUrl: 'https://wiki.example.com/pages/1',
          },
        ],
      ],
    });
    expect(
      await screen.findByText(/Last result in Confluence: failed\./),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: 'Open the page' })).toHaveAttribute(
      'href',
      'https://wiki.example.com/pages/1',
    );
  });

  it('T-FE-REC-13 reads the state again after a result, so the text matches what was published', async () => {
    await show({
      states: [
        [],
        [
          {
            entityRef,
            target: 'confluence',
            lastStatus: 'published',
            version: 1,
          },
        ],
      ],
    });
    expect(await screen.findByText('Not published yet.')).toBeVisible();
    fireEvent.click(
      await screen.findByRole('button', { name: 'Publish to Confluence' }),
    );
    expect(
      await screen.findByText(/Last published: version 1, published/),
    ).toBeVisible();
  });
});
