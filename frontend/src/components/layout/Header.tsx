import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bell, MapPin, Menu, Search, UserRound, Zap } from 'lucide-react';
import { Alert, CycloneSummary, HistoryStorm, LiveStatus } from '../../types';
import { BASINS, fmtFull, stormTitle, timeZoneOf, zoneLabel } from '../../lib/format';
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
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  return (
    <div className="hidden md:block text-right leading-tight tabular-nums [text-shadow:0_1px_8px_rgba(0,9,17,.8)]">
      <div className="font-serif text-[17px]">
        {new Date(now).toLocaleTimeString('en-IN', { timeZone: timeZoneOf(settings.zone), hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true }).toUpperCase()} <span className="text-sm text-glow">{zoneLabel()}</span>
      </div>
      <div className="text-xs text-soft">{new Date(now).toLocaleDateString('en-IN', { timeZone: timeZoneOf(settings.zone), weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</div>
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
  const pop = 'absolute top-full mt-2 z-[850] glass !bg-raised p-3 animate-rise';
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 24);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);

  return (
    <header className={`no-print sticky top-0 z-[800] transition-colors duration-300 ${scrolled ? 'bg-night/85 backdrop-blur-xl border-b border-line' : 'border-b border-transparent'}`}>
      <div className="flex items-center gap-3 sm:gap-5 px-4 sm:px-8 py-3.5">
        <button className="lg:hidden p-2 -ml-2 text-soft" onClick={onMenu} aria-label="Open menu"><Menu className="w-5 h-5" /></button>

        <div ref={find.ref} className="relative flex-1 min-w-0 max-w-[400px]">
          <form
            className="flex items-center rounded-full border border-white/15 bg-[#06131f]/75 backdrop-blur-md pl-4 pr-1 py-1 focus-within:border-gold/60 transition-colors"
            onSubmit={(e) => { e.preventDefault(); if (hits[0]) pick(hits[0]); }}
          >
            <MapPin className="w-[18px] h-[18px] text-gold shrink-0" strokeWidth={1.8} />
            <input
              value={query} onChange={(e) => { setQuery(e.target.value); find.setOpen(true); }} onFocus={() => find.setOpen(true)}
              placeholder="Search storms, years, oceans..." aria-label="Search storms by name, year or region"
              className="flex-1 w-0 min-w-0 bg-transparent px-2.5 sm:px-3 py-1.5 font-serif text-[15px] text-ink text-ellipsis placeholder:text-mute focus:outline-none"
            />
            <button className="grid place-items-center w-9 h-9 rounded-full text-[#1d1305] shrink-0" style={{ background: 'linear-gradient(180deg,#fbeac2,#e7b263)' }} aria-label="Search"><Search className="w-[17px] h-[17px]" strokeWidth={2} /></button>
          </form>
          {find.open && query.trim().length > 1 && (
            <div className={`${pop} left-0 right-0 !p-1.5`}>
              {hits.length ? hits.map((h) => (
                <button key={h.id} onClick={() => pick(h)} className="w-full flex items-center justify-between gap-3 rounded-md px-3 py-2 text-left hover:bg-white/5">
                  <span>
                    <span className="block font-serif">{h.name} <span className="text-mute">{h.season}</span></span>
                    <span className="block text-sm text-mute">{BASINS[h.basin]}, {h.replay ? 'replay available' : 'record only'}</span>
                  </span>
                  <span className="font-num tabular-nums" style={{ color: gradeOf(h.peak).color }}>{h.peak} kt</span>
                </button>
              )) : <p className="px-3 py-4 text-sm text-mute">No storm since 2005 matches “{query}”.</p>}
            </div>
          )}
        </div>

        <div className="ml-auto shrink-0 flex items-center gap-2 sm:gap-5">
        <button
          onClick={() => onGo('live')} title={!online ? 'Analysis server unreachable' : scan ? `Last scan ${fmtFull(scan.time)}` : undefined}
          className="flex items-center gap-2 rounded-full border border-gold/45 bg-[#0d1a26]/75 backdrop-blur-md px-3 sm:px-3.5 h-9 text-sm text-glow hover:border-gold transition-colors whitespace-nowrap"
        >
          <span className="relative w-2 h-2">
            <span className={`absolute inset-0 rounded-full ${online ? 'bg-green' : 'bg-red'}`} />
            {online && (running || scan?.is_live) && <span className="absolute inset-0 rounded-full bg-green animate-ping2" />}
          </span>
          <span className="hidden sm:inline">{!online ? 'Offline' : running ? 'Scanning' : 'Live Monitoring'}</span>
        </button>

        <Clock />

        <div ref={bell.ref} className="relative">
          <button className="relative p-2 rounded-full text-ink hover:text-glow" onClick={() => bell.setOpen(!bell.open)} aria-label={`Notifications, ${unread} unread`} aria-expanded={bell.open}>
            <Bell className="w-[21px] h-[21px]" strokeWidth={1.6} />
            {unread > 0 && <span className="absolute top-0.5 right-0.5 min-w-[17px] h-[17px] px-1 grid place-items-center rounded-full bg-red text-[11px] font-semibold text-[#260905]">{unread}</span>}
          </button>
          {bell.open && (
            <div className={`${pop} right-0 w-[min(22rem,calc(100vw-2rem))]`}>
              <div className="flex items-center justify-between mb-2">
                <h2 className="font-semibold">Archive alerts</h2>
                <button onClick={markRead} disabled={!unread} className="text-sm text-gold disabled:text-mute">Mark all read</button>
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
                      {!seen.includes(a.alert_id) && <span className="w-2 h-2 rounded-full bg-gold mt-1.5" aria-label="unread" />}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div ref={user.ref} className="relative">
          <button onClick={() => user.setOpen(!user.open)} aria-expanded={user.open} className="grid place-items-center rounded-full hover:brightness-125" aria-label="User menu">
            <span className="w-9 h-9 rounded-full grid place-items-center bg-[#04101c] border border-white/15 text-ink"><UserRound className="w-[17px] h-[17px]" strokeWidth={1.7} /></span>
          </button>
          {user.open && (
            <div className={`${pop} right-0 w-60`}>
              <div className="font-medium">{settings.name}</div>
              <p className="text-sm text-mute mb-2">Local profile on this device. The portal has no accounts.</p>
              <button className="chip w-full justify-center" onClick={() => { user.setOpen(false); onGo('settings'); }}>Open settings</button>
            </div>
          )}
        </div>
        </div>
      </div>
      {running && <div className="h-px bg-gold transition-[width] duration-500" style={{ width: `${Math.round((live?.state.progress ?? 0) * 100)}%` }} />}
    </header>
  );
};
