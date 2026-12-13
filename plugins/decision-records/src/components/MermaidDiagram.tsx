import { sanitizeSvg } from '@gpachnanda/plugin-decision-records-common';
import createDomPurify from 'dompurify';
import { useEffect, useState } from 'react';
import { Notice } from './ui';

let counter = 0;

/**
 * Renders a Mermaid diagram on demand. The library is loaded only when a record contains a diagram (ADR011),
 * runs in `strict` mode, and its SVG goes through the shared sanitising policy (ADR019 §3).
 * The source is always available as text, which is the accessible alternative (ADR017).
 */
export function MermaidDiagram(props: { source: string }) {
  const [svg, setSvg] = useState<string>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    let cancelled = false;
    const id = `mermaid-${++counter}`;
    import('mermaid')
      .then(async m => {
        // htmlLabels: false keeps labels as SVG <text>; HTML labels sit in <foreignObject>, which sanitizeSvg removes (FE-DIA-6)
        m.default.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          htmlLabels: false,
        });
        const out = await m.default.render(id, props.source);
        if (!cancelled)
          setSvg(sanitizeSvg(out.svg, createDomPurify(window) as never).svg);
      })
      .catch(e => !cancelled && setError((e as Error).message));
    return () => {
      cancelled = true;
    };
  }, [props.source]);

  return (
    <figure style={{ margin: '16px 0' }}>
      {error && (
        <Notice kind="error">This diagram could not be drawn: {error}</Notice>
      )}
      {svg && (
        <div
          role="img"
          aria-label="Diagram. The text alternative follows."
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      )}
      <details>
        <summary>Diagram source (text alternative)</summary>
        <pre
          role="region"
          aria-label="Diagram source"
          // a sideways-scrolling region must take focus so the keyboard can scroll it (WCAG 2.1.1, axe scrollable-region-focusable)
          // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
          tabIndex={0}
          style={{ overflowX: 'auto' }}
        >
          {props.source}
        </pre>
      </details>
    </figure>
  );
}
