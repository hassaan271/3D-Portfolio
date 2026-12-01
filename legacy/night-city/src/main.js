import * as THREE from 'three';
import gsap from 'gsap';
import Lenis from 'lenis';
import { createWorld } from './scene/world.js';
import { buildCity, LAYOUT } from './scene/city.js';
import { loadCar } from './scene/car.js';
import { carAt, cameraAt, applyCamera, rests } from './scene/path.js';
import { loadFonts, marqueeBoard } from './scene/textures.js';
import { runIntro } from './ui/intro.js';
import { createCursor, magnetic } from './ui/cursor.js';
import { createSound } from './ui/sound.js';
import { createPages } from './ui/pages.js';
import { person, projects, films, orgs, skills, chapters } from './content.js';

// ---------------------------------------------------------------- flags
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = matchMedia('(pointer: coarse)').matches;
const conn = navigator.connection || {};
const lowPower = (navigator.deviceMemory && navigator.deviceMemory < 4) || conn.saveData || (coarse && innerWidth < 900);
const $ = (s) => document.querySelector(s);
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const range = (v, a, b) => clamp01((v - a) / (b - a));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

gsap.ticker.lagSmoothing(0); // keep intro and cascades on real time
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
scrollTo(0, 0);

// ---------------------------------------------------------------- loading
let loadProgress = 0;
const manager = new THREE.LoadingManager();
manager.onProgress = (_, done, total) => (loadProgress = Math.max(loadProgress, done / total));

const world = createWorld($('#gl'), { lowPower });
const { renderer, scene, camera, composer } = world;

const skipIntro = reduced || new URLSearchParams(location.search).has('skip');
const introDone = skipIntro ? Promise.resolve() : runIntro({ getProgress: () => loadProgress, word: person.short });
if (skipIntro) $('#intro').classList.add('gone');

const texLoader = new THREE.TextureLoader(manager);
const imageKeys = ['pose', 'speak', 'write', 'event', 'suit-look', 'suit-lean', 'mono-arms', 'mono-glasses', 'bench', 'bench-look', 'suit-park', 'suit-glass', 'portrait', 'bench-2'];
const loadImages = () => Promise.all(imageKeys.map((k) => texLoader.loadAsync(`/screens/${k}.jpg`).then((t) => {
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return [k, t];
}))).then(Object.fromEntries);

const video = document.createElement('video');
Object.assign(video, { src: films[0].src, muted: true, loop: true, playsInline: true, crossOrigin: 'anonymous', preload: 'auto' });
video.setAttribute('playsinline', '');
const videoTex = new THREE.VideoTexture(video);
videoTex.colorSpace = THREE.SRGBColorSpace;
videoTex.userData.aspect = 16 / 9;

const [images, car] = await Promise.all([loadFonts().then(loadImages), loadCar(manager)]);
images.finaleSource = images.portrait;
const city = buildCity(scene, { lowPower, images, video: videoTex });
scene.add(car.group);
loadProgress = 1;

// lights that follow the nearest streetlights to the car
const lampLights = [0, 1].map(() => { const l = new THREE.PointLight(0xffa850, 22, 14, 1.6); scene.add(l); return l; });

// ---------------------------------------------------------------- scroll
const lenis = new Lenis({ lerp: reduced ? 1 : 0.08, smoothWheel: !reduced, syncTouch: false });
let vhPx = innerHeight;
let lastW = innerWidth;
addEventListener('resize', () => {
  world.resize();
  if (innerWidth !== lastW || Math.abs(innerHeight - vhPx) > 140) { vhPx = innerHeight; lastW = innerWidth; }
});
const scrollToVh = (vh, duration = 1.6) => lenis.scrollTo((vh / 100) * vhPx, { duration: reduced ? 0 : duration, immediate: reduced, easing: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2) });
const scrollVh = () => (lenis.scroll / vhPx) * 100;

// gentle snap to rest points when scrolling stops
let snapTimer = 0;
lenis.on('scroll', () => {
  clearTimeout(snapTimer);
  snapTimer = setTimeout(() => {
    if (pagesApi.open || focus.active) return;
    const v = scrollVh();
    let best = null;
    for (const r of rests) if (Math.abs(r - v) < 9 && (best === null || Math.abs(r - v) < Math.abs(best - v))) best = r;
    if (best !== null && Math.abs(best - v) > 0.4) scrollToVh(best, 0.9);
  }, 170);
});

// reduced motion: cut between chapter stills instead of flying
const stills = [10, 160, 290, 325, 360, 395, 490, 620, 790, 880];
let shownStill = null;
function effectiveVh(v) {
  if (!reduced) return v;
  let best = stills[0];
  for (const s of stills) if (Math.abs(s - v) < Math.abs(best - v)) best = s;
  if (best !== shownStill) {
    if (shownStill !== null) { const c = $('#cut'); c.style.opacity = 1; setTimeout(() => (c.style.opacity = 0), 120); }
    shownStill = best;
  }
  return best;
}

// ---------------------------------------------------------------- DOM: static content
$('#heroRoles').innerHTML = person.roles.map((r) => `<span>${esc(r)}</span>`).join('');
$('#heroTitle').textContent = person.last.toUpperCase();
// fit the name to the viewport width (18vw at most)
function fitName() {
  const h = $('#heroTitle'); h.style.fontSize = '18vw';
  const avail = innerWidth - 2 * Math.max(16, $('#hero').getBoundingClientRect().left) - 8;
  const w = h.scrollWidth;
  if (w > avail) h.style.fontSize = `${(18 * avail) / w}vw`;
}
document.fonts.ready.then(fitName);
addEventListener('resize', fitName);
const ticks = $('#odoTicks');
chapters.forEach((c) => {
  const b = document.createElement('button');
  b.style.left = `${(c.vh / 900) * 100}%`;
  b.innerHTML = `<span>${esc(c.num)} ${esc(c.name)}</span>`;
  b.setAttribute('aria-label', `Go to chapter: ${c.name}`);
  b.addEventListener('click', () => scrollToVh(c.vh));
  ticks.appendChild(b);
});
document.querySelectorAll('[data-goto]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); closeMenu(); scrollToVh(+a.dataset.goto); }));

// project panel
const pPanel = $('#projectPanel');
function renderProject(i) {
  const p = projects[i];
  pPanel.innerHTML = `
    <p class="proj-count">01 · CODE — PROJECT ${String(i + 1).padStart(2, '0')} / ${String(projects.length).padStart(2, '0')}</p>
    <h2 class="display">${esc(p.name)}</h2>
    ${p.summary ? `<p>${esc(p.summary)}</p>` : ''}
    ${p.role ? `<p class="mono" style="margin-top:10px;font-size:12px;color:var(--sodium)">${esc(p.role)}</p>` : ''}
    ${p.stack.length ? `<div class="chips">${p.stack.map((s) => `<span>${esc(s)}</span>`).join('')}</div>` : ''}
    <div class="row">
      <a class="btn-neon" href="#/work/${p.slug}"><span>Open project</span><i class="chip">→</i></a>
      ${p.live ? `<a class="btn-ghost" href="${esc(p.live)}" target="_blank" rel="noopener">Live ↗</a>` : ''}
      ${p.github ? `<a class="btn-ghost" href="${esc(p.github)}" target="_blank" rel="noopener">GitHub ↗</a>` : ''}
    </div>`;
}
let shownProject = -1;

// cinema panel
const cPanel = $('#cinemaPanel');
let filmIdx = 0;
cPanel.innerHTML = `
  <p class="proj-count">02 · CAMERA</p>
  <h2 class="display">Now <span class="serif red" style="text-transform:none">showing</span></h2>
  <p>Pick a reel and the big screen switches over.</p>
  <div class="row" id="filmCats">${films.map((f, i) => `<button class="btn-ghost${i ? '' : ' on'}" data-film="${i}">${esc(f.label)}</button>`).join('')}</div>
  <div class="chips">${skills.creative.map((s) => `<span>${esc(s)}</span>`).join('')}</div>
  <div class="row"><a class="btn-neon" id="watchBtn" href="#/film/${films[0].id}"><span>Watch</span><i class="chip">▶</i></a></div>`;
cPanel.querySelectorAll('[data-film]').forEach((b) => b.addEventListener('click', () => {
  filmIdx = +b.dataset.film;
  cPanel.querySelectorAll('[data-film]').forEach((x) => x.classList.toggle('on', x === b));
  $('#watchBtn').href = `#/film/${films[filmIdx].id}`;
  // 300 ms projector flicker, then swap source
  const u = city.cinemaScreen.uniforms.uBright;
  gsap.timeline().to(u, { value: 0.2, duration: 0.05, ease: 'steps(1)' }).to(u, { value: 1.1, duration: 0.05, ease: 'steps(1)' }).to(u, { value: 0.05, duration: 0.08, ease: 'steps(1)', onComplete: () => {
    if (!video.src.endsWith(films[filmIdx].src)) { video.src = films[filmIdx].src; video.play().catch(() => {}); }
  } }).to(u, { value: 1, duration: 0.12, ease: 'steps(3)' });
}));

// diner panel
const dPanel = $('#dinerPanel');
dPanel.innerHTML = `
  <p class="proj-count">03 · TOGETHER</p>
  <h2 class="display">Organisations</h2>
  <ul class="timeline">${orgs.map((o) => `<li><span><b>${esc(o.org)}</b><small>${esc(o.role)}</small></span></li>`).join('')}</ul>
  <div class="chips">${skills.leadership.map((s) => `<span>${esc(s)}</span>`).join('')}</div>`;
const tlItems = [...dPanel.querySelectorAll('.timeline li')];

// contact
const contact = $('#contact');
contact.innerHTML = `
  <h2 class="display" id="contactTitle">Let's <span class="serif">make something</span></h2>
  <div><button class="email" id="copyEmail" aria-label="Copy email address">${esc(person.email)} <small id="copyState">Copy</small></button></div>
  <div class="row">
    <a class="btn-neon" href="mailto:${esc(person.email)}"><span>Let's talk</span><i class="chip">→</i></a>
    ${person.socials.map((s) => `<a class="btn-ghost" href="${esc(s.href)}" target="_blank" rel="noopener">${esc(s.label)} ↗</a>`).join('')}
  </div>
  <p class="avail">${esc(person.availability)}</p>`;
$('#copyEmail').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(person.email); $('#copyState').textContent = 'Copied'; } catch { $('#copyState').textContent = 'Select & copy'; }
  setTimeout(() => ($('#copyState').textContent = 'Copy'), 1800);
});
$('#foot').innerHTML = `<span>© ${new Date().getFullYear()} ${esc(person.first)} ${esc(person.last)}</span><span>Night City · built with Three.js</span><a class="link" href="#/" data-top>Back to the start ↑</a>`;
$('#foot [data-top]').addEventListener('click', (e) => { e.preventDefault(); scrollToVh(0, 2.4); });

// screen-reader / SEO copy
$('#content').innerHTML = `
  <h1>${esc(person.first)} ${esc(person.last)}</h1>
  <p>${esc(person.roles.join(', '))}.</p>
  <section><h2>Code</h2><ul>${projects.map((p) => `<li><a href="#/work/${p.slug}">${esc(p.name)}</a></li>`).join('')}</ul>
    <p>Technology skills: ${esc(skills.technology.join(', '))}.</p></section>
  <section><h2>Camera</h2><ul>${films.map((f) => `<li><a href="#/film/${f.id}">${esc(f.title)}</a></li>`).join('')}</ul>
    <p>Creative skills: ${esc(skills.creative.join(', '))}.</p></section>
  <section><h2>Together</h2><ul>${orgs.map((o) => `<li>${esc(o.org)}: ${esc(o.role)}</li>`).join('')}</ul>
    <p>Leadership and business skills: ${esc(skills.leadership.join(', '))}.</p></section>
  <section><h2>Contact</h2><p><a href="mailto:${esc(person.email)}">${esc(person.email)}</a></p></section>`;

// ---------------------------------------------------------------- UI helpers
const cursor = createCursor();
magnetic();
createSound($('#soundBtn'));
const setOn = (el, on) => {
  if (el.classList.contains('on') === on) return;
  el.classList.toggle('on', on);
  if (on) el.removeAttribute('inert'); else el.setAttribute('inert', '');
};
[pPanel, cPanel, dPanel, contact, $('#screenPanel')].forEach((el) => el.setAttribute('inert', ''));

// menu
const menu = $('#menu'), menuBtn = $('#menuBtn');
let thumbsDone = false;
function openMenu() {
  if (!thumbsDone) { buildThumbs(); thumbsDone = true; }
  menu.classList.add('open'); menu.setAttribute('aria-hidden', 'false'); menuBtn.setAttribute('aria-expanded', 'true');
  menu.querySelectorAll('.menu-card').forEach((c, i) => (c.style.transitionDelay = `${0.15 + i * 0.05}s`));
  menu.querySelector('.menu-card')?.focus({ preventScroll: true });
}
function closeMenu() {
  menu.classList.remove('open'); menu.setAttribute('aria-hidden', 'true'); menuBtn.setAttribute('aria-expanded', 'false');
}
menuBtn.addEventListener('click', () => (menu.classList.contains('open') ? closeMenu() : openMenu()));
addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeMenu(); closeFocus(); } });

// ---------------------------------------------------------------- pages
const pagesApi = createPages({
  reduced,
  onOpen: () => lenis.stop(),
  onClose: () => lenis.start(),
  coverFor: (i) => {
    const src = city.projectScreens[i].uniforms.map.value.image;
    const c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
    c.getContext('2d').drawImage(src, 0, 0); return c;
  },
});

// ---------------------------------------------------------------- state & frame
const st = { pos: new THREE.Vector3(), look: new THREE.Vector3(), f: 24, roll: 0, chase: 0 };
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
let camRoll = 0, camF = 24, first = true;
const carPos = new THREE.Vector3(), carPrev = new THREE.Vector3(), tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
let lastVh = 0, speedShown = 0, headOn = false, powered = reduced;
const clock = new THREE.Clock();
const startTime = performance.now();

// screen power-on cascade (S01)
function powerOn() {
  powered = true;
  const order = city.screens.map((s) => ({ s, d: s.center(tmp).distanceTo(carPos) })).sort((a, b) => a.d - b.d);
  order.forEach(({ s }, i) => {
    const delay = i < 26 ? i * 0.09 : 2.3 + Math.random() * 0.8;
    const u = s.uniforms;
    gsap.to(u.uPower, { value: 1, duration: 0.2, delay, ease: 'none' });
    gsap.timeline({ delay }).to(u.uBright, { value: 1.2, duration: 0.12, ease: 'power2.out' }).to(u.uBright, { value: 1, duration: 0.3 });
  });
}
if (reduced) city.screens.forEach((s) => { s.uniforms.uPower.value = 1; s.uniforms.uBright.value = 1; });

// focus: clicking a hero screen flies the camera into it and opens its panel
const focus = { active: false, k: { v: 0 }, pos: new THREE.Vector3(), look: new THREE.Vector3(), screen: null };
const sPanel = $('#screenPanel');
function openFocus(scr) {
  const info = scr.info;
  if (info.project !== undefined) return scrollToVh(rests[info.project]);
  if (info.id === 'CINEMA') return scrollToVh(490);
  focus.screen = scr; focus.active = true;
  const c = scr.center(tmp), n = scr.normal(tmp2);
  const dist = Math.max(scr.w, scr.h * camera.aspect) * 0.95;
  focus.look.copy(c);
  focus.pos.copy(c).addScaledVector(n, dist);
  focus.pos.y = Math.max(1, focus.pos.y - scr.h * 0.1);
  lenis.stop();
  gsap.to(focus.k, { v: 1, duration: reduced ? 0 : 1.3, ease: 'power2.inOut' });
  const ch = chapters.find((c2) => c2.id === info.chapter);
  sPanel.innerHTML = `<button class="close" aria-label="Close">×</button>
    <p class="proj-count">${esc(info.id)}</p><h2 class="display" id="screenPanelTitle">${esc(info.label)}</h2>
    <p>${esc(info.text || '')}</p>
    ${ch ? `<div class="row"><button class="btn-neon" data-ch="${ch.vh}"><span>Go to ${esc(ch.name)}</span><i class="chip">→</i></button></div>` : ''}`;
  sPanel.querySelector('.close').addEventListener('click', closeFocus);
  sPanel.querySelector('[data-ch]')?.addEventListener('click', (e) => { const v = +e.currentTarget.dataset.ch; closeFocus(); scrollToVh(v); });
  setTimeout(() => { setOn(sPanel, true); sPanel.querySelector('.close').focus({ preventScroll: true }); }, reduced ? 0 : 700);
}
function closeFocus() {
  if (!focus.active) return;
  setOn(sPanel, false);
  gsap.to(focus.k, { v: 0, duration: reduced ? 0 : 1.1, ease: 'power2.inOut', onComplete: () => { focus.active = false; lenis.start(); } });
}

// hover / click on 3D screens
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const interactive = city.screens.filter((s) => s.info);
const meshes = interactive.map((s) => s.mesh);
let hovered = null;
const cornerPx = [0, 1, 2, 3].map(() => ({ x: 0, y: 0 }));
const corners = [];
function project(v, out) { tmp.copy(v).project(camera); out.x = (tmp.x * 0.5 + 0.5) * innerWidth; out.y = (-tmp.y * 0.5 + 0.5) * innerHeight; return tmp.z < 1; }
function updateHover() {
  if (!cursor.active || cursor.overUI || pagesApi.open || focus.active || menu.classList.contains('open')) { setHover(null); return; }
  ndc.set((cursor.x / innerWidth) * 2 - 1, -(cursor.y / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hit = ray.intersectObjects(meshes, false)[0];
  const s = hit && hit.distance < 140 && hit.object.userData.screen.uniforms.uPower.value > 0.5 ? hit.object.userData.screen : null;
  setHover(s);
  if (s) { s.corners(corners); corners.forEach((c, i) => project(c, cornerPx[i])); cursor.setScreen(cornerPx, `${s.info.id} · ${s.info.label}`); }
}
function setHover(s) {
  if (hovered === s) return;
  if (hovered) gsap.to(hovered.uniforms.uHover, { value: 0, duration: 0.3 });
  hovered = s;
  if (s) gsap.to(s.uniforms.uHover, { value: 1, duration: 0.3 });
  else cursor.setScreen(null, null);
}
$('#gl').addEventListener('click', () => { if (hovered) openFocus(hovered); });

// keyboard hotspots
const hot = $('#hotspots');
const hotBtns = interactive.map((s) => {
  const b = document.createElement('button');
  b.textContent = `${s.info.id} · ${s.info.label}`;
  b.addEventListener('click', () => openFocus(s));
  hot.appendChild(b);
  return b;
});
const hp = { x: 0, y: 0 };
function updateHotspots() {
  interactive.forEach((s, i) => {
    const b = hotBtns[i];
    const front = project(s.center(tmp2), hp);
    const visible = front && hp.x > 0 && hp.x < innerWidth && hp.y > 0 && hp.y < innerHeight && s.center(tmp2).distanceTo(camera.position) < 90;
    if (visible) { b.style.left = hp.x + 'px'; b.style.top = hp.y + 'px'; b.tabIndex = 0; b.hidden = false; } else { b.hidden = true; }
  });
}

// ---------------------------------------------------------------- per-frame update
const hero = $('#hero'), speedEl = $('#speed'), speedVal = $('#speedVal'), stamp = $('#stamp'), foot = $('#foot');
const odoFill = $('#odoFill'), tickBtns = [...ticks.children], nav = $('#nav'), timecode = $('#timecode');
let navHidden = false, lastScrollVh = 0;

function applyScene(vh, dt, snap) {
  // car
  carPrev.copy(carPos);
  carAt(vh, carPos);
  car.group.position.copy(carPos);
  const a = carAt(Math.max(0, vh - 1), tmp), b = carAt(Math.min(900, vh + 1), tmp2);
  const dx = b.x - a.x, dz = b.z - a.z;
  const yaw = Math.abs(dz) + Math.abs(dx) > 0.02 ? Math.atan2(dx, Math.max(dz, 0.01)) : 0;
  car.group.rotation.y += (yaw - car.group.rotation.y) * (snap ? 1 : 0.15);
  car.group.rotation.z = THREE.MathUtils.clamp(-car.group.rotation.y * 0.35, -0.026, 0.026);
  if (!snap) car.spin(carPos.z - carPrev.z);

  // camera
  cameraAt(vh, carPos, st);
  const tau = st.chase ? 0.12 : 0.05;
  const k = snap || reduced ? 1 : 1 - Math.exp(-dt / tau);
  if (first || snap) { camPos.copy(st.pos); camLook.copy(st.look); camRoll = st.roll; camF = st.f; first = false; }
  camPos.lerp(st.pos, k); camLook.lerp(st.look, k);
  camRoll += (st.roll - camRoll) * k; camF += (st.f - camF) * k;
  const fk = focus.k.v;
  if (fk > 0) { tmp.copy(camPos).lerp(focus.pos, fk); tmp2.copy(camLook).lerp(focus.look, fk); applyCamera(camera, tmp, tmp2, camRoll * (1 - fk)); }
  else applyCamera(camera, camPos, camLook, camRoll);
  const ov = import.meta.env.DEV && window.__camOverride;
  if (ov) applyCamera(camera, tmp.fromArray(ov.pos), tmp2.fromArray(ov.look), 0);
  camera.setFocalLength(camF * (innerWidth < innerHeight ? 0.62 : 1)); // phones: wider (≈20 mm feel)

  // finale cascade: ripple outward from the car, then the screens dim one by one
  const R = range(vh, 692, 752) * 760;
  const dimP = range(vh, 842, 896);
  city.screens.forEach((s, i) => {
    s.uniforms.uFinale.value = clamp01((R - s.center(tmp).distanceTo(carPos)) / 14);
    s.uniforms.uDim.value = clamp01(dimP * 1.6 - ((i * 37) % 100) / 160);
  });
  world.sky.material.uniforms.uStars.value = range(vh, 845, 895);

  // headlights at 70 vh
  const wantHead = vh >= 70 && (powered || reduced);
  if (wantHead !== headOn) {
    headOn = wantHead;
    if (headOn && !snap && !reduced) {
      const o = { v: 0 };
      gsap.timeline({ onUpdate: () => car.setHeadlights(o.v) }).to(o, { v: 0.5, duration: 0.06, ease: 'steps(1)' }).to(o, { v: 0.1, duration: 0.06, ease: 'steps(1)' }).to(o, { v: 1, duration: 0.35, ease: 'power2.out' });
    } else car.setHeadlights(headOn ? 1 : 0);
  }
  car.state.hazards = vh > 596 && vh < 670;

  // lamp lights near the car
  const lamps = city.lamps.slice().sort((l1, l2) => Math.abs(l1.z - carPos.z) - Math.abs(l2.z - carPos.z));
  lampLights.forEach((l, i) => l.position.copy(lamps[i]));

  // diner booths + cinema marquee + lamps
  const tlP = range(vh, 572, 612);
  tlItems.forEach((li, i) => li.classList.toggle('on', tlP * tlItems.length > i + 0.05));
  city.booths.forEach((bl, i) => bl.material.color.set(tlP * city.booths.length > i + 0.05 ? 0xffc27a : 0x1a1008).multiplyScalar(tlP * city.booths.length > i + 0.05 ? 3 : 1));
}

function applyUI(vh, dt) {
  // hero: name lifts away at 1.4x scroll speed
  const heroOut = range(vh, 0, 40);
  hero.style.transform = `translateY(${-vh * 1.4 * vhPx / 100}px)`;
  hero.style.opacity = powered ? String(1 - heroOut) : '0';
  hero.toggleAttribute('inert', heroOut > 0.95);

  // speed readout follows car velocity
  const v = dt > 0 ? Math.abs(carPos.z - carPrev.z) / dt * 3.6 : 0;
  speedShown += (Math.min(v, 320) - speedShown) * 0.12;
  speedVal.textContent = String(Math.round(speedShown)).padStart(3, '0');
  speedEl.classList.toggle('on', vh > 104 && vh < 216);
  world.zoomBlur.uniforms.uAmount.value = reduced || lowPower ? 0 : Math.min(0.09, (speedShown / 320) * 0.12) * (vh > 104 && vh < 260 ? 1 : 0);

  // chapter stamp
  const sIn = range(vh, 236, 241), sOut = 1 - range(vh, 252, 257);
  stamp.style.opacity = String(Math.min(sIn, sOut));
  stamp.style.transform = `scale(${1.08 - 0.08 * sIn})`;

  // project panel
  let pi = -1;
  rests.slice(0, 4).forEach((r, i) => { if (Math.abs(vh - r) < 12) pi = i; });
  if (pi !== shownProject) {
    if (pi >= 0) { renderProject(pi); }
    shownProject = pi;
  }
  setOn(pPanel, pi >= 0);
  setOn(cPanel, vh > 468 && vh < 522);
  setOn(dPanel, vh > 566 && vh < 652);
  setOn(contact, vh > 772 && vh < 848);
  foot.classList.toggle('on', vh > 852);

  // odometer
  odoFill.style.transform = `scaleX(${vh / 900})`;
  let cur = 0; chapters.forEach((c, i) => { if (vh >= c.vh - 30) cur = i; });
  tickBtns.forEach((b, i) => { b.classList.toggle('on', i === cur); b.setAttribute('aria-current', i === cur ? 'step' : 'false'); });

  // nav hides on scroll down
  const d = vh - lastScrollVh;
  if (Math.abs(d) > 0.3) {
    const hide = d > 0 && vh > 6 && !menu.classList.contains('open');
    if (hide !== navHidden) { navHidden = hide; nav.classList.toggle('hide', hide); }
    lastScrollVh = vh;
  }

  // timecode
  const t = (performance.now() - startTime) / 1000;
  const f = Math.floor((t % 1) * 24), s = Math.floor(t) % 60, m = Math.floor(t / 60) % 60, h = Math.floor(t / 3600);
  timecode.textContent = [h, m, s, f].map((n) => String(n).padStart(2, '0')).join(':');
}

// video only plays while visible
function updateVideo(vh) {
  const want = !pagesApi.open && (vh < 245 || (vh > 405 && vh < 575));
  if (want && video.paused) video.play().catch(() => {});
  else if (!want && !video.paused) video.pause();
}

let marqueeI = 0;
setInterval(() => {
  const vh = scrollVh();
  if (vh < 400 || vh > 580) return;
  marqueeI = (marqueeI + 1) % skills.creative.length;
  const old = city.marqueeBoard.material.map;
  city.marqueeBoard.material.map = marqueeBoard(skills.creative[marqueeI]);
  old.dispose();
}, 2600);

let reflW = 0;
function frame(time) {
  lenis.raf(time);
  world.resize();
  if (innerWidth && innerWidth !== reflW) {
    reflW = innerWidth;
    const q = lowPower ? 0.35 : 0.6;
    city.reflector.getRenderTarget().setSize(Math.round(innerWidth * q), Math.round(innerHeight * q));
  }
  if (!vhPx) vhPx = innerHeight;
  const dt = Math.min(clock.getDelta(), 0.1);
  const t = clock.elapsedTime;
  const vh = effectiveVh(Math.max(0, Math.min(900, scrollVh())));
  if (!pagesApi.open) {
    applyScene(vh, dt, false);
    applyUI(vh, dt);
    city.update(t);
    car.tick(t);
    world.sky.material.uniforms.uTime.value = t;
    world.finish.uniforms.uTime.value = t;
    updateVideo(vh);
    if (!coarse) updateHover();
    updateHotspots();
    composer.render(dt);
  } else updateVideo(vh);
  lastVh = vh;
  requestAnimationFrame(frame);
}

// first frame at the correct state, then start
applyScene(effectiveVh(scrollVh()), 0, true);
requestAnimationFrame(frame);
if (location.hash.startsWith('#/work/') || location.hash.startsWith('#/film/')) pagesApi.go(location.hash);

introDone.then(() => {
  if (!reduced) powerOn();
  hero.style.transition = 'opacity .9s cubic-bezier(.16,1,.3,1)';
  setTimeout(() => (hero.style.transition = ''), 1000);
});

// ---------------------------------------------------------------- menu thumbnails, rendered from the live scene
function buildThumbs() {
  const holder = $('#menuCards');
  const c2 = document.createElement('canvas');
  const W = 480, H = Math.round(480 * (innerHeight / innerWidth) * 0.9) || 300;
  c2.width = W; c2.height = H;
  const g = c2.getContext('2d');
  const cur = scrollVh();
  const savedPowered = city.screens.map((s) => [s.uniforms.uPower.value, s.uniforms.uBright.value]);
  city.screens.forEach((s) => { s.uniforms.uPower.value = 1; s.uniforms.uBright.value = 1; });
  const wasHead = car.state.headlights;
  chapters.forEach((ch) => {
    const v = ch.vh === 160 ? 150 : ch.vh === 0 ? 20 : ch.vh;
    applyScene(v, 0, true);
    car.setHeadlights(v >= 70 ? 1 : 0);
    composer.render(0);
    g.drawImage(renderer.domElement, 0, 0, renderer.domElement.width, renderer.domElement.height, 0, 0, W, H);
    const btn = document.createElement('button');
    btn.className = 'menu-card';
    btn.innerHTML = `<img alt="" src="${c2.toDataURL('image/jpeg', 0.8)}"><div><span class="mono label">${esc(ch.num)}</span><span class="display">${esc(ch.name)}</span></div>`;
    btn.addEventListener('click', () => { closeMenu(); scrollToVh(ch.vh); });
    holder.appendChild(btn);
  });
  city.screens.forEach((s, i) => { s.uniforms.uPower.value = savedPowered[i][0]; s.uniforms.uBright.value = savedPowered[i][1]; });
  car.setHeadlights(wasHead);
  applyScene(effectiveVh(cur), 0, true);
}

// debug handle (dev only)
if (import.meta.env.DEV) window.__city = { world, city, car, lenis, scrollToVh };
