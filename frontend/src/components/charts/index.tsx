import React from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { C, SCALE, axis, gradeOf, tooltipStyle } from '../../lib/chart';
import { fmtDay, fmtFull, utc } from '../../lib/format';
import { useSettings } from '../../lib/settings';
import { CycloneDetail, DetectorMetrics, ForecastResult, HistoryStorm } from '../../types';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY = 86_400_000;

const dayTicks = (from: number, to: number, most = 7) => {
  const all: number[] = [];
  for (let t = Math.ceil(from / DAY) * DAY; t <= to; t += DAY) all.push(t);
  return all.filter((_, i) => i % Math.ceil(all.length / most) === 0);
};

/** Observed wind to now, then the forecast with its 90% interval and, faintly, what really happened. */
export const WindChart: React.FC<{ storm: CycloneDetail; forecast?: ForecastResult | null; height?: number; onSeek?: (t: string) => void }> = ({
  storm, forecast, height = 210, onSeek
}) => {
  const { settings, wind } = useSettings();
  const now = utc(storm.current_time).getTime();
  const rows: Record<string, unknown>[] = storm.history.map((h) => {
    const t = utc(h.time).getTime();
    return { t, time: h.time, seen: t <= now ? wind(h.vmax) : undefined, later: t >= now ? wind(h.vmax) : undefined };
  });
  if (forecast && forecast.initial_time === storm.current_time) {
    const at = (t: number) => rows.find((r) => r.t === t) ?? (rows.push({ t }), rows[rows.length - 1]);
    Object.assign(at(now), { forecast: wind(forecast.initial_vmax), range: [wind(forecast.initial_vmax), wind(forecast.initial_vmax)] });
    forecast.leads.forEach((l) => Object.assign(at(utc(l.valid_time).getTime()), { forecast: wind(l.vmax), range: [wind(l.low), wind(l.high)] }));
    rows.sort((a, b) => (a.t as number) - (b.t as number));
  }
  const end = rows[rows.length - 1].t as number;
  return (
    <div style={{ height }}>
      <ResponsiveContainer>
        <ComposedChart data={rows} margin={{ top: 8, right: 6, bottom: 0, left: -14 }} onClick={(e) => { const t = e?.activePayload?.[0]?.payload.time; if (t) onSeek?.(t); }} className={onSeek ? 'cursor-pointer' : ''}>
          <defs>
            <linearGradient id="wind" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={C.alt} stopOpacity={0.4} />
              <stop offset="1" stopColor={C.alt} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke={C.grid} vertical={false} />
          <XAxis dataKey="t" type="number" scale="time" domain={['dataMin', 'dataMax']} ticks={dayTicks(rows[0].t as number, end)} tickFormatter={fmtDay} {...axis} />
          <YAxis width={52} {...axis} domain={[0, 'auto']} />
          <Tooltip {...tooltipStyle} cursor={{ stroke: C.cursor }} labelFormatter={(t) => fmtFull(new Date(t as number).toISOString())}
            formatter={(v: number | number[], n: string) => [Array.isArray(v) ? `${v[0]} to ${v[1]} ${settings.wind}` : `${v} ${settings.wind}`, n]} />
          <Area dataKey="range" name="90% interval" fill={C.model} fillOpacity={0.16} stroke="none" isAnimationActive={false} activeDot={false} />
          <Area dataKey="seen" name="Observed" stroke={C.observed} strokeWidth={2.2} fill="url(#wind)" isAnimationActive={false} />
          <Line dataKey="later" name="What happened" stroke={C.baseline} strokeOpacity={0.8} strokeWidth={1.6} strokeDasharray="1 5" strokeLinecap="round" dot={false} isAnimationActive={false} />
          <Line dataKey="forecast" name="Forecast" stroke={C.model} strokeWidth={2.2} strokeDasharray="6 5" dot={false} isAnimationActive={false} connectNulls />
          <ReferenceLine x={now} stroke={C.cursor} strokeDasharray="3 3" />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
};

export const PressureChart: React.FC<{ storm: CycloneDetail; height?: number; onSeek?: (t: string) => void }> = ({ storm, height = 210, onSeek }) => {
  const now = utc(storm.current_time).getTime();
  const rows = storm.history.map((h) => {
    const t = utc(h.time).getTime();
    return { t, time: h.time, seen: t <= now ? h.mslp : undefined, later: t >= now ? h.mslp : undefined };
  });
  return (
    <div style={{ height }}>
      <ResponsiveContainer>
        <ComposedChart data={rows} margin={{ top: 8, right: 6, bottom: 0, left: -10 }} onClick={(e) => { const t = e?.activePayload?.[0]?.payload.time; if (t) onSeek?.(t); }} className={onSeek ? 'cursor-pointer' : ''}>
          <CartesianGrid stroke={C.grid} vertical={false} />
          <XAxis dataKey="t" type="number" scale="time" domain={['dataMin', 'dataMax']} ticks={dayTicks(rows[0].t, rows[rows.length - 1].t)} tickFormatter={fmtDay} {...axis} />
          <YAxis width={52} {...axis} domain={[(m: number) => Math.floor((m - 5) / 10) * 10, (m: number) => Math.ceil((m + 2) / 10) * 10]} />
          <Tooltip {...tooltipStyle} cursor={{ stroke: C.cursor }} labelFormatter={(t) => fmtFull(new Date(t as number).toISOString())} formatter={(v: number, n: string) => [`${Math.round(v)} hPa`, n]} />
          <Line dataKey="later" name="What happened" stroke={C.baseline} strokeOpacity={0.8} strokeWidth={1.6} strokeDasharray="1 5" strokeLinecap="round" dot={false} isAnimationActive={false} />
          <Line dataKey="seen" name="Observed" stroke={C.observed} strokeWidth={2.2} dot={false} isAnimationActive={false} />
          <ReferenceLine x={now} stroke={C.cursor} strokeDasharray="3 3" />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
};

/** Horizontal bars, one per intensity class. Counts and labels are printed, so colour is never the only cue. */
export const IntensityBars: React.FC<{ storms: HistoryStorm[] }> = ({ storms }) => {
  const counts = SCALE.map((s) => ({ ...s, n: storms.filter((x) => gradeOf(x.peak_vmax).short === s.short).length }));
  const max = Math.max(1, ...counts.map((c) => c.n));
  return (
    <ul className="space-y-2">
      {counts.map((c) => (
        <li key={c.short} className="grid grid-cols-[6.8rem_1fr_2.6rem] items-center gap-2 text-sm">
          <span className="text-soft">{c.label}</span>
          <span className="h-3 rounded-sm bg-well overflow-hidden"><span className="block h-full rounded-r-sm transition-[width] duration-700" style={{ width: `${(c.n / max) * 100}%`, background: `linear-gradient(90deg, ${c.color}66, ${c.color})` }} /></span>
          <span className="font-num text-right font-semibold tabular-nums">{c.n}</span>
        </li>
      ))}
    </ul>
  );
};

export const MonthlyBars: React.FC<{ storms: HistoryStorm[]; height?: number }> = ({ storms, height = 190 }) => {
  const rows = MONTHS.map((m, i) => ({ m, n: storms.filter((s) => utc(s.start).getUTCMonth() === i).length }));
  const top = Math.max(...rows.map((r) => r.n));
  return (
    <div style={{ height }}>
      <ResponsiveContainer>
        <BarChart data={rows} margin={{ top: 6, right: 0, bottom: 0, left: -18 }} barCategoryGap="22%">
          <CartesianGrid stroke={C.grid} vertical={false} />
          <XAxis dataKey="m" {...axis} interval={0} tickFormatter={(m: string) => m[0]} />
          <YAxis width={50} {...axis} allowDecimals={false} />
          <Tooltip {...tooltipStyle} cursor={{ fill: 'rgba(255,255,255,0.05)' }} formatter={(v: number) => [`${v} storms formed`, '']} separator="" />
          <Bar dataKey="n" radius={[3, 3, 0, 0]} isAnimationActive={false}>
            {rows.map((r) => <Cell key={r.m} fill={r.n === top ? C.model : 'rgba(57,169,232,0.6)'} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
};

/** Cyclones per year. The current filter decides what is counted. */
export const YearlyArea: React.FC<{ storms: HistoryStorm[]; from: number; to: number; height?: number }> = ({ storms, from, to, height = 190 }) => {
  const rows = Array.from({ length: to - from + 1 }, (_, k) => {
    const y = storms.filter((s) => s.season === from + k);
    return { y: from + k, all: y.filter((s) => s.peak_vmax >= 34).length, major: y.filter((s) => s.peak_vmax >= 96).length };
  });
  return (
    <div style={{ height }}>
      <ResponsiveContainer>
        <AreaChart data={rows} margin={{ top: 6, right: 6, bottom: 0, left: -18 }}>
          <defs>
            <linearGradient id="yr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={C.alt} stopOpacity={0.45} /><stop offset="1" stopColor={C.alt} stopOpacity={0.02} /></linearGradient>
            <linearGradient id="yr2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={C.baseline} stopOpacity={0.5} /><stop offset="1" stopColor={C.baseline} stopOpacity={0.03} /></linearGradient>
          </defs>
          <CartesianGrid stroke={C.grid} vertical={false} />
          <XAxis dataKey="y" {...axis} minTickGap={24} />
          <YAxis width={50} {...axis} allowDecimals={false} />
          <Tooltip {...tooltipStyle} cursor={{ stroke: C.cursor }} />
          <Area type="monotone" dataKey="all" name="Named strength or more" stroke={C.alt} strokeWidth={2.2} fill="url(#yr)" isAnimationActive={false} />
          <Area type="monotone" dataKey="major" name="Category 3 or more" stroke={C.baseline} strokeWidth={2.2} fill="url(#yr2)" isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
};

/** How sure the detector was on test scenes, split by whether a cyclone was really there. */
export const ConfidenceChart: React.FC<{ metrics: DetectorMetrics; height?: number }> = ({ metrics, height = 190 }) => {
  const rows = metrics.confidence_histogram.map((b) => ({ x: `${Math.round(b.from * 100)}–${Math.round(b.to * 100)}%`, ...b }));
  return (
    <div style={{ height }}>
      <ResponsiveContainer>
        <BarChart data={rows} margin={{ top: 6, right: 0, bottom: 0, left: -12 }} barCategoryGap="18%" barGap={2}>
          <CartesianGrid stroke={C.grid} vertical={false} />
          <XAxis dataKey="x" {...axis} interval={0} tickFormatter={(x: string, i: number) => (i % 2 ? '' : x.split('–')[0])} />
          <YAxis width={50} {...axis} />
          <Tooltip {...tooltipStyle} cursor={{ fill: 'rgba(255,255,255,0.05)' }} formatter={(v: number, n: string) => [`${v} scenes`, n]} labelFormatter={(l) => `Confidence ${l}`} />
          <Bar dataKey="cyclone" name="Cyclone present" fill={C.model} radius={[3, 3, 0, 0]} isAnimationActive={false} />
          <Bar dataKey="none" name="No cyclone" fill="#5f7a88" radius={[3, 3, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
};
