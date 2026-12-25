import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bell, Menu, Search, UserRound, Zap } from 'lucide-react';
import { Alert, CycloneSummary, HistoryStorm, LiveStatus } from '../../types';
import { BASINS, fmtFull, stormTitle } from '../../lib/format';
import { gradeOf } from '../../lib/chart';
import { useSettings } from '../../lib/settings';
import { Page } from './Sidebar';

const SEEN = 'cyclone-ai.seen-alerts';

/** Close a popover on outside click or Escape. */
function usePopover() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  return { open, setOpen, ref };
}

const Clock: React.FC = () => {
  const { settings } = useSettings();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(t);
  }, []);
  const zone = settings.localTime ? undefined : 'UTC';
  return (
    <div className="hidden xl:block text-right leading-tight tabular-nums">
      <div className="font-num text-lg font-semibold">
        {now.toLocaleTimeString('en-GB', { timeZone: zone })} <span className="text-sm font-medium text-mute">{zone ?? 'local'}</span>
      </div>
      <div className="text-sm text-mute">{now.toLocaleDateString('en-GB', { timeZone: zone, weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })}</div>
    </div>
  );
};

interface HeaderProps {
  live: LiveStatus | null;
  online: boolean;
  alerts: Alert[];
  storms: CycloneSummary[];
  history: HistoryStorm[];
  onMenu: () => void;
  onGo: (page: Page) => void;
  onStorm: (id: string, at?: string) => void;
  onHistory: (id: string) => void;
}

export const Header: React.FC<HeaderProps> = ({ live, online, alerts, storms, history, onMenu, onGo, onStorm, onHistory }) => {
  const { settings } = useSettings();
  const bell = usePopover();
  const user = usePopover();
  const find = usePopover();
  const [query, setQuery] = useState('');
  const [seen, setSeen] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(SEEN) ?? '[]');
    } catch {
      return [];
    }
  });
  const unread = alerts.filter((a) => !seen.includes(a.alert_id)).length;
  const markRead = () => {
    const ids = alerts.map((a) => a.alert_id);
    setSeen(ids);
    try {
      localStorage.setItem(SEEN, JSON.stringify(ids));
    } catch {
      /* not saved in private browsing */
    }
  };

  const hits = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    const inArchive = new Set(storms.map((s) => s.cyclone_id));
    const match = (name: string | null, id: string, season: number, basin: string) =>
      q.split(/\s+/).every((w) => `${name ?? ''} ${id} ${season} ${BASINS[basin] ?? ''}`.toLowerCase().includes(w));
    return [
      ...storms.filter((s) => match(s.name, s.cyclone_id, s.season, s.basin))
        .map((s) => ({ id: s.cyclone_id, name: stormTitle(s), season: s.season, basin: s.basin, peak: s.peak_vmax, replay: true })),
      ...history.filter((s) => !inArchive.has(s.id) && match(s.name, s.id, s.season, s.basin)).sort((a, b) => b.peak_vmax - a.peak_vmax)
        .map((s) => ({ id: s.id, name: s.name ?? s.id, season: s.season, basin: s.basin, peak: s.peak_vmax, replay: false }))
    ].slice(0, 8);
  }, [query, storms, history]);

  const pick = (h: (typeof hits)[number]) => {
    setQuery('');
    find.setOpen(false);
    if (h.replay) onStorm(h.id);
    else onHistory(h.id);
  };

  const scan = live?.scan;
  const running = live?.state.status === 'running';
  const pop = 'absolute right-0 top-full mt-2 z-[850] glass !bg-raised p-3 animate-rise';

  return (
    <header className="no-print sticky top-0 z-[800] border-b border-line bg-night/85 backdrop-blur-xl">
      <div className="flex items-center gap-3 sm:gap-5 px-4 sm:px-6 py-3">
        <button className="lg:hidden p-2 -ml-2 text-soft" onClick={onMenu} aria-label="Open menu"><Menu className="w-5 h-5" /></button>
        <div className="min-w-0 mr-auto">
          <h1 className="font-num font-semibold text-sm sm:text-xl tracking-wide leading-tight sm:truncate">CYCLONE DETECTION & IDENTIFICATION SYSTEM</h1>
          <p className="hidden sm:block text-sm text-mute">Atmospheric Intelligence & Real-Time Monitoring</p>
        </div>

        <div ref={find.ref} className="relative hidden md:block">
          <Search className="w-4 h-4 text-mute absolute left-3 top-2.5" />
          <input
            value={query}
            onChange={(e) => { setQuery(e.target.value); find.setOpen(true); }}
            onFocus={() => find.setOpen(true)}
            onKeyDown={(e) => e.key === 'Enter' && hits[0] && pick(hits[0])}
            placeholder="Search 2,000 storms"
            aria-label="Search storms by name, year or region"
            className="field w-44 xl:w-56 !pl-9 !py-2"
          />
          {find.open && query.trim().length > 1 && (
            <div className={`${pop} w-80 !p-1.5`}>
              {hits.length ? hits.map((h) => (
                <button key={h.id} onClick={() => pick(h)} className="w-full flex items-center justify-between gap-3 rounded-md px-3 py-2 text-left hover:bg-white/5">
                  <span>
                    <span className="block text-sm font-medium">{h.name} <span className="text-mute font-normal">{h.season}</span></span>
                    <span className="block text-sm text-mute">{BASINS[h.basin]}, {h.replay ? 'replay available' : 'record only'}</span>
                  </span>
                  <span className="font-num font-semibold tabular-nums" style={{ color: gradeOf(h.peak).color }}>{h.peak} kt</span>
                </button>
              )) : <p className="px-3 py-4 text-sm text-mute">No storm since 2005 matches “{query}”.</p>}
            </div>
          )}
        </div>

        <button
          onClick={() => onGo('live')}
          className="flex items-center gap-2 rounded-md border border-cyan/45 bg-cyan/15 px-3 py-2 text-sm font-semibold text-cyan shadow-glow hover:bg-cyan/25 transition-colors whitespace-nowrap"
          title={scan ? `Last scan ${fmtFull(scan.time)}` : undefined}
        >
          <span className="relative w-2 h-2">
            <span className="absolute inset-0 rounded-full bg-cyan" />
            {(running || scan?.is_live) && <span className="absolute inset-0 rounded-full bg-cyan animate-ping2" />}
          </span>
          <span className="hidden sm:inline">{running ? 'Scanning' : 'Live Monitoring'}</span>
        </button>

        <Clock />

        <div className="hidden xl:flex items-center gap-1.5 text-sm text-soft" title={online ? 'Analysis server responding' : 'Analysis server unreachable'}>
          <span className={`w-2 h-2 rounded-full ${online ? 'bg-green' : 'bg-red'}`} />
          {online ? 'Operational' : 'Offline'}
        </div>

        <div ref={bell.ref} className="relative">
          <button className="relative p-2 rounded-md text-soft hover:text-ink hover:bg-white/5" onClick={() => bell.setOpen(!bell.open)} aria-label={`Notifications, ${unread} unread`} aria-expanded={bell.open}>
            <Bell className="w-5 h-5" />
            {unread > 0 && <span className="absolute top-0.5 right-0.5 min-w-[17px] h-[17px] px-1 grid place-items-center rounded-full bg-red text-[11px] font-semibold text-[#2a0a0a]">{unread}</span>}
          </button>
          {bell.open && (
            <div className={`${pop} w-[min(22rem,calc(100vw-2rem))]`}>
              <div className="flex items-center justify-between mb-2">
                <h2 className="font-semibold">Archive alerts</h2>
                <button onClick={markRead} disabled={!unread} className="text-sm text-cyan disabled:text-mute">Mark all read</button>
              </div>
              <ul className="max-h-80 overflow-y-auto -mx-1.5">
                {alerts.map((a) => (
                  <li key={a.alert_id}>
                    <button onClick={() => { bell.setOpen(false); onStorm(a.cyclone_id, a.timestamp); }} className="w-full flex gap-2.5 text-left rounded-md px-2 py-2 hover:bg-white/5">
                      <Zap className={`w-4 h-4 mt-0.5 shrink-0 ${a.severity === 'CRITICAL' ? 'text-red' : a.severity === 'HIGH' ? 'text-amber' : 'text-sky'}`} />
                      <span className="flex-1">
                        <span className="block text-sm font-medium">{a.name ?? a.cyclone_id}: {a.title.toLowerCase()}</span>
                        <span className="block text-sm text-mute">{a.reason}</span>
                        <span className="block text-sm text-mute tabular-nums">{fmtFull(a.timestamp)}</span>
                      </span>
                      {!seen.includes(a.alert_id) && <span className="w-2 h-2 rounded-full bg-cyan mt-1.5" aria-label="unread" />}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div ref={user.ref} className="relative">
          <button onClick={() => user.setOpen(!user.open)} aria-expanded={user.open} className="flex items-center gap-2.5 rounded-md p-1 pr-1 2xl:pr-2.5 hover:bg-white/5" aria-label="User menu">
            <span className="w-8 h-8 rounded-md grid place-items-center text-[#06201f]" style={{ background: 'linear-gradient(135deg,#20D6C5,#39A9E8)' }}><UserRound className="w-[18px] h-[18px]" /></span>
            <span className="hidden 2xl:block text-sm font-medium">{settings.name}</span>
          </button>
          {user.open && (
            <div className={`${pop} w-60`}>
              <div className="font-medium">{settings.name}</div>
              <p className="text-sm text-mute mb-2">Local profile on this device. The portal has no accounts.</p>
              <button className="chip w-full justify-center" onClick={() => { user.setOpen(false); onGo('settings'); }}>Open settings</button>
            </div>
          )}
        </div>
      </div>
      {running && <div className="h-0.5 bg-cyan transition-[width] duration-500" style={{ width: `${Math.round((live?.state.progress ?? 0) * 100)}%` }} />}
    </header>
  );
};
