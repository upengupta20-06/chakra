import React, { useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { CycloneDetail } from '../../types';
import { fmtDay, fmtFull, fmtTime } from '../../lib/format';
import { gradeOf } from '../../lib/chart';
import { useSettings } from '../../lib/settings';
import { StormGlyph } from '../layout/StormGlyph';

/** The storm's life as a row of cards, one per fix. The chosen moment glows. */
export const FixStrip: React.FC<{ storm: CycloneDetail; onSeek: (time: string) => void }> = ({ storm, onSeek }) => {
  const { settings, wind } = useSettings();
  const row = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  useEffect(() => {
    const el = row.current;
    const card = el?.children[storm.fix_index] as HTMLElement | undefined;
    if (!el || !card) return;
    el.scrollTo({ left: card.offsetLeft - el.clientWidth / 2 + card.clientWidth / 2, behavior: first.current ? 'auto' : 'smooth' });
    first.current = false;
  }, [storm.cyclone_id, storm.fix_index]);
  const page = (dir: number) => row.current?.scrollBy({ left: dir * row.current.clientWidth * 0.8, behavior: 'smooth' });
  const arrow = 'absolute top-1/2 -translate-y-1/2 z-10 grid place-items-center w-9 h-9 rounded-full border border-white/10 bg-[#1b2632]/90 text-ink hover:border-gold/60 transition-colors';

  return (
    <div className="relative">
      <button className={`${arrow} -left-2 sm:-left-5`} onClick={() => page(-1)} aria-label="Earlier fixes"><ChevronLeft className="w-[18px] h-[18px]" /></button>
      <div ref={row} className="flex gap-3 overflow-x-auto py-1 px-px [scrollbar-width:none] [mask-image:linear-gradient(90deg,transparent,#000_28px,#000_calc(100%-28px),transparent)]">
        {storm.history.map((h, i) => {
          const on = i === storm.fix_index;
          const g = gradeOf(h.vmax);
          return (
            <button
              key={h.time} onClick={() => onSeek(h.time)} aria-pressed={on} aria-label={`${fmtFull(h.time)}, ${g.label}, ${h.vmax} knots`}
              className={`shrink-0 w-[152px] rounded-xl border p-3.5 text-left font-serif backdrop-blur-md transition ${
                on ? 'border-gold shadow-glow bg-gradient-to-br from-[#3a2f1e]/85 to-[#0b1622]/85' : 'border-line bg-[#061421]/70 hover:border-white/25'
              }`}
            >
              <span className="flex items-start gap-2.5">
                <StormGlyph kt={h.vmax} className="w-8 h-8 shrink-0" />
                <span className="leading-tight min-w-0"><span className="block text-[15px]">{fmtDay(h.time)}</span><span className="block text-[13px] text-mute whitespace-nowrap">{fmtTime(h.time)}</span></span>
              </span>
              <span className="flex items-baseline gap-2 mt-3 pl-[42px] tabular-nums"><span className="text-[21px] leading-none">{wind(h.vmax)}</span><span className="text-[13px] text-mute">{settings.wind}</span></span>
            </button>
          );
        })}
      </div>
      <button className={`${arrow} -right-2 sm:-right-5`} onClick={() => page(1)} aria-label="Later fixes"><ChevronRight className="w-[18px] h-[18px]" /></button>
    </div>
  );
};
