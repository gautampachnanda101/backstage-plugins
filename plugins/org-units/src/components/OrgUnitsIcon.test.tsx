import { render } from '@testing-library/react';
import { OrgUnitsIcon } from './OrgUnitsIcon';
import { expectNoA11yViolations } from '../testUtils';

describe('OrgUnitsIcon', () => {
  it('is decorative', async () => {
    const { container } = render(<OrgUnitsIcon />);
    expect(container.querySelector('svg')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
    await expectNoA11yViolations(container);
  });
});
