import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { Alert, CycloneSummary, SystemStatus } from '../types';
import { AlertBanner } from '../components/AlertBanner';
import { Loading, Panel, Stat } from '../components/Panel';
import { CycloneMap } from '../maps/CycloneMap';
import { BASINS, fmtDay, stormTitle } from '../lib/format';

interface DashboardPageProps {
  cyclones: CycloneSummary[];
  alerts: Alert[];
  status: SystemStatus | null;
  isLoading: boolean;
  onOpen: (id: string, at?: string) => void;
}

const SORTS = { wind: 'Strongest', recent: 'Latest', ri: 'Rapid first' } as const;

export const DashboardPage: React.FC<DashboardPageProps> = ({ cyclones, alerts, status, isLoading, onOpen }) => {
  const [query, setQuery] = useState('');
  const [basin, setBasin] = useState('ALL');
  const [sort, setSort] = useState<keyof typeof SORTS>('wind');
  const basins = useMemo(() => ['ALL', ...new Set(cyclones.map((c) => c.basin))], [cyclones]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return cyclones
      .filter((c) => basin === 'ALL' || c.basin === basin)
      .filter((c) => `${c.name ?? ''} ${c.cyclone_id} ${c.season} ${BASINS[c.basin] ?? ''}`.toLowerCase().includes(q))
      .sort((a, b) =>
        sort === 'recent' ? b.end_time.localeCompare(a.end_time)
          : sort === 'ri' ? Number(b.had_ri) - Number(a.had_ri) || b.peak_vmax - a.peak_vmax
            : b.peak_vmax - a.peak_vmax);
  }, [cyclones, basin, query, sort]);

  const strongest = cyclones[0];

  return (
    <div className="space-y-4 pb-12">
      <div>
        <h1 className="text-xl font-semibold text-slate-100">Storm archive</h1>
        <p className="text-sm text-slate-400 mt-1">Pick a storm to replay it six hours at a time, with the model seeing only what was known at each moment.</p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <Stat label="Storms" value={cyclones.length || '–'} note={status?.first_time ? `${status.first_time.slice(0, 4)} to ${status.last_time?.slice(0, 4)}` : undefined} />
        <Stat label="Six-hourly fixes with imagery" value={status ? status.fixes.toLocaleString('en') : '–'} note="Four sensors each" />
        <Stat label="Strongest" value={strongest ? strongest.peak_vmax : '–'} unit="kt" note={strongest ? `${stormTitle(strongest)} ${strongest.season}` : undefined} />
        <Stat label="Intensified rapidly" value={cyclones.filter((c) => c.had_ri).length} note="+30 kt or more in 24 h" />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label className="relative">
          <span className="sr-only">Search storms</span>
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Name, id or year"
            className="pl-8 pr-3 py-1.5 w-52 bg-well border border-line rounded text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-600"
          />
        </label>
        {basins.map((b) => (
          <button
            key={b}
            onClick={() => setBasin(b)}
            aria-pressed={basin === b}
            className={`px-2.5 py-1.5 rounded text-xs border ${basin === b ? 'bg-[#15233c] text-cyan-300 border-[#274270]' : 'bg-well text-slate-300 border-line hover:text-white'}`}
          >
            {b === 'ALL' ? 'All basins' : BASINS[b] ?? b}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 h-[520px]">
          <CycloneMap cyclones={shown} onSelectCyclone={onOpen} />
        </div>
        <Panel
          title={`Storms (${shown.length})`}
          className="lg:col-span-4 h-[520px] flex flex-col"
          action={
            <select value={sort} onChange={(e) => setSort(e.target.value as keyof typeof SORTS)} aria-label="Sort storms" className="bg-well border border-line rounded text-xs text-slate-300 px-2 py-1">
              {Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          }
        >
          {isLoading ? (
            <Loading />
          ) : (
            <ul className="space-y-1.5 overflow-y-auto pr-1 flex-1 min-h-0">
              {shown.map((c) => (
                <li key={c.cyclone_id}>
                  <button onClick={() => onOpen(c.cyclone_id)} className="w-full text-left bg-well border border-line hover:border-[#2f436b] p-2.5 rounded flex items-center justify-between gap-2">
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-slate-100 truncate">{stormTitle(c)} <span className="font-normal text-slate-400">{c.season}</span></span>
                      <span className="block text-xs text-slate-400">{BASINS[c.basin] ?? c.basin}, {fmtDay(c.start_time)} to {fmtDay(c.end_time)}</span>
                    </span>
                    <span className="text-right shrink-0">
                      <span className="block text-sm font-semibold tabular-nums" style={{ color: c.intensity_color }}>{c.peak_vmax} kt</span>
                      <span className="block text-xs text-slate-400">{c.had_ri ? 'rapid' : c.intensity_short}</span>
                    </span>
                  </button>
                </li>
              ))}
              {!shown.length && <li className="text-sm text-slate-400 text-center py-10">No storm matches. Clear the search or pick another basin.</li>}
            </ul>
          )}
        </Panel>
      </div>

      {alerts.length > 0 && <AlertBanner alerts={alerts} onOpen={onOpen} />}
    </div>
  );
};
