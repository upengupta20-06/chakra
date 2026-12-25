import React, { useState } from 'react';
import { ArrowRight, BellRing, ChevronDown, CloudLightning, Compass, Gauge, Globe2, Layers as LayersIcon, MapPin, Navigation, ScanSearch, ShieldAlert, Tornado, TrendingUp, Wind } from 'lucide-react';
import { CycloneDetail, CycloneSummary, HistoryStorm, LiveStatus, Performance } from '../types';
import { fetchArchiveDetection, fetchRegions, predictForecast, predictIntensity, predictPath, thumbUrl } from '../services/api';
import { BASINS, fmtFull, latLon, signed, stormTitle, utc } from '../lib/format';
import { C, gradeOf } from '../lib/chart';
import { Async, useAsync } from '../lib/useAsync';
import { useSettings } from '../lib/settings';
import { ConfidenceChart, IntensityBars, MonthlyBars, PressureChart, WindChart, YearlyArea } from '../components/charts';
import { Layers, StormMap } from '../components/map/StormMap';
import { StormGlyph } from '../components/layout/StormGlyph';
import { Key, Loading, Panel, Problem, Ring, Source } from '../components/Panel';
import { AlertPanel } from '../components/storm/AlertPanel';
import { FixStrip } from '../components/storm/FixStrip';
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

const NOTABLE = ['IO012023', 'AL142024', 'EP182023', 'AL132025', 'SH112023', 'IO022023'];
const TRENDS = { wind: 'Wind', pressure: 'Pressure' } as const;

const LayerButton: React.FC<{ on: boolean; onClick: () => void; children: React.ReactNode }> = ({ on, onClick, children }) => (
  <button aria-pressed={on} onClick={onClick} className="chip !px-3 !bg-raised/90 backdrop-blur aria-pressed:!bg-[#2b2519]/90">{children}</button>
);

const Detail: React.FC<{ icon: typeof Wind; label: string; value: React.ReactNode; trend?: string | null; dim?: boolean }> = ({ icon: Icon, label, value, trend, dim }) => (
  <div className="flex items-center gap-3 border-b border-line last:border-0 py-[11px] font-serif">
    <Icon className="w-[19px] h-[19px] text-gold shrink-0" strokeWidth={1.5} />
    <dt className="text-soft text-[15px] flex-1 leading-tight">{label}{trend && <span className="block font-sans text-xs text-mute mt-0.5">{trend}</span>}</dt>
    <dd className={`text-[16px] tabular-nums whitespace-nowrap transition-opacity ${dim ? 'opacity-40' : ''}`}>{value}</dd>
  </div>
);

export const OverviewPage: React.FC<OverviewPageProps> = ({ detail, storms, history, live, performance, mode, onMode, onSeek, onStorm, onGo }) => {
  const { settings, wind } = useSettings();
  const [layers, setLayers] = useState<Layers>({ cloud: true, wind: true, path: true, regions: true });
  const [picked, setPicked] = useState<string | null>(null);
  const [trend, setTrend] = useState<keyof typeof TRENDS>('wind');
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
  const raisedIn = (r: typeof regions.data) => r?.alerts.filter((a) => a.level !== 'GREEN').length ?? 0;
  const count = (r: typeof regions.data) => r?.active.filter((s) => s.vmax >= 34).length ?? 0;
  const inDay = (d: number, unit = '') => (d === 0 ? 'unchanged in 24 hours' : `${signed(d)}${unit} in 24 hours`);
  const top = found.length ? found.reduce((a, b) => (b.vmax > a.vmax ? b : a)) : null;
  const focus = scan?.storms.find((s) => s.id === picked) ?? top;
  const p24 = storm?.history.find((h) => h.time === isoAt(storm.current_time, -day));
  // Between storms the last estimate lingers for a moment. It belongs to no storm on screen.
  const p = storm ? intensity.data : null;
  const toggle = (k: keyof Layers) => setLayers({ ...layers, [k]: !layers[k] });
  const notable = [...NOTABLE.map((n) => storms.find((s) => s.cyclone_id === n)).filter((s): s is CycloneSummary => !!s), ...storms.filter((s) => !NOTABLE.includes(s.cyclone_id))].slice(0, 6);
  const milton = storms.some((s) => s.cyclone_id === 'AL142024');

  return (
    <div className="space-y-5">
      {/* Opening: what this is, and the storm in view */}
      <section className="grid lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] gap-x-8 gap-y-7 pt-2 pb-3">
        <div>
          <p className="eyebrow mb-3.5">Cyclone detection &amp; identification system</p>
          <h1 className="font-serif text-[40px] sm:text-[52px] leading-[1.04] tracking-[-0.012em]">Discover the<br />Storms Around Us</h1>
          <p className="font-serif text-[17px] text-soft mt-4 max-w-md leading-relaxed">Atmospheric intelligence and real-time monitoring, read from satellites above every ocean.</p>
        </div>
        <div className="lg:pl-4 [text-shadow:0_1px_14px_rgba(0,9,17,.75)]">
          <div className="relative inline-flex items-center gap-2 max-w-full">
            <MapPin className="w-[19px] h-[19px] text-gold shrink-0" strokeWidth={1.8} />
            <span className="font-serif text-[17px] truncate">{storm ? `${stormTitle(storm)} ${storm.season}, ${BASINS[storm.basin]}` : 'Loading'}</span>
            <ChevronDown className="w-4 h-4 text-soft shrink-0" />
            <StormPicker storms={storms} value={id} onChange={onStorm} className="!absolute inset-0 w-full opacity-0 cursor-pointer" />
          </div>
          <div className="flex items-start gap-5 mt-3">
            <StormGlyph kt={p?.ai_vmax ?? 0} color="#E9B567" spin className="w-[74px] h-[74px] mt-2 shrink-0" />
            <div className="font-serif">
              <div className={`text-[78px] leading-[0.95] tabular-nums transition-opacity ${intensity.loading ? 'opacity-60' : ''}`}>{p ? wind(p.ai_vmax) : '–'}<sup className="text-[24px] text-gold ml-1.5 align-top relative top-3">{settings.wind}</sup></div>
              <div className="text-[18px] mt-1.5">{p?.intensity_class ?? (storm && intensity.error ? 'No estimate at this time' : 'Estimating')}</div>
              {p?.estimated_range && <div className="flex flex-wrap gap-x-5 text-[15px] text-soft mt-1.5"><span>High: {wind(p.estimated_range[1])}</span><span>Low: {wind(p.estimated_range[0])}</span><span>Best track: {wind(storm?.current_vmax ?? 0)}</span></div>}
            </div>
          </div>
          {at && <p className="font-serif text-sm text-soft mt-3">Replay of {fmtFull(at)}, estimated from imagery alone</p>}
        </div>
      </section>

      {detail.error ? <Problem message={detail.error} /> : storm ? <FixStrip storm={storm} onSeek={onSeek} /> : <Loading className="h-[118px]" />}

      {/* Trend, details, picture */}
      <div className="grid lg:grid-cols-12 gap-4">
        <Panel
          title={trend === 'wind' ? 'Wind Trend' : 'Pressure Trend'} icon={trend === 'wind' ? <Wind className="w-5 h-5" strokeWidth={1.6} /> : <Gauge className="w-5 h-5" strokeWidth={1.6} />} className="lg:col-span-12 xl:col-span-6"
          action={<div className="switch" role="group" aria-label="Trend shown">{(Object.keys(TRENDS) as (keyof typeof TRENDS)[]).map((t) => <button key={t} aria-pressed={trend === t} onClick={() => setTrend(t)}>{TRENDS[t]}</button>)}</div>}
        >
          {storm ? (trend === 'wind' ? <WindChart storm={storm} forecast={forecast.data} onSeek={onSeek} height={274} /> : <PressureChart storm={storm} onSeek={onSeek} height={274} />) : <Loading />}
          <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2"><Key color={C.observed} label="Observed" />{trend === 'wind' && <Key color={C.model} label="Forecast, 24 hours" kind="dash" />}<Key color={C.later} label="What happened" kind="dot" /></div>
        </Panel>

        <Panel title="Storm Details" icon={<ShieldAlert className="w-5 h-5" strokeWidth={1.6} />} className="lg:col-span-7 xl:col-span-3">
          <dl className="-mt-2">
            <Detail icon={Tornado} label="Active cyclones" value={regions.data ? count(regions.data) : '–'} dim={regions.loading} trend={before.data && regions.data && inDay(count(regions.data) - count(before.data))} />
            <Detail icon={ScanSearch} label="Detection confidence" value={seen.data ? `${Math.round(seen.data.cyclone_probability * 100)}%` : '–'} dim={seen.loading} />
            <Detail icon={Wind} label="Maximum wind" value={p ? `${wind(p.ai_vmax)} ${settings.wind}` : '–'} dim={intensity.loading} trend={storm?.trend_window_hours ? `${signed(wind(storm.delta_vmax))} ${settings.wind} in ${storm.trend_window_hours} hours` : null} />
            <Detail icon={Gauge} label="Pressure" value={storm ? `${Math.round(storm.current_mslp)} hPa` : '–'} trend={storm && p24 ? inDay(storm.current_mslp - p24.mslp, ' hPa') : null} />
            <Detail icon={Globe2} label="Monitored regions" value="6 oceans" />
            <Detail icon={BellRing} label="Active alerts" value={regions.data ? `${raisedIn(regions.data)} of 6` : '–'} dim={regions.loading} trend={before.data && regions.data && inDay(raisedIn(regions.data) - raisedIn(before.data))} />
          </dl>
        </Panel>

        <button
          onClick={() => milton && onStorm('AL142024', '2024-10-07T18:00:00')} disabled={!milton}
          className="group relative overflow-hidden rounded-[10px] border border-line min-h-[260px] text-left lg:col-span-5 xl:col-span-3"
        >
          <img src="/scenes/milton-sunset.jpg" alt="Hurricane Milton at sunset, from orbit" className="absolute inset-0 w-full h-full object-cover object-[50%_30%] transition-transform duration-[1.4s] group-hover:scale-[1.05]" loading="lazy" />
          <span className="absolute inset-0" style={{ background: 'linear-gradient(200deg, rgba(0,9,17,0) 25%, rgba(0,9,17,.55) 58%, rgba(0,9,17,.93))' }} />
          <span className="absolute left-6 right-6 bottom-6 font-serif">
            <span className="block text-xs uppercase tracking-[0.24em] text-soft leading-relaxed">Hurricane Milton<br />7 October 2024</span>
            <span className="block text-[23px] leading-[1.24] mt-3">“From 55 to 150 knots in thirty hours.”</span>
            <span className="flex items-center gap-2 text-sm text-gold mt-3.5"><span className="w-8 h-px bg-gold" />{milton && <>Replay it<ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" /></>}</span>
          </span>
        </button>
      </div>

      {/* Notable storms */}
      <Panel title="Notable Storms" icon={<MapPin className="w-5 h-5" strokeWidth={1.6} />}>
        <div className="flex items-center gap-x-6 gap-y-5 flex-wrap xl:flex-nowrap">
          <ul className="w-full xl:w-auto xl:flex-1 grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-x-3 gap-y-5">
            {notable.map((s) => (
              <li key={s.cyclone_id}>
                <button onClick={() => onStorm(s.cyclone_id)} className="flex items-center gap-3 sm:gap-3.5 text-left font-serif group min-w-0">
                  <img src={thumbUrl(s.cyclone_id)} alt="" loading="lazy" className="w-12 h-12 sm:w-[58px] sm:h-[58px] shrink-0 rounded-full border border-white/15 group-hover:border-gold transition-colors" />
                  <span><span className="block text-[15px] whitespace-nowrap group-hover:text-glow">{stormTitle(s)} <span className="text-mute xl:hidden min-[1700px]:inline">{s.season}</span></span><span className="block text-[17px] tabular-nums">{wind(s.peak_vmax)} <span className="text-sm text-mute">{settings.wind}</span></span></span>
                </button>
              </li>
            ))}
          </ul>
          <button onClick={() => onGo('history')} className="chip font-serif !px-5 !py-2.5">See all storms<ArrowRight className="w-3.5 h-3.5" /></button>
        </div>
      </Panel>

      {/* The map */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-8 glass p-2 flex flex-col">
          <StormMap
            storm={replay ? storm : null} path={replay ? path.data : null} scan={replay ? null : scan} regions={alerts} layers={layers}
            selected={picked} onSelect={setPicked} className="flex-1 min-h-[440px] sm:min-h-[560px]"
          >
            <div className="absolute top-3 left-3 right-3 z-[500] flex flex-wrap items-start justify-between gap-2 pointer-events-none">
              <div className="flex flex-wrap items-center gap-2 pointer-events-auto">
                <div className="switch !bg-raised/90 backdrop-blur" role="group" aria-label="View">
                  <button aria-pressed={replay} onClick={() => onMode('replay')}>Storm replay</button>
                  <button aria-pressed={!replay} onClick={() => onMode('live')}>Global scan</button>
                </div>
                {replay ? <StormPicker storms={storms} value={id} onChange={onStorm} className="!bg-raised/90 backdrop-blur font-serif" /> : scan && <span className="rounded bg-raised/95"><Source kind={scan.is_live ? 'live' : 'snapshot'} text={`${scan.is_live ? 'Live' : 'Saved'} scan, ${fmtFull(scan.time)}`} /></span>}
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
                <div className="font-num text-lg leading-tight">{latLon(storm.current_latitude, storm.current_longitude)}</div>
                <div className="flex items-center gap-1.5 text-soft">
                  <Navigation className="w-3.5 h-3.5 text-gold transition-transform duration-500" style={{ transform: `rotate(${storm.movement.bearing_degrees - 45}deg)` }} />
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
              <button className="text-gold hover:underline" onClick={() => onGo('live')}>Open Live Monitoring</button>
            </div>
          )}
          <div className="flex flex-wrap gap-x-4 gap-y-1 px-2 pb-1.5 pt-1">
            {replay ? (
              <>
                <Key color={C.observed} label="Observed track" /><Key color={C.model} label="Projected path and cone" kind="dash" />
                <Key color={C.later} label="What happened next" kind="dot" /><Key color="#F0604D" label="Hurricane-force core" kind="band" /><Key color="#F3DD8B" label="Gale radius" />
              </>
            ) : (
              <><Key color="#6FA8DC" label="Normal region" kind="band" /><Key color="#F3DD8B" label="Developing system" kind="band" /><Key color="#F08C4A" label="Cyclone" kind="band" /><Key color="#F0604D" label="High risk" kind="band" /></>
            )}
          </div>
        </div>

        <div className="xl:col-span-4 flex flex-col gap-4">
          <Panel>
            {replay ? (
              detail.error ? <Problem message={detail.error} /> : !storm ? <Loading /> : (
                <>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="font-num text-3xl leading-none">{stormTitle(storm)}</h2>
                      <p className="text-sm text-mute mt-1.5">{BASINS[storm.basin]}, {storm.season}</p>
                    </div>
                    <Source kind="replay" />
                  </div>
                  <div className="flex items-center gap-5 mt-4">
                    <Ring value={(p?.ai_vmax ?? 0) / 180} color={gradeOf(p?.ai_vmax ?? 0).color} label={`Estimated wind ${p?.ai_vmax ?? 'unknown'} knots`}>
                      <span className="font-num text-4xl leading-none tabular-nums">{p ? wind(p.ai_vmax) : '–'}</span>
                      <span className="text-sm text-mute">{settings.wind}</span>
                    </Ring>
                    <div className="min-w-0">
                      <div className="text-lg font-semibold leading-tight" style={{ color: gradeOf(p?.ai_vmax ?? 0).color }}>{p?.intensity_class ?? 'Estimating'}</div>
                      {p?.estimated_range && <p className="text-sm text-soft mt-1">90% sure it is between {wind(p.estimated_range[0])} and {wind(p.estimated_range[1])} {settings.wind}</p>}
                      <p className="text-sm text-mute mt-1">{storm.trend_window_hours ? storm.trend_desc.replace(/([+-]\d+) kt/, (_, v) => `${signed(wind(Number(v)))} ${settings.wind}`) : 'First fix of this storm.'}</p>
                    </div>
                  </div>
                  <dl className="grid grid-cols-2 gap-x-4 mt-4 text-sm">
                    {([
                      [Compass, 'Heading', `${storm.movement.cardinal_direction}, ${storm.movement.bearing_degrees.toFixed(0)}°`],
                      [TrendingUp, 'Speed', `${Math.round(storm.movement.speed_kmh)} km/h`],
                      [MapPin, 'Gale radius', storm.current_r35 ? `${Math.round(storm.current_r35 * 1.852)} km` : 'Not analysed'],
                      [ShieldAlert, 'Rapid growth, 24 h', forecast.data ? `${Math.round(forecast.data.ri.probability * 100)}% chance` : '–']
                    ] as const).map(([Icon, k, v]) => (
                      <div key={k} className="flex items-center gap-2.5 border-t border-line py-2.5">
                        <Icon className="w-4 h-4 text-gold shrink-0" strokeWidth={1.8} />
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
                  <div><h2 className="font-num text-2xl leading-tight">{latLon(focus.lat, focus.lon)}</h2><p className="text-sm text-mute mt-1">{focus.region}</p></div>
                  <Source kind={scan!.is_live ? 'live' : 'snapshot'} />
                </div>
                <div className="flex items-center gap-5 mt-4">
                  <Ring value={focus.confidence} color={focus.confidence >= 0.5 ? C.brand : '#F3DD8B'} label={`Confidence ${Math.round(focus.confidence * 100)} percent`}>
                    <span className="font-num text-4xl leading-none">{Math.round(focus.confidence * 100)}%</span><span className="text-sm text-mute">confidence</span>
                  </Ring>
                  <div>
                    {focus.confidence >= 0.5 ? (
                      <><div className="text-lg font-semibold" style={{ color: focus.intensity_color }}>{focus.intensity_class}</div><p className="text-sm text-soft mt-1">About {wind(focus.vmax)} {settings.wind}, between {wind(focus.vmax_range[0])} and {wind(focus.vmax_range[1])}</p><p className="text-sm text-mute mt-1">{focus.movement ? `Moving ${focus.movement.cardinal_direction} at ${focus.movement.speed_kmh} km/h` : 'Newly detected'}</p></>
                    ) : (
                      <><div className="text-lg font-semibold text-[#F3DD8B]">Possible system</div><p className="text-sm text-soft mt-1">Below the 50% needed to call it a cyclone. Worth another look at the next scan.</p></>
                    )}
                  </div>
                </div>
              </>
            ) : (
              <div className="py-6 text-center"><Globe2 className="w-9 h-9 text-gold mx-auto mb-3" strokeWidth={1.4} /><h2 className="text-lg font-semibold">No cyclone detected</h2><p className="text-sm text-mute mt-1">{scan ? `The scan of ${fmtFull(scan.time)} found none above 50% confidence.` : 'Run a scan to check the world now.'}</p></div>
            )}
          </Panel>
          <Panel title="Regional Alerts" subtitle={replay ? (at ? `Replay, ${fmtFull(at)}` : undefined) : scan ? `Scan of ${fmtFull(scan.time)}` : undefined} icon={<ShieldAlert className="w-[18px] h-[18px]" />} className="flex-1">
            {alerts.length ? <AlertPanel alerts={alerts} compact onOpen={(a) => onStorm(a.cyclone_id!, at)} canOpen={(a) => replay && storms.some((s) => s.cyclone_id === a.cyclone_id)} /> : replay && regions.error ? <Problem message={regions.error} className="h-40" /> : <Loading className="h-40" />}
          </Panel>
        </div>
      </div>

      <div className="grid md:grid-cols-2 2xl:grid-cols-4 gap-4">
        <Panel title="Cyclones per Year" subtitle="All basins, 2005 to 2025" action={<div className="flex gap-3"><Key color={C.brand} label="All" /><Key color={C.alt} label="Cat 3+" /></div>}>
          {history.length ? <YearlyArea storms={history} from={2005} to={2025} /> : <Loading className="h-48" />}
        </Panel>
        <Panel title="How Strong They Get" subtitle="Peak class of every storm since 2005">{history.length ? <IntensityBars storms={history} /> : <Loading className="h-48" />}</Panel>
        <Panel title="When They Form" subtitle="Storms by month of formation">{history.length ? <MonthlyBars storms={history} /> : <Loading className="h-48" />}</Panel>
        <Panel title="Detector Confidence" subtitle="On test scenes from 2022 to 2025" action={<div className="flex gap-3"><Key color={C.brand} label="Cyclone" kind="band" /><Key color="#4d6176" label="None" kind="band" /></div>}>
          {performance?.detector ? <ConfidenceChart metrics={performance.detector.metrics} /> : <Problem message="The detector has not been evaluated yet." className="h-48" />}
        </Panel>
      </div>
    </div>
  );
};
