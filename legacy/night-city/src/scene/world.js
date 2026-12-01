import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

export const HAZE = new THREE.Color(0x0b0d14);

export function createWorld(canvas, { lowPower }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !lowPower, powerPreference: 'high-performance', stencil: false });
  const dpr = Math.min(window.devicePixelRatio, lowPower ? 1 : 1.5);
  renderer.setPixelRatio(dpr);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x05060a);
  scene.fog = new THREE.FogExp2(HAZE, 0.011);

  const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 900);
  camera.filmGauge = 35;

  // ---------- sky with stars that appear at the end ----------
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(700, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { uStars: { value: 0 }, uTime: { value: 0 } },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.); gl_Position = p.xyww; }`,
      fragmentShader: `
        uniform float uStars; uniform float uTime; varying vec3 vDir;
        float h(vec3 p){ p = fract(p*0.3183099+.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
        void main(){
          float y = clamp(vDir.y, 0., 1.);
          vec3 col = mix(vec3(0.045,0.05,0.075), vec3(0.008,0.009,0.016), pow(y, .45));
          col += vec3(0.09,0.03,0.02) * pow(1.-y, 8.);               // city glow at horizon
          vec3 c = floor(vDir * 420.);
          float s = step(0.9965, h(c)) * smoothstep(0.05, 0.3, y);
          col += s * uStars * (0.6 + 0.4*sin(uTime*3. + h(c)*40.)) * vec3(1.,.95,.9);
          gl_FragColor = vec4(col, 1.);
        }`,
    }),
  );
  sky.frustumCulled = false;
  scene.add(sky);

  // ---------- lights ----------
  scene.add(new THREE.HemisphereLight(0x2a3350, 0x0a0606, 0.35));

  // environment map: a dark box with a red and an amber strip so the paint has something to mirror
  const pm = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x030305);
  const strip = (color, intensity, pos, scale) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity) }));
    m.position.set(...pos); m.scale.set(...scale); envScene.add(m);
  };
  strip(0xff3b1f, 4, [-6, 4, -3], [0.4, 5, 12]);
  strip(0xff3b1f, 3, [6, 5, 4], [0.4, 4, 8]);
  strip(0xffb054, 6, [0, 9, 0], [1.2, 0.2, 30]);
  strip(0xf2ece4, 2, [5, 3, -8], [0.3, 2, 4]);
  strip(0x3355aa, 1.2, [0, -3, 0], [30, 0.2, 30]);
  const env = pm.fromScene(envScene, 0.02).texture;
  scene.environment = env;
  scene.environmentIntensity = 0.9;

  // ---------- post ----------
  const size = new THREE.Vector2(window.innerWidth, window.innerHeight);
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(size.x * dpr, size.y * dpr, { type: THREE.HalfFloatType, samples: lowPower ? 0 : 4 }));
  composer.addPass(new RenderPass(scene, camera));
  let bloom = null;
  if (!lowPower) {
    bloom = new UnrealBloomPass(size.clone().multiplyScalar(0.5), 0.75, 0.55, 0.92);
    composer.addPass(bloom);
  }
  const zoomBlur = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uAmount: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
    fragmentShader: `
      uniform sampler2D tDiffuse; uniform float uAmount; varying vec2 vUv;
      void main(){
        vec2 c = vec2(0.5, 0.52);
        vec2 d = (vUv - c);
        float len = length(d);
        vec3 acc = vec3(0.); float wsum = 0.;
        for (int i = 0; i < 10; i++) {
          float t = float(i) / 9.0;
          float w = 1.0 - t * 0.6;
          acc += texture2D(tDiffuse, vUv - d * t * uAmount * smoothstep(0.08, 0.6, len)).rgb * w; wsum += w;
        }
        gl_FragColor = vec4(acc / wsum, 1.);
      }`,
  });
  composer.addPass(zoomBlur);
  composer.addPass(new OutputPass());
  const finish = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uVig: { value: 0.9 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
    fragmentShader: `
      uniform sampler2D tDiffuse; uniform float uTime; uniform float uVig; varying vec2 vUv;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
      void main(){
        vec3 col = texture2D(tDiffuse, vUv).rgb;
        float g = h(vUv * 1000. + fract(uTime) * 100.) - 0.5;
        col += g * 0.04;                                  // 4% film grain
        vec2 q = vUv - 0.5;
        col *= 1.0 - uVig * dot(q, q) * 1.15;            // soft vignette
        gl_FragColor = vec4(col, 1.);
      }`,
  });
  composer.addPass(finish);

  let lastW = 0, lastH = 0;
  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    if (!w || !h || (w === lastW && h === lastH)) return;
    lastW = w; lastH = h;
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  resize();
  return { renderer, scene, camera, composer, bloom, zoomBlur, finish, sky, resize, dpr };
}
