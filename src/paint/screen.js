import * as THREE from 'three';

// The drive-in screen's picture, projected *into* the painted screen rather than laid over it.
// The screen sprite's own material samples the artwork and, only where the art is the cream
// screen face, mixes in the film. So the catwalk railing and the steel frame (orange, dark) stay
// in front of the picture, and the painted stains and scuffs on the face darken it like a worn
// screen. The face is painted in slight perspective (a trapezoid with level top and bottom), so the
// film is mapped to its four measured corners. Instagram can't be streamed into WebGL (no direct
// file, cross-site blocked), so the film is a local copy; until it exists a title card shows.

const vert = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const frag = /* glsl */ `
uniform sampler2D art, film;
uniform vec4 uTop;      // face corners in art UV (0..1, y down): top-left x, top-right x, top y, bottom y
uniform vec2 uBot;      // bottom-left x, bottom-right x
uniform float uFace, uSrc, uOn, uTime, uIsVideo;
varying vec2 vUv;
float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec3 blurFilm(vec2 uv) {
  vec3 c = vec3(0.); for (int i = -2; i <= 2; i++) for (int j = -2; j <= 2; j++) c += texture2D(film, uv + vec2(float(i), float(j)) * 0.018).rgb;
  return c / 25.;
}
void main(){
  vec4 a = texture2D(art, vUv);
  if (a.a < 0.5) discard;
  // art pixel -> position on the face (trapezoid with horizontal top and bottom edges)
  vec2 p = vec2(vUv.x, 1.0 - vUv.y);                       // y down, like the image
  float fv = (p.y - uTop.z) / (uTop.w - uTop.z);
  float xl = mix(uTop.x, uBot.x, fv), xr = mix(uTop.y, uBot.y, fv);
  vec2 f = vec2((p.x - xl) / (xr - xl), fv);               // 0..1 across the face
  vec2 px = fwidth(f) * 1.5;
  float inside = smoothstep(0.0, px.x, f.x) * smoothstep(0.0, px.x, 1.0 - f.x) * smoothstep(0.0, px.y, f.y) * smoothstep(0.0, px.y, 1.0 - f.y);
  // only the cream face takes the picture: bright and unsaturated (railing and steel are not)
  vec3 g = sqrt(a.rgb);                                     // ~perceptual
  float lum = dot(g, vec3(0.3, 0.59, 0.11));
  float sat = (max(g.r, max(g.g, g.b)) - min(g.r, min(g.g, g.b))) / max(1e-3, max(g.r, max(g.g, g.b)));
  float face = inside * (1.0 - smoothstep(0.26, 0.36, sat)) * smoothstep(0.42, 0.58, lum);
  // the film, pillarboxed when it is narrower than the face, sides filled with its own blur
  float w = min(1.0, uSrc / uFace);
  vec2 uv = vec2((f.x - (0.5 - w * 0.5)) / w, 1.0 - f.y);
  vec3 c = (uv.x >= 0.0 && uv.x <= 1.0) ? texture2D(film, uv).rgb
         : blurFilm(vec2(0.5 + (f.x - 0.5) * w, 0.5 + (0.5 - f.y) * w)) * 0.32;
  // projected onto painted canvas: the face's own shading (stains, scuffs, the sun across it)
  // modulates the light, blacks never reach black, a soft hot spot, a faint gate flicker
  float shade = clamp(dot(a.rgb, vec3(0.3, 0.59, 0.11)) / 0.72, 0.0, 1.15);
  vec2 q = f - 0.5;
  c *= shade * (1.06 - dot(q, q) * 0.7) * (1.0 - uIsVideo * 0.025 * h(vec2(floor(uTime * 24.0), 3.0)));
  // daylight washes a projected picture out a little: lower gain, lifted blacks, warm throw
  c = c * vec3(1.03, 0.98, 0.88) * 0.8 + a.rgb * 0.12;
  gl_FragColor = vec4(mix(a.rgb, c, face * uOn), 1.0);
  #include <colorspace_fragment>
}`;

function titleCard(w = 1190, h = 500) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(w / 2, h * 0.45, 20, w / 2, h / 2, w * 0.6);
  gr.addColorStop(0, '#2c201b'); gr.addColorStop(1, '#120d0b');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.textAlign = 'center';
  g.font = '500 22px "Geist Mono"'; g.fillStyle = 'rgba(246,238,226,.7)'; g.letterSpacing = '6px';
  g.fillText('02 · CAMERA — NOW SHOWING', w / 2, 118);
  g.letterSpacing = '0px';
  g.font = 'italic 400 150px "Instrument Serif"'; g.fillStyle = '#f0e4d2'; g.fillText('The reel', w / 2, 270);
  g.strokeStyle = '#d8432d'; g.lineWidth = 4; g.beginPath(); g.arc(w / 2, 366, 40, 0, Math.PI * 2); g.stroke();
  g.fillStyle = '#d8432d'; g.beginPath(); g.moveTo(w / 2 - 12, 346); g.lineTo(w / 2 + 20, 366); g.lineTo(w / 2 - 12, 386); g.closePath(); g.fill();
  g.font = '500 18px "Geist Mono"'; g.fillStyle = 'rgba(246,238,226,.55)'; g.letterSpacing = '4px';
  g.fillText('CLICK THE SCREEN TO WATCH', w / 2, 448);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

/**
 * @param frame   the painted screen sprite (its material is replaced)
 * @param corners face corners in art pixels: { tl:[x,y], tr:[x,y], bl:[x,y], br:[x,y] } (top and bottom level)
 * @param iw, ih  art size in pixels
 * @param src     local video path, or null for the title card only
 */
export function createProjection(frame, { corners, iw, ih, src }) {
  const { tl, tr, bl, br } = corners;
  const faceAspect = (((tr[0] - tl[0]) + (br[0] - bl[0])) / 2) / (bl[1] - tl[1]);
  const art = frame.material.map;
  const u = {
    art: { value: art }, film: { value: titleCard() },
    uTop: { value: new THREE.Vector4(tl[0] / iw, tr[0] / iw, tl[1] / ih, bl[1] / ih) },
    uBot: { value: new THREE.Vector2(bl[0] / iw, br[0] / iw) },
    uFace: { value: faceAspect }, uSrc: { value: faceAspect }, uOn: { value: 1 }, uTime: { value: 0 }, uIsVideo: { value: 0 },
  };
  frame.material.dispose();
  frame.material = new THREE.ShaderMaterial({ uniforms: u, vertexShader: vert, fragmentShader: frag, toneMapped: false, extensions: { derivatives: true } });

  let video = null, ready = false, wanted = false;
  function load() {
    if (video || !src) return;
    video = document.createElement('video');
    Object.assign(video, { src, muted: true, loop: true, playsInline: true, preload: 'auto' });
    video.setAttribute('playsinline', '');
    video.addEventListener('loadeddata', () => {
      const t = new THREE.VideoTexture(video); t.colorSpace = THREE.SRGBColorSpace;
      // mipmapped: the screen shows the film far smaller than its pixels, and fine detail (the
      // reel's own scanlines) aliased into thick bands without it
      t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
      u.film.value = t; u.uSrc.value = video.videoWidth / video.videoHeight; u.uIsVideo.value = 1;
      ready = true;
      if (wanted) video.play().catch(() => {});
    }, { once: true });
    // no file (or it can't play): keep the title card
    video.addEventListener('error', () => { video = null; src = null; }, { once: true });
  }

  return {
    mesh: frame,
    /** near: start loading; visible: play, otherwise pause to save the decoder */
    update(t, near, visible) {
      u.uTime.value = t;
      if (near) load();
      wanted = visible;
      if (video && ready) {
        if (visible && video.paused) video.play().catch(() => {});
        else if (!visible && !video.paused) video.pause();
      }
    },
  };
}
