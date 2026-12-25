import React from 'react';
import { RegionAlert } from '../../types';
import { LEVELS } from '../../lib/chart';
import { fmtDayHour, zoneLabel } from '../../lib/format';
import { useSettings } from '../../lib/settings';

const NAMES = { GREEN: 'Green', YELLOW: 'Yellow', ORANGE: 'Orange', RED: 'Red' };

const Lamp: React.FC<{ level: RegionAlert['level'] }> = ({ level }) => {
  const { color } = LEVELS[level];
  return (
    <span className="relative w-3 h-3 shrink-0" aria-hidden>
      <span className="absolute inset-0 rounded-full" style={{ backgroundColor: color, boxShadow: `0 0 10px ${color}` }} />
      {level === 'RED' && <span className="absolute inset-0 rounded-full animate-ping2" style={{ backgroundColor: color }} />}
    </span>
  );
};

interface AlertPanelProps {
  alerts: RegionAlert[];
  onOpen?: (a: RegionAlert) => void;
  canOpen?: (a: RegionAlert) => boolean;
  compact?: boolean;
}

/** One row per monitored region, worst first. Levels follow fixed wind thresholds. */
export const AlertPanel: React.FC<AlertPanelProps> = ({ alerts, onOpen, canOpen, compact }) => {
  const { settings, wind } = useSettings();
  return (
    <ul className={compact ? 'space-y-1.5' : 'grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3'}>
      {alerts.map((a) => {
        const { color } = LEVELS[a.level];
        const quiet = a.level === 'GREEN';
        const clickable = !!onOpen && !!canOpen?.(a);
        const body = (
          <>
            <div className="flex items-center gap-2.5">
              <Lamp level={a.level} />
              <span className="font-medium text-ink flex-1 min-w-0 truncate">{a.region}</span>
              <span className="text-sm font-semibold whitespace-nowrap" style={{ color }}>{compact ? NAMES[a.level] : a.title}</span>
            </div>
            {(!compact || !quiet) && (
              <div className="pl-[22px] mt-1 text-sm text-mute">
                {quiet ? (
                  <p>No cyclone in this region</p>
                ) : (
                  <p className="text-soft">
                    {a.label}: {a.intensity?.toLowerCase()}, {wind(a.vmax ?? 0)} {settings.wind}
                    {a.systems > 1 ? ` (${a.systems} systems)` : ''}
                  </p>
                )}
                {!compact && <p className="tabular-nums">{fmtDayHour(a.time)} {zoneLabel()}. {a.recommended}.</p>}
              </div>
            )}
          </>
        );
        const cls = `w-full text-left rounded-md border px-3 ${compact ? 'py-2' : 'py-3'} ${quiet ? 'border-line bg-well' : ''}`;
        const style = quiet ? undefined : { borderColor: `${color}55`, background: `linear-gradient(100deg, ${color}26, ${color}0a)` };
        return (
          <li key={a.basin}>
            {clickable ? (
              <button className={`${cls} hover:brightness-125 transition`} style={style} onClick={() => onOpen!(a)}>{body}</button>
            ) : (
              <div className={cls} style={style}>{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
};
