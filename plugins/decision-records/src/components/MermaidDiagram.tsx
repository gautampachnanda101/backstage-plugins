import { sanitizeSvg } from '@gpachnanda/plugin-decision-records-common';
import createDomPurify from 'dompurify';
import { useEffect, useRef, useState } from 'react';
import { Notice } from './ui';

let counter = 0;

/**
 * Whether the page is dark, read from the colour the text has here: Backstage gives light text on a dark theme, and
 * every other colour in this plugin is derived from it too (FE-DIA-12). Rec. 709 luma of the red, green and blue.
 */
function isDark(el: Element) {
  const [r, g, b] = getComputedStyle(el).color.match(/\d+(\.\d+)?/g)!.map(Number);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 127;
}

/**
 * Renders a Mermaid diagram on demand. The library is loaded only when a record contains a diagram (ADR011),
 * runs in `strict` mode, and its SVG goes through the shared sanitising policy (ADR019 §3).
 * The source is always available as text, which is the accessible alternative (ADR017).
 */
export function MermaidDiagram(props: { source: string }) {
  const [svg, setSvg] = useState<string>();
  const [error, setError] = useState<string>();
  const figure = useRef<HTMLElement>(null);
  const [dark, setDark] = useState<boolean>();

  // follow the page theme: read it now, and again whenever the page changes its theme attributes (FE-DIA-12)
  useEffect(() => {
    const read = () => setDark(isDark(figure.current!));
    read();
    const watch = new MutationObserver(read);
    for (const el of [document.documentElement, document.body])
      watch.observe(el, { attributes: true });
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    if (dark === undefined) return undefined;
    let cancelled = false;
    const id = `mermaid-${++counter}`;
    import('mermaid')
      .then(async m => {
        // htmlLabels: false keeps labels as SVG <text>; HTML labels sit in <foreignObject>, which sanitizeSvg removes (FE-DIA-6)
        m.default.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          htmlLabels: false,
          theme: dark ? 'dark' : 'default',
        });
        const out = await m.default.render(id, props.source);
        if (!cancelled)
          setSvg(sanitizeSvg(out.svg, createDomPurify(window) as never).svg);
      })
      .catch(e => !cancelled && setError((e as Error).message));
    return () => {
      cancelled = true;
    };
  }, [props.source, dark]);

  return (
    <figure ref={figure} style={{ margin: '16px 0' }}>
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
