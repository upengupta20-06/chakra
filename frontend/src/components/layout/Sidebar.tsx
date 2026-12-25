import React from 'react';
import {
  FileText, History, LayoutDashboard, PanelLeftClose, PanelLeftOpen, Radar, Route, ScanSearch, Settings as Cog, Tornado, X
} from 'lucide-react';
import { useSettings } from '../../lib/settings';

export const PAGES = {
  overview: { label: 'Overview', icon: LayoutDashboard },
  live: { label: 'Live Monitoring', icon: Radar },
  detection: { label: 'Cyclone Detection', icon: ScanSearch },
  identification: { label: 'Cyclone Identification', icon: Tornado },
  history: { label: 'Historical Analysis', icon: History },
  tracking: { label: 'Prediction & Tracking', icon: Route },
  reports: { label: 'Reports', icon: FileText },
  settings: { label: 'Settings', icon: Cog }
} as const;
export type Page = keyof typeof PAGES;

export const Logo: React.FC<{ className?: string }> = ({ className = 'w-9 h-9' }) => (
  <span className={`grid place-items-center rounded-lg bg-night shrink-0 ${className}`}>
    <svg viewBox="0 0 32 32" className="w-[78%] h-[78%] text-cyan" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
      <circle cx="16" cy="16" r="3.2" />
      <path d="M16 8.5a7.5 7.5 0 0 0-7.5 7.5c0 5 3.6 9.4 9 10.5M16 23.5a7.5 7.5 0 0 0 7.5-7.5c0-5-3.6-9.4-9-10.5" />
    </svg>
  </span>
);

interface SidebarProps {
  page: Page;
  onGo: (page: Page) => void;
  open: boolean;
  onClose: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ page, onGo, open, onClose }) => {
  const { settings, set } = useSettings();
  const slim = settings.compactSidebar;
  const item = (key: Page) => {
    const { label, icon: Icon } = PAGES[key];
    const on = key === page;
    return (
      <button
        key={key}
        onClick={() => { onGo(key); onClose(); }}
        aria-current={on ? 'page' : undefined}
        title={slim ? label : undefined}
        className={`group relative w-full flex items-center gap-3 rounded-md px-3 py-2.5 text-[15px] transition-colors ${
          on ? 'bg-night text-white font-medium shadow-[0_10px_22px_-12px_rgba(16,27,37,.8)]' : 'text-[#475964] hover:bg-[#dfe8e9] hover:text-night'
        }`}
      >
        {on && <span className="absolute -left-3 top-2 bottom-2 w-1 rounded-r bg-cyan" />}
        <Icon className={`w-[18px] h-[18px] shrink-0 transition-transform duration-200 group-hover:scale-110 ${on ? 'text-cyan' : ''}`} strokeWidth={1.9} />
        <span className={`truncate ${slim ? 'lg:hidden' : ''}`}>{label}</span>
      </button>
    );
  };

  return (
    <>
      <div className={`no-print fixed inset-0 z-[900] bg-black/60 transition-opacity lg:hidden ${open ? 'opacity-100' : 'pointer-events-none opacity-0'}`} onClick={onClose} />
      <aside
        className={`no-print fixed lg:sticky top-0 z-[901] lg:z-30 h-[100dvh] shrink-0 bg-side text-night flex flex-col px-3 py-4 transition-[transform,width] duration-300 w-64 ${
          slim ? 'lg:w-[72px]' : 'lg:w-[232px]'
        } ${open ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
      >
        <div className="flex items-center gap-2.5 px-1.5 mb-6">
          <Logo />
          <span className={`font-semibold text-lg text-night tracking-wide whitespace-nowrap ${slim ? 'lg:hidden' : ''}`}>CYCLONE AI</span>
          <button className="ml-auto lg:hidden p-1.5 text-[#475964]" onClick={onClose} aria-label="Close menu"><X className="w-5 h-5" /></button>
        </div>
        <nav className="space-y-1 flex-1 overflow-y-auto overflow-x-hidden -mx-3 px-3" aria-label="Main">
          {(Object.keys(PAGES) as Page[]).map(item)}
        </nav>
        <button
          onClick={() => set({ compactSidebar: !slim })}
          className="hidden lg:flex items-center gap-3 rounded-md px-3 py-2 text-sm text-[#566872] hover:bg-[#dfe8e9]"
          aria-label={slim ? 'Widen sidebar' : 'Narrow sidebar'}
        >
          {slim ? <PanelLeftOpen className="w-[18px] h-[18px]" /> : <><PanelLeftClose className="w-[18px] h-[18px]" /> Collapse</>}
        </button>
      </aside>
    </>
  );
};
