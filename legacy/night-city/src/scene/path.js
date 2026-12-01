import * as THREE from 'three';
import { LAYOUT } from './city.js';

// Scroll is measured in vh (0 … 900). Camera moves use power2.inOut per segment;
// the car uses a monotone cubic so its speed is continuous (it "coasts").

const B = LAYOUT.blades;
const L = LAYOUT.lane;

// ---------- car ----------
const carZKeys = [
  [0, 0], [100, 0], [112, 1.2], [150, 38], [210, 150], [270, 200],
  [283, B[0] - 4], [297, B[0] - 4], [318, B[1] - 4], [332, B[1] - 4], [353, B[2] - 4], [367, B[2] - 4], [388, B[3] - 4], [402, B[3] - 4],
  [420, 336], [460, 362], [483, 372], [497, 377], [540, 405], [560, 425],
  [585, 452], [600, 467], [668, 467], [680, 474], [720, 520], [760, 540], [900, 542],
];
const carXKeys = [[0, 2.6], [100, 2.6], [112, 2.4], [150, L], [585, L], [600, LAYOUT.kerb], [668, LAYOUT.kerb], [690, L], [900, L]];

function monotone(keys) {
  const n = keys.length;
  const xs = keys.map((k) => k[0]), ys = keys.map((k) => k[1]);
  const d = [], m = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
    if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
  }
  return (x) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0; while (x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i], t = (x - xs[i]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}
const carZ = monotone(carZKeys);
const carX = monotone(carXKeys);

export function carAt(vh, out = new THREE.Vector3()) { return out.set(carX(vh), 0, carZ(vh)); }

// ---------- camera ----------
// pos / look: [x,y,z] absolute, or { rel: [x,y,z] } relative to the car.
const rel = (x, y, z) => ({ rel: [x, y, z] });
const restCam = (z, i) => ({ pos: [-1.2 - (i % 2) * 0.4, 1.5, z - 13], look: [9, 6.4, z + 0.5], f: 24 });

export const camKeys = [
  { at: 0, pos: [-1.4, 0.85, 10.5], look: [1.2, 1.9, -10], f: 24 },
  { at: 40, pos: [-1.15, 0.85, 8.5], look: [1.2, 4.2, -10], f: 24 },
  { at: 100, pos: [-1.05, 0.86, 8.1], look: [1.3, 4.0, -10], f: 24 },
  { at: 112, pos: [-1.0, 0.95, 8.0], look: rel(0, 0.7, 0), f: 28 },
  { at: 140, pos: rel(0.25, 1.25, -7), look: rel(0, 0.8, 25), f: 40 },
  { at: 212, pos: rel(0.25, 1.3, -7), look: rel(0, 0.8, 25), f: 40 },
  { at: 240, pos: rel(0, 42, 0.6), look: rel(0, 0, 1.2), f: 35, roll: 90 },
  { at: 254, pos: rel(0, 42, 0.6), look: rel(0, 0, 1.2), f: 35, roll: 90 },
  { at: 276, ...restCam(B[0], 0), pos: [-1.0, 1.6, B[0] - 15] },
  { at: 283, ...restCam(B[0], 0) }, { at: 297, ...restCam(B[0], 0) },
  { at: 318, ...restCam(B[1], 1) }, { at: 332, ...restCam(B[1], 1) },
  { at: 353, ...restCam(B[2], 0) }, { at: 367, ...restCam(B[2], 0) },
  { at: 388, ...restCam(B[3], 1) }, { at: 402, ...restCam(B[3], 1) },
  { at: 425, pos: [-3.2, 2.0, 340], look: [9, 9, 372], f: 28 },
  { at: 483, pos: [-4.6, 2.2, 355], look: [11, 11.6, 381], f: 28 },
  { at: 497, pos: [-4.6, 2.2, 357], look: [11, 11.6, 381], f: 28 },
  { at: 545, pos: [-2.5, 2.2, 386], look: [6, 6, 410], f: 28 },
  { at: 575, pos: [3.2, 1.9, 438], look: [-10, 3.4, 462], f: 35 },
  { at: 613, pos: [3.6, 1.8, 447], look: [-11, 3.2, 468], f: 35 },
  { at: 627, pos: [3.6, 1.8, 448], look: [-11, 3.2, 469], f: 35 },
  { at: 672, pos: [2.5, 2.2, 456], look: rel(0, 1, 6), f: 35 },
  { at: 700, pos: [3, 9, 470], look: rel(0, 0.5, 8), f: 28 },
  { at: 750, pos: [2, 34, 492], look: [0, 6, 590], f: 24 },
  { at: 840, pos: [2, 34, 494], look: [0, 6, 592], f: 24 },
  { at: 900, pos: [2, 36, 494], look: [0, 30, 640], f: 24 },
];

export const rests = [283, 297, 318, 332, 353, 367, 388, 402, 483, 497, 613, 627].reduce((a, v, i, arr) => (i % 2 ? a : [...a, (v + arr[i + 1]) / 2]), []);
// rest centres: 290, 325, 360, 395, 490, 620  (+ contact 790)
rests.push(790);

const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3();

function resolve(p, car, out) {
  if (Array.isArray(p)) return out.fromArray(p);
  return out.fromArray(p.rel).add(car);
}

export function cameraAt(vh, car, out) {
  const k = camKeys;
  let i = 0;
  if (vh <= k[0].at) i = 0;
  else if (vh >= k[k.length - 1].at) i = k.length - 2;
  else while (vh > k[i + 1].at) i++;
  const a = k[i], b = k[i + 1];
  const t = ease(THREE.MathUtils.clamp((vh - a.at) / (b.at - a.at), 0, 1));
  out.pos.copy(resolve(a.pos, car, tmpA)).lerp(resolve(b.pos, car, tmpB), t);
  out.look.copy(resolve(a.look, car, tmpA)).lerp(resolve(b.look, car, tmpB), t);
  out.f = THREE.MathUtils.lerp(a.f, b.f, t);
  out.roll = THREE.MathUtils.lerp(a.roll || 0, b.roll || 0, t);
  out.chase = vh > 118 && vh < 230 ? 1 : 0;
  return out;
}

const up0 = new THREE.Vector3(0, 1, 0), upZ = new THREE.Vector3(0, 0, 1);
const fwd = new THREE.Vector3(), upv = new THREE.Vector3(), m = new THREE.Matrix4();

/** Orient camera: look at target with an up vector that blends to +Z when looking straight down, then roll. */
export function applyCamera(camera, pos, look, rollDeg) {
  camera.position.copy(pos);
  fwd.subVectors(look, pos).normalize();
  const k = THREE.MathUtils.smoothstep(Math.abs(fwd.y), 0.6, 0.995);
  upv.copy(up0).lerp(upZ, k).normalize();
  m.lookAt(pos, look, upv);
  camera.quaternion.setFromRotationMatrix(m);
  if (rollDeg) camera.rotateZ(THREE.MathUtils.degToRad(rollDeg));
}
