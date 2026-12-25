import React from 'react';
import { ListOrdered, Navigation, Route } from 'lucide-react';
import { CycloneDetail, CycloneSummary, Performance } from '../types';
import { predictForecast, predictPath } from '../services/api';
import { fmtDayHour, latLon, stormTitle, zoneLabel } from '../lib/format';
import { C, gradeOf } from '../lib/chart';
import { Async, useAsync } from '../lib/useAsync';
import { useSettings } from '../lib/settings';
import { PressureChart, WindChart } from '../components/charts';
import { StormMap } from '../components/map/StormMap';
import { PageTitle } from '../components/PageTitle';
import { Key, Loading, Panel, Problem, Source, Stat } from '../components/Panel';
import { ReplayBar } from '../components/storm/ReplayBar';
import { StormPicker } from '../components/storm/StormPicker';
import { TimelinePanel } from '../components/storm/TimelinePanel';

const RI = { HIGH: '#F0604D', ELEVATED: '#F2B65A', LOW: undefined };

interface Props {
  detail: Async<CycloneDetail | null>;
  storms: CycloneSummary[];
  performance: Performance | null;
  onSeek: (t: string) => void;
  onStorm: (id: string) => void;
}

export const TrackingPage: React.FC<Props> = ({ detail, storms, performance, onSeek, onStorm }) => {
  const { settings, wind } = useSettings();
  const storm = detail.data;
  const id = storm?.cyclone_id;
  const at = storm?.current_time;
  const path = useAsync(() => (id ? predictPath(id, at) : Promise.resolve(null)), [id, at]);
  const fc = useAsync(() => (id ? predictForecast(id, at) : Promise.resolve(null)), [id, at]);
  if (detail.error) return <Problem message={detail.error} className="h-96" />;
  if (!storm || !id || !at) return <Loading className="h-96" />;
  const past = storm.history.slice(0, storm.fix_index + 1).reverse();
  const day = performance?.path?.leads.find((l) => l.lead_h === 24);
  const f = fc.data;

  return (
    <div className="space-y-4 lg:space-y-5">
      <PageTitle title="Prediction & Tracking" action={<div className="flex items-center gap-3"><Source kind="replay" /><StormPicker storms={storms} value={id} onChange={onStorm} /></div>}>
        Where {stormTitle(storm)} has been, where it was heading, and how strong it was likely to get.
      </PageTitle>

      <div className="grid xl:grid-cols-12 gap-4 lg:gap-5">
        <div className="xl:col-span-8 glass p-2 flex flex-col">
          <StormMap storm={storm} path={path.data} layers={{ regions: false }} className="flex-1 min-h-[420px] sm:min-h-[540px]" />
          <ReplayBar storm={storm} onSeek={onSeek} busy={detail.loading} className="px-2 pt-2.5" />
          <div className="flex flex-wrap gap-x-4 gap-y-1 px-2 py-1.5"><Key color={C.observed} label="Observed track" /><Key color={C.model} label="Projected path" kind="dash" /><Key color={C.model} label="Cone: holds two storms in three" kind="band" /><Key color={C.later} label="What happened next" kind="dot" /></div>
        </div>
        <div className="xl:col-span-4 space-y-4 lg:space-y-5">
          <Panel title="Now" subtitle={`${fmtDayHour(at)} ${zoneLabel()}`} icon={<Navigation className="w-[18px] h-[18px]" />}>
            <div className="grid grid-cols-2 gap-2.5">
              <Stat label="Position" value={<span className="text-xl">{latLon(storm.current_latitude, storm.current_longitude)}</span>} />
              <Stat label="Wind" value={wind(storm.current_vmax)} unit={settings.wind} color={gradeOf(storm.current_vmax).color} />
              <Stat label="Direction" value={<span className="inline-flex items-center gap-2">{storm.movement.cardinal_direction}<Navigation className="w-4 h-4 text-gold" style={{ transform: `rotate(${storm.movement.bearing_degrees - 45}deg)` }} /></span>} note={`${storm.movement.bearing_degrees.toFixed(0)}° from north`} />
              <Stat label="Speed" value={Math.round(storm.movement.speed_kmh)} unit="km/h" />
            </div>
          </Panel>
          <Panel title="Projected positions" subtitle={day ? `Average error at 24 h is ${day.error_km} km` : undefined} icon={<Route className="w-[18px] h-[18px]" />}>
            {path.error ? <Problem message={path.error} className="h-40" /> : !path.data ? <Loading className="h-40" /> : (
              <table className={`w-full tabular-nums transition-opacity ${path.loading ? 'opacity-50' : ''}`}>
                <thead><tr><th className="th">Lead</th><th className="th">Position</th><th className="th text-right">Radius</th><th className="th text-right">Missed by</th></tr></thead>
                <tbody>{path.data.points.map((p) => (
                  <tr key={p.lead_h} title={`${fmtDayHour(p.valid_time)} ${zoneLabel()}`}><td className="td">+{p.lead_h} h</td><td className="td">{latLon(p.latitude, ((p.longitude + 540) % 360) - 180)}</td><td className="td text-right text-mute">{p.radius_km} km</td><td className="td text-right" style={{ color: p.observed ? (p.observed.error_km > p.radius_km ? '#F08C4A' : undefined) : '#93A0AF' }}>{p.observed ? `${p.observed.error_km} km` : 'ended'}</td></tr>
                ))}</tbody>
              </table>
            )}
            <p className="text-sm text-mute mt-3">A climatology and persistence method: it knows recent motion, season and region, but not the steering winds. Weather agencies do better.</p>
          </Panel>
        </div>
      </div>

      <div className="grid xl:grid-cols-12 gap-4 lg:gap-5">
        <Panel title="Wind speed" subtitle={`${settings.wind}, with the forecast to +24 h and its 90% interval`} className="xl:col-span-5" action={<div className="flex flex-wrap gap-3"><Key color={C.observed} label="Observed" /><Key color={C.model} label="Forecast" kind="dash" /></div>}><WindChart storm={storm} forecast={f} height={240} onSeek={onSeek} /></Panel>
        <Panel title="Central pressure" subtitle="hPa. Lower means stronger." className="xl:col-span-4"><PressureChart storm={storm} height={240} onSeek={onSeek} /></Panel>
        <Panel title="Next 24 hours" className="xl:col-span-3">
          {fc.error ? <Problem message={fc.error} className="h-48" /> : !f ? <Loading className="h-48" /> : (
            <>
              <Stat label="Chance of rapid intensification" value={`${Math.round(f.ri.probability * 100)}%`} color={RI[f.ri.level]} note={`${f.ri.times_climatology < 0.5 ? 'Well below' : `${f.ri.times_climatology}×`} the usual ${Math.round(f.ri.base_rate * 100)}%`} />
              <table className="w-full tabular-nums mt-3"><tbody>{f.leads.map((l) => <tr key={l.lead_h}><td className="td">+{l.lead_h} h</td><td className="td font-medium">{wind(l.vmax)} {settings.wind}</td><td className="td text-mute text-right">{wind(l.low)} to {wind(l.high)}</td></tr>)}</tbody></table>
            </>
          )}
        </Panel>
      </div>

      <div className="grid xl:grid-cols-12 gap-4 lg:gap-5">
        <div className="xl:col-span-7"><TimelinePanel cycloneId={id} currentTime={at} onSeek={onSeek} /></div>
        <Panel title="Recorded positions" subtitle={`${past.length} fixes so far, newest first`} icon={<ListOrdered className="w-[18px] h-[18px]" />} className="xl:col-span-5">
          <div className="max-h-72 overflow-y-auto pr-1">
            <table className="w-full tabular-nums">
              <thead className="sticky top-0 bg-raised"><tr><th className="th pt-1">Time, {zoneLabel()}</th><th className="th pt-1">Position</th><th className="th pt-1 text-right">Wind</th><th className="th pt-1 text-right">Pressure</th></tr></thead>
              <tbody>{past.map((h) => (
                <tr key={h.time} className="hover:bg-white/5 cursor-pointer" onClick={() => onSeek(h.time)}><td className="td"><button className="hover:text-gold">{fmtDayHour(h.time)}</button></td><td className="td">{latLon(h.latitude, h.longitude)}</td><td className="td text-right font-medium" style={{ color: gradeOf(h.vmax).color }}>{wind(h.vmax)}</td><td className="td text-right">{Math.round(h.mslp)}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </Panel>
      </div>
    </div>
  );
};
