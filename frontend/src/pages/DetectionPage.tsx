import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, CircleSlash2, ImageUp, Loader2, ScanSearch, Trash2 } from 'lucide-react';
import { DetectionResult, Performance } from '../types';
import { detectImage } from '../services/api';
import { C } from '../lib/chart';
import { ConfidenceChart } from '../components/charts';
import { PageTitle } from '../components/PageTitle';
import { Key, Panel, Problem, Ring, Stat } from '../components/Panel';

interface Sample { file: string; title: string; note: string }
const TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/tiff', 'image/bmp'];
const STEPS = ['Reading the image', 'Balancing contrast', 'Searching at two scales', 'Measuring the cloud pattern'];

const HeatOverlay: React.FC<{ heat: number[][] }> = ({ heat }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const [h, w] = [heat.length, heat[0].length];
    const cv = ref.current!;
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext('2d')!;
    const img = ctx.createImageData(w, h);
    heat.flat().forEach((v, i) => img.data.set([32 + 223 * Math.min(1, v * 1.4), 214 - 60 * v, 197 - 130 * v, 210 * Math.min(1, v * 1.6)], i * 4));
    ctx.putImageData(img, 0, 0);
  }, [heat]);
  return <canvas ref={ref} className="absolute inset-0 w-full h-full" style={{ imageRendering: 'auto', filter: 'blur(6px)' }} aria-hidden />;
};

export const DetectionPage: React.FC<{ performance: Performance | null }> = ({ performance }) => {
  const [image, setImage] = useState<{ blob: Blob; url: string; name: string } | null>(null);
  const [result, setResult] = useState<DetectionResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState(-1);
  const [over, setOver] = useState(false);
  const [heat, setHeat] = useState(false);
  const [samples, setSamples] = useState<Sample[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const job = useRef(0);
  const busy = step >= 0;
  const metrics = performance?.detector?.metrics;

  useEffect(() => {
    fetch('/samples/index.json').then((r) => r.json()).then(setSamples).catch(() => setSamples([]));
  }, []);
  useEffect(() => () => { if (image) URL.revokeObjectURL(image.url); }, [image]);

  const load = (blob: Blob, name: string) => {
    if (blob.type && !TYPES.includes(blob.type)) return setError('That is not a supported image. Use PNG, JPEG, WebP, GIF, TIFF or BMP.');
    if (blob.size > 15 * 1024 * 1024) return setError('That image is over 15 MB. Save a smaller copy and try again.');
    job.current++;
    setStep(-1);
    setError(null);
    setResult(null);
    setImage({ blob, url: URL.createObjectURL(blob), name });
  };

  const analyse = async () => {
    if (!image) return;
    const mine = ++job.current;
    setError(null);
    setResult(null);
    setStep(0);
    const tick = window.setInterval(() => setStep((s) => Math.min(STEPS.length - 1, s + 1)), 260);
    try {
      const res = await detectImage(image.blob);
      if (mine === job.current) setResult(res);
    } catch (e) {
      if (mine === job.current) setError((e as Error).message);
    } finally {
      window.clearInterval(tick);
      if (mine === job.current) setStep(-1);
    }
  };

  const best = result?.detections[0];
  // Close to the line is not the same as sure, whichever side it falls
  const close = !!result && Math.abs(result.cyclone_probability - 0.5) < 0.2;
  const tone = result?.cyclone ? (close ? C.baseline : C.danger) : close ? '#F5DE6B' : '#4CCB8E';

  return (
    <div className="space-y-4 lg:space-y-5">
      <PageTitle title="Cyclone Detection">Upload a satellite picture and the detector will say whether it shows a cyclone, where, and how sure it is. Greyscale infrared works best.</PageTitle>

      <div className="grid xl:grid-cols-12 gap-4 lg:gap-5">
        <Panel className="xl:col-span-7">
          <div
            onDragOver={(e) => { e.preventDefault(); setOver(true); }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) load(f, f.name); }}
            className={`relative rounded-lg border-2 border-dashed transition-colors min-h-[340px] grid place-items-center overflow-hidden ${over ? 'border-cyan bg-cyan/10' : image ? 'border-transparent bg-[#0a131a]' : 'border-line bg-well'}`}
          >
            {image ? (
              <div className="relative inline-block max-w-full">
                <img src={image.url} alt={image.name} className="block max-h-[520px] max-w-full" onError={() => setError('This browser cannot preview that file, but it can still be analysed.')} />
                {result && heat && <HeatOverlay heat={result.heat} />}
                {busy && <div className="absolute inset-0 overflow-hidden"><div className="h-1/3 animate-sweep" style={{ background: 'linear-gradient(180deg, transparent, rgba(32,214,197,.22) 90%, #20D6C5)' }} /></div>}
                {result && (
                  <svg className="absolute inset-0 w-full h-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
                    {result.detections.map((d, i) => (
                      <rect key={i} x={(d.x - d.half_w) * 100} y={(d.y - d.half_h) * 100} width={d.half_w * 200} height={d.half_h * 200} fill="rgba(255,98,95,0.08)" stroke={C.danger} strokeWidth="2.5" vectorEffect="non-scaling-stroke" rx="0.6" className="animate-rise" />
                    ))}
                  </svg>
                )}
                {result?.detections.map((d, i) => (
                  <span key={i} className="absolute rounded bg-red px-1.5 text-sm font-semibold text-[#2a0a0a] tabular-nums" style={{ left: `${Math.max(0, d.x - d.half_w) * 100}%`, top: `${Math.max(0, d.y - d.half_h) * 100}%` }}>
                    {result.detections.length > 1 ? `${i + 1}: ` : ''}{Math.round(d.confidence * 100)}%
                  </span>
                ))}
              </div>
            ) : (
              <button className="flex flex-col items-center text-center p-8 w-full h-full justify-center" onClick={() => input.current?.click()}>
                <ImageUp className="w-11 h-11 text-cyan mb-4" strokeWidth={1.4} />
                <span className="text-lg font-medium">Drop a satellite image here</span>
                <span className="text-mute mt-1">or click to choose one. PNG, JPEG, WebP, GIF or TIFF, up to 15 MB.</span>
              </button>
            )}
          </div>
          <input ref={input} type="file" accept={TYPES.join(',')} className="hidden" aria-label="Choose an image" onChange={(e) => { const f = e.target.files?.[0]; if (f) load(f, f.name); e.target.value = ''; }} />
          <div className="flex flex-wrap items-center gap-2.5 mt-4">
            <button className="primary" onClick={analyse} disabled={!image || busy}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ScanSearch className="w-4 h-4" />}{busy ? 'Analysing' : 'Analyze image'}</button>
            {image && <button className="chip !py-2" onClick={() => input.current?.click()}>Choose another</button>}
            {image && <button className="chip !py-2" onClick={() => { job.current++; setImage(null); setResult(null); setError(null); setStep(-1); }}><Trash2 className="w-3.5 h-3.5" />Clear</button>}
            {result && <button className="chip !py-2" aria-pressed={heat} onClick={() => setHeat(!heat)}>Show response map</button>}
            {image && <span className="text-sm text-mute truncate max-w-[16rem]">{image.name}</span>}
          </div>

          {samples.length > 0 && (
            <div className="mt-5 pt-4 border-t border-line">
              <h3 className="text-sm font-medium text-soft mb-2.5">Or try a real scene the detector never saw in training</h3>
              <ul className="grid grid-cols-4 sm:grid-cols-8 gap-2">
                {samples.map((s) => (
                  <li key={s.file}>
                    <button className="group block w-full text-left" title={s.note} onClick={async () => load(await (await fetch(`/samples/${s.file}`)).blob(), `${s.title}, ${s.note}`)}>
                      <img src={`/samples/${s.file}`} alt={s.title} loading="lazy" className="w-full aspect-square object-cover rounded-md border border-line group-hover:border-cyan transition-colors" />
                      <span className="block text-sm text-mute mt-1 truncate group-hover:text-ink">{s.title}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Panel>

        <div className="xl:col-span-5 space-y-4 lg:space-y-5">
          <Panel title="Result" className="min-h-[300px]">
            {error ? <Problem message={error} /> : busy ? (
              <ol className="space-y-3.5 py-4" role="status">
                {STEPS.map((s, i) => (
                  <li key={s} className={`flex items-center gap-3 transition-colors ${i <= step ? 'text-ink' : 'text-mute'}`}>
                    {i < step ? <CheckCircle2 className="w-5 h-5 text-cyan" /> : i === step ? <Loader2 className="w-5 h-5 text-cyan animate-spin" /> : <span className="w-5 h-5 rounded-full border border-line" />}{s}
                  </li>
                ))}
              </ol>
            ) : result ? (
              <div className="animate-rise">
                <div className="flex items-center gap-5">
                  <Ring value={result.confidence} color={tone} label={`${Math.round(result.confidence * 100)} percent sure`}>
                    <span className="font-num text-4xl font-semibold leading-none tabular-nums">{Math.round(result.confidence * 100)}%</span><span className="text-sm text-mute">sure</span>
                  </Ring>
                  <div>
                    <div className="font-num text-2xl font-semibold flex items-center gap-2" style={{ color: tone }}>
                      {result.cyclone ? 'Cyclone' : <><CircleSlash2 className="w-5 h-5" />No cyclone</>}{close && <span className="text-base font-medium">, uncertain</span>}
                    </div>
                    <p className="text-sm text-soft mt-1">
                      {result.cyclone ? (result.detections.length > 1 ? `${result.detections.length} systems found in the image.` : 'One system found, marked on the image.') : `The strongest signal in the image reached only ${Math.round(result.cyclone_probability * 100)}%.`}
                    </p>
                  </div>
                </div>
                {best && (
                  <>
                    <h3 className="text-sm font-medium text-soft mt-5 mb-2">Characteristics{result.detections.length > 1 ? ' of the clearest system' : ''}</h3>
                    <div className="grid grid-cols-2 gap-2.5">
                      <Stat label="Eye" value={best.pattern.eye ? 'Visible' : 'Not seen'} note={best.pattern.eye ? 'Dark centre in a bright ring' : 'May be covered or not formed'} />
                      <Stat label="Symmetry" value={best.pattern.symmetry_pct} unit="%" note={best.pattern.symmetry_pct > 65 ? 'Even all round' : 'Lopsided cloud'} />
                      <Stat label="Dense cloud" value={best.pattern.cloud_cover_pct} unit="%" note="Of the marked area" />
                      <Stat label="Position" value={`${Math.round(best.x * 100)}, ${Math.round(best.y * 100)}`} unit="%" note="From left and top" />
                    </div>
                  </>
                )}
                {close && <p className="text-sm text-amber mt-3">This is close to the 50% line. Treat it as a maybe, and check another image or a later one.</p>}
                {result.notes?.map((n) => <p key={n} className="text-sm text-amber mt-3">{n}</p>)}
                <p className="text-sm text-mute mt-4">A picture alone does not say how warm the cloud is or how large the area is, so wind speed cannot be read from it. For that, use Live Monitoring or Cyclone Identification.</p>
              </div>
            ) : <p className="text-mute text-sm py-10 text-center">{image ? 'Ready. Press Analyze image.' : 'Results appear here.'}</p>}
          </Panel>

          {metrics && (
            <Panel title="How reliable is it?" subtitle={`${metrics.scenes.toLocaleString('en')} unseen scenes from ${metrics.test_seasons.join(' to ')}`} action={<div className="flex gap-3"><Key color={C.model} label="Cyclone" kind="band" /><Key color="#5f7a88" label="None" kind="band" /></div>}>
              <div className="grid grid-cols-3 gap-2.5 mb-3">
                <Stat label="Right answer" value={`${metrics.accuracy_pct}%`} />
                <Stat label="Cyclones found" value={`${metrics.detection_rate_pct}%`} />
                <Stat label="False alarms" value={`${metrics.false_alarm_pct}%`} />
              </div>
              <ConfidenceChart metrics={metrics} height={150} />
              <table className="w-full mt-3"><tbody className="tabular-nums">
                {metrics.by_strength.map((g) => <tr key={g.group}><td className="td">{g.group}</td><td className="td text-right">{g.detected_pct}% found</td></tr>)}
              </tbody></table>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
};
