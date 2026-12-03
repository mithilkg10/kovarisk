import { useEffect, useRef } from 'react';
import { landDots } from './land';

/**
 * Background world globe in the style of the ABHEDYA console: a dark planet with the
 * continents in dots, a faint graticule, a standing network of routes into London and
 * live payment signals travelling over it. Cleared signals land in the account colour,
 * stopped ones in red. Canvas only, never interactive, pauses when the tab is hidden.
 */
const CITIES: [string, number, number][] = [
  ['London', 51.5, -0.1], ['New York', 40.7, -74], ['Toronto', 43.7, -79.4], ['Sao Paulo', -23.5, -46.6],
  ['Lagos', 6.5, 3.4], ['Johannesburg', -26.2, 28], ['Frankfurt', 50.1, 8.7], ['Riga', 56.9, 24.1],
  ['Bucharest', 44.4, 26.1], ['Dubai', 25.2, 55.3], ['Mumbai', 19.1, 72.9], ['Bengaluru', 12.97, 77.6],
  ['Singapore', 1.35, 103.8], ['Hong Kong', 22.3, 114.2], ['Tokyo', 35.7, 139.7], ['Sydney', -33.9, 151.2],
];
type V3 = [number, number, number];
const toVec = (lat: number, lon: number): V3 => {
  const la = (lat * Math.PI) / 180, lo = (lon * Math.PI) / 180;
  return [Math.cos(la) * Math.sin(lo), Math.sin(la), Math.cos(la) * Math.cos(lo)];
};
const CITY_V = CITIES.map(([, la, lo]) => toVec(la, lo));

function slerp(a: V3, b: V3, t: number): V3 {
  const dot = Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
  const om = Math.acos(dot);
  if (om < 1e-4) return a;
  const s = Math.sin(om);
  const k1 = Math.sin((1 - t) * om) / s, k2 = Math.sin(t * om) / s;
  return [a[0] * k1 + b[0] * k2, a[1] * k1 + b[1] * k2, a[2] * k1 + b[2] * k2];
}

interface Signal { from: number; to: number; start: number; dur: number; blocked: boolean; path: V3[] }

let LAND_DOTS: V3[] | null = null;
const ROUTES: [number, number][] = [[0,1],[0,2],[0,3],[0,4],[0,6],[0,7],[0,9],[0,10],[0,11],[0,12],[0,14],[0,15],[1,3],[6,8],[9,12],[11,13],[13,14],[12,15],[4,5],[10,9]];

function arcPath(a: V3, b: V3, seg: number): V3[] {
  const ang = Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
  const lift = 0.05 + ang * 0.13;
  const path: V3[] = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, p = slerp(a, b, t), h = 1 + lift * Math.sin(Math.PI * t);
    path.push([p[0] * h, p[1] * h, p[2] * h]);
  }
  return path;
}

export function Globe({ className }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d')!;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let W = 0, H = 0, dpr = 1, raf = 0, last = 0;
    const resize = () => {
      const r = canvas.getBoundingClientRect();
      dpr = Math.min(2, window.devicePixelRatio || 1);
      W = r.width; H = r.height;
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    if (!LAND_DOTS) LAND_DOTS = landDots(1.6);
    const land = LAND_DOTS;
    const routes = ROUTES.map(([a, b]) => arcPath(CITY_V[a], CITY_V[b], 40));
    // Graticule every 30 degrees
    const grid: V3[][] = [];
    for (let lat = -60; lat <= 60; lat += 30) { const g: V3[] = []; for (let lo = 0; lo <= 360; lo += 6) g.push(toVec(lat, lo)); grid.push(g); }
    for (let lo = 0; lo < 360; lo += 30) { const g: V3[] = []; for (let la = -84; la <= 84; la += 6) g.push(toVec(la, lo)); grid.push(g); }

    let seed = 11;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const stars = Array.from({ length: 170 }, () => ({ x: rnd(), y: rnd(), r: 0.4 + rnd() * 1.1, p: rnd() * 6.28 }));

    let colors = { accent: '#059669', accent2: '#34d399', high: '#fb7185', text: '#ecebf5', light: false };
    const readColors = () => {
      const cs = getComputedStyle(document.documentElement);
      const g = (v: string, d: string) => cs.getPropertyValue(v).trim() || d;
      colors = { accent: g('--accent', colors.accent), accent2: g('--accent-2', colors.accent2), high: g('--high', colors.high), text: g('--text', colors.text), light: document.documentElement.dataset.theme === 'light' };
    };
    readColors();
    const mo = new MutationObserver(readColors);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-role', 'data-theme'] });

    const signals: Signal[] = [];
    let nextSpawn = 0;
    const SEG = 48;
    const spawn = (now: number) => {
      const from = rnd() < 0.45 ? 0 : Math.floor(rnd() * CITIES.length);
      let to = rnd() < 0.45 && from !== 0 ? 0 : Math.floor(rnd() * CITIES.length);
      if (to === from) to = (to + 3) % CITIES.length;
      const a = CITY_V[from], b = CITY_V[to];
      const ang = Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
      signals.push({ from, to, start: now, dur: 1900 + ang * 1000, blocked: rnd() < 0.18, path: arcPath(a, b, SEG) });
    };

    const tilt = 0;
    const ct = Math.cos(tilt), st = Math.sin(tilt);
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      if (document.hidden || now - last < 30) return;
      last = now;
      const rot = reduce ? 0.6 : now * 0.00011 + 0.6;
      const cr = Math.cos(rot), sr = Math.sin(rot);
      const R = Math.min(W * 0.4, H * 0.42);
      const cx = W / 2, cy = H * 0.5;
      const proj = (v: V3) => {
        const x = v[0] * cr + v[2] * sr;
        const z0 = -v[0] * sr + v[2] * cr;
        const y = v[1] * ct - z0 * st;
        const z = v[1] * st + z0 * ct;
        return { x: cx + x * R, y: cy - y * R, z };
      };
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      // Stars
      ctx.fillStyle = colors.light ? colors.accent : colors.text;
      for (const s of stars) {
        ctx.globalAlpha = (colors.light ? 0.12 : 0.18) + 0.22 * Math.sin(now * 0.0012 + s.p) ** 2;
        ctx.beginPath(); ctx.arc(s.x * W, s.y * H, s.r, 0, 6.283); ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Atmosphere
      const halo = ctx.createRadialGradient(cx, cy, R * 0.96, cx, cy, R * 1.3);
      halo.addColorStop(0, colors.accent + (colors.light ? '30' : '55'));
      halo.addColorStop(0.35, colors.accent + '18');
      halo.addColorStop(1, colors.accent + '00');
      ctx.fillStyle = halo;
      ctx.beginPath(); ctx.arc(cx, cy, R * 1.3, 0, 6.283); ctx.fill();

      // Planet body, lit from the upper left
      const body = ctx.createRadialGradient(cx - R * 0.4, cy - R * 0.45, R * 0.05, cx, cy, R);
      if (colors.light) { body.addColorStop(0, '#ffffff'); body.addColorStop(1, colors.accent + '22'); }
      else { body.addColorStop(0, '#17152a'); body.addColorStop(0.6, '#0b0a16'); body.addColorStop(1, '#050509'); }
      ctx.fillStyle = body;
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, 6.283); ctx.fill();

      // Graticule
      ctx.strokeStyle = colors.accent2; ctx.lineWidth = 0.7;
      ctx.globalAlpha = colors.light ? 0.14 : 0.1;
      for (const g of grid) {
        ctx.beginPath(); let pen = false;
        for (const v of g) { const p = proj(v); if (p.z < 0) { pen = false; continue; } if (!pen) { ctx.moveTo(p.x, p.y); pen = true; } else ctx.lineTo(p.x, p.y); }
        ctx.stroke();
      }

      // Continents
      ctx.fillStyle = colors.accent2;
      for (const d of land) {
        const p = proj(d);
        if (p.z <= 0) continue;
        ctx.globalAlpha = 0.18 + p.z * 0.72;
        const s = 0.9 + p.z * 1.3;
        ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
      }

      // Standing route network
      ctx.strokeStyle = colors.accent2; ctx.lineWidth = 0.9;
      for (const r of routes) {
        ctx.beginPath(); let pen = false;
        for (const v of r) { const p = proj(v); if (p.z < -0.02) { pen = false; continue; } ctx.globalAlpha = 0.07 + Math.max(0, p.z) * 0.16; if (!pen) { ctx.moveTo(p.x, p.y); pen = true; } else ctx.lineTo(p.x, p.y); }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // Hubs
      CITY_V.forEach((v, i) => {
        const p = proj(v);
        if (p.z <= 0) return;
        const pulse = i === 0 ? 1 + 0.35 * Math.sin(now * 0.004) : 1;
        ctx.fillStyle = i === 0 ? colors.text : colors.accent2;
        ctx.globalAlpha = 0.45 + p.z * 0.55;
        ctx.shadowColor = colors.accent; ctx.shadowBlur = 8;
        ctx.beginPath(); ctx.arc(p.x, p.y, (1.8 + p.z * 1.4) * pulse, 0, 6.283); ctx.fill();
        ctx.shadowBlur = 0;
      });
      ctx.globalAlpha = 1;

      // Live signals
      if (!reduce && now > nextSpawn && signals.length < 12) { spawn(now); nextSpawn = now + 380 + rnd() * 520; }
      for (let i = signals.length - 1; i >= 0; i--) {
        const s = signals[i];
        const t = (now - s.start) / s.dur;
        if (t > 1.45) { signals.splice(i, 1); continue; }
        const col = s.blocked ? colors.high : colors.accent2;
        const head = Math.min(1, t);
        const tail = Math.max(0, head - 0.3);
        const pts = s.path.map(proj);
        const i0 = Math.floor(tail * SEG), i1 = Math.ceil(head * SEG);
        const fade = t > 1 ? 1 - (t - 1) / 0.45 : 1;
        ctx.strokeStyle = col;
        for (let k = Math.max(1, i0); k <= i1 && k < pts.length; k++) {
          const a = pts[k - 1], b = pts[k];
          if (a.z < -0.02 || b.z < -0.02) continue;
          const rel = (k - i0) / Math.max(1, i1 - i0);
          ctx.globalAlpha = rel * 0.95 * fade;
          ctx.lineWidth = 1 + rel * 2.2;
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        }
        const hp = pts[Math.min(SEG, Math.round(head * SEG))];
        if (t <= 1 && hp.z > -0.02) {
          ctx.globalAlpha = 1; ctx.fillStyle = colors.light ? col : '#ffffff';
          ctx.shadowColor = col; ctx.shadowBlur = 14;
          ctx.beginPath(); ctx.arc(hp.x, hp.y, 2.6, 0, 6.283); ctx.fill();
          ctx.shadowBlur = 0;
        }
        const o = pts[0];
        if (t < 0.5 && o.z > 0) {
          const k = t / 0.5;
          ctx.globalAlpha = (1 - k) * 0.8; ctx.strokeStyle = colors.accent2; ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.arc(o.x, o.y, 3 + k * 16, 0, 6.283); ctx.stroke();
        }
        const e = pts[SEG];
        if (t > 0.95 && e.z > 0) {
          const k = Math.min(1, (t - 0.95) / 0.5);
          ctx.globalAlpha = (1 - k) * 0.95; ctx.strokeStyle = col; ctx.lineWidth = 1.6;
          ctx.beginPath(); ctx.arc(e.x, e.y, 3 + k * (s.blocked ? 26 : 18), 0, 6.283); ctx.stroke();
          if (s.blocked) { ctx.fillStyle = col; ctx.globalAlpha = (1 - k) * 0.28; ctx.beginPath(); ctx.arc(e.x, e.y, 3 + k * 12, 0, 6.283); ctx.fill(); }
        }
        ctx.globalAlpha = 1;
      }

      // Rim light
      ctx.strokeStyle = colors.accent2; ctx.lineWidth = 1.2; ctx.globalAlpha = colors.light ? 0.35 : 0.45;
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, 6.283); ctx.stroke();
      ctx.globalAlpha = 1;
    };
    raf = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); mo.disconnect(); };
  }, []);
  return <canvas ref={ref} className={className} aria-hidden="true" />;
}
