import * as THREE from 'three';

// Keyframe tracks in absolute scroll units (vh).
// Camera keys: { at, pos, look, f (focal mm), roll (deg), rig }; pos/look may be
// rig: 0 locked-off (tripod, crane), 1 hard-mounted to the car (road vibration); default 0.4.
// [x,y,z] or { rel: [x,y,z] } relative to the car. Segments ease with power2.inOut.
// Car keys: [[vh, z], ...] interpolated with a monotone cubic so speed is smooth.

export const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

export function monotone(keys) {
  const n = keys.length, xs = keys.map((k) => k[0]), ys = keys.map((k) => k[1]);
  if (n === 1) return () => ys[0];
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

const R = new THREE.Vector3();
const res = (p, car) => (Array.isArray(p) ? R.fromArray(p) : R.fromArray(p.rel).add(car));

/** Smooth path through every key: one monotone cubic per channel, so the camera
 *  never stops at a key (except where two keys are equal: a rest hold) and never overshoots. */
function smooth(xs, ys, x) {
  const n = xs.length;
  if (x <= xs[0]) return ys[0];
  if (x >= xs[n - 1]) return ys[n - 1];
  let i = 0; while (x > xs[i + 1]) i++;
  const d = (k) => (ys[k + 1] - ys[k]) / (xs[k + 1] - xs[k]);
  const slope = (k) => {
    if (k === 0) return d(0);
    if (k === n - 1) return d(n - 2);
    const a = d(k - 1), b = d(k);
    if (a * b <= 0) return 0;
    const w1 = 2 * (xs[k + 1] - xs[k]) + (xs[k] - xs[k - 1]), w2 = (xs[k + 1] - xs[k]) + 2 * (xs[k] - xs[k - 1]);
    return (w1 + w2) / (w1 / a + w2 / b); // Fritsch–Butland: monotone, C1
  };
  const h = xs[i + 1] - xs[i], t = (x - xs[i]) / h, t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * slope(i) + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * slope(i + 1);
}

const ch = Array.from({ length: 9 }, () => []);
export function evalCamera(keys, vh, car, out) {
  const xs = keys.map((k) => k.at);
  ch.forEach((c) => (c.length = 0));
  for (const k of keys) {
    const p = res(k.pos, car); ch[0].push(p.x); ch[1].push(p.y); ch[2].push(p.z);
    const l = res(k.look, car); ch[3].push(l.x); ch[4].push(l.y); ch[5].push(l.z);
    ch[6].push(k.f ?? 28); ch[7].push(k.roll ?? 0); ch[8].push(k.rig ?? 0.4);
  }
  out.pos.set(smooth(xs, ch[0], vh), smooth(xs, ch[1], vh), smooth(xs, ch[2], vh));
  out.look.set(smooth(xs, ch[3], vh), smooth(xs, ch[4], vh), smooth(xs, ch[5], vh));
  out.f = smooth(xs, ch[6], vh);
  out.roll = smooth(xs, ch[7], vh);
  out.rig = smooth(xs, ch[8], vh);
  return out;
}

const up0 = new THREE.Vector3(0, 1, 0), upZ = new THREE.Vector3(0, 0, 1), fwd = new THREE.Vector3(), upv = new THREE.Vector3(), mat = new THREE.Matrix4();
export function aim(camera, pos, look, rollDeg) {
  camera.position.copy(pos);
  fwd.subVectors(look, pos).normalize();
  upv.copy(up0).lerp(upZ, THREE.MathUtils.smoothstep(Math.abs(fwd.y), 0.6, 0.995)).normalize();
  mat.lookAt(pos, look, upv);
  camera.quaternion.setFromRotationMatrix(mat);
  if (rollDeg) camera.rotateZ(THREE.MathUtils.degToRad(rollDeg));
}
