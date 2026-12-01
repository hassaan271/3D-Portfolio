import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { radialTex } from './textures.js';

// Black widebody GT-R R35, bronze wheels. Model front is +Z, metres, y = 0 at the ground.

const WHEEL_R = 0.36;

function paint(color, { rough = 0.32, metal = 0.55, clear = 1, clearRough = 0.04 } = {}) {
  return new THREE.MeshPhysicalMaterial({ color, roughness: rough, metalness: metal, clearcoat: clear, clearcoatRoughness: clearRough, envMapIntensity: 1.3 });
}

export async function loadCar(manager) {
  const draco = new DRACOLoader(manager).setDecoderPath('/draco/');
  const loader = new GLTFLoader(manager).setDRACOLoader(draco);
  const gltf = await loader.loadAsync('/models/gtr.glb');
  const root = gltf.scene;

  const mats = {
    body: paint(0x060608),
    matte: paint(0x0b0b0d, { rough: 0.7, clear: 0.2, metal: 0.2 }),
    carbon: paint(0x0d0d10, { rough: 0.35, metal: 0.3 }),
    bronze: new THREE.MeshStandardMaterial({ color: 0x7a4b22, metalness: 1, roughness: 0.3, envMapIntensity: 1.2 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xbfc3c8, metalness: 1, roughness: 0.12, envMapIntensity: 1.4 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x0a0d12, metalness: 0, roughness: 0.02, transparent: true, opacity: 0.55, envMapIntensity: 2.2, clearcoat: 1, depthWrite: false }),
    windshield: new THREE.MeshPhysicalMaterial({ color: 0x05070a, metalness: 0, roughness: 0.02, transparent: true, opacity: 0.78, envMapIntensity: 2.2, clearcoat: 1 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x0d0d0d, roughness: 0.92 }),
    disc: new THREE.MeshStandardMaterial({ color: 0x4a4a4e, metalness: 0.9, roughness: 0.45 }),
    head: new THREE.MeshStandardMaterial({ color: 0x222222, emissive: new THREE.Color(1, 0.95, 0.85), emissiveIntensity: 0, roughness: 0.1 }),
    tail: new THREE.MeshStandardMaterial({ color: 0x2a0303, emissive: new THREE.Color(1, 0.06, 0.03), emissiveIntensity: 0.15, roughness: 0.2 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x0a0a0b, roughness: 0.6, metalness: 0.2 }),
  };

  const pick = (name, old) => {
    const n = (name || '').toLowerCase();
    if (n.includes('headlight')) return mats.head;
    if (n.includes('taillight') || n.includes('glassred') || n === 'redg') return mats.tail;
    if (n.includes('windshield')) return mats.windshield;
    if (n.includes('glasswhite')) return mats.glass;
    if (n.includes('goldenyellow')) return mats.bronze;
    if (n.includes('chrome')) return mats.chrome;
    if (n.includes('tire') || n.includes('rubber')) return mats.rubber;
    if (n.includes('brake') || n === 'disc') return mats.disc;
    if (n.includes('carbon')) return mats.carbon;
    if (n.includes('matte') || n.includes('matt')) return mats.matte;
    if (n.includes('carpaint') || n.includes('piano') || n.includes('glossblack')) return mats.body;
    if (n.includes('stripe')) return mats.body;
    if (n === 'plate' || n.includes('logo')) return old;
    if (n.includes('white')) return mats.dark; // interior trims read too bright at night
    return old;
  };
  root.traverse((o) => {
    if (o.isMesh) {
      o.material = Array.isArray(o.material) ? o.material.map((m) => pick(m.name, m)) : pick(o.material.name, o.material);
      o.castShadow = false; o.receiveShadow = false;
    }
  });

  // Wheels: wrap each wheel node in a pivot so it spins around the axle (X).
  const wheels = [];
  const wheelNodes = [];
  root.traverse((o) => { if (/^Wheel\.(Bk|Ft)\.(L|R)$/.test(o.name)) wheelNodes.push(o); });
  for (const w of wheelNodes) {
    const pivot = new THREE.Group();
    pivot.position.copy(w.position);
    w.parent.add(pivot);
    w.position.set(0, 0, 0);
    pivot.add(w);
    wheels.push(pivot);
  }

  const car = new THREE.Group();
  car.add(root);

  // Headlight beams and flares
  const beams = [];
  const flareTex = radialTex('rgba(255,250,235,1)', 'rgba(255,220,170,0)');
  const flares = [];
  for (const x of [-0.68, 0.68]) {
    const s = new THREE.SpotLight(0xfff1dc, 0, 45, 0.42, 0.55, 1.4);
    s.position.set(x, 0.68, 2.2);
    s.target.position.set(x * 1.6, 0, 14);
    car.add(s, s.target);
    beams.push(s);
    const f = new THREE.Sprite(new THREE.SpriteMaterial({ map: flareTex, color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 }));
    f.scale.set(0.9, 0.5, 1);
    f.position.set(x, 0.7, 2.35);
    car.add(f); flares.push(f);
  }
  // amber flare on the wet road in front of the car
  const roadFlare = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 6), new THREE.MeshBasicMaterial({ map: radialTex('rgba(255,200,130,0.5)', 'rgba(255,150,60,0)'), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 }));
  roadFlare.rotation.x = -Math.PI / 2;
  roadFlare.position.set(0, 0.035, 4.6);
  car.add(roadFlare);
  // tail glow on road
  const tailGlow = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3), new THREE.MeshBasicMaterial({ map: radialTex('rgba(255,40,20,0.7)', 'rgba(255,20,10,0)'), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.2 }));
  tailGlow.rotation.x = -Math.PI / 2;
  tailGlow.position.set(0, 0.04, -3);
  car.add(tailGlow);
  // hazard indicators (amber), front and rear corners
  const hazard = [];
  const hzMat = new THREE.SpriteMaterial({ map: flareTex, color: 0xffa020, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 });
  for (const [x, z] of [[-0.85, 2.15], [0.85, 2.15], [-0.8, -2.3], [0.8, -2.3]]) {
    const h = new THREE.Sprite(hzMat); h.scale.set(0.35, 0.35, 1); h.position.set(x, 0.75, z); car.add(h); hazard.push(h);
  }

  // Light that follows the car to fake screen spill (red) from above-left
  const spill = new THREE.PointLight(0xff3b1f, 5, 10, 1.6);
  spill.position.set(2.5, 4, 0);
  car.add(spill);

  const state = { headlights: 0, hazards: false, braking: 0 };
  const api = {
    group: car, wheels, state,
    setHeadlights(v) {
      state.headlights = v;
      mats.head.emissiveIntensity = 6 * v;
      beams.forEach((b) => (b.intensity = 45 * v));
      flares.forEach((f) => (f.material.opacity = v));
      roadFlare.material.opacity = 0.4 * v;
      mats.tail.emissiveIntensity = 0.15 + 3.5 * v + state.braking * 4;
      tailGlow.material.opacity = 0.15 + 0.5 * v;
    },
    spin(dist) { wheels.forEach((w) => (w.rotation.x += dist / WHEEL_R)); },
    tick(t) {
      const on = state.hazards && Math.floor(t * 1.6) % 2 === 0;
      hzMat.opacity = on ? 1 : 0;
    },
    mats,
  };
  api.setHeadlights(0);
  return api;
}
