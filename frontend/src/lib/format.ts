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

export type Zone = 'IST' | 'UTC' | 'local';
const NAMES: Record<Zone, string | undefined> = { IST: 'Asia/Kolkata', UTC: 'UTC', local: undefined };
export const timeZoneOf = (z: Zone) => NAMES[z];

/** The zone every time in the portal is shown in. Data and links stay in UTC underneath. */
let zone: Zone = 'IST';
export const zoneLabel = () => (zone === 'local' ? 'local time' : zone);

const make = () => {
  const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-IN', { timeZone: NAMES[zone], ...o });
  return {
    day: f({ day: 'numeric', month: 'short' }),
    time: f({ hour: 'numeric', minute: '2-digit', hour12: true }),
    year: f({ day: 'numeric', month: 'short', year: 'numeric' })
  };
};
let formats = make();
export const setZone = (z: Zone) => {
  if (z === zone) return;
  zone = z;
  formats = make();
};

const at = (iso: string | number) => (typeof iso === 'number' ? new Date(iso) : utc(iso));
export const fmtDay = (iso: string | number) => formats.day.format(at(iso));
export const fmtTime = (iso: string | number) => formats.time.format(at(iso)).replace(/\b(am|pm)\b/i, (x) => x.toUpperCase());
export const fmtDate = (iso: string | number) => formats.year.format(at(iso));
export const fmtDayHour = (iso: string | number) => `${fmtDay(iso)}, ${fmtTime(iso)}`;
export const fmtFull = (iso: string | number) => `${fmtDate(iso)}, ${fmtTime(iso)} ${zoneLabel()}`;

/** Minutes to add to UTC to get the displayed zone. India has no daylight saving. */
export const offsetMinutes = (ms = Date.now()) => (zone === 'IST' ? 330 : zone === 'UTC' ? 0 : -new Date(ms).getTimezoneOffset());
/** A date-and-time field holds the displayed zone. The server wants UTC. */
export const fieldToUtc = (value: string) => {
  const ms = Date.parse(`${value}:00Z`);
  return new Date(ms - offsetMinutes(ms) * 60_000).toISOString().slice(0, 19);
};
export const utcToField = (iso: string) => new Date(utc(iso).getTime() + offsetMinutes(utc(iso).getTime()) * 60_000).toISOString().slice(0, 16);

export const stormTitle = (s: { name: string | null; cyclone_id: string }) => s.name ?? s.cyclone_id;
