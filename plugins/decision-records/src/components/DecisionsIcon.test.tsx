import { render } from '@testing-library/react';
import { DecisionsIcon } from './DecisionsIcon';
import { expectNoA11yViolations } from '../testUtils';

describe('DecisionsIcon', () => {
  it('T-FE-NAV-2 is decorative: hidden from assistive technology and free of axe violations', async () => {
    const { container } = render(<DecisionsIcon />);
    expect(container.querySelector('svg')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
    await expectNoA11yViolations(container);
  });
});
