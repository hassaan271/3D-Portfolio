// The office cat. Rebuilt from a frame-by-frame study of the reference clip:
//   * one continuous silhouette (ears -> wide head -> tall bell body), generated each frame as a
//     smooth spline through traced points, so the whole body can lean into a hand
//   * a minimal face: big oval eyes with vertical pupils and a thin ring, short whisker marks
//     inside the cheeks; every expression is made by eyelids sliding over the eyes
//   * thin light line art defines the legs; the front legs are their own limbs that slam onto
//     the keys with a motion smear
//   * a tilted 60% keyboard with depth: keys travel down, glow lime, and an upright 3D keycap
//     pops up, hovers in a cluster above the board and fades
// Behaviour: eyes follow the cursor; rub the head and it leans in, closes its eyes to a content
// slit and puts a paw on the mouse; type and it types along, then types a reply; boop the nose;
// leave it alone and it naps. SVG + requestAnimationFrame, no libraries.

const $ = (s) => document.querySelector(s);
const NS = 'http://www.w3.org/2000/svg';
const svg = $('#scene');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const el = (tag, attrs = {}, parent) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); parent?.appendChild(e); return e; };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const rand = (a, b) => a + Math.random() * (b - a);
const ease = (k, dt) => 1 - Math.exp(-dt * k);
const lerp = (a, b, k) => a + (b - a) * k;
const f1 = (n) => Math.round(n * 10) / 10;

const INK = '#0b0b0b', LINE = '#d9d6cf', EYE = '#c9e83a', EYE_RING = '#8ea322';
const BASE_Y = 421; // where the cat sits

/** Smooth closed path through points (Catmull-Rom as cubic Béziers). */
function spline(pts, closed = true) {
  const n = pts.length, P = (i) => pts[closed ? (i + n) % n : clamp(i, 0, n - 1)];
  let d = `M${f1(pts[0][0])} ${f1(pts[0][1])}`;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    d += `C${f1(p1[0] + (p2[0] - p0[0]) / 6)} ${f1(p1[1] + (p2[1] - p0[1]) / 6)} ${f1(p2[0] - (p3[0] - p1[0]) / 6)} ${f1(p2[1] - (p3[1] - p1[1]) / 6)} ${f1(p2[0])} ${f1(p2[1])}`;
  }
  return d + (closed ? 'Z' : '');
}

// ---------------------------------------------------------------- the cat's shape (traced)
// left base -> up the left side -> left ear -> head top -> right ear -> down the right side -> base
const OUTLINE = [
  [176, 421], [158, 401], [150, 362], [154, 318], [166, 282], [167, 252], [160, 214], [162, 176], [170, 140],
  [181, 110], [191, 86], [200, 71], [207, 69], [215, 76], [228, 90], [244, 99], [262, 96], [281, 97], [297, 87],
  [309, 71], [316, 67], [322, 72], [328, 94], [336, 122], [346, 162], [348, 206], [342, 246], [339, 276],
  [350, 318], [356, 362], [350, 402], [334, 421], [298, 425], [255, 426], [212, 425],
];
const EAR_L = [10, 11, 12, 13], EAR_R = [19, 20, 21, 22];
const EYES = [{ cx: 222, cy: 152 }, { cx: 287, cy: 150 }];
const ERX = 23, ERY = 20.5;

// Pose. Every point of the cat goes through bend(), so the whole body moves as one:
//   lean   small sideways sway (weight shifts, leaning toward far keys)
//   mouse  0..1, the reference's mouse pose: haunches stay planted while the upper body slides
//          left and down onto the mouse, head kept upright, back sloping down to the tail
//   hunch  0..1, typing: the upper body drops forward over the keyboard
//   breathe, droop (asleep), squash (boop)
const pose = { lean: 0, mouse: 0, hunch: 0, breathe: 0, squash: 0, droop: 0 };
function bend(x, y) {
  const h = clamp((BASE_Y - y) / 330, 0, 1);
  const belly = Math.sin(clamp((BASE_Y - y) / 180, 0, 1) * Math.PI) * pose.breathe;
  const dx = pose.lean * 74 * Math.pow(h, 1.35) - pose.mouse * 118 * Math.pow(h, 1.05) + (x - 254) * belly;
  const dy = pose.droop * 9 * h * h + pose.squash * 10 * h + pose.mouse * 16 * h + pose.hunch * 24 * Math.pow(h, 1.3);
  return [x + dx, y + dy];
}
// the head stays nearly upright (as in the reference); only a hint of the bend shows in it
const tilt = () => Math.atan(pose.lean * 74 * 1.35 / 330) * (180 / Math.PI) - pose.mouse * 3;

// ---------------------------------------------------------------- build the drawing
const back = $('#catBack'), desk = $('#desk'), front = $('#catFront'), fxG = $('#fx');
el('ellipse', { cx: 285, cy: 510, rx: 215, ry: 18, fill: '#1c1714', opacity: 0.22, filter: 'url(#soft)' }, $('#shadow'));
el('ellipse', { cx: 255, cy: 424, rx: 105, ry: 10, fill: '#1c1714', opacity: 0.25, filter: 'url(#soft)' }, $('#shadow'));

const tail = el('path', { fill: 'none', stroke: INK, 'stroke-width': 21, 'stroke-linecap': 'round' }, back);
const bodyPath = el('path', { fill: INK }, back);
const lineArt = el('path', { fill: 'none', stroke: LINE, 'stroke-width': 1.7, 'stroke-linecap': 'round', opacity: 0.9 }, back);
const face = el('g', {}, back);
const eyeEls = EYES.map((e) => {
  const g = el('g', {}, face);
  el('ellipse', { cx: e.cx, cy: e.cy, rx: ERX, ry: ERY, fill: EYE, stroke: EYE_RING, 'stroke-width': 1.3 }, g);
  const pupil = el('ellipse', { cx: e.cx, cy: e.cy, rx: 8.2, ry: 13.5, fill: INK }, g);
  const upper = el('path', { fill: INK }, g), lower = el('path', { fill: INK }, g);
  return { ...e, pupil, upper, lower };
});
el('path', { d: 'M213 193 l-14 -3 M214 200 l-15 1 M215 207 l-13 4 M296 191 l14 -3 M297 198 l15 1 M298 205 l13 4', stroke: LINE, 'stroke-width': 1.6, 'stroke-linecap': 'round', fill: 'none', opacity: 0.9 }, face);
// hit areas: head (petting, booping) and body (petting)
const hitHead = el('ellipse', { cx: 254, cy: 150, rx: 100, ry: 92, fill: 'transparent', class: 'pet' }, back);
const hitBody = el('ellipse', { cx: 254, cy: 330, rx: 100, ry: 95, fill: 'transparent', class: 'pet' }, back);

// mouse (a white puck, seen from above) and a stray keycap by the tail
const MOUSE = { x: 80, y: 448 };
const mouseG = el('g', {}, desk);
el('ellipse', { cx: MOUSE.x, cy: MOUSE.y + 3, rx: 25, ry: 23, fill: '#cfcac1' }, mouseG);
const mouseTop = el('ellipse', { cx: MOUSE.x, cy: MOUSE.y, rx: 25, ry: 23, fill: '#fbfaf7', stroke: '#e3ded5', 'stroke-width': 1 }, mouseG);
el('path', { d: `M${MOUSE.x} ${MOUSE.y - 21} l0 13`, stroke: '#1c1714', 'stroke-width': 1.6, 'stroke-linecap': 'round' }, mouseG);
function keycapShape(parent, ch, w = 30, h = 27) {
  el('rect', { x: -w / 2, y: -h / 2 + 3, width: w, height: h, rx: 6, fill: '#cbc6bd' }, parent);
  el('rect', { x: -w / 2 + 2, y: -h / 2, width: w - 4, height: h - 3, rx: 5, fill: '#fbfaf7' }, parent);
  const t = el('text', { x: 0, y: 2.5, 'text-anchor': 'middle', 'dominant-baseline': 'middle', 'font-family': 'Geist, system-ui, sans-serif', 'font-weight': 600, 'font-size': 14, fill: '#111' }, parent);
  t.textContent = ch;
  return parent;
}
keycapShape(el('g', { transform: 'translate(382 389) rotate(-3)', filter: 'url(#capShadow)' }, desk), 'H');

// ---------------------------------------------------------------- keyboard (60%, tilted, with depth)
const KB = { x: 102, y: 423, w: 362, h: 84, depth: 9, angle: 3.2 };
const ca = Math.cos((KB.angle * Math.PI) / 180), sa = Math.sin((KB.angle * Math.PI) / 180);
// the keyboard faces the cat: its keys are laid out turned 180 degrees (spacebar row nearest the
// cat, Esc at the far right from where we sit), while the case and its shading stay as seen by us
const kbToSvg = (x, y) => { const fx = KB.w - x, fy = KB.h - y; return [KB.x + fx * ca - fy * sa, KB.y + fx * sa + fy * ca]; };
const ROWS = [
  [['Escape', 1, 'accent'], ...'1234567890-='.split('').map((c) => [c, 1]), ['Backspace', 2]],
  [['Tab', 1.5], ...'qwertyuiop[]'.split('').map((c) => [c, 1]), ['\\', 1.5]],
  [['CapsLock', 1.75], ...'asdfghjkl;\''.split('').map((c) => [c, 1]), ['Enter', 2.25, 'accent']],
  [['ShiftL', 2.25], ...'zxcvbnm,./'.split('').map((c) => [c, 1]), ['ShiftR', 2.75]],
  [['Ctrl', 1.25], ['Meta', 1.25], ['Alt', 1.25], [' ', 6.25], ['AltR', 1.25], ['Fn', 1.25], ['Menu', 1.25], ['CtrlR', 1.25]],
];
const SHIFTED = { '~': '`', '!': '1', '@': '2', '#': '3', $: '4', '%': '5', '^': '6', '&': '7', '*': '8', '(': '9', ')': '0', _: '-', '+': '=', '{': '[', '}': ']', '|': '\\', ':': ';', '"': "'", '<': ',', '>': '.', '?': '/', '`': 'Escape' };
const keys = new Map();
const glows = [];
(function buildKeyboard() {
  const g = el('g', { transform: `translate(${KB.x} ${KB.y}) rotate(${KB.angle})` }, desk);
  el('rect', { x: -2, y: KB.depth - 2, width: KB.w + 4, height: KB.h, rx: 10, fill: '#050505' }, g);      // case side
  el('rect', { x: 0, y: 0, width: KB.w, height: KB.h, rx: 9, fill: '#161616' }, g);                    // case top
  const pad = 7, u = (KB.w - pad * 2) / 15, rowH = (KB.h - pad * 2) / 5;
  const keysG = el('g', { transform: `rotate(180 ${KB.w / 2} ${KB.h / 2})` }, g);
  const glowLayer = el('g', {});
  ROWS.forEach((row, r) => {
    let x = pad;
    for (const [id, w, kind] of row) {
      const kx = x + 0.9, kw = w * u - 1.8, ky = pad + r * rowH + 0.6, kh = rowH - 1.2;
      const accent = kind === 'accent';
      // drawn upside down (the group is turned 180): the skirt sits on the local top so that we
      // see it below each key face, and a press moves the face up locally = down for us
      el('rect', { x: kx, y: ky - 1.2, width: kw, height: kh - 0.4, rx: 2.6, fill: accent ? '#c97f12' : '#cfcac1' }, keysG); // skirt
      const top = el('g', {}, keysG);
      el('rect', { x: kx + 1, y: ky + 1.4, width: kw - 2, height: kh - 2.6, rx: 2.4, fill: accent ? '#f2a321' : '#fbfaf7' }, top);
      if (!accent && w === 1) el('circle', { cx: kx + 4, cy: ky + 4.6, r: 0.8, fill: '#8c877e' }, top);
      const [sx, sy] = kbToSvg(kx + kw / 2, ky + kh / 2);
      keys.set(id, { x: sx, y: sy, lx: kx + kw / 2, ly: ky + kh / 2, top, press: 0 });
      x += w * u;
    }
  });
  // lime glow sits on top of the keys (the reference board lights up where it is hit)
  keysG.appendChild(glowLayer);
  keys.glowLayer = glowLayer;
})();
function keyFor(ch) {
  if (keys.has(ch)) return keys.get(ch);
  const c = ch.length === 1 ? (SHIFTED[ch] ?? ch.toLowerCase()) : ch;
  if (keys.has(c)) return keys.get(c);
  const letters = 'asdfghjklqwertyuiopzxcvbnm';
  return keys.get(letters[(c.codePointAt(0) || 0) % letters.length]);
}
function pressKey(k) {
  k.press = 1;
  const glow = el('ellipse', { cx: k.lx, cy: k.ly, rx: 26, ry: 13, fill: 'url(#keyGlow)' }, keys.glowLayer);
  glows.push({ el: glow, age: 0 });
  sound.click();
}

// ---------------------------------------------------------------- front legs
// Jointed limbs with fixed bone lengths (two-bone IK): shoulder -> elbow -> paw. A leg can bend
// but never stretch; a target out of reach is met as far as the leg goes, and the body leans
// toward far keys instead. Drawn as two thick strokes, a round paw with toe marks, light edge
// lines down the forearm, and ghost copies of the forearm for the motion smear.
const UPPER = 76, FORE = 76, REACH = UPPER + FORE - 1.5; // a paw reaches the top rows of the board, never further
function makeLeg(shoulder, rest, side) {
  const g = el('g', {}, front);
  const ghosts = [0.2, 0.09].map((o) => el('path', { fill: 'none', stroke: INK, 'stroke-width': 28, 'stroke-linecap': 'round', opacity: o }, g));
  const upper = el('path', { fill: 'none', stroke: INK, 'stroke-width': 31, 'stroke-linecap': 'round' }, g);
  const fore = el('path', { fill: 'none', stroke: INK, 'stroke-width': 28, 'stroke-linecap': 'round' }, g);
  const paw = el('ellipse', { rx: 16, ry: 11.5, fill: INK }, g);
  const edges = el('path', { fill: 'none', stroke: LINE, 'stroke-width': 1.7, 'stroke-linecap': 'round', opacity: 0.9 }, g);
  const toes = el('path', { fill: 'none', stroke: LINE, 'stroke-width': 1.5, 'stroke-linecap': 'round', opacity: 0.85 }, g);
  return { shoulder, rest, side, tip: { ...rest }, vel: 0, trail: [], ghosts, upper, fore, paw, edges, toes, strike: null };
}
// side: the way the elbow bends (outward), +1 left leg, -1 right leg
const legs = [makeLeg({ x: 221, y: 292 }, { x: 219, y: 413 }, 1), makeLeg({ x: 272, y: 292 }, { x: 274, y: 413 }, -1)];
/** Clamp a point to what the leg can reach from shoulder s. */
function reachable(s, p, reach = REACH) {
  const dx = p.x - s[0], dy = p.y - s[1], d = Math.hypot(dx, dy) || 1, k = Math.min(1, reach / d);
  return { x: s[0] + dx * k, y: s[1] + dy * k };
}
/** Elbow for shoulder s and paw t (t already reachable). Seen from the front a foreleg bends
 *  toward the camera, so a shorter leg mostly reads as foreshortened: only a hint of the true
 *  two-bone bend shows sideways (a full sideways bend looked bow-legged). */
function elbow(s, t, side, reach = REACH) {
  const dx = t[0] - s[0], dy = t[1] - s[1], d = Math.hypot(dx, dy) || 1;
  const bow = Math.sqrt(Math.max(0, (reach / 2) ** 2 - (d / 2) ** 2)) * 0.2 * side;
  return [(s[0] + t[0]) / 2 - (dy / d) * bow, (s[1] + t[1]) / 2 + (dx / d) * bow];
}
const seg = (a, b) => `M${f1(a[0])} ${f1(a[1])}L${f1(b[0])} ${f1(b[1])}`;
/** Shoulder in the current pose. On the mouse the left foreleg comes from low on the chest. */
function shoulderOf(L) {
  const b = bend(L.shoulder.x, L.shoulder.y), m = pose.mouse;
  return L === legs[0] ? [b[0] - 34 * m, b[1] + 16 * m] : [b[0] - 6 * m, b[1] + 6 * m];
}
const reachOf = (L) => REACH + (L === legs[0] ? 22 * pose.mouse : 0);
function drawLeg(L) {
  const s = shoulderOf(L);
  const r = reachable(s, L.tip, reachOf(L)), t = [r.x, r.y], e = elbow(s, t, L.side, reachOf(L));
  L.upper.setAttribute('d', seg(s, e));
  L.fore.setAttribute('d', seg(e, t));
  L.paw.setAttribute('cx', f1(t[0])); L.paw.setAttribute('cy', f1(t[1] + 3));
  // edge lines down the forearm (the light leg outlines in the reference)
  const dx = t[0] - e[0], dy = t[1] - e[1], len = Math.hypot(dx, dy) || 1, nx = (-dy / len) * 13.5, ny = (dx / len) * 13.5;
  const m = [lerp(e[0], t[0], 0.3), lerp(e[1], t[1], 0.3)];
  L.edges.setAttribute('d', [1, -1].map((k) => seg([m[0] + nx * k, m[1] + ny * k], [t[0] + nx * k * 0.95, t[1] + ny * k * 0.95 - 2])).join(''));
  L.toes.setAttribute('d', `M${f1(t[0] - 5)} ${f1(t[1] + 9)}l0 5M${f1(t[0] + 5)} ${f1(t[1] + 9)}l0 5`);
  // smear: where the forearm was a few frames ago, only while the paw moves fast
  L.trail.unshift([e, t]); L.trail.length = 5;
  L.ghosts.forEach((gh, i) => {
    const p = L.trail[2 + i * 2];
    gh.setAttribute('d', !p || L.vel < 260 || reduced ? '' : seg(p[0], p[1]));
  });
}
/** A strike: lift the paw above the key, slam down, the key goes down on impact. */
let nextLeg = 0;
function strike(key) {
  let i = key.x < 238 ? 0 : key.x > 256 ? 1 : nextLeg;
  if (key === keys.get(' ')) i = nextLeg;
  if (legs[i].strike && !legs[1 - i].strike) i = 1 - i; // busy paw: the other one takes it (fast typing alternates)
  nextLeg = 1 - i;
  if (legs[i].strike && !legs[i].strike.pressed) pressKey(legs[i].strike.key); // interrupted: still counts
  legs[i].strike = { key, t0: S.t, pressed: false };
  S.reachLean = clamp((key.x - 248) / 520, -0.13, 0.13); // the body leans toward far keys
}

// ---------------------------------------------------------------- particles
const parts = [];
function popKeycap(ch, k) {
  const g = el('g', { filter: 'url(#capShadow)' }, fxG);
  keycapShape(g, ch === ' ' ? '␣' : ch.toUpperCase(), ch.length > 1 ? 36 : 28, 25);
  // keycaps cluster above the board, upright, drifting up a little before fading
  parts.push({ g, x: k.x, y: k.y, tx: k.x + rand(-16, 16), ty: k.y - rand(62, 92), rot: rand(-5, 5), age: 0, life: 1.35, kind: 'cap' });
}
function floatWord(text, x, y, opts = {}) {
  const t = el('text', { 'text-anchor': 'middle', 'font-family': opts.font ?? 'Instrument Serif, serif', 'font-style': opts.italic === false ? 'normal' : 'italic', 'font-weight': opts.weight ?? 400, 'font-size': opts.size ?? 22, fill: opts.fill ?? '#1c1714' }, fxG);
  t.textContent = text;
  parts.push({ g: t, x, y, tx: x + rand(-14, 14), ty: y - 46, rot: rand(-8, 8), age: 0, life: opts.life ?? 1.6, kind: 'word' });
}
function heart(x, y) {
  const g = el('path', { d: 'M0 7 C-8 2 -10 -4 -5.5 -6.5 C-3 -8 0 -5.5 0 -3.6 C0 -5.5 3 -8 5.5 -6.5 C10 -4 8 2 0 7 Z', fill: '#d8432d' }, fxG);
  parts.push({ g, x, y, tx: x + rand(-18, 18), ty: y - rand(40, 60), rot: rand(-15, 15), age: 0, life: 1.5, kind: 'word' });
}
function updateParts(dt) {
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    p.age += dt;
    const k = p.age / p.life;
    if (k >= 1) { p.g.remove(); parts.splice(i, 1); continue; }
    const rise = reduced ? 1 : 1 - Math.pow(1 - Math.min(1, p.age / 0.32), 3); // fast pop, then settle
    const drift = Math.max(0, p.age - 0.32) * (p.kind === 'cap' ? 9 : 18);
    const x = lerp(p.x, p.tx, rise), y = lerp(p.y, p.ty, rise) - drift;
    const s = p.kind === 'cap' ? lerp(0.55, 1, rise) : 1;
    const o = k < 0.62 ? Math.min(1, p.age / 0.08) : 1 - (k - 0.62) / 0.38;
    p.g.setAttribute('transform', `translate(${f1(x)} ${f1(y)}) rotate(${f1(p.rot * rise)}) scale(${f1(s * 100) / 100})`);
    p.g.setAttribute('opacity', f1(o * 100) / 100);
  }
  for (let i = glows.length - 1; i >= 0; i--) {
    const g = glows[i]; g.age += dt;
    if (g.age > 0.7) { g.el.remove(); glows.splice(i, 1); continue; }
    g.el.setAttribute('opacity', String(1 - g.age / 0.7));
    g.el.setAttribute('rx', String(26 + g.age * 30));
  }
}

// ---------------------------------------------------------------- sound (off by default)
const sound = (() => {
  let ctx = null, on = false, purrGain = null;
  function init() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    const n = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = n.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(); src.buffer = n; src.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 150;
    const wob = ctx.createGain(); wob.gain.value = 0.5;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 23; const amt = ctx.createGain(); amt.gain.value = 0.5;
    lfo.connect(amt).connect(wob.gain);
    purrGain = ctx.createGain(); purrGain.gain.value = 0;
    src.connect(lp).connect(wob).connect(purrGain).connect(ctx.destination);
    src.start(); lfo.start();
  }
  return {
    toggle() { on = !on; if (on && !ctx) init(); if (ctx) ctx[on ? 'resume' : 'suspend'](); return on; },
    click() {
      if (!on || !ctx) return;
      const len = 0.035, b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * len), ctx.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 4);
      const s = ctx.createBufferSource(); s.buffer = b;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = rand(1800, 2600); bp.Q.value = 1.4;
      const g = ctx.createGain(); g.gain.value = 0.3;
      s.connect(bp).connect(g).connect(ctx.destination); s.start();
    },
    purr(level) { if (purrGain && on) purrGain.gain.setTargetAtTime(level * 0.55, ctx.currentTime, 0.2); },
  };
})();
$('#sound').addEventListener('click', (e) => { const on = sound.toggle(); e.currentTarget.setAttribute('aria-pressed', String(on)); e.currentTarget.textContent = on ? 'Sound on' : 'Sound off'; });

// ---------------------------------------------------------------- state
const bubble = $('#bubble'), typedEl = $('#typed');
const S = {
  t: 0, pointer: null, overCat: false, lastRub: null, rub: 0,
  look: { x: 0, y: 0 }, lids: [{ up: 0.08, lo: 0 }, { up: 0.08, lo: 0 }], pupilScale: 1,
  blink: 0, nextBlink: rand(2, 5), twitch: 0, nextTwitch: rand(4, 8), twitchSide: 0,
  presses: [], typed: '', lastKey: -10, replyAt: -1, reply: null, bubbleOff: -1,
  boop: 0, surprise: 0, lastInput: 0, asleep: false, nextZ: 0, lastMove: -10, click: 0, pn: { x: 0, y: 0 },
};
const toSvg = (cx, cy) => { const p = svg.createSVGPoint(); p.x = cx; p.y = cy; return p.matrixTransform(svg.getScreenCTM().inverse()); };
function wake() {
  if (S.asleep) { S.asleep = false; S.surprise = 0.8; floatWord('!', 300, 70, { size: 34, fill: '#d8432d', italic: false, weight: 700, life: 0.9 }); }
  S.lastInput = S.t;
}

// ---------------------------------------------------------------- pointer
addEventListener('pointermove', (e) => {
  const p = toSvg(e.clientX, e.clientY);
  const over = e.target === hitHead || e.target === hitBody;
  if (over && S.lastRub) S.rub = clamp(S.rub + Math.min(Math.hypot(p.x - S.lastRub.x, p.y - S.lastRub.y), 40) * 0.0065, 0, 1);
  S.lastRub = over ? p : null;
  S.overCat = over; S.pointer = p;
  // the cat works the mouse while you move yours: the puck mirrors the cursor across the window
  S.lastMove = S.t; S.pn = { x: e.clientX / innerWidth - 0.5, y: e.clientY / innerHeight - 0.5 };
  wake();
}, { passive: true });
document.addEventListener('pointerleave', () => { S.pointer = null; S.overCat = false; S.lastRub = null; });
addEventListener('pointerdown', () => { S.click = 0.22; S.lastMove = S.t; }); // a click: the puck flashes, the paw presses
svg.addEventListener('pointerdown', (e) => {
  const p = toSvg(e.clientX, e.clientY);
  wake();
  const nose = [fcNow[0], fcNow[1] + 36]; // the nose, wherever the head is now
  if (Math.hypot(p.x - nose[0], p.y - nose[1]) < 26) { S.boop = 0.55; floatWord('boop', nose[0], nose[1] - 40, { size: 26, fill: '#d8432d' }); sound.click(); }
});

// ---------------------------------------------------------------- typing and replies
const REPLIES = [
  [/\b(hi|hello|hey|yo|salam|hii+)\b/i, ['mrrp! hi :3', 'hello human', 'hiii']],
  [/\b(cat|kitty|kitten|meow|nya)\b/i, ["that's me", 'meow meow', 'nya~']],
  [/\b(love|cute|good|nice|sweet)\b/i, ['prrr <3', "you're cute too", '<3']],
  [/\b(fish|food|treat|hungry|tuna|milk)\b/i, ['FISH?? where', 'treat pls', 'tuna. now.']],
  [/\b(hassaan|ghayas|mhg)\b/i, ['he made me :3', 'my human. he codes', 'he forgets my treats']],
  [/\b(exoverse|space|planet|nasa)\b/i, ['space fish?', 'i want to go', 'is there tuna up there']],
  [/\b(code|bug|js|react|css|html|python)\b/i, ['i sat on it. fixed', 'have you tried a nap', 'git commit -m "meow"']],
  [/\b(sleep|tired|nap|night)\b/i, ['nap time? yes', 'zzz... wha?', 'same']],
  [/\b(bye|later|cya|goodnight)\b/i, ['bye! come back', 'mrrp o/', 'leaving? rude']],
  [/\?\s*$/, ['meow? (no idea)', 'ask hassaan', 'hmm. meow.']],
];
const RANDOM = ['meow', 'mrrrp', 'nya~', 'prrr :3', 'meow meow', 'mew?', 'mrow!', 'feed me', 'pet me again'];
function pickReply(text) {
  for (const [re, list] of REPLIES) if (re.test(text)) return list[Math.floor(Math.random() * list.length)];
  const w = text.trim().split(/\s+/).filter(Boolean);
  if (w.length && Math.random() < 0.3) return `${w[w.length - 1].toLowerCase().slice(0, 12)}? meow`;
  return RANDOM[Math.floor(Math.random() * RANDOM.length)];
}
function typeKey(ch) {
  wake();
  S.reply = null; // the visitor interrupts: the cat stops and listens
  const key = keyFor(ch);
  if (!key) return;
  strike(key);
  popKeycap(ch === 'Backspace' ? '⌫' : ch === 'Enter' ? '↵' : ch, key);
  S.presses.push(S.t);
  if (ch === 'Backspace') S.typed = S.typed.slice(0, -1);
  else if (ch !== 'Enter') S.typed = (S.typed + ch).slice(-60);
  typedEl.textContent = S.typed;
  S.lastKey = S.t;
  S.replyAt = ch === 'Enter' ? S.t + 0.3 : S.typed.trim() ? S.t + 1.1 : -1;
}
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
  if (e.target === $('#typeInput')) return;
  if (e.key.length === 1 || e.key === 'Backspace' || e.key === 'Enter') {
    if (e.target.closest?.('button, a') && (e.key === ' ' || e.key === 'Enter')) return;
    if (e.key === ' ' || e.key === 'Backspace') e.preventDefault();
    typeKey(e.key);
  }
});
const input = $('#typeInput');
$('#typeBtn').addEventListener('click', () => input.focus());
input.addEventListener('input', (e) => {
  if (e.inputType === 'deleteContentBackward') typeKey('Backspace');
  else for (const ch of e.data || '') typeKey(ch);
  input.value = '';
});
input.addEventListener('keydown', (e) => { if (e.key === 'Enter') typeKey('Enter'); else if (e.key === 'Backspace' && !input.value) typeKey('Backspace'); });

function startReply() {
  S.reply = { text: pickReply(S.typed), i: 0, next: S.t + 0.4 };
  bubble.textContent = ''; bubble.classList.add('on'); S.bubbleOff = -1;
  S.typed = ''; typedEl.textContent = '';
}
function stepReply() {
  const r = S.reply;
  if (!r || S.t < r.next) return;
  const ch = r.text[r.i], key = keyFor(ch);
  if (key) { strike(key); popKeycap(ch, key); }
  bubble.textContent = r.text.slice(0, r.i + 1);
  r.i++;
  r.next = S.t + (ch === ' ' ? 0.17 : rand(0.09, 0.16));
  if (r.i >= r.text.length) { S.reply = null; S.bubbleOff = S.t + 3.4; }
}

// ---------------------------------------------------------------- frame
let last = performance.now();
let fcNow = [254, 160];
const puck = { x: MOUSE.x, y: MOUSE.y };
function mix(a, b, k) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const c = (sh) => Math.round(((pa >> sh) & 255) * (1 - k) + ((pb >> sh) & 255) * k);
  return `rgb(${c(16)},${c(8)},${c(0)})`;
}
function frame(ms) {
  const dt = Math.min(0.05, (ms - last) / 1000); last = ms; S.t += dt;
  const t = S.t;

  S.rub = Math.max(0, S.rub - dt * (S.overCat ? 0.14 : 0.5));
  if (!S.asleep && t - S.lastInput > 16 && !S.reply) S.asleep = true;
  S.boop = Math.max(0, S.boop - dt); S.surprise = Math.max(0, S.surprise - dt);
  S.presses = S.presses.filter((x) => t - x < 1);
  const rate = S.presses.length, typing = t - S.lastKey < 0.7, catTyping = !!S.reply;
  if (S.replyAt > 0 && t >= S.replyAt && !typing) { S.replyAt = -1; if (S.typed.trim()) startReply(); }
  else if (S.replyAt > 0 && t >= S.replyAt && S.typed === '') S.replyAt = -1;
  stepReply();
  if (S.bubbleOff > 0 && t > S.bubbleOff) { bubble.classList.remove('on'); S.bubbleOff = -1; }

  const happy = S.rub > 0.25;
  const mood = S.boop > 0 ? 'boop' : S.asleep ? 'sleep' : happy ? 'happy' : S.surprise > 0 ? 'surprised' : catTyping ? 'busy' : typing && rate >= 7 ? 'excited' : typing ? 'focused' : 'idle';

  // eyelids: [upper, lower] coverage per mood, eased; a blink closes the upper lid
  const LIDS = { idle: [0.06, 0], focused: [0.2, 0.04], busy: [0.32, 0.06], excited: [0, 0], happy: [0.68, 0.27], sleep: [0.5, 0.47], surprised: [0, 0], boop: [0.55, 0.42] };
  S.nextBlink -= dt;
  if (S.nextBlink <= 0 && !['happy', 'sleep', 'boop'].includes(mood)) { S.blink = 0.15; S.nextBlink = Math.random() < 0.2 ? 0.3 : rand(2.4, 5.6); }
  S.blink = Math.max(0, S.blink - dt);
  const [tu, tl] = LIDS[mood];
  S.lids.forEach((l, i) => {
    const wink = 0; // both eyes together
    const up = S.blink > 0 ? 1 - tl : tu + wink;
    l.up += (up - l.up) * ease(S.blink > 0 ? 40 : 9, dt); l.lo += (tl - l.lo) * ease(9, dt);
  });
  const ps = mood === 'surprised' ? 0.6 : mood === 'excited' ? 0.78 : 1;
  S.pupilScale += (ps - S.pupilScale) * ease(10, dt);

  // gaze: the cursor, or the keys while typing
  // (the pointer is tracked across the whole window, in scene coordinates)
  let lx = 0, ly = 0;
  if (typing || catTyping) { lx = (nextLeg ? -0.3 : 0.3); ly = 0.9; }
  else if (S.pointer) { const dx = S.pointer.x - 254, dy = S.pointer.y - 152, d = Math.hypot(dx, dy) || 1, m = Math.min(1, d / 150); lx = (dx / d) * m; ly = (dy / d) * m; }
  S.look.x += (lx - S.look.x) * ease(12, dt); S.look.y += (ly - S.look.y) * ease(12, dt);

  // modes: moving the cursor puts the cat on the mouse; typing brings it back to the middle,
  // hunched over the keys; otherwise it sits up and shifts its weight now and then
  const onMouse = !!S.pointer && t - S.lastMove < 2.6 && !typing && !catTyping && !S.asleep;
  pose.mouse += ((onMouse ? 1 : 0) - pose.mouse) * ease(onMouse ? 3.4 : 2.2, dt);
  pose.hunch += ((typing || catTyping ? 1 : 0) - pose.hunch) * ease(6, dt);
  S.click = Math.max(0, S.click - dt);
  let lean = reduced ? 0 : Math.sin(t * 0.37) * 0.05 + Math.sin(t * 0.23 + 1) * 0.03; // idle weight shift
  if (happy) lean += Math.sin(t * 2.2) * 0.03;                                         // nuzzling the hand
  if (typing || catTyping) lean += Math.sin(t * 19) * 0.01;
  S.reachLean = (S.reachLean || 0) * (1 - ease(5, dt));
  lean += S.reachLean;
  pose.lean += (lean - pose.lean) * ease(happy ? 4.5 : 6, dt);
  pose.breathe = Math.sin(t * (S.asleep ? 1.5 : 2.3)) * (S.asleep ? 0.03 : 0.016) + (happy ? Math.sin(t * 40) * 0.004 * S.rub : 0); // purr shiver
  pose.droop += ((S.asleep ? 1 : 0) - pose.droop) * ease(2, dt);
  pose.squash = S.boop > 0 ? Math.sin((0.55 - S.boop) * 22) * (S.boop / 0.55) * 0.9 : 0;

  // ears: twitch now and then; flatten a bit while petted
  S.nextTwitch -= dt; if (S.nextTwitch <= 0) { S.twitch = 0.2; S.twitchSide = Math.random() < 0.5 ? 0 : 1; S.nextTwitch = rand(3, 7); }
  S.twitch = Math.max(0, S.twitch - dt);
  const earDrop = happy ? 3.2 * S.rub : mood === "surprised" ? -4 : 0;

  // silhouette
  const pts = OUTLINE.map(([x, y], i) => {
    let ex = 0, ey = 0;
    if (EAR_L.includes(i)) { ex = -earDrop * 0.6 - (S.twitch > 0 && S.twitchSide === 0 ? 5 : 0); ey = earDrop; }
    if (EAR_R.includes(i)) { ex = earDrop * 0.6 + (S.twitch > 0 && S.twitchSide === 1 ? 5 : 0); ey = earDrop; }
    const ear = EAR_L.includes(i) || EAR_R.includes(i) ? Math.max(0, (110 - y) / 40) : 0;
    return bend(x + ex * ear, y + ey * ear);
  });
  bodyPath.setAttribute('d', spline(pts));

  // line art on the body: haunches and the hind toes
  const L = (pts2) => spline(pts2.map(([x, y]) => bend(x, y)), false);
  lineArt.setAttribute('d', [
    L([[176, 340], [181, 380], [190, 404], [199, 416]]), L([[334, 340], [329, 380], [320, 404], [311, 416]]),
    L([[178, 414], [180, 420]]), L([[330, 414], [328, 420]]),
  ].join(''));

  // tail: sways, faster and wider when happy, lazy asleep
  const sw = reduced ? 0 : Math.sin(t * (happy ? 4.5 : 1.3)) * (happy ? 1 : S.asleep ? 0.25 : 0.6);
  const b0 = bend(343, 384);
  tail.setAttribute('d', `M${f1(b0[0])} ${f1(b0[1])}C${f1(392 + sw * 6)} ${f1(398 + sw * 4)} ${f1(420 + sw * 10)} ${f1(340 + sw * 6)} ${f1(446 + sw * 16)} ${f1(330 - sw * 8)}`);

  // face follows the bend: translate to the bent head position, rotate with the slope
  const fc = bend(254, 160), squashY = 1 - pose.squash * 0.04;
  face.setAttribute('transform', `translate(${f1(fc[0] - 254 + S.look.x * 5)} ${f1(fc[1] - 160 + S.look.y * 3)}) rotate(${f1(tilt())} 254 160) translate(0 ${f1(160 * (1 - squashY))}) scale(1 ${f1(squashY * 1000) / 1000})`);
  eyeEls.forEach((e, i) => {
    const l = S.lids[i];
    // pupils use the eye's full width: up to 12 px sideways, 7 up and down; the face turns too
    e.pupil.setAttribute('cx', f1(e.cx + S.look.x * 12)); e.pupil.setAttribute('cy', f1(e.cy + S.look.y * 7));
    e.pupil.setAttribute('rx', f1(8.2 * S.pupilScale)); e.pupil.setAttribute('ry', f1(13.5 * S.pupilScale));
    const yU = e.cy - ERY - 1 + l.up * (2 * ERY + 2), yL = e.cy + ERY + 1 - l.lo * (2 * ERY + 2);
    const w = ERX + 4;
    e.upper.setAttribute('d', `M${e.cx - w} ${e.cy - ERY - 6}L${e.cx + w} ${e.cy - ERY - 6}L${e.cx + w} ${f1(yU)}Q${e.cx} ${f1(yU + 5 * (1 - l.up))} ${e.cx - w} ${f1(yU)}Z`);
    e.lower.setAttribute('d', `M${e.cx - w} ${e.cy + ERY + 6}L${e.cx + w} ${e.cy + ERY + 6}L${e.cx + w} ${f1(yL)}Q${e.cx} ${f1(yL + 3 * l.lo)} ${e.cx - w} ${f1(yL)}Z`);
  });
  hitHead.setAttribute('cx', f1(fc[0])); hitHead.setAttribute('cy', f1(fc[1] - 10));
  fcNow = [fc[0], fc[1]];

  puck.x = MOUSE.x + S.pn.x * 14 * pose.mouse; puck.y = MOUSE.y + S.pn.y * 8 * pose.mouse;
  mouseG.setAttribute('transform', `translate(${f1(puck.x - MOUSE.x)} ${f1(puck.y - MOUSE.y + (S.click > 0 ? 1.5 : 0))})`);
  mouseTop.setAttribute('fill', S.click > 0 ? mix('#fbfaf7', '#c9e83a', S.click / 0.22) : '#fbfaf7');

  // legs: strike (lift, slam, press), otherwise rest on the back edge of the board; when petted
  // the paws knead in turn (a happy cat making biscuits); asleep they settle
  legs.forEach((Lg, i) => {
    const s = shoulderOf(Lg);
    let target = { ...Lg.rest }, k = ease(14, dt);
    if (Lg.strike) {
      const st = Lg.strike, el = t - st.t0, hit = reachable(s, { x: st.key.x, y: st.key.y - 4 }, reachOf(Lg));
      if (el < 0.05) { target = { x: hit.x, y: hit.y - 30 }; k = ease(48, dt); }       // lift
      else { target = hit; k = ease(60, dt); }                                          // slam
      if (el >= 0.075 && !st.pressed) { st.pressed = true; pressKey(st.key); }
      if (el > 0.16) Lg.strike = null;
    } else if (pose.mouse > 0.25) {
      // on the mouse: left paw on the puck (pressing it on clicks), right paw planted near the middle
      target = i === 0 ? { x: puck.x + 2, y: puck.y - 8 + (S.click > 0 ? 3 : 0) } : { x: Lg.rest.x - 30 * pose.mouse, y: Lg.rest.y + 2 };
      k = ease(i === 0 ? 16 : 10, dt);
    } else if (typing || catTyping) {
      target = { x: Lg.rest.x + (i ? 6 : -6), y: Lg.rest.y + 8 };                        // hovering, ready
    } else if (happy) {
      const push = Math.max(0, Math.sin(t * 5.2 + i * Math.PI));
      target = { x: Lg.rest.x + (i ? -3 : 3), y: Lg.rest.y - push * 13 };
      k = ease(10, dt);
    } else if (S.asleep) target = { x: Lg.rest.x, y: Lg.rest.y + 2 };
    const px = Lg.tip.x, py = Lg.tip.y;
    Lg.tip.x += (target.x - Lg.tip.x) * k; Lg.tip.y += (target.y - Lg.tip.y) * k;
    Lg.vel = Math.hypot(Lg.tip.x - px, Lg.tip.y - py) / Math.max(dt, 1e-3);
    drawLeg(Lg);
  });
  for (const k of keys.values()) {
    if (k.press > 0) { k.press = Math.max(0, k.press - dt * 7); k.top.setAttribute('transform', `translate(0 ${f1(-k.press * 1.8)})`); }
  }

  // petting rewards, sleep z's
  if (happy && Math.random() < dt * (0.6 + S.rub * 1.6)) { const h = bend(254, 70); heart(h[0] + rand(-50, 50), h[1] + rand(-6, 10)); }
  if (happy && Math.random() < dt * 0.45) { const h = bend(254, 80); floatWord(['prrr', 'purr', 'mrrr'][Math.floor(rand(0, 3))], h[0] + rand(-120, 120), h[1] + rand(0, 40)); }
  sound.purr(happy ? S.rub : 0);
  if (S.asleep && t > S.nextZ) { const h = bend(330, 90); floatWord('z', h[0] + rand(0, 10), h[1], { size: 18 + rand(0, 10), life: 2.4, font: 'Geist, sans-serif', italic: false, weight: 600 }); S.nextZ = t + 1.1; }

  updateParts(dt);
  requestAnimationFrame(frame);
}
legs.forEach(drawLeg);
requestAnimationFrame(frame);
