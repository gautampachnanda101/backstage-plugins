import { useApi } from '@backstage/core-plugin-api';
import { decisionRecordsApiRef } from '../api/DecisionRecordsClient';
import { useAsync } from './useAsync';
import { Notice } from './ui';

/**
 * Says so when the figures on a screen are built from demo data. In demo mode, commits come from local checkouts
 * and pull requests, approvals and comments come from sample files, so they are not real review history.
 */
export function DemoDataNotice() {
  const api = useApi(decisionRecordsApiRef);
  const about = useAsync(() => api.about(), [api]);
  const source = about.value?.dataSource;
  if (source === 'mixed')
    return (
      <Notice kind="info">
        Some of these figures are demo data: for the repositories read from
        sample folders, the pull requests, approvals and review comments are
        sample files. The other repositories are read live from the source
        control provider.
      </Notice>
    );
  if (source !== 'demo') return null;
  return (
    <Notice kind="info">
      Demo data: the pull requests, approvals and review comments behind these
      figures are sample files, not real review history. Connect a source
      control integration to see real figures.
    </Notice>
  );
}
