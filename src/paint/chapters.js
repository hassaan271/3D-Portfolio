import * as THREE from 'three';
import { makeCar } from './car.js';
import { evalCamera, aim, monotone } from './path.js';
import { createBackdrop, createGround, createRoad, followGround, createDust, titleTexture, createTitle, createSprite, blobShadow, glowTexture, createMotes } from './layers.js';
import { person, orgs, deckProjects, screenFilm } from '../content.js';
import { condensed, cardCanvas, cardBackCanvas } from './posters.js';
import { createProjection } from './screen.js';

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
// The Deck (Code chapter): one stop per project card, spread evenly over the carousel's scroll
export const DECK = { z: 40, from: 336, to: 444 };
const N_CARDS = Math.max(1, deckProjects.length);
export const DECK_RESTS = N_CARDS === 1 ? [390] : deckProjects.map((_, i) => DECK.from + (i * (DECK.to - DECK.from)) / (N_CARDS - 1));
export const RESTS = [...DECK_RESTS, 590, 740, 905];
/** Which card is in front, as a float: scrolling eases into a hold on each card. */
export function deckPosition(vh) {
  if (N_CARDS === 1) return 0;
  const f = clamp01((vh - DECK.from) / (DECK.to - DECK.from)) * (N_CARDS - 1), i = Math.floor(f), fr = f - i;
  return Math.min(N_CARDS - 1, i + THREE.MathUtils.smoothstep(fr, 0.28, 0.72));
}
const clamp01 = (v) => Math.min(1, Math.max(0, v));

const STILL = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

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
      // the lens widens as it climbs so the overhead takes in the whole desert; locked-off crane
      f: 30 - 4 * e, roll: 0, rig: 0.15 * (1 - e),
    });
  }
  return keys;
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);

/** A chapter headline in the opening's style: giant condensed type standing out in the landscape,
 *  centred on `at`, turned toward `face`, and faded in and out over `fade` = [in0, in1, out0, out1] vh.
 *  `dim` darkens it for dusk and night so it sits in the light of the scene. */
function landmark(scene, { kicker, accent, lines, height, at, face, fade, dim = 1, haze }) {
  const t = createTitle(titleTexture({ kicker, accent, lines, haze }), height);
  const w = t.userData.width, ry = Math.atan2(face.x - at.x, face.z - at.z);
  t.rotation.y = ry;
  t.position.set(at.x - Math.cos(ry) * w / 2, 0, at.z + Math.sin(ry) * w / 2); // centre the bottom-left-origin plane
  const m = t.userData.mesh.material, sh = t.children[1].material;
  m.color.setScalar(dim);
  scene.add(t);
  return (vh) => {
    const op = THREE.MathUtils.smoothstep(vh, fade[0], fade[1]) * (1 - THREE.MathUtils.smoothstep(vh, fade[2], fade[3]));
    m.opacity = op; sh.opacity = op; t.visible = op > 0.01;
  };
}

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
  const motes = createMotes(o.motes);
  scene.add(motes.points);
  return { scene, camera, backdrop, ground, road, car, dust, motes, sun, catcher, state: { pos: V(0, 0, 0), look: V(0, 0, 0), f: 30, roll: 0, rig: 0.4 }, target: { pos: V(0, 0, 0), look: V(0, 0, 0), f: 30, roll: 0, rig: 0.4 } };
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
    // ~0.15 s glide: enough to merge wheel steps into one move, short enough that the camera
    // answers the scroll at once (Lenis already smooths the input; two long filters felt sticky)
    const k = fresh ? 1 : 1 - Math.exp(-dt * 7);
    relPos.lerp(c.target.pos, k); relLook.lerp(c.target.look, k);
    c.state.f += (c.target.f - c.state.f) * k; c.state.roll += (c.target.roll - c.state.roll) * k; c.state.rig += (c.target.rig - c.state.rig) * k;
    c.state.pos.copy(relPos).add(carPos); c.state.look.copy(relLook).add(carPos);
    // cursor orbit: swing the camera around its target, damped
    orbit.yaw += ((mouse.x * (opts.orbit ?? 0.12)) - orbit.yaw) * Math.min(1, dt * 3);
    orbit.pitch += ((mouse.y * 0.035) - orbit.pitch) * Math.min(1, dt * 3);
    tmp.subVectors(c.state.pos, c.state.look);
    q.setFromAxisAngle(UP, orbit.yaw); tmp.applyQuaternion(q);
    tmp.y += tmp.length() * orbit.pitch;
    camPos.copy(c.state.look).add(tmp);
    // parked car: the camera floats a little (a steadicam operator never stands dead still),
    // so a held frame keeps breathing instead of freezing when the visitor stops scrolling
    if (!STILL) {
      const fl = (1 - moving) * Math.min(1, tmp.length() / 6);
      camPos.x += fl * (Math.sin(t * 0.31) * 0.22 + Math.sin(t * 0.17 + 1.3) * 0.12);
      camPos.y += fl * Math.sin(t * 0.23 + 0.6) * 0.07;
      camPos.z += fl * Math.sin(t * 0.27 + 2.1) * 0.16;
    }
    c.camera.setFocalLength(c.state.f * (innerWidth < innerHeight ? 0.6 : 1));
    aim(c.camera, camPos, c.state.look, c.state.roll);
    // the operator: a camera hard-mounted to the car picks up the road (fast, small, only while
    // moving); a locked-off or craned camera only breathes. Long lenses magnify angular shake,
    // so amplitude falls with focal length the way a heavier rig would steady it.
    if (!STILL) {
      const amp = Math.sqrt(30 / c.state.f), rig = c.state.rig, road = rig * moving * amp, breathe = (1 - rig) * amp;
      c.camera.rotateX(road * (Math.sin(t * 17.3) * 0.0007 + Math.sin(t * 26.1 + 1.7) * 0.0005) + breathe * (Math.sin(t * 0.71) * 0.0011 + Math.sin(t * 1.13 + 2) * 0.0006));
      c.camera.rotateY(road * Math.sin(t * 11.7 + 0.4) * 0.0004 + breathe * Math.sin(t * 0.53 + 1) * 0.0014);
      c.camera.rotateZ(road * Math.sin(t * 9.3 + 2.2) * 0.0009);
      c.camera.position.y += road * (Math.sin(t * 21.7) * 0.004 + Math.sin(t * 6.1) * 0.003);
    }
    // sun shadow box rides with the car
    c.sun.position.copy(carPos).addScaledVector(c.sun.userData.dir, 40); c.sun.target.position.copy(carPos);
    c.catcher.position.set(carPos.x, 0.03, carPos.z);
    // painted layers follow
    c.backdrop.position.copy(c.camera.position);
    followGround([c.ground, c.road], c.camera);
    c.dust.update(t, c.camera, moving * (opts.dustAmt ?? 1));
    c.motes.update(t, c.camera.position);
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
      // SHOT 1 - the title. Chase car, rear three-quarter, 28mm: wide enough to stand the name in
      // the desert behind the car. A 3 deg lean for energy, not a Dutch angle.
      { at: 0, pos: rel(-3.4, 0.8, -8.4), look: rel(0.6, 1.75, 6), f: 28, roll: -3, rig: 0.7 },
      // slow push in as the name fades: same lens, the camera closes the distance
      { at: 30, pos: rel(-3.0, 0.78, -7.0), look: rel(0.5, 1.5, 6), f: 30, roll: -2, rig: 0.8 },
      // SHOT 2 - side tracking on an arm at hub height, 40mm: flat, low, the car fills the
      // scope frame lengthways while the desert streams past behind it
      { at: 72, pos: rel(-7.6, 0.62, 0.2), look: rel(0, 0.74, 0.2), f: 35, roll: 0, rig: 1 },
      // SHOT 3 - bumper cam, front three-quarter, 24mm close and low: the wide lens stretches the
      // nose toward us so the car looms over the camera
      { at: 104, pos: rel(-2.9, 0.42, 5.4), look: rel(0.3, 0.8, 0), f: 24, roll: 0, rig: 1 },
      { at: 122, pos: rel(-3.2, 0.46, 5.9), look: rel(0.3, 0.78, 0), f: 24, roll: 0, rig: 1 },
      // SHOT 4 - the long lens. Camera car 38 m ahead on a 90mm: compression flattens car, road
      // and mesas into one plane, the whole desert pressing in on it
      { at: 146, pos: rel(-1.2, 1.2, 32), look: rel(0, 0.9, 0), f: 100, roll: 0, rig: 0.9 },
      { at: 160, pos: rel(-1.4, 1.25, 30), look: rel(0, 0.9, 0), f: 96, roll: 0, rig: 0.9 },
      // SHOT 5 - dolly zoom into the crane: the camera rushes from 35 m to 8 m while the lens opens
      // from 88 to 30mm, so the car holds its size while the world behind it opens up
      { at: 176, pos: rel(-4.44, 0.98, 6.58), look: rel(0.2, 0.75, 0.2), f: 30, roll: 0, rig: 0.3 },
      ...craneArc(176, 252),
      // keeps climbing into the incoming cloud bank (transition 248-312), as if flying up into it
      { at: 262, pos: rel(0, 38, -6), look: rel(0, 0, 2), f: 26, roll: 0, rig: 0 },
      { at: 285, pos: rel(0, 55, -8), look: rel(0, 0, 2.5), f: 26, roll: 0, rig: 0 },
      { at: 312, pos: rel(0, 72, -10), look: rel(0, 0, 3), f: 26, roll: 0, rig: 0 },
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

  // ===== Code — afternoon. The Deck: the car pulls up and the projects are dealt around it as
  // big playing cards. Scrolling turns the fan: the card in front stands tall and lit (its panel
  // opens), upcoming cards wait in an arc round the left and behind the car, seen ones lie down
  // in the sand like a discard pile. Works for any number of projects.
  const D = V(0, 0, DECK.z);
  const CAM = V(-1.2, 2.3, DECK.z - 17.5);
  out.push(chapter(A, {
    id: 'code', pano: 'p2', yaw: 0.4, groundTint: 0xf4d4bb, roadTint: 0xf5d8c2,
    grade: { top: 0x3f7a7a, exposure: 1.0 }, sunDir: V(-40, 30, -10), sun: [0xffe2bf, 2.6], orbit: 0.08,
    motes: { color: 0xf7e6cc, wind: [2.6, 0.12, -0.4] },
    // drives in past the camera, parks in the middle of the deck, leaves when the last card is seen
    carZ: [[248, DECK.z - 72], [296, DECK.z - 20], [326, DECK.z], [452, DECK.z], [480, DECK.z + 18], [520, DECK.z + 62]],
    cam: [
      // low by the road, 28mm: the car comes up from behind the lens and runs on toward the deal
      { at: 248, pos: [-3, 1.3, DECK.z - 38], look: [0, 1.3, DECK.z], f: 28, rig: 0.5 },
      { at: 300, pos: [-2.2, 1.9, DECK.z - 24], look: [0.5, 1.7, DECK.z], f: 30, rig: 0.4 },
      // the table: front card left of centre, the car beside it, the panel on the right
      { at: 328, pos: [CAM.x, CAM.y, CAM.z], look: [1.6, 2.1, DECK.z - 6], f: 32, rig: 0.15 },
      { at: 448, pos: [CAM.x + 0.6, CAM.y + 0.05, CAM.z + 0.7], look: [1.8, 2.1, DECK.z - 6], f: 32, rig: 0.15 },
      // and away down the road
      { at: 472, pos: [-2, 1.6, DECK.z - 8], look: [0, 1.4, DECK.z + 40], f: 30, rig: 0.8 },
      { at: 520, pos: [-2, 1.5, DECK.z + 22], look: [0, 1.5, DECK.z + 70], f: 30, rig: 0.9 },
    ],
  }, (c) => {
    // cards: two planes back to back (painted front, red back), rounded by the art's alpha
    const W = 2.5, H = 3.5, R = 8.6;
    const backTex = new THREE.CanvasTexture(cardBackCanvas()); backTex.colorSpace = THREE.SRGBColorSpace; backTex.anisotropy = 8;
    const cards = deckProjects.map((p) => {
      const tex = new THREE.CanvasTexture(cardCanvas(p)); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
      const g = new THREE.Group();
      const mk = (map) => new THREE.MeshBasicMaterial({ map, transparent: true, alphaTest: 0.5, toneMapped: false });
      const front = new THREE.Mesh(new THREE.PlaneGeometry(W, H), mk(tex));
      const back = new THREE.Mesh(new THREE.PlaneGeometry(W, H), mk(backTex)); back.rotation.y = Math.PI; back.position.z = -0.015;
      front.renderOrder = back.renderOrder = 2;
      front.userData.project = back.userData.project = p;
      g.add(front, back);
      // pivot at the bottom edge, so a card flips up from lying in the sand
      front.position.y = back.position.y = H / 2;
      const shadow = blobShadow(W * 1.1, 1.1, 0.4, '60,22,12');
      c.scene.add(g, shadow);
      return { p, g, front, back, shadow };
    });
    // the front slot sits off-axis (left of the car, seen from the camera) so the car stays in view
    const camAngle = Math.atan2(CAM.x - D.x, -(CAM.z - D.z)), A0 = camAngle + 0.5;
    const SP = cards.length > 9 ? (Math.PI * 2) / cards.length : 0.62;
    for (let k = 0; k < 14; k++) {
      const x = (k % 3 === 0 ? 1 : -1) * (10 + (k * 5) % 22), z = -20 + k * 19;
      if (Math.hypot(x, z - D.z) < 13) continue; // keep the table clear
      const s = createSprite(A.plants[(k + 2) % A.plants.length], 2.2 + (k % 3) * 1.2, { depthWrite: true, order: 1 });
      s.position.set(x, s.geometry.parameters.height / 2 - 0.1, z); s.rotation.y = Math.PI; c.scene.add(s);
    }
    const clouds = A.clouds ? createSprite(A.clouds, 240, { order: -7, opacity: 0.7 }) : null;
    if (clouds) c.scene.add(clouds);
    const headline = landmark(c.scene, { kicker: 'Chapter 01 · Code', accent: 'the', lines: ['Code'], height: 38, at: V(-34, 0, 235), face: V(-3, 0, 0), fade: [236, 262, 318, 342], haze: '#e9b494' });
    const smooth = (x, a, b) => THREE.MathUtils.smoothstep(x, a, b);
    const st = cards.map(() => ({ stand: 0, lift: 0, glow: 0 }));
    return {
      cards: cards.flatMap((k) => [k.front, k.back]),
      rests: DECK_RESTS,
      /** index of the card held in front at this scroll position, or -1 between cards / outside */
      activeProject(vh) {
        if (vh < 322 || vh > 456) return -1;
        const f = deckPosition(vh), i = Math.round(f);
        return Math.abs(f - i) < 0.12 ? i : -1;
      },
      update(vh, t, dt) {
        headline(vh);
        if (clouds) { clouds.position.set(-40 + (t * 1.5) % 120, 110, 760); clouds.lookAt(c.camera.position); }
        const f = deckPosition(vh), k1 = 1 - Math.exp(-Math.min(dt, 0.1) * 8);
        cards.forEach((cd, i) => {
          const o = i - f;                                    // <0 seen, 0 in front, >0 upcoming
          const dealt = smooth(vh, 298 + i * 2.5, 316 + i * 2.5);
          const discarded = smooth(-o, 0.55, 1.05);
          const front = Math.max(0, 1 - Math.abs(o) * 1.6);
          const s0 = st[i];
          s0.stand += ((dealt * (1 - discarded)) - s0.stand) * k1;   // 1 standing, 0 lying in the sand
          s0.lift += (front - s0.lift) * k1;
          // seen cards all go to one discard pile (front right of the car), each a little askew
          const a = A0 + Math.max(o, -1.25) * SP;
          const x = D.x + R * Math.sin(a) + (o < -1 ? Math.sin(i * 7.3) * 0.25 : 0), z = D.z - R * Math.cos(a) + (o < -1 ? Math.cos(i * 5.1) * 0.25 : 0);
          // face the camera, with a quarter of the fan's own turn left in so the arc reads
          // (blended along the shortest way round, angles wrap at +-pi)
          const camYaw = Math.atan2(CAM.x - x, CAM.z - z), fanYaw = Math.atan2(Math.sin(a), -Math.cos(a));
          const yaw = camYaw + Math.atan2(Math.sin(fanYaw - camYaw), Math.cos(fanYaw - camYaw)) * 0.25 + (o < -1 ? Math.sin(i * 3.7) * 0.3 : 0);
          const bob = Math.sin(t * 1.3 + i * 1.7) * 0.05 * s0.stand;
          cd.g.position.set(x, 0.02 + (o < -0.5 ? i * 0.012 : 0) + bob + s0.lift * 0.35 * s0.stand, z); // stacked on the pile
          cd.g.rotation.set(-(1 - s0.stand) * (Math.PI / 2 - 0.02), yaw, 0, 'YXZ');
          const sc = 0.001 + dealt * (1 + s0.lift * 0.14);
          cd.g.scale.setScalar(sc);
          // the front card is fully lit; the rest of the deck sits a little back in the shade
          const shade = 0.6 + 0.4 * Math.max(s0.lift, 1 - s0.stand);
          cd.front.material.color.setScalar(shade); cd.back.material.color.setScalar(shade);
          cd.g.visible = dealt > 0.001;
          cd.shadow.position.set(x, 0.04, z); cd.shadow.rotation.z = -yaw;
          cd.shadow.scale.set(sc, sc * (0.4 + (1 - s0.stand) * 2.6), 1);
          cd.shadow.material.opacity = 0.4 * dealt;
        });
      },
    };
  }));

  // ===== Camera — golden hour. The drive-in screen (blank for now).
  out.push(chapter(A, {
    id: 'camera', pano: 'p3', yaw: 0.2, groundTint: 0xf2b48c, roadTint: 0xf0b088,
    grade: { top: 0x7a5a5e, exposure: 1.0 }, sunDir: V(-60, 12, 80), sun: [0xffb070, 2.4], hemi: [0xf0b590, 0x6a3020, 1.4], orbit: 0.1,
    motes: { color: 0xffd9a0, opacity: 0.7, size: 0.1, wind: [1.6, 0.2, -0.3] },
    carZ: [[500, -45], [560, 20], [640, 21], [700, 24]],
    cam: [
      // low wide roadside, 24mm: the car blows past the lens toward the far screen
      { at: 500, pos: [5, 0.7, -6], look: [0, 5, 70], f: 24, rig: 0.2 },
      // it pulls in; a 35mm from the side keeps car and screen in one frame
      { at: 560, pos: [-4.8, 1.3, 9], look: [0, 5.6, 70], f: 35, rig: 0.4 },
      // THE frame: dead-centre one-point perspective from behind the parked car, 35mm.
      // Car silhouette low and centred, the screen above it, horizon dead level.
      { at: 580, pos: [-0.6, 1.5, 8.6], look: [0, 6.6, 70], f: 35, rig: 0.2 },
      { at: 602, pos: [0, 1.55, 10.2], look: [0, 6.8, 70], f: 36, rig: 0.15 },
      // crane up behind the car, lens widening: the screen grows to fill the frame
      { at: 640, pos: [0, 2.8, 6], look: [0, 10, 70], f: 28, rig: 0 },
      { at: 680, pos: [0, 3.8, 3], look: [0, 11, 70], f: 26, rig: 0 },
    ],
  }, (c) => {
    // the painted drive-in screen
    const W = 34;
    const frame = createSprite(A.screen, W / 1.5, { depthWrite: true, order: 1 });
    frame.position.set(0, 0, 72); frame.rotation.y = Math.PI;
    plant(c.scene, frame, W / 1.5, PAD.screen, W * 0.95, 5);
    c.scene.add(frame);
    // the picture: the reel plays on the face of the screen (title card until the file exists)
    // face corners measured from the art (the painting leans in perspective: left edge 205->157 px,
    // right edge 1338->1387 px, from y 189 to 683); the railing in front of it is kept by colour
    const projection = createProjection(frame, { corners: { tl: [206, 190], tr: [1337, 190], bl: [158, 682], br: [1386, 682] }, iw: 1536, ih: 1024, src: screenFilm?.screen ?? null });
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
    const headline = landmark(c.scene, { kicker: 'Chapter 02 · Camera', accent: 'behind the', lines: ['Camera'], height: 12, at: V(40, 0, 70), face: V(5, 0, -6), fade: [470, 496, 512, 532], dim: 0.96, haze: '#e69a6c' });
    return { screen: projection.mesh, sleep: (t) => projection.update(t, false, false), update(vh, t) { headline(vh); projection.update(t, vh > 430 && vh < 720, vh > 480 && vh < 690); } };
  }));

  // ===== Together — dusk. The diner, its neon, the car parked out front.
  out.push(chapter(A, {
    id: 'together', pano: 'p3', yaw: 2.2, groundTint: 0x9a7f9a, roadTint: 0x9a8098,
    grade: { top: 0x2c2c55, exposure: 0.85, sat: 0.9, dusk: 0.75, duskCol: 0x403070 }, sunDir: V(40, 8, -40), sun: [0xff9a6a, 1.2], hemi: [0x6a6aa8, 0x3a2030, 1.1], orbit: 0.1, shadow: 0.4,
    motes: { color: 0xd8c4e0, opacity: 0.45, wind: [1.2, 0.1, -0.2] },
    // pulls into the spot while still rolling (one smooth arc), then eases to a stop already straight
    carZ: [[660, -45], [690, -8], [706, 11], [732, 19.4], [800, 19.4]], carX: [[660, 0], [684, 0], [710, -6.2], [800, -6.2]],
    dust: { color: 0xc6b3c4, shade: 0x7a6280 },
    cam: [
      // telephoto across the road, 55mm: diner and neon compressed into one wall of light,
      // the car sliding into frame from behind the camera
      { at: 660, pos: [9, 1.9, -20], look: [-8, 3.6, 34], f: 55, rig: 0.4 },
      // as it pulls in, the lens backs off to 35mm and the camera drifts toward the lot
      { at: 712, pos: [7.5, 1.6, 1], look: [-7, 3.5, 34], f: 35, rig: 0.6 },
      // the stop: a slow handheld push toward the window, 38 -> 42mm
      { at: 733, pos: [7.2, 1.65, 5.6], look: [-8.4, 3.7, 36], f: 38, rig: 0.3 },
      { at: 750, pos: [6.6, 1.65, 7.4], look: [-8.6, 3.8, 36], f: 42, rig: 0.3 },
      { at: 800, pos: [4, 1.5, 12], look: [-9, 4.6, 40], f: 32, rig: 0.4 },
      { at: 840, pos: [3, 1.6, 15], look: [-9, 5, 42], f: 30, rig: 0.4 },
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
    // no landmark headline here: the diner's own neon sign names this chapter
    return {};
  }));

  // ===== Finale — night. Campfire, tent, moon; contact.
  out.push(chapter(A, {
    id: 'finale', pano: 'p5', yaw: 0.1, groundTint: 0x34406e, roadTint: 0x3a4676,
    grade: { top: 0x06122e, exposure: 1.0 }, sunDir: V(30, 40, 60), sun: [0x9fb3ff, 0.6], hemi: [0x3a4a8a, 0x1a1430, 0.8], orbit: 0.12, shadow: 0.35,
    motes: { color: 0xffb862, count: 90, size: 0.07, opacity: 0.9, additive: true, box: [40, 6, 50], wind: [0.25, 0.18, 0.1] },
    carZ: [[820, 0], [1000, 0]], dustAmt: 0,
    cam: [
      // long lens through the dark, 50mm: firelight, car and tent stacked close together
      { at: 820, pos: [-16, 1.4, -18], look: [1.5, 1.5, 8], f: 50, rig: 0.2 },
      // walk in to the fire on a 32mm, eye level
      { at: 880, pos: [-8.6, 1.5, -7], look: [3.5, 2.5, 12], f: 32, rig: 0.3 },
      // the conversation: locked-off, low and wide, 28mm. Car and fire in the bottom third,
      // the night sky holds the centre for the contact card.
      { at: 898, pos: [-7.6, 1.2, -5.6], look: [4, 3.2, 12], f: 28, rig: 0.15 },
      { at: 912, pos: [-7.5, 1.2, -5.4], look: [4, 3.2, 12], f: 28, rig: 0.15 },
      // last shot: tilt up from the fire into the stars as the lens opens to 20mm
      { at: 960, pos: [-7.5, 1.4, -5.4], look: [1, 30, 110], f: 24, rig: 0 },
      { at: 1000, pos: [-7.5, 1.8, -5.4], look: [0, 80, 140], f: 20, rig: 0 },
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
    const headline = landmark(c.scene, { kicker: 'Chapter 04 · Contact', accent: "let's", lines: ['Talk'], height: 38, at: V(96, 0, 150), face: V(-16, 0, -18), fade: [800, 826, 860, 880], dim: 0.5, haze: '#3a4676' });
    return {
      update(vh, t) {
        headline(vh);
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
