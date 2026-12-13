import { fireEvent, render, screen } from '@testing-library/react';
import { axe } from 'jest-axe';
import { SelectField, StatusPill, Table, Td, UnitSelect, readable } from './ui';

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

describe('UnitSelect and SelectField', () => {
  it('puts the organisation select and any further select in one aligned row (FE-DASH-6)', () => {
    render(
      <UnitSelect units={[{ id: 'a', name: 'A' }]} value="" onChange={() => {}}>
        <SelectField label="Sort by" value="x" onChange={() => {}}>
          <option value="x">X</option>
        </SelectField>
      </UnitSelect>,
    );
    const row = screen.getByRole('group', { name: 'Filters' });
    expect(row).toHaveStyle({ display: 'flex', alignItems: 'center' });
    for (const name of ['Organisation', 'Sort by']) {
      const select = screen.getByRole('combobox', { name });
      expect(row).toContainElement(select);
      // the label and the control share one centre line, and both selects are as tall as a touch target
      expect(select.closest('label')).toHaveStyle({
        display: 'inline-flex',
        alignItems: 'center',
      });
      expect(select).toHaveStyle({ minHeight: '44px' });
    }
  });

  it('calls onChange with the chosen value', () => {
    const onChange = jest.fn();
    render(
      <SelectField label="Sort by" value="x" onChange={onChange}>
        <option value="x">X</option>
        <option value="y">Y</option>
      </SelectField>,
    );
    fireEvent.change(screen.getByRole('combobox', { name: 'Sort by' }), {
      target: { value: 'y' },
    });
    expect(onChange).toHaveBeenCalledWith('y');
  });
});
