import React, { useCallback, useState } from 'react';
import { Brain } from 'lucide-react';
import { CycloneDetail, CycloneSummary } from '../types';
import { fetchSatellite, predictIntensity } from '../services/api';
import { BASINS, latLon, signed, stormTitle } from '../lib/format';
import { SCALE, gradeOf } from '../lib/chart';
import { Async, useAsync } from '../lib/useAsync';
import { useSettings } from '../lib/settings';
import { PageTitle } from '../components/PageTitle';
import { Loading, Panel, Problem, Source, Stat } from '../components/Panel';
import { ExplainabilityModal } from '../components/storm/ExplainabilityModal';
import { MissingSensorTester } from '../components/storm/MissingSensorTester';
import { ReplayBar } from '../components/storm/ReplayBar';
import { SatelliteViewer } from '../components/storm/SatelliteViewer';
import { SimilarityPanel } from '../components/storm/SimilarityPanel';
import { StormPicker } from '../components/storm/StormPicker';
import { StructurePanel } from '../components/storm/StructurePanel';

/** Where the estimate and its interval fall on the intensity scale. */
const ScaleBar: React.FC<{ value: number; low: number; high: number; truth: number }> = ({ value, low, high, truth }) => {
  const { settings, wind } = useSettings();
  const max = 180;
  const at = (v: number) => `${Math.min(100, (v / max) * 100)}%`;
  return (
    <div className="relative pt-8 pb-7">
      <div className="flex h-3.5 rounded overflow-hidden gap-0.5">
        {SCALE.map((s, i) => <span key={s.short} style={{ width: at((SCALE[i + 1]?.min ?? max) - s.min), backgroundColor: s.color, opacity: gradeOf(value).short === s.short ? 1 : 0.38 }} />)}
      </div>
      <div className="absolute top-[26px] h-[22px] rounded border-2 border-white/80 bg-white/10 transition-all duration-500" style={{ left: at(low), width: `calc(${at(high)} - ${at(low)})` }} />
      <div className="absolute top-0 -translate-x-1/2 text-center transition-all duration-500" style={{ left: at(value) }}><span className="font-num font-semibold tabular-nums">{wind(value)}</span><span className="block w-0.5 h-7 bg-white mx-auto" /></div>
      <div className="absolute bottom-0 -translate-x-1/2 text-sm text-amber whitespace-nowrap transition-all duration-500" style={{ left: `clamp(3.2rem, ${at(truth)}, calc(100% - 3.2rem))` }}>best track {wind(truth)} {settings.wind}</div>
    </div>
  );
};

interface Props {
  detail: Async<CycloneDetail | null>;
  storms: CycloneSummary[];
  onSeek: (t: string) => void;
  onStorm: (id: string) => void;
}

export const IdentificationPage: React.FC<Props> = ({ detail, storms, onSeek, onStorm }) => {
  const { settings, wind } = useSettings();
  const [why, setWhy] = useState(false);
  const storm = detail.data;
  const id = storm?.cyclone_id;
  const at = storm?.current_time;
  const satellite = useAsync(() => (id ? fetchSatellite(id, at) : Promise.resolve(null)), [id, at]);
  const guess = useAsync(() => (id ? predictIntensity(id, at) : Promise.resolve(null)), [id, at]);
  const close = useCallback(() => setWhy(false), []);
  if (detail.error) return <Problem message={detail.error} className="h-96" />;
  if (!storm || !id || !at) return <Loading className="h-96" />;
  const p = guess.data;

  return (
    <div className="space-y-4 lg:space-y-5">
      <PageTitle title="Cyclone Identification" action={<div className="flex items-center gap-3"><Source kind="replay" /><StormPicker storms={storms} value={id} onChange={onStorm} /></div>}>
        What kind of storm is it, how strong, and why the model thinks so.
      </PageTitle>

      <Panel>
        <div className="grid lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-3">
            <div className="font-num text-3xl font-semibold leading-none">{stormTitle(storm)} <span className="text-mute font-medium">{storm.season}</span></div>
            <p className="text-sm text-mute mt-1.5">{BASINS[storm.basin]}, {latLon(storm.current_latitude, storm.current_longitude)}</p>
            <p className="font-num text-2xl font-semibold mt-4" style={{ color: gradeOf(p?.ai_vmax ?? 0).color }}>{p?.intensity_class ?? 'Estimating'}</p>
            {storm.held_out && <p className="text-sm text-mute mt-1">The model never saw this season in training.</p>}
          </div>
          <div className="lg:col-span-6">
            {p?.estimated_range ? <ScaleBar value={p.ai_vmax} low={p.estimated_range[0]} high={p.estimated_range[1]} truth={storm.current_vmax} /> : guess.error ? <Problem message={guess.error} className="h-20" /> : <Loading className="h-20" />}
            <p className="text-sm text-mute">The white box is the 90% interval. Colours are the intensity classes, from depression to Category 5.</p>
          </div>
          <div className="lg:col-span-3">
            <button className="primary w-full" disabled={!p} onClick={() => setWhy(true)}><Brain className="w-4 h-4" />Why this estimate?</button>
            {p && <p className="text-sm text-soft mt-2.5">Off by {signed(wind(p.error_delta))} {settings.wind} from the best track.</p>}
          </div>
        </div>
        <ReplayBar storm={storm} onSeek={onSeek} busy={detail.loading} className="mt-4 pt-4 border-t border-line" />
      </Panel>

      <div className="grid xl:grid-cols-12 gap-4 lg:gap-5">
        <div className="xl:col-span-7"><SatelliteViewer frames={satellite.data?.frames ?? []} isLoading={satellite.loading && !satellite.data} error={satellite.error} /></div>
        <div className="xl:col-span-5 flex flex-col gap-4 lg:gap-5">
        <Panel title="Read from the imagery" subtitle="Beside what the agencies later agreed">
          <div className="grid grid-cols-2 gap-2.5">
            <Stat label="Wind" value={p ? wind(p.ai_vmax) : '–'} unit={settings.wind} note={`Best track ${wind(storm.current_vmax)}`} />
            <Stat label="Central pressure" value={p?.ai_mslp ? Math.round(p.ai_mslp) : '–'} unit="hPa" note={`Best track ${Math.round(storm.current_mslp)}`} />
            <Stat label="Gale radius" value={p?.ai_r34 ? Math.round(p.ai_r34 * 1.852) : '–'} unit="km" note={storm.current_r35 ? `Best track ${Math.round(storm.current_r35 * 1.852)}` : 'Not analysed'} />
            <Stat label="Sensors used" value={p ? `${p.active_channels_count} of 4` : '–'} note={p && !p.channels_used.VIS ? 'No daylight for visible' : p && !p.channels_used.WV ? 'Water vapour missing' : 'All reporting'} />
            <Stat label="Life stage" value={<span className="text-xl capitalize">{storm.lifecycle_stage.toLowerCase()}</span>} note={storm.lifecycle_desc} />
            <Stat label={storm.trend_window_hours ? `Change in ${storm.trend_window_hours} h` : 'Change'} value={storm.trend_window_hours ? signed(wind(storm.delta_vmax)) : '–'} unit={settings.wind} color={storm.is_ri ? '#FF625F' : undefined} note={storm.trend.toLowerCase()} />
          </div>
        </Panel>
        <MissingSensorTester cycloneId={id} at={at} full={p} />
        </div>
      </div>

      <StructurePanel cycloneId={id} at={at} />
      <SimilarityPanel cycloneId={id} at={at} onSelectCyclone={onStorm} />
      {why && <ExplainabilityModal cycloneId={id} at={at} onClose={close} />}
    </div>
  );
};
