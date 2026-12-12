import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import { StatusPill } from './ui';

/** What the search engine marks in a result. Only the tags it names are read; the rest is plain text. */
export interface Highlight {
  preTag: string;
  postTag: string;
  fields: Record<string, string | undefined>;
}

/** The search document of a decision record (SRCH-DOC). Every field may be missing. */
interface DecisionDocument {
  title: string;
  text: string;
  location: string;
  kind?: string;
  number?: number;
  statusLabel?: string;
  statusCategory?: string;
  orgPath?: string[];
  repo?: string;
  owner?: string;
  updatedAt?: string;
  health?: number;
  openPr?: boolean;
  commentCount?: number;
  diagramTypes?: string[];
}

const SNIPPET = 240;

/**
 * Splits `marked` at the engine's tags. The parts are returned as plain strings, so the text of a record
 * can never become markup (security.md).
 */
function segments(
  marked: string,
  pre: string,
  post: string,
): Array<{ text: string; hit: boolean }> {
  const out: Array<{ text: string; hit: boolean }> = [];
  for (const part of marked.split(pre)) {
    const end = part.indexOf(post);
    if (end < 0) out.push({ text: part, hit: false });
    else {
      out.push({ text: part.slice(0, end), hit: true });
      out.push({ text: part.slice(end + post.length), hit: false });
    }
  }
  return out.filter(s => s.text);
}

function Marked(props: { value: string; highlight?: Highlight }) {
  const { value, highlight } = props;
  if (!highlight) return <>{value}</>;
  return (
    <>
      {segments(value, highlight.preTag, highlight.postTag).map((s, i) =>
        s.hit ? (
          <mark key={i}>{s.text}</mark>
        ) : (
          <Fragment key={i}>{s.text}</Fragment>
        ),
      )}
    </>
  );
}

const day = (iso: string) => iso.slice(0, 10);

/**
 * How an ADR or RFC appears in search results (SRCH-FE-1): title, type, status as text, where it lives, a snippet,
 * and a note when the match was inside a diagram.
 */
export function DecisionSearchResult(props: {
  result?: unknown;
  highlight?: Highlight;
}) {
  const doc = props.result as DecisionDocument | undefined;
  if (!doc) return null;
  const { highlight } = props;
  const title = highlight?.fields.title ?? doc.title;
  const snippet =
    highlight?.fields.text ??
    (doc.text.length > SNIPPET ? `${doc.text.slice(0, SNIPPET)}…` : doc.text);
  const where = [...(doc.orgPath ?? []), doc.repo].filter(Boolean).join(' · ');
  const facts = [
    doc.owner && `Owner ${doc.owner}`,
    doc.updatedAt && `updated ${day(doc.updatedAt)}`,
    doc.health !== undefined && `Health ${doc.health}`,
    doc.openPr && 'open pull request',
    doc.commentCount ? `${doc.commentCount} comments` : undefined,
  ].filter(Boolean);
  return (
    <div style={{ padding: '8px 0' }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <span style={{ fontWeight: 600 }}>
          {[doc.kind, doc.number].filter(x => x !== undefined).join(' ')}
        </span>
        {doc.statusLabel && (
          <StatusPill label={doc.statusLabel} category={doc.statusCategory} />
        )}
        {highlight?.fields.diagramText && (
          <span>
            {['Match in', ...(doc.diagramTypes ?? []), 'diagram'].join(' ')}
          </span>
        )}
      </div>
      <h3 style={{ margin: '4px 0' }}>
        <Link to={doc.location}>
          <Marked value={title} highlight={highlight} />
        </Link>
      </h3>
      {where && <div>{where}</div>}
      <p style={{ margin: '4px 0' }}>
        <Marked value={snippet} highlight={highlight} />
      </p>
      {facts.length > 0 && <div>{facts.join(' · ')}</div>}
    </div>
  );
}
