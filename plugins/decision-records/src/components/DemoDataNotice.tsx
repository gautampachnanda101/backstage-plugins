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
  if (about.value?.dataSource !== 'demo') return null;
  return (
    <Notice kind="info">
      Demo data: the pull requests, approvals and review comments behind these
      figures are sample files, not real review history. Connect a source
      control integration to see real figures.
    </Notice>
  );
}
