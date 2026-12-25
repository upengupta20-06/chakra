/** Chart roles, in the portal palette. Separation for colour-blind readers was checked on the card surface. */
export const C = {
  model: '#20D6C5',
  observed: '#F2F6F8',
  baseline: '#FFB547',
  alt: '#39A9E8',
  danger: '#FF625F',
  grid: 'rgba(160,190,204,0.10)',
  axis: '#91A4AE',
  cursor: 'rgba(196,209,216,0.55)'
};

export const axis = { stroke: 'transparent', tick: { fill: C.axis, fontSize: 12 }, tickLine: false } as const;

export const tooltipStyle = {
  contentStyle: { backgroundColor: 'rgba(12,21,29,0.95)', border: '1px solid rgba(160,190,204,0.25)', borderRadius: 8, fontSize: 13, boxShadow: '0 10px 30px -12px #000' },
  labelStyle: { color: '#F2F6F8', marginBottom: 4, fontWeight: 600 },
  itemStyle: { color: '#C4D1D8', padding: 0 }
} as const;

/** Intensity scale, weakest first. */
export const SCALE = [
  { min: 0, short: 'TD', label: 'Depression', color: '#39A9E8' },
  { min: 34, short: 'TS', label: 'Tropical storm', color: '#20D6C5' },
  { min: 64, short: 'CAT 1', label: 'Category 1', color: '#F5DE6B' },
  { min: 83, short: 'CAT 2', label: 'Category 2', color: '#FFB547' },
  { min: 96, short: 'CAT 3', label: 'Category 3', color: '#FF8A4C' },
  { min: 113, short: 'CAT 4', label: 'Category 4', color: '#FF625F' },
  { min: 137, short: 'CAT 5', label: 'Category 5', color: '#F0408C' }
];
export const gradeOf = (kt: number) => [...SCALE].reverse().find((s) => kt >= s.min) ?? SCALE[0];

export const LEVELS = {
  GREEN: { color: '#4CCB8E', label: 'Normal' },
  YELLOW: { color: '#F5DE6B', label: 'Advisory' },
  ORANGE: { color: '#FF8A4C', label: 'Watch' },
  RED: { color: '#FF625F', label: 'Warning' }
} as const;
export type Level = keyof typeof LEVELS;
