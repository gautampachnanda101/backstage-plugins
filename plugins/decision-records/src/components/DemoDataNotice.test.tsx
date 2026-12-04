import { screen } from '@testing-library/react';
import { expectNoA11yViolations, makeApi, renderWith } from '../testUtils';
import { DemoDataNotice } from './DemoDataNotice';

describe('DemoDataNotice', () => {
  it('warns when git data is demo data, and passes axe', async () => {
    const { container } = await renderWith(
      <DemoDataNotice />,
      makeApi({ about: async () => ({ dataSource: 'demo' }) }),
    );
    expect(await screen.findByText(/Demo data:/)).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('says nothing for real source control data, or when the answer is not available', async () => {
    const real = await renderWith(<DemoDataNotice />, makeApi());
    await new Promise(r => setTimeout(r, 20));
    expect(real.container).toBeEmptyDOMElement();
    const failing = await renderWith(
      <DemoDataNotice />,
      makeApi({ about: () => Promise.reject(new Error('x')) }),
    );
    await new Promise(r => setTimeout(r, 20));
    expect(failing.container).toBeEmptyDOMElement();
  });
});
