// Smoky dust sweep, after the reference site's loader reveal and menu transition:
// soft, billowing smoke spreads from (or clears toward) the top-right corner, with feathered,
// wispy edges that keep churning while it moves. Dark smoke reveals the site after loading;
// red smoke carries the menu in and out.
//
//   ink.cover({ color, duration })            smoke spreads until the screen is covered
//   ink.reveal({ color, duration, emblem })   smoke clears to show what's underneath
//   ink.fill(color)                           full cover instantly (the loader starts dark)
//
// One full-screen WebGL quad on its own canvas, rendered at half resolution (smoke is soft).

const VERT = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;
const FRAG = `
precision highp float;
uniform vec2 uRes; uniform float uP, uMode, uTime, uUseEmblem; uniform vec3 uColor;
uniform sampler2D uEmblem;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 6; i++) { s += a * vn(p); p = p * 2.02 + 3.7; a *= .5; } return s; }
void main(){
  vec2 uv = gl_FragCoord.xy / uRes;                     // y up: top-right corner is (1,1)
  float aspect = uRes.x / uRes.y;
  vec2 q = vec2(uv.x * aspect, uv.y);
  float t = uTime;
  // billowing smoke: domain-warped noise drifting away from the corner
  vec2 warp = vec2(fbm(q * 1.6 + vec2(t * 0.09, -t * 0.05)), fbm(q * 1.6 + 5.2 + vec2(-t * 0.07, t * 0.06)));
  float n  = fbm(q * 2.2 + warp * 1.5 + vec2(-t * 0.14, -t * 0.08));
  float n2 = fbm(q * 6.0 + warp * 2.0 - t * 0.2);
  float d = distance(q, vec2(aspect, 1.0)) / length(vec2(aspect, 1.0)); // 0 at top-right
  float T = 0.58 * d + 0.42 * n;
  if (uUseEmblem > 0.5) T += 0.26 * texture2D(uEmblem, vec2(uv.x, 1.0 - uv.y)).a; // emblem clears last
  float feather = 0.09;
  float a;
  if (uMode < 0.5) { float front = uP * 1.3 - 0.15; a = 1.0 - smoothstep(front - feather, front + feather, T); }
  else             { float front = uP * 1.55 - 0.12; a = smoothstep(front - feather, front + feather, T); }
  // wispy, torn edge: thin the smoke where it is partial
  float edge = 1.0 - abs(a * 2.0 - 1.0);
  a *= mix(1.0, smoothstep(0.25, 0.75, n2), edge * 0.85);
  // soft shading: lighter billow tops, denser cores
  vec3 col = uColor * (0.82 + 0.36 * n + 0.12 * n2) + edge * 0.06;
  gl_FragColor = vec4(col * a, a);
}`;

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export function createInk() {
  const cv = document.createElement('canvas');
  cv.className = 'ink';
  cv.setAttribute('aria-hidden', 'true');
  document.body.appendChild(cv);
  const gl = cv.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false });
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog); gl.useProgram(prog);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = (n) => gl.getUniformLocation(prog, n);
  const u = { res: U('uRes'), p: U('uP'), mode: U('uMode'), time: U('uTime'), color: U('uColor'), useE: U('uUseEmblem'), em: U('uEmblem') };
  const emTex = gl.createTexture();
  let emblemReady = false;
  const t0 = performance.now();

  function size() {
    const s = 0.5 * Math.min(devicePixelRatio || 1, 2);
    const w = Math.max(2, Math.round(innerWidth * s)), h = Math.max(2, Math.round(innerHeight * s));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    gl.viewport(0, 0, w, h);
  }

  /** A giant emblem (ring + monogram) the smoke clings to a moment longer. */
  function makeEmblem(text = 'MHG') {
    const c = document.createElement('canvas'); c.width = 1024; c.height = Math.round(1024 * innerHeight / innerWidth);
    const e = c.getContext('2d');
    const r = c.height * 0.36, cx = c.width * 0.7, cy = c.height * 0.42;
    e.filter = 'blur(6px)';
    e.strokeStyle = '#fff'; e.lineWidth = r * 0.12; e.beginPath(); e.arc(cx, cy, r, 0, Math.PI * 2); e.stroke();
    e.fillStyle = '#fff'; e.textAlign = 'center'; e.textBaseline = 'middle';
    e.font = `800 ${r * 0.8}px Archivo`; e.fillText(text, cx, cy + r * 0.04);
    gl.bindTexture(gl.TEXTURE_2D, emTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    emblemReady = true;
  }

  function draw(p, mode, rgb, useEmblem) {
    size();
    gl.uniform2f(u.res, cv.width, cv.height);
    gl.uniform1f(u.p, p); gl.uniform1f(u.mode, mode === 'cover' ? 0 : 1);
    gl.uniform1f(u.time, (performance.now() - t0) / 1000);
    gl.uniform3f(u.color, rgb[0] / 255, rgb[1] / 255, rgb[2] / 255);
    gl.uniform1f(u.useE, useEmblem && emblemReady ? 1 : 0);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, emTex); gl.uniform1i(u.em, 0);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function run(mode, { color = [23, 22, 21], duration = 0.6, emblem = false } = {}) {
    if (emblem && !emblemReady) makeEmblem();
    cv.style.display = 'block';
    return new Promise((resolve) => {
      const s = performance.now();
      const step = (now) => {
        const p = Math.min(1, (now - s) / (duration * 1000));
        draw(ease(p), mode, color, emblem);
        if (p < 1) requestAnimationFrame(step);
        else { if (mode === 'reveal') cv.style.display = 'none'; resolve(); }
      };
      requestAnimationFrame(step);
    });
  }

  return {
    cover: (o) => run('cover', o),
    reveal: (o) => run('reveal', o),
    fill(color = [23, 22, 21]) { cv.style.display = 'block'; draw(1, 'cover', color, false); },
  };
}
