import React, { useState } from 'react';
import {
  Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis
} from 'recharts';
import { fetchPerformance } from '../services/api';
import { C, axis, tooltipStyle } from '../lib/chart';
import { SENSORS, signed } from '../lib/format';
import { useAsync } from '../lib/useAsync';
import { Key, Loading, Panel, Problem, Stat } from '../components/Panel';

const th = 'font-normal text-sm text-mute pb-2 text-left';
const td = 'py-2 border-t border-line';

export const PerformancePage: React.FC = () => {
  const { data, error } = useAsync(fetchPerformance, []);
  const [on, setOn] = useState<string[]>(['IR1', 'WV', 'VIS', 'PMW']);
  if (error) return <Problem message={error} className="h-96" />;
  if (!data) return <Loading label="Loading test results" className="h-96" />;

  const m = data.metrics;
  const { leads, ri } = data.forecast;
  const subset = data.sensor_subsets.find((s) => s.sensors === SENSORS.map((x) => x.code).filter((c) => on.includes(c)).join('+'));
  const worst = Math.max(...data.ablation.map((a) => a.rmse));
  const rowTotals = data.confusion_matrix.matrix.map((r) => r.reduce((a, b) => a + b, 0));

  return (
    <div className="space-y-4 lg:space-y-5">
      <div>
        <h3 className="font-num text-xl font-semibold">Wind estimate</h3>
        <p className="text-sm text-soft mt-1 max-w-3xl">
          Trained on {data.training_seasons.join(' to ')} and tested on {data.evaluation_storms} storms from {data.test_seasons.join(' to ')}, which played no part in
          training or tuning. Ranges in brackets are 95% intervals from resampling whole storms.
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
        <Stat label="Mean error" value={m.mae} unit="kt" note={`(${m.mae_ci.join(' to ')})`} />
        <Stat label="RMSE" value={m.rmse} unit="kt" note={`(${m.rmse_ci.join(' to ')}) bias ${signed(m.bias, 1)}`} />
        <Stat label="Variance explained" value={`${Math.round(m.r2 * 100)}%`} note={`Correlation ${m.pearson_corr.toFixed(2)}`} />
        <Stat label="Within one category" value={`${m.within_1class_accuracy_pct}%`} note={`Exact ${m.exact_class_accuracy_pct}%`} />
        <Stat label="Truth inside 90% interval" value={`${m.interval_coverage_pct}%`} note={`${m.interval_width_kt} kt wide on average`} />
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <Panel title="What each part adds" subtitle="RMSE on the same test fixes. Lower is better.">
          <ul className="space-y-3">
            {data.ablation.map((a, i) => (
              <li key={a.model}>
                <div className="flex justify-between text-sm">
                  <span className="text-ink">{a.model}</span>
                  <span className="tabular-nums text-ink">{a.rmse} kt <span className="text-sm text-mute">({a.rmse_ci.join(' to ')})</span></span>
                </div>
                <div className="h-2 bg-well rounded mt-1">
                  <div className="h-full rounded" style={{ width: `${(a.rmse / worst) * 100}%`, backgroundColor: i === data.ablation.length - 1 ? C.model : '#5f7a88' }} />
                </div>
              </li>
            ))}
          </ul>
          <p className="text-sm text-mute mt-4">
            Blank early frames hint that a storm is new and weak. Counting only the {data.full_history.samples.toLocaleString('en')} fixes with all four
            frames, the errors are {data.full_history.rmse_single} kt for one frame and {data.full_history.rmse_chakra} kt for four.
          </p>
          <p className="text-sm text-mute mt-2">
            The same network also reads pressure (mean error {data.structure.mslp.mae} hPa) and gale radius ({data.structure.r34.mae} nm).
          </p>
        </Panel>

        <Panel title="Estimated against observed" subtitle={`${data.scatter_data.length} random test fixes. The line is a perfect estimate.`}>
          <div className="h-64">
            <ResponsiveContainer>
              <ScatterChart margin={{ top: 4, right: 8, bottom: 16, left: -8 }}>
                <CartesianGrid stroke={C.grid} />
                <XAxis type="number" dataKey="actual" name="Observed" domain={[0, 180]} ticks={[0, 60, 120, 180]} unit=" kt" {...axis} label={{ value: 'Observed', position: 'insideBottom', offset: -10, fill: C.axis, fontSize: 11 }} />
                <YAxis type="number" dataKey="predicted" name="Estimated" domain={[0, 180]} ticks={[0, 60, 120, 180]} unit=" kt" width={64} {...axis} />
                <Tooltip {...tooltipStyle} cursor={{ stroke: C.cursor, strokeDasharray: '3 3' }} />
                <ReferenceLine segment={[{ x: 0, y: 0 }, { x: 180, y: 180 }]} stroke={C.cursor} />
                <Scatter data={data.scatter_data} fill={C.model} fillOpacity={0.45} isAnimationActive={false} />
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      <Panel
        title="Forecast error by lead time"
        subtitle="Mean wind error. Persistence means assuming nothing changes, the baseline any forecast has to beat."
        action={
          <div className="flex flex-wrap gap-3">
            <Key color={C.model} label="Chakra" />
            <Key color={C.alt} label="Track only, no imagery" />
            <Key color={C.baseline} label="Persistence" />
          </div>
        }
      >
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="h-60">
            <ResponsiveContainer>
              <LineChart data={leads} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
                <CartesianGrid stroke={C.grid} vertical={false} />
                <XAxis dataKey="lead_h" tickFormatter={(h) => `+${h} h`} {...axis} />
                <YAxis unit=" kt" width={64} domain={[0, 'auto']} {...axis} axisLine={false} />
                <Tooltip {...tooltipStyle} labelFormatter={(h) => `+${h} h`} formatter={(v: number, n: string) => [`${v} kt`, n]} cursor={{ stroke: C.cursor }} />
                <Line dataKey="mae_persistence" name="Persistence" stroke={C.baseline} strokeWidth={2} dot={{ r: 4, fill: C.baseline, strokeWidth: 0 }} isAnimationActive={false} />
                <Line dataKey="mae_track_only" name="Track only" stroke={C.alt} strokeWidth={2} dot={{ r: 4, fill: C.alt, strokeWidth: 0 }} isAnimationActive={false} />
                <Line dataKey="mae_chakra" name="Chakra" stroke={C.model} strokeWidth={2} dot={{ r: 4, fill: C.model, strokeWidth: 0 }} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <table className="w-full text-sm tabular-nums text-ink self-start">
            <thead><tr><th className={th}>Lead</th><th className={th}>Chakra</th><th className={th}>Persistence</th><th className={th}>Improvement</th><th className={th}>Interval holds</th></tr></thead>
            <tbody>
              {leads.map((l) => (
                <tr key={l.lead_h}>
                  <td className={td}>+{l.lead_h} h</td>
                  <td className={td}>{l.mae_chakra} kt</td>
                  <td className={td}>{l.mae_persistence} kt</td>
                  <td className={td}>{l.skill_vs_persistence_pct}% <span className="text-sm text-mute">({l.skill_ci.join(' to ')})</span></td>
                  <td className={td}>{l.coverage_pct}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <div className="grid lg:grid-cols-2 gap-4">
        <Panel title="Rapid intensification warnings" subtitle={`${ri.events} events in ${ri.samples.toLocaleString('en')} test fixes`}>
          <div className="grid grid-cols-2 gap-2.5 mb-4">
            <Stat label="Ranking skill (AUC)" value={ri.auc} note={`${ri.track_only.auc} without imagery. 0.5 is chance.`} />
            <Stat label="Better than the usual rate" value={`${ri.brier_skill_pct}%`} note={`Brier skill. ${ri.track_only.brier_skill_pct}% without imagery.`} />
          </div>
          <h3 className="text-sm text-soft mb-1">When it said this chance, how often did it happen?</h3>
          <table className="w-full text-sm tabular-nums text-ink">
            <thead><tr><th className={th}>Forecast</th><th className={th}>Happened</th><th className={th}>Fixes</th></tr></thead>
            <tbody>
              {ri.reliability.map((b) => (
                <tr key={b.forecast}><td className={td}>{(b.forecast * 100).toFixed(1)}%</td><td className={td}>{(b.observed * 100).toFixed(1)}%</td><td className={td}>{b.count.toLocaleString('en')}</td></tr>
              ))}
            </tbody>
          </table>
        </Panel>

        <Panel title="Working with fewer sensors" subtitle="Measured on the full test set for every combination">
          <div className="flex flex-wrap gap-1.5 mb-3">
            {SENSORS.map((s) => {
              const active = on.includes(s.code);
              return (
                <button
                  key={s.code}
                  aria-pressed={active}
                  disabled={active && on.length === 1}
                  onClick={() => setOn(active ? on.filter((c) => c !== s.code) : [...on, s.code])}
                  className={`px-2.5 py-1.5 rounded text-sm border ${active ? 'bg-cyan/15 text-cyan border-cyan/50' : 'bg-well text-mute border-line'}`}
                >
                  {s.name}
                </button>
              );
            })}
          </div>
          {subset && (
            <div className="grid grid-cols-3 gap-2.5 mb-4">
              <Stat label="RMSE" value={subset.rmse} unit="kt" />
              <Stat label="Interval width" value={subset.mean_width_kt} unit="kt" />
              <Stat label="Interval holds" value={`${subset.coverage_pct}%`} />
            </div>
          )}
          <h3 className="text-sm text-soft mb-1">All 15 combinations by RMSE</h3>
          <div className="h-40">
            <ResponsiveContainer>
              <BarChart data={[...data.sensor_subsets].sort((a, b) => a.rmse - b.rmse)} margin={{ top: 4, right: 0, bottom: 0, left: -12 }} onClick={(e) => e?.activePayload && setOn(e.activePayload[0].payload.sensors.split('+'))}>
                <CartesianGrid stroke={C.grid} vertical={false} />
                <XAxis dataKey="sensors" hide />
                <YAxis unit=" kt" width={64} {...axis} axisLine={false} />
                <Tooltip {...tooltipStyle} cursor={{ fill: '#ffffff0d' }} formatter={(v: number) => [`${v} kt`, 'RMSE']} />
                <Bar dataKey="rmse" radius={[4, 4, 0, 0]} isAnimationActive={false} shape={(p: any) => (
                  <path d={`M${p.x},${p.y + p.height}v${-p.height + 3}q0,-3 3,-3h${p.width - 6}q3,0 3,3v${p.height - 3}z`} fill={p.payload.sensors === subset?.sensors ? C.model : '#4b6675'} className="cursor-pointer" />
                )} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <Panel title="Errors by category" subtitle="Negative bias means the model reads the storm as weaker than it was">
          <table className="w-full text-sm tabular-nums text-ink">
            <thead><tr><th className={th}>Observed category</th><th className={th}>Mean error</th><th className={th}>Bias</th><th className={th}>Fixes</th></tr></thead>
            <tbody>
              {data.mae_by_intensity.map((r) => (
                <tr key={r.category}><td className={td}>{r.category}</td><td className={td}>{r.mae} kt</td><td className={td}>{signed(r.bias, 1)} kt</td><td className={td}>{r.count.toLocaleString('en')}</td></tr>
              ))}
            </tbody>
          </table>
        </Panel>
        <Panel title="Errors by basin">
          <table className="w-full text-sm tabular-nums text-ink">
            <thead><tr><th className={th}>Basin</th><th className={th}>Mean error</th><th className={th}>RMSE</th><th className={th}>Fixes</th></tr></thead>
            <tbody>
              {data.performance_by_basin.map((r) => (
                <tr key={r.basin}><td className={td}>{r.basin_name}</td><td className={td}>{r.mae} kt</td><td className={td}>{r.rmse} kt</td><td className={td}>{r.samples.toLocaleString('en')}</td></tr>
              ))}
            </tbody>
          </table>
        </Panel>
      </div>

      <Panel title="Category confusion" subtitle="Rows are the observed category and add up to 100%">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-center tabular-nums">
            <thead>
              <tr><th className={th}>Observed</th>{data.confusion_matrix.classes.map((c) => <th key={c} className="font-normal text-sm text-mute pb-2">{c}</th>)}</tr>
            </thead>
            <tbody>
              {data.confusion_matrix.matrix.map((row, i) => (
                <tr key={i}>
                  <td className="text-left text-ink py-1 pr-3">{data.confusion_matrix.classes[i]}</td>
                  {row.map((n, j) => {
                    const share = rowTotals[i] ? n / rowTotals[i] : 0;
                    return (
                      <td key={j} className="p-0.5" title={`${n} fixes`}>
                        <div className="rounded py-1.5" style={{ backgroundColor: `rgba(32,214,197,${share * 0.85})`, color: share > 0 ? '#F2F6F8' : '#5f7a88' }}>
                          {n ? `${Math.round(share * 100)}%` : '·'}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      {data.detector && (
        <Panel title="Cyclone detector" subtitle={`${data.detector.metrics.scenes.toLocaleString('en')} scenes from ${data.detector.metrics.test_seasons.join(' to ')}, about half with a cyclone, at zooms from 900 to 5,500 km`}>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5 mb-4">
            <Stat label="Right answer" value={`${data.detector.metrics.accuracy_pct}%`} />
            <Stat label="Cyclones found" value={`${data.detector.metrics.detection_rate_pct}%`} />
            <Stat label="False alarms" value={`${data.detector.metrics.false_alarm_pct}%`} note="Of scenes without one" />
            <Stat label="Ranking skill (AUC)" value={data.detector.metrics.auc.toFixed(3)} note="0.5 is chance" />
            <Stat label="Position error" value={data.detector.metrics.median_position_error_km} unit="km" note="Median" />
          </div>
          <div className="grid md:grid-cols-2 gap-6">
            <table className="w-full text-sm tabular-nums"><thead><tr><th className={th}>Strength</th><th className={th}>Scenes</th><th className={th}>Found</th></tr></thead><tbody>{data.detector.metrics.by_strength.map((g) => <tr key={g.group}><td className={td}>{g.group}</td><td className={td}>{g.scenes}</td><td className={td}>{g.detected_pct}%</td></tr>)}</tbody></table>
            <table className="w-full text-sm tabular-nums"><thead><tr><th className={th}>Zoom</th><th className={th}>Right answer</th><th className={th}>Position error</th></tr></thead><tbody>{data.detector.metrics.by_zoom.map((g) => <tr key={g.group}><td className={td}>{g.group}</td><td className={td}>{g.accuracy_pct}%</td><td className={td}>{g.median_position_error_km} km</td></tr>)}</tbody></table>
          </div>
        </Panel>
      )}

      <div className="grid lg:grid-cols-2 gap-4 lg:gap-5">
        {data.live && (
          <Panel title="Live scanning, end to end" subtitle={`${data.live.metrics.scans} past scans with ${data.live.metrics.cyclones} cyclones, ${data.live.metrics.seasons.join(' to ')}`}>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <Stat label="Cyclones found" value={`${data.live.metrics.detected_pct}%`} note="34 kt or stronger" />
              <Stat label="Hurricane force found" value={`${data.live.metrics.detected_strong_pct}%`} note="64 kt or stronger" />
              <Stat label="False per scan" value={data.live.metrics.false_per_scan} note={`${data.live.metrics.precision_pct}% of detections are real`} />
              <Stat label="Position error" value={data.live.metrics.median_position_error_km} unit="km" note="Median" />
              <Stat label="Wind error" value={data.live.metrics.wind_mae} unit="kt" note="Average, infrared only" />
              <Stat label="Range holds" value={`${data.live.metrics.wind_coverage_pct}%`} note="90% by design" />
            </div>
          </Panel>
        )}
        {data.path && (
          <Panel title="Projected path" subtitle="Average distance from where the storm really went">
            <table className="w-full text-sm tabular-nums">
              <thead><tr><th className={th}>Lead</th><th className={th}>Projection</th><th className={th}>Steady motion</th><th className={th}>Cone radius</th><th className={th}>Inside cone</th></tr></thead>
              <tbody>{data.path.leads.map((l) => <tr key={l.lead_h}><td className={td}>+{l.lead_h} h</td><td className={td}>{l.error_km} km</td><td className={td}>{l.persistence_km} km</td><td className={td}>{l.radius_km} km</td><td className={td}>{l.inside_pct}%</td></tr>)}</tbody>
            </table>
            <p className="text-sm text-mute mt-3">The cone is drawn to hold two storms in three.</p>
          </Panel>
        )}
      </div>
    </div>
  );
};
