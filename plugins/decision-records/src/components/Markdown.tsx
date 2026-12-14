import { lazy, Suspense, type ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import rehypeSanitize from 'rehype-sanitize';
import remarkGfm from 'remark-gfm';
import { LINK_STYLE } from './ui';

const Mermaid = lazy(() =>
  import('./MermaidDiagram').then(m => ({ default: m.MermaidDiagram })),
);

/** Where a record's own headings start unless the page says otherwise: under the h2 of a panel (T-FE-A11Y-3). */
const START_AT = 3;
const heading = (level: number, startAt: number) => {
  // h1 of the record becomes startAt, and nothing goes past h6
  const Tag = `h${Math.min(6, level + startAt - 1)}` as 'h3';
  return ({ children }: { children?: ReactNode }) => <Tag>{children}</Tag>;
};

/**
 * Renders repository markdown. Everything is sanitised with the default rehype-sanitize schema (no raw HTML,
 * no scripts, safe URL schemes only), links leave without referrer, and mermaid fences become diagrams.
 */
export function Markdown(props: {
  source: string;
  /** the level that the top heading of the record is shown at, so it sits under the page's own headings */
  startAt?: number;
}) {
  const startAt = props.startAt ?? START_AT;
  return (
    <div style={{ overflowWrap: 'anywhere' }}>
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      rehypePlugins={[rehypeSanitize]}
      components={{
        h1: heading(1, startAt),
        h2: heading(2, startAt),
        h3: heading(3, startAt),
        h4: heading(4, startAt),
        h5: heading(5, startAt),
        h6: heading(6, startAt),
        a: ({ href, children }) => (
          <a href={href} rel="noopener noreferrer" style={LINK_STYLE}>
            {children}
          </a>
        ),
        // a fenced block is set apart from the text with colours derived from the text colour, so it holds in light and
        // dark themes, and it takes focus so the keyboard can scroll it (FE-REC-8, WCAG 2.1.1)
        pre: ({ node, children }) => {
          const code = node?.children[0];
          const language = String(
            (code?.type === 'element' && code.properties.className) ?? '',
          ).match(/language-(\S+)/)?.[1];
          return language === 'mermaid' ? (
            <>{children}</>
          ) : (
            <pre
              role="region"
              aria-label={language ? `Code: ${language}` : 'Code'}
              // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
              tabIndex={0}
              style={{
                overflowX: 'auto',
                padding: 12,
                borderRadius: 6,
                border: '1px solid color-mix(in srgb, currentColor 30%, transparent)',
                background: 'color-mix(in srgb, currentColor 6%, transparent)',
              }}
            >
              {children}
            </pre>
          );
        },
        code: ({ className, children }) => {
          const text = String(children).replace(/\n$/, '');
          return className === 'language-mermaid' ? (
            <Suspense fallback={<p role="status">Loading diagram…</p>}>
              <Mermaid source={text} />
            </Suspense>
          ) : (
            <code className={className}>{children}</code>
          );
        },
      }}
    >
      {props.source}
    </ReactMarkdown>
    </div>
  );
}
