import { useApi } from '@backstage/core-plugin-api';
import {
  Link,
  useLocation,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import { decisionRecordsApiRef } from '../api/DecisionRecordsClient';
import { useAsync } from './useAsync';
import { TableSettingsProvider } from './ui';
import { AdoptionTab } from './AdoptionTab';
import { AttentionTab } from './AttentionTab';
import { DashboardTab } from './DashboardTab';
import { EngagementTab } from './EngagementTab';
import { QualityTab } from './QualityTab';
import { ExploreTab } from './ExploreTab';
import { HealthTab } from './HealthTab';
import { PublishTab } from './PublishTab';

const TABS = [
  { id: 'explore', label: 'Explore', render: () => <ExploreTab /> },
  { id: 'dashboard', label: 'Dashboard', render: () => <DashboardTab /> },
  { id: 'attention', label: 'Attention', render: () => <AttentionTab /> },
  { id: 'adoption', label: 'Adoption', render: () => <AdoptionTab /> },
  { id: 'engagement', label: 'Engagement', render: () => <EngagementTab /> },
  { id: 'quality', label: 'Quality', render: () => <QualityTab /> },
  { id: 'health', label: 'Health', render: () => <HealthTab /> },
  { id: 'publish', label: 'Publish', render: () => <PublishTab /> },
] as const;

/**
 * The section comes from the path under the page (`/decisions/health`), which is what the cards and widgets link to,
 * or else from `?tab=`. `base` is where the app mounted the page.
 */
function useSection() {
  const { '*': rest = '' } = useParams();
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const base = pathname.slice(0, pathname.length - rest.length);
  const id = rest.split('/')[0] || params.get('tab');
  return {
    current: TABS.find(t => t.id === id) ?? TABS[0],
    linkTo: (tab: string) =>
      rest || !params.has('tab')
        ? `${base.replace(/\/$/, '')}/${tab}`
        : `?tab=${tab}`,
  };
}

/** The /decisions page: explore every record, then see how healthy and how widely adopted the practice is. */
export function DecisionsPage() {
  const { current, linkTo } = useSection();
  const api = useApi(decisionRecordsApiRef);
  const settings = useAsync(() => api.about(), [api]).value?.tables;
  return (
    <div style={{ padding: 24 }}>
      <h1 style={{ marginTop: 0 }}>Decision records</h1>
      <p>Architecture decisions and proposals, read from git.</p>
      <nav aria-label="Decision records sections">
        <ul
          style={{
            display: 'flex',
            gap: 8,
            listStyle: 'none',
            padding: 0,
            flexWrap: 'wrap',
          }}
        >
          {TABS.map(t => (
            <li key={t.id}>
              <Link
                to={linkTo(t.id)}
                aria-current={t.id === current.id ? 'page' : undefined}
                style={{
                  display: 'inline-block',
                  minHeight: 44,
                  minWidth: 44,
                  padding: '10px 16px',
                  boxSizing: 'border-box',
                  border: '2px solid currentColor',
                  borderRadius: 8,
                  fontWeight: t.id === current.id ? 700 : 400,
                  textDecoration: t.id === current.id ? 'none' : 'underline',
                }}
              >
                {t.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <TableSettingsProvider settings={settings ?? {}}>
        {current.render()}
      </TableSettingsProvider>
    </div>
  );
}
