import L from 'leaflet';
import type { MultiPolygon } from 'geojson';
import type { GeometryCollection, Topology } from 'topojson-specification';

type LatLon = [number, number];

/** Keep a line continuous across the date line. */
export const unwrap = (track: LatLon[], from?: number): LatLon[] => {
  let prev = from ?? track[0]?.[1] ?? 0;
  return track.map(([lat, lon]) => {
    while (lon - prev > 180) lon -= 360;
    while (lon - prev < -180) lon += 360;
    prev = lon;
    return [lat, lon];
  });
};

/** World views run from Africa eastward to the Atlantic, so no ocean basin is cut in two. */
export const east = (lon: number) => (lon < 20 ? lon + 360 : lon);

export const worldView = (map: L.Map) => map.setView([4, 200], Math.max(1.5, Math.log2(map.getSize().x / 256) - 0.05), { animate: false });

let cache: Promise<LatLon[][][]> | null = null;

/** Coastlines ship with the portal: no tile server, no key, works offline. */
const coastlines = () =>
  (cache ??= Promise.all([import('world-atlas/land-50m.json'), import('topojson-client')]).then(([{ default: atlas }, { feature }]) => {
    const topo = atlas as unknown as Topology<{ land: GeometryCollection }>;
    return feature(topo, topo.objects.land).features.flatMap((f) => (f.geometry as MultiPolygon).coordinates).map((rings) =>
      rings.map((ring) => {
        // The atlas stitches shapes across the date line. Unroll them so no edge spans the whole map.
        const pts = unwrap(ring.map(([lon, lat]) => [lat, lon] as LatLon));
        const [first, end] = [pts[0], pts[pts.length - 1]];
        // Antarctica circles the pole
        return Math.abs(end[1] - first[1]) > 180 ? [...pts, [-85, end[1]] as LatLon, [-85, first[1]] as LatLon] : pts;
      })
    );
  }));

export async function addLand(map: L.Map): Promise<{ satellite: (on: boolean) => void }> {
  const land = await coastlines();
  const shapes: L.Polygon[] = [];
  if (map.getPane('land')) {
    const renderer = L.canvas({ pane: 'land', padding: 0.5 });
    // Copies either side keep land under tracks that cross the date line
    for (const shift of [-360, 0, 360]) {
      shapes.push(L.polygon(land.map((rings) => rings.map((r) => r.map(([lat, lon]) => L.latLng(lat, lon + shift)))), {
        pane: 'land', renderer, interactive: false, color: '#3f566d', weight: 0.8, fillColor: '#0f2032', fillOpacity: 1
      }).addTo(map));
    }
  }
  return {
    // Over a satellite image only the outline is wanted
    satellite: (on) => shapes.forEach((s) => s.setStyle(on ? { fillOpacity: 0, color: '#c9a56a', weight: 0.7 } : { fillOpacity: 1, color: '#3f566d', weight: 0.8 }))
  };
}

export function createMap(el: HTMLElement): L.Map {
  const map = L.map(el, { center: [12, 78], zoom: 2.5, minZoom: 1.5, maxZoom: 9, zoomSnap: 0.25, zoomControl: false, preferCanvas: true, worldCopyJump: false });
  L.control.zoom({ position: 'bottomright' }).addTo(map);
  map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>').addAttribution('Natural Earth, NOAA');
  for (const [name, z] of [['mosaic', 190], ['regions', 195], ['land', 200], ['cloud', 300], ['wind', 420]] as const) {
    const pane = map.createPane(name);
    pane.style.zIndex = String(z);
    pane.style.pointerEvents = 'none';
  }
  return map;
}

/** Storm names come from data files, so tooltips are built as text, never as HTML. */
export const tip = (...lines: string[]) => {
  const el = document.createElement('div');
  lines.filter(Boolean).forEach((l, i) => {
    const row = document.createElement('div');
    row.textContent = l;
    if (i === 0) row.style.fontWeight = '600';
    el.append(row);
  });
  return el;
};

const ARMS = '<path d="M16 8.5a7.5 7.5 0 0 0-7.5 7.5c0 5 3.6 9.4 9 10.5M16 23.5a7.5 7.5 0 0 0 7.5-7.5c0-5-3.6-9.4-9-10.5"/>';

export const stormIcon = (color: string, south: boolean, size = 34) =>
  L.divIcon({
    className: '',
    iconSize: [size, size],
    html: `<div class="storm-mark${south ? ' south' : ''}" style="color:${color};width:${size}px;height:${size}px"><i></i><svg viewBox="0 0 32 32" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><circle cx="16" cy="16" r="3.4" fill="currentColor"/>${ARMS}</svg></div>`
  });

/**
 * Outline that encloses the error circles along a path: the forecast cone.
 * Each side touches the circles where their common tangent does, so the outline
 * stays smooth even where the circles grow faster than the storm moves.
 */
export function cone(points: { lat: number; lon: number; km: number }[]): LatLon[] {
  const steps: { x: number; y: number; km: number }[] = [];
  const o = points[0];
  const k = Math.cos((o.lat * Math.PI) / 180);
  const flat = points.map((p) => ({ x: (p.lon - o.lon) * 111.2 * k, y: (p.lat - o.lat) * 111.2, km: p.km }));
  flat.forEach((p, i) => {
    if (!i) return steps.push(p);
    const a = flat[i - 1];
    for (let n = 1; n <= 10; n++) steps.push({ x: a.x + ((p.x - a.x) * n) / 10, y: a.y + ((p.y - a.y) * n) / 10, km: a.km + ((p.km - a.km) * n) / 10 });
  });
  const back = (x: number, y: number): LatLon => [o.lat + y / 111.2, o.lon + x / 111.2 / k];
  const left: LatLon[] = [];
  const right: LatLon[] = [];
  let end = { heading: 0, open: Math.PI / 2 };
  steps.forEach((p, i) => {
    const a = steps[Math.max(0, i - 2)];
    const b = steps[Math.min(steps.length - 1, i + 2)];
    const run = Math.hypot(b.x - a.x, b.y - a.y);
    if (run < 1) return;
    const heading = Math.atan2(b.y - a.y, b.x - a.x);
    const grow = (b.km - a.km) / run;
    end = { heading, open: Math.acos(-Math.max(-0.97, Math.min(0.97, grow))) };
    // Keep a side point only if no other circle covers it
    const add = (side: LatLon[], angle: number) => {
      const [x, y] = [p.x + p.km * Math.cos(angle), p.y + p.km * Math.sin(angle)];
      if (steps.every((q) => Math.hypot(x - q.x, y - q.y) >= q.km - 0.5)) side.push(back(x, y));
    };
    add(left, heading + end.open);
    add(right, heading - end.open);
  });
  const last = steps[steps.length - 1];
  const cap = Array.from({ length: 25 }, (_, n) => {
    const angle = end.heading + end.open - (2 * end.open * n) / 24;
    return back(last.x + last.km * Math.cos(angle), last.y + last.km * Math.sin(angle));
  });
  return [...left, ...cap, ...right.reverse()];
}

/** The six monitored basins. Drawn under the land, so the coast trims them. */
export const REGIONS: Record<string, LatLon[]> = {
  NIO: [[0.5, 42], [31, 42], [31, 90], [18, 99], [8, 99], [0.5, 103]],
  WPAC: [[0.5, 103.6], [8, 99.6], [18, 99.6], [31, 110], [44, 128], [44, 179.5], [0.5, 179.5]],
  ATLN: [[0.5, -46], [8, -62], [8.4, -77.2], [9.2, -79.8], [10.6, -84], [15, -88.6], [17.5, -93], [19, -98], [31, -101], [46, -75], [46, -9], [0.5, -9]],
  EPAC: [[0.5, -179.5], [33, -179.5], [33, -112], [20, -101], [17.2, -94.6], [14.8, -89.6], [10.4, -84.8], [8.8, -80.2], [7.8, -77.6], [0.5, -77]],
  SIO: [[-0.5, 30], [-41, 24], [-41, 134.5], [-0.5, 134.5]],
  SPAC: [[-0.5, 135.5], [-41, 135.5], [-41, 286], [-0.5, 280]]
};
