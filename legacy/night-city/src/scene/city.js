import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { Screen } from './screens.js';
import * as T from './textures.js';
import { projects, skills, tickerLines, person } from '../content.js';

// Street runs along +Z (direction of travel). Road |x| < 7, pavement to |x| < 11,
// facades at |x| = 11. Camera "right" when looking +Z is -X.
//   Square      z  -75 … 60
//   Chase       z   60 … 200
//   Code block  z  200 … 340  (blade screens)
//   Cinema      z  365 … 395  (left, x = +11)
//   Diner       z  456 … 484  (right, x = -11)
//   Finale plaza z 500 … 640

export const LAYOUT = {
  roadHalf: 7, facade: 11, lane: -2.5, kerb: -5.6,
  blades: [225, 257, 289, 321],
  cinemaZ: 380, dinerZ: 470, endZ: 645, startZ: -75,
};

const rand = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();

function buildingMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0x0c0e15, roughness: 0.85, metalness: 0.1 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vWNrm;')
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        vec4 wp4 = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wp4 = instanceMatrix * wp4;
        #endif
        wp4 = modelMatrix * wp4;
        vWPos = wp4.xyz;
        vWNrm = normalize(mat3(modelMatrix) * objectNormal);
        #ifdef USE_INSTANCING
          vWNrm = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);
        #endif`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWPos; varying vec3 vWNrm;
        float h21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          vec3 n = abs(vWNrm);
          if (n.y < 0.5) {
            float u = n.x > 0.5 ? vWPos.z : vWPos.x;
            vec2 cell = vec2(u / 2.4, vWPos.y / 3.3);
            vec2 id = floor(cell);
            vec2 f = fract(cell);
            float win = step(0.18, f.x) * step(f.x, 0.82) * step(0.25, f.y) * step(f.y, 0.78);
            float r = h21(id + floor(vWPos.x * 0.05) * 13.1);
            float lit = step(0.84, r) * step(4.0, vWPos.y);
            vec3 warm = mix(vec3(1.0, 0.62, 0.3), vec3(0.75, 0.8, 1.0), step(0.95, h21(id * 1.7)));
            totalEmissiveRadiance += win * lit * warm * (0.35 + 0.5 * h21(id * 3.1));
            diffuseColor.rgb += win * 0.012;
          }
        }`);
  };
  return m;
}

export function buildCity(scene, { loader, lowPower, images, video }) {
  const city = { screens: [], tickers: [], update: null, lamps: [], neon: [], booths: [], bulbs: null };
  const group = new THREE.Group();
  scene.add(group);

  // ---------- road (wet mirror) ----------
  const roadLen = LAYOUT.endZ - LAYOUT.startZ + 60;
  const roadZ = (LAYOUT.endZ + LAYOUT.startZ) / 2;
  const puddles = T.puddleTex();
  const reflector = new Reflector(new THREE.PlaneGeometry(40, roadLen), {
    textureWidth: Math.max(64, Math.round(window.innerWidth * (lowPower ? 0.35 : 0.6))),
    textureHeight: Math.max(64, Math.round(window.innerHeight * (lowPower ? 0.35 : 0.6))),
    clipBias: 0.003,
    shader: {
      name: 'WetRoad',
      uniforms: {
        color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null },
        tPuddle: { value: puddles }, uTime: { value: 0 },
        fogColor: { value: new THREE.Color(0x0b0d14) }, fogDensity: { value: 0.011 },
      },
      vertexShader: /* glsl */ `
        uniform mat4 textureMatrix;
        varying vec4 vUvR; varying vec3 vW; varying float vDepth;
        #include <common>
        #include <logdepthbuf_pars_vertex>
        void main() {
          vUvR = textureMatrix * vec4(position, 1.0);
          vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
          vec4 mv = viewMatrix * w; vDepth = -mv.z;
          gl_Position = projectionMatrix * mv;
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse; uniform sampler2D tPuddle; uniform float uTime;
        uniform vec3 fogColor; uniform float fogDensity;
        varying vec4 vUvR; varying vec3 vW; varying float vDepth;
        #include <logdepthbuf_pars_fragment>
        void main() {
          #include <logdepthbuf_fragment>
          float wet = texture2D(tPuddle, vW.xz * 0.045).r;
          float wet2 = texture2D(tPuddle, vW.xz * 0.013 + 0.3).r;
          float puddle = smoothstep(0.25, 0.7, max(wet, wet2 * 0.9));
          float ripple = texture2D(tPuddle, vW.xz * 0.5 + vec2(uTime * 0.02, 0.0)).r - 0.5;
          vec2 dist = vec2(ripple * 0.025 * (1.0 - puddle), ripple * 0.012);
          vec4 uvr = vUvR; uvr.xy += dist * uvr.w;
          vec3 refl = texture2DProj(tDiffuse, uvr).rgb;
          // asphalt base with markings handled by separate meshes
          vec3 asphalt = vec3(0.012, 0.013, 0.018);
          float k = mix(0.1, 0.75, puddle);
          vec3 col = asphalt + refl * k;
          // pavement beyond road reads drier
          float side = smoothstep(7.0, 7.4, abs(vW.x));
          col = mix(col, asphalt * 1.6 + refl * 0.08, side);
          float f = 1.0 - exp(-fogDensity * fogDensity * vDepth * vDepth);
          gl_FragColor = vec4(mix(col, fogColor, f), 1.0);
        }`,
    },
  });
  reflector.rotation.x = -Math.PI / 2;
  reflector.position.set(0, 0, roadZ);
  group.add(reflector);
  city.reflector = reflector;

  // kerbs and centre dashes
  const kerbMat = new THREE.MeshStandardMaterial({ color: 0x16181f, roughness: 0.7 });
  for (const s of [-1, 1]) {
    const kerb = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.16, roadLen), kerbMat);
    kerb.position.set(s * LAYOUT.roadHalf, 0.08, roadZ); group.add(kerb);
    const pave = new THREE.Mesh(new THREE.BoxGeometry(4, 0.14, roadLen), new THREE.MeshStandardMaterial({ color: 0x0d0f14, roughness: 0.5, metalness: 0.2, transparent: true, opacity: 0.55 }));
    pave.position.set(s * (LAYOUT.roadHalf + 2.15), 0.07, roadZ); group.add(pave);
  }
  const dashGeo = new THREE.PlaneGeometry(0.16, 3);
  const dashMat = new THREE.MeshBasicMaterial({ color: 0x8a8070, transparent: true, opacity: 0.45 });
  const nDash = Math.floor(roadLen / 9);
  const dashes = new THREE.InstancedMesh(dashGeo, dashMat, nDash);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < nDash; i++) {
    m4.makeRotationX(-Math.PI / 2).setPosition(0, 0.01, LAYOUT.startZ - 25 + i * 9);
    dashes.setMatrixAt(i, m4);
  }
  group.add(dashes);

  // ---------- buildings ----------
  const bMat = buildingMaterial();
  const boxes = [];
  const reserved = [
    { side: 1, z0: 362, z1: 398 }, // cinema
    { side: -1, z0: 452, z1: 488 }, // diner
  ];
  for (const side of [-1, 1]) {
    let z = LAYOUT.startZ;
    while (z < LAYOUT.endZ) {
      const w = 10 + rand() * 16;
      const res = reserved.find((r) => r.side === side && z + w > r.z0 && z < r.z1);
      if (res) { z = res.z1 + 0.5; continue; }
      const inSquare = z < 60 || z > 500;
      const hgt = inSquare ? 28 + rand() * 50 : 16 + rand() * 34;
      const depth = 14 + rand() * 12;
      boxes.push({ x: side * (LAYOUT.facade + depth / 2), z: z + w / 2, w: depth, d: w, h: hgt });
      // setback tower on some
      if (rand() > 0.55) boxes.push({ x: side * (LAYOUT.facade + 4 + depth / 2), z: z + w / 2, w: depth - 4, d: w * 0.7, h: hgt + 10 + rand() * 30 });
      z += w + (rand() > 0.85 ? 8 : 0.4); // occasional side street
    }
  }
  // end towers
  boxes.push({ x: 0, z: LAYOUT.startZ - 8, w: 40, d: 16, h: 70 });
  boxes.push({ x: 0, z: LAYOUT.endZ + 8, w: 40, d: 16, h: 80 });
  const bGeo = new THREE.BoxGeometry(1, 1, 1);
  const bInst = new THREE.InstancedMesh(bGeo, bMat, boxes.length);
  boxes.forEach((b, i) => {
    m4.makeScale(b.w, b.h, b.d).setPosition(b.x, b.h / 2, b.z);
    bInst.setMatrixAt(i, m4);
  });
  group.add(bInst);
  city.boxes = boxes;

  // roof-top clutter silhouettes (AC units / tanks), cheap
  const clutter = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x090a0f, roughness: 0.9 }), boxes.length * 2);
  let ci = 0;
  boxes.forEach((b) => {
    for (let k = 0; k < 2; k++) {
      const s = 1.5 + rand() * 2.5;
      m4.makeScale(s, s * 0.8, s).setPosition(b.x + (rand() - 0.5) * b.w * 0.6, b.h + s * 0.4, b.z + (rand() - 0.5) * b.d * 0.6);
      clutter.setMatrixAt(ci++, m4);
    }
  });
  group.add(clutter);

  // ---------- streetlights ----------
  const lampZ = [];
  for (let z = LAYOUT.startZ + 6; z < LAYOUT.endZ; z += 18) lampZ.push(z);
  const poleGeo = new THREE.CylinderGeometry(0.09, 0.12, 7.6, 6);
  const armGeo = new THREE.BoxGeometry(2.2, 0.08, 0.08);
  const headGeo = new THREE.BoxGeometry(0.7, 0.14, 0.32);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x15161b, roughness: 0.6, metalness: 0.5 });
  const headMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffb054).multiplyScalar(6) });
  const n = lampZ.length * 2;
  const poles = new THREE.InstancedMesh(poleGeo, poleMat, n);
  const arms = new THREE.InstancedMesh(armGeo, poleMat, n);
  const heads = new THREE.InstancedMesh(headGeo, headMat, n);
  const pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(8, 8), new THREE.MeshBasicMaterial({ map: T.radialTex('rgba(255,160,70,0.2)', 'rgba(255,120,30,0)'), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), n);
  let li = 0;
  for (const z of lampZ) for (const s of [-1, 1]) {
    const x = s * 8.3;
    m4.makeTranslation(x, 3.8, z); poles.setMatrixAt(li, m4);
    m4.makeTranslation(x - s * 1.1, 7.6, z); arms.setMatrixAt(li, m4);
    m4.makeTranslation(x - s * 2.1, 7.52, z); heads.setMatrixAt(li, m4);
    m4.makeRotationX(-Math.PI / 2).setPosition(x - s * 2.6, 0.03, z); pools.setMatrixAt(li, m4);
    city.lamps.push(new THREE.Vector3(x - s * 2.1, 7.4, z));
    li++;
  }
  group.add(poles, arms, heads, pools);

  // ---------- screens ----------
  const S = (opts, pos, rotY = 0, parent = group) => {
    const scr = new Screen(opts);
    scr.mesh.position.copy(pos);
    scr.mesh.rotation.y = rotY;
    // housing
    const frame = new THREE.Mesh(new THREE.BoxGeometry(opts.w + 0.3, opts.h + 0.3, 0.4), new THREE.MeshStandardMaterial({ color: 0x050507, roughness: 0.5, metalness: 0.6 }));
    frame.position.z = -0.22;
    scr.mesh.add(frame);
    parent.add(scr.mesh);
    city.screens.push(scr);
    if (opts.ticker) city.tickers.push(scr);
    return scr;
  };
  const faceL = -Math.PI / 2; // on +X facade, facing -X (street)
  const faceR = Math.PI / 2; // on -X facade, facing +X
  const F = LAYOUT.facade - 0.05;
  const img = (k) => images[k];

  // Hero / square — the five named screens
  city.hero = {
    A: S({ w: 7, h: 12.4, map: img('pose'), info: { id: 'SCR-A', label: 'Campaign', chapter: 'finale', text: 'The campaign portrait. Every screen in the city is his billboard.' } }, new THREE.Vector3(-F, 12.5, -14), faceR),
    B: S({ w: 24, h: 13.5, map: img('speak'), gain: 1.5, info: { id: 'SCR-B', label: 'On stage', chapter: 'together', text: 'Speaking and leading: the people side of the work.' } }, new THREE.Vector3(0, 18, LAYOUT.startZ + 0.2), 0),
    C: S({ w: 12, h: 6.75, map: img('write'), info: { id: 'SCR-C', label: 'At the drawing board', chapter: 'code', text: 'Wireframes and code: the projects he builds.' } }, new THREE.Vector3(F, 9.5, -10), faceL),
    D: S({ w: 14, h: 7.9, map: video, info: { id: 'SCR-D', label: 'Behind the camera', chapter: 'camera', text: 'Filming and editing: commercials, brand films and reels.' } }, new THREE.Vector3(F, 17, -36), faceL),
    E: S({ w: 11, h: 8.25, map: img('event'), info: { id: 'SCR-E', label: 'Event', chapter: 'together', text: 'On the ground with the teams he works with.' } }, new THREE.Vector3(-F, 10, -40), faceR),
  };

  // tickers in the square
  const facts = T.tickerTex(tickerLines.facts, { color: '#F2ECE4' });
  const facts2 = T.tickerTex(tickerLines.facts.slice().reverse(), { color: '#FFB054' });
  S({ w: 60, h: 1.2, map: facts, ticker: true, gain: 1.3 }, new THREE.Vector3(F - 0.1, 5.2, -25), faceL);
  S({ w: 60, h: 1.2, map: facts2, ticker: true, gain: 1.3 }, new THREE.Vector3(-F + 0.1, 5.2, -25), faceR);
  S({ w: 36, h: 1.6, map: facts, ticker: true, gain: 1.3 }, new THREE.Vector3(0, 9.4, LAYOUT.startZ + 0.25), 0);

  // filler screens in the square
  const fillers = [
    ['name', 1.6], ['mono', 1], ['role', 0.6], ['codecam', 1.4], ['org', 1.8], ['glow', 0.5], ['role', 1.2], ['name', 0.56], ['code', 1.5], ['org', 1.3],
  ];
  const photoFill = ['suit-look', 'suit-lean', 'mono-arms', 'mono-glasses', 'bench', 'bench-look', 'suit-park', 'suit-glass', 'portrait', 'bench-2'];
  const squareSlots = [
    [-F, 26, 2, 9, 5.5], [F, 28, 4, 8, 10], [-F, 30, -28, 6, 10], [F, 5.8, 8, 9, 2.6], [-F, 24, 20, 14, 8],
    [F, 34, -22, 10, 6], [-F, 36, -2, 10, 14], [F, 22, 24, 12, 7], [-F, 6, 10, 10, 3], [F, 26, -50, 9, 9],
    [-F, 22, -56, 8, 11], [F, 40, 8, 8, 12], [-F, 18, 40, 9, 6], [F, 14, 36, 10, 6], [-F, 42, -24, 12, 8],
    [F, 12, 50, 8, 5], [-F, 30, 52, 7, 10],
  ];
  squareSlots.forEach(([x, y, z, w, h], i) => {
    const usePhoto = i % 2 === 0;
    const map = usePhoto ? img(photoFill[i % photoFill.length]) : T.adCard(fillers[i % fillers.length][0], i, w / h);
    S({ w, h, map }, new THREE.Vector3(x, y, z), x > 0 ? faceL : faceR);
  });
  // end-tower extras
  S({ w: 10, h: 14, map: T.adCard('name', 2, 10 / 14) }, new THREE.Vector3(-14, 22, LAYOUT.startZ + 0.2), 0);
  S({ w: 10, h: 14, map: img('suit-park') }, new THREE.Vector3(14, 22, LAYOUT.startZ + 0.2), 0);

  // chase street — sparse screens
  for (let z = 70, k = 0; z < 200; z += 22, k++) {
    const side = k % 2 ? 1 : -1;
    const w = 8 + (k % 3) * 2, h = 5 + (k % 2) * 3;
    S({ w, h, map: k % 3 === 0 ? img(photoFill[k % photoFill.length]) : T.adCard(fillers[(k + 3) % fillers.length][0], k + 1, w / h) }, new THREE.Vector3(side * F, 12 + (k % 3) * 6, z), side > 0 ? faceL : faceR);
  }
  S({ w: 70, h: 1.2, map: facts2, ticker: true, gain: 1.3 }, new THREE.Vector3(-F + 0.1, 5.2, 140), faceR);

  // ---------- code block: blade screens ----------
  city.projectScreens = [];
  LAYOUT.blades.forEach((z, i) => {
    // project blade on the left (+X) over pavement, angled toward oncoming car
    const blade = new THREE.Group();
    blade.position.set(8.4, 6.3, z);
    blade.rotation.y = faceL - 0.6;
    group.add(blade);
    const scr = S({ w: 6, h: 6, map: T.projectCard(i), gain: 1.5, info: { id: `PRJ-${String(i + 1).padStart(2, '0')}`, label: projects[i].name, project: i } }, new THREE.Vector3(), 0, blade);
    const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 3.4), new THREE.MeshStandardMaterial({ color: 0x1a1b20, metalness: 0.7, roughness: 0.4 }));
    bracket.position.set(0, 3.2, -0.3); blade.add(bracket);
    city.projectScreens.push(scr);
    // decorative blade on the right
    const b2 = new THREE.Group();
    b2.position.set(-8.4, 7, z + 16);
    b2.rotation.y = faceR + 0.6;
    group.add(b2);
    S({ w: 4.5, h: 6, map: T.adCard(i % 2 ? 'code' : 'role', i + 2, 4.5 / 6) }, new THREE.Vector3(), 0, b2);
  });
  city.techTicker = S({ w: 130, h: 1.4, map: T.tickerTex(['Technology', ...skills.technology], { color: '#FFB054' }), ticker: true, gain: 1.4 }, new THREE.Vector3(-F + 0.1, 4.8, 275), faceR);
  for (let z = 210, k = 0; z < 340; z += 26, k++) {
    S({ w: 9, h: 6, map: k % 2 ? img(photoFill[(k + 4) % photoFill.length]) : T.adCard('codecam', k, 1.5) }, new THREE.Vector3(F, 16 + (k % 2) * 5, z + 8), faceL);
  }

  // ---------- cinema ----------
  const cin = new THREE.Group();
  cin.position.set(LAYOUT.facade, 0, LAYOUT.cinemaZ);
  group.add(cin);
  const cinBody = new THREE.Mesh(new THREE.BoxGeometry(18, 24, 34), bMat);
  cinBody.position.set(9, 12, 0); cin.add(cinBody);
  city.cinemaScreen = S({ w: 19, h: 10.7, map: video, gain: 1.3, drift: 0, info: { id: 'CINEMA', label: 'Showreel', chapter: 'camera' } }, new THREE.Vector3(-0.1, 14.5, 0), faceL, cin);
  // marquee
  const marquee = new THREE.Group();
  marquee.position.set(-1.6, 5.4, 0);
  cin.add(marquee);
  const mBox = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.6, 16), new THREE.MeshStandardMaterial({ color: 0x1a0f08, roughness: 0.6, metalness: 0.3 }));
  marquee.add(mBox);
  city.marqueeTexIdx = 0;
  city.marqueeBoard = new THREE.Mesh(new THREE.PlaneGeometry(14, 2.0), new THREE.MeshBasicMaterial({ map: T.marqueeBoard(skills.creative[0]), color: new THREE.Color(1.6, 1.45, 1.25) }));
  city.marqueeBoard.position.set(-1.62, 0, 0); city.marqueeBoard.rotation.y = faceL;
  marquee.add(city.marqueeBoard);
  // bulbs around the marquee
  const bulbGeo = new THREE.SphereGeometry(0.08, 6, 4);
  const bulbs = new THREE.InstancedMesh(bulbGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd28a).multiplyScalar(5) }), 120);
  let bi = 0;
  for (let k = 0; k < 40; k++) {
    const z = -7.8 + (k / 39) * 15.6;
    for (const y of [1.25, -1.25]) { m4.makeTranslation(-1.65, y, z); bulbs.setMatrixAt(bi++, m4); }
  }
  for (let k = 0; k < 20; k++) {
    const y = -1.2 + (k / 19) * 2.4;
    for (const z of [-7.95, 7.95]) { m4.makeTranslation(-1.65, y, z); bulbs.setMatrixAt(bi++, m4); }
  }
  bulbs.count = bi;
  marquee.add(bulbs);
  city.bulbs = bulbs;
  // ticket booth glow
  const booth = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.4, 1.6), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 0.7, 0.35) }));
  booth.position.set(-1.2, 1.2, 0); cin.add(booth);
  const cinLight = new THREE.PointLight(0xffb878, 60, 22, 1.6);
  cinLight.position.set(-4, 4, 0); cin.add(cinLight);

  // ---------- diner ----------
  const din = new THREE.Group();
  din.position.set(-LAYOUT.facade, 0, LAYOUT.dinerZ);
  group.add(din);
  const dBody = new THREE.Mesh(new THREE.BoxGeometry(12, 5.5, 28), new THREE.MeshStandardMaterial({ color: 0x14100e, roughness: 0.4, metalness: 0.4 }));
  dBody.position.set(-6, 2.75, 0); din.add(dBody);
  // chrome band
  const band = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.3, 28.2), new THREE.MeshStandardMaterial({ color: 0xcccccc, metalness: 1, roughness: 0.15 }));
  band.position.set(0.02, 3.7, 0); din.add(band);
  // window: warm interior
  const win = new THREE.Mesh(new THREE.PlaneGeometry(25, 2.3), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.1, 0.62, 0.32) }));
  win.position.set(0.05, 2.15, 0); win.rotation.y = faceR; din.add(win);
  city.dinerWindow = win;
  // booth lights (one per timeline entry)
  for (let k = 0; k < 6; k++) {
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), new THREE.MeshBasicMaterial({ color: 0x1a1008 }));
    l.position.set(0.2, 2.9, -10.5 + k * 4.2);
    din.add(l);
    city.booths.push(l);
  }
  // menu board
  const mb = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 2.2), new THREE.MeshBasicMaterial({ map: T.menuBoard(), color: new THREE.Color(1.3, 1.3, 1.3) }));
  mb.position.set(0.6, 4.6, 8); mb.rotation.y = faceR; din.add(mb);
  // neon "Together" on the roof
  const neon = new THREE.Mesh(new THREE.PlaneGeometry(12, 3), new THREE.MeshBasicMaterial({ map: T.neonWord('Together'), transparent: true, depthWrite: false, color: new THREE.Color(2.4, 2.4, 2.4), blending: THREE.AdditiveBlending }));
  neon.position.set(-0.5, 7.2, 0); neon.rotation.y = faceR; din.add(neon);
  city.neon.push(neon);
  const dinLight = new THREE.PointLight(0xff8a3a, 50, 20, 1.6);
  dinLight.position.set(4, 3, 0); din.add(dinLight);
  city.dinerLight = dinLight;
  city.dinerTicker = S({ w: 40, h: 1.2, map: T.tickerTex(['Leadership & business', ...skills.leadership], { color: '#FFB054' }), ticker: true, gain: 1.3 }, new THREE.Vector3(F - 0.1, 5, LAYOUT.dinerZ), faceL);

  // ---------- finale plaza ----------
  const plazaSlots = [];
  for (let z = 505, k = 0; z < 640; z += 15, k++) {
    for (const side of [-1, 1]) {
      const w = 9 + ((k + (side > 0 ? 1 : 0)) % 3) * 4, h = 6 + (k % 2) * 5;
      plazaSlots.push([side * F, 10 + ((k * 7 + (side > 0 ? 3 : 0)) % 4) * 6, z, w, h]);
    }
  }
  plazaSlots.forEach(([x, y, z, w, h], i) => {
    const map = i % 3 === 0 ? img(photoFill[i % photoFill.length]) : T.adCard(fillers[i % fillers.length][0], i + 5, w / h);
    S({ w, h, map }, new THREE.Vector3(x, y, z), x > 0 ? faceL : faceR);
  });
  S({ w: 30, h: 17, map: img('portrait'), gain: 1.4 }, new THREE.Vector3(0, 30, LAYOUT.endZ - 0.2), Math.PI);
  S({ w: 80, h: 1.4, map: facts, ticker: true, gain: 1.3 }, new THREE.Vector3(F - 0.1, 5.2, 570), faceL);
  S({ w: 80, h: 1.4, map: facts2, ticker: true, gain: 1.3 }, new THREE.Vector3(-F + 0.1, 5.2, 570), faceR);

  // ---------- finale frames ----------
  const portraitImg = images.finaleSource?.image;
  const fLand = T.finaleFrame(portraitImg, 16 / 9);
  const fPort = T.finaleFrame(portraitImg, 9 / 16);
  const fSq = T.finaleFrame(portraitImg, 1);
  const fTick = T.tickerTex(["Let's make something", person.email], { color: '#FF3B1F' });
  city.screens.forEach((s) => {
    if (s.ticker) s.setMap2(fTick);
    else s.setMap2(s.aspect > 1.25 ? fLand : s.aspect < 0.8 ? fPort : fSq);
  });

  city.update = (t) => {
    reflector.material.uniforms.uTime.value = t;
    for (const s of city.screens) {
      s.uniforms.uTime.value = t + s.mesh.position.z * 0.1;
      if (s.ticker) s.uniforms.uScroll.value = (t * 0.035 * (s.w > 50 ? 1 : 1.4)) % 1;
    }
    // neon flicker
    const fl = Math.sin(t * 37) > 0.97 || (t % 7 > 6.85) ? 0.35 : 1;
    city.neon.forEach((n) => n.material.color.setScalar(2.4 * fl));
  };

  return city;
}
