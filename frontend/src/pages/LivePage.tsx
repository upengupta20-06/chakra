import React, { useState } from 'react';
import { ListChecks, RefreshCw, Satellite, ShieldAlert } from 'lucide-react';
import { LiveStatus, Performance } from '../types';
import { fmtFull, latLon } from '../lib/format';
import { useSettings } from '../lib/settings';
import { StormMap } from '../components/map/StormMap';
import { PageTitle } from '../components/PageTitle';
import { Key, Loading, Panel, Problem, Source, Stat } from '../components/Panel';
import { AlertPanel } from '../components/storm/AlertPanel';

const age = (min: number) => (min < 90 ? `${min} minutes` : min < 2880 ? `${Math.round(min / 60)} hours` : `${Math.round(min / 1440)} days`);

export const LivePage: React.FC<{ live: LiveStatus | null; error: string | null; performance: Performance | null; onScan: () => void }> = ({ live, error, performance, onScan }) => {
  const { settings, set, wind } = useSettings();
  const [picked, setPicked] = useState<string | null>(null);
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
              <input type="checkbox" checked={settings.autoScan} onChange={(e) => set({ autoScan: e.target.checked })} className="accent-cyan w-4 h-4" />
              Scan every hour while open
            </label>
            <button className="primary" onClick={onScan} disabled={running || !live.available}>
              <RefreshCw className={`w-4 h-4 ${running ? 'animate-spin' : ''}`} />{running ? 'Scanning' : 'Scan the world now'}
            </button>
          </div>
        }
      >
        Downloads NOAA's newest global infrared mosaic and looks for cyclones in every ocean at once.
      </PageTitle>

      {running && (
        <div className="glass px-4 py-3" role="status">
          <div className="flex justify-between text-sm mb-2"><span>{state.step}</span><span className="tabular-nums text-mute">{Math.round(state.progress * 100)}%</span></div>
          <div className="h-1.5 rounded-full bg-well overflow-hidden"><div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${state.progress * 100}%`, background: 'linear-gradient(90deg,#20D6C5,#39A9E8)' }} /></div>
        </div>
      )}
      {state.error && <div className="glass !border-amber/40 px-4 py-3 text-sm text-soft" role="alert">{state.error}</div>}
      {!live.available && <div className="glass px-4 py-3 text-sm text-soft">Scanning is switched off because the live models are not installed. The last saved scan is shown.</div>}

      <div className="glass p-2">
        <StormMap scan={scan} regions={scan?.alerts} selected={picked} onSelect={setPicked} onLocation={(a, b) => setSpot([a, b])} className="h-[440px] sm:h-[620px]">
          <div className="absolute top-3 left-3 z-[500] flex flex-wrap gap-2 pointer-events-none">
            {scan && <Source kind={scan.is_live ? 'live' : 'snapshot'} text={`${scan.is_live ? 'Live' : 'Saved scan'}, ${fmtFull(scan.time)}`} />}
            {spot && <span className="rounded bg-raised/90 px-2 py-0.5 text-sm tabular-nums">Selected {latLon(...spot)}</span>}
          </div>
          {running && <div className="absolute inset-x-0 top-0 h-1/4 z-[480] pointer-events-none animate-sweep" style={{ background: 'linear-gradient(180deg, transparent, rgba(32,214,197,.16) 92%, rgba(32,214,197,.7))' }} />}
          {!scan && !running && <div className="absolute inset-0 z-[450] grid place-items-center"><div className="glass p-6 text-center max-w-sm"><p>No scan yet. It needs an internet connection and about 30 MB of data.</p></div></div>}
        </StormMap>
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-2 pt-2.5 pb-1">
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            <Key color="#20D6C5" label="Normal region" kind="band" /><Key color="#F5DE6B" label="Developing system" kind="band" /><Key color="#FF8A4C" label="Cyclone" kind="band" /><Key color="#FF625F" label="High risk" kind="band" /><Key color="#20D6C5" label="Projected path" kind="dash" />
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
                      <tr key={s.id} onClick={() => setPicked(s.id)} className={`cursor-pointer transition-colors hover:bg-white/5 ${picked === s.id ? 'bg-cyan/10' : ''} ${yes ? '' : 'text-mute'}`}>
                        <td className="td font-medium"><button className="text-left hover:text-cyan">{latLon(s.lat, s.lon)}</button></td>
                        <td className="td">{s.region}</td>
                        <td className="td">
                          <span className="inline-flex items-center gap-2"><span className="w-16 h-1.5 rounded-full bg-well overflow-hidden"><span className="block h-full" style={{ width: `${s.confidence * 100}%`, backgroundColor: yes ? '#20D6C5' : '#F5DE6B' }} /></span>{Math.round(s.confidence * 100)}%</span>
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
