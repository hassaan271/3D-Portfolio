import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';

// GT-R R35, front +Z, metres. Loaded once, cloned into each chapter scene.

const WHEEL_R = 0.36;
let source = null;

export async function loadCarSource(manager) {
  const draco = new DRACOLoader(manager).setDecoderPath('/draco/');
  const gltf = await new GLTFLoader(manager).setDRACOLoader(draco).loadAsync('/models/gtr.glb');
  const root = gltf.scene;
  const M = {
    // dark teal-black clearcoat: picks up the painted sky like the reference car
    body: new THREE.MeshPhysicalMaterial({ color: 0x1b272c, roughness: 0.38, metalness: 0.55, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.35 }),
    matte: new THREE.MeshStandardMaterial({ color: 0x141617, roughness: 0.7, metalness: 0.15 }),
    bronze: new THREE.MeshPhysicalMaterial({ color: 0x9a6532, roughness: 0.28, metalness: 1, clearcoat: 0.6, clearcoatRoughness: 0.15, envMapIntensity: 1.3 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xe2ded6, roughness: 0.08, metalness: 1, envMapIntensity: 1.5 }),
    // privacy tint: near-black film, reflections only; the empty cabin never shows
    glass: new THREE.MeshPhysicalMaterial({ color: 0x050708, roughness: 0.04, metalness: 0.3, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 2.4 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x1c1a19, roughness: 0.88, metalness: 0 }),
    disc: new THREE.MeshStandardMaterial({ color: 0x6a6764, roughness: 0.42, metalness: 0.85 }),
    head: new THREE.MeshPhysicalMaterial({ color: 0xe8e4dc, emissive: 0xfff4dc, emissiveIntensity: 0, roughness: 0.05, clearcoat: 1 }),
    tail: new THREE.MeshPhysicalMaterial({ color: 0x7a1410, emissive: 0xff2a14, emissiveIntensity: 0.3, roughness: 0.15, clearcoat: 1 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x1b1b1c, roughness: 0.65 }),
  };
  const pick = (name, old) => {
    const n = (name || '').toLowerCase();
    if (n.includes('headlight')) return M.head;
    if (n.includes('taillight') || n.includes('glassred') || n === 'redg') return M.tail;
    if (n.includes('glasswhite')) return M.glass;
    if (n.includes('goldenyellow')) return M.bronze;
    if (n.includes('chrome')) return M.chrome;
    if (n.includes('tire') || n.includes('rubber')) return M.rubber;
    if (n.includes('brake') || n === 'disc') return M.disc;
    if (n.includes('matte') || n.includes('matt') || n.includes('carbon')) return M.matte;
    if (n.includes('carpaint') || n.includes('piano') || n.includes('glossblack') || n.includes('stripe')) return M.body;
    if (n === 'plate' || n.includes('logo')) return old;
    if (n.includes('white')) return M.dark;
    return old;
  };
  root.traverse((o) => { if (o.isMesh) { o.material = Array.isArray(o.material) ? o.material.map((m) => pick(m.name, m)) : pick(o.material.name, o.material); o.castShadow = true; } });
  source = { root, M };
  return source;
}

/** A per-scene car instance (shares geometry and materials). */
export function makeCar() {
  const root = source.root.clone(true);
  const wheels = [];
  const nodes = [];
  // GLTFLoader strips dots from node names: "Wheel.Bk.L" arrives as "WheelBkL"
  root.traverse((o) => { if (/^Wheel\.?(Bk|Ft)\.?(L|R)$/.test(o.name)) nodes.push(o); });
  root.updateMatrixWorld(true);
  const blurTex = spinBlurTexture();
  const blurs = [];
  let radius = WHEEL_R;
  for (const w of nodes) {
    // pivot on the wheel's measured centre (not the node origin) so it turns true, without wobble
    const box = new THREE.Box3().setFromObject(w);
    const centre = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
    radius = Math.max(size.y, size.z) / 2;
    const pivot = new THREE.Group();
    w.parent.add(pivot);
    pivot.position.copy(w.parent.worldToLocal(centre.clone()));
    pivot.attach(w);
    wheels.push(pivot);
    // motion-blurred rim face, faded in at speed (sits on the outer face, does not spin)
    const outer = centre.x > 0 ? 1 : -1;
    const disc = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.78, 48), new THREE.MeshBasicMaterial({ map: blurTex, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
    disc.rotation.y = outer * Math.PI / 2;
    disc.position.copy(centre).add(new THREE.Vector3(outer * (size.x / 2 + 0.004), 0, 0));
    root.add(disc);
    blurs.push(disc);
  }
  // the model's lower front intake opens into an empty body: fill it with a dark radiator core,
  // set ~0.13 m behind the bumper face and deep enough that angled views can't see past it
  root.add(radiatorBlock());
  // per-instance light materials so each chapter can have its own headlight state
  const head = source.M.head.clone(), tail = source.M.tail.clone();
  root.traverse((o) => {
    if (!o.isMesh) return;
    const swap = (m) => (m === source.M.head ? head : m === source.M.tail ? tail : m);
    o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material);
  });
  const group = new THREE.Group();
  group.add(root);
  let last = null;
  return {
    group, wheels,
    setLights(v) { head.emissiveIntensity = 5 * v; tail.emissiveIntensity = 0.3 + 2.5 * v; },
    /** move to z (and x), spin wheels by distance travelled, face direction of travel */
    /** roll the wheels by distance d (metres) without moving the car */
    roll(d) { this._roll(d); },
    place(x, z, yaw = 0, extra = 0) {
      if (last) this._roll(Math.hypot(z - last.z, x - last.x) * Math.sign(z - last.z || 1) + extra);
      group.position.set(x, 0, z); group.rotation.y = yaw;
      last = { x, z };
    },
    _roll(d) {
      {
        // true rolling angle, capped below the 5-spoke strobe point (~0.63 rad/frame);
        // above the cap the blurred rim takes over, like a fast wheel on camera
        const step = d / radius, cap = 0.3;
        wheels.forEach((w) => (w.rotation.x += THREE.MathUtils.clamp(step, -cap, cap)));
        const blur = THREE.MathUtils.smoothstep(Math.abs(step), 0.12, 0.45);
        blurs.forEach((b) => (b.material.opacity = blur * 0.92));
      }
    },
  };
}

export function carMaterials() { return source.M; }

let radiatorMat = null;
function radiatorBlock() {
  if (!radiatorMat) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 64;
    const g = c.getContext('2d'); g.fillStyle = '#0b0b0c'; g.fillRect(0, 0, 256, 64);
    g.strokeStyle = '#1d1d1f'; g.lineWidth = 2;
    for (let y = 0; y < 64; y += 8) for (let x = (y / 8) % 2 ? 0 : 8; x < 256; x += 16) { g.beginPath(); g.moveTo(x, y + 4); g.lineTo(x + 8, y); g.lineTo(x + 16, y + 4); g.stroke(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    radiatorMat = new THREE.MeshStandardMaterial({ map: t, color: 0x9a9a9a, roughness: 0.75, metalness: 0.35, side: THREE.DoubleSide });
  }
  const m = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.24, 0.6), radiatorMat);
  m.position.set(0, 0.355, 1.68); // front face at z ≈ 1.98, bumper face is at 2.11–2.28
  return m;
}

/** A spinning bronze rim seen at speed: concentric streaks, dark hub, soft edge. */
function spinBlurTexture() {
  const s = 256, c = document.createElement('canvas'); c.width = c.height = s;
  const g = c.getContext('2d'); const r = s / 2;
  const gr = g.createRadialGradient(r, r, 0, r, r, r);
  gr.addColorStop(0, 'rgba(40,30,22,1)'); gr.addColorStop(0.16, 'rgba(60,44,30,1)');
  gr.addColorStop(0.22, 'rgba(150,100,55,0.95)'); gr.addColorStop(0.8, 'rgba(120,80,45,0.75)');
  gr.addColorStop(0.92, 'rgba(170,120,70,0.9)'); gr.addColorStop(1, 'rgba(90,60,35,0)');
  g.fillStyle = gr; g.fillRect(0, 0, s, s);
  g.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < 26; i++) { // circular brush streaks
    const rr = r * (0.25 + Math.random() * 0.65);
    g.strokeStyle = `rgba(${Math.random() > 0.5 ? '230,190,140' : '30,20,15'},${0.12 + Math.random() * 0.18})`;
    g.lineWidth = 1 + Math.random() * 3;
    g.beginPath(); g.arc(r, r, rr, 0, Math.PI * 2); g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
