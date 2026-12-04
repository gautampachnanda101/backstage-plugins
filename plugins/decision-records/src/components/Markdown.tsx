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
