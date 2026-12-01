import * as THREE from 'three';
import { person, projects, skills, orgs } from '../content.js';

const RED = '#FF3B1F';
const SODIUM = '#FFB054';
const IVORY = '#F2ECE4';
const NIGHT = '#07080C';
const DISPLAY = (px) => `800 ${px}px Archivo`;
const MONO = (px) => `500 ${px}px "Geist Mono"`;
const SERIF = (px) => `italic 400 ${px}px "Instrument Serif"`;

export async function loadFonts() {
  const fams = [DISPLAY(80), MONO(20), SERIF(40), '400 20px Geist'];
  try {
    await Promise.all(fams.map((f) => document.fonts.load(f, 'AHMGx01')));
  } catch (e) { /* fall back to system fonts */ }
}

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  // Archivo at 66% width: canvas has no font-stretch axis everywhere, so squeeze horizontally.
  g.condensed = (fn) => { g.save(); g.scale(0.72, 1); fn(1 / 0.72); g.restore(); };
  return [c, g];
}

export function tex(c, { repeat = false } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) { t.wrapS = THREE.RepeatWrapping; }
  t.userData.aspect = c.width / c.height;
  return t;
}

function bgGradient(g, w, h, a = '#1a0604', b = NIGHT) {
  const gr = g.createLinearGradient(0, 0, w * 0.4, h);
  gr.addColorStop(0, a); gr.addColorStop(1, b);
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
}

function condensedText(g, text, x, y, px, color, align = 'left') {
  g.save();
  g.font = DISPLAY(px);
  g.fillStyle = color;
  g.textBaseline = 'alphabetic';
  g.scale(0.72, 1);
  const w = g.measureText(text).width;
  const ax = align === 'center' ? x / 0.72 - w / 2 : align === 'right' ? x / 0.72 - w : x / 0.72;
  g.fillText(text, ax, y);
  g.restore();
  return w * 0.72;
}

function fitCondensed(g, text, maxW, px) {
  g.save(); g.font = DISPLAY(px); const w = g.measureText(text).width * 0.72; g.restore();
  return w > maxW ? Math.floor((px * maxW) / w) : px;
}

/** Project blade screen: index, name, stack. */
export function projectCard(i) {
  const p = projects[i];
  const [c, g] = canvas(1024, 1024);
  bgGradient(g, 1024, 1024, '#220805', '#050508');
  g.strokeStyle = 'rgba(255,59,31,.35)'; g.lineWidth = 2;
  for (let y = 0; y < 1024; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(1024, y); g.stroke(); }
  g.font = MONO(30); g.fillStyle = SODIUM; g.fillText(`PROJECT ${String(i + 1).padStart(2, '0')} / ${String(projects.length).padStart(2, '0')}`, 64, 96);
  condensedText(g, String(i + 1).padStart(2, '0'), 64, 520, 420, 'rgba(255,59,31,.9)');
  const px = fitCondensed(g, p.name.toUpperCase(), 896, 190);
  condensedText(g, p.name.toUpperCase(), 64, 790, px, IVORY);
  g.font = MONO(28); g.fillStyle = 'rgba(242,236,228,.7)';
  const stack = p.stack.length ? p.stack.join('  ·  ') : 'CASE STUDY  →';
  g.fillText(stack.toUpperCase(), 64, 900);
  g.fillStyle = RED; g.fillRect(64, 940, 120, 8);
  return tex(c);
}

/** Filler / ad screens: typographic slogans built from confirmed facts only. */
export function adCard(kind, seed = 0, aspect = 1.6) {
  const w = aspect >= 1 ? 1024 : Math.round(1024 * aspect);
  const h = aspect >= 1 ? Math.round(1024 / aspect) : 1024;
  const [c, g] = canvas(w, h);
  const palettes = [['#2a0703', '#07080c'], ['#07080c', '#1b1f2c'], ['#ff3b1f', '#7a1206']];
  const pal = palettes[seed % palettes.length];
  bgGradient(g, w, h, pal[0], pal[1]);
  const inverse = pal[0] === '#ff3b1f';
  const ink = inverse ? NIGHT : IVORY;
  const accent = inverse ? IVORY : RED;
  const m = Math.round(Math.min(w, h) * 0.07);
  if (kind === 'name') {
    const px = fitCondensed(g, person.short, w - 2 * m, h * 0.6);
    condensedText(g, person.short, m, h * 0.62, px, ink);
    g.font = SERIF(px * 0.32); g.fillStyle = accent; g.fillText(person.first, m, h * 0.62 - px * 0.72);
    g.font = MONO(Math.max(16, h * 0.045)); g.fillStyle = ink; g.globalAlpha = 0.7;
    g.fillText(person.roles.join(' · ').toUpperCase(), m, h - m);
  } else if (kind === 'mono') {
    const px = fitCondensed(g, person.monogram, w - 2 * m, h * 0.8);
    condensedText(g, person.monogram, w / 2, h * 0.5 + px * 0.33, px, ink, 'center');
  } else if (kind === 'role') {
    const role = person.roles[seed % person.roles.length].toUpperCase();
    const px = fitCondensed(g, role, w - 2 * m, h * 0.45);
    g.font = MONO(Math.max(16, h * 0.05)); g.fillStyle = accent; g.fillText('MHG / ' + String(seed % 4 + 1).padStart(2, '0'), m, m + h * 0.05);
    condensedText(g, role, m, h - m, px, ink);
  } else if (kind === 'codecam') {
    const px = fitCondensed(g, 'CODE ×', w - 2 * m, h * 0.36);
    condensedText(g, 'CODE ×', m, h * 0.46, px, ink);
    condensedText(g, 'CAMERA', m, h * 0.46 + px * 0.9, px, accent);
  } else if (kind === 'org') {
    const o = orgs[seed % orgs.length];
    const px = fitCondensed(g, o.org.toUpperCase(), w - 2 * m, h * 0.4);
    condensedText(g, o.org.toUpperCase(), m, h * 0.55, px, ink);
    g.font = MONO(Math.max(14, h * 0.045)); g.fillStyle = accent; g.fillText(o.role.toUpperCase(), m, h * 0.55 + h * 0.12);
  } else if (kind === 'code') {
    g.font = MONO(Math.max(14, h * 0.05)); g.fillStyle = 'rgba(242,236,228,.75)';
    const lines = ['const city = new City();', 'city.screens.forEach(s =>', '  s.show(HASSAAN));', '', 'await drive({ code, camera });', '// 02:00 · after rain', 'export default nightCity;'];
    lines.forEach((l, k) => { g.fillStyle = k === 4 ? RED : 'rgba(242,236,228,.75)'; g.fillText(l, m, m + (k + 1) * h * 0.11); });
  } else {
    // pure glow panel
    const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h) * 0.7);
    gr.addColorStop(0, '#ff3b1f'); gr.addColorStop(1, '#12030a');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }
  return tex(c);
}

/** Horizontal ticker crawl. */
export function tickerTex(items, { color = IVORY, bg = '#0b0b10', h = 96 } = {}) {
  const text = items.map((s) => s.toUpperCase()).join('   ◆   ') + '   ◆   ';
  const [m, mg] = canvas(8, 8); mg.font = MONO(h * 0.5);
  let w = Math.ceil(mg.measureText(text).width);
  w = Math.min(8192, Math.max(1024, w));
  const [c, g] = canvas(w, h);
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.font = MONO(h * 0.5); g.fillStyle = color; g.textBaseline = 'middle';
  g.fillText(text, 0, h * 0.54);
  // LED rows
  g.fillStyle = 'rgba(0,0,0,.35)';
  for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1);
  const t = tex(c, { repeat: true });
  t.userData.ticker = true;
  return t;
}

/** Finale frame: portrait + "Let's make something". */
export function finaleFrame(img, aspect) {
  const w = aspect >= 1 ? 1280 : Math.round(1280 * aspect);
  const h = aspect >= 1 ? Math.round(1280 / aspect) : 1280;
  const [c, g] = canvas(w, h);
  g.fillStyle = NIGHT; g.fillRect(0, 0, w, h);
  if (img) {
    // cover-fit the portrait, darker and red-tinted
    const ia = img.width / img.height;
    let dw = w, dh = w / ia;
    if (dh < h) { dh = h; dw = h * ia; }
    const dx = aspect >= 1 ? w - dw * 0.92 : (w - dw) / 2;
    g.globalAlpha = 0.95; g.drawImage(img, dx, (h - dh) * 0.3, dw, dh); g.globalAlpha = 1;
    const shade = g.createLinearGradient(0, 0, aspect >= 1 ? w : 0, aspect >= 1 ? 0 : h);
    shade.addColorStop(aspect >= 1 ? 0.15 : 0.3, 'rgba(7,8,12,.95)'); shade.addColorStop(aspect >= 1 ? 0.75 : 1, 'rgba(7,8,12,.05)');
    if (aspect < 1) { shade.addColorStop(0.3, 'rgba(7,8,12,0)'); shade.addColorStop(0.75, 'rgba(7,8,12,.95)'); }
    g.fillStyle = shade; g.fillRect(0, 0, w, h);
  }
  const m = Math.min(w, h) * 0.08;
  const lines = ["LET'S MAKE", 'SOMETHING'];
  const maxW = aspect >= 1 ? w * 0.55 : w - 2 * m;
  const px = fitCondensed(g, lines[0], maxW, h * 0.25);
  const y0 = aspect >= 1 ? h * 0.5 : h * 0.78;
  condensedText(g, lines[0], m, y0, px, RED);
  condensedText(g, lines[1], m, y0 + px * 0.86, px, RED);
  g.font = MONO(Math.max(14, px * 0.12)); g.fillStyle = IVORY;
  g.fillText(person.email.toUpperCase(), m, y0 - px * 0.95);
  return tex(c);
}

/** Neon word on transparent background (diner sign). */
export function neonWord(word, color = '#FF7A2E') {
  const [c, g] = canvas(1024, 256);
  g.font = SERIF(200); g.textAlign = 'center'; g.textBaseline = 'middle';
  g.shadowColor = color; g.shadowBlur = 28; g.fillStyle = color;
  g.fillText(word, 512, 140); g.shadowBlur = 8; g.fillStyle = '#fff1dd'; g.fillText(word, 512, 140);
  return tex(c);
}

/** Cinema marquee letter board. line2 cycles creative skills. */
export function marqueeBoard(line2) {
  const [c, g] = canvas(1536, 384);
  g.fillStyle = '#f4ead6'; g.fillRect(0, 0, 1536, 384);
  g.fillStyle = '#120a06';
  condensedText(g, 'NOW SHOWING · HASSAAN', 768, 190, 150, '#120a06', 'center');
  g.fillStyle = '#b3241a'; g.fillRect(80, 228, 1376, 6);
  condensedText(g, line2.toUpperCase(), 768, 345, 100, '#b3241a', 'center');
  return tex(c);
}

/** Diner menu board: leadership and business skills as specials. */
export function menuBoard() {
  const [c, g] = canvas(1024, 512);
  g.fillStyle = '#0e0d0c'; g.fillRect(0, 0, 1024, 512);
  g.strokeStyle = '#3d2f1f'; g.lineWidth = 14; g.strokeRect(7, 7, 1010, 498);
  g.font = SERIF(70); g.fillStyle = SODIUM; g.textAlign = 'center'; g.fillText("Tonight's specials", 512, 92);
  g.textAlign = 'left'; g.font = MONO(34); g.fillStyle = '#f2ece4';
  skills.leadership.forEach((s, i) => {
    const y = 170 + i * 66;
    g.fillText(s.toUpperCase(), 80, y);
    g.fillStyle = 'rgba(255,176,84,.5)'; g.fillText('· · · · · · · ·', 640, y); g.fillStyle = '#f2ece4';
  });
  return tex(c);
}

/** Soft radial sprite for flares and light pools. */
export function radialTex(inner = 'rgba(255,190,110,1)', outer = 'rgba(255,140,40,0)') {
  const [c, g] = canvas(256, 256);
  const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, inner); gr.addColorStop(1, outer);
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  return t;
}

/** Puddle/noise mask for the wet road (R = wetness). */
export function puddleTex() {
  const s = 512;
  const [c, g] = canvas(s, s);
  g.fillStyle = '#000'; g.fillRect(0, 0, s, s);
  for (let i = 0; i < 55; i++) {
    const x = Math.random() * s, y = Math.random() * s, r = 6 + Math.pow(Math.random(), 2) * 46;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    const a = 0.35 + Math.random() * 0.55;
    gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    for (const ox of [-s, 0, s]) for (const oy of [-s, 0, s]) { g.save(); g.translate(ox, oy); g.beginPath(); g.ellipse(x, y, r * 1.6, r, 0, 0, Math.PI * 2); g.fill(); g.restore(); }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
