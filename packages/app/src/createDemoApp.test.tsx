import { createDemoApp } from './createDemoApp';

describe('createDemoApp', () => {
  it('T-FE-NAV-7 builds an app that can render a root element', () => {
    expect(typeof createDemoApp().createRoot).toBe('function');
  });
});
