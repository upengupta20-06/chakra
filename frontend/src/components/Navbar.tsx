import React from 'react';

export const TABS = {
  dashboard: 'Storms',
  detail: 'Replay',
  explorer: 'Table',
  performance: 'Accuracy',
  research: 'How it works',
  windy: 'Weather now'
} as const;
export type NavTab = keyof typeof TABS;

interface NavbarProps {
  tab: NavTab;
  stormLabel?: string;
  onSelect: (tab: NavTab) => void;
}

/** A chakra: spiral bands around an eye. */
const Mark = () => (
  <svg viewBox="0 0 32 32" className="w-7 h-7 text-cyan-400" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
    <circle cx="16" cy="16" r="3.2" />
    <path d="M16 8.5a7.5 7.5 0 0 0-7.5 7.5c0 5 3.6 9.4 9 10.5" />
    <path d="M16 23.5a7.5 7.5 0 0 0 7.5-7.5c0-5-3.6-9.4-9-10.5" />
  </svg>
);

export const Navbar: React.FC<NavbarProps> = ({ tab, stormLabel, onSelect }) => (
  <header className="bg-panel border-b border-line sticky top-0 z-[500]">
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-wrap items-center gap-x-6 py-2">
      <button onClick={() => onSelect('dashboard')} className="flex items-center gap-2 py-1">
        <Mark />
        <span className="text-base font-semibold text-slate-100">Chakra</span>
      </button>
      <nav className="flex gap-1 overflow-x-auto" aria-label="Main">
        {(Object.keys(TABS) as NavTab[]).map((t) => (
          <button
            key={t}
            onClick={() => onSelect(t)}
            aria-current={tab === t ? 'page' : undefined}
            className={`whitespace-nowrap px-3 py-1.5 rounded text-sm ${tab === t ? 'bg-[#15233c] text-cyan-300' : 'text-slate-300 hover:text-white hover:bg-[#11192a]'}`}
          >
            {t === 'detail' && stormLabel ? `${TABS.detail}: ${stormLabel}` : TABS[t]}
          </button>
        ))}
      </nav>
    </div>
  </header>
);
