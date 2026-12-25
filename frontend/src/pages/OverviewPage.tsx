import React, { useState } from 'react';
import { Activity, BellRing, CloudLightning, Compass, Gauge, Globe2, Layers as LayersIcon, MapPin, Navigation, ScanSearch, ShieldAlert, Tornado, Wind } from 'lucide-react';
import { CycloneDetail, CycloneSummary, HistoryStorm, LiveStatus, Performance } from '../types';
import { fetchArchiveDetection, fetchRegions, predictForecast, predictIntensity, predictPath } from '../services/api';
import { BASINS, fmtDayHour, fmtFull, latLon, signed, stormTitle, utc } from '../lib/format';
import { C, gradeOf } from '../lib/chart';
import { Async, useAsync } from '../lib/useAsync';
import { useSettings } from '../lib/settings';
import { ConfidenceChart, IntensityBars, MonthlyBars, PressureChart, WindChart, YearlyArea } from '../components/charts';
import { Layers, StormMap } from '../components/map/StormMap';
import { Key, Loading, Panel, Problem, Ring, Source } from '../components/Panel';
import { AlertPanel } from '../components/storm/AlertPanel';
import { KpiCard } from '../components/storm/KpiCard';
import { ReplayBar } from '../components/storm/ReplayBar';
import { StormPicker } from '../components/storm/StormPicker';
import { Page } from '../components/layout/Sidebar';

interface OverviewPageProps {
  detail: Async<CycloneDetail | null>;
  storms: CycloneSummary[];
  history: HistoryStorm[];
  live: LiveStatus | null;
  performance: Performance | null;
  mode: 'replay' | 'live';
  onMode: (m: 'replay' | 'live') => void;
  onSeek: (t: string) => void;
  onStorm: (id: string, at?: string) => void;
  onGo: (p: Page) => void;
}

const day = 86_400_000;
const isoAt = (iso: string, ms: number) => new Date(utc(iso).getTime() + ms).toISOString().slice(0, 19);
const vs = (d: number, unit = '') => `${signed(d)}${unit}`;

const LayerButton: React.FC<{ on: boolean; onClick: () => void; children: React.ReactNode }> = ({ on, onClick, children }) => (
  <button aria-pressed={on} onClick={onClick} className="chip !bg-raised/85 backdrop-blur">{children}</button>
);

export const OverviewPage: React.FC<OverviewPageProps> = ({ detail, storms, history, live, performance, mode, onMode, onSeek, onStorm, onGo }) => {
  const { settings, wind } = useSettings();
  const [layers, setLayers] = useState<Layers>({ cloud: true, wind: true, path: true, regions: true });
  const [picked, setPicked] = useState<string | null>(null);
  const storm = detail.data;
  const id = storm?.cyclone_id;
  const at = storm?.current_time;
  const replay = mode === 'replay';
  const need = <T,>(run: () => Promise<T>) => (storm ? run() : Promise.reject(new Error('No storm selected')));

  const intensity = useAsync(() => need(() => predictIntensity(id!, at)), [id, at]);
  const seen = useAsync(() => need(() => fetchArchiveDetection(id!, at)), [id, at]);
  const forecast = useAsync(() => need(() => predictForecast(id!, at)), [id, at]);
  const path = useAsync(() => need(() => predictPath(id!, at)), [id, at]);
  const regions = useAsync(() => need(() => fetchRegions(at!)), [id, at]);
  const before = useAsync(() => need(() => fetchRegions(isoAt(at!, -day))), [id, at]);

  const scan = live?.scan ?? null;
  const found = scan?.storms.filter((s) => s.confidence >= 0.5) ?? [];
  const alerts = (replay ? regions.data?.alerts : scan?.alerts) ?? [];
  const raised = alerts.filter((a) => a.level !== 'GREEN').length;
  const count = (r: typeof regions.data) => r?.active.filter((s) => s.vmax >= 34).length ?? 0;
  const top = found.length ? found.reduce((a, b) => (b.vmax > a.vmax ? b : a)) : null;
  const focus = scan?.storms.find((s) => s.id === picked) ?? top;
  const p24 = storm && storm.history.find((h) => h.time === isoAt(storm.current_time, -day).replace(/Z$/, ''));
  const stamp = replay ? (at ? `Replay, ${fmtDayHour(at)}` : 'Replay') : scan ? `Scan of ${fmtDayHour(scan.time)} UTC` : 'No scan yet';
  const toggle = (k: keyof Layers) => setLayers({ ...layers, [k]: !layers[k] });

  return (
    <div className="space-y-4 lg:space-y-5">
      <div className="grid grid-cols-2 md:grid-cols-3 2xl:grid-cols-6 gap-3">
        <KpiCard
          icon={Tornado} label="Active cyclones detected" color={C.model} note={stamp} loading={replay && regions.loading}
          value={replay ? count(regions.data) : scan ? found.length : '–'}
          trend={replay ? before.data && regions.data && { delta: count(regions.data) - count(before.data), text: `${vs(count(regions.data) - count(before.data))} in 24 h`, rising: 'bad' } : scan && { delta: found.length - scan.previous_count, text: `${vs(found.length - scan.previous_count)} in 6 h`, rising: 'bad' }}
        />
        <KpiCard
          icon={ScanSearch} label="Cyclone detection confidence" color={C.alt} unit="%" loading={replay && seen.loading}
          value={replay ? (seen.data ? Math.round(seen.data.cyclone_probability * 100) : '–') : found.length ? Math.round(Math.max(...found.map((s) => s.confidence)) * 100) : '–'}
          note={replay ? `Detector on this frame of ${storm ? stormTitle(storm) : 'the storm'}` : found.length ? 'Highest in this scan' : 'Nothing above 50%'}
        />
        <KpiCard
          icon={Wind} label="Maximum wind speed" color={C.baseline} unit={settings.wind} loading={replay && intensity.loading}
          value={replay ? (intensity.data ? wind(intensity.data.ai_vmax) : '–') : top ? wind(top.vmax) : '–'}
          trend={replay && storm && storm.trend_window_hours ? { delta: storm.delta_vmax, text: `${vs(wind(storm.delta_vmax))} in ${storm.trend_window_hours} h`, rising: 'bad' } : null}
          note={replay ? `Read from imagery. Best track ${storm ? wind(storm.current_vmax) : '–'}` : top ? `Estimated from infrared, ${wind(top.vmax_range[0])} to ${wind(top.vmax_range[1])}` : 'No cyclone to measure'}
        />
        <KpiCard
          icon={Gauge} label="Atmospheric pressure" color="#8fb7ff" unit="hPa"
          value={replay ? (storm ? Math.round(storm.current_mslp) : '–') : top ? top.mslp : '–'}
          trend={replay && storm && p24 ? { delta: Math.round(storm.current_mslp - p24.mslp), text: `${vs(storm.current_mslp - p24.mslp)} in 24 h`, rising: 'good' } : null}
          note={replay ? 'Central pressure, best track' : top ? 'Central, estimated from infrared' : 'No cyclone to measure'}
        />
        <KpiCard icon={Globe2} label="Monitored regions" color={C.model} value={6} note={`Ocean basins, ${alerts.length ? 6 - raised : '–'} calm`} />
        <KpiCard
          icon={BellRing} label="Active weather alerts" color={C.danger} value={alerts.length ? raised : '–'} note={alerts[0] && alerts[0].level !== 'GREEN' ? `Highest: ${alerts[0].region}` : 'All regions normal'}
          trend={replay && before.data ? { delta: raised - before.data.alerts.filter((a) => a.level !== 'GREEN').length, text: `${vs(raised - before.data.alerts.filter((a) => a.level !== 'GREEN').length)} in 24 h`, rising: 'bad' } : null}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 lg:gap-5">
        <div className="xl:col-span-8 glass p-2 flex flex-col">
          <StormMap
            storm={replay ? storm : null} path={replay ? path.data : null} scan={replay ? null : scan} regions={alerts} layers={layers}
            selected={picked} onSelect={setPicked} className="flex-1 min-h-[440px] sm:min-h-[560px]"
          >
            <div className="absolute top-3 left-3 right-3 z-[500] flex flex-wrap items-start justify-between gap-2 pointer-events-none">
              <div className="flex flex-wrap items-center gap-2 pointer-events-auto">
                <div className="flex rounded-md border border-line bg-raised/85 backdrop-blur p-0.5" role="group" aria-label="View">
                  {(['replay', 'live'] as const).map((m) => (
                    <button key={m} aria-pressed={mode === m} onClick={() => onMode(m)} className={`px-3 py-1 rounded text-sm font-medium transition-colors ${mode === m ? 'bg-cyan text-[#06201f]' : 'text-soft hover:text-ink'}`}>
                      {m === 'replay' ? 'Storm replay' : 'Global scan'}
                    </button>
                  ))}
                </div>
                {replay ? <StormPicker storms={storms} value={id} onChange={onStorm} className="!bg-raised/85 backdrop-blur" /> : scan && <span className="rounded bg-raised/95"><Source kind={scan.is_live ? 'live' : 'snapshot'} text={`${scan.is_live ? 'Live' : 'Saved'} scan, ${fmtFull(scan.time)}`} /></span>}
              </div>
              <div className="hidden sm:flex gap-1.5 pointer-events-auto">
                <LayerButton on={layers.cloud} onClick={() => toggle('cloud')}><CloudLightning className="w-3.5 h-3.5" />Satellite</LayerButton>
                {replay && <LayerButton on={layers.wind} onClick={() => toggle('wind')}><Wind className="w-3.5 h-3.5" />Wind</LayerButton>}
                <LayerButton on={layers.path} onClick={() => toggle('path')}><Navigation className="w-3.5 h-3.5" />Path</LayerButton>
                <LayerButton on={layers.regions} onClick={() => toggle('regions')}><LayersIcon className="w-3.5 h-3.5" />Regions</LayerButton>
              </div>
            </div>
            {replay && storm && (
              <div className="absolute bottom-3 left-3 z-[500] hidden md:block rounded-md border border-line bg-raised/85 backdrop-blur px-3 py-2 text-sm pointer-events-none">
                <div className="font-num text-lg font-semibold leading-tight">{latLon(storm.current_latitude, storm.current_longitude)}</div>
                <div className="flex items-center gap-1.5 text-soft">
                  <Navigation className="w-3.5 h-3.5 text-cyan transition-transform duration-500" style={{ transform: `rotate(${storm.movement.bearing_degrees - 45}deg)` }} />
                  Moving {storm.movement.cardinal_direction} at {Math.round(storm.movement.speed_kmh)} km/h
                </div>
              </div>
            )}
            {!replay && !scan && (
              <div className="absolute inset-0 z-[450] grid place-items-center"><div className="glass p-6 text-center"><p className="mb-3">No global scan has been made yet.</p><button className="primary" onClick={() => onGo('live')}>Go to Live Monitoring</button></div></div>
            )}
          </StormMap>
          {replay && storm ? (
            <ReplayBar storm={storm} onSeek={onSeek} busy={detail.loading} className="px-2 pt-2.5 pb-1" />
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 px-2 pt-2.5 pb-1 text-sm text-mute">
              <span>{scan ? 'Boxes mark systems the detector picked out. Solid means above 50% confidence.' : ''}</span>
              <button className="text-cyan hover:underline" onClick={() => onGo('live')}>Open Live Monitoring</button>
            </div>
          )}
          <div className="flex flex-wrap gap-x-4 gap-y-1 px-2 pb-1.5 pt-1">
            {replay ? (
              <>
                <Key color={C.observed} label="Observed track" /><Key color={C.model} label="Projected path and cone" kind="dash" />
                <Key color={C.baseline} label="What happened next" kind="dot" /><Key color="#FF625F" label="Hurricane-force core" kind="band" /><Key color="#FFB547" label="Gale radius" kind="band" />
              </>
            ) : (
              <><Key color="#20D6C5" label="Normal region" kind="band" /><Key color="#F5DE6B" label="Developing system" kind="band" /><Key color="#FF8A4C" label="Cyclone" kind="band" /><Key color="#FF625F" label="High risk" kind="band" /></>
            )}
          </div>
        </div>

        <div className="xl:col-span-4 flex flex-col gap-4 lg:gap-5">
          <Panel>
            {replay ? (
              detail.error ? <Problem message={detail.error} /> : !storm ? <Loading /> : (
                <>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="font-num text-3xl font-semibold leading-none">{stormTitle(storm)}</h2>
                      <p className="text-sm text-mute mt-1.5">{BASINS[storm.basin]}, {storm.season}</p>
                    </div>
                    <Source kind="replay" />
                  </div>
                  <div className="flex items-center gap-5 mt-4">
                    <Ring value={(intensity.data?.ai_vmax ?? 0) / 180} color={gradeOf(intensity.data?.ai_vmax ?? 0).color} label={`Estimated wind ${intensity.data?.ai_vmax ?? 'unknown'} knots`}>
                      <span className="font-num text-4xl font-semibold leading-none tabular-nums">{intensity.data ? wind(intensity.data.ai_vmax) : '–'}</span>
                      <span className="text-sm text-mute">{settings.wind}</span>
                    </Ring>
                    <div className="min-w-0">
                      <div className="text-lg font-semibold leading-tight" style={{ color: gradeOf(intensity.data?.ai_vmax ?? 0).color }}>{intensity.data?.intensity_class ?? 'Estimating'}</div>
                      {intensity.data?.estimated_range && <p className="text-sm text-soft mt-1">90% sure it is between {wind(intensity.data.estimated_range[0])} and {wind(intensity.data.estimated_range[1])} {settings.wind}</p>}
                      <p className="text-sm text-mute mt-1">{storm.trend_window_hours ? storm.trend_desc.replace(/([+-]\d+) kt/, (_, v) => `${vs(wind(Number(v)))} ${settings.wind}`) : 'First fix of this storm.'}</p>
                    </div>
                  </div>
                  <dl className="grid grid-cols-2 gap-x-4 mt-4 text-sm">
                    {([
                      [Compass, 'Heading', `${storm.movement.cardinal_direction}, ${storm.movement.bearing_degrees.toFixed(0)}°`],
                      [Activity, 'Speed', `${Math.round(storm.movement.speed_kmh)} km/h`],
                      [MapPin, 'Gale radius', storm.current_r35 ? `${Math.round(storm.current_r35 * 1.852)} km` : 'Not analysed'],
                      [ShieldAlert, 'Rapid growth, 24 h', forecast.data ? `${Math.round(forecast.data.ri.probability * 100)}% chance` : '–']
                    ] as const).map(([Icon, k, v]) => (
                      <div key={k} className="flex items-center gap-2.5 border-t border-line py-2.5">
                        <Icon className="w-4 h-4 text-cyan shrink-0" strokeWidth={1.8} />
                        <div><dt className="text-mute leading-tight">{k}</dt><dd className="font-medium">{v}</dd></div>
                      </div>
                    ))}
                  </dl>
                  <div className="flex gap-2 mt-3">
                    <button className="primary flex-1" onClick={() => onGo('identification')}>Identify</button>
                    <button className="chip flex-1 justify-center" onClick={() => onGo('tracking')}>Track and predict</button>
                  </div>
                </>
              )
            ) : focus ? (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div><h2 className="font-num text-2xl font-semibold leading-tight">{latLon(focus.lat, focus.lon)}</h2><p className="text-sm text-mute mt-1">{focus.region}</p></div>
                  <Source kind={scan!.is_live ? 'live' : 'snapshot'} />
                </div>
                <div className="flex items-center gap-5 mt-4">
                  <Ring value={focus.confidence} color={focus.confidence >= 0.5 ? C.model : '#F5DE6B'} label={`Confidence ${Math.round(focus.confidence * 100)} percent`}>
                    <span className="font-num text-4xl font-semibold leading-none">{Math.round(focus.confidence * 100)}%</span><span className="text-sm text-mute">confidence</span>
                  </Ring>
                  <div>
                    {focus.confidence >= 0.5 ? (
                      <><div className="text-lg font-semibold" style={{ color: focus.intensity_color }}>{focus.intensity_class}</div><p className="text-sm text-soft mt-1">About {wind(focus.vmax)} {settings.wind}, between {wind(focus.vmax_range[0])} and {wind(focus.vmax_range[1])}</p><p className="text-sm text-mute mt-1">{focus.movement ? `Moving ${focus.movement.cardinal_direction} at ${focus.movement.speed_kmh} km/h` : 'Newly detected'}</p></>
                    ) : (
                      <><div className="text-lg font-semibold text-[#F5DE6B]">Possible system</div><p className="text-sm text-soft mt-1">Below the 50% needed to call it a cyclone. Worth another look at the next scan.</p></>
                    )}
                  </div>
                </div>
              </>
            ) : (
              <div className="py-6 text-center"><Globe2 className="w-9 h-9 text-cyan mx-auto mb-3" strokeWidth={1.4} /><h2 className="text-lg font-semibold">No cyclone detected</h2><p className="text-sm text-mute mt-1">{scan ? `The scan of ${fmtFull(scan.time)} found none above 50% confidence.` : 'Run a scan to check the world now.'}</p></div>
            )}
          </Panel>
          <Panel title="Regional alerts" subtitle={stamp} icon={<ShieldAlert className="w-[18px] h-[18px]" />} className="flex-1">
            {alerts.length ? <AlertPanel alerts={alerts} compact onOpen={(a) => onStorm(a.cyclone_id!, at)} canOpen={(a) => replay && storms.some((s) => s.cyclone_id === a.cyclone_id)} /> : replay && regions.error ? <Problem message={regions.error} className="h-40" /> : <Loading className="h-40" />}
          </Panel>
        </div>
      </div>

      {replay && storm && (
        <div className="grid md:grid-cols-2 gap-4 lg:gap-5">
          <Panel title="Wind speed" subtitle={`${settings.wind}. Click a point to replay that moment.`} action={<div className="flex flex-wrap gap-3"><Key color={C.observed} label="Observed" /><Key color={C.model} label="Forecast" kind="dash" /><Key color={C.baseline} label="What happened" kind="dot" /></div>}>
            <WindChart storm={storm} forecast={forecast.data} onSeek={onSeek} />
          </Panel>
          <Panel title="Central pressure" subtitle="hPa. Lower means stronger." action={<div className="flex gap-3"><Key color={C.observed} label="Observed" /><Key color={C.baseline} label="What happened" kind="dot" /></div>}>
            <PressureChart storm={storm} onSeek={onSeek} />
          </Panel>
        </div>
      )}

      <div className="grid md:grid-cols-2 2xl:grid-cols-4 gap-4 lg:gap-5">
        <Panel title="Cyclones per year" subtitle="All basins, 2005 to 2025" action={<div className="flex gap-3"><Key color={C.alt} label="All" /><Key color={C.baseline} label="Cat 3+" /></div>}>
          {history.length ? <YearlyArea storms={history} from={2005} to={2025} /> : <Loading className="h-48" />}
        </Panel>
        <Panel title="How strong they get" subtitle="Peak class of every storm since 2005">{history.length ? <IntensityBars storms={history} /> : <Loading className="h-48" />}</Panel>
        <Panel title="When they form" subtitle="Storms by month of formation">{history.length ? <MonthlyBars storms={history} /> : <Loading className="h-48" />}</Panel>
        <Panel title="Detector confidence" subtitle="On test scenes from 2022 to 2025" action={<div className="flex gap-3"><Key color={C.model} label="Cyclone" kind="band" /><Key color="#5f7a88" label="None" kind="band" /></div>}>
          {performance?.detector ? <ConfidenceChart metrics={performance.detector.metrics} /> : <Problem message="The detector has not been evaluated yet." className="h-48" />}
        </Panel>
      </div>
    </div>
  );
};
