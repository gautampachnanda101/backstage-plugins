import { useApi } from '@backstage/core-plugin-api';
import { decisionRecordsApiRef } from '../api/DecisionRecordsClient';
import type { FindingText } from '../api/types';
import { useAsync } from './useAsync';

const PENDING: FindingText = { label: 'Finding', explanation: '', fix: '' };

/**
 * The description of a finding code, as set by the server's configuration.
 * Until the descriptions have loaded, or if they cannot be loaded, a code is shown as a plain "Finding".
 */
export function useFindingInfo(): (code: string) => FindingText {
  const api = useApi(decisionRecordsApiRef);
  const found = useAsync(() => api.findings(), [api]);
  const catalogue = found.value;
  return code =>
    catalogue
      ? catalogue.items.find(f => f.code === code) ?? catalogue.fallback
      : PENDING;
}
