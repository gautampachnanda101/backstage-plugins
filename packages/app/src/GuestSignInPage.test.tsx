import { configApiRef, discoveryApiRef } from '@backstage/core-plugin-api';
import {
  TestApiProvider,
  mockApis,
  renderInTestApp,
} from '@backstage/test-utils';
import { screen } from '@testing-library/react';
import { GuestSignInPage, loadGuestSignInPage } from './GuestSignInPage';

describe('GuestSignInPage', () => {
  it('T-FE-NAV-6 offers the guest sign-in', async () => {
    await renderInTestApp(
      <TestApiProvider
        apis={[
          [
            discoveryApiRef,
            mockApis.discovery({ baseUrl: 'http://localhost:7007' }),
          ],
          [
            configApiRef,
            mockApis.config({
              data: {
                app: { title: 'Decision Records' },
                backend: { baseUrl: 'http://localhost:7007' },
              },
            }),
          ],
        ]}
      >
        <GuestSignInPage onSignInSuccess={() => {}} />
      </TestApiProvider>,
    );
    expect(screen.getByText('Guest')).toBeInTheDocument();
  });

  it('lazy-loads the page', async () => {
    expect(await loadGuestSignInPage()).toBe(GuestSignInPage);
  });
});
