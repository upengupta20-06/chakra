import React, { useState } from 'react';
import { Download, FileJson, Printer } from 'lucide-react';
import { CycloneDetail, CycloneSummary } from '../types';
import { fetchAnalogs, fetchSatellite, fetchStructure, predictForecast, predictIntensity, predictPath } from '../services/api';
import { BASINS, fmtDayHour, fmtFull, latLon, signed, stormTitle, zoneLabel } from '../lib/format';
import { download, toCsv } from '../lib/download';
import { Async, useAsync } from '../lib/useAsync';
import { useSettings } from '../lib/settings';
import { PageTitle } from '../components/PageTitle';
import { Loading, Problem } from '../components/Panel';
import { ReplayBar } from '../components/storm/ReplayBar';
import { StormPicker } from '../components/storm/StormPicker';
import { PerformancePage } from './PerformancePage';
import { ResearchPage } from './ResearchPage';

const TABS = { storm: 'Storm report', accuracy: 'Model accuracy', method: 'How it works' } as const;

interface Props {
  detail: Async<CycloneDetail | null>;
  storms: CycloneSummary[];
  onSeek: (t: string) => void;
  onStorm: (id: string) => void;
}

const Row: React.FC<{ k: string; children: React.ReactNode }> = ({ k, children }) => (
  <tr><th className="text-left font-normal text-[#5a6b75] py-1.5 pr-4 align-top w-[42%]">{k}</th><td className="py-1.5 font-medium">{children}</td></tr>
);

const StormReport: React.FC<Props> = ({ detail, storms, onSeek, onStorm }) => {
  const { settings, wind } = useSettings();
  const storm = detail.data;
  const id = storm?.cyclone_id;
  const at = storm?.current_time;
  const all = useAsync(async () => {
    if (!id) return null;
    const [guess, forecast, path, structure, similar, sat] = await Promise.all([
      predictIntensity(id, at), predictForecast(id, at), predictPath(id, at), fetchStructure(id, at), fetchAnalogs(id, at, 3), fetchSatellite(id, at)
    ]);
    return { guess, forecast, path, structure: structure.measured, similar, image: sat.frames[sat.frames.length - 1]?.channels.IR1.image_url };
  }, [id, at]);
  if (detail.error) return <Problem message={detail.error} className="h-96" />;
  if (!storm || !id || !at) return <Loading className="h-96" />;
  const r = all.data;
  const file = `${stormTitle(storm)}-${storm.season}-${at.slice(0, 13)}`.toLowerCase().replace(/[^a-z0-9-]+/g, '-');
  const u = settings.wind;

  return (
    <div className="space-y-4">
      <div className="no-print glass p-3 flex flex-wrap items-center gap-3">
        <StormPicker storms={storms} value={id} onChange={onStorm} />
        <ReplayBar storm={storm} onSeek={onSeek} busy={detail.loading} className="flex-1 min-w-[280px]" />
        <div className="flex gap-2">
          <button className="primary" disabled={!r} onClick={() => window.print()}><Printer className="w-4 h-4" />Print or save PDF</button>
          <button className="chip" disabled={!r} onClick={() => { const { image, ...rest } = r!; download(`${file}.json`, 'application/json', JSON.stringify({ storm: { ...storm, history: storm.history.slice(0, storm.fix_index + 1) }, ...rest }, null, 2)); }}><FileJson className="w-3.5 h-3.5" />JSON</button>
          <button className="chip" onClick={() => download(`${file}-track.csv`, 'text/csv', toCsv(storm.history.slice(0, storm.fix_index + 1).map((h) => ({ time: fmtFull(h.time), time_utc: h.time, latitude: h.latitude, longitude: h.longitude, wind_kt: h.vmax, pressure_hpa: h.mslp, gale_radius_nm: h.r35 }))))}><Download className="w-3.5 h-3.5" />Track CSV</button>
        </div>
      </div>

      {all.error ? <Problem message={all.error} /> : !r ? <Loading label="Preparing the report" className="h-96" /> : (
        <article className={`print-page mx-auto max-w-[860px] bg-[#fbfdfd] text-[#14212b] rounded-lg shadow-glass px-7 py-8 sm:px-12 sm:py-10 text-[15px] leading-relaxed transition-opacity ${all.loading ? 'opacity-60' : ''}`}>
          <header className="flex items-start justify-between gap-6 border-b-2 border-[#c08a3a] pb-4">
            <div>
              <p className="text-sm text-[#8a5f1e] font-semibold">CYCLONE AI situation report</p>
              <h2 className="font-num text-3xl leading-tight mt-1">{stormTitle(storm)} {storm.season}</h2>
              <p className="text-[#5a6b75]">{BASINS[storm.basin]}. Valid {fmtFull(at)}.</p>
            </div>
            <div className="text-right shrink-0"><p className="font-num text-4xl leading-none tabular-nums">{wind(r.guess.ai_vmax)} <span className="text-lg font-medium">{u}</span></p><p className="text-[#5a6b75] mt-1">{r.guess.intensity_class}</p></div>
          </header>

          <p className="mt-5">
            From satellite imagery alone the storm is estimated at <strong>{wind(r.guess.ai_vmax)} {u}</strong>
            {r.guess.estimated_range && <> (90% interval {wind(r.guess.estimated_range[0])} to {wind(r.guess.estimated_range[1])} {u})</>}, against {wind(storm.current_vmax)} {u} in the best track.
            {' '}It was near {latLon(storm.current_latitude, storm.current_longitude)}, moving {storm.movement.cardinal_direction} at {Math.round(storm.movement.speed_kmh)} km/h.
            {storm.trend_window_hours > 0 && <> Wind had changed by {signed(wind(storm.delta_vmax))} {u} in {storm.trend_window_hours} hours.</>}
            {' '}The chance of rapid intensification over the next 24 hours was put at <strong>{Math.round(r.forecast.ri.probability * 100)}%</strong>, where {Math.round(r.forecast.ri.base_rate * 100)}% is usual.
          </p>

          <div className="grid sm:grid-cols-[230px_1fr] gap-7 mt-6">
            <figure>{r.image && <img src={r.image} alt="Infrared image" className="w-full rounded" />}<figcaption className="text-sm text-[#5a6b75] mt-1.5">Infrared, 900 km across, north up</figcaption></figure>
            <table className="w-full tabular-nums self-start"><tbody>
              <Row k="Central pressure">{Math.round(storm.current_mslp)} hPa best track{r.guess.ai_mslp ? `, ${Math.round(r.guess.ai_mslp)} from imagery` : ''}</Row>
              <Row k="Gale radius">{storm.current_r35 ? `${Math.round(storm.current_r35 * 1.852)} km` : 'Not analysed'}</Row>
              <Row k="Eye">{r.structure.available ? (r.structure.has_eye ? `Visible, ${r.structure.eye_temp_c} °C at centre` : 'Not visible') : 'No imagery'}</Row>
              <Row k="Coldest cloud ring">{r.structure.available ? `${r.structure.coldest_ring_c} °C at ${r.structure.coldest_ring_radius_km} km` : '–'}</Row>
              <Row k="Life stage"><span className="capitalize">{storm.lifecycle_stage.toLowerCase()}</span></Row>
              <Row k="Most similar past storms">{r.similar.matches.map((m) => `${m.name ?? m.cyclone_id} ${m.year}`).join(', ')}</Row>
            </tbody></table>
          </div>

          <h3 className="font-num text-xl mt-8 mb-2">Outlook</h3>
          <table className="w-full tabular-nums">
            <thead><tr className="text-left text-[#5a6b75] border-b border-[#cfdadd]"><th className="font-medium py-1.5">Lead</th><th className="font-medium">Valid, {zoneLabel()}</th><th className="font-medium">Wind (90% interval)</th><th className="font-medium">Projected centre</th><th className="font-medium text-right">Radius</th></tr></thead>
            <tbody>{[6, 12, 18, 24, 36, 48, 72].map((h) => {
              const f = r.forecast.leads.find((l) => l.lead_h === h);
              const p = r.path.points.find((l) => l.lead_h === h);
              return (
                <tr key={h} className="border-b border-[#e4ecee]"><td className="py-1.5">+{h} h</td><td>{fmtDayHour((f ?? p)!.valid_time)}</td><td>{f ? `${wind(f.vmax)} ${u} (${wind(f.low)} to ${wind(f.high)})` : '–'}</td><td>{p ? latLon(p.latitude, ((p.longitude + 540) % 360) - 180) : '–'}</td><td className="text-right">{p ? `${p.radius_km} km` : '–'}</td></tr>
              );
            })}</tbody>
          </table>
          <p className="text-sm text-[#5a6b75] mt-6 border-t border-[#cfdadd] pt-4">
            Replay of an archived storm, prepared with only the data available at the valid time. Wind and rapid-intensification figures come from the Chakra networks. The projected centre comes from
            climatology and persistence: about two storms in three fall within the radius given. Research output, not an official warning. For decisions, follow your national meteorological service.
          </p>
        </article>
      )}
    </div>
  );
};

export const ReportsPage: React.FC<Props> = (props) => {
  const [tab, setTab] = useState<keyof typeof TABS>('storm');
  return (
    <div className="space-y-4 lg:space-y-5">
      <div className="no-print">
        <PageTitle title="Reports" action={
          <div className="flex flex-wrap gap-1.5" role="tablist">{(Object.keys(TABS) as (keyof typeof TABS)[]).map((t) => <button key={t} role="tab" aria-selected={tab === t} aria-pressed={tab === t} onClick={() => setTab(t)} className="chip">{TABS[t]}</button>)}</div>
        }>Situation reports for any storm and moment, and the evidence behind the models.</PageTitle>
      </div>
      {tab === 'storm' ? <StormReport {...props} /> : tab === 'accuracy' ? <PerformancePage /> : <ResearchPage />}
    </div>
  );
};
