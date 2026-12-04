import { ReactNode } from 'react';

/** Small, dependency-free building blocks. Colours derive from the surrounding Backstage theme (ADR017). */
export const colors = {
  muted: 'color-mix(in srgb, currentColor 80%, transparent)',
  border: 'color-mix(in srgb, currentColor 45%, transparent)',
  hairline: 'color-mix(in srgb, currentColor 16%, transparent)',
  surface: 'color-mix(in srgb, currentColor 4%, transparent)',
  error: '#e5484d',
};

export function Page(props: { children: ReactNode }) {
  return <div style={{ padding: 24 }}>{props.children}</div>;
}

export function Panel(props: {
  title: string;
  id: string;
  children: ReactNode;
  description?: string;
}) {
  return (
    <section
      aria-labelledby={`${props.id}-h`}
      style={{
        border: `1px solid ${colors.hairline}`,
        borderRadius: 12,
        padding: 20,
        marginBottom: 20,
        background: colors.surface,
      }}
    >
      <h2 id={`${props.id}-h`} style={{ margin: '0 0 8px', fontSize: 17 }}>
        {props.title}
      </h2>
      {props.description && (
        <p style={{ margin: '0 0 12px', color: colors.muted }}>
          {props.description}
        </p>
      )}
      {props.children}
    </section>
  );
}

export function Notice(props: { kind: 'error' | 'info'; children: ReactNode }) {
  return (
    <p
      role={props.kind === 'error' ? 'alert' : 'status'}
      style={{
        border: `2px solid ${
          props.kind === 'error' ? colors.error : colors.border
        }`,
        borderRadius: 8,
        padding: 12,
      }}
    >
      {props.children}
    </p>
  );
}
