import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { Navbar, NavTab, TABS } from './components/Navbar';
import { Loading, Problem } from './components/Panel';
import { stormTitle } from './lib/format';
import { useAsync } from './lib/useAsync';
import { DashboardPage } from './pages/DashboardPage';
import { fetchAlerts, fetchCyclones, fetchDetail, fetchStatus } from './services/api';

// Charts are heavy: load them with the pages that use them
const CycloneDetailPage = lazy(() => import('./pages/CycloneDetailPage').then((m) => ({ default: m.CycloneDetailPage })));
const PerformancePage = lazy(() => import('./pages/PerformancePage').then((m) => ({ default: m.PerformancePage })));
const DataExplorerPage = lazy(() => import('./pages/DataExplorerPage').then((m) => ({ default: m.DataExplorerPage })));
const LiveWindyPage = lazy(() => import('./pages/LiveWindyPage').then((m) => ({ default: m.LiveWindyPage })));
const ResearchPage = lazy(() => import('./pages/ResearchPage').then((m) => ({ default: m.ResearchPage })));

interface Route {
  tab: NavTab;
  id?: string;
  at?: string;
}

/** #/detail/AL142024/2024-10-07T18:00:00 : any moment of any storm can be linked to. */
const parse = (): Route => {
  const [tab, id, at] = window.location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  return { tab: tab in TABS ? (tab as NavTab) : 'dashboard', id: id || undefined, at: at || undefined };
};
const href = ({ tab, id, at }: Route) => `#/${[tab, id, at].filter(Boolean).join('/')}`;

export default function App() {
  const [route, setRoute] = useState<Route>(parse);
  const roster = useAsync(fetchCyclones, []);
  const alerts = useAsync(fetchAlerts, []);
  const status = useAsync(fetchStatus, []);
  const cyclones = roster.data?.cyclones ?? [];

  const [last, setLast] = useState<{ id: string; at?: string }>();
  const id = route.tab === 'detail' ? route.id ?? last?.id ?? cyclones[0]?.cyclone_id : undefined;
  const at = route.id ? route.at : last?.at;
  const detail = useAsync(() => (id ? fetchDetail(id, at) : Promise.resolve(null)), [id, at]);

  useEffect(() => {
    const sync = () => setRoute(parse());
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  useEffect(() => {
    if (id) setLast({ id, at });
  }, [id, at]);

  const open = useCallback((storm: string, time?: string) => {
    window.location.hash = href({ tab: 'detail', id: storm, at: time });
    window.scrollTo({ top: 0 });
  }, []);
  // Replay steps replace the address so Back leaves the storm instead of undoing each step
  const seek = useCallback((time: string) => {
    if (!id) return;
    window.history.replaceState(null, '', href({ tab: 'detail', id, at: time }));
    setRoute(parse());
  }, [id]);
  const select = (tab: NavTab) => {
    window.location.hash = href({ tab });
  };

  const storm = detail.data?.cyclone_id === id ? detail.data : null;
  const lastSummary = cyclones.find((c) => c.cyclone_id === last?.id);

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar tab={route.tab} stormLabel={lastSummary && stormTitle(lastSummary)} onSelect={select} />
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-5">
        {roster.error ? (
          <Problem message={roster.error} className="h-96" />
        ) : (
          <Suspense fallback={<Loading className="h-96" />}>
            {route.tab === 'dashboard' && (
              <DashboardPage cyclones={cyclones} alerts={alerts.data?.alerts ?? []} status={status.data} isLoading={roster.loading} onOpen={open} />
            )}
            {route.tab === 'detail' &&
              (storm ? (
                <CycloneDetailPage key={storm.cyclone_id} storm={storm} onBack={() => select('dashboard')} onSeek={seek} onSelectCyclone={open} />
              ) : detail.error ? (
                <Problem message={detail.error} className="h-96" />
              ) : (
                <Loading label="Loading storm" className="h-96" />
              ))}
            {route.tab === 'explorer' && <DataExplorerPage cyclones={cyclones} onSelectCyclone={open} />}
            {route.tab === 'performance' && <PerformancePage />}
            {route.tab === 'research' && <ResearchPage />}
            {route.tab === 'windy' && <LiveWindyPage />}
          </Suspense>
        )}
      </main>
      <footer className="border-t border-line py-4 px-4 text-center text-xs text-slate-400">
        Satellite data and best tracks from NOAA. Research project, not an official warning service.
      </footer>
    </div>
  );
}
