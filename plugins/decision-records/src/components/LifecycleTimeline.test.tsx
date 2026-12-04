import { render, screen, within } from '@testing-library/react';
import { LifecycleTimeline } from './LifecycleTimeline';
import { expectNoA11yViolations } from '../testUtils';

describe('LifecycleTimeline', () => {
  it('T-FE-COV-12 renders each step as text in order, with its date and detail, and no accessibility violations', async () => {
    const { container } = render(
      <LifecycleTimeline
        steps={[
          { label: 'Decided', when: '2026-06-20', detail: 'accepted' },
          { label: 'Current status' },
        ]}
      />,
    );
    const list = screen.getByRole('list', { name: 'Lifecycle' });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('Decided');
    expect(items[0]).toHaveTextContent('2026-06-20');
    expect(items[0]).toHaveTextContent('accepted');
    expect(items[1]).toHaveTextContent('Current status');
    await expectNoA11yViolations(container);
  });
});
