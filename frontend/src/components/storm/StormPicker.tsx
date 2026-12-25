import React from 'react';
import { CycloneSummary } from '../../types';
import { BASINS, stormTitle } from '../../lib/format';

/** Storms with imagery, grouped by basin. */
export const StormPicker: React.FC<{ storms: CycloneSummary[]; value?: string; onChange: (id: string) => void; className?: string }> = ({
  storms, value, onChange, className = ''
}) => (
  <select value={value ?? ''} onChange={(e) => onChange(e.target.value)} aria-label="Storm" className={`field !py-1.5 pr-8 font-medium ${className}`}>
    {Object.keys(BASINS).filter((b) => storms.some((s) => s.basin === b)).map((b) => (
      <optgroup key={b} label={BASINS[b]}>
        {storms.filter((s) => s.basin === b).map((s) => (
          <option key={s.cyclone_id} value={s.cyclone_id}>{stormTitle(s)} {s.season}, {s.peak_vmax} kt</option>
        ))}
      </optgroup>
    ))}
  </select>
);
