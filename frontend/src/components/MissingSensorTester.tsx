import React, { useEffect, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { PredictionResult } from '../types';
import { predictIntensity } from '../services/api';
import { SENSORS, signed } from '../lib/format';
import { useAsync } from '../lib/useAsync';
import { Panel, Problem, Stat } from './Panel';

const ALL = SENSORS.map((s) => s.code as string);

export const MissingSensorTester: React.FC<{ cycloneId: string; at: string; full: PredictionResult | null }> = ({ cycloneId, at, full }) => {
  const [on, setOn] = useState<string[]>(ALL);
  useEffect(() => setOn(ALL), [cycloneId]);
  const { data, error, loading } = useAsync(() => predictIntensity(cycloneId, at, on), [cycloneId, at, on.join()]);

  const toggle = (c: string) => setOn(on.includes(c) ? on.filter((x) => x !== c) : ALL.filter((x) => on.includes(x) || x === c));
  const width = (p: PredictionResult) => (p.estimated_range ? p.estimated_range[1] - p.estimated_range[0] : null);
  const w = data && width(data);
  const w0 = full && width(full);

  return (
    <Panel
      title="Lose a sensor"
      subtitle="Turn sensors off to see how the estimate and its interval respond. The model was trained with random outages."
      icon={<SlidersHorizontal className="w-4 h-4" />}
    >
      <div className="grid lg:grid-cols-2 gap-4">
        <div className="grid grid-cols-2 gap-2">
          {SENSORS.map((s) => {
            const active = on.includes(s.code);
            const unseen = full && !full.channels_used[s.code];
            return (
              <button
                key={s.code}
                role="switch"
                aria-checked={active}
                disabled={active && on.length === 1}
                onClick={() => toggle(s.code)}
                className={`text-left p-3 rounded border flex items-center justify-between gap-2 disabled:cursor-not-allowed ${active ? 'bg-well border-cyan-800' : 'bg-well border-line opacity-60'}`}
              >
                <span>
                  <span className="block text-xs font-semibold text-slate-100">{s.name}</span>
                  <span className="block text-xs text-slate-400">{unseen ? 'no data at this time' : s.detail}</span>
                </span>
                <span className={`w-7 h-4 rounded-full p-0.5 shrink-0 ${active ? 'bg-cyan-500' : 'bg-slate-600'}`}>
                  <span className={`block w-3 h-3 rounded-full bg-white transition-transform ${active ? 'translate-x-3' : ''}`} />
                </span>
              </button>
            );
          })}
        </div>
        {error ? (
          <Problem message={error} className="h-auto" />
        ) : (
          <div className={`grid grid-cols-2 gap-2 transition-opacity ${loading ? 'opacity-50' : ''}`}>
            <Stat
              label="Estimate"
              value={data ? data.ai_vmax : '–'}
              unit="kt"
              note={data && full ? (data.ai_vmax === full.ai_vmax ? 'All available sensors' : `${signed(data.ai_vmax - full.ai_vmax, 1)} kt against all sensors`) : undefined}
            />
            <Stat
              label="90% interval"
              value={data?.estimated_range ? `${Math.round(data.estimated_range[0])} to ${Math.round(data.estimated_range[1])}` : '–'}
              unit="kt"
              note={w && w0 ? `${Math.round(w)} kt wide, ${Math.round(w0)} with all sensors` : undefined}
            />
          </div>
        )}
      </div>
    </Panel>
  );
};
