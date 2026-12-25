import React, { useState } from 'react';
import { ListChecks, RefreshCw, Satellite, ShieldAlert } from 'lucide-react';
import { LiveStatus, Performance } from '../types';
import { BASINS, fieldToUtc, fmtFull, latLon, utcToField, zoneLabel } from '../lib/format';
import { useSettings } from '../lib/settings';
import { StormMap } from '../components/map/StormMap';
import { PageTitle } from '../components/PageTitle';
import { Key, Loading, Panel, Problem, Source, Stat } from '../components/Panel';
import { AlertPanel } from '../components/storm/AlertPanel';

/** Moments worth showing when today's oceans are quiet. */
const NOTABLE = [
  { at: '2024-10-07T18:00', label: 'Milton at its peak' },
  { at: '2023-05-13T18:00', label: 'Mocha nearing Myanmar' },
  { at: '2025-10-28T12:00', label: 'Melissa at Jamaica' },
  { at: '2023-02-19T00:00', label: 'Freddy at its peak' }
];

const age = (min: number) => (min < 90 ? `${min} minutes` : min < 2880 ? `${Math.round(min / 60)} hours` : `${Math.round(min / 1440)} days`);

export const LivePage: React.FC<{ live: LiveStatus | null; error: string | null; performance: Performance | null; onScan: (at?: string) => void }> = ({ live, error, performance, onScan }) => {
  const { settings, set, wind } = useSettings();
  const [picked, setPicked] = useState<string | null>(null);
  const [past, setPast] = useState(() => utcToField('2024-10-07T18:00:00'));
  const [spot, setSpot] = useState<[number, number] | null>(null);
  if (!live) return error ? <Problem message={error} className="h-96" /> : <Loading className="h-96" />;
  const { scan, state } = live;
  const running = state.status === 'running';
  const sure = scan?.storms.filter((s) => s.confidence >= 0.5) ?? [];
  const maybe = scan?.storms.filter((s) => s.confidence < 0.5) ?? [];
  const m = performance?.live?.metrics;

  return (
    <div className="space-y-4 lg:space-y-5">
      <PageTitle
        title="Live Monitoring"
        action={
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm text-soft cursor-pointer">
              <input type="checkbox" checked={settings.autoScan} onChange={(e) => set({ autoScan: e.target.checked })} className="accent-gold w-4 h-4" />
              Scan every hour while open
            </label>
            <button className="primary" onClick={() => onScan()} disabled={running || !live.available}>
              <RefreshCw className={`w-4 h-4 ${running ? 'animate-spin' : ''}`} />{running ? 'Scanning' : 'Scan the world now'}
            </button>
          </div>
        }
      >
        Downloads NOAA's newest global infrared mosaic and looks for cyclones in every ocean at once.
      </PageTitle>

      <div className="glass px-4 py-3 flex flex-wrap items-center gap-x-4 gap-y-2.5">
        <span className="text-sm text-soft">Quiet today? Run the same scanner on a past moment:</span>
        <div className="flex flex-wrap gap-1.5">{NOTABLE.map((n) => <button key={n.at} className="chip" disabled={running || !live.available} onClick={() => onScan(n.at)}>{n.label}</button>)}</div>
        <form className="flex items-center gap-2 sm:ml-auto" onSubmit={(e) => { e.preventDefault(); onScan(fieldToUtc(past)); }}>
          <input type="datetime-local" step={1800} min="2021-07-14T06:00" value={past} onChange={(e) => setPast(e.target.value)} aria-label={`Past time to scan, ${zoneLabel()}`} className="field [color-scheme:dark]" />
          <button className="chip" disabled={running || !live.available || !past}>Scan ({zoneLabel()})</button>
        </form>
      </div>

      {running && (
        <div className="glass px-4 py-3" role="status">
          <div className="flex justify-between text-sm mb-2"><span>{state.step}</span><span className="tabular-nums text-mute">{Math.round(state.progress * 100)}%</span></div>
          <div className="h-1.5 rounded-full bg-well overflow-hidden"><div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${state.progress * 100}%`, background: 'linear-gradient(90deg,#E9B567,#8DB8E8)' }} /></div>
        </div>
      )}
      {state.error && <div className="glass !border-amber/40 px-4 py-3 text-sm text-soft" role="alert">{state.error}</div>}
      {!live.available && <div className="glass px-4 py-3 text-sm text-soft">Scanning is switched off because the live models are not installed. The last saved scan is shown.</div>}

      <div className="glass p-2">
        <StormMap scan={scan} regions={scan?.alerts} selected={picked} onSelect={setPicked} onLocation={(a, b) => setSpot([a, b])} className="min-h-[400px] w-full lg:aspect-[5/2]">
          <div className="absolute top-3 left-3 z-[500] flex flex-wrap gap-2 pointer-events-none">
            {scan && <span className="rounded bg-raised/95"><Source kind={scan.is_live ? 'live' : 'snapshot'} text={`${scan.is_live ? 'Live' : 'Saved scan'}, ${fmtFull(scan.time)}`} /></span>}
            {spot && <span className="rounded bg-raised/90 px-2 py-0.5 text-sm tabular-nums">Selected {latLon(...spot)}</span>}
          </div>
          {running && <div className="absolute inset-x-0 top-0 h-1/4 z-[480] pointer-events-none animate-sweep" style={{ background: 'linear-gradient(180deg, transparent, rgba(233,181,103,.16) 92%, rgba(233,181,103,.7))' }} />}
          {!scan && !running && <div className="absolute inset-0 z-[450] grid place-items-center"><div className="glass p-6 text-center max-w-sm"><p>No scan yet. It needs an internet connection and about 30 MB of data.</p></div></div>}
        </StormMap>
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-2 pt-2.5 pb-1">
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            <Key color="#6FA8DC" label="Normal region" kind="band" /><Key color="#F3DD8B" label="Developing system" kind="band" /><Key color="#F08C4A" label="Cyclone" kind="band" /><Key color="#F0604D" label="High risk" kind="band" /><Key color="#F6F1E7" label="Projected path" kind="dash" />
          </div>
          {scan && <span className="text-sm text-mute">Image taken {age(scan.age_minutes)} ago. Orange and red cloud is the coldest and deepest.</span>}
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-4 lg:gap-5">
        <Panel title={sure.length ? `${sure.length} ${sure.length === 1 ? 'cyclone' : 'cyclones'} detected` : 'No cyclone detected'} subtitle={maybe.length ? `${maybe.length} weaker ${maybe.length === 1 ? 'signal' : 'signals'} below the 50% threshold` : undefined} icon={<Satellite className="w-[18px] h-[18px]" />} className="lg:col-span-7">
          {scan?.storms.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px]">
                <thead><tr><th className="th">Position</th><th className="th">Region</th><th className="th">Confidence</th><th className="th">Estimated wind</th><th className="th">Moving</th></tr></thead>
                <tbody className="tabular-nums">
                  {scan.storms.map((s) => {
                    const yes = s.confidence >= 0.5;
                    return (
                      <tr key={s.id} onClick={() => setPicked(s.id)} className={`cursor-pointer transition-colors hover:bg-white/5 ${picked === s.id ? 'bg-gold/10' : ''} ${yes ? '' : 'text-mute'}`}>
                        <td className="td font-medium"><button className="text-left hover:text-gold">{latLon(s.lat, s.lon)}</button></td>
                        <td className="td">{s.region}</td>
                        <td className="td">
                          <span className="inline-flex items-center gap-2"><span className="w-16 h-1.5 rounded-full bg-well overflow-hidden"><span className="block h-full" style={{ width: `${s.confidence * 100}%`, backgroundColor: yes ? '#E9B567' : '#F3DD8B' }} /></span>{Math.round(s.confidence * 100)}%</span>
                        </td>
                        <td className="td">{yes ? <><strong style={{ color: s.intensity_color }}>{wind(s.vmax)} {settings.wind}</strong> <span className="text-mute">({wind(s.vmax_range[0])} to {wind(s.vmax_range[1])})</span></> : 'Not estimated'}</td>
                        <td className="td">{yes && s.movement ? `${s.movement.cardinal_direction}, ${s.movement.speed_kmh} km/h` : '–'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : <p className="text-soft text-sm">{scan ? 'The detector found nothing resembling a cyclone in this scan.' : 'Run a scan to fill this table.'}</p>}
        </Panel>
        <Panel title="Regional alerts" subtitle="Set automatically from this scan" icon={<ShieldAlert className="w-[18px] h-[18px]" />} className="lg:col-span-5">
          {scan ? <AlertPanel alerts={scan.alerts} compact /> : <p className="text-soft text-sm">No scan yet.</p>}
        </Panel>
      </div>

      {scan?.truth && (
        <Panel title="What was really there" subtitle={`Best track at ${fmtFull(scan.time)}, which the scanner does not see`} icon={<ListChecks className="w-[18px] h-[18px]" />}>
          {scan.truth.length ? (
            <div className="overflow-x-auto"><table className="w-full min-w-[520px]">
              <thead><tr><th className="th">Cyclone</th><th className="th">Region</th><th className="th">Wind, best track</th><th className="th">Scanner's estimate</th><th className="th">Result</th></tr></thead>
              <tbody className="tabular-nums">{scan.truth.map((t) => (
                <tr key={t.cyclone_id}><td className="td font-medium">{t.label}</td><td className="td">{BASINS[t.basin]}</td><td className="td">{wind(t.vmax)} {settings.wind}</td><td className="td">{t.estimate !== null ? `${wind(t.estimate)} ${settings.wind}` : '–'}</td>
                  <td className="td font-medium" style={{ color: t.found ? '#6FCF97' : '#F2B65A' }}>{t.found ? `Found, ${t.off_km} km off` : 'Missed'}</td></tr>
              ))}</tbody>
            </table></div>
          ) : <p className="text-sm text-soft">No cyclone of tropical-storm strength was active anywhere.</p>}
        </Panel>
      )}

      {m && (
        <Panel title="How far to trust a live scan" subtitle={`Measured by running this same scanner on ${m.scans} past mosaics from ${m.seasons.join(' to ')}`} icon={<ListChecks className="w-[18px] h-[18px]" />}>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
            <Stat label="Hurricane-force storms found" value={`${m.detected_strong_pct}%`} />
            <Stat label="All cyclones found" value={`${m.detected_pct}%`} note="34 kt or stronger" />
            <Stat label="Detections that were real" value={`${m.precision_pct}%`} note={`${m.false_per_scan} false per scan`} />
            <Stat label="Typical position error" value={m.median_position_error_km} unit="km" />
            <Stat label="Average wind error" value={m.wind_mae} unit="kt" note={`Range holds ${m.wind_coverage_pct}% of the time`} />
          </div>
        </Panel>
      )}
    </div>
  );
};
