import { createApp } from '@backstage/frontend-defaults';
import { createFrontendModule } from '@backstage/frontend-plugin-api';
import {
  NavContentBlueprint,
  SignInPageBlueprint,
} from '@backstage/plugin-app-react';
import './demoStyles.css';
import { DemoNav } from './DemoNav';
import { loadGuestSignInPage } from './GuestSignInPage';

const demoModule = createFrontendModule({
  pluginId: 'app',
  extensions: [
    // The sidebar is owned by the app: this one adds a Decisions submenu.
    NavContentBlueprint.make({ params: { component: DemoNav } }),
    SignInPageBlueprint.make({
      params: { loader: loadGuestSignInPage },
    }),
  ],
});

/** Every plugin in this package's dependencies is discovered because app-config sets `app.packages: all`. */
export const createDemoApp = () => createApp({ features: [demoModule] });
