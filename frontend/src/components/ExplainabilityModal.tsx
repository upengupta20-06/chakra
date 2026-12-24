import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { fetchExplanation } from '../services/api';
import { SENSORS, signed } from '../lib/format';
import { useAsync } from '../lib/useAsync';
import { Loading, Problem } from './Panel';

interface ExplainabilityModalProps {
  cycloneId: string;
  at: string;
  onClose: () => void;
}

export const ExplainabilityModal: React.FC<ExplainabilityModalProps> = ({ cycloneId, at, onClose }) => {
  const [base, setBase] = useState(0);
  const { data, error, loading } = useAsync(() => fetchExplanation(cycloneId, at, base), [cycloneId, at, base]);

  useEffect(() => {
    const close = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [onClose]);

  const limit = data ? Math.max(1, ...data.sensors.map((s) => Math.abs(s.effect_kt))) : 1;

  return (
    <div className="fixed inset-0 !mt-0 z-[1000] flex items-center justify-center p-4 bg-black/75" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Why this estimate"
        className="bg-panel border border-line w-full max-w-3xl rounded-lg max-h-[90vh] overflow-y-auto p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-100">Why this estimate</h2>
            {data && (
              <p className="text-sm text-slate-300 mt-1">
                With no imagery the model would say {data.baseline_vmax} kt. What each sensor shows moves that to {data.ai_vmax} kt.
              </p>
            )}
          </div>
          <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-white" aria-label="Close">
            <X className="w-5 h-5" />
          </button>
        </div>

        {error ? (
          <Problem message={error} />
        ) : !data ? (
          <Loading label="Re-running the model 80 times" />
        ) : (
          <div className={`grid md:grid-cols-2 gap-6 transition-opacity ${loading ? 'opacity-50' : ''}`}>
            <div>
              <h3 className="text-xs text-slate-300 mb-2">Where it looked</h3>
              <img src={data.overlay_image_url} alt={`Occlusion map over ${data.base_channel}`} className="w-full aspect-square rounded border border-line [image-rendering:auto]" />
              <div className="flex items-center justify-between text-xs text-slate-300 mt-2">
                <span className="flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-sm bg-[#ff463c]" />Raises the estimate</span>
                <span className="flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-sm bg-[#3c82ff]" />Lowers it</span>
              </div>
              <div className="grid grid-cols-4 gap-1.5 mt-3">
                {SENSORS.map((s, i) => (
                  <button
                    key={s.code}
                    onClick={() => setBase(i)}
                    aria-pressed={base === i}
                    className={`py-1 text-xs rounded border ${base === i ? 'bg-[#15233c] text-cyan-300 border-[#274270]' : 'bg-well text-slate-400 border-line hover:text-slate-200'}`}
                  >
                    {s.code}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <h3 className="text-xs text-slate-300 mb-3">Effect of each sensor, in knots</h3>
                <div className="space-y-3">
                  {data.sensors.map((s) => (
                    <div key={s.code}>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-slate-200">{SENSORS.find((x) => x.code === s.code)?.name}</span>
                        <span className="tabular-nums text-slate-200">{s.observed ? `${signed(s.effect_kt, 1)} kt` : 'not observed'}</span>
                      </div>
                      <div className="relative h-2 bg-well rounded">
                        <span className="absolute left-1/2 -top-0.5 h-3 w-px bg-slate-500" />
                        <span
                          className="absolute h-full rounded"
                          style={{
                            backgroundColor: s.effect_kt >= 0 ? '#ff463c' : '#3c82ff',
                            width: `${(Math.abs(s.effect_kt) / limit) * 50}%`,
                            left: s.effect_kt >= 0 ? '50%' : undefined,
                            right: s.effect_kt < 0 ? '50%' : undefined
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <p className="text-sm text-slate-200">
                Hiding the most influential patch, about {data.peak_distance_km} km from the centre, changes the estimate by{' '}
                {Math.abs(data.peak_effect_kt)} kt.
              </p>
              <p className="text-xs text-slate-400">{data.methodology} {data.disclaimer}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
