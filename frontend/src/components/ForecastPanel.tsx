import React from 'react';
import { Area, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { TrendingUp } from 'lucide-react';
import { CycloneDetail } from '../types';
import { predictForecast } from '../services/api';
import { C, axis, tooltipStyle } from '../lib/chart';
import { signed, utc } from '../lib/format';
import { useAsync } from '../lib/useAsync';
import { Key, Loading, Panel, Problem } from './Panel';

const HOUR = 3_600_000;
const LEVEL = { HIGH: '#f87171', ELEVATED: '#fbbf24', LOW: '#94a3b8' };

export const ForecastPanel: React.FC<{ storm: CycloneDetail }> = ({ storm }) => {
  const { data, error, loading } = useAsync(
    () => predictForecast(storm.cyclone_id, storm.current_time), [storm.cyclone_id, storm.current_time]);

  const t0 = utc(storm.current_time).getTime();
  const past = storm.history
    .map((h) => ({ h: (utc(h.time).getTime() - t0) / HOUR, past: h.vmax }))
    .filter((p) => p.h >= -36 && p.h <= 0);
  const rows: Record<string, unknown>[] = data
    ? [
        ...past.slice(0, -1),
        { h: 0, past: data.initial_vmax, forecast: data.initial_vmax, range: [data.initial_vmax, data.initial_vmax] },
        ...data.leads.map((l) => ({ h: l.lead_h, forecast: l.vmax, range: [l.low, l.high], actual: l.observed }))
      ]
    : [];
  const verified = data?.leads.some((l) => l.observed !== null);

  return (
    <Panel
      title="Next 24 hours"
      subtitle="Wind forecast from the cloud pattern and the storm's recent track"
      icon={<TrendingUp className="w-4 h-4" />}
      action={
        <div className="flex flex-wrap gap-3">
          <Key color={C.observed} label="Observed" />
          <Key color={C.model} label="Forecast" />
          <Key color={C.model} label="90% interval" kind="band" />
          {verified && <Key color={C.baseline} label="What happened" kind="dot" />}
        </div>
      }
    >
      {error ? (
        <Problem message={error} />
      ) : loading && !data ? (
        <Loading label="Forecasting" />
      ) : data ? (
        <div className={`grid grid-cols-1 md:grid-cols-[1fr_220px] gap-4 transition-opacity ${loading ? 'opacity-50' : ''}`}>
          <div className="h-56">
            <ResponsiveContainer>
              <ComposedChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
                <CartesianGrid stroke={C.grid} vertical={false} />
                <XAxis dataKey="h" type="number" domain={['dataMin', 24]} ticks={[-36, -24, -12, 0, 6, 12, 18, 24]} tickFormatter={(h) => (h === 0 ? 'Now' : `${signed(h)}h`)} {...axis} />
                <YAxis unit=" kt" width={64} {...axis} axisLine={false} domain={[0, (m: number) => Math.ceil((m + 5) / 20) * 20]} />
                <Tooltip
                  {...tooltipStyle}
                  cursor={{ stroke: C.cursor, strokeWidth: 1 }}
                  labelFormatter={(h) => (h === 0 ? 'Now' : `${signed(Number(h))} h`)}
                  formatter={(v: number | number[], name: string) => [Array.isArray(v) ? `${v[0]} to ${v[1]} kt` : `${v} kt`, name]}
                />
                <Area dataKey="range" name="90% interval" fill={C.model} fillOpacity={0.18} stroke="none" isAnimationActive={false} activeDot={false} />
                <Line dataKey="past" name="Observed" stroke={C.observed} strokeWidth={2} dot={false} isAnimationActive={false} />
                <Line dataKey="forecast" name="Forecast" stroke={C.model} strokeWidth={2} dot={false} isAnimationActive={false} />
                <Line dataKey="actual" name="What happened" stroke="none" dot={{ r: 4.5, fill: C.baseline, stroke: '#0b101b', strokeWidth: 2 }} isAnimationActive={false} />
                <ReferenceLine x={0} stroke={C.cursor} strokeDasharray="3 3" />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <div className="space-y-3">
            <div className="bg-well border border-line rounded p-3">
              <div className="text-xs text-slate-400">Chance of rapid intensification</div>
              <div className="text-2xl font-semibold tabular-nums" style={{ color: LEVEL[data.ri.level] }}>
                {Math.round(data.ri.probability * 100)}%
              </div>
              <div className="text-xs text-slate-400">
                {data.ri.times_climatology < 0.5 ? 'Well below' : `${data.ri.times_climatology}×`} the usual {Math.round(data.ri.base_rate * 100)}%. Means +30 kt or
                more in 24 h.
              </div>
            </div>
            <table className="w-full text-xs tabular-nums">
              <thead>
                <tr className="text-slate-400 text-left">
                  <th className="font-normal pb-1">Lead</th>
                  <th className="font-normal pb-1">Wind</th>
                  <th className="font-normal pb-1">90% interval</th>
                </tr>
              </thead>
              <tbody className="text-slate-200">
                {data.leads.map((l) => (
                  <tr key={l.lead_h} className="border-t border-line">
                    <td className="py-1">+{l.lead_h} h</td>
                    <td className="py-1">{Math.round(l.vmax)} kt</td>
                    <td className="py-1 text-slate-400">{Math.round(l.low)} to {Math.round(l.high)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </Panel>
  );
};
