import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { MultiPolygon } from 'geojson';
import type { GeometryCollection, Topology } from 'topojson-specification';
import { CycloneDetail, CycloneSummary } from '../types';
import { BASINS, fmtDayHour, stormTitle } from '../lib/format';

const SCALE: [number, string, string][] = [
  [137, '#f43f5e', 'Cat 5'], [113, '#c084fc', 'Cat 4'], [96, '#f87171', 'Cat 3'], [83, '#fb923c', 'Cat 2'],
  [64, '#facc15', 'Cat 1'], [34, '#34d399', 'Tropical storm'], [0, '#60a5fa', 'Depression']
];
const colorOf = (v: number) => SCALE.find(([min]) => v >= min)![1];

/** Keep a track continuous across the date line. */
const unwrap = (track: [number, number][]): [number, number][] => {
  let prev = track[0]?.[1] ?? 0;
  return track.map(([lat, lon]) => {
    while (lon - prev > 180) lon -= 360;
    while (lon - prev < -180) lon += 360;
    prev = lon;
    return [lat, lon];
  });
};

/** Coastlines ship with the app: no tile server, no key, works offline. */
async function addBasemap(m: L.Map) {
  const [{ default: atlas }, { feature }] = await Promise.all([import('world-atlas/land-50m.json'), import('topojson-client')]);
  const topo = atlas as unknown as Topology<{ land: GeometryCollection }>;
  const land = feature(topo, topo.objects.land).features.flatMap((f) => (f.geometry as MultiPolygon).coordinates).map((rings) =>
    rings.map((ring) => {
      // The atlas stitches shapes across the date line. Unroll them so no edge spans the whole map.
      const pts = unwrap(ring.map(([lon, lat]) => [lat, lon]));
      const [first, end] = [pts[0], pts[pts.length - 1]];
      return Math.abs(end[1] - first[1]) > 180 ? [...pts, [-85, end[1]], [-85, first[1]]] : pts; // Antarctica circles the pole
    })
  );
  if (!m.getContainer().isConnected) return;
  m.createPane('land').style.zIndex = '200';
  const renderer = L.canvas({ pane: 'land', padding: 0.5 });
  // Copies either side keep land under tracks that cross the date line
  for (const shift of [-360, 0, 360]) {
    const shifted = land.map((rings) => rings.map((ring) => ring.map(([lat, lon]) => L.latLng(lat, lon + shift))));
    L.polygon(shifted, { pane: 'land', renderer, interactive: false, color: '#33435f', weight: 0.7, fillColor: '#18233a', fillOpacity: 1 }).addTo(m);
  }
  m.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>').addAttribution('Natural Earth');
}

/** Storm names come from data files, so tooltips are built as text, never as HTML. */
const text = (...lines: string[]) => {
  const el = document.createElement('div');
  lines.forEach((l, i) => {
    const row = document.createElement('div');
    row.textContent = l;
    if (i === 0) row.style.fontWeight = '600';
    el.append(row);
  });
  return el;
};

interface CycloneMapProps {
  cyclones: CycloneSummary[];
  selected?: CycloneDetail | null;
  onSelectCyclone: (id: string) => void;
}

export const CycloneMap: React.FC<CycloneMapProps> = ({ cyclones, selected, onSelectCyclone }) => {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map>();
  const layers = useRef<L.LayerGroup>();
  const fitted = useRef('');

  useEffect(() => {
    const m = L.map(box.current!, { center: [15, 60], zoom: 2, minZoom: 1, maxZoom: 9, zoomSnap: 0.25, zoomControl: false, preferCanvas: true });
    L.control.zoom({ position: 'bottomright' }).addTo(m);
    addBasemap(m).catch((e) => console.error('Basemap failed to load', e));
    layers.current = L.layerGroup().addTo(m);
    map.current = m;
    const resize = new ResizeObserver(() => m.invalidateSize());
    resize.observe(box.current!);
    return () => {
      resize.disconnect();
      m.remove();
      fitted.current = '';
    };
  }, []);

  useEffect(() => {
    const m = map.current!;
    const g = layers.current!.clearLayers();

    if (selected) {
      const pts = unwrap(selected.history.map((h) => [h.latitude, h.longitude]));
      const n = selected.fix_index;
      L.polyline(pts.slice(n), { color: '#7d8aa3', weight: 1.5, dashArray: '3 5' }).addTo(g);
      L.polyline(pts.slice(0, n + 1), { color: '#cbd5e1', weight: 2 }).addTo(g);
      selected.history.forEach((h, i) => {
        if (i === n) return;
        L.circleMarker(pts[i], { radius: i < n ? 4 : 2.5, fillColor: colorOf(h.vmax), color: '#0b101b', weight: 1, fillOpacity: i < n ? 0.95 : 0.5 })
          .bindTooltip(text(`${h.vmax} kt`, `${fmtDayHour(h.time)} UTC`))
          .addTo(g);
      });
      if (selected.current_r35) {
        L.circle(pts[n], { radius: selected.current_r35 * 1852, color: '#fbbf24', weight: 1.5, fillOpacity: 0.1 }).addTo(g);
      }
      L.circleMarker(pts[n], { radius: 8, fillColor: selected.intensity_color, color: '#fff', weight: 2, fillOpacity: 1 })
        .bindTooltip(text(`${selected.current_vmax} kt now`, `${fmtDayHour(selected.current_time)} UTC`))
        .addTo(g);
      // Refit for a new storm only, so scrubbing the replay does not fight the user's own panning
      if (fitted.current !== selected.cyclone_id) {
        fitted.current = selected.cyclone_id;
        m.fitBounds(L.latLngBounds(pts).pad(0.15), { maxZoom: 6, animate: false });
      }
      return;
    }

    // Frame the whole archive once. Later filtering keeps the user's own view.
    if (cyclones.length && fitted.current !== 'archive') {
      fitted.current = 'archive';
      m.fitBounds(L.latLngBounds(cyclones.flatMap((c) => unwrap(c.track))), { animate: false, padding: [20, 20] });
    }
    cyclones.forEach((c) => {
      const pts = unwrap(c.track);
      const color = colorOf(c.peak_vmax);
      const line = L.polyline(pts, { color, weight: 2, opacity: 0.65 }).addTo(g);
      const peak = L.circleMarker([c.current_latitude, c.current_longitude], { radius: 5 + c.peak_vmax / 30, fillColor: color, color: '#0b101b', weight: 1.5, fillOpacity: 0.95 }).addTo(g);
      const tip = () => text(`${stormTitle(c)} ${c.season}`, `Peak ${c.peak_vmax} kt, ${BASINS[c.basin] ?? c.basin}`);
      [line, peak].forEach((l) => {
        l.bindTooltip(tip(), { sticky: true });
        l.on('click', () => onSelectCyclone(c.cyclone_id));
        l.on('mouseover', () => line.setStyle({ weight: 4, opacity: 1 }));
        l.on('mouseout', () => line.setStyle({ weight: 2, opacity: 0.65 }));
      });
    });
  }, [cyclones, selected, onSelectCyclone]);

  return (
    <div className="relative w-full h-full rounded overflow-hidden border border-line">
      <div ref={box} className="absolute inset-0" />
      <ul className="absolute bottom-2 left-2 z-[400] bg-panel/90 border border-line rounded px-2.5 py-1.5 text-xs text-slate-300 flex flex-wrap gap-x-3 gap-y-1 max-w-[calc(100%-4rem)]">
        {[...SCALE].reverse().map(([, color, label]) => (
          <li key={label} className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: color }} />
            {label}
          </li>
        ))}
      </ul>
    </div>
  );
};
