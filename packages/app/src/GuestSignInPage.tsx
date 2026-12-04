import { SignInPage } from '@backstage/core-components';
import type { SignInPageProps } from '@backstage/core-plugin-api';

/** Demo only: the sign-in page offers the guest user. */
export const GuestSignInPage = (props: SignInPageProps) => (
  <SignInPage {...props} providers={['guest']} />
);

/** Lazy loader for the sign-in page extension. */
export const loadGuestSignInPage = async () => GuestSignInPage;
