const CATEGORY_LABELS: Record<string, string> = {
  open: 'Open',
  accepted: 'Accepted',
  rejected: 'Rejected',
  retired: 'Retired',
  superseded: 'Superseded',
};

const titleCase = (v: string) => v.charAt(0).toUpperCase() + v.slice(1);

/** Display name of a status category, as the filters show it. */
export const categoryLabel = (category: string) =>
  CATEGORY_LABELS[category] ?? category;

/** One way to write a record's status on every screen: "Accepted", or "Review (Open)" when the status differs from its category. */
export function statusLabel(status?: string, category?: string): string {
  if (!status) return 'none';
  if (!category || category === status) return titleCase(status);
  return `${titleCase(status)} (${categoryLabel(category)})`;
}
