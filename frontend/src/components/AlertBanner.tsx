import React from 'react';
import { AlertTriangle, Wind, Zap } from 'lucide-react';
import { Alert } from '../types';
import { fmtFull } from '../lib/format';
import { Panel } from './Panel';

const ICON: Record<string, React.ReactNode> = {
  RAPID_INTENSIFICATION: <Zap className="w-3.5 h-3.5 text-red-400" />,
  MAJOR_CYCLONE: <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />,
  LARGE_WIND_FIELD: <Wind className="w-3.5 h-3.5 text-sky-300" />
};

interface AlertBannerProps {
  alerts: Alert[];
  onOpen: (id: string, at: string) => void;
}

export const AlertBanner: React.FC<AlertBannerProps> = ({ alerts, onOpen }) => (
  <Panel title={`Threshold crossings (${alerts.length})`} subtitle="When each archived storm first met a warning criterion. Open one to replay that moment.">
    <ul className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-56 overflow-y-auto pr-1">
      {alerts.map((a) => (
        <li key={a.alert_id}>
          <button onClick={() => onOpen(a.cyclone_id, a.timestamp)} className="w-full h-full text-left bg-well border border-line hover:border-[#2f436b] rounded p-2.5">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
              {ICON[a.type]} {a.title}: {a.name ?? a.cyclone_id}
            </span>
            <span className="block text-xs text-slate-300 mt-1">{a.reason}</span>
            <span className="block text-xs text-slate-400 mt-0.5 tabular-nums">{fmtFull(a.timestamp)}</span>
          </button>
        </li>
      ))}
    </ul>
  </Panel>
);
