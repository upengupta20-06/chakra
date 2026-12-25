import React from 'react';

/** Hurricane Melissa at sunrise, fading into the page like a horizon. */
export const Scene: React.FC<{ tall: boolean }> = ({ tall }) => (
  <div className={`no-print absolute inset-x-0 top-0 overflow-hidden pointer-events-none transition-[height] duration-700 ${tall ? 'h-[620px] lg:h-[560px]' : 'h-[400px]'}`} aria-hidden>
    <img
      src="/scenes/melissa-sunrise.jpg" alt="" className={`absolute right-0 top-0 h-full object-cover object-[100%_40%] transition-opacity duration-700 w-full lg:w-[66%] ${tall ? 'opacity-90' : 'opacity-60'}`}
    />
    <div className="absolute inset-0" style={{ background: 'linear-gradient(90deg, #000911 0%, #000911 34%, rgba(0,9,17,.78) 50%, rgba(0,9,17,.2) 74%, rgba(0,9,17,.02) 100%)' }} />
    <div className="absolute inset-0 lg:hidden bg-night/55" />
    <div className="absolute inset-0" style={{ background: 'linear-gradient(180deg, rgba(0,9,17,.5) 0%, rgba(0,9,17,0) 24%, rgba(0,9,17,.1) 48%, rgba(0,9,17,.82) 82%, #000911 100%)' }} />
  </div>
);
