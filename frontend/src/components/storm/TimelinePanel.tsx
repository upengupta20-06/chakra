import React from 'react';
import { Area, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Activity } from 'lucide-react';
import { fetchTimeline } from '../../services/api';
import { C, axis, tooltipStyle } from '../../lib/chart';
import { fmtDay, fmtFull, utc } from '../../lib/format';
import { useAsync } from '../../lib/useAsync';
import { Key, Loading, Panel, Problem } from '../Panel';

interface TimelinePanelProps {
  cycloneId: string;
  currentTime: string;
  onSeek: (time: string) => void;
}

export const TimelinePanel: React.FC<TimelinePanelProps> = ({ cycloneId, currentTime, onSeek }) => {
  const { data, error, loading } = useAsync(() => fetchTimeline(cycloneId), [cycloneId]);
  const rows = data?.points.map((p) => ({ ...p, t: utc(p.time).getTime(), range: [p.low, p.high] }));

  // One tick per day at 00 UTC, thinned for long-lived storms
  const DAY = 86_400_000;
  const midnights: number[] = [];
  if (rows?.length) for (let t = Math.ceil(rows[0].t / DAY) * DAY; t <= rows[rows.length - 1].t; t += DAY) midnights.push(t);
  const ticks = midnights.filter((_, i) => i % Math.ceil(midnights.length / 12) === 0);

  return (
    <Panel
      title="Model against the best track"
      subtitle={data ? `Mean error ${data.mae} kt over this storm. ${data.inside_interval_pct}% of fixes fell inside the 90% interval.` : 'Wind estimated from imagery alone at every fix'}
      icon={<Activity className="w-4 h-4" />}
      action={
        <div className="flex gap-3">
          <Key color={C.observed} label="Best track" />
          <Key color={C.model} label="Chakra" />
          <Key color={C.model} label="90% interval" kind="band" />
        </div>
      }
    >
      {loading ? (
        <Loading label="Running the model at every fix" className="h-64" />
      ) : error ? (
        <Problem message={error} className="h-64" />
      ) : (
        <div className="h-64">
          <ResponsiveContainer>
            <ComposedChart
              data={rows}
              margin={{ top: 8, right: 8, bottom: 0, left: -12 }}
              onClick={(e) => e?.activePayload && onSeek(e.activePayload[0].payload.time)}
              className="cursor-pointer"
            >
              <CartesianGrid stroke={C.grid} vertical={false} />
              <XAxis dataKey="t" type="number" scale="time" domain={['dataMin', 'dataMax']} ticks={ticks} tickFormatter={fmtDay} minTickGap={24} {...axis} />
              <YAxis unit=" kt" width={64} {...axis} axisLine={false} />
              <Tooltip
                {...tooltipStyle}
                cursor={{ stroke: C.cursor, strokeWidth: 1 }}
                labelFormatter={(_, p) => (p?.[0] ? fmtFull(p[0].payload.time) : '')}
                formatter={(v: number | number[], name: string) => [Array.isArray(v) ? `${v[0]} to ${v[1]} kt` : `${v} kt`, name]}
              />
              <Area dataKey="range" name="90% interval" fill={C.model} fillOpacity={0.18} stroke="none" isAnimationActive={false} activeDot={false} />
              <Line dataKey="observed" name="Best track" stroke={C.observed} strokeWidth={2} dot={false} isAnimationActive={false} />
              <Line dataKey="ai" name="Chakra" stroke={C.model} strokeWidth={2} dot={false} isAnimationActive={false} />
              <ReferenceLine x={utc(currentTime).getTime()} stroke={C.cursor} strokeDasharray="3 3" />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
    </Panel>
  );
};
