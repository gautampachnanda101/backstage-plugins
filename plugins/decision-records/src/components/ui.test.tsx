import { render, screen } from '@testing-library/react';
import { axe } from 'jest-axe';
import { StatusPill, Table, Td, readable } from './ui';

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

describe('Table', () => {
  it('T-FE-VIS-10 is a focusable region named after its caption, so a table that scrolls sideways can be scrolled by keyboard', async () => {
    const { container } = render(
      <Table caption="Records" columns={['Name']}>
        <tr>
          <Td>One</Td>
        </tr>
      </Table>,
    );
    const region = screen.getByRole('region', { name: 'Records, table' });
    expect(region).toHaveAttribute('tabindex', '0');
    expect(region).toContainElement(screen.getByRole('table'));
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('readable', () => {
  it('says hours up to two days, then days, then years with one decimal', () => {
    expect(readable(2)).toBe('2 h');
    expect(readable(47.9)).toBe('47.9 h');
    expect(readable(48)).toBe('2 days');
    expect(readable(60)).toBe('2.5 days');
    expect(readable(336)).toBe('14 days');
    expect(readable(50553.2)).toBe('5.8 years');
  });
});
