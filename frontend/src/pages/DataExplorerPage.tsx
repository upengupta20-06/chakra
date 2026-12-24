import React, { useMemo, useState } from 'react';
import { CycloneSummary } from '../types';
import { BASINS, fmtDay, stormTitle } from '../lib/format';

type SortKey = 'name' | 'season' | 'basin' | 'peak_vmax' | 'current_mslp' | 'current_r35' | 'observations_count';

const COLUMNS: { key: SortKey; label: string; num?: boolean }[] = [
  { key: 'name', label: 'Storm' }, { key: 'season', label: 'Season' }, { key: 'basin', label: 'Basin' },
  { key: 'peak_vmax', label: 'Peak wind', num: true }, { key: 'current_mslp', label: 'Pressure at peak', num: true },
  { key: 'current_r35', label: 'Gale radius at peak', num: true }, { key: 'observations_count', label: 'Fixes', num: true }
];

export const DataExplorerPage: React.FC<{ cyclones: CycloneSummary[]; onSelectCyclone: (id: string) => void }> = ({ cyclones, onSelectCyclone }) => {
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'peak_vmax', desc: true });
  const [minWind, setMinWind] = useState(0);
  const [category, setCategory] = useState('ALL');

  const rows = useMemo(() => {
    const val = (c: CycloneSummary) => (sort.key === 'name' ? stormTitle(c) : c[sort.key]);
    return cyclones
      .filter((c) => c.peak_vmax >= minWind && (category === 'ALL' || c.intensity_short === category))
      .sort((a, b) => {
        const [x, y] = [val(a), val(b)];
        if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1; // blanks last either way
        const d = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
        return sort.desc ? -d : d;
      });
  }, [cyclones, sort, minWind, category]);

  const exportCsv = () => {
    const keys = ['cyclone_id', 'name', 'season', 'basin', 'peak_vmax', 'current_mslp', 'current_r35', 'observations_count', 'start_time', 'end_time'] as const;
    const cell = (v: unknown) => (/[",\n]/.test(String(v ?? '')) ? `"${String(v).replace(/"/g, '""')}"` : String(v ?? ''));
    const csv = [keys.join(','), ...rows.map((r) => keys.map((k) => cell(r[k])).join(','))].join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    Object.assign(document.createElement('a'), { href: url, download: 'chakra-storms.csv' }).click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4 pb-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-100">Storm table</h1>
          <p className="text-sm text-slate-400 mt-1">{rows.length} of {cyclones.length} storms</p>
        </div>
        <div className="flex flex-wrap items-end gap-4 text-xs text-slate-300">
          <label>
            <span className="block mb-1">Peak wind at least {minWind} kt</span>
            <input type="range" min={0} max={160} step={5} value={minWind} onChange={(e) => setMinWind(Number(e.target.value))} className="w-44 accent-cyan-500" />
          </label>
          <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category at peak" className="bg-well border border-line rounded px-2 py-1.5">
            {['ALL', 'TD', 'TS', 'CAT 1', 'CAT 2', 'CAT 3', 'CAT 4', 'CAT 5'].map((c) => <option key={c} value={c}>{c === 'ALL' ? 'Any category' : c}</option>)}
          </select>
          <button onClick={exportCsv} className="px-3 py-1.5 rounded border border-line bg-well hover:text-white">Download CSV</button>
        </div>
      </div>

      <div className="bg-panel border border-line rounded-lg overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-slate-400 border-b border-line">
              {COLUMNS.map((c) => (
                <th key={c.key} className={`p-3 font-normal ${c.num ? 'text-right' : ''}`} aria-sort={sort.key === c.key ? (sort.desc ? 'descending' : 'ascending') : 'none'}>
                  <button onClick={() => setSort({ key: c.key, desc: sort.key === c.key ? !sort.desc : !!c.num })} className="hover:text-white">
                    {c.label}{sort.key === c.key ? (sort.desc ? ' ↓' : ' ↑') : ''}
                  </button>
                </th>
              ))}
              <th className="p-3 font-normal">Dates</th>
            </tr>
          </thead>
          <tbody className="tabular-nums text-slate-200">
            {rows.map((c) => (
              <tr key={c.cyclone_id} onClick={() => onSelectCyclone(c.cyclone_id)} className="border-b border-line last:border-0 hover:bg-[#101828] cursor-pointer">
                <td className="p-3">
                  <button className="font-semibold text-slate-100 hover:text-cyan-300">{stormTitle(c)}</button>
                  <span className="text-xs text-slate-400 ml-2">{c.cyclone_id}</span>
                </td>
                <td className="p-3">{c.season}</td>
                <td className="p-3">{BASINS[c.basin] ?? c.basin}</td>
                <td className="p-3 text-right font-semibold" style={{ color: c.intensity_color }}>{c.peak_vmax} kt</td>
                <td className="p-3 text-right">{Math.round(c.current_mslp)} hPa</td>
                <td className="p-3 text-right">{c.current_r35 ? `${Math.round(c.current_r35)} nm` : '–'}</td>
                <td className="p-3 text-right">{c.observations_count}</td>
                <td className="p-3 text-slate-400 whitespace-nowrap">{fmtDay(c.start_time)} to {fmtDay(c.end_time)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
