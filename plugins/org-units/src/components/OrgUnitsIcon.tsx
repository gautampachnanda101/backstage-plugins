/** Sidebar icon: a small tree of three boxes. Decorative, so hidden from assistive technology. */
export function OrgUnitsIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="24"
      height="24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <rect x="9" y="2" width="6" height="5" />
      <rect x="2" y="17" width="6" height="5" />
      <rect x="16" y="17" width="6" height="5" />
      <path d="M12 7v5M5 17v-5h14v5" />
    </svg>
  );
}
