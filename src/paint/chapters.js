import * as THREE from 'three';
import { makeCar } from './car.js';
import { evalCamera, aim, monotone } from './path.js';
import { createBackdrop, createGround, createRoad, followGround, createDust, titleTexture, createTitle, createSprite, blobShadow, glowTexture } from './layers.js';
import { person, projects, orgs, skills } from '../content.js';

// Five painted chapters. Each is its own Scene + camera; scroll (vh) drives them.
//   hero      0–260   noon       → paint wipe
//   code    300–480   afternoon  → diagonal slice
//   camera  520–640   golden hr  → pixel glitch
//   together 680–800  dusk       → paint wipe
//   finale  840–1000  night

export const TIMELINE = [
  { id: 'arrival', start: 0, end: 248 },
  { id: 'code', start: 312, end: 466 },
  { id: 'camera', start: 528, end: 640 },
  { id: 'together', start: 680, end: 800 },
  { id: 'finale', start: 840, end: 1000 },
];
export const TRANSITIONS = [
  { type: 0 }, // cloud bank
  { type: 1, title: '02 · Camera' }, // warm cloud bank, carries the chapter title
  { type: 0 }, // dust veil
  { type: 0 }, // dust veil
];
export const RESTS = [330, 365, 400, 435, 590, 740, 905];

const rel = (x, y, z) => ({ rel: [x, y, z] });

// empty space below each painted cut-out's drawing (fraction of image height), measured from the art
const PAD = { screen: 0.062, diner: 0.064, tent: 0.074, billboard: 0.0 };
/** Stand a cut-out on the ground: its drawn base sits slightly below y=0 (no seam, no float),
 *  with a soft contact shadow so it reads as planted rather than pasted on. */
function plant(scene, sprite, height, pad, shadowW, shadowD = 2.5) {
  sprite.position.y = height / 2 - pad * height - 0.08;
  const sh = blobShadow(shadowW, shadowD, 0.45, '45,18,12');
  sh.position.set(sprite.position.x, 0.05, sprite.position.z);
  sh.rotation.z = -sprite.rotation.y;
  scene.add(sh);
}
const INTRO_OFFSET = new THREE.Vector3(-3, 5.5, -14);

/** Spiral crane as evenly spaced keys on an arc around the car: azimuth sweeps from the
 *  front three-quarter round the side to behind at a steady rate, while height and distance
 *  ease up together. The car's on-screen heading then turns at an even pace, one way only. */
function craneArc(from, to, steps = 14) {
  const keys = [];
  const az0 = -146, az1 = 0, el0 = 7, el1 = 79.6, r0 = 8, r1 = 30.5;
  for (let i = 1; i <= steps; i++) {
    const u = i / steps;
    const ss = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
    // swing round behind the car while still low (reads as an orbit), then rise straight up
    // behind it (adds no image rotation). The two phases overlap a little so it never stalls.
    const sw = ss(u / 0.62), e = ss((u - 0.32) / 0.68);
    const az = THREE.MathUtils.degToRad(az0 + (az1 - az0) * sw);
    const el = THREE.MathUtils.degToRad(el0 + (el1 - el0) * e);
    const r = r0 + (r1 - r0) * e;
    keys.push({
      at: from + (to - from) * u,
      pos: rel(r * Math.cos(el) * Math.sin(az), r * Math.sin(el), -r * Math.cos(el) * Math.cos(az)),
      look: rel(0.2 * (1 - e), 0.75 * (1 - e), 0.2 + 1.8 * e),
      f: 30 + 2 * e, roll: 2 * (1 - e),
    });
  }
  return keys;
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);

export async function loadFonts() {
  try { await Promise.all(['800 80px Archivo', '500 20px "Geist Mono"', 'italic 400 40px "Instrument Serif"'].map((f) => document.fonts.load(f, 'AHMx01'))); } catch { /* system fonts */ }
}

// ---------------------------------------------------------------- printed art
/** Draw a poster into the blank face of a billboard / screen image. */
function composite(img, face, draw) {
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  const [x0, y0, x1, y1] = face;
  g.save(); g.beginPath(); g.rect(x0, y0, x1 - x0, y1 - y0); g.clip(); g.translate(x0, y0);
  draw(g, x1 - x0, y1 - y0);
  g.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  t.image = c; return t;
}

function condensed(g, text, x, y, px, color, maxW) {
  g.save(); g.font = `800 ${px}px Archivo`;
  let w = g.measureText(text).width * 0.72;
  if (maxW && w > maxW) { px *= maxW / w; g.font = `800 ${px}px Archivo`; w = maxW; }
  g.scale(0.72, 1); g.fillStyle = color; g.fillText(text, x / 0.72, y); g.restore();
  return px;
}

function projectPoster(i) {
  const p = projects[i];
  return (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#efe2cc'); gr.addColorStop(1, '#e2c4a2');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    // big sun disc behind the type, poster style
    g.fillStyle = '#d4553c'; g.beginPath(); g.arc(w * 0.78, h * 0.42, h * 0.34, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#b8432f'; for (let k = 0; k < 4; k++) g.fillRect(w * 0.6, h * (0.5 + k * 0.06), w * 0.4, h * 0.022);
    g.font = '500 30px "Geist Mono"'; g.fillStyle = '#7a2a1d';
    g.fillText(`PROJECT ${String(i + 1).padStart(2, '0')} / ${String(projects.length).padStart(2, '0')}`, 46, 72);
    condensed(g, p.name.toUpperCase(), 40, h * 0.68, 210, '#1f1813', w * 0.82);
    g.font = '500 26px "Geist Mono"'; g.fillStyle = '#3b2a20';
    g.fillText((p.stack.length ? p.stack.join(' · ') : 'Open the case study →').toUpperCase(), 46, h - 52);
  };
}

function togetherPoster() {
  return (g, w, h) => {
    g.fillStyle = '#efe4d2'; g.fillRect(0, 0, w, h);
    g.font = 'italic 400 110px "Instrument Serif"'; g.fillStyle = '#c63f2b'; g.fillText('Together', 44, 120);
    g.font = '500 25px "Geist Mono"'; g.fillStyle = '#5b3a2b'; g.fillText('ORGANISATIONS · ROLES', 50, 170);
    orgs.slice(0, 6).forEach((o, k) => {
      const y = 228 + k * 42;
      condensed(g, o.org.toUpperCase(), 48, y, 44, '#1f1813');
      g.font = '500 22px "Geist Mono"'; g.fillStyle = '#7a4a35'; g.fillText(o.role.toUpperCase(), w * 0.42, y - 4);
    });
  };
}

function neonDiner(img) {
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  // the empty frame on the roof slopes up to the right
  g.save(); g.setTransform(1, -0.215, 0, 1, 578, 278);
  g.font = 'italic 400 128px "Instrument Serif"';
  g.shadowColor = '#ff5a3a'; g.shadowBlur = 26; g.fillStyle = '#ff6a48'; g.fillText('Together', 0, 0);
  g.shadowBlur = 6; g.fillStyle = '#fff0e0'; g.fillText('Together', 0, 0);
  g.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

// ---------------------------------------------------------------- chapter base
function base(A, o) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.1, 4000);
  camera.filmGauge = 35;
  const backdrop = createBackdrop(A[o.pano], { horizon: o.horizon ?? 0.57, grade: o.grade });
  backdrop.rotation.y = o.yaw ?? 0;
  scene.add(backdrop);
  const ground = createGround(A.ground, { tint: o.groundTint ?? 0xffffff });
  const road = createRoad(A.road, { tint: o.roadTint ?? 0xffffff });
  road.userData.lockX = true;
  scene.add(ground, road);
  scene.add(new THREE.HemisphereLight(o.hemi?.[0] ?? 0xbfd8d6, o.hemi?.[1] ?? 0x8a4a36, o.hemi?.[2] ?? 1.6));
  const sun = new THREE.DirectionalLight(o.sun?.[0] ?? 0xfff0dc, o.sun?.[1] ?? 2.4);
  sun.userData.dir = (o.sunDir ?? V(-20, 40, 30)).clone().normalize();
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 80 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02; sun.shadow.radius = 4;
  scene.add(sun, sun.target);
  const catcher = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), new THREE.ShadowMaterial({ color: o.shadowColor ?? 0x3a140c, opacity: o.shadowOpacity ?? 0.5 }));
  catcher.rotation.x = -Math.PI / 2; catcher.position.y = 0.03; catcher.receiveShadow = true; catcher.material.depthWrite = false; catcher.renderOrder = -3;
  scene.add(catcher);
  const car = makeCar();
  scene.add(car.group);
  const shadow = blobShadow(2.7, 5.6, (o.shadow ?? 0.55) * 0.7);
  car.group.add(shadow);
  const dust = createDust(o.dust);
  car.group.add(dust.group);
  return { scene, camera, backdrop, ground, road, car, dust, sun, catcher, state: { pos: V(0, 0, 0), look: V(0, 0, 0), f: 30, roll: 0 }, target: { pos: V(0, 0, 0), look: V(0, 0, 0), f: 30, roll: 0 } };
}

/** Each chapter: camera keys, car keys, extras; update() places everything for a given vh. */
function chapter(A, opts, extras) {
  const c = base(A, opts);
  const carZ = monotone(opts.carZ), carX = monotone(opts.carX ?? [[0, 0]]);
  const ex = extras ? extras(c) : {};
  const exUpdate = ex.update; delete ex.update;
  const orbit = { yaw: 0, pitch: 0 };
  const carPos = V(0, 0, 0), prev = V(0, 0, 0), tmp = V(0, 0, 0), camPos = V(0, 0, 0), relPos = V(0, 0, 0), relLook = V(0, 0, 0), UP = V(0, 1, 0), q = new THREE.Quaternion();
  let lastZ = null, lastT = -1;
  c.travelled = 0; c.yaw = 0;
  c.update = (vh, t, dt, mouse) => {
    const fresh = lastT < 0 || t - lastT > 0.3; // chapter just came on screen: no easing from stale state
    lastT = t;
    // car: scroll keys. A cruising chapter keeps the car parked and streams the ground under it
    // instead (so landmarks like the title stay fixed in the landscape); the wheels roll to match.
    const cruiseSpeed = opts.cruise ? opts.cruise(vh) : 0;
    const ds = fresh ? 0 : cruiseSpeed * dt;
    c.travelled += ds;
    const z = carZ(vh), x = carX(vh);
    // heading = the path's direction, averaged over a few vh: tied to the scroll, so the car
    // only turns while it is actually moving along the curve (never rotates in place)
    let sx = 0, sz = 0;
    for (let k = -4; k <= 4; k += 2) { sx += carX(vh + k + 1) - carX(vh + k - 1); sz += carZ(vh + k + 1) - carZ(vh + k - 1); }
    c.yaw = Math.abs(sx) > 1e-4 ? Math.atan2(sx, Math.max(0.05, sz)) : 0;
    prev.copy(carPos); carPos.set(x, 0, z);
    c.car.place(x, z, c.yaw, ds);
    c.ground.material.uniforms.uScroll.value = c.road.material.uniforms.uScroll.value = c.travelled;
    // body bounce while moving
    const speed = lastZ === null || dt === 0 ? cruiseSpeed : Math.abs(z - lastZ) / dt + cruiseSpeed;
    lastZ = z;
    const moving = THREE.MathUtils.clamp(speed / 6, 0, 1);
    c.car.group.children[0].position.y = moving * (Math.sin(t * 23) * 0.006 + Math.sin(t * 7.3) * 0.008);
    c.car.group.children[0].rotation.x = moving * Math.sin(t * 5.1) * 0.003;
    // camera: spline target, then a short time-based glide so wheel steps blend into one move
    // smoothing runs in car-relative space so a cruising car never drifts out of frame
    evalCamera(opts.cam, vh, carPos, c.target);
    c.target.pos.sub(carPos); c.target.look.sub(carPos);
    if (c.introK) c.target.pos.addScaledVector(INTRO_OFFSET, c.introK); // opening glide from high and far
    const k = fresh ? 1 : 1 - Math.exp(-dt * 3.6); // ~0.3 s glide: fast flicks become one smooth move
    relPos.lerp(c.target.pos, k); relLook.lerp(c.target.look, k);
    c.state.f += (c.target.f - c.state.f) * k; c.state.roll += (c.target.roll - c.state.roll) * k;
    c.state.pos.copy(relPos).add(carPos); c.state.look.copy(relLook).add(carPos);
    // cursor orbit: swing the camera around its target, damped
    orbit.yaw += ((mouse.x * (opts.orbit ?? 0.12)) - orbit.yaw) * Math.min(1, dt * 3);
    orbit.pitch += ((mouse.y * 0.035) - orbit.pitch) * Math.min(1, dt * 3);
    tmp.subVectors(c.state.pos, c.state.look);
    q.setFromAxisAngle(UP, orbit.yaw); tmp.applyQuaternion(q);
    tmp.y += tmp.length() * orbit.pitch;
    camPos.copy(c.state.look).add(tmp);
    c.camera.setFocalLength(c.state.f * (innerWidth < innerHeight ? 0.6 : 1));
    aim(c.camera, camPos, c.state.look, c.state.roll);
    // sun shadow box rides with the car
    c.sun.position.copy(carPos).addScaledVector(c.sun.userData.dir, 40); c.sun.target.position.copy(carPos);
    c.catcher.position.set(carPos.x, 0.03, carPos.z);
    // painted layers follow
    c.backdrop.position.copy(c.camera.position);
    followGround([c.ground, c.road], c.camera);
    c.dust.update(t, c.camera, moving * (opts.dustAmt ?? 1));
    if (exUpdate) exUpdate(vh, t, dt, carPos, mouse);
  };
  c.resize = () => { c.camera.aspect = innerWidth / innerHeight; c.camera.updateProjectionMatrix(); };
  c.carPos = carPos;
  return Object.assign(c, ex, { id: opts.id });
}

// ---------------------------------------------------------------- the five chapters
export function buildChapters(A) {
  const out = [];

  // ===== Arrival — noon. Car cruising; name stands in the desert behind it.
  out.push(chapter(A, {
    id: 'arrival', pano: 'p1', yaw: 0, groundTint: 0xf0d2c2, roadTint: 0xf2d6c6,
    grade: { top: 0x47777b, exposure: 1.0 },
    sunDir: V(-30, 50, -20), orbit: 0.22,
    cruise: () => 13,
    carZ: [[0, 0], [300, 0]],
    cam: [
      // rear three-quarter hero -> side -> front three-quarter
      { at: 0, pos: rel(-3.4, 0.85, -8.4), look: rel(0.6, 1.25, 6), f: 30, roll: -9 },
      { at: 28, pos: rel(-3.2, 0.85, -7.8), look: rel(0.6, 1.25, 6), f: 30, roll: -9 },
      { at: 80, pos: rel(-6.2, 1.0, 0.4), look: rel(0, 0.8, 0.6), f: 32, roll: -3 },
      { at: 125, pos: rel(-4.2, 0.95, 6.8), look: rel(0.2, 0.75, 0.2), f: 30, roll: 3 },
      { at: 142, pos: rel(-4.4, 1.1, 6.6), look: rel(0.2, 0.75, 0.2), f: 30, roll: 2 },
      ...craneArc(142, 250),
      // keeps climbing into the incoming cloud bank (transition 248-312), as if flying up into it
      { at: 262, pos: rel(0, 38, -6), look: rel(0, 0, 2), f: 32, roll: 0 },
      { at: 285, pos: rel(0, 55, -8), look: rel(0, 0, 2.5), f: 32, roll: 0 },
      { at: 312, pos: rel(0, 72, -10), look: rel(0, 0, 3), f: 32, roll: 0 },
    ],
  }, (c) => {
    // the name stands ~300 m out on the desert floor like a landmark: fixed in the landscape,
    // tilting with the ground under the camera's Dutch angle, and always behind the car
    const title = createTitle(titleTexture({ kicker: 'Chapter 00 · Arrival', accent: person.first, lines: ['Hassaan', 'Ghayas'] }), 70);
    const TITLE_AT = V(-26 + title.userData.width / 2, 0, 300); // centred just right of the road, 300 m out
    c.scene.add(title);
    const planet = createSprite(A.planet, 170, { order: -8 });
    c.scene.add(planet);
    const clouds = A.clouds ? createSprite(A.clouds, 260, { order: -7, opacity: 0.85 }) : null;
    if (clouds) c.scene.add(clouds);
    const plants = [];
    for (let k = 0; k < 10; k++) {
      const s = createSprite(A.plants[k % A.plants.length], 2.5 + (k % 3), { depthWrite: true, order: 1 });
      s.userData.off = V(k % 3 === 0 ? -(36 + (k * 5) % 20) : 11 + (k * 7) % 16, 0, k * 23);
      c.scene.add(s); plants.push(s);
    }
    return {
      title,
      update(vh, t, dt, car) {
        title.position.copy(TITLE_AT);
        title.rotation.set(0, Math.PI + 0.05, 0); // faces back down the road
        const op = 1 - THREE.MathUtils.smoothstep(vh, 32, 70);
        title.userData.mesh.material.opacity = op; title.children[1].material.opacity = op;
        title.visible = op > 0.01;
        planet.position.set(car.x - 140, 62, car.z + 460); planet.lookAt(c.camera.position);
        if (clouds) { clouds.position.set(car.x + 60 - (t * 2) % 200, 120, car.z + 700); clouds.lookAt(c.camera.position); }
        // plants loop past the car so the cruise reads at speed
        for (const s of plants) {
          const span = 230, zz = ((s.userData.off.z - c.travelled) % span + span) % span - 60;
          s.position.set(s.userData.off.x, s.geometry.parameters.height / 2 - 0.1, car.z + zz);
          s.lookAt(c.camera.position.x, s.position.y, c.camera.position.z);
        }
      },
    };
  }));

  // ===== Code — afternoon. Four project billboards along the road.
  const B = [40, 76, 112, 148]; // 36 m apart: an even drive between stops
  out.push(chapter(A, {
    id: 'code', pano: 'p2', yaw: 0.4, groundTint: 0xf4d4bb, roadTint: 0xf5d8c2,
    grade: { top: 0x3f7a7a, exposure: 1.0 }, sunDir: V(-40, 30, -10), sun: [0xffe2bf, 2.6], orbit: 0.1,
    // continuous drive: slow past each billboard (never stopped), faster between them
    carZ: [[248, B[0] - 41], ...B.flatMap((z, i) => { const R = 330 + i * 35; return [[R - 9, z - 12], [R + 9, z - 2]]; }), [470, B[3] + 16], [520, B[3] + 42]],
    cam: [
      { at: 248, pos: [-3, 1.5, B[0] - 52], look: [9, 4.5, B[0]], f: 30, roll: -2 },
      { at: 295, pos: [-3.1, 1.5, B[0] - 36], look: [10, 5, B[0] + 1], f: 30, roll: -2 },
      ...B.flatMap((z, i) => {
        const R = 330 + i * 35;
        const keys = [
          { at: R - 9, pos: [-3.2, 1.5, z - 23], look: [11, 5.4, z + 1.5], f: 30, roll: -2 },
          { at: R + 9, pos: [-3.0, 1.5, z - 13], look: [11, 5.1, z + 4], f: 30, roll: -2 },
        ];
        // between stops: keep rolling and let the view drift from this billboard toward the next
        if (i < B.length - 1) keys.push({ at: R + 17.5, pos: [-2.9, 1.5, (z + B[i + 1]) / 2 - 18], look: [10.5, 5, (z + B[i + 1]) / 2 + 3], f: 30, roll: -2 });
        return keys;
      }),
      { at: 470, pos: [-2, 1.4, B[3] + 4], look: [0, 2, B[3] + 50], f: 30 },
      { at: 520, pos: [-2, 1.4, B[3] + 30], look: [0, 2, B[3] + 80], f: 30 },
    ],
  }, (c) => {
    const boards = B.map((z, i) => {
      const tex = composite(A.billboard.image, [196, 136, 1343, 596], projectPoster(i));
      const s = createSprite(tex, 10.5, { depthWrite: true, order: 1 });
      s.position.set(12.5, 0, z); s.rotation.y = Math.PI + 0.46;
      plant(c.scene, s, 10.5, PAD.billboard, 11, 2.5);
      c.scene.add(s); return s;
    });
    for (let k = 0; k < 14; k++) {
      const s = createSprite(A.plants[(k + 2) % A.plants.length], 2.2 + (k % 3) * 1.2, { depthWrite: true, order: 1 });
      const side = k % 3 === 0 ? 1 : -1;
      s.position.set(side * (10 + (k * 5) % 22), 0, -20 + k * 19); s.position.y = s.geometry.parameters.height / 2 - 0.1;
      s.rotation.y = Math.PI; c.scene.add(s);
    }
    const clouds = A.clouds ? createSprite(A.clouds, 240, { order: -7, opacity: 0.7 }) : null;
    if (clouds) c.scene.add(clouds);
    return { boards, update(vh, t) { if (clouds) { clouds.position.set(-40 + (t * 1.5) % 120, 110, 760); clouds.lookAt(c.camera.position); } } };
  }));

  // ===== Camera — golden hour. The drive-in screen (blank for now).
  out.push(chapter(A, {
    id: 'camera', pano: 'p3', yaw: 0.2, groundTint: 0xf2b48c, roadTint: 0xf0b088,
    grade: { top: 0x7a5a5e, exposure: 1.0 }, sunDir: V(-60, 12, 80), sun: [0xffb070, 2.4], hemi: [0xf0b590, 0x6a3020, 1.4], orbit: 0.1,
    carZ: [[500, -45], [560, 20], [640, 21], [700, 24]],
    cam: [
      { at: 500, pos: [5, 1.4, -6], look: [0, 6, 70], f: 28 },
      { at: 560, pos: [-4.5, 1.3, 8], look: [0, 9, 70], f: 28 },
      { at: 580, pos: [-2.4, 1.25, 12.5], look: [0, 10, 70], f: 28 },
      { at: 600, pos: [-2.2, 1.25, 13.2], look: [0, 10, 70], f: 28 },
      { at: 640, pos: [0, 2.6, 6], look: [0, 11, 70], f: 26 },
      { at: 680, pos: [0, 3.2, 4], look: [0, 12, 70], f: 26 },
    ],
  }, (c) => {
    // the painted drive-in screen
    const W = 34;
    const frame = createSprite(A.screen, W / 1.5, { depthWrite: true, order: 1 });
    frame.position.set(0, 0, 72); frame.rotation.y = Math.PI;
    plant(c.scene, frame, W / 1.5, PAD.screen, W * 0.95, 5);
    c.scene.add(frame);
    // the screen stays blank for now (the film was taken off; something else will go here)
    // speaker posts in rows
    const postMat = new THREE.MeshLambertMaterial({ color: 0x4a2c20 });
    for (const z of [34, 44]) for (let x = -14; x <= 14; x += 7) {
      if (Math.abs(x) < 3) continue;
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.2, 6), postMat); p.position.set(x, 0.6, z);
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.22, 0.12), postMat); b.position.set(x, 1.25, z);
      c.scene.add(p, b);
    }
    for (let k = 0; k < 10; k++) {
      const s = createSprite(A.plants[k % A.plants.length], 2.4 + (k % 3), { depthWrite: true, order: 1 });
      s.position.set((k % 2 ? -1 : 1) * (18 + (k * 9) % 30), 0, 10 + k * 9); s.position.y = s.geometry.parameters.height / 2 - 0.1;
      s.rotation.y = Math.PI; c.scene.add(s);
    }
    const glow = new THREE.PointLight(0xfff0d8, 30, 60, 1.4); glow.position.set(0, 8, 60); c.scene.add(glow);
    return {};
  }));

  // ===== Together — dusk. The diner, its neon, the car parked out front.
  out.push(chapter(A, {
    id: 'together', pano: 'p3', yaw: 2.2, groundTint: 0x9a7f9a, roadTint: 0x9a8098,
    grade: { top: 0x2c2c55, exposure: 0.85, sat: 0.9, dusk: 0.75, duskCol: 0x403070 }, sunDir: V(40, 8, -40), sun: [0xff9a6a, 1.2], hemi: [0x6a6aa8, 0x3a2030, 1.1], orbit: 0.1, shadow: 0.4,
    // pulls into the spot while still rolling (one smooth arc), then eases to a stop already straight
    carZ: [[660, -45], [690, -8], [706, 11], [732, 19.4], [800, 19.4]], carX: [[660, 0], [684, 0], [710, -6.2], [800, -6.2]],
    dust: { color: 0xc6b3c4, shade: 0x7a6280 },
    cam: [
      { at: 660, pos: [7, 1.6, -10], look: [-6, 3, 32], f: 30 },
      { at: 712, pos: [7.5, 1.7, 2], look: [-7, 3.6, 34], f: 30 },
      { at: 733, pos: [7.2, 1.75, 6], look: [-7.5, 4.2, 36], f: 30 },
      { at: 747, pos: [7.0, 1.75, 6.6], look: [-7.5, 4.2, 36], f: 30 },
      { at: 800, pos: [4, 1.5, 12], look: [-9, 4.6, 40], f: 30 },
      { at: 840, pos: [3, 1.6, 15], look: [-9, 5, 42], f: 30 },
    ],
  }, (c) => {
    const diner = createSprite(neonDiner(A.diner.image), 13, { depthWrite: true, order: 1 });
    diner.position.set(-15, 0, 38); diner.rotation.y = Math.PI - 0.35;
    plant(c.scene, diner, 13, PAD.diner, 16, 6);
    c.scene.add(diner);
    const board = createSprite(composite(A.billboard.image, [196, 136, 1343, 596], togetherPoster()), 9.5, { depthWrite: true, order: 1 });
    board.position.set(9, 0, 58); board.rotation.y = Math.PI + 0.25;
    plant(c.scene, board, 9.5, PAD.billboard, 10, 2.5); c.scene.add(board);
    // warm spill from the diner windows onto the ground + a light on the car
    c.ground.material.uniforms.uLight.value.set(0.5, 0.28, 0.12); c.ground.material.uniforms.uLightPos.value.set(-12, 0, 33); c.ground.material.uniforms.uLightR.value = 14;
    const warm = new THREE.PointLight(0xffa860, 40, 30, 1.5); warm.position.set(-10, 3, 30); c.scene.add(warm);
    for (let k = 0; k < 8; k++) {
      const s = createSprite(A.plants[k % A.plants.length], 2.2 + (k % 3), { depthWrite: true, order: 1 });
      s.position.set((k % 2 ? 1 : -1) * (14 + (k * 7) % 20), 0, 20 + k * 8); s.position.y = s.geometry.parameters.height / 2 - 0.1;
      s.rotation.y = Math.PI; s.material.color.setScalar(0.55); c.scene.add(s);
    }
    c.car.setLights(1);
    return {};
  }));

  // ===== Finale — night. Campfire, tent, moon; contact.
  out.push(chapter(A, {
    id: 'finale', pano: 'p5', yaw: 0.1, groundTint: 0x34406e, roadTint: 0x3a4676,
    grade: { top: 0x06122e, exposure: 1.0 }, sunDir: V(30, 40, 60), sun: [0x9fb3ff, 0.6], hemi: [0x3a4a8a, 0x1a1430, 0.8], orbit: 0.12, shadow: 0.35,
    carZ: [[820, 0], [1000, 0]], dustAmt: 0,
    cam: [
      { at: 820, pos: [-10, 1.6, -9], look: [2, 2, 12], f: 28 },
      { at: 880, pos: [-8.2, 1.55, -6.5], look: [2, 2.8, 14], f: 28 },
      { at: 898, pos: [-7.6, 1.5, -5.6], look: [2, 3.4, 16], f: 28 },
      { at: 912, pos: [-7.5, 1.5, -5.4], look: [2, 3.4, 16], f: 28 },
      { at: 960, pos: [-7.5, 1.6, -5.4], look: [1, 30, 110], f: 26 },
      { at: 1000, pos: [-7.5, 1.8, -5.4], look: [0, 80, 140], f: 24 },
    ],
  }, (c) => {
    const tent = createSprite(A.tent, 4.6, { depthWrite: true, order: 1 });
    tent.position.set(9.5, 0, 16); tent.rotation.y = Math.PI + 0.5;
    plant(c.scene, tent, 4.6, PAD.tent, 5, 3); tent.material.color.setRGB(0.42, 0.4, 0.52);
    c.scene.add(tent);
    const moon = createSprite(A.moon, 70, { order: -8 }); moon.position.set(120, 260, 900); c.scene.add(moon);
    const planet = createSprite(A.planet, 46, { order: -8 }); planet.position.set(-160, 150, 800); planet.material.color.setRGB(0.75, 0.6, 0.65); c.scene.add(planet);
    // campfire: layered flame cards + embers + flickering light
    const fire = new THREE.Group(); fire.position.set(4.5, 0, 9.5); fire.scale.setScalar(1.6); c.scene.add(fire);
    const flameTex = glowTexture('rgba(255,230,160,1)', 'rgba(255,90,20,0)');
    const flames = [0, 1, 2].map((k) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1.1 - k * 0.25, 1.8 - k * 0.4), new THREE.MeshBasicMaterial({ map: flameTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, color: [0xff7a30, 0xffb050, 0xfff0c0][k], toneMapped: false }));
      m.position.y = 0.6 - k * 0.1; m.renderOrder = 6; fire.add(m); return m;
    });
    const logMat = new THREE.MeshLambertMaterial({ color: 0x2a160e });
    for (let k = 0; k < 4; k++) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 1.2, 5), logMat); l.rotation.set(Math.PI / 2 - 0.25, k * 0.8, 0); l.position.y = 0.12; fire.add(l); }
    const N = 40, emb = new THREE.BufferGeometry(); const ep = new Float32Array(N * 3), seed = Array.from({ length: N }, () => Math.random());
    emb.setAttribute('position', new THREE.BufferAttribute(ep, 3));
    const embers = new THREE.Points(emb, new THREE.PointsMaterial({ color: 0xffb060, size: 0.06, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    fire.add(embers);
    const fl = new THREE.PointLight(0xff8a3c, 26, 18, 1.4); fl.position.set(0, 1, 0); fire.add(fl);
    c.ground.material.uniforms.uLightPos.value.set(4.5, 0, 9.5); c.ground.material.uniforms.uLightR.value = 7;
    // headlights wash the ground ahead of the car
    c.road.material.uniforms.uLightPos.value.set(0, 0, 9); c.road.material.uniforms.uLightR.value = 6; c.road.material.uniforms.uLight.value.set(0.35, 0.32, 0.26);
    c.car.setLights(1);
    return {
      update(vh, t) {
        const f = 0.8 + 0.2 * Math.sin(t * 13) * Math.sin(t * 7.7) + 0.1 * Math.sin(t * 31);
        flames.forEach((m, k) => { m.scale.set(1 + 0.08 * Math.sin(t * (9 + k * 3)), f + 0.1 * Math.sin(t * (11 + k)), 1); m.lookAt(c.camera.position.x, fire.position.y + m.position.y, c.camera.position.z); });
        fl.intensity = 22 * f;
        c.ground.material.uniforms.uLight.value.setRGB(0.9 * f, 0.42 * f, 0.15 * f);
        for (let i = 0; i < N; i++) { const life = (t * 0.35 + seed[i]) % 1; ep[i * 3] = Math.sin(seed[i] * 40 + t) * 0.3 * life; ep[i * 3 + 1] = 0.4 + life * 3.2; ep[i * 3 + 2] = Math.cos(seed[i] * 30 + t) * 0.3 * life; }
        emb.attributes.position.needsUpdate = true;
        moon.lookAt(c.camera.position); planet.lookAt(c.camera.position);
      },
    };
  }));

  return out;
}
