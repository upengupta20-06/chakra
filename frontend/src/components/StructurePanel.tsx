import React from 'react';
import { Area, AreaChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Eye } from 'lucide-react';
import { fetchStructure } from '../services/api';
import { C, axis, tooltipStyle } from '../lib/chart';
import { useAsync } from '../lib/useAsync';
import { Loading, Panel, Problem, Stat } from './Panel';

export const StructurePanel: React.FC<{ cycloneId: string; at: string }> = ({ cycloneId, at }) => {
  const { data, error, loading } = useAsync(() => fetchStructure(cycloneId, at), [cycloneId, at]);
  const m = data?.measured;
  const noaa = data?.noaa_adt_hursat;

  return (
    <Panel title="Structure measured from the image" subtitle="Averaged in rings around the storm centre. No neural network involved." icon={<Eye className="w-4 h-4" />}>
      {error ? (
        <Problem message={error} />
      ) : !data || !m ? (
        <Loading />
      ) : !m.available ? (
        <Problem message="No infrared imagery at this time." />
      ) : (
        <div className={`space-y-4 transition-opacity ${loading ? 'opacity-50' : ''}`}>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            <Stat label="Eye" value={m.has_eye ? 'Visible' : 'None seen'} note={m.has_eye ? `Centre ${m.eye_temp_c} °C, warmer than its wall` : 'No warm centre inside a cold ring'} />
            <Stat label="Coldest ring" value={m.coldest_ring_c} unit="°C" note={`${m.coldest_ring_radius_km} km from the centre`} />
            <Stat label="Unevenness of that ring" value={m.ring_asymmetry_c} unit="°C" note="Lower means more symmetric" />
            <Stat
              label="Deep cold cloud within 200 km"
              value={m.cold_cloud_pct}
              unit="%"
              note={m.cold_cloud_offset ? `Centred ${m.cold_cloud_offset.km} km to the ${m.cold_cloud_offset.toward}` : 'Colder than −60 °C'}
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <figure>
              <figcaption className="text-xs text-slate-300 mb-1">Cloud-top temperature by distance from centre</figcaption>
              <div className="h-40">
                <ResponsiveContainer>
                  <LineChart data={m.profile} margin={{ top: 6, right: 8, bottom: 0, left: -8 }}>
                    <CartesianGrid stroke={C.grid} vertical={false} />
                    <XAxis dataKey="radius_km" type="number" domain={[0, 400]} ticks={[0, 100, 200, 300, 400]} unit=" km" {...axis} />
                    <YAxis unit="°C" width={56} domain={['auto', 'auto']} {...axis} axisLine={false} />
                    <Tooltip {...tooltipStyle} labelFormatter={(r) => `${r} km`} formatter={(v: number) => [`${v} °C`, 'Cloud top']} cursor={{ stroke: C.cursor }} />
                    <Line dataKey="ir_c" stroke={C.model} strokeWidth={2} dot={false} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </figure>
            <figure>
              <figcaption className="text-xs text-slate-300 mb-1">Rain rate by distance from centre</figcaption>
              {m.peak_rain_ring_mm_h === null ? (
                <Problem message="No microwave rain data at this time." className="h-40" />
              ) : (
                <div className="h-40">
                  <ResponsiveContainer>
                    <AreaChart data={m.profile} margin={{ top: 6, right: 8, bottom: 0, left: -8 }}>
                      <CartesianGrid stroke={C.grid} vertical={false} />
                      <XAxis dataKey="radius_km" type="number" domain={[0, 400]} ticks={[0, 100, 200, 300, 400]} unit=" km" {...axis} />
                      <YAxis unit=" mm/h" width={68} {...axis} axisLine={false} />
                      <Tooltip {...tooltipStyle} labelFormatter={(r) => `${r} km`} formatter={(v: number) => [`${v} mm/h`, 'Rain']} cursor={{ stroke: C.cursor }} />
                      <Area dataKey="rain_mm_h" stroke={C.alt} strokeWidth={2} fill={C.alt} fillOpacity={0.15} isAnimationActive={false} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </figure>
          </div>
          {noaa?.matched && (
            <p className="text-xs text-slate-400">
              NOAA ADT-HURSAT at this time: CI {noaa.ci_number}, raw T {noaa.raw_t}, {noaa.eye_scene} eye, {noaa.cloud_scene} cloud.
            </p>
          )}
        </div>
      )}
    </Panel>
  );
};
