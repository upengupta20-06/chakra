import React from 'react';
import { ArrowDownRight, ArrowRight, ArrowUpRight, LucideIcon } from 'lucide-react';

interface KpiCardProps {
  icon: LucideIcon;
  label: string;
  value: React.ReactNode;
  unit?: string;
  note: string;
  trend?: { delta: number; text: string; rising?: 'bad' | 'good' } | null;
  color: string;
  loading?: boolean;
}

export const KpiCard: React.FC<KpiCardProps> = ({ icon: Icon, label, value, unit, note, trend, color, loading }) => {
  const Arrow = !trend || trend.delta === 0 ? ArrowRight : trend.delta > 0 ? ArrowUpRight : ArrowDownRight;
  const worse = trend && trend.delta !== 0 && trend.rising && (trend.rising === 'bad') === trend.delta > 0;
  return (
    <div className="glass relative overflow-hidden p-4 min-w-0">
      <span className="absolute -right-8 -top-10 w-28 h-28 rounded-full blur-2xl opacity-40" style={{ backgroundColor: color }} aria-hidden />
      <div className="relative flex items-start justify-between gap-2">
        <span className="text-sm text-soft leading-snug">{label}</span>
        <Icon className="w-[18px] h-[18px] shrink-0" style={{ color }} strokeWidth={1.9} />
      </div>
      <div className={`relative font-num text-[34px] leading-none font-semibold tabular-nums mt-2.5 transition-opacity ${loading ? 'opacity-40' : ''}`}>
        {value}
        {unit && <span className="font-sans text-base font-medium text-mute ml-1">{unit}</span>}
      </div>
      <div className="relative mt-2 text-sm text-mute leading-snug">
        {trend && (
          <span className="flex items-center gap-0.5 font-medium" style={{ color: worse ? '#FFB547' : trend.delta === 0 ? '#91A4AE' : '#20D6C5' }}>
            <Arrow className="w-3.5 h-3.5" />{trend.text}
          </span>
        )}
        {note}
      </div>
    </div>
  );
};
