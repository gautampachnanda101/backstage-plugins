import { useApi } from '@backstage/core-plugin-api';
import { usePermission } from '@backstage/plugin-permission-react';
import { useState } from 'react';
import { decisionRecordPublishPermission } from '@gpachnanda/plugin-decision-records-common';
import { decisionRecordsApiRef, RecordRef } from '../api/DecisionRecordsClient';
import type { PublishResult, PublishState } from '../api/types';
import { useAsync, useAsyncRetry } from './useAsync';
import { ActionButton, Notice, Panel, SafeLink } from './ui';

/** A publisher's id with a capital letter: `confluence` is "Confluence" (FE-REC-10). */
export const nameOf = (id: string) => id.charAt(0).toUpperCase() + id.slice(1);

/** What publishing did, in words, for the live region (FE-REC-11). */
function wordsFor(name: string, r: PublishResult): string {
  switch (r.status) {
    case 'published':
      return r.version === undefined
        ? `Published to ${name}.`
        : `Published to ${name}, version ${r.version}.`;
    case 'skipped-unchanged':
      return `Already up to date in ${name}. Nothing was sent.`;
    case 'refused':
      return r.reason
        ? `${name} refused it: ${r.reason}.`
        : `${name} refused it.`;
    default:
      return `Publishing to ${name} failed.`;
  }
}

function lastState(name: string, state: PublishState | undefined) {
  if (!state) return <p style={{ margin: '4px 0 0' }}>Not published yet.</p>;
  const what =
    state.version === undefined
      ? `Last result in ${name}: ${state.lastStatus}.`
      : `Last published: version ${state.version}, ${state.lastStatus}.`;
  return (
    <p style={{ margin: '4px 0 0' }}>
      {what}{' '}
      {state.externalUrl && (
        <SafeLink href={state.externalUrl}>Open the page</SafeLink>
      )}
    </p>
  );
}

/**
 * Publishes this record to each enabled publisher, such as Confluence (FE-REC-6, FE-REC-10 to FE-REC-12). It is not on
 * the page for someone without `record.publish` on the record, or when no publisher is enabled, or when the backend
 * cannot say: the backend checks the permission again for every request.
 */
export function PublishPanel(props: { record: RecordRef; entityRef: string }) {
  const api = useApi(decisionRecordsApiRef);
  const { allowed } = usePermission({
    permission: decisionRecordPublishPermission,
    resourceRef: props.entityRef,
  });
  const targets = useAsync(
    () => (allowed ? api.publishTargets() : Promise.resolve(undefined)),
    [api, allowed],
  );
  const enabled = (targets.value?.publishers ?? []).filter(p => p.enabled);
  const { kind, namespace, name } = props.record;
  const states = useAsyncRetry(
    () =>
      enabled.length
        ? api.publishStates({ kind, namespace, name })
        : Promise.resolve([] as PublishState[]),
    [api, enabled.length, kind, namespace, name],
  );
  const [busy, setBusy] = useState<string>();
  const [said, setSaid] = useState('');
  const [failure, setFailure] = useState<string>();

  if (!allowed || !enabled.length) return null;

  const publish = async (target: string) => {
    const label = nameOf(target);
    setBusy(target);
    setSaid('');
    setFailure(undefined);
    try {
      setSaid(
        wordsFor(label, await api.publish({ kind, namespace, name }, target)),
      );
      states.retry();
    } catch (error) {
      setFailure(`Could not publish to ${label}: ${(error as Error).message}`);
    } finally {
      setBusy(undefined);
    }
  };

  return (
    <Panel
      id="publish"
      title="Publish"
      description="Copies this record to another system as a read-only page. Git stays the source of truth: change the record in git and publish again."
    >
      {enabled.map(p => {
        const label = nameOf(p.id);
        const working = busy === p.id;
        return (
          <div key={p.id} style={{ marginBottom: 12 }}>
            <ActionButton
              disabled={working}
              aria-busy={working}
              onClick={() => publish(p.id)}
            >
              Publish to {label}
            </ActionButton>
            {lastState(
              label,
              states.value?.find(s => s.target === p.id),
            )}
          </div>
        );
      })}
      <p aria-live="polite" style={{ margin: 0 }}>
        {said}
      </p>
      {failure && <Notice kind="error">{failure}</Notice>}
    </Panel>
  );
}
