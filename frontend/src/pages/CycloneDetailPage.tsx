import React, { useCallback, useState } from 'react';
import { ArrowLeft, Brain, MapPin } from 'lucide-react';
import { CycloneDetail } from '../types';
import { fetchSatellite, predictIntensity } from '../services/api';
import { BASINS, latLon, signed, stormTitle } from '../lib/format';
import { useAsync } from '../lib/useAsync';
import { CycloneMap } from '../maps/CycloneMap';
import { ExplainabilityModal } from '../components/ExplainabilityModal';
import { ForecastPanel } from '../components/ForecastPanel';
import { MissingSensorTester } from '../components/MissingSensorTester';
import { Panel, Stat } from '../components/Panel';
import { ReplayBar } from '../components/ReplayBar';
import { SatelliteViewer } from '../components/SatelliteViewer';
import { SimilarityPanel } from '../components/SimilarityPanel';
import { StructurePanel } from '../components/StructurePanel';
import { TimelinePanel } from '../components/TimelinePanel';

interface CycloneDetailPageProps {
  storm: CycloneDetail;
  onBack: () => void;
  onSeek: (time: string) => void;
  onSelectCyclone: (id: string) => void;
}

export const CycloneDetailPage: React.FC<CycloneDetailPageProps> = ({ storm, onBack, onSeek, onSelectCyclone }) => {
  const [explaining, setExplaining] = useState(false);
  const { cyclone_id: id, current_time: at } = storm;
  const satellite = useAsync(() => fetchSatellite(id, at), [id, at]);
  const prediction = useAsync(() => predictIntensity(id, at), [id, at]);
  const p = prediction.data;
  const closeExplain = useCallback(() => setExplaining(false), []);

  return (
    <div className="space-y-4 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          <button onClick={onBack} className="flex items-center gap-1 px-2.5 py-1.5 rounded bg-well border border-line text-xs text-slate-300 hover:text-white">
            <ArrowLeft className="w-3.5 h-3.5" /> All storms
          </button>
          <h1 className="text-xl font-semibold text-slate-100">
            {stormTitle(storm)} <span className="text-slate-400 font-normal">{storm.season}</span>
          </h1>
          <span className="px-2 py-0.5 rounded text-xs font-semibold border" style={{ color: storm.intensity_color, borderColor: `${storm.intensity_color}66` }}>
            {storm.intensity_class}
          </span>
          <span className="text-xs text-slate-400">{BASINS[storm.basin] ?? storm.basin}, {id}</span>
          {storm.held_out && (
            <span className="text-xs text-slate-300 border border-line rounded px-2 py-0.5" title="This season was not used to train or tune the model">
              Unseen in training
            </span>
          )}
        </div>
        <button
          onClick={() => setExplaining(true)}
          disabled={!p}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#15233c] hover:bg-[#1c2e4f] text-cyan-300 border border-[#274270] text-xs font-semibold disabled:opacity-50"
        >
          <Brain className="w-3.5 h-3.5" /> Why this estimate?
        </button>
      </div>

      <ReplayBar storm={storm} onSeek={onSeek} />

      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <Stat
          label="Wind from imagery"
          value={p ? p.ai_vmax : '–'}
          unit="kt"
          color={p?.intensity_color}
          note={p?.estimated_range ? `90%: ${Math.round(p.estimated_range[0])} to ${Math.round(p.estimated_range[1])} kt` : prediction.error ?? undefined}
        />
        <Stat label="Wind, best track" value={storm.current_vmax} unit="kt" note={p ? `Model error ${signed(p.error_delta, 1)} kt` : undefined} />
        <Stat label="Central pressure" value={Math.round(storm.current_mslp)} unit="hPa" note={storm.mslp_estimated ? 'Derived from wind' : p?.ai_mslp ? `From imagery ${Math.round(p.ai_mslp)} hPa` : undefined} />
        <Stat
          label="Gale radius"
          value={storm.current_r35 ? Math.round(storm.current_r35) : '–'}
          unit={storm.current_r35 ? 'nm' : undefined}
          note={storm.current_r35 ? `${Math.round(storm.current_r35 * 1.852)} km, mean of quadrants` : 'Not analysed'}
        />
        <Stat label="Moving" value={storm.movement.cardinal_direction} note={`${Math.round(storm.movement.speed_kmh)} km/h, at ${latLon(storm.current_latitude, storm.current_longitude)}`} />
        <Stat
          label={storm.trend_window_hours ? `Change in ${storm.trend_window_hours} h` : 'Change'}
          value={storm.trend_window_hours ? signed(storm.delta_vmax) : '–'}
          unit={storm.trend_window_hours ? 'kt' : undefined}
          color={storm.is_ri ? '#f87171' : undefined}
          note={storm.trend_window_hours ? storm.trend.toLowerCase() : 'First fix'}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7">
          <SatelliteViewer frames={satellite.data?.frames ?? []} isLoading={satellite.loading && !satellite.data} error={satellite.error} />
        </div>
        <Panel title="Track" subtitle="Dot colour is intensity. The ring is the gale radius." icon={<MapPin className="w-4 h-4" />} className="lg:col-span-5 flex flex-col">
          <div className="flex-1 min-h-[320px]">
            <CycloneMap cyclones={[]} selected={storm} onSelectCyclone={onSelectCyclone} />
          </div>
        </Panel>
      </div>

      <ForecastPanel storm={storm} />
      <TimelinePanel cycloneId={id} currentTime={at} onSeek={onSeek} />
      <StructurePanel cycloneId={id} at={at} />
      <MissingSensorTester cycloneId={id} at={at} full={p} />
      <SimilarityPanel cycloneId={id} at={at} onSelectCyclone={onSelectCyclone} />

      {explaining && <ExplainabilityModal cycloneId={id} at={at} onClose={closeExplain} />}
    </div>
  );
};
