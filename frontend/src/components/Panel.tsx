import React from 'react';

interface PanelProps {
  title: string;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}

/** The one card used across the app. Restyle panels here, not at the call sites. */
export const Panel: React.FC<PanelProps> = ({ title, subtitle, icon, action, className = '', children }) => (
  <section className={`bg-panel border border-line rounded-lg p-4 ${className}`}>
    <header className="flex flex-wrap items-start justify-between gap-2 mb-3">
      <div className="flex items-start gap-2 min-w-0">
        {icon && <span className="text-cyan-400 mt-0.5 shrink-0">{icon}</span>}
        <div>
          <h2 className="text-sm font-semibold text-slate-100">{title}</h2>
          {subtitle && <p className="text-xs text-slate-400 mt-0.5">{subtitle}</p>}
        </div>
      </div>
      {action}
    </header>
    {children}
  </section>
);

export const Stat: React.FC<{ label: string; value: React.ReactNode; unit?: string; note?: React.ReactNode; color?: string }> = ({
  label, value, unit, note, color
}) => (
  <div className="bg-well border border-line rounded p-3 min-w-0">
    <div className="text-xs text-slate-400">{label}</div>
    <div className="text-xl font-semibold text-slate-100 mt-0.5 tabular-nums" style={color ? { color } : undefined}>
      {value}
      {unit && <span className="text-xs font-normal text-slate-400 ml-1">{unit}</span>}
    </div>
    {note && <div className="text-xs text-slate-400 mt-0.5">{note}</div>}
  </div>
);

export const Loading: React.FC<{ label?: string; className?: string }> = ({ label = 'Loading', className = 'h-56' }) => (
  <div className={`flex items-center justify-center gap-2 text-xs text-slate-400 ${className}`} role="status">
    <span className="w-4 h-4 border-2 border-cyan-500 border-t-transparent rounded-full animate-spin" />
    {label}
  </div>
);

export const Problem: React.FC<{ message: string; className?: string }> = ({ message, className = 'h-56' }) => (
  <div className={`flex items-center justify-center text-center text-sm text-slate-400 px-6 ${className}`} role="alert">
    {message}
  </div>
);

export const Key: React.FC<{ color: string; label: string; kind?: 'line' | 'dot' | 'band' }> = ({ color, label, kind = 'line' }) => (
  <span className="inline-flex items-center gap-1.5 text-xs text-slate-300">
    <span
      style={{ backgroundColor: color, opacity: kind === 'band' ? 0.3 : 1 }}
      className={kind === 'dot' ? 'w-2 h-2 rounded-full' : kind === 'band' ? 'w-3.5 h-2.5 rounded-sm' : 'w-3.5 h-0.5'}
    />
    {label}
  </span>
);
