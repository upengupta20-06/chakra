import React from 'react';
import { History } from 'lucide-react';
import { fetchAnalogs } from '../../services/api';
import { BASINS, signed, stormTitle } from '../../lib/format';
import { useAsync } from '../../lib/useAsync';
import { Loading, Panel, Problem } from '../Panel';

interface SimilarityPanelProps {
  cycloneId: string;
  at: string;
  onSelectCyclone: (id: string) => void;
}

export const SimilarityPanel: React.FC<SimilarityPanelProps> = ({ cycloneId, at, onSelectCyclone }) => {
  const { data, error, loading } = useAsync(() => fetchAnalogs(cycloneId, at), [cycloneId, at]);
  const o = data?.outcomes;

  return (
    <Panel
      title="Past storms that looked like this"
      subtitle={data ? `Nearest matches among ${data.library_size.toLocaleString('en')} earlier storm states, by the network's own features` : undefined}
      icon={<History className="w-4 h-4" />}
    >
      {error ? (
        <Problem message={error} />
      ) : !data ? (
        <Loading />
      ) : (
        <div className={`space-y-3 transition-opacity ${loading ? 'opacity-50' : ''}`}>
          {o && (
            <p className="text-sm text-ink">
              Over the next 24 h the closest {o.analogs} changed by{' '}
              <strong className="tabular-nums">{signed(o.median_change_24h)} kt</strong> at the median (middle half {signed(o.p25)} to{' '}
              {signed(o.p75)}). {o.rapid_pct}% intensified rapidly.
            </p>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-mute">
                  <th className="font-normal pb-2">Storm</th>
                  <th className="font-normal pb-2">Matched at</th>
                  <th className="font-normal pb-2 text-right">Wind then</th>
                  <th className="font-normal pb-2 text-right">24 h later</th>
                  <th className="font-normal pb-2 text-right">Peak</th>
                  <th className="font-normal pb-2 text-right">Similarity</th>
                </tr>
              </thead>
              <tbody className="tabular-nums text-ink">
                {data.matches.map((m) => (
                  <tr key={m.cyclone_id} className="border-t border-line">
                    <td className="py-2">
                      {m.in_archive ? (
                        <button className="font-semibold text-gold hover:underline" onClick={() => onSelectCyclone(m.cyclone_id)}>
                          {stormTitle(m)}
                        </button>
                      ) : (
                        <span className="font-semibold">{stormTitle(m)}</span>
                      )}
                      <span className="text-mute"> {m.year}, {BASINS[m.basin] ?? m.basin}</span>
                    </td>
                    <td className="py-2 text-mute">{m.time.slice(5)}</td>
                    <td className="py-2 text-right">{m.vmax} kt</td>
                    <td className="py-2 text-right">{m.change_24h === null ? 'ended' : `${signed(m.change_24h)} kt`}</td>
                    <td className="py-2 text-right">{m.peak_vmax} kt</td>
                    <td className="py-2 text-right">{m.similarity.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-sm text-mute">{data.disclaimer}</p>
        </div>
      )}
    </Panel>
  );
};
