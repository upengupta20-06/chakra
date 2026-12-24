import React from 'react';
import { Panel } from '../components/Panel';

const STEPS: [string, string][] = [
  ['Four frames, four sensors', 'The last 18 hours in six-hour steps: infrared, water vapour, visible and microwave rain, 128 × 128 pixels at about 8 km.'],
  ['Normalise and flag gaps', 'Physical units go in. Missing data is flagged to the network and never replaced with invented values.'],
  ['Shared CNN per frame', 'A small residual network turns each frame into 128 numbers, pooling the inner core separately from the whole scene.'],
  ['Transformer over time', 'Attention across the four frames picks up organisation and decay that no single image shows.'],
  ['64-number storm signature', 'Feeds the wind, pressure and gale-radius outputs, the analogue search and the forecast.'],
  ['Forecast head', 'Adds recent wind change, motion, latitude, season and basin, then predicts change to +24 h and the chance of rapid intensification.']
];

const SOURCES: [string, string][] = [
  ['GridSat-B1 (NOAA)', 'Infrared, water vapour and visible from geostationary satellites, merged on one 0.07° grid every three hours.'],
  ['CMORPH (NOAA)', 'Rain rate from passive microwave sensors, moved between overpasses using infrared cloud motion.'],
  ['IBTrACS (NOAA)', 'Best-track position, wind, pressure and gale radius from NHC and JTWC. These are the training labels.']
];

const LIMITS = [
  'Best-track wind is itself an estimate, usually good to 5 to 10 kt away from aircraft reconnaissance.',
  'Crops are centred on the best-track position. In real time that position would be less certain.',
  'The forecast knows nothing about ocean heat, wind shear or land ahead. Operational models use all three.',
  'Changes are only scored while a storm still has a tropical fix, so sudden decay after landfall is under-represented.',
  'It forecasts strength, not track.'
];

export const ResearchPage: React.FC = () => (
  <div className="space-y-4 pb-12 max-w-5xl">
    <div>
      <h1 className="text-xl font-semibold text-slate-100">How it works</h1>
      <p className="text-sm text-slate-400 mt-1">From four satellite sensors to a wind estimate with an honest error bar.</p>
    </div>

    <Panel title="The network">
      <ol className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {STEPS.map(([title, body], i) => (
          <li key={title} className="bg-well border border-line rounded p-3">
            <div className="text-sm font-semibold text-slate-100"><span className="text-cyan-400 mr-1.5">{i + 1}</span>{title}</div>
            <p className="text-xs text-slate-300 mt-1 leading-relaxed">{body}</p>
          </li>
        ))}
      </ol>
    </Panel>

    <div className="grid md:grid-cols-2 gap-4">
      <Panel title="Where the uncertainty comes from">
        <p className="text-sm text-slate-300 leading-relaxed">
          The network predicts a low, middle and high value. The low and high are then widened or narrowed by an amount measured on a separate season, so that the
          true wind falls inside about 90% of the time. There is a separate correction for each of the 15 sensor combinations. This is conformalised quantile regression.
        </p>
      </Panel>
      <Panel title="How explanations are made">
        <p className="text-sm text-slate-300 leading-relaxed">
          Sensor effects are exact Shapley values: the model runs with all 16 on and off combinations, and the difference is shared out fairly. The heat map hides one
          patch at a time and records how the estimate moves. Both are measured in knots on the real network.
        </p>
      </Panel>
    </div>

    <Panel title="Data">
      <dl className="grid md:grid-cols-3 gap-4">
        {SOURCES.map(([name, body]) => (
          <div key={name}>
            <dt className="text-sm font-semibold text-slate-100">{name}</dt>
            <dd className="text-xs text-slate-300 mt-1 leading-relaxed">{body}</dd>
          </div>
        ))}
      </dl>
    </Panel>

    <Panel title="What it cannot do">
      <ul className="list-disc pl-5 space-y-1.5 text-sm text-slate-300">{LIMITS.map((l) => <li key={l}>{l}</li>)}</ul>
      <p className="text-sm text-slate-300 mt-3">Chakra is a research project. For decisions, follow your national meteorological service.</p>
    </Panel>
  </div>
);
