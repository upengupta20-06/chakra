import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Zone, setZone } from './format';

export type WindUnit = 'kt' | 'km/h' | 'mph' | 'm/s';

export interface Settings {
  name: string;
  wind: WindUnit;
  zone: Zone;
  animations: boolean;
  autoScan: boolean;
  compactSidebar: boolean;
}

const DEFAULTS: Settings = { name: 'Duty Analyst', wind: 'kt', zone: 'IST', animations: true, autoScan: false, compactSidebar: false };
const KEY = 'cyclone-ai.settings.v2';
const FACTOR: Record<WindUnit, number> = { kt: 1, 'km/h': 1.852, mph: 1.15078, 'm/s': 0.514444 };

const read = (): Settings => {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return DEFAULTS;
  }
};

interface Ctx {
  settings: Settings;
  set: (patch: Partial<Settings>) => void;
  reset: () => void;
  /** Knots to the chosen unit, rounded for display. */
  wind: (kt: number) => number;
}

const Context = createContext<Ctx>(null!);
export const useSettings = () => useContext(Context);

export const SettingsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [settings, setSettings] = useState(read);
  setZone(settings.zone); // before children render, so every time on screen agrees
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(settings));
    } catch {
      /* private browsing: settings last for this visit only */
    }
    document.documentElement.classList.toggle('calm', !settings.animations);
  }, [settings]);
  const set = useCallback((patch: Partial<Settings>) => setSettings((s) => ({ ...s, ...patch })), []);
  const value = useMemo(
    () => ({ settings, set, reset: () => setSettings(DEFAULTS), wind: (kt: number) => Math.round(kt * FACTOR[settings.wind]) }),
    [settings, set]
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
};
