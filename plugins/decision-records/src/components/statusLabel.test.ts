import { categoryLabel, statusLabel } from './statusLabel';

describe('statusLabel', () => {
  it('T-FE-STAT-3 writes every status the same way on every screen', () => {
    expect(statusLabel('accepted', 'accepted')).toBe('Accepted');
    expect(statusLabel('accepted')).toBe('Accepted');
    expect(statusLabel('review', 'open')).toBe('Review (Open)');
    expect(statusLabel('wip', 'unknown-category')).toBe(
      'Wip (unknown-category)',
    );
    expect(statusLabel()).toBe('none');
    expect(categoryLabel('superseded')).toBe('Superseded');
    expect(categoryLabel('x')).toBe('x');
  });
});
