import React from 'react';
import { FileText, History, Home, PanelLeftClose, PanelLeftOpen, Radar, Route, ScanSearch, Settings as Cog, Tornado, X } from 'lucide-react';
import { useSettings } from '../../lib/settings';
import { StormGlyph } from './StormGlyph';

export const PAGES = {
  overview: { label: 'Overview', icon: Home },
  live: { label: 'Live Monitoring', icon: Radar },
  detection: { label: 'Cyclone Detection', icon: ScanSearch },
  identification: { label: 'Cyclone Identification', icon: Tornado },
  history: { label: 'Historical Analysis', icon: History },
  tracking: { label: 'Prediction & Tracking', icon: Route },
  reports: { label: 'Reports', icon: FileText },
  settings: { label: 'Settings', icon: Cog }
} as const;
export type Page = keyof typeof PAGES;

/** Isobars tightening around a centre, drawn as fine gold lines. */
const Isobars = () => (
  <svg viewBox="0 0 200 92" className="w-full" fill="none" stroke="url(#iso)" strokeWidth="0.8" aria-hidden>
    <defs>
      <linearGradient id="iso" x1="0" x2="1"><stop offset="0" stopColor="#E9B567" stopOpacity="0.05" /><stop offset="0.55" stopColor="#E9B567" stopOpacity="0.85" /><stop offset="1" stopColor="#E9B567" stopOpacity="0.08" /></linearGradient>
    </defs>
    {[6, 12, 19, 27, 36, 46, 58, 72, 88].map((r, i) => (
      <path key={r} d={`M${108 - r * 1.15} ${70 + i} C${108 - r * 1.1} ${70 - r * 0.86}, ${108 + r * 0.95} ${66 - r * 0.8}, ${108 + r} ${70 + i * 1.4}`} />
    ))}
    <path d="M4 82 C50 74 80 86 116 80 S180 78 198 82" /><path d="M20 88 C70 82 110 91 188 86" />
  </svg>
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
  const hide = slim ? 'lg:hidden' : '';

  return (
    <>
      <div className={`no-print fixed inset-0 z-[900] bg-black/70 transition-opacity lg:hidden ${open ? 'opacity-100' : 'pointer-events-none opacity-0'}`} onClick={onClose} />
      <aside
        className={`no-print fixed lg:sticky top-0 z-[901] lg:z-30 h-[100dvh] shrink-0 flex flex-col border-r border-line bg-[#010b15] transition-[transform,width] duration-300 w-64 ${
          slim ? 'lg:w-[76px]' : 'lg:w-[250px]'
        } ${open ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
      >
        <button onClick={() => { onGo('overview'); onClose(); }} className="pt-8 pb-7 flex flex-col items-center text-center">
          <StormGlyph kt={50} color="#E9B567" spin className="w-9 h-9" />
          <span className={`font-serif text-[19px] tracking-[0.2em] mt-3 pl-[0.2em] ${hide}`}>CYCLONE AI</span>
          <span className={`font-serif text-[10px] uppercase tracking-[0.26em] pl-[0.26em] text-mute mt-1.5 ${hide}`}>Storms revealed</span>
        </button>
        <button className="absolute right-3 top-3 lg:hidden p-2 text-mute" onClick={onClose} aria-label="Close menu"><X className="w-5 h-5" /></button>

        <nav className="px-3.5 space-y-1 overflow-y-auto overflow-x-hidden" aria-label="Main">
          {(Object.keys(PAGES) as Page[]).map((key) => {
            const { label, icon: Icon } = PAGES[key];
            const on = key === page;
            return (
              <button
                key={key} onClick={() => { onGo(key); onClose(); }} aria-current={on ? 'page' : undefined} title={slim ? label : undefined}
                className={`group w-full flex items-center gap-3 rounded-[10px] px-3 py-2.5 font-serif text-[15px] text-left transition-colors ${
                  on ? 'bg-gradient-to-r from-gold/[0.17] to-gold/[0.07] text-ink' : 'text-soft hover:text-ink hover:bg-white/[0.04]'
                } ${slim ? 'lg:justify-center' : ''}`}
              >
                <Icon className={`w-[18px] h-[18px] shrink-0 transition-transform duration-200 group-hover:scale-110 ${on ? 'text-gold' : ''}`} strokeWidth={1.6} fill={on && key === 'overview' ? 'currentColor' : 'none'} />
                <span className={`truncate ${hide}`}>{label}</span>
              </button>
            );
          })}
        </nav>

        <div className={`mt-auto px-6 pb-3 hidden [@media(min-height:780px)]:block ${hide}`}>
          <p className="font-serif italic text-[14px] leading-relaxed text-soft">Different storms.<br />Same restless<br />ocean.</p>
          <span className="eyebrow mt-3 !gap-0" aria-hidden />
          <div className="mt-3 -mx-3"><Isobars /></div>
        </div>
        <button
          onClick={() => set({ compactSidebar: !slim })} aria-label={slim ? 'Widen sidebar' : 'Narrow sidebar'}
          className={`hidden lg:flex items-center gap-2.5 mx-3.5 mb-4 rounded-[10px] px-3 py-2 text-sm text-mute hover:text-ink [@media(max-height:779px)]:mt-auto ${slim ? 'justify-center mt-auto' : ''}`}
        >
          {slim ? <PanelLeftOpen className="w-[18px] h-[18px]" strokeWidth={1.6} /> : <><PanelLeftClose className="w-[18px] h-[18px]" strokeWidth={1.6} /> Collapse</>}
        </button>
      </aside>
    </>
  );
};
