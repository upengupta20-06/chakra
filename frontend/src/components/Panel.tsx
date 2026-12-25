import React from 'react';

interface PanelProps {
  title?: string;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}

/** The one glass card used across the portal. Restyle cards here, not at the call sites. */
export const Panel: React.FC<PanelProps> = ({ title, subtitle, icon, action, className = '', children }) => (
  <section className={`glass min-w-0 p-4 sm:p-5 ${className}`}>
    {title && (
      <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 mb-4">
        <div className="flex items-start gap-2.5 min-w-0">
          {icon && <span className="text-gold mt-0.5 shrink-0">{icon}</span>}
          <div>
            <h2 className="font-serif text-[17px] text-ink leading-snug">{title}</h2>
            {subtitle && <p className="text-sm text-mute mt-0.5">{subtitle}</p>}
          </div>
        </div>
        {action}
      </header>
    )}
    {children}
  </section>
);

interface StatProps {
  label: string;
  value: React.ReactNode;
  unit?: string;
  note?: React.ReactNode;
  color?: string;
}

export const Stat: React.FC<StatProps> = ({ label, value, unit, note, color }) => (
  <div className="bg-well border border-line rounded-md p-3 min-w-0">
    <div className="text-sm text-mute">{label}</div>
    <div className="font-num text-2xl text-ink mt-0.5 tabular-nums leading-tight" style={color ? { color } : undefined}>
      {value}
      {unit && <span className="font-sans text-sm font-normal text-mute ml-1">{unit}</span>}
    </div>
    {note && <div className="text-sm text-mute mt-0.5">{note}</div>}
  </div>
);

export const Loading: React.FC<{ label?: string; className?: string }> = ({ label = 'Loading', className = 'h-56' }) => (
  <div className={`flex flex-col items-center justify-center gap-3 text-sm text-mute ${className}`} role="status">
    <svg viewBox="0 0 32 32" className="w-8 h-8 text-gold animate-storm" style={{ animationDuration: '1.6s' }} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
      <circle cx="16" cy="16" r="3" />
      <path d="M16 8.5a7.5 7.5 0 0 0-7.5 7.5c0 5 3.6 9.4 9 10.5M16 23.5a7.5 7.5 0 0 0 7.5-7.5c0-5-3.6-9.4-9-10.5" />
    </svg>
    {label}
  </div>
);

export const Problem: React.FC<{ message: string; className?: string }> = ({ message, className = 'h-56' }) => (
  <div className={`flex items-center justify-center text-center text-sm text-soft px-6 ${className}`} role="alert">
    {message}
  </div>
);

export const Key: React.FC<{ color: string; label: string; kind?: 'line' | 'dash' | 'dot' | 'band' }> = ({ color, label, kind = 'line' }) => (
  <span className="inline-flex items-center gap-1.5 text-sm text-soft">
    {kind === 'dash' ? (
      <span className="w-4 border-t-2 border-dashed" style={{ borderColor: color }} />
    ) : (
      <span
        style={{ backgroundColor: color, opacity: kind === 'band' ? 0.35 : 1 }}
        className={kind === 'dot' ? 'w-2 h-2 rounded-full' : kind === 'band' ? 'w-4 h-2.5 rounded-sm' : 'w-4 h-0.5'}
      />
    )}
    {label}
  </span>
);

/** Says where a figure comes from. Replay is never dressed up as live. */
export const Source: React.FC<{ kind: 'live' | 'replay' | 'snapshot' | 'record'; text?: string }> = ({ kind, text }) => {
  const look = {
    live: ['#6FCF97', 'Live scan'], replay: ['#E9B567', 'Replay'], snapshot: ['#8DB8E8', 'Saved scan'], record: ['#93A0AF', 'Historical record']
  }[kind];
  return (
    <span className="inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-sm font-medium whitespace-nowrap" style={{ color: look[0], background: `linear-gradient(${look[0]}24, ${look[0]}24), rgba(6,20,33,.92)` }}>
      <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: look[0] }} />
      {text ?? look[1]}
    </span>
  );
};

/** Circular progress with the value in the middle. */
export const Ring: React.FC<{ value: number; color?: string; size?: number; children?: React.ReactNode; label: string }> = ({
  value, color = '#E9B567', size = 132, children, label
}) => {
  const r = 52;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90">
        <circle cx="60" cy="60" r={r} fill="none" stroke="rgba(160,190,204,0.13)" strokeWidth="8" />
        <circle
          cx="60" cy="60" r={r} fill="none" stroke={color} strokeWidth="8" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - Math.max(0.001, Math.min(1, value)))}
          style={{ transition: 'stroke-dashoffset .8s cubic-bezier(.2,.7,.3,1), stroke .4s', filter: `drop-shadow(0 0 6px ${color}66)` }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
};
