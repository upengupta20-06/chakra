import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Download, MapPin, Search, X } from 'lucide-react';
import { HistoryStorm } from '../types';
import { fetchHistoryTrack } from '../services/api';
import { BASINS, fmtDay, latLon, utc } from '../lib/format';
import { C, SCALE, gradeOf } from '../lib/chart';
import { download, toCsv } from '../lib/download';
import { Async, useAsync } from '../lib/useAsync';
import { useSettings } from '../lib/settings';
import { IntensityBars, MonthlyBars, YearlyArea } from '../components/charts';
import { StormMap } from '../components/map/StormMap';
import { PageTitle } from '../components/PageTitle';
import { Key, Loading, Panel, Problem, Source, Stat } from '../components/Panel';

const [FIRST, LAST, PER_PAGE] = [2005, 2025, 12];
type Sort = 'start' | 'peak_vmax' | 'days' | 'name';
const label = (s: { name: string | null; id: string }) => s.name ?? `Unnamed (${s.id})`;

interface Props {
  history: Async<{ storms: HistoryStorm[] }>;
  selected?: string;
  onSelect: (id?: string) => void;
  onReplay: (id: string) => void;
}

export const HistoryPage: React.FC<Props> = ({ history, selected, onSelect, onReplay }) => {
  const { settings, wind } = useSettings();
  const [from, setFrom] = useState(FIRST);
  const [to, setTo] = useState(LAST);
  const [basin, setBasin] = useState('ALL');
  const [grade, setGrade] = useState('ALL');
  const [area, setArea] = useState('ALL');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<{ key: Sort; desc: boolean }>({ key: 'peak_vmax', desc: true });
  const [page, setPage] = useState(0);
  const all = history.data?.storms ?? [];
  const chosen = all.find((s) => s.id === selected);
  const track = useAsync(() => (selected ? fetchHistoryTrack(selected) : Promise.resolve(null)), [selected]);

  const areas = useMemo(() => {
    const n = new Map<string, number>();
    all.forEach((s) => s.areas.forEach((a) => n.set(a, (n.get(a) ?? 0) + 1)));
    return [...n].sort((a, b) => a[0].localeCompare(b[0]));
  }, [all]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return all.filter((s) => {
      return s.season >= from && s.season <= to && (basin === 'ALL' || s.basin === basin) && (grade === 'ALL' || gradeOf(s.peak_vmax).short === grade)
        && (area === 'ALL' || s.areas.includes(area)) && (!q || `${s.name ?? 'unnamed'} ${s.id} ${s.season}`.toLowerCase().includes(q));
    });
  }, [all, from, to, basin, grade, area, query]);
  const sorted = useMemo(() => [...shown].sort((a, b) => {
    const [x, y] = sort.key === 'name' ? [label(a), label(b)] : [a[sort.key], b[sort.key]];
    const d = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
    return sort.desc ? -d : d;
  }), [shown, sort]);
  useEffect(() => setPage(0), [shown, sort]);

  const formations = useMemo(() => shown.map((s) => ({ id: s.id, name: label(s), lat: s.formed[0], lon: s.formed[1], peak: s.peak_vmax, year: s.season })), [shown]);
  const hit = useMemo(() => {
    const n = new Map<string, number>();
    shown.forEach((s) => s.areas.forEach((a) => n.set(a, (n.get(a) ?? 0) + 1)));
    return [...n].sort((a, b) => b[1] - a[1]).slice(0, 8);
  }, [shown]);

  if (history.error) return <Problem message={history.error} className="h-96" />;
  if (!history.data) return <Loading className="h-96" />;
  const pages = Math.max(1, Math.ceil(sorted.length / PER_PAGE));
  const years = Array.from({ length: LAST - FIRST + 1 }, (_, i) => FIRST + i);
  const filtered = from !== FIRST || to !== LAST || basin !== 'ALL' || grade !== 'ALL' || area !== 'ALL' || !!query;
  const strongest = shown.reduce<HistoryStorm | null>((a, b) => (!a || b.peak_vmax > a.peak_vmax ? b : a), null);
  const mean = shown.length ? shown.reduce((a, s) => a + s.days, 0) / shown.length : 0;
  const head = (key: Sort, text: string, right = false, extra = '') => (
    <th className={`th ${right ? 'text-right' : ''} ${extra}`} aria-sort={sort.key === key ? (sort.desc ? 'descending' : 'ascending') : 'none'}>
      <button className="inline-flex items-center gap-1 hover:text-ink" onClick={() => setSort({ key, desc: sort.key === key ? !sort.desc : key !== 'name' })}>
        {text}{sort.key === key && (sort.desc ? <ArrowDown className="w-3.5 h-3.5" /> : <ArrowUp className="w-3.5 h-3.5" />)}
      </button>
    </th>
  );

  return (
    <div className="space-y-4 lg:space-y-5">
      <PageTitle title="Historical Analysis" action={<Source kind="record" text="IBTrACS best tracks, NOAA" />}>
        Every tropical cyclone since 2005: where it formed, how strong it got and which countries it reached.
      </PageTitle>

      <div className="glass p-3 flex flex-wrap items-end gap-3">
        <label className="text-sm text-mute">Search<span className="relative block mt-1"><Search className="w-4 h-4 absolute left-2.5 top-2" /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name or year" className="field !pl-8 w-40" /></span></label>
        <label className="text-sm text-mute">From<select value={from} onChange={(e) => { const v = Number(e.target.value); setFrom(v); if (v > to) setTo(v); }} className="field block mt-1">{years.map((y) => <option key={y}>{y}</option>)}</select></label>
        <label className="text-sm text-mute">To<select value={to} onChange={(e) => { const v = Number(e.target.value); setTo(v); if (v < from) setFrom(v); }} className="field block mt-1">{years.map((y) => <option key={y}>{y}</option>)}</select></label>
        <label className="text-sm text-mute">Region<select value={basin} onChange={(e) => setBasin(e.target.value)} className="field block mt-1"><option value="ALL">All regions</option>{Object.entries(BASINS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label className="text-sm text-mute">Peak class<select value={grade} onChange={(e) => setGrade(e.target.value)} className="field block mt-1"><option value="ALL">Any strength</option>{SCALE.map((s) => <option key={s.short} value={s.short}>{s.label}</option>)}</select></label>
        <label className="text-sm text-mute">Country affected<select value={area} onChange={(e) => setArea(e.target.value)} className="field block mt-1 w-44"><option value="ALL">Any country</option>{areas.map(([a, n]) => <option key={a} value={a}>{a} ({n})</option>)}</select></label>
        {filtered && <button className="chip !py-1.5" onClick={() => { setFrom(FIRST); setTo(LAST); setBasin('ALL'); setGrade('ALL'); setArea('ALL'); setQuery(''); }}><X className="w-3.5 h-3.5" />Clear filters</button>}
        <button className="chip !py-1.5 ml-auto" disabled={!shown.length} onClick={() => download('cyclones.csv', 'text/csv', toCsv(sorted.map((s) => ({ id: s.id, name: s.name, season: s.season, basin: s.basin, start: s.start, end: s.end, days: s.days, peak_wind_kt: s.peak_vmax, min_pressure_hpa: s.min_mslp, formed_lat: s.formed[0], formed_lon: s.formed[1], areas: s.areas.join('; ') }))))}><Download className="w-3.5 h-3.5" />CSV</button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Storms" value={shown.length.toLocaleString('en')} note={`${from} to ${to}`} />
        <Stat label="Category 3 or stronger" value={shown.filter((s) => s.peak_vmax >= 96).length} note={shown.length ? `${Math.round((100 * shown.filter((s) => s.peak_vmax >= 96).length) / shown.length)}% of these storms` : undefined} />
        <Stat label="Strongest" value={strongest ? wind(strongest.peak_vmax) : '–'} unit={settings.wind} note={strongest ? `${label(strongest)}, ${strongest.season}` : undefined} />
        <Stat label="Average duration" value={mean.toFixed(1)} unit="days" note="From first to last tropical fix" />
      </div>

      <div className="grid xl:grid-cols-12 gap-4 lg:gap-5">
        <div className="xl:col-span-8 glass p-2">
          <StormMap formations={formations} record={track.data} onSelect={onSelect} className="h-[420px] sm:h-[480px]" />
          <div className="flex flex-wrap items-center justify-between gap-2 px-2 pt-2 pb-1">
            <div className="flex flex-wrap gap-x-3 gap-y-1">{SCALE.map((s) => <Key key={s.short} color={s.color} label={s.label} kind="dot" />)}</div>
            <span className="text-sm text-mute">Dots mark where storms formed. Click one for its track.</span>
          </div>
        </div>
        <Panel title={chosen ? label(chosen) : 'Countries most often affected'} subtitle={chosen ? `${chosen.season}, ${BASINS[chosen.basin]}` : 'Storm centre within 110 km at tropical-storm strength'} className="xl:col-span-4"
          action={chosen && <button className="chip" onClick={() => onSelect(undefined)}><X className="w-3.5 h-3.5" />Close</button>}>
          {chosen ? (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <Stat label="Peak wind" value={wind(chosen.peak_vmax)} unit={settings.wind} color={gradeOf(chosen.peak_vmax).color} note={gradeOf(chosen.peak_vmax).label} />
                <Stat label="Lowest pressure" value={chosen.min_mslp ? Math.round(chosen.min_mslp) : '–'} unit="hPa" />
                <Stat label="Duration" value={chosen.days} unit="days" note={`${fmtDay(chosen.start)} to ${fmtDay(chosen.end)}`} />
                <Stat label="Formed at" value={<span className="text-lg">{latLon(...chosen.formed)}</span>} note={chosen.rapid ? 'Intensified rapidly' : 'No rapid intensification'} />
              </div>
              <div><h3 className="text-sm text-mute mb-1.5">Countries and territories affected</h3><p className="text-sm text-soft">{chosen.areas.length ? chosen.areas.join(', ') : 'None: it stayed over the open sea.'}</p></div>
              {chosen.in_archive && <button className="primary w-full" onClick={() => onReplay(chosen.id)}>Replay with satellite imagery</button>}
            </div>
          ) : hit.length ? (
            <ul className="space-y-2.5">{hit.map(([name, n]) => (
              <li key={name}><button className="w-full text-left group" onClick={() => setArea(name)}>
                <span className="flex justify-between text-sm"><span className="group-hover:text-cyan">{name}</span><span className="font-num font-semibold tabular-nums">{n}</span></span>
                <span className="block h-2 rounded-sm bg-well mt-1 overflow-hidden"><span className="block h-full rounded-r-sm" style={{ width: `${(n / hit[0][1]) * 100}%`, background: 'linear-gradient(90deg,#39A9E855,#20D6C5)' }} /></span>
              </button></li>
            ))}</ul>
          ) : <p className="text-sm text-mute">None of these storms came near land at that strength.</p>}
        </Panel>
      </div>

      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4 lg:gap-5">
        <Panel title="Cyclones per year" action={<div className="flex gap-3"><Key color={C.alt} label="All" /><Key color={C.baseline} label="Cat 3+" /></div>}><YearlyArea storms={shown} from={from} to={to} /></Panel>
        <Panel title="Month of formation"><MonthlyBars storms={shown} /></Panel>
        <Panel title="Peak intensity"><IntensityBars storms={shown} /></Panel>
      </div>

      <Panel title="Records" subtitle={`${sorted.length.toLocaleString('en')} storms`}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px]">
            <thead><tr>{head('name', 'Storm')}<th className="th">Region</th><th className="th">Class</th>{head('peak_vmax', 'Peak wind', true)}{head('start', 'Dates', false, 'pl-6')}{head('days', 'Days', true)}<th className="th pl-6">Formed</th><th className="th">Affected</th></tr></thead>
            <tbody className="tabular-nums">
              {sorted.slice(page * PER_PAGE, (page + 1) * PER_PAGE).map((s) => (
                <tr key={s.id} onClick={() => { onSelect(s.id); }} className={`cursor-pointer hover:bg-white/5 ${s.id === selected ? 'bg-cyan/10' : ''}`}>
                  <td className="td font-medium"><button className="hover:text-cyan">{label(s)}</button> <span className="text-mute font-normal">{s.season}</span></td>
                  <td className="td">{BASINS[s.basin]}</td>
                  <td className="td"><span className="inline-flex items-center gap-1.5"><span className="w-2 h-2 rounded-full" style={{ backgroundColor: gradeOf(s.peak_vmax).color }} />{gradeOf(s.peak_vmax).label}</span></td>
                  <td className="td text-right font-num text-base font-semibold">{wind(s.peak_vmax)} {settings.wind}</td>
                  <td className="td pl-6 whitespace-nowrap">{fmtDay(s.start)} to {fmtDay(s.end)} {utc(s.end).getUTCFullYear()}</td>
                  <td className="td text-right">{s.days}</td>
                  <td className="td pl-6 whitespace-nowrap"><span className="inline-flex items-center gap-1 text-soft"><MapPin className="w-3.5 h-3.5 text-mute" />{latLon(...s.formed)}</span></td>
                  <td className="td text-soft max-w-[15rem] truncate" title={s.areas.join(', ')}>{s.areas.slice(0, 3).join(', ') || 'Open sea'}{s.areas.length > 3 ? ` +${s.areas.length - 3}` : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!sorted.length && <p className="text-center text-mute py-10">No storm matches these filters. Widen the years or clear a filter.</p>}
        </div>
        {pages > 1 && (
          <div className="flex items-center justify-between mt-3 text-sm">
            <span className="text-mute tabular-nums">Page {page + 1} of {pages}</span>
            <div className="flex gap-2"><button className="chip" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button><button className="chip" disabled={page === pages - 1} onClick={() => setPage(page + 1)}>Next</button></div>
          </div>
        )}
      </Panel>
    </div>
  );
};
