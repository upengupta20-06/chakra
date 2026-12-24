/** Chart roles. The hues are validated for colour-blind separation on the panel surface. */
export const C = {
  model: '#338ced',
  observed: '#e8edf5',
  baseline: '#e76624',
  alt: '#00a888',
  grid: '#1a2438',
  axis: '#7d8aa3',
  cursor: '#94a3b8'
};

export const axis = { stroke: C.grid, tick: { fill: C.axis, fontSize: 11 }, tickLine: false } as const;

export const tooltipStyle = {
  contentStyle: { backgroundColor: '#070b13', border: '1px solid #26334d', borderRadius: 6, fontSize: 12 },
  labelStyle: { color: '#e8edf5', marginBottom: 4 },
  itemStyle: { color: '#c3cde0', padding: 0 }
} as const;
