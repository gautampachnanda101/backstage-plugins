export interface TimelineStep {
  label: string;
  when?: string;
  detail?: string;
}

/** Ordered steps of a record's life. Every step is text, never colour alone (FE-REC-3). */
export function LifecycleTimeline(props: { steps: TimelineStep[] }) {
  return (
    <ol
      aria-label="Lifecycle"
      style={{
        listStyle: 'none',
        margin: 0,
        padding: 0,
        display: 'grid',
        gap: 12,
      }}
    >
      {props.steps.map(s => (
        <li
          key={s.label}
          style={{ borderLeft: '4px solid currentColor', paddingLeft: 12 }}
        >
          <strong>{s.label}</strong>
          {s.when && <span> · {s.when}</span>}
          {s.detail && <div>{s.detail}</div>}
        </li>
      ))}
    </ol>
  );
}
