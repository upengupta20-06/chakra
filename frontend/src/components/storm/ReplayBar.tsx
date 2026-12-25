import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import { CycloneDetail } from '../../types';
import { fmtFull } from '../../lib/format';
import { gradeOf } from '../../lib/chart';

interface ReplayBarProps {
  storm: CycloneDetail;
  onSeek: (time: string) => void;
  busy?: boolean;
  className?: string;
}

/** Moves the page through the storm's life. Everything shown uses only data up to this time. */
export const ReplayBar: React.FC<ReplayBarProps> = ({ storm, onSeek, busy, className = '' }) => {
  const { history, fix_index: committed } = storm;
  const [index, setIndex] = useState(committed);
  const [playing, setPlaying] = useState(false);
  const timer = useRef<number>();

  useEffect(() => setIndex(committed), [committed, storm.cyclone_id]);
  useEffect(() => setPlaying(false), [storm.cyclone_id]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  // Dragging moves the handle at once and asks the server only when it settles
  const seek = (i: number, delay = 160) => {
    const next = Math.max(0, Math.min(history.length - 1, i));
    setIndex(next);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => onSeek(history[next].time), delay);
  };

  // Advance once the previous step has loaded, so playback never outruns the data
  useEffect(() => {
    if (!playing || busy) return;
    if (committed >= history.length - 1) {
      setPlaying(false);
      return;
    }
    const t = window.setTimeout(() => onSeek(history[committed + 1].time), 850);
    return () => window.clearTimeout(t);
  }, [playing, busy, committed, history, onSeek]);

  const toggle = () => {
    if (!playing && committed >= history.length - 1) seek(0, 0);
    setPlaying(!playing);
  };
  const peak = history.findIndex((h) => h.time === storm.peak_time);
  const max = Math.max(...history.map((h) => h.vmax));
  const btn = 'grid place-items-center rounded-md text-soft hover:text-ink hover:bg-white/10 disabled:opacity-35 w-8 h-8';

  return (
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 ${className}`}>
      <div className="flex items-center">
        <button className={btn} onClick={() => seek(index - 1, 0)} disabled={index === 0} aria-label="Previous fix"><SkipBack className="w-4 h-4" /></button>
        <button className="grid place-items-center w-9 h-9 rounded-full bg-cyan text-[#06201f] hover:brightness-110 mx-0.5" onClick={toggle} aria-label={playing ? 'Pause replay' : 'Play replay'}>
          {playing ? <Pause className="w-4 h-4" fill="currentColor" /> : <Play className="w-4 h-4 translate-x-px" fill="currentColor" />}
        </button>
        <button className={btn} onClick={() => seek(index + 1, 0)} disabled={index === history.length - 1} aria-label="Next fix"><SkipForward className="w-4 h-4" /></button>
      </div>
      <div className="flex-1 min-w-[160px]">
        <div className="flex items-end gap-px h-6" aria-hidden>
          {history.map((h, i) => (
            <span key={h.time} className="flex-1 rounded-t-[1px]" style={{ height: `${Math.max(8, (h.vmax / max) * 100)}%`, backgroundColor: gradeOf(h.vmax).color, opacity: i === index ? 1 : i < index ? 0.62 : 0.24 }} />
          ))}
        </div>
        <input
          type="range" min={0} max={history.length - 1} value={index} onChange={(e) => seek(Number(e.target.value))}
          className="w-full block h-3" aria-label="Replay time" aria-valuetext={fmtFull(history[index].time)}
        />
      </div>
      <div className="text-sm tabular-nums whitespace-nowrap">
        <div className="font-semibold">{fmtFull(history[index].time)}</div>
        <div className="text-mute flex justify-between gap-3">
          <span>Fix {index + 1} of {history.length}</span>
          <button className="text-cyan hover:underline" onClick={() => seek(peak, 0)}>Go to peak</button>
        </div>
      </div>
    </div>
  );
};
