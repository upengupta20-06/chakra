import L from 'leaflet';

export interface Vortex {
  lat: number;
  lon: number;
  vmax: number; // kt
  r34: number | null; // nautical miles
  rmw: number | null; // nautical miles
}

const NM = 1.852;
const COLORS: [number, [number, number, number]][] = [
  [0, [111, 168, 220]], [34, [205, 222, 238]], [64, [243, 221, 139]], [96, [242, 182, 90]], [130, [240, 96, 77]]
];
const tint = (kt: number) => {
  const i = Math.max(1, COLORS.findIndex(([v]) => v >= kt) === -1 ? COLORS.length - 1 : COLORS.findIndex(([v]) => v >= kt));
  const [a, b] = [COLORS[i - 1], COLORS[i]];
  const f = Math.max(0, Math.min(1, (kt - a[0]) / (b[0] - a[0])));
  return `rgb(${a[1].map((c, k) => Math.round(c + (b[1][k] - c) * f)).join(',')})`;
};

/**
 * Wind circulation drawn as moving particles. Speeds follow a Holland (1980)
 * profile fitted to the storm's peak wind, radius of maximum wind and gale
 * radius, so it shows analysed structure, not measured wind at each point.
 */
export class WindLayer extends L.Layer {
  private canvas!: HTMLCanvasElement;
  private frame = 0;
  private dots: { r: number; a: number; age: number; x?: number; y?: number }[] = [];
  private storm: Vortex | null = null;
  private b = 1.3;
  private rmw = 40;
  private reach = 500;
  private moving = false;

  onAdd(map: L.Map) {
    this.canvas = L.DomUtil.create('canvas', '', map.getPane('wind'));
    this.canvas.style.position = 'absolute';
    map.on('move zoom resize viewreset', this.place, this);
    map.on('zoomstart', this.pause, this);
    map.on('zoomend', this.resume, this);
    this.place();
    this.tick();
    return this;
  }

  onRemove(map: L.Map) {
    cancelAnimationFrame(this.frame);
    map.off('move zoom resize viewreset', this.place, this);
    map.off('zoomstart', this.pause, this);
    map.off('zoomend', this.resume, this);
    this.canvas.remove();
    return this;
  }

  setStorm(storm: Vortex | null) {
    this.storm = storm;
    if (!storm) return;
    this.rmw = Math.max(18, (storm.rmw ?? Math.max(15, 55 - storm.vmax * 0.25)) * NM);
    const r34 = storm.r34 ? storm.r34 * NM : 0;
    // Pick the profile shape that puts gale-force wind at the analysed gale radius
    this.b = 1.3;
    if (r34 > this.rmw * 1.3 && storm.vmax > 36) {
      let best = Infinity;
      for (let b = 0.7; b <= 2.5; b += 0.05) {
        const miss = Math.abs(this.speed(r34, b) - 34);
        if (miss < best) [best, this.b] = [miss, b];
      }
    }
    this.reach = Math.max(260, Math.min(750, (r34 || 160) * 1.7));
    if (!this.dots.length) this.dots = Array.from({ length: 1100 }, () => this.spawn(true));
  }

  private speed(r: number, b = this.b) {
    const x = (this.rmw / Math.max(r, 1)) ** b;
    return (this.storm?.vmax ?? 0) * Math.sqrt(x * Math.exp(1 - x));
  }

  private spawn(anyAge = false) {
    return { r: this.reach * Math.sqrt(0.004 + Math.random() * 0.996), a: Math.random() * 2 * Math.PI, age: anyAge ? Math.random() * 90 : 0 };
  }

  private pause() {
    this.moving = true;
    this.clear();
  }

  private resume() {
    this.moving = false;
    this.place();
  }

  private clear() {
    this.canvas.getContext('2d')?.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.dots.forEach((d) => (d.x = undefined));
  }

  private place() {
    const size = this._map.getSize();
    if (this.canvas.width !== size.x || this.canvas.height !== size.y) {
      this.canvas.width = size.x;
      this.canvas.height = size.y;
    }
    L.DomUtil.setPosition(this.canvas, this._map.containerPointToLayerPoint([0, 0]));
    this.clear();
  }

  private tick = () => {
    this.frame = requestAnimationFrame(this.tick);
    const ctx = this.canvas.getContext('2d');
    const s = this.storm;
    if (!ctx || this.moving || document.hidden) return;
    // Fade old trails without painting over the map
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = 'rgba(0,0,0,0.93)';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.globalCompositeOperation = 'source-over';
    if (!s) return;

    const south = s.lat < 0;
    const centre = this._map.latLngToContainerPoint([s.lat, s.lon]);
    const edge = this._map.latLngToContainerPoint([s.lat + 1, s.lon]);
    const pxPerKm = Math.hypot(edge.x - centre.x, edge.y - centre.y) / 111.2;
    ctx.lineWidth = 1.3;
    for (let i = 0; i < this.dots.length; i++) {
      const d = this.dots[i];
      const v = this.speed(d.r);
      const step = Math.min(v * 0.075, d.r * 0.09); // km per frame, eased near the eye
      d.a += ((south ? -1 : 1) * step) / d.r;
      d.r -= step * (d.r > this.rmw ? 0.22 : 0); // spiral in towards the eyewall
      const x = centre.x + Math.cos(d.a) * d.r * pxPerKm;
      const y = centre.y - Math.sin(d.a) * d.r * pxPerKm;
      if (d.x !== undefined && d.y !== undefined) {
        ctx.strokeStyle = tint(v);
        ctx.globalAlpha = Math.min(1, d.age / 12) * (0.35 + 0.65 * Math.min(1, v / 64)) * Math.min(1, (this.reach - d.r) / 60 + 0.15);
        ctx.beginPath();
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(x, y);
        ctx.stroke();
      }
      d.x = x;
      d.y = y;
      if (++d.age > 110 || d.r < this.rmw * 0.8) this.dots[i] = this.spawn();
    }
    ctx.globalAlpha = 1;
  };
}
