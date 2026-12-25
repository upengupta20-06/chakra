import React from 'react';
import { Monitor, SlidersHorizontal } from 'lucide-react';
import { SystemStatus } from '../types';
import { Zone } from '../lib/format';
import { WindUnit, useSettings } from '../lib/settings';
import { PageTitle } from '../components/PageTitle';
import { Loading, Panel, Problem } from '../components/Panel';

const Toggle: React.FC<{ label: string; note: string; on: boolean; onChange: (v: boolean) => void }> = ({ label, note, on, onChange }) => (
  <button role="switch" aria-checked={on} onClick={() => onChange(!on)} className="w-full flex items-center justify-between gap-6 border-t border-line py-3.5 text-left group">
    <span><span className="block font-medium">{label}</span><span className="block text-sm text-mute">{note}</span></span>
    <span className={`w-10 h-[22px] rounded-full p-0.5 shrink-0 transition-colors ${on ? 'bg-gold' : 'bg-mute/40'}`}><span className={`block w-[18px] h-[18px] rounded-full bg-white transition-transform ${on ? 'translate-x-[18px]' : ''}`} /></span>
  </button>
);

export const SettingsPage: React.FC<{ status: SystemStatus | null; error: string | null }> = ({ status, error }) => {
  const { settings, set, reset } = useSettings();
  return (
    <div className="space-y-4 lg:space-y-5">
      <PageTitle title="Settings">Saved in this browser only.</PageTitle>
      <div className="grid xl:grid-cols-2 gap-4 lg:gap-5 items-start">
        <Panel title="Preferences" icon={<SlidersHorizontal className="w-[18px] h-[18px]" />} action={<button className="chip" onClick={reset}>Reset</button>}>
          <div className="grid sm:grid-cols-3 gap-4 pb-4">
            <label className="text-sm text-mute">Display name<input value={settings.name} maxLength={40} onChange={(e) => set({ name: e.target.value })} className="field block w-full mt-1 !text-base" /></label>
            <label className="text-sm text-mute">Wind speed unit<select value={settings.wind} onChange={(e) => set({ wind: e.target.value as WindUnit })} className="field block w-full mt-1 !text-base"><option value="kt">Knots (kt)</option><option value="km/h">Kilometres per hour</option><option value="mph">Miles per hour</option><option value="m/s">Metres per second</option></select></label>
            <label className="text-sm text-mute">Time zone<select value={settings.zone} onChange={(e) => set({ zone: e.target.value as Zone })} className="field block w-full mt-1 !text-base"><option value="IST">India (IST)</option><option value="UTC">UTC</option><option value="local">This device</option></select></label>
          </div>
          <Toggle label="Animations" note="Wind circulation, map flights and transitions" on={settings.animations} onChange={(v) => set({ animations: v })} />
          <Toggle label="Hourly live scan" note="Uses about 30 MB each time, only while the portal is open" on={settings.autoScan} onChange={(v) => set({ autoScan: v })} />
          <Toggle label="Narrow sidebar" note="Icons only, on wide screens" on={settings.compactSidebar} onChange={(v) => set({ compactSidebar: v })} />
        </Panel>
        <Panel title="System" icon={<Monitor className="w-[18px] h-[18px]" />}>
          {error ? <Problem message={error} /> : !status ? <Loading /> : (
            <table className="w-full"><tbody>
              {([
                ['Version', status.version],
                ['Intensity model', status.model === 'chakra-onnx' ? 'Chakra, ready' : status.model ?? status.model_message ?? 'Missing'],
                ['Cyclone detector', status.detector ? 'Ready' : 'Not installed'],
                ['Path model', status.path_model ? 'Ready' : 'Not installed'],
                ['Live scanning', status.live_scanning ? 'Ready' : 'Unavailable'],
                ['Storms with imagery', `${status.storms} (${status.fixes.toLocaleString('en')} six-hourly fixes)`],
                ['Historical records', status.history_storms.toLocaleString('en')]
              ] as const).map(([k, v]) => <tr key={k}><td className="td text-mute">{k}</td><td className="td text-right font-medium">{v}</td></tr>)}
            </tbody></table>
          )}
          <p className="text-sm text-mute mt-4">API documentation is at <a className="text-gold hover:underline" href="/docs">/docs</a> on the analysis server.</p>
        </Panel>
      </div>
    </div>
  );
};
