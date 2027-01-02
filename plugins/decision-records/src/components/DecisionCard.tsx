import { stringifyEntityRef } from '@backstage/catalog-model';
import { useApi } from '@backstage/core-plugin-api';
import { useEntity } from '@backstage/plugin-catalog-react';
import { useAsync } from './useAsync';
import { declaredFile, DeclaredNotice } from './declaredRecord';
import { decisionRecordsApiRef } from '../api/DecisionRecordsClient';
import { entityPath } from './entityLink';
import { Markdown } from './Markdown';
import { PublishPanel } from './PublishPanel';
import { statusLabel } from './statusLabel';
import { Notice, Panel, TextLink } from './ui';

/** The decision itself, read from git, shown on the entity Overview so nobody has to open another tab to see what was decided. */
export function DecisionCard() {
  const { entity } = useEntity();
  const api = useApi(decisionRecordsApiRef);
  const ref = {
    kind: entity.kind,
    namespace: entity.metadata.namespace ?? 'default',
    name: entity.metadata.name,
  };
  const declared = declaredFile(entity);
  const body = useAsync(
    () => (declared ? Promise.resolve(undefined) : api.recordBody(ref)),
    [api, declared, ref.kind, ref.namespace, ref.name],
  );
  const title = entity.metadata.title ?? entity.metadata.name;
  return (
    <>
      {/* where search lands, so publishing is found without knowing about the Decision tab (FE-REC-13) */}
      <PublishPanel record={ref} entityRef={stringifyEntityRef(entity)} />
      <Panel id="decision" title={title}>
        <p>
          <strong>
            {statusLabel(
              (entity.spec as { status?: string }).status,
              (entity.spec as { statusCategory?: string }).statusCategory,
            )}
          </strong>
        </p>
        {declared && <DeclaredNotice file={declared} />}
        {body.loading && !declared && (
          <Notice kind="info">Loading the record from git…</Notice>
        )}
        {body.error && (
          <Notice kind="error">
            Could not read the record from git: {body.error.message}
          </Notice>
        )}
        {body.value && <Markdown source={body.value.markdown} startAt={2} />}
        <TextLink
          to={`${entityPath(
            `${ref.kind}:${ref.namespace}/${ref.name}`,
          )}/decision`}
        >
          Open full record
        </TextLink>
      </Panel>
    </>
  );
}
