import { projects, STATUS_LABEL } from '../content.js';

// Project art for The Deck: every project is a big playing card dealt around the car in the
// Code chapter, and the same card appears in the index. Each card carries a small desert painting
// generated from the project's name (time of day, mesas, sun or moon, road, cacti), so a new
// project gets its own art with no image, and it never changes between visits.

export function condensed(g, text, x, y, px, color, maxW) {
  g.save(); g.font = `800 ${px}px Archivo`;
  let w = g.measureText(text).width * 0.72;
  if (maxW && w > maxW) { px *= maxW / w; g.font = `800 ${px}px Archivo`; w = maxW; }
  g.scale(0.72, 1); g.fillStyle = color; g.fillText(text, x / 0.72, y); g.restore();
  return px;
}

// ---------------------------------------------------------------- seeded randomness per project
function hash(str) { let h = 2166136261; for (const c of str) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) { let s = seed || 1; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) ^ Math.imul(s ^ (s >>> 13), 3266489909)) >>> 0) / 4294967296; }

// times of day, in the site's painted palette
const SKIES = [
  { name: 'noon', sky: ['#f6d7b0', '#e9a77a'], sun: '#d8432d', sunRings: true, mesa: ['#cf7449', '#a8502f', '#6e2e1c'], ground: ['#e9a46c', '#c9773f'], stars: false },
  { name: 'teal', sky: ['#bfe0d8', '#6aa6a4'], sun: '#f4d47e', sunRings: false, mesa: ['#e0875a', '#b65a35', '#7a341f'], ground: ['#efb27c', '#d08548'], stars: false },
  { name: 'golden', sky: ['#fbe3a1', '#f0a24f'], sun: '#fff3cf', sunRings: true, mesa: ['#c8623a', '#97402a', '#5e2419'], ground: ['#f2b276', '#cf7d45'], stars: false },
  { name: 'dusk', sky: ['#f0b9a0', '#7a4a7a'], sun: '#ffd7a8', sunRings: false, mesa: ['#8a4a6a', '#5e3052', '#341a35'], ground: ['#b97a7a', '#7e4a5e'], stars: false },
  { name: 'night', sky: ['#20204a', '#5a4a7e'], sun: '#f1e6d3', sunRings: false, mesa: ['#4a3d6e', '#2f2650', '#1a1430'], ground: ['#3a3460', '#26203f'], stars: true },
];
// time of day by list order, so neighbouring cards always differ (the 6th project starts the cycle
// again with a different layout, which still comes from its name)
export const paletteOf = (p) => { const i = projects.indexOf(p); return SKIES[(i < 0 ? hash(p.slug) : i) % SKIES.length]; };

function ridge(g, r, x, w, h, base, color, roughness, flatTops) {
  // a line of buttes and mesas: flat tops with steep sides, like the painted backdrops
  g.fillStyle = color; g.beginPath(); g.moveTo(x, base);
  let cx = x;
  while (cx < x + w) {
    const seg = w * (0.06 + r() * 0.16), top = base - h * (0.25 + r() * 0.75);
    if (flatTops && r() < 0.55) {
      const side = seg * 0.18;
      g.lineTo(cx + side, top); g.lineTo(cx + seg - side, top + (r() - 0.5) * h * 0.05); g.lineTo(cx + seg, base - h * 0.1 * r());
    } else {
      g.quadraticCurveTo(cx + seg * 0.5, top - h * roughness * r(), cx + seg, base - h * 0.15 * r());
    }
    cx += seg;
  }
  g.lineTo(x + w, base); g.closePath(); g.fill();
}
function cactus(g, x, y, s, color) {
  g.fillStyle = color; g.strokeStyle = color; g.lineCap = 'round';
  g.lineWidth = 7 * s; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - 46 * s); g.stroke();
  g.lineWidth = 5 * s; g.beginPath(); g.moveTo(x, y - 20 * s); g.lineTo(x - 12 * s, y - 20 * s); g.lineTo(x - 12 * s, y - 34 * s); g.stroke();
  g.beginPath(); g.moveTo(x, y - 28 * s); g.lineTo(x + 11 * s, y - 28 * s); g.lineTo(x + 11 * s, y - 40 * s); g.stroke();
}

/** The little painting: sky, sun or moon, three ridges of mesas, the ground and a road. */
export function drawLandscape(g, x, y, w, h, p) {
  const r = rng(hash(p.slug)), P = paletteOf(p);
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
  const horizon = y + h * (0.56 + r() * 0.08);
  const sky = g.createLinearGradient(0, y, 0, horizon); sky.addColorStop(0, P.sky[1]); sky.addColorStop(1, P.sky[0]);
  g.fillStyle = sky; g.fillRect(x, y, w, horizon - y + 2);
  if (P.stars) { g.fillStyle = 'rgba(246,238,226,.85)'; for (let i = 0; i < 70; i++) { const s = r() * 2.2 + 0.6; g.fillRect(x + r() * w, y + r() * (horizon - y) * 0.8, s, s); } }
  // sun or moon, partly behind the far ridge
  const sr = h * (0.13 + r() * 0.08), sx = x + w * (0.2 + r() * 0.6), sy = horizon - h * (0.12 + r() * 0.22);
  g.fillStyle = P.sun; g.beginPath(); g.arc(sx, sy, sr, 0, Math.PI * 2); g.fill();
  if (P.sunRings) { g.fillStyle = P.sky[0]; for (let i = 0; i < 4; i++) g.fillRect(sx - sr, sy + sr * (0.15 + i * 0.22), sr * 2, sr * (0.05 + i * 0.025)); }
  // painted haze over the horizon
  const haze = g.createLinearGradient(0, horizon - h * 0.2, 0, horizon); haze.addColorStop(0, 'rgba(255,240,220,0)'); haze.addColorStop(1, 'rgba(255,240,220,.35)');
  g.fillStyle = haze; g.fillRect(x, horizon - h * 0.2, w, h * 0.2);
  ridge(g, r, x - 10, w + 20, h * 0.22, horizon, P.mesa[0], 0.4, true);
  ridge(g, r, x - 10, w + 20, h * 0.14, horizon + h * 0.03, P.mesa[1], 0.6, r() < 0.5);
  // ground with a road running to the horizon
  const gr = g.createLinearGradient(0, horizon, 0, y + h); gr.addColorStop(0, P.ground[0]); gr.addColorStop(1, P.ground[1]);
  g.fillStyle = gr; g.fillRect(x, horizon + h * 0.025, w, y + h - horizon);
  ridge(g, r, x - 10, w + 20, h * 0.08, horizon + h * 0.05, P.mesa[2], 0.8, false);
  const vx = x + w * (0.35 + r() * 0.3), vy = horizon + h * 0.06;
  g.fillStyle = 'rgba(40,20,14,.35)'; g.beginPath(); g.moveTo(vx - 3, vy); g.lineTo(vx + 3, vy); g.lineTo(vx + w * 0.34, y + h); g.lineTo(vx - w * 0.34, y + h); g.closePath(); g.fill();
  g.strokeStyle = 'rgba(246,238,226,.75)'; g.lineWidth = 3; g.setLineDash([h * 0.05, h * 0.05]);
  g.beginPath(); g.moveTo(vx, vy + 4); g.lineTo(vx, y + h); g.stroke(); g.setLineDash([]);
  for (let i = 0; i < 2 + Math.floor(r() * 3); i++) {
    const cx = r() < 0.5 ? x + w * (0.05 + r() * 0.25) : x + w * (0.7 + r() * 0.25);
    cactus(g, cx, y + h * (0.82 + r() * 0.14), 0.8 + r() * 0.9, P.mesa[2]);
  }
  // paper grain so it sits with the painted world
  for (let i = 0; i < 1400; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '255,245,230' : '40,20,14'},${0.04 + r() * 0.05})`; g.fillRect(x + r() * w, y + r() * h, 2, 2); }
  g.restore();
}

function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
const num = (p) => String(projects.indexOf(p) + 1).padStart(2, '0');
const total = () => String(projects.length).padStart(2, '0');
const meta = (p) => [p.kind, p.year].filter(Boolean).join(' · ');

export const CARD = { w: 768, h: 1075 };
/** Front of a project card (portrait, 5:7, transparent rounded corners). */
export function cardCanvas(p) {
  const { w: W, h: H } = CARD, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  roundRect(g, 0, 0, W, H, 40); g.fillStyle = '#f3e9d8'; g.fill();
  roundRect(g, 18, 18, W - 36, H - 36, 28); g.strokeStyle = '#1c1714'; g.lineWidth = 3; g.stroke();
  // the painting, in a rounded window
  g.save(); roundRect(g, 44, 44, W - 88, 600, 22); g.clip();
  drawLandscape(g, 44, 44, W - 88, 600, p);
  g.restore();
  roundRect(g, 44, 44, W - 88, 600, 22); g.lineWidth = 4; g.stroke();
  // big number over the painting, status chip opposite
  g.save(); g.shadowColor = 'rgba(28,23,20,.45)'; g.shadowBlur = 14; g.shadowOffsetY = 4;
  condensed(g, num(p), 74, 196, 170, '#f6eee2'); g.restore();
  if (p.status && STATUS_LABEL[p.status]) {
    const label = STATUS_LABEL[p.status].toUpperCase();
    g.font = '600 24px Geist, sans-serif'; const tw = g.measureText(label).width + 44;
    roundRect(g, W - 74 - tw, 76, tw, 46, 23); g.fillStyle = p.status === 'building' ? '#d8432d' : '#f6eee2'; g.fill();
    g.fillStyle = p.status === 'building' ? '#f6eee2' : '#1c1714'; g.letterSpacing = '3px'; g.fillText(label, W - 74 - tw + 22, 108); g.letterSpacing = '0px';
  }
  // words
  g.font = '500 24px "Geist Mono"'; g.fillStyle = '#d8432d'; g.letterSpacing = '4px';
  g.fillText(`PROJECT ${num(p)} / ${total()}${meta(p) ? '  ·  ' + meta(p).toUpperCase() : ''}`, 56, 712);
  g.letterSpacing = '0px';
  condensed(g, p.name.toUpperCase(), 52, 850, 158, '#1c1714', W - 104);
  g.font = '500 23px "Geist Mono"'; g.fillStyle = '#5a4a3e';
  const line = p.stack.length ? p.stack.join(' · ') : (p.summary ? p.summary : 'Open the case study');
  let text = line.toUpperCase(); while (g.measureText(text).width > W - 112 && text.length > 4) text = text.slice(0, -2);
  if (text !== line.toUpperCase()) text = text.trimEnd() + '…';
  g.fillText(text, 56, 910);
  g.fillStyle = '#1c1714'; g.fillRect(52, 960, W - 104, 2);
  condensed(g, 'MHG', 54, 1022, 46, '#d8432d');
  g.font = '600 24px Geist, sans-serif'; g.fillStyle = '#1c1714'; g.letterSpacing = '4px';
  g.textAlign = 'right'; g.fillText('OPEN  →', W - 56, 1014); g.textAlign = 'left'; g.letterSpacing = '0px';
  return c;
}

/** Back of every card: red, a cream lattice and the monogram. */
export function cardBackCanvas() {
  const { w: W, h: H } = CARD, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  roundRect(g, 0, 0, W, H, 40); g.fillStyle = '#c9402b'; g.fill();
  g.save(); roundRect(g, 34, 34, W - 68, H - 68, 26); g.clip();
  g.strokeStyle = 'rgba(246,238,226,.32)'; g.lineWidth = 2;
  for (let i = -H; i < W + H; i += 46) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + H, H); g.stroke(); g.beginPath(); g.moveTo(i, H); g.lineTo(i + H, 0); g.stroke(); }
  g.restore();
  roundRect(g, 34, 34, W - 68, H - 68, 26); g.strokeStyle = '#f6eee2'; g.lineWidth = 5; g.stroke();
  g.fillStyle = '#c9402b'; g.beginPath(); g.arc(W / 2, H / 2, 150, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#f6eee2'; g.lineWidth = 5; g.stroke();
  g.textAlign = 'center'; condensed(g, 'MHG', W / 2, H / 2 + 44, 130, '#f6eee2'); g.textAlign = 'left';
  return c;
}

/** Wide cover for a project page: the painting with the name over it. */
export function coverCanvas(p, w = 1600, h = 760) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  drawLandscape(g, 0, 0, w, h, p);
  return c;
}
