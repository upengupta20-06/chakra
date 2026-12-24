import React, { useEffect, useRef, useState } from 'react';
import { CycloneDetail } from '../types';
import { fmtFull } from '../lib/format';
import { Pause, Play, SkipBack, SkipForward } from 'lucide-react';

interface ReplayBarProps {
  storm: CycloneDetail;
  onSeek: (time: string) => void;
}

/** Moves the whole page through the storm's life. Everything shown uses only data up to this time. */
export const ReplayBar: React.FC<ReplayBarProps> = ({ storm, onSeek }) => {
  const { history, fix_index: committed } = storm;
  const [index, setIndex] = useState(committed);
  const [playing, setPlaying] = useState(false);
  const timer = useRef<number>();

  useEffect(() => setIndex(committed), [committed, storm.cyclone_id]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  // Dragging moves the handle at once and asks the API only when it settles
  const seek = (i: number, delay = 200) => {
    const next = Math.max(0, Math.min(history.length - 1, i));
    setIndex(next);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => onSeek(history[next].time), delay);
  };

  // Advance once the previous step has loaded, so playback never outruns the data
  useEffect(() => {
    if (!playing) return;
    if (committed >= history.length - 1) {
      setPlaying(false);
      return;
    }
    const t = window.setTimeout(() => onSeek(history[committed + 1].time), 900);
    return () => window.clearTimeout(t);
  }, [playing, committed, history, onSeek]);

  const firstRi = history.findIndex((h) => h.is_ri);
  const peak = history.findIndex((h) => h.time === storm.peak_time);
  const max = Math.max(...history.map((h) => h.vmax));
  const btn = 'p-1.5 rounded border border-line bg-well text-slate-300 hover:text-white disabled:opacity-40';

  return (
    <div className="bg-panel border border-line rounded-lg px-4 py-3 flex flex-wrap items-center gap-x-4 gap-y-2">
      <div className="flex items-center gap-1">
        <button className={btn} onClick={() => seek(index - 1, 0)} disabled={index === 0} aria-label="Previous fix">
          <SkipBack className="w-3.5 h-3.5" />
        </button>
        <button className={btn} onClick={() => setPlaying(!playing)} aria-label={playing ? 'Pause replay' : 'Play replay'}>
          {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
        </button>
        <button className={btn} onClick={() => seek(index + 1, 0)} disabled={index === history.length - 1} aria-label="Next fix">
          <SkipForward className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex-1 min-w-[220px]">
        <div className="flex items-end gap-px h-6" aria-hidden>
          {history.map((h, i) => (
            <span
              key={h.time}
              className="flex-1 rounded-t-sm"
              style={{ height: `${(h.vmax / max) * 100}%`, backgroundColor: i === index ? '#e8edf5' : h.is_ri ? '#eb6263' : '#2b3b5c' }}
            />
          ))}
        </div>
        <input
          type="range"
          min={0}
          max={history.length - 1}
          value={index}
          onChange={(e) => seek(Number(e.target.value))}
          className="w-full accent-cyan-500 block"
          aria-label="Replay time"
          aria-valuetext={fmtFull(history[index].time)}
        />
      </div>

      <div className="text-xs tabular-nums w-44">
        <div className="text-slate-100 font-semibold">{fmtFull(history[index].time)}</div>
        <div className="text-slate-400">Fix {index + 1} of {history.length}</div>
      </div>

      <div className="flex gap-1.5 text-xs">
        {firstRi >= 0 && (
          <button className="px-2 py-1 rounded border border-line bg-well text-slate-300 hover:text-white" onClick={() => seek(Math.max(0, firstRi - 4), 0)}>
            24 h before RI
          </button>
        )}
        <button className="px-2 py-1 rounded border border-line bg-well text-slate-300 hover:text-white" onClick={() => seek(peak, 0)}>
          Peak
        </button>
      </div>
    </div>
  );
};
