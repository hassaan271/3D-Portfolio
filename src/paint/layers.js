import * as THREE from 'three';

// Painted layers that turn a Three.js scene into a "wallpaper":
//   backdrop  — the painted panorama, mirrored into a seamless 360° loop, infinitely far
//   ground    — painted earth texture under the car that fades into the painting
//   road      — painted road strip, same fade
//   dust      — boiling cream plume behind the rear wheels (the "it's moving" cue)
//   title     — big condensed headline standing *in* the scene, behind the car
//   sprite    — planet / moon cut-outs at a finite distance so they parallax

const quadUV = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

// ---------------------------------------------------------------- backdrop
export function createBackdrop(tex, { horizon = 0.57, grade = {} } = {}) {
  tex.wrapS = THREE.MirroredRepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const img = tex.image;
  const vDeg = 180 * (img.height / img.width); // one image spans 180° horizontally
  const up = vDeg * horizon, down = vDeg - up;
  const R = 1800;
  const g = {
    uTop: { value: new THREE.Color(grade.top ?? 0x46767a) },
    uExposure: { value: grade.exposure ?? 1 },
    uTint: { value: new THREE.Color(grade.tint ?? 0xffffff) },
    uSat: { value: grade.sat ?? 1 },
    uDusk: { value: grade.dusk ?? 0 },
    uDuskCol: { value: new THREE.Color(grade.duskCol ?? 0x2a2350) },
  };
  const shared = /* glsl */ `
    uniform vec3 uTint, uTop, uDuskCol; uniform float uExposure, uSat, uDusk;
    vec3 grade(vec3 c, float elev) {
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(vec3(l), c, uSat) * uTint * uExposure;
      // dusk: pull the upper sky and the ground toward deep violet, keep the horizon glow
      float band = exp(-pow(elev * 9.0, 2.0));
      c = mix(c, c * uDuskCol * 2.2, uDusk * (1.0 - band * 0.85));
      return c;
    }`;
  // the painted image on a sphere band
  const band = new THREE.Mesh(
    new THREE.SphereGeometry(R, 96, 48, 0, Math.PI * 2, THREE.MathUtils.degToRad(90 - up), THREE.MathUtils.degToRad(vDeg)),
    new THREE.ShaderMaterial({
      uniforms: { map: { value: tex }, ...g },
      vertexShader: /* glsl */ `varying vec2 vUv; varying float vEl;
        void main(){ vUv = uv; vEl = normalize(position).y; vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.); gl_Position = p.xyww; }`,
      fragmentShader: /* glsl */ `uniform sampler2D map; varying vec2 vUv; varying float vEl; ${shared}
        void main(){
          vec2 uv = vec2((1.0 - vUv.x) * 2.0, vUv.y);
          vec3 c = texture2D(map, uv).rgb;
          // fade the top edge of the painting into the flat sky colour above it
          c = mix(c, uTop, smoothstep(0.93, 1.0, vUv.y));
          gl_FragColor = vec4(grade(c, vEl), 1.0);
          #include <colorspace_fragment>
        }`,
      side: THREE.BackSide, depthWrite: false,
    }),
  );
  // flat sky above the painting
  const cap = new THREE.Mesh(
    new THREE.SphereGeometry(R * 1.01, 48, 12, 0, Math.PI * 2, 0, THREE.MathUtils.degToRad(90 - up) + 0.02),
    new THREE.ShaderMaterial({
      uniforms: { ...g },
      vertexShader: /* glsl */ `varying float vEl; void main(){ vEl = normalize(position).y; vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.); gl_Position = p.xyww; }`,
      fragmentShader: /* glsl */ `varying float vEl; ${shared}
        void main(){ vec3 c = uTop * (1.0 - smoothstep(0.6, 1.0, vEl) * 0.18); gl_FragColor = vec4(grade(c, vEl), 1.0);
          #include <colorspace_fragment>
        }`,
      side: THREE.BackSide, depthWrite: false,
    }),
  );
  const group = new THREE.Group();
  group.add(band, cap);
  band.renderOrder = cap.renderOrder = -10;
  band.frustumCulled = cap.frustumCulled = false;
  group.userData.grade = g;
  group.userData.follow = true;
  return group;
}

// ---------------------------------------------------------------- ground + road
function fadingMaterial(tex, { repeat, tint, fadeStart, fadeEnd, edgeFade = 0, roadMode = false }) {
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: !roadMode,
    uniforms: {
      map: { value: tex }, uRepeat: { value: new THREE.Vector2(...repeat) }, uTint: { value: new THREE.Color(tint) },
      uCam: { value: new THREE.Vector3() }, uFade: { value: new THREE.Vector2(fadeStart, fadeEnd) }, uEdge: { value: edgeFade },
      uLight: { value: new THREE.Color(0, 0, 0) }, uLightPos: { value: new THREE.Vector3(0, 0, 1e5) }, uLightR: { value: 1 }, uScroll: { value: 0 },
    },
    vertexShader: /* glsl */ `varying vec2 vUv; varying vec3 vW;
      void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `uniform sampler2D map; uniform vec2 uRepeat, uFade; uniform vec3 uTint, uCam, uLight, uLightPos; uniform float uEdge, uLightR, uScroll;
      varying vec2 vUv; varying vec3 vW;
      void main(){
        vec3 c = texture2D(map, ${roadMode ? 'vec2(vUv.x, (vW.z + uScroll) / uRepeat.y)' : '(vW.xz + vec2(0.0, uScroll)) / uRepeat'}).rgb * uTint;
        // warm pool from a light source (headlights, campfire), painted as a soft glow
        float ld = distance(vW.xz, uLightPos.xz) / uLightR;
        c += uLight * exp(-ld * ld * 2.0);
        float d = distance(vW.xz, uCam.xz);
        float a = 1.0 - smoothstep(uFade.x, uFade.y, d);
        ${roadMode ? 'a *= smoothstep(0.0, uEdge, vUv.x) * smoothstep(1.0, 1.0 - uEdge, vUv.x);' : ''}
        gl_FragColor = vec4(c, a);
        #include <colorspace_fragment>
      }`,
  });
}

export function createGround(tex, { tint = 0xffffff, tile = 36, fade = [70, 190] } = {}) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(500, 500), fadingMaterial(tex, { repeat: [tile, tile], tint, fadeStart: fade[0], fadeEnd: fade[1] }));
  m.rotation.x = -Math.PI / 2;
  m.renderOrder = -5;
  return m;
}

/** Road texture: the road band is ~31% of the texture width, so a 29 m strip gives a 9 m road. */
export function createRoad(tex, { tint = 0xffffff, width = 29, fade = [60, 170] } = {}) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(width, 500), fadingMaterial(tex, { repeat: [1, width], tint, fadeStart: fade[0], fadeEnd: fade[1], edgeFade: 0.3, roadMode: true }));
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.02;
  m.renderOrder = -4;
  return m;
}

/** Keep ground and road under the camera; world-space UVs make them read as infinite. */
export function followGround(meshes, camera) {
  for (const m of meshes) {
    m.position.x = m.userData.lockX ? m.position.x : Math.round(camera.position.x / 50) * 50;
    m.position.z = Math.round(camera.position.z / 50) * 50;
    m.material.uniforms.uCam.value.copy(camera.position);
  }
}

// ---------------------------------------------------------------- dust plume
const dustFrag = /* glsl */ `
uniform float uTime, uAmount; uniform vec3 uColor, uShade;
varying vec2 vUv;
float h(float x){ return fract(sin(x * 127.1) * 43758.5453); }
float n(float x){ float i = floor(x), f = fract(x); f = f*f*(3.-2.*f); return mix(h(i), h(i+1.), f); }
void main(){
  float s = vUv.x;            // 0 at the wheel -> 1 at the tail
  float y = vUv.y;            // 0 ground -> 1 top
  float t = floor(uTime * 12.0) / 12.0;   // hand-drawn 12 fps boil
  // plume grows from a low puff at the tyre into a billowing tail
  float edge = 0.08 + 0.62 * pow(s, 0.7);
  float boil = n(s * 7.0 - t * 18.0) * 0.55 + n(s * 19.0 + t * 31.0) * 0.3 + n(s * 43.0 - t * 53.0) * 0.15;
  edge *= 0.55 + 0.7 * boil;
  float body = smoothstep(edge, edge - 0.03, y);
  // gaps break the plume into puffs along its length
  float puffs = smoothstep(0.25, 0.55, n(s * 5.0 - t * 14.0 + 3.0) + 0.35);
  float tail = smoothstep(1.0, 0.35, s) * smoothstep(0.0, 0.05, s);
  float a = body * tail * puffs * uAmount * 0.92;
  vec3 c = mix(uShade, uColor, smoothstep(0.0, 0.7, y / max(edge, 0.01)));
  gl_FragColor = vec4(c, a);
  #include <colorspace_fragment>
}`;

export function createDust({ color = 0xf1e4d0, shade = 0xc79a84 } = {}) {
  const u = { uTime: { value: 0 }, uAmount: { value: 1 }, uColor: { value: new THREE.Color(color) }, uShade: { value: new THREE.Color(shade) } };
  const mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: quadUV, fragmentShader: dustFrag, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const group = new THREE.Group();
  const plumes = [];
  for (const x of [-0.82, 0.82]) {
    // geometry: along -Z from the wheel, pivot on the ground line
    const geo = new THREE.PlaneGeometry(9, 1.5);
    geo.translate(4.5, 0.75, 0); // x: 0..9 (length), y: 0..1.5 (height)
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.07, -1.15);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.y = Math.PI / 2; // length runs toward -Z
    mesh.renderOrder = 5;
    pivot.add(mesh);
    group.add(pivot);
    plumes.push(pivot);
  }
  const tmp = new THREE.Vector3();
  return {
    group, uniforms: u,
    /** spin each plume around the car's long axis so it always faces the camera */
    update(time, camera, amount) {
      u.uTime.value = time; u.uAmount.value = amount;
      group.visible = amount > 0.01;
      for (const p of plumes) {
        tmp.copy(camera.position); p.parent.worldToLocal(tmp); tmp.sub(p.position);
        // plume height stays perpendicular to the view and always points up
        // never fully flat, so from overhead both plumes stay visible above the ground layers
        p.rotation.z = THREE.MathUtils.clamp(Math.atan(tmp.y / (Math.abs(tmp.x) < 1e-4 ? 1e-4 : tmp.x)), -1.25, 1.25);
      }
    },
  };
}

// ---------------------------------------------------------------- in-scene title
export function titleTexture({ kicker, lines, accent, haze = '#e9b9a3' }) {
  // Real condensed cut of Archivo (variable width axis) when the browser supports canvas
  // font-stretch; otherwise a gentle horizontal squeeze as a fallback.
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  const stretchOK = 'fontStretch' in g;
  const px = 360, squeeze = stretchOK ? 1 : 0.74;
  const setBig = () => { g.font = `800 ${px}px Archivo`; if (stretchOK) g.fontStretch = 'extra-condensed'; g.letterSpacing = '-2px'; };
  setBig();
  const widths = lines.map((l) => g.measureText(l.toUpperCase()).width * squeeze);
  const pad = 40, lead = px * 0.84;
  c.width = Math.ceil(Math.max(...widths) + pad * 2);
  c.height = Math.ceil(170 + lead * lines.length + 20);
  // canvas size reset clears state: set fonts again
  const top = 170;
  if (kicker) {
    g.font = `500 ${px * 0.085}px "Geist Mono"`; g.letterSpacing = '6px'; g.fillStyle = 'rgba(246,238,226,.9)';
    g.fillText(kicker.toUpperCase(), pad + 6, 52);
  }
  if (accent) {
    g.font = `italic 400 ${px * 0.34}px "Instrument Serif"`; g.letterSpacing = '0px'; g.fillStyle = '#d8432d';
    g.fillText(accent, pad + 2, top - 22);
  }
  setBig();
  g.fillStyle = '#f6eee2';
  g.shadowColor = 'rgba(90,40,25,0.35)'; g.shadowBlur = 18; g.shadowOffsetY = 6;
  lines.forEach((l, i) => {
    g.save(); g.translate(pad, top + lead * (i + 1) - px * 0.12); g.scale(squeeze, 1);
    g.fillText(l.toUpperCase(), 0, 0); g.restore();
  });
  // where the letters meet the desert: dusty haze so they sit *in* the landscape
  g.shadowColor = 'transparent';
  g.globalCompositeOperation = 'source-atop';
  const gr = g.createLinearGradient(0, c.height * 0.72, 0, c.height);
  gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, haze);
  g.fillStyle = gr; g.fillRect(0, c.height * 0.72, c.width, c.height * 0.28);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  t.userData.aspect = c.width / c.height;
  return t;
}

/** Title standing on the ground: pivot at its base, with a soft contact shadow on the desert. */
export function createTitle(tex, height = 9) {
  const w = height * tex.userData.aspect;
  const geo = new THREE.PlaneGeometry(w, height); geo.translate(w / 2, height / 2, 0); // origin at bottom-left
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }));
  m.renderOrder = -6;
  const group = new THREE.Group();
  group.add(m);
  const shadow = blobShadow(w * 1.05, height * 0.45, 0.32, '70,25,15');
  shadow.position.set(w / 2, 0.05, height * 0.05);
  shadow.material.depthTest = false; shadow.renderOrder = -7;
  group.add(shadow);
  group.userData.mesh = m; group.userData.width = w;
  return group;
}

// ---------------------------------------------------------------- sprites (planet / moon / billboards)
export function createSprite(tex, height, { opacity = 1, depthWrite = false, order = -6 } = {}) {
  tex.colorSpace = THREE.SRGBColorSpace;
  const a = tex.image.width / tex.image.height;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(height * a, height),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite, opacity, alphaTest: depthWrite ? 0.5 : 0, toneMapped: false }));
  m.renderOrder = order;
  return m;
}

export function blobShadow(w = 2.8, l = 6, opacity = 0.5, color = '40,14,10') {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'); const gr = g.createRadialGradient(64, 64, 6, 64, 64, 64);
  gr.addColorStop(0, `rgba(${color},${opacity})`); gr.addColorStop(1, `rgba(${color},0)`);
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.y = 0.04; m.renderOrder = -3;
  return m;
}

export function glowTexture(inner, outer) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'); const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, inner); gr.addColorStop(1, outer); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

// ---------------------------------------------------------------- motes
/** Wind-blown dust (or, at night, slow drifting sparks) in a box that travels with the camera,
 *  so the frame never goes fully still even when the visitor stops scrolling. One draw call. */
export function createMotes({ count = 260, color = 0xf6e8d4, size = 0.09, box = [70, 14, 90], wind = [2.2, 0.15, -0.6], opacity = 0.55, additive = false } = {}) {
  const [bx, by, bz] = box;
  const seed = new Float32Array(count * 4);
  for (let i = 0; i < count * 4; i++) seed[i] = Math.random();
  const pos = new Float32Array(count * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const mat = new THREE.PointsMaterial({ color, size, map: new THREE.CanvasTexture(c), transparent: true, opacity, depthWrite: false, sizeAttenuation: true, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, toneMapped: !additive });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 4;
  const wrap = (v, s) => ((v % s) + s) % s - s / 2;
  return {
    points,
    update(t, cam) {
      for (let i = 0; i < count; i++) {
        const s = seed.subarray(i * 4, i * 4 + 4), sp = 0.6 + s[3];
        // world-space drift plus a little swirl; wrapped into a box centred on the camera
        const x = s[0] * bx + t * wind[0] * sp + Math.sin(t * 0.7 + s[1] * 20) * 0.6;
        const y = s[1] * by + t * wind[1] * sp + Math.sin(t * 1.1 + s[2] * 30) * 0.25;
        const z = s[2] * bz + t * wind[2] * sp;
        pos[i * 3] = cam.x + wrap(x - cam.x, bx);
        pos[i * 3 + 1] = 0.2 + ((y % by) + by) % by;
        pos[i * 3 + 2] = cam.z + wrap(z - cam.z, bz);
      }
      geo.attributes.position.needsUpdate = true;
    },
  };
}
