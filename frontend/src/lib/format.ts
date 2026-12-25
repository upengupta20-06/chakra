export const BASINS: Record<string, string> = {
  NIO: 'North Indian Ocean',
  WPAC: 'Western Pacific',
  ATLN: 'Atlantic',
  EPAC: 'Eastern Pacific',
  SIO: 'South Indian Ocean',
  SPAC: 'South Pacific'
};

export const SENSORS = [
  { code: 'IR1', name: 'Infrared', detail: '11 µm window' },
  { code: 'WV', name: 'Water vapour', detail: '6.7 µm' },
  { code: 'VIS', name: 'Visible', detail: '0.6 µm, daylight only' },
  { code: 'PMW', name: 'Microwave rain', detail: 'CMORPH rain rate' }
] as const;

export type SensorCode = (typeof SENSORS)[number]['code'];

export const signed = (v: number, digits = 0) => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${Math.abs(v).toFixed(digits)}`;

export const latLon = (lat: number, lon: number) =>
  `${Math.abs(lat).toFixed(1)}°${lat < 0 ? 'S' : 'N'} ${Math.abs(lon).toFixed(1)}°${lon < 0 ? 'W' : 'E'}`;

/** API times are UTC without a suffix. Parse them as such, whatever the viewer's zone. */
export const utc = (iso: string) => new Date(/Z$|[+-]\d\d:\d\d$/.test(iso) ? iso : `${iso}Z`);

const fmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...opts });
const dayHour = fmt({ day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
const day = fmt({ day: '2-digit', month: 'short' });
const full = fmt({ day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });

export const fmtDayHour = (iso: string | number) => dayHour.format(typeof iso === 'number' ? iso : utc(iso));
export const fmtDay = (iso: string | number) => day.format(typeof iso === 'number' ? iso : utc(iso));
export const fmtFull = (iso: string) => `${full.format(utc(iso))} UTC`;

export const stormTitle = (s: { name: string | null; cyclone_id: string }) => s.name ?? s.cyclone_id;
