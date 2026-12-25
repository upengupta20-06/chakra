import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { CycloneDetail, HistoryTrack, LiveScan, PathForecast, RegionAlert } from '../../types';
import { cloudUrl, mosaicUrl } from '../../services/api';
import { BASINS, fmtDayHour, latLon, stormTitle, zoneLabel } from '../../lib/format';
import { LEVELS, gradeOf } from '../../lib/chart';
import { useSettings } from '../../lib/settings';
import { REGIONS, addLand, cone, createMap, east, stormIcon, tip, unwrap, worldView } from './basemap';
import { WindLayer } from './WindLayer';

export interface Layers {
  cloud: boolean;
  wind: boolean;
  path: boolean;
  regions: boolean;
}

interface StormMapProps {
  storm?: CycloneDetail | null;
  path?: PathForecast | null;
  scan?: LiveScan | null;
  record?: HistoryTrack | null;
  formations?: { id: string; name: string; lat: number; lon: number; peak: number; year: number }[];
  regions?: RegionAlert[];
  layers?: Partial<Layers>;
  selected?: string | null;
  onSelect?: (id: string) => void;
  onLocation?: (lat: number, lon: number) => void;
  className?: string;
  children?: React.ReactNode;
}

const HALF = 64 * 0.07; // half-width of an archived frame, degrees

export const StormMap: React.FC<StormMapProps> = ({
  storm, path, scan, record, formations, regions, layers, selected, onSelect, onLocation, className = '', children
}) => {
  const show = { cloud: true, wind: true, path: true, regions: true, ...layers };
  const { settings } = useSettings();
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map>();
  const marks = useRef<L.LayerGroup>();
  const areas = useRef<L.LayerGroup>();
  const wind = useRef<WindLayer>();
  const cloud = useRef<L.ImageOverlay>();
  const mosaic = useRef<L.ImageOverlay[]>([]);
  const land = useRef<{ satellite: (on: boolean) => void }>();
  const framed = useRef('');
  const [ready, setReady] = useState(false);
  const pick = useRef({ onSelect, onLocation });
  pick.current = { onSelect, onLocation };

  useEffect(() => {
    const m = createMap(box.current!);
    map.current = m;
    areas.current = L.layerGroup().addTo(m);
    marks.current = L.layerGroup().addTo(m);
    m.on('click', (e) => pick.current.onLocation?.(e.latlng.lat, e.latlng.wrap().lng));
    let live = true;
    addLand(m).then((l) => {
      if (!live) return;
      land.current = l;
      setReady(true);
    }).catch((e) => console.error('Coastlines failed to load', e));
    const resize = new ResizeObserver(() => m.invalidateSize());
    resize.observe(box.current!);
    return () => {
      live = false;
      resize.disconnect();
      m.remove();
      wind.current = undefined;
      cloud.current = undefined;
      mosaic.current = [];
      framed.current = '';
    };
  }, []);

  // Live mosaic, with copies so panning past the date line never shows a seam
  const mosaicOn = !!scan && show.cloud && !storm;
  useEffect(() => {
    const m = map.current!;
    mosaic.current.forEach((o) => o.remove());
    mosaic.current = [];
    if (mosaicOn && scan) {
      const [[s, w], [n, e]] = scan.bounds;
      mosaic.current = [-360, 0, 360].map((k) => L.imageOverlay(mosaicUrl(scan.time), [[s, w + k], [n, e + k]], { pane: 'mosaic', opacity: 0.92 }).addTo(m));
    }
    land.current?.satellite(mosaicOn);
  }, [mosaicOn, scan?.time, ready]);

  // Archived cloud frame. The old frame stays until the new one has loaded, so replay never blinks
  useEffect(() => {
    const m = map.current!;
    if (!storm || !show.cloud) {
      cloud.current?.remove();
      cloud.current = undefined;
      return;
    }
    const { current_latitude: la, current_longitude: lo } = storm;
    const lon = unwrap(storm.history.map((h) => [h.latitude, h.longitude]))[storm.fix_index]?.[1] ?? lo;
    const next = L.imageOverlay(cloudUrl(storm.cyclone_id, storm.current_time), [[la - HALF, lon - HALF], [la + HALF, lon + HALF]], { pane: 'cloud', opacity: 0 }).addTo(m);
    const prev = cloud.current;
    cloud.current = next;
    let live = true;
    next.on('load', () => {
      if (!live) return;
      next.setOpacity(0.95);
      prev?.setOpacity(0);
      window.setTimeout(() => prev?.remove(), 550);
    });
    next.on('error', () => prev?.remove());
    return () => {
      live = false;
    };
  }, [storm?.cyclone_id, storm?.current_time, show.cloud]);

  useEffect(() => {
    const m = map.current!;
    const wanted = !!storm && show.wind && settings.animations;
    if (!wanted) {
      wind.current?.remove();
      wind.current = undefined;
      return;
    }
    if (!wind.current) wind.current = new WindLayer().addTo(m) as WindLayer;
    const lon = unwrap(storm!.history.map((h) => [h.latitude, h.longitude]))[storm!.fix_index][1];
    wind.current.setStorm({ lat: storm!.current_latitude, lon, vmax: storm!.current_vmax, r34: storm!.current_r35, rmw: storm!.current_rmw });
  }, [storm, show.wind, settings.animations]);

  useEffect(() => {
    const g = areas.current!.clearLayers();
    if (!show.regions || !regions) return;
    for (const a of regions) {
      const color = a.level === 'GREEN' ? '#6FA8DC' : LEVELS[a.level].color;
      const shape = REGIONS[a.basin];
      for (const k of [-360, 0, 360]) {
        L.polygon(shape.map(([la, lo]) => [la, lo + k] as [number, number]), {
          pane: 'regions', smoothFactor: 2, color, weight: 1, opacity: a.level === 'GREEN' ? 0.22 : 0.6, dashArray: '2 5',
          fillColor: color, fillOpacity: a.level === 'GREEN' ? 0.03 : 0.08, interactive: false
        }).addTo(g);
      }
    }
  }, [regions, show.regions]);

  useEffect(() => {
    const m = map.current!;
    const g = marks.current!.clearLayers();
    const frame = (key: string, pts: [number, number][], zoom = 6) => {
      if (framed.current === key || !pts.length) return;
      const first = framed.current === '';
      framed.current = key;
      const b = L.latLngBounds(pts);
      if (first || !settings.animations) m.fitBounds(b, { maxZoom: zoom, padding: [36, 36], animate: false });
      else m.flyToBounds(b, { maxZoom: zoom, padding: [36, 36], duration: 1.1 });
    };

    if (storm) {
      const pts = unwrap(storm.history.map((h) => [h.latitude, h.longitude]));
      const n = storm.fix_index;
      const here = pts[n];
      const grade = gradeOf(storm.current_vmax);
      L.polyline(pts.slice(0, n + 1), { color: '#E9B567', weight: 2.8, opacity: 1 }).addTo(g);
      if (show.path && path) {
        const next = unwrap(path.points.map((p) => [p.latitude, p.longitude]), here[1]);
        const nodes = [{ lat: here[0], lon: here[1], km: 15 }, ...path.points.map((p, i) => ({ lat: next[i][0], lon: next[i][1], km: p.radius_km }))];
        L.polygon(cone(nodes), { color: '#F6F1E7', weight: 1, opacity: 0.45, fillColor: '#CFDDEB', fillOpacity: 0.11, interactive: false }).addTo(g);
        L.polyline([here, ...next], { color: '#F6F1E7', weight: 2.5, dashArray: '7 7' }).addTo(g);
        path.points.forEach((p, i) => {
          L.circleMarker(next[i], { radius: 5, color: '#F6F1E7', weight: 2, fillColor: '#000911', fillOpacity: 1 })
            .bindTooltip(tip(`Projected, +${p.lead_h} h`, `${fmtDayHour(p.valid_time)} ${zoneLabel()}`, `Two in three storms fall within ${p.radius_km} km`, p.observed ? `This one was ${p.observed.error_km} km off` : ''))
            .addTo(g);
        });
      }
      // What came later is drawn faintly: it is there to judge the projection, not to give it away
      L.polyline(pts.slice(n), { color: '#8DB8E8', weight: 2, opacity: 0.95, dashArray: '1 5' }).addTo(g);
      storm.history.forEach((h, i) => {
        if (i === n) return;
        const past = i < n;
        L.circleMarker(pts[i], { radius: past ? 3.8 : 2.4, fillColor: past ? gradeOf(h.vmax).color : '#8DB8E8', color: '#000911', weight: 1, fillOpacity: past ? 1 : 0.7 })
          .bindTooltip(tip(`${fmtDayHour(h.time)} ${zoneLabel()}`, `${h.vmax} kt, ${latLon(h.latitude, h.longitude)}`, past ? '' : 'Later position (observed)'))
          .addTo(g);
      });
      if (storm.current_r35) {
        L.circle(here, { radius: storm.current_r35 * 1852, color: '#F3DD8B', weight: 1.2, opacity: 0.75, fillOpacity: 0.04, interactive: false }).addTo(g);
      }
      if (storm.current_vmax >= 64) {
        const core = storm.current_r35 ? Math.min(0.55, 0.25 + storm.current_vmax / 600) * storm.current_r35 : 50;
        L.circle(here, { radius: core * 1852, color: '#F0604D', weight: 1.4, opacity: 0.85, fillColor: '#F0604D', fillOpacity: 0.07, interactive: false }).addTo(g);
      }
      L.marker(here, { icon: stormIcon(grade.color, here[0] < 0, 30), zIndexOffset: 500 })
        .bindTooltip(tip(`${stormTitle(storm)}, ${storm.current_vmax} kt`, `${fmtDayHour(storm.current_time)} ${zoneLabel()}`, latLon(here[0], here[1])))
        .addTo(g);
      frame(storm.cyclone_id, pts.map(([a, b]) => [a, b] as [number, number]), 6);
      return;
    }

    if (scan) {
      scan.storms.forEach((s) => {
        const sure = s.confidence >= 0.5;
        const color = sure ? s.intensity_color : '#F3DD8B';
        const lon = east(s.lon);
        const here: [number, number] = [s.lat, lon];
        const past = unwrap(s.past.map((p) => [p.lat, p.lon]), lon);
        if (sure) {
          if (past.length) L.polyline([here, ...past], { color: '#E9B567', weight: 2.2, opacity: 1 }).addTo(g);
          past.forEach((p, i) => L.circleMarker(p, { radius: 3, color: '#000911', weight: 1, fillColor: '#E9B567', fillOpacity: 1 }).bindTooltip(tip(`${fmtDayHour(s.past[i].time)} ${zoneLabel()}`, 'Earlier detection')).addTo(g));
          if (show.path && s.path.length) {
            const next = unwrap(s.path.map((p) => [p.latitude, p.longitude]), lon);
            L.polygon(cone([{ lat: s.lat, lon, km: 30 }, ...s.path.map((p, i) => ({ lat: next[i][0], lon: next[i][1], km: p.radius_km }))]), {
              color: '#F6F1E7', weight: 1, opacity: 0.45, fillColor: '#CFDDEB', fillOpacity: 0.12, interactive: false
            }).addTo(g);
            L.polyline([here, ...next], { color: '#F6F1E7', weight: 2, dashArray: '7 7' }).addTo(g);
          }
        }
        const d = s.half_deg;
        L.rectangle([[s.lat - d, lon - d], [s.lat + d, lon + d]], { color, weight: selected === s.id ? 2.5 : 1.3, opacity: sure ? 0.95 : 0.7, dashArray: sure ? undefined : '4 4', fillOpacity: 0.03 })
          .bindTooltip(tip(sure ? `Cyclone detected, ${Math.round(s.confidence * 100)}%` : `Possible system, ${Math.round(s.confidence * 100)}%`, `${latLon(s.lat, s.lon)}, ${s.region}`, sure ? `About ${s.vmax} kt (${s.vmax_range[0]} to ${s.vmax_range[1]})` : 'Below the detection threshold'))
          .on('click', () => pick.current.onSelect?.(s.id))
          .addTo(g);
        if (sure) L.marker(here, { icon: stormIcon(color, s.lat < 0, 30) }).on('click', () => pick.current.onSelect?.(s.id)).addTo(g);
      });
      if (framed.current === '') {
        framed.current = 'world';
        worldView(m);
      }
      const s = scan.storms.find((x) => x.id === selected);
      if (s) frame(s.id, [[s.lat - 11, east(s.lon) - 14], [s.lat + 11, east(s.lon) + 14]]);
      return;
    }

    formations?.forEach((f) => {
      const grade = gradeOf(f.peak);
      L.circleMarker([f.lat, east(f.lon)], { radius: 2.6 + f.peak / 45, color: grade.color, weight: record?.id === f.id ? 2.5 : 0.8, fillColor: grade.color, fillOpacity: record ? 0.2 : 0.5, opacity: record ? 0.35 : 0.9 })
        .bindTooltip(tip(`${f.name} ${f.year}`, `Formed here, peaked at ${f.peak} kt`))
        .on('click', () => pick.current.onSelect?.(f.id))
        .addTo(g);
    });
    if (record) {
      const pts = unwrap(record.track.map(([a, b]) => [a, b]), east(record.track[0][1]));
      pts.slice(1).forEach((p, i) => L.polyline([pts[i], p], { color: gradeOf(record.track[i + 1][2]).color, weight: 3.5 }).addTo(g));
      pts.forEach((p, i) => L.circleMarker(p, { radius: 3, color: '#000911', weight: 1, fillColor: gradeOf(record.track[i][2]).color, fillOpacity: 1 }).bindTooltip(tip(`${record.track[i][2]} kt`, latLon(p[0], p[1]))).addTo(g));
      frame(record.id, pts, 6);
    } else if (framed.current === '') {
      framed.current = 'world';
      worldView(m);
    }
  }, [storm, path, scan, record, formations, selected, show.path, settings.animations]);

  return (
    <div className={`relative overflow-hidden rounded-lg border border-line ${className}`}>
      <div ref={box} className="absolute inset-0" aria-label={storm ? `Map of ${stormTitle(storm)}, ${BASINS[storm.basin]}` : 'Map of monitored regions'} />
      {children}
    </div>
  );
};
