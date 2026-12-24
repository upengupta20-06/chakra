import React, { useState } from 'react';
import { ExternalLink } from 'lucide-react';

const VIEWS = [
  { label: 'Bay of Bengal and Arabian Sea', lat: 15, lon: 80, zoom: 5 },
  { label: 'Western Pacific', lat: 18, lon: 130, zoom: 4 },
  { label: 'Atlantic', lat: 24, lon: -65, zoom: 4 },
  { label: 'Eastern Pacific', lat: 16, lon: -115, zoom: 4 },
  { label: 'South Indian', lat: -15, lon: 70, zoom: 4 }
];
const LAYERS = ['wind', 'satellite', 'rain', 'pressure'] as const;

/** Today's weather from Windy. Independent of the archive and of the model. */
export const LiveWindyPage: React.FC = () => {
  const [view, setView] = useState(VIEWS[0]);
  const [layer, setLayer] = useState<(typeof LAYERS)[number]>('wind');
  const src =
    `https://embed.windy.com/embed2.html?lat=${view.lat}&lon=${view.lon}&zoom=${view.zoom}&overlay=${layer}` +
    '&level=surface&product=ecmwf&menu=&message=true&calendar=now&type=map&location=coordinates&metricWind=kt&metricTemp=%C2%B0C';
  const chip = (on: boolean) =>
    `px-2.5 py-1.5 rounded text-xs border ${on ? 'bg-[#15233c] text-cyan-300 border-[#274270]' : 'bg-well text-slate-300 border-line hover:text-white'}`;

  return (
    <div className="space-y-4 pb-12">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-100">Weather now</h1>
          <p className="text-sm text-slate-400 mt-1">Live ECMWF map embedded from Windy.com. Nothing on it comes from the Chakra model.</p>
        </div>
        <a
          href={`https://www.windy.com/?${view.lat},${view.lon},${view.zoom}`}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1.5 text-xs text-cyan-300 hover:underline"
        >
          Open in Windy <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>
      <div className="flex flex-wrap justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {VIEWS.map((v) => <button key={v.label} aria-pressed={v === view} onClick={() => setView(v)} className={chip(v === view)}>{v.label}</button>)}
        </div>
        <div className="flex gap-1.5">
          {LAYERS.map((l) => <button key={l} aria-pressed={l === layer} onClick={() => setLayer(l)} className={`${chip(l === layer)} capitalize`}>{l}</button>)}
        </div>
      </div>
      <iframe title="Live weather map from Windy.com" src={src} loading="lazy" className="w-full h-[640px] rounded-lg border border-line bg-well" />
    </div>
  );
};
