import * as THREE from 'three';

// One LED screen: a plane with an emissive shader that supports the power-on
// scanline wipe, slow "drift" zoom, a hover boost, a finale cross-fade and a
// subtle LED pixel grid. Output is HDR so bloom picks up the bright screens.

const vert = /* glsl */ `
varying vec2 vUv;
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const frag = /* glsl */ `
uniform sampler2D map;
uniform sampler2D map2;
uniform vec4 uFit;   // scale.xy, offset.xy for map
uniform vec4 uFit2;  // for map2
uniform float uPower;
uniform float uBright;
uniform float uFinale;
uniform float uHover;
uniform float uTime;
uniform float uScroll;
uniform float uDrift;
uniform float uGain;
uniform float uDim;
uniform vec2 uGrid;
varying vec2 vUv;
#include <fog_pars_fragment>

void main() {
  float d = 1.0 - uDrift * (0.5 + 0.5 * sin(uTime * 0.26));
  vec2 c = vUv - 0.5;
  vec2 uv = (c * d + 0.5) * uFit.xy + uFit.zw;
  uv.x += uScroll;
  vec3 col = texture2D(map, uv).rgb;
  vec2 uv2 = vUv * uFit2.xy + uFit2.zw;
  uv2.x += uScroll;
  vec3 col2 = texture2D(map2, uv2).rgb;
  col = mix(col, col2, uFinale);

  // LED pixel grid
  vec2 g = abs(fract(vUv * uGrid) - 0.5);
  float led = 1.0 - smoothstep(0.38, 0.5, max(g.x, g.y));
  col *= 0.82 + 0.18 * led;

  // power-on scanline wipe (top -> bottom)
  float y = 1.0 - vUv.y;
  float on = step(y, uPower * 1.02);
  float edge = smoothstep(0.035, 0.0, abs(y - uPower)) * step(uPower, 0.999);
  vec3 off = vec3(0.012, 0.012, 0.018);
  vec3 lit = col * uBright * uGain * (1.0 + 0.15 * uHover) * (1.0 - uDim);
  vec3 outc = mix(off, lit, on) + edge * vec3(1.6, 0.7, 0.55) * uGain;
  gl_FragColor = vec4(outc, 1.0);
  #include <fog_fragment>
}`;

const black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
black.needsUpdate = true;

export function fitFor(texAspect, screenAspect) {
  // cover fit: returns scale.xy, offset.xy
  if (!texAspect) return new THREE.Vector4(1, 1, 0, 0);
  if (texAspect > screenAspect) {
    const s = screenAspect / texAspect;
    return new THREE.Vector4(s, 1, (1 - s) / 2, 0);
  }
  const s = texAspect / screenAspect;
  return new THREE.Vector4(1, s, 0, (1 - s) / 2);
}

export function aspectOf(t) {
  if (!t) return 1;
  if (t.userData && t.userData.aspect) return t.userData.aspect;
  const img = t.image;
  if (!img) return 1;
  const w = img.videoWidth || img.width, h = img.videoHeight || img.height;
  return w && h ? w / h : 1;
}

export class Screen {
  constructor({ w, h, map, gain = 1.6, ticker = false, drift = 0.03, info = null }) {
    this.w = w; this.h = h; this.aspect = w / h;
    this.info = info; // { id, label, text, chapter }
    this.ticker = ticker;
    this.uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      map: { value: black }, map2: { value: black },
      uFit: { value: new THREE.Vector4(1, 1, 0, 0) }, uFit2: { value: new THREE.Vector4(1, 1, 0, 0) },
      uPower: { value: 0 }, uBright: { value: 0 }, uFinale: { value: 0 }, uHover: { value: 0 },
      uTime: { value: 0 }, uScroll: { value: 0 }, uDrift: { value: ticker ? 0 : drift }, uGain: { value: gain },
      uDim: { value: 0 },
      uGrid: { value: new THREE.Vector2(Math.round(w * 22), Math.round(h * 22)) },
    }]);
    this.material = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: vert, fragmentShader: frag, fog: true });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), this.material);
    this.mesh.userData.screen = this;
    if (map) this.setMap(map);
  }
  setMap(t) {
    this.uniforms.map.value = t;
    if (this.ticker) {
      const a = aspectOf(t);
      this.uniforms.uFit.value.set(this.aspect / a, 1, 0, 0);
    } else this.uniforms.uFit.value.copy(fitFor(aspectOf(t), this.aspect));
  }
  setMap2(t) {
    this.uniforms.map2.value = t;
    if (this.ticker) this.uniforms.uFit2.value.set(this.aspect / aspectOf(t), 1, 0, 0);
    else this.uniforms.uFit2.value.copy(fitFor(aspectOf(t), this.aspect));
  }
  /** 4 world-space corners: tl, tr, bl, br */
  corners(out = []) {
    const hw = this.w / 2, hh = this.h / 2;
    const pts = [[-hw, hh], [hw, hh], [-hw, -hh], [hw, -hh]];
    this.mesh.updateWorldMatrix(true, false);
    pts.forEach(([x, y], i) => { out[i] = (out[i] || new THREE.Vector3()).set(x, y, 0).applyMatrix4(this.mesh.matrixWorld); });
    return out;
  }
  center(out = new THREE.Vector3()) { return this.mesh.getWorldPosition(out); }
  normal(out = new THREE.Vector3()) { return out.set(0, 0, 1).transformDirection(this.mesh.matrixWorld); }
}
