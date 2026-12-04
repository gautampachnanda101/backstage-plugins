import { render, screen } from '@testing-library/react';
import { axe } from 'jest-axe';
import { StatusPill } from './ui';

describe('StatusPill', () => {
  it('T-FE-UI-1 shows the status text with or without a category, with no accessibility violations', async () => {
    const { container } = render(
      <>
        <StatusPill label="Accepted" category="accepted" />
        <StatusPill label="none" />
      </>,
    );
    expect(screen.getByText('Accepted')).toBeInTheDocument();
    expect(screen.getByText('none')).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });
});
