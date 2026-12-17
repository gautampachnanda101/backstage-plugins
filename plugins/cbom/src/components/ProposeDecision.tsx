/*
 * Copyright 2026 The Backstage Authors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { useApi } from '@backstage/core-plugin-api';
import { useState } from 'react';
import { cbomApiRef, type Proposal } from '../api/CbomClient';
import { Notice } from './Notice';
import { link } from './link';

const FIELDS = [
  ['context', 'Context'],
  ['options', 'Considered options'],
  ['outcome', 'Decision outcome'],
] as const;

const field = { display: 'block', width: '100%', marginBottom: 12 } as const;

/** A form that opens a pull request with a proposed ADR (CBOM-UI-7). Nothing is written to a default branch. */
export function ProposeDecision(props: {
  initial: Proposal;
  label: string;
  open?: boolean;
}) {
  const api = useApi(cbomApiRef);
  const [open, setOpen] = useState(Boolean(props.open));
  const [title, setTitle] = useState(props.initial.title);
  const [text, setText] = useState({
    context: props.initial.context,
    options: props.initial.options,
    outcome: props.initial.outcome,
  });
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState<string>();
  const [error, setError] = useState<string>();

  if (url) {
    return (
      <Notice>
        Pull request opened:{' '}
        <a style={link} href={url}>
          {url}
        </a>
      </Notice>
    );
  }
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)}>
        {props.label}
      </button>
    );
  }
  return (
    <form
      aria-label={props.label}
      onSubmit={async e => {
        e.preventDefault();
        setBusy(true);
        setError(undefined);
        try {
          setUrl(await api.propose({ ...props.initial, title, ...text }));
        } catch (failure) {
          // the backend says what is wrong; the response line alone does not
          const { body, message } = failure as Error & {
            body?: { error: { message: string } };
          };
          setError(body?.error.message ?? message);
          setBusy(false);
        }
      }}
    >
      <label>
        Title
        <input
          required
          style={field}
          value={title}
          onChange={e => setTitle(e.target.value)}
        />
      </label>
      {FIELDS.map(([key, label]) => (
        <label key={key}>
          {label}
          <textarea
            required
            rows={4}
            style={field}
            value={text[key]}
            onChange={e => setText(t => ({ ...t, [key]: e.target.value }))}
          />
        </label>
      ))}
      {error && <Notice alert>{error}</Notice>}
      <button type="submit" disabled={busy}>
        Open pull request
      </button>{' '}
      <button type="button" onClick={() => setOpen(false)}>
        Cancel
      </button>
    </form>
  );
}
