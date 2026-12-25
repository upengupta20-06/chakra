import React from 'react';
import { gradeOf } from '../../lib/chart';

const ARMS = 'M16 7.5A8.5 8.5 0 0 0 7.5 16c0 5.6 4 10.4 10 11.4M16 24.5a8.5 8.5 0 0 0 8.5-8.5c0-5.6-4-10.4-10-11.4';

/** The chart symbols forecasters use: a ring for a depression, an open swirl for a storm, a filled one for a hurricane. */
export const StormGlyph: React.FC<{ kt?: number; className?: string; color?: string; spin?: boolean }> = ({ kt = 100, className = 'w-7 h-7', color, spin }) => {
  const c = color ?? gradeOf(kt).color;
  return (
    <svg viewBox="0 0 32 32" className={`${className} ${spin ? 'animate-storm' : ''}`} fill="none" stroke={c} strokeWidth="2.1" strokeLinecap="round" aria-hidden>
      <circle cx="16" cy="16" r={kt < 34 ? 6.5 : 4.6} fill={kt >= 64 ? c : 'none'} fillOpacity={kt >= 96 ? 1 : 0.45} />
      {kt >= 34 && <path d={ARMS} />}
    </svg>
  );
};
