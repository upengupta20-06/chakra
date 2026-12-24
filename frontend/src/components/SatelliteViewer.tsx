import React, { useEffect, useState } from 'react';
import { Pause, Play, Satellite } from 'lucide-react';
import { SatelliteFrame } from '../types';
import { SENSORS, SensorCode, fmtDayHour } from '../lib/format';
import { Loading, Panel, Problem } from './Panel';

const ABOUT: Record<SensorCode, { text: string; unit: string; ramp: string }> = {
  IR1: { text: 'Cloud-top temperature. The colder the top, the deeper the storm cloud.', unit: 'K', ramp: '300 K dark, 188 K white' },
  WV: { text: 'Moisture in the upper troposphere. Brown is dry air, which weakens storms it reaches.', unit: 'K', ramp: '265 K brown, 195 K white' },
  VIS: { text: 'Reflected sunlight. Shows cloud texture and low-level swirls, but only by day.', unit: '', ramp: '0 black, 0.9 white' },
  PMW: { text: 'Rain rate from microwave sensors, which see through the cirrus canopy to the rain bands and eyewall.', unit: 'mm/h', ramp: '0 dark, 30 mm/h white' }
};

interface SatelliteViewerProps {
  frames: SatelliteFrame[];
  isLoading?: boolean;
  error?: string | null;
}

export const SatelliteViewer: React.FC<SatelliteViewerProps> = ({ frames, isLoading = false, error }) => {
  const [sensor, setSensor] = useState<SensorCode>('IR1');
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);

  useEffect(() => setIndex(Math.max(0, frames.length - 1)), [frames]);
  useEffect(() => {
    if (!playing || frames.length < 2) return;
    const t = window.setInterval(() => setIndex((i) => (i + 1) % frames.length), 700);
    return () => window.clearInterval(t);
  }, [playing, frames.length]);

  const frame = frames[Math.min(index, frames.length - 1)];
  const main = frame?.channels[sensor];
  const about = ABOUT[sensor];

  return (
    <Panel title="What the model sees" subtitle="Four sensors over the last 18 hours, 900 km across, north up" icon={<Satellite className="w-4 h-4" />}>
      {error ? (
        <Problem message={error} className="h-80" />
      ) : isLoading ? (
        <Loading className="h-80" />
      ) : !frame || !main ? (
        <Problem message="No imagery at this time." className="h-80" />
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_180px] gap-3">
            <div className="relative aspect-square rounded overflow-hidden border border-line bg-black">
              <img src={main.image_url} alt={`${main.name}, ${frame.timestep_label}`} className="w-full h-full" />
              {!main.has_data && (
                <div className="absolute inset-0 flex items-center justify-center text-sm text-slate-300">
                  {sensor === 'VIS' ? 'Night: no visible light' : 'No data'}
                </div>
              )}
              <div className="absolute top-2 left-2 px-2 py-0.5 rounded bg-black/70 text-xs text-slate-100 tabular-nums">
                {fmtDayHour(frame.time)} UTC
              </div>
            </div>
            <div className="grid grid-cols-4 sm:grid-cols-2 gap-2 content-start">
              {SENSORS.map((s) => (
                <button key={s.code} onClick={() => setSensor(s.code)} aria-pressed={sensor === s.code} className="text-left">
                  <img src={frame.channels[s.code].image_url} alt="" className={`w-full aspect-square rounded border-2 ${sensor === s.code ? 'border-cyan-400' : 'border-line hover:border-slate-500'}`} />
                  <span className="block text-xs text-slate-300 mt-1">{s.name}</span>
                </button>
              ))}
              <div className="col-span-4 sm:col-span-2 text-xs text-slate-300 leading-relaxed">
                <p>{about.text}</p>
                <p className="text-slate-400 mt-1">
                  {main.has_data ? `Here ${main.min} to ${main.max} ${about.unit}. ` : ''}Scale: {about.ramp}.
                </p>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 mt-3">
            <button
              onClick={() => setPlaying(!playing)}
              disabled={frames.length < 2}
              aria-label={playing ? 'Pause loop' : 'Play loop'}
              className="p-1.5 rounded border border-line bg-well text-slate-300 hover:text-white disabled:opacity-40"
            >
              {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            </button>
            {frames.map((f, i) => (
              <button
                key={f.time}
                onClick={() => { setIndex(i); setPlaying(false); }}
                aria-pressed={i === index}
                className={`px-2.5 py-1 rounded text-xs border ${i === index ? 'bg-[#15233c] text-cyan-300 border-[#274270]' : 'bg-well text-slate-400 border-line hover:text-slate-200'}`}
              >
                {f.timestep_label === 'CURRENT' ? 'Now' : f.timestep_label.replace('T-', '−')}
              </button>
            ))}
            {frames.length < 4 && <span className="text-xs text-slate-400">Earlier frames do not exist: the storm had just formed.</span>}
          </div>
        </>
      )}
    </Panel>
  );
};
