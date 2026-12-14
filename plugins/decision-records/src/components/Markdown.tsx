import { lazy, Suspense } from 'react';
import ReactMarkdown from 'react-markdown';
import rehypeSanitize from 'rehype-sanitize';
import remarkGfm from 'remark-gfm';

const Mermaid = lazy(() =>
  import('./MermaidDiagram').then(m => ({ default: m.MermaidDiagram })),
);

/**
 * Renders repository markdown. Everything is sanitised with the default rehype-sanitize schema (no raw HTML,
 * no scripts, safe URL schemes only), links leave without referrer, and mermaid fences become diagrams.
 */
export function Markdown(props: { source: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      rehypePlugins={[rehypeSanitize]}
      components={{
        a: ({ href, children }) => (
          <a href={href} rel="noopener noreferrer">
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
  );
}
