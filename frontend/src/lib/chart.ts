/**
 * One rule on every map and chart: gold is observed, dashed white is projected by
 * a model, dotted blue is what happened afterwards.
 */
export const C = {
  observed: '#E9B567',
  model: '#F6F1E7',
  later: '#8DB8E8',
  brand: '#E9B567',
  alt: '#8DB8E8',
  baseline: '#8693A3',
  danger: '#F0604D',
  grid: 'rgba(203,214,226,0.08)',
  axis: '#93A0AF',
  cursor: 'rgba(246,221,168,0.55)'
};

export const axis = { stroke: 'transparent', tick: { fill: C.axis, fontSize: 12, fontFamily: '"Figtree Variable", sans-serif' }, tickLine: false } as const;

export const tooltipStyle = {
  contentStyle: { backgroundColor: 'rgba(4,14,24,0.96)', border: '1px solid rgba(233,181,103,0.3)', borderRadius: 8, fontSize: 13, boxShadow: '0 10px 30px -12px #000' },
  labelStyle: { color: '#F6F1E7', marginBottom: 4, fontWeight: 600 },
  itemStyle: { color: '#CBD2DA', padding: 0 }
} as const;

/** Intensity scale, weakest first. */
export const SCALE = [
  { min: 0, short: 'TD', label: 'Depression', color: '#6FA8DC' },
  { min: 34, short: 'TS', label: 'Tropical storm', color: '#63C7B8' },
  { min: 64, short: 'CAT 1', label: 'Category 1', color: '#F3DD8B' },
  { min: 83, short: 'CAT 2', label: 'Category 2', color: '#F2B65A' },
  { min: 96, short: 'CAT 3', label: 'Category 3', color: '#F08C4A' },
  { min: 113, short: 'CAT 4', label: 'Category 4', color: '#F0604D' },
  { min: 137, short: 'CAT 5', label: 'Category 5', color: '#D9487F' }
];
/** Classed in whole knots, as shown, so 63.6 reads "64 kt, Category 1". */
export const gradeOf = (kt: number) => [...SCALE].reverse().find((s) => Math.round(kt) >= s.min) ?? SCALE[0];

export const LEVELS = {
  GREEN: { color: '#6FCF97', label: 'Normal' },
  YELLOW: { color: '#F3DD8B', label: 'Advisory' },
  ORANGE: { color: '#F08C4A', label: 'Watch' },
  RED: { color: '#F0604D', label: 'Warning' }
} as const;
export type Level = keyof typeof LEVELS;
