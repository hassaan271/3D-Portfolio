import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

// Render pipeline:
//   scene A  -> rtA   (and scene B -> rtB while a transition runs)
//   composite (paint wipe | diagonal slice | pixel glitch) -> rtC
//   Kuwahara "paint" filter                                  -> rtD
//   finish: tone map, paper grain, vignette                  -> screen

const quadVert = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const compositeFrag = /* glsl */ `
uniform sampler2D tA, tB;
uniform float uP, uType, uTime;
uniform vec2 uRes;
uniform vec3 uPaper;
varying vec2 vUv;
float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 5; i++) { s += a * vn(p); p = p * 2.03 + 7.1; a *= .5; } return s; }
// soft directional blur: a few taps along the drift direction
vec3 drift(sampler2D t, vec2 uv, vec2 dir, float amt) {
  vec3 c = vec3(0.); for (int i = 0; i < 6; i++) c += texture2D(t, uv - dir * amt * (float(i) / 5. - .5)).rgb; return c / 6.;
}

vec3 blendScenes(vec2 uv) {
  float p = uP;
  if (p <= 0.0) return texture2D(tA, uv).rgb;
  if (p >= 1.0) return texture2D(tB, uv).rgb;
  float e = p * p * (3. - 2. * p);      // eased progress
  float bell = sin(3.14159 * p);         // 0 -> 1 -> 0
  float aspect = uRes.x / uRes.y;
  vec2 q = vec2(uv.x * aspect, uv.y);
  vec3 col;
  if (uType < 1.5) {
    // CLOUD BANK: a bank of dusty cloud drifts across the frame like flying through it.
    // Each point sees: clear -> thin wisps -> billows thickening -> covered -> thinning -> clear.
    // The leading edge crosses during the first half, the trailing edge during the second half,
    // and the scene swaps only while everything is covered. Type 1 is warmer and runs the other way.
    vec2 dir = uType > 0.5 ? normalize(vec2(-1.0, -0.12)) : normalize(vec2(1.0, 0.12)); // near-horizontal: covered area grows evenly
    vec2 c = vec2((uv.x - 0.5) * aspect, uv.y - 0.5);
    float extent = abs(dir.x) * aspect * 0.5 + abs(dir.y) * 0.5;
    float s = dot(c, dir) / (2.0 * extent) + 0.5;                       // 0 entry edge .. 1 exit edge
    vec2 flow = dir * (uTime * 0.035 + p * 0.7);                        // clouds keep drifting
    vec2 w = vec2(fbm(q * 1.1 - flow + 1.3), fbm(q * 1.1 - flow + 7.1));
    float m = fbm(q * 1.5 + w * 1.5 - flow * 1.3);                      // cloud bodies
    float m2 = fbm(q * 4.2 + w * 2.2 - flow * 2.0 + 3.0);              // soft detail and wisps
    float T = s + (m - 0.5) * 0.36;                                     // billowy, uneven front
    // linear travel: coverage climbs steadily from the first moment (no burst in the middle)
    float pin = clamp(p / 0.46, 0.0, 1.0), pout = clamp((p - 0.54) / 0.46, 0.0, 1.0);
    // the dense edge spends the whole first half crossing the screen (no off-screen dead travel)
    float lead = mix(-0.42, 1.42, pin), trail = mix(-0.42, 1.42, pout);
    float body = (1.0 - smoothstep(lead - 0.24, lead + 0.24, T)) * smoothstep(trail - 0.24, trail + 0.24, T);
    float wisp = (1.0 - smoothstep(lead, lead + 0.55, T)) * smoothstep(0.42, 0.78, m2) * 0.55 * (1.0 - pout)
               + smoothstep(trail - 0.55, trail, T) * smoothstep(0.42, 0.78, m2) * 0.55 * pout * (1.0 - smoothstep(0.85, 1.0, p));
    float dens = clamp(max(body, wisp), 0.0, 1.0);
    vec2 ca = 0.5 + (uv - 0.5) * (1.0 - 0.05 * e);
    vec2 cb = 0.5 + (uv - 0.5) * (0.95 + 0.05 * e);
    vec3 a = drift(tA, ca, dir, 0.02 * bell);
    vec3 b = drift(tB, cb, dir, 0.02 * bell);
    col = mix(a, b, smoothstep(0.47, 0.53, p));
    // lit billow tops, shaded undersides, a little warmer low in the frame
    vec3 tint = uType > 0.5 ? vec3(1.06, 0.9, 0.74) : vec3(1.0);
    float lit = fbm(q * 1.5 + w * 1.5 - flow * 1.3 + vec2(0.04, 0.06)) - m;
    vec3 cloud = uPaper * tint * (0.86 + 0.18 * m2 - lit * 1.4) * mix(vec3(1.02, 0.96, 0.9), vec3(0.98, 1.0, 1.03), uv.y);
    col = mix(col, cloud, dens);
  } else {
    col = mix(texture2D(tA, uv).rgb, texture2D(tB, uv).rgb, e);
  }
  return col;
}

void main() {
  vec3 col = blendScenes(vUv);
  gl_FragColor = vec4(col, 1.0);
}`;

// 4-sector Kuwahara with a brush-noise jitter so strokes look hand-made.
const kuwaharaFrag = /* glsl */ `
uniform sampler2D tDiffuse, tBrush;
uniform vec2 uTexel;
uniform float uRadius;
varying vec2 vUv;
void main() {
  vec2 jitter = (texture2D(tBrush, vUv * 3.0).rg - 0.5) * uTexel * 2.5;
  vec2 uv = vUv + jitter;
  vec3 m[4]; vec3 s[4];
  for (int k = 0; k < 4; k++) { m[k] = vec3(0.0); s[k] = vec3(0.0); }
  int R = int(uRadius);
  float n = (uRadius + 1.0) * (uRadius + 1.0);
  for (int j = -4; j <= 0; j++) for (int i = -4; i <= 0; i++) {
    if (-i > R || -j > R) continue;
    vec3 c0 = texture2D(tDiffuse, uv + vec2(float(i), float(j)) * uTexel).rgb; m[0] += c0; s[0] += c0 * c0;
    vec3 c1 = texture2D(tDiffuse, uv + vec2(float(-i), float(j)) * uTexel).rgb; m[1] += c1; s[1] += c1 * c1;
    vec3 c2 = texture2D(tDiffuse, uv + vec2(float(i), float(-j)) * uTexel).rgb; m[2] += c2; s[2] += c2 * c2;
    vec3 c3 = texture2D(tDiffuse, uv + vec2(float(-i), float(-j)) * uTexel).rgb; m[3] += c3; s[3] += c3 * c3;
  }
  float best = 1e9; vec3 outc = vec3(0.0);
  for (int k = 0; k < 4; k++) {
    vec3 mean = m[k] / n;
    vec3 v = abs(s[k] / n - mean * mean);
    float sig = v.r + v.g + v.b;
    if (sig < best) { best = sig; outc = mean; }
  }
  gl_FragColor = vec4(outc, 1.0);
}`;

const finishFrag = /* glsl */ `
uniform sampler2D tDiffuse, tPaper;
uniform float uTime, uGrain, uVig, uSharp, uBars, uWeave;
uniform vec2 uRes;
varying vec2 vUv;
float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec2 px = 1.0 / uRes;
  // gate weave: the frame drifts a fraction of a pixel, as film does in a projector gate
  float ft = floor(uTime * 24.0);
  vec2 uv = vUv + uWeave * px * vec2(h(vec2(ft, 1.3)) - 0.5, (h(vec2(ft, 7.9)) - 0.5) * 1.6) * 0.9;
  vec3 c0 = texture2D(tDiffuse, uv).rgb;
  vec3 nb = texture2D(tDiffuse, uv + vec2(px.x, 0.)).rgb + texture2D(tDiffuse, uv - vec2(px.x, 0.)).rgb
          + texture2D(tDiffuse, uv + vec2(0., px.y)).rgb + texture2D(tDiffuse, uv - vec2(0., px.y)).rgb;
  vec3 c1 = max(c0 + (c0 - nb * 0.25) * uSharp, 0.0);   // unsharp mask for crisp edges
  gl_FragColor = vec4(c1, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  vec3 col = gl_FragColor.rgb;
  float paper = texture2D(tPaper, vUv * uRes / 512.0).r - 0.5;
  col *= 1.0 + paper * 0.02;                               // faint paper tooth
  col += (h(vUv * uRes + fract(uTime) * 91.0) - 0.5) * uGrain; // film grain
  vec2 q = vUv - 0.5;
  col *= 1.0 - uVig * dot(q, q);
  // scope letterbox: hard black bars top and bottom (1 px anti-aliased edge)
  float e = min(vUv.y, 1.0 - vUv.y);
  col *= smoothstep(uBars - px.y, uBars + px.y, e);
  gl_FragColor = vec4(col, 1.0);
}`;

/** Tileable brush-stroke noise (R = stroke density), drawn once on a canvas. */
export function brushTexture(size = 512, strokes = 900) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, size, size);
  for (let i = 0; i < strokes; i++) {
    const x = Math.random() * size, y = Math.random() * size;
    const len = 20 + Math.random() * 90, w = 3 + Math.random() * 12, a = Math.random() * 0.5 + 0.15;
    const ang = -0.5 + (Math.random() - 0.5) * 0.35;
    for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
      g.save(); g.translate(x + ox, y + oy); g.rotate(ang);
      const gr = g.createLinearGradient(-len / 2, 0, len / 2, 0);
      gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.2, `rgba(255,255,255,${a})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.beginPath(); g.ellipse(0, 0, len / 2, w / 2, 0, 0, Math.PI * 2); g.fill(); g.restore();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function paperTexture() {
  const s = 512, c = document.createElement('canvas'); c.width = c.height = s;
  const g = c.getContext('2d'); const img = g.createImageData(s, s);
  for (let i = 0; i < s * s; i++) { const v = 128 + (Math.random() - 0.5) * 60; img.data.set([v, v, v, 255], i * 4); }
  g.putImageData(img, 0, 0);
  g.globalAlpha = 0.25; g.filter = 'blur(1px)'; g.drawImage(c, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

/** Height of each letterbox bar, as a fraction of the screen, for a given screen aspect.
 *  Landscape screens narrower than scope get bars; portrait phones and ultrawides do not. */
export function barsFor(aspect, scope) {
  return aspect < 1.15 || aspect >= scope ? 0 : (1 - aspect / scope) / 2;
}

export function createPainter(renderer, { lowPower, paint = false, scope = 2.39, weave = true }) {
  const opts = { type: THREE.HalfFloatType, depthBuffer: true };
  const rtA = new THREE.WebGLRenderTarget(1, 1, { ...opts, samples: lowPower ? 0 : 4 });
  const rtB = new THREE.WebGLRenderTarget(1, 1, { ...opts, samples: lowPower ? 0 : 4 });
  const rtC = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  const rtD = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  const brush = brushTexture();
  const paper = paperTexture();
  const res = new THREE.Vector2(1, 1);

  const composite = new FullScreenQuad(new THREE.ShaderMaterial({
    vertexShader: quadVert, fragmentShader: compositeFrag, depthTest: false, depthWrite: false,
    uniforms: { tA: { value: rtA.texture }, tB: { value: rtB.texture }, uP: { value: 0 }, uType: { value: 0 }, uTime: { value: 0 }, uRes: { value: res }, uPaper: { value: new THREE.Color(0xefe4d2).convertSRGBToLinear() } },
  }));
  const kuwahara = new FullScreenQuad(new THREE.ShaderMaterial({
    vertexShader: quadVert, fragmentShader: kuwaharaFrag, depthTest: false, depthWrite: false,
    uniforms: { tDiffuse: { value: rtC.texture }, tBrush: { value: brush }, uTexel: { value: new THREE.Vector2() }, uRadius: { value: lowPower ? 2 : 3 } },
  }));
  const finish = new FullScreenQuad(new THREE.ShaderMaterial({
    vertexShader: quadVert, fragmentShader: finishFrag, depthTest: false, depthWrite: false, toneMapped: true,
    uniforms: { tDiffuse: { value: rtD.texture }, tPaper: { value: paper }, uTime: { value: 0 }, uGrain: { value: 0.014 }, uVig: { value: 0.32 }, uSharp: { value: 0.55 }, uBars: { value: 0 }, uWeave: { value: 1 }, uRes: { value: res } },
  }));

  function setSize(w, h) {
    const pr = renderer.getPixelRatio();
    const W = Math.max(1, Math.floor(w * pr)), H = Math.max(1, Math.floor(h * pr));
    [rtA, rtB, rtC, rtD].forEach((rt) => rt.setSize(W, H));
    res.set(W, H);
    kuwahara.material.uniforms.uTexel.value.set(1 / W, 1 / H);
    const bars = barsFor(w / h, scope);
    finish.material.uniforms.uBars.value = bars;
    document.documentElement.style.setProperty('--bar', `${Math.round(bars * h)}px`);
  }
  finish.material.uniforms.uWeave.value = weave ? 1 : 0;

  /** a, b: { scene, camera }. p in 0..1, type 0 paint / 1 diagonal / 2 pixel. */
  function render(a, b, p, type, time) {
    renderer.setRenderTarget(rtA); renderer.render(a.scene, a.camera);
    const blending = b && p > 0 && p < 1;
    if (blending) { renderer.setRenderTarget(rtB); renderer.render(b.scene, b.camera); }
    const cu = composite.material.uniforms;
    cu.uP.value = blending ? p : 0; cu.uType.value = type; cu.uTime.value = time;
    renderer.setRenderTarget(paint ? rtC : rtD); composite.render(renderer);
    if (paint) { renderer.setRenderTarget(rtD); kuwahara.render(renderer); }
    finish.material.uniforms.uTime.value = time;
    renderer.setRenderTarget(null); finish.render(renderer);
  }

  /** Render one scene straight to a 2D canvas (menu thumbnails). */
  function snapshot(s, canvas2d) {
    render(s, null, 0, 0, 0);
    const g = canvas2d.getContext('2d');
    g.drawImage(renderer.domElement, 0, 0, canvas2d.width, canvas2d.height);
  }

  return { render, setSize, snapshot, brush };
}
