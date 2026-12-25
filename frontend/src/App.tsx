import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { Header } from './components/layout/Header';
import { PAGES, Page, Sidebar } from './components/layout/Sidebar';
import { Scene } from './components/layout/Scene';
import { Loading, Problem } from './components/Panel';
import { useSettings } from './lib/settings';
import { useAsync } from './lib/useAsync';
import { fetchAlerts, fetchCyclones, fetchDetail, fetchHistory, fetchLive, fetchPerformance, fetchStatus, startScan } from './services/api';
import { LiveStatus } from './types';

const OverviewPage = lazy(() => import('./pages/OverviewPage').then((m) => ({ default: m.OverviewPage })));
const LivePage = lazy(() => import('./pages/LivePage').then((m) => ({ default: m.LivePage })));
const DetectionPage = lazy(() => import('./pages/DetectionPage').then((m) => ({ default: m.DetectionPage })));
const IdentificationPage = lazy(() => import('./pages/IdentificationPage').then((m) => ({ default: m.IdentificationPage })));
const TrackingPage = lazy(() => import('./pages/TrackingPage').then((m) => ({ default: m.TrackingPage })));
const HistoryPage = lazy(() => import('./pages/HistoryPage').then((m) => ({ default: m.HistoryPage })));
const ReportsPage = lazy(() => import('./pages/ReportsPage').then((m) => ({ default: m.ReportsPage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));

/** Shown first: strong, close to a crowded coast, and well before its peak, so there is something to forecast. */
const OPENING = { id: 'IO012023', at: '2023-05-13T00:00:00' };
const WITH_STORM: Page[] = ['overview', 'identification', 'tracking', 'reports'];

interface Route { page: Page; id?: string; at?: string }

/** #/tracking/IO012023/2023-05-13T00:00:00 : any page, storm and moment can be linked to. */
const parse = (): Route => {
  const [page, id, at] = window.location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  return { page: page in PAGES ? (page as Page) : 'overview', id: id || undefined, at: at || undefined };
};
const href = (r: Route) => `#/${[r.page, r.id, r.id && r.at].filter(Boolean).join('/')}`;

export default function App() {
  const { settings } = useSettings();
  const [route, setRoute] = useState<Route>(parse);
  const [menu, setMenu] = useState(false);
  const [mode, setMode] = useState<'replay' | 'live'>('replay');
  const roster = useAsync(fetchCyclones, []);
  const alerts = useAsync(fetchAlerts, []);
  const history = useAsync(fetchHistory, []);
  const performance = useAsync(fetchPerformance, []);
  const status = useAsync(fetchStatus, []);
  const storms = roster.data?.cyclones ?? [];

  // The storm in focus follows the user from page to page
  const [focus, setFocus] = useState<{ id: string; at?: string }>(() => {
    const r = parse();
    return WITH_STORM.includes(r.page) && r.id ? { id: r.id, at: r.at } : OPENING;
  });
  const known = !storms.length || storms.some((s) => s.cyclone_id === focus.id);
  const id = known ? focus.id : storms[0].cyclone_id;
  const detail = useAsync(() => fetchDetail(id, known ? focus.at : undefined), [id, focus.at, known]);
  const shown = detail.data?.cyclone_id === id ? detail : { ...detail, data: null };

  useEffect(() => {
    const sync = () => {
      const r = parse();
      setRoute(r);
      if (WITH_STORM.includes(r.page) && r.id) setFocus({ id: r.id, at: r.at });
    };
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  useEffect(() => {
    document.title = `${PAGES[route.page].label} | CYCLONE AI`;
  }, [route.page]);

  const go = useCallback((page: Page) => {
    window.location.hash = href(WITH_STORM.includes(page) ? { page, ...focus } : { page });
    window.scrollTo({ top: 0 });
  }, [focus]);
  const openStorm = useCallback((storm: string, at?: string) => {
    setMode('replay');
    setFocus({ id: storm, at });
    window.location.hash = href({ page: WITH_STORM.includes(route.page) ? route.page : 'overview', id: storm, at });
  }, [route.page]);
  // Replay steps replace the address, so Back leaves the storm instead of undoing each step
  const seek = useCallback((at: string) => {
    setFocus({ id, at });
    window.history.replaceState(null, '', href({ page: route.page, id, at }));
  }, [id, route.page]);
  const openRecord = useCallback((storm?: string) => {
    window.location.hash = href({ page: 'history', id: storm });
  }, []);

  // Live state: polled quickly while a scan runs, slowly otherwise
  const [live, setLive] = useState<LiveStatus | null>(null);
  const [liveError, setLiveError] = useState<string | null>(null);
  const refresh = useCallback(() => fetchLive().then((s) => { setLive(s); setLiveError(null); }).catch((e: Error) => setLiveError(e.message)), []);
  const running = live?.state.status === 'running';
  useEffect(() => {
    refresh();
    const t = window.setInterval(refresh, running ? 900 : 60_000);
    return () => window.clearInterval(t);
  }, [running, refresh]);
  const scan = useCallback((at?: string) => {
    startScan(at).then(setLive).catch((e: Error) => setLiveError(e.message));
  }, []);
  const lastAuto = useRef(0);
  useEffect(() => {
    const stale = !live?.scan || live.scan.age_minutes > 95; // a past scan the user chose counts as stale too
    if (settings.autoScan && live?.available && !running && stale && Date.now() - lastAuto.current > 30 * 60_000) {
      lastAuto.current = Date.now();
      scan();
    }
  }, [settings.autoScan, live, running, scan]);

  const records = history.data?.storms ?? [];
  const shared = { detail: shown, storms, onSeek: seek, onStorm: openStorm };

  return (
    <div className="lg:flex min-h-[100dvh]">
      <Sidebar page={route.page} onGo={go} open={menu} onClose={() => setMenu(false)} />
      <div className="relative flex-1 min-w-0 flex flex-col">
        <Scene tall={route.page === 'overview'} />
        <Header
          live={live} online={!roster.error && !liveError} alerts={alerts.data?.alerts ?? []} storms={storms} history={records}
          onMenu={() => setMenu(true)} onGo={go} onStorm={openStorm} onHistory={openRecord}
        />
        <main className="relative flex-1 w-full max-w-[1640px] mx-auto px-4 sm:px-8 pt-3 pb-8">
          {roster.error ? <Problem message={roster.error} className="h-96" /> : (
            <Suspense fallback={<Loading className="h-96" />}>
              <div key={route.page} className="animate-rise">
                {route.page === 'overview' && <OverviewPage {...shared} history={records} live={live} performance={performance.data} mode={mode} onMode={setMode} onGo={go} />}
                {route.page === 'live' && <LivePage live={live} error={liveError} performance={performance.data} onScan={scan} />}
                {route.page === 'detection' && <DetectionPage performance={performance.data} />}
                {route.page === 'identification' && <IdentificationPage {...shared} />}
                {route.page === 'tracking' && <TrackingPage {...shared} performance={performance.data} />}
                {route.page === 'history' && <HistoryPage history={history} selected={route.id} onSelect={openRecord} onReplay={(s) => { setFocus({ id: s }); window.location.hash = href({ page: 'overview', id: s }); setMode('replay'); }} />}
                {route.page === 'reports' && <ReportsPage {...shared} />}
                {route.page === 'settings' && <SettingsPage status={status.data} error={status.error} />}
              </div>
            </Suspense>
          )}
        </main>
        <footer className="no-print relative px-4 sm:px-8 pb-6 text-sm text-mute max-w-[1640px] w-full mx-auto">Satellite data and best tracks from NOAA. Header: Hurricane Melissa at sunrise, 28 October 2025, colour-graded from GOES-19. A research project, not an official warning service.</footer>
      </div>
    </div>
  );
}
