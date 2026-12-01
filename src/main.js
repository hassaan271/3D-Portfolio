import * as THREE from 'three';
import gsap from 'gsap';
import Lenis from 'lenis';
import { createPainter } from './paint/painter.js';
import { loadCarSource } from './paint/car.js';
import { buildChapters, loadFonts, TIMELINE, TRANSITIONS, RESTS } from './paint/chapters.js';
import { createCursor, magnetic } from './ui/cursor.js';
import { createSound } from './ui/sound.js';
import { createPages } from './ui/pages.js';
import { createInk } from './ui/ink.js';
import { person, projects, deckProjects, STATUS_LABEL, films, screenFilm, orgs, skills } from './content.js';

gsap.ticker.lagSmoothing(0);
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
scrollTo(0, 0);

// ---------------------------------------------------------------- flags
const $ = (s) => document.querySelector(s);
const params = new URLSearchParams(location.search);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = matchMedia('(pointer: coarse)').matches;
const lowPower = (navigator.deviceMemory && navigator.deviceMemory < 4) || navigator.connection?.saveData || (coarse && innerWidth < 900) || params.has('low');
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const range = (v, a, b) => clamp01((v - a) / (b - a));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const END = 1000;

// ---------------------------------------------------------------- renderer
const renderer = new THREE.WebGLRenderer({ canvas: $('#gl'), antialias: false, powerPreference: 'high-performance', stencil: false });
// adaptive resolution: start at MAX_PR and step down (never below 1) when frames run long
const MAX_PR = Math.min(devicePixelRatio, lowPower ? 1 : 1.75);
let pixelRatio = MAX_PR;
renderer.setPixelRatio(pixelRatio);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;
const painter = createPainter(renderer, { lowPower, paint: params.has('paint'), weave: !reduced });

// ---------------------------------------------------------------- loader
let progress = 0;
const manager = new THREE.LoadingManager();
manager.onProgress = (_, done, total) => (progress = Math.max(progress, done / total));
const ldRing = $('#ldRing');
let shown = 0;
const loadStart = performance.now();
(function tickLoader() {
  // ring fills with real loading progress, never faster than ~1.4 s (the reference holds about that long)
  const cap = Math.min(1, (performance.now() - loadStart) / 1400);
  shown += (Math.min(progress, cap) - shown) * 0.1;
  if (Math.min(progress, cap) >= 1 && shown > 0.995) shown = 1;
  ldRing.style.strokeDashoffset = String(188.5 * (1 - shown));
  if (!$('#intro').classList.contains('gone')) requestAnimationFrame(tickLoader);
})();

const tl = new THREE.TextureLoader(manager);
const tex = (p) => tl.loadAsync(p).then((t) => { t.colorSpace = THREE.SRGBColorSpace; return t; });
const optional = (p) => tex(p).catch(() => null);
const [A] = await Promise.all([
  (async () => {
    await loadFonts();
    const [p1, p2, p3, p5, ground, road, planet, moon, billboard, screen, diner, tent, clouds, ...plants] = await Promise.all([
      tex('/art/p1-arrival.jpg'), tex('/art/p2-code.jpg'), tex('/art/p3-camera.jpg'), tex('/art/p5-finale.jpg'),
      tex('/art/t1-ground.jpg'), tex('/art/t2-road.jpg'), tex('/art/c1-planet.webp'), tex('/art/c2-moon.webp'),
      tex('/art/c3-billboard.webp'), tex('/art/c4-screen.webp'), tex('/art/c5-diner.webp'), tex('/art/c6-tent.webp'), optional('/art/c8-clouds.webp'),
      ...[0, 1, 2, 3, 4].map((i) => tex(`/art/c7-plant-${i}.webp`)),
    ]);
    return { p1, p2, p3, p5, ground, road, planet, moon, billboard, screen, diner, tent, clouds, plants };
  })(),
  loadCarSource(manager),
]);
const chapters = buildChapters(A);
// each car reflects its own painted sky
const pmrem = new THREE.PMREMGenerator(renderer);
chapters.forEach((c) => { const s = new THREE.Scene(); s.add(c.backdrop.clone()); c.scene.environment = pmrem.fromScene(s, 0.03).texture; c.scene.environmentIntensity = 1.1; });
pmrem.dispose();
// warm every chapter while the loader is up: compile its shaders (each scene has its own light
// set, so the car's materials need a variant per chapter) and upload its textures. Without this
// the first scroll into chapters 2-5 stalled for a few frames while the GPU caught up.
await Promise.all(chapters.map((c) => (renderer.compileAsync ? renderer.compileAsync(c.scene, c.camera) : renderer.compile(c.scene, c.camera))));
progress = 1;

function resize() {
  const w = innerWidth, h = innerHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  painter.setSize(w, h);
  chapters.forEach((c) => c.resize());
}
let lastSize = '';

// ---------------------------------------------------------------- scroll
const lenis = new Lenis({ lerp: reduced ? 1 : 0.085, smoothWheel: !reduced, wheelMultiplier: 0.85, touchMultiplier: 1.4, syncTouch: true, syncTouchLerp: 0.08 });
let vhPx = innerHeight || 800;
addEventListener('resize', () => { if (Math.abs(innerHeight - vhPx) > 140 || innerWidth !== lastW) { vhPx = innerHeight; lastW = innerWidth; } });
let lastW = innerWidth;
const scrollVh = () => (lenis.scroll / vhPx) * 100;
const scrollToVh = (vh, duration = 1.8) => lenis.scrollTo((vh / 100) * vhPx, { duration: reduced ? 0 : duration, immediate: reduced, easing: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2) });

// no snap-to-rest: it made the billboard drive feel like single ticks; the camera now eases
// through each stop on its own

// reduced motion: cut between stills instead of flying the camera
const STILLS = [10, 330, 365, 400, 435, 590, 740, 905, 990];
let still = null;
function effectiveVh(v) {
  if (!reduced) return v;
  const s = STILLS.reduce((b, x) => (Math.abs(x - v) < Math.abs(b - v) ? x : b), STILLS[0]);
  still = s; return s;
}

// ---------------------------------------------------------------- DOM content
$('#heroRoles').textContent = person.roles.join(' · ');
const NAV = [
  { name: 'Home', vh: 0, num: '00' }, { name: 'Code', vh: 330, num: '01' }, { name: 'Camera', vh: 590, num: '02' },
  { name: 'Together', vh: 740, num: '03' }, { name: 'Contact', vh: 905, num: '04' },
];
const ticks = $('#ticks');
NAV.forEach((c) => {
  const b = document.createElement('button');
  b.style.left = `${(c.vh / END) * 100}%`;
  b.innerHTML = `<span>${c.num} ${c.name}</span>`;
  b.setAttribute('aria-label', `Go to ${c.name}`);
  b.addEventListener('click', () => scrollToVh(c.vh));
  ticks.appendChild(b);
});
const tickBtns = [...ticks.children];
document.querySelectorAll('[data-goto]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); goTo(+a.dataset.goto); }));

// captions: one short line per beat
const CAPTIONS = [
  [36, 70, person.first + ' ' + person.last + '.'], [80, 112, person.roles.join(' · ') + '.', 'right'],
  [122, 150, 'Code, camera, and the people in between.'], [160, 196, 'Every stretch of this road is one side of the work.', 'right'],
  [206, 244, 'First stop: the code.'], [446, 478, 'That was the code. The camera is next.', 'right'],
  [528, 566, 'Golden hour. The camera side of the work.'], [688, 722, 'Dusk. The people side.', 'right'],
  [850, 884, 'Night. Somewhere to stop and talk.'],
];
// narration for the "Let's talk" drive: the story of the trip to the conversation
const RIDE_CAPTIONS = [
  [0, 110, "Let's talk. It's a short drive from here."], [110, 236, 'Taking the scenic route, past the work.', 'right'],
  [300, 460, 'First, the projects. He deals them out like cards.'], [466, 560, 'Golden hour. The camera side of the work.', 'right'],
  [600, 690, 'Dusk falls on the way.'], [690, 790, 'A stop at the diner: the people he works with.', 'right'],
  [800, 880, 'Night now. The fire is already lit.'], [880, 1000, "We're here. Let's talk."],
];
const caption = $('#caption');
let capIdx = -1;

// project panel
const pPanel = $('#projectPanel');
let shownProject = -1;
function renderProject(i) {
  const p = deckProjects[i];
  const n = projects.indexOf(p) + 1;
  const meta = [p.status && STATUS_LABEL[p.status], p.kind, p.year].filter(Boolean);
  // only confirmed facts: an empty stack shows no chips (it used to show generic skills instead)
  pPanel.innerHTML = `
    <p class="caps kicker">01 · Code — Project ${String(n).padStart(2, '0')} / ${String(projects.length).padStart(2, '0')}</p>
    <h2 class="display" style="font-size:${Math.round(Math.min(70, 330 / (p.name.length * 0.44)))}px">${esc(p.name)}</h2>
    ${meta.length ? `<p class="caps" style="color:#8a5a44">${meta.map(esc).join(' · ')}</p>` : ''}
    ${p.summary ? `<p>${esc(p.summary)}</p>` : ''}
    ${p.role ? `<p class="caps" style="margin-top:8px;color:#8a5a44">${esc(p.role)}</p>` : ''}
    ${p.stack.length ? `<div class="chips">${p.stack.map((s) => `<span>${esc(s)}</span>`).join('')}</div>` : ''}
    <div class="row">
      <a class="btn-primary" href="#/work/${p.slug}"><span>Open project</span></a>
      ${p.live ? `<a class="btn-line" href="${esc(p.live)}" target="_blank" rel="noopener">Live ↗</a>` : ''}
      ${p.github ? `<a class="btn-line" href="${esc(p.github)}" target="_blank" rel="noopener">GitHub ↗</a>` : ''}
    </div>
    <a class="link all-work" href="#/work">All ${projects.length} projects →</a>`;
}

// cinema panel
const cPanel = $('#cinemaPanel');
cPanel.innerHTML = `
  <p class="caps kicker">02 · Camera</p>
  <h2 class="display">Now <span class="serif">showing</span></h2>
  <p>Commercials, brand films and reels.</p>
  <div class="row" id="filmCats">${films.map((f, i) => `<button class="btn-line${i ? '' : ' on'}" data-film="${i}">${esc(f.label)}</button>`).join('')}</div>
  <div class="chips">${skills.creative.map((s) => `<span>${esc(s)}</span>`).join('')}</div>
  <div class="row"><a class="btn-primary" id="watchBtn" href="#/film/${films[0].id}"><span>Watch</span></a></div>`;
cPanel.querySelectorAll('[data-film]').forEach((b) => b.addEventListener('click', () => {
  const i = +b.dataset.film;
  cPanel.querySelectorAll('[data-film]').forEach((x) => x.classList.toggle('on', x === b));
  $('#watchBtn').href = `#/film/${films[i].id}`;
}));

// together panel
const tPanel = $('#togetherPanel');
tPanel.innerHTML = `
  <p class="caps kicker">03 · Together</p>
  <h2 class="display">The <span class="serif">people</span> side</h2>
  <ul class="timeline">${orgs.map((o) => `<li><b>${esc(o.org)}</b><small>${esc(o.role)}</small></li>`).join('')}</ul>
  <div class="chips">${skills.leadership.map((s) => `<span>${esc(s)}</span>`).join('')}</div>`;
const tlItems = [...tPanel.querySelectorAll('.timeline li')];

// contact
const contact = $('#contact');
contact.innerHTML = `
  <p class="caps">04 · Contact</p>
  <h2 class="display" id="contactTitle">Let's make<span class="serif">something</span></h2>
  <div><button class="email" id="copyEmail" aria-label="Copy email address">${esc(person.email)} <small id="copyState">Copy</small></button></div>
  <div class="row">
    <a class="btn-primary" href="mailto:${esc(person.email)}"><span>Let's talk</span></a>
    ${person.socials.map((s) => `<a class="btn-line" href="${esc(s.href)}" target="_blank" rel="noopener">${esc(s.label)} ↗</a>`).join('')}
  </div>
  <p class="caps avail">${esc(person.availability)}</p>`;
$('#copyEmail').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(person.email); $('#copyState').textContent = 'Copied'; } catch { $('#copyState').textContent = 'Select to copy'; }
  setTimeout(() => ($('#copyState').textContent = 'Copy'), 1800);
});
$('#foot').innerHTML = `<span>© ${new Date().getFullYear()} ${esc(person.first)} ${esc(person.last)}</span><a class="link" href="#/" data-top>Back to the start ↑</a>`;
$('#foot [data-top]').addEventListener('click', (e) => { e.preventDefault(); goTo(0); });

$('#content').innerHTML = `
  <h2>${esc(person.first)} ${esc(person.last)}</h2><p>${esc(person.roles.join(', '))}.</p>
  <section><h2>Code</h2><ul>${projects.map((p) => `<li><a href="#/work/${p.slug}">${esc(p.name)}</a></li>`).join('')}</ul><p>Technology: ${esc(skills.technology.join(', '))}.</p></section>
  <section><h2>Camera</h2><ul>${films.map((f) => `<li><a href="#/film/${f.id}">${esc(f.title)}</a></li>`).join('')}</ul><p>Creative: ${esc(skills.creative.join(', '))}.</p></section>
  <section><h2>Together</h2><ul>${orgs.map((o) => `<li>${esc(o.org)}: ${esc(o.role)}</li>`).join('')}</ul><p>Leadership and business: ${esc(skills.leadership.join(', '))}.</p></section>
  <section><h2>Contact</h2><p><a href="mailto:${esc(person.email)}">${esc(person.email)}</a></p></section>`;

// ---------------------------------------------------------------- UI helpers
const ink = createInk();
const cursor = createCursor();
magnetic();
createSound($('#soundBtn'));
const setOn = (el, on) => {
  if (el.classList.contains('on') === on) return;
  el.classList.toggle('on', on);
  if (on) el.removeAttribute('inert'); else el.setAttribute('inert', '');
};
[pPanel, cPanel, tPanel, contact].forEach((el) => el.setAttribute('inert', ''));

// ---------------------------------------------------------------- menu (with chapter cards rendered from the scenes)
const menu = $('#menu'), menuBtn = $('#menuBtn');
$('#menuLinks').innerHTML = NAV.map((n) => `<a href="#/" data-v="${n.vh}">${n.name}</a>`).join('') + `<a href="#/work" data-index>All work <sup>${projects.length}</sup></a><a href="/cat.html" data-page>The cat</a>`;
$('#menuFoot').innerHTML = `<span>${esc(person.first)} ${esc(person.last)}</span><span>${person.socials.map((s) => `<a href="${esc(s.href)}" target="_blank" rel="noopener">${esc(s.label)}</a>`).join(' · ')}</span>`;
$('#menuLinks').querySelectorAll('a').forEach((a, i) => { a.style.transitionDelay = `${0.08 + i * 0.05}s`; a.addEventListener('click', async (e) => { e.preventDefault(); await closeMenu(); if (a.hasAttribute('data-page')) location.href = a.href; else if (a.hasAttribute('data-index')) location.hash = '#/work'; else goTo(+a.dataset.v, true); }); });
let cardsBuilt = false;
function buildCards() {
  const W = 480, H = 210;
  const c2 = document.createElement('canvas'); c2.width = W; c2.height = H;
  const cards = [{ i: 1, vh: 330, name: 'The Code' }, { i: 2, vh: 590, name: 'The Camera' }, { i: 3, vh: 740, name: 'Together' }];
  $('#menuCards').innerHTML = '';
  cards.forEach((c, k) => {
    const ch = chapters[c.i];
    ch.update(c.vh, clock.elapsedTime, 0.016, { x: 0, y: 0 });
    // crop the middle band of the frame
    painter.render(ch, null, 0, 0, 0);
    const src = renderer.domElement, sh = src.width * (H / W);
    c2.getContext('2d').drawImage(src, 0, (src.height - sh) / 2, src.width, sh, 0, 0, W, H);
    const b = document.createElement('button');
    b.className = 'menu-card'; b.style.transitionDelay = `${0.15 + k * 0.06}s`;
    b.innerHTML = `<img alt="" src="${c2.toDataURL('image/jpeg', 0.82)}"><div><span class="caps">Chapter ${k + 1}</span><span class="display">${c.name}</span></div>`;
    b.addEventListener('click', async () => { await closeMenu(); goTo(c.vh, true); });
    $('#menuCards').appendChild(b);
  });
}
// menu opens and closes through the red mosaic ink, as in the reference
const RED = [216, 67, 45];
let menuBusy = false;
async function openMenu() {
  if (menuBusy || menu.classList.contains('open')) return;
  menuBusy = true;
  if (!cardsBuilt) { buildCards(); cardsBuilt = true; }
  lenis.stop(); menuBtn.setAttribute('aria-expanded', 'true');
  if (!reduced) await ink.cover({ color: RED, duration: 0.6 });
  menu.classList.add('open'); menu.setAttribute('aria-hidden', 'false');
  if (!reduced) await ink.reveal({ color: RED, duration: 0.7 });
  $('#menuClose').focus({ preventScroll: true });
  menuBusy = false;
}
async function closeMenu() {
  if (menuBusy || !menu.classList.contains('open')) return;
  menuBusy = true;
  menuBtn.setAttribute('aria-expanded', 'false');
  if (!reduced) await ink.cover({ color: RED, duration: 0.6 });
  menu.classList.remove('open'); menu.setAttribute('aria-hidden', 'true');
  lenis.start();
  if (!reduced) await ink.reveal({ color: RED, duration: 0.7 });
  menuBusy = false;
}
menuBtn.addEventListener('click', () => (menu.classList.contains('open') ? closeMenu() : openMenu()));
$('#menuClose').addEventListener('click', closeMenu);
addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });

// jump between distant chapters with the pixel glitch; nearby moves just scroll
const jump = { active: false, p: { v: 0 }, from: 0, to: 0, toVh: 0 };
function chapterAt(vh) { let i = 0; TIMELINE.forEach((c, k) => { if (vh >= c.start - 20) i = k; }); return i; }
function goTo(vh, glitch = false) {
  const from = chapterAt(scrollVh()), to = chapterAt(vh);
  if (reduced || !glitch || Math.abs(from - to) < 1) return scrollToVh(vh, Math.abs(from - to) > 1 ? 2.6 : 1.8);
  Object.assign(jump, { active: true, from, to, toVh: vh });
  jump.p.v = 0;
  gsap.to(jump.p, { v: 1, duration: 1.6, ease: 'sine.inOut', onUpdate: () => {
    if (jump.p.v > 0.5 && Math.abs(scrollVh() - vh) > 1) lenis.scrollTo((vh / 100) * vhPx, { immediate: true });
  }, onComplete: () => (jump.active = false) });
}

// ---------------------------------------------------------------- "Let's talk": the drive
// Clicking Let's talk drives the visitor through the whole site to the night contact scene.
// It moves the real scroll position, so it is exactly the scroll animation, played as a film:
// eased legs that slow into each stop (projects, drive-in, diner), a short hold, then onward.
// Skip (or Esc) cuts straight to the contact scene; scrolling or a key takes control back.
const ride = { active: false, tl: null, target: 905 };
const rideUi = $('#rideUi');
// one continuous move: speed dips smoothly near each stop (never to zero), so it reads as a
// single camera take rather than stop-and-go legs. About 16 s from the top, less from further down.
const SLOW = RESTS.filter((r) => r < 900); // every card in the deck, the drive-in, the diner
function rideProfile(from, to) {
  const N = 600, vs = new Float32Array(N + 1), ts = new Float32Array(N + 1);
  let t = 0;
  for (let i = 0; i <= N; i++) {
    const v = from + ((to - from) * i) / N;
    let speed = 1;
    for (const stop of SLOW) speed -= 0.5 * Math.exp(-(((v - stop) / 12) ** 2));
    speed = Math.max(0.38, speed);
    if (i > 0) t += (to - from) / N / speed;
    vs[i] = v; ts[i] = t;
  }
  for (let i = 0; i <= N; i++) ts[i] /= t;
  return (u) => { // time fraction -> scroll position
    let lo = 0, hi = N;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ts[m] < u) lo = m; else hi = m; }
    const k = (u - ts[lo]) / Math.max(1e-6, ts[hi] - ts[lo]);
    return vs[lo] + (vs[hi] - vs[lo]) * k;
  };
}
function startRide(target = 905) {
  if (ride.active) return;
  const from = scrollVh();
  if (reduced || from >= target - 2) return goTo(target, true);
  closeMenu();
  ride.active = true; ride.target = target;
  rideUi.classList.add('on');
  lenis.stop();
  const map = rideProfile(from, target);
  const st = { u: 0 };
  const duration = Math.max(3, 16 * ((target - from) / 905));
  ride.tl = gsap.to(st, {
    u: 1, duration, ease: 'sine.inOut',
    onUpdate: () => lenis.scrollTo((map(st.u) / 100) * vhPx, { immediate: true, force: true }),
    onComplete: () => endRide(false),
  });
}
function endRide(skip) {
  if (!ride.active) return;
  ride.active = false;
  if (ride.tl) ride.tl.kill();
  rideUi.classList.remove('on');
  lenis.start();
  if (skip) goTo(ride.target, true);
}
$('#rideSkip').addEventListener('click', () => endRide(true));
// visitor takes the wheel: any manual scroll or key ends the drive where it is
['wheel', 'touchstart'].forEach((ev) => addEventListener(ev, (e) => { if (ride.active && !e.target.closest('#rideUi')) endRide(false); }, { passive: true }));
addEventListener('keydown', (e) => {
  if (!ride.active) return;
  if (e.key === 'Escape') endRide(true);
  else if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', ' ', 'Home', 'End'].includes(e.key)) endRide(false);
});
document.querySelectorAll('[data-ride]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); startRide(+a.dataset.ride); }));

// ---------------------------------------------------------------- pages
const pagesApi = createPages({
  reduced,
  onOpen: () => lenis.stop(),
  onClose: () => lenis.start(),

});

// ---------------------------------------------------------------- hover: things in the scene that open a page
// chapter 1: cards in the deck open their project; chapter 2: the drive-in screen opens the reel
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
const targets = { 1: chapters[1].cards, 2: chapters[2].screen && screenFilm ? [chapters[2].screen] : [] };
function linkOf(o) {
  if (o === chapters[2].screen) return { label: 'Watch the reel', href: `#/film/${screenFilm.id}` };
  const p = o.userData.project;
  return { label: `Open ${p.name}`, href: `#/work/${p.slug}` };
}
let hovered = null;
function updateHover(activeIdx) {
  let hit = null;
  if (cursor.active && !cursor.overUI && targets[activeIdx]?.length && !jump.active) {
    ndc.set((cursor.x / innerWidth) * 2 - 1, -(cursor.y / innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, chapters[activeIdx].camera);
    const h = ray.intersectObjects(targets[activeIdx], false)[0];
    if (h) hit = linkOf(h.object);
  }
  if (hit?.href !== hovered?.href) {
    hovered = hit;
    cursor.setScreen(null, hit ? hit.label : null);
    document.documentElement.style.cursor = hit ? 'pointer' : '';
  }
}
$('#gl').addEventListener('click', () => { if (hovered) location.hash = hovered.href; });

// ---------------------------------------------------------------- frame
const clock = new THREE.Clock();
const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
addEventListener('pointermove', (e) => { mouse.tx = (e.clientX / innerWidth) * 2 - 1; mouse.ty = (e.clientY / innerHeight) * 2 - 1; }, { passive: true });
// the nav cat watches the cursor wherever it goes
const catPupils = [...document.querySelectorAll('.cat-pupil')], catBtn = $('.cat-btn');
addEventListener('pointermove', (e) => {
  const r = catBtn.getBoundingClientRect(), dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2), d = Math.hypot(dx, dy) || 1, m = Math.min(1, d / 200);
  catPupils.forEach((p) => p.setAttribute('transform', `translate(${(dx / d) * m * 1.7} ${(dy / d) * m * 1.5})`));
}, { passive: true });
addEventListener('deviceorientation', (e) => { if (e.gamma != null) { mouse.tx = THREE.MathUtils.clamp(e.gamma / 30, -1, 1); mouse.ty = THREE.MathUtils.clamp((e.beta - 45) / 40, -1, 1); } });
const heroMeta = $('#heroMeta'), sliceTitle = $('#sliceTitle'), nav = $('#nav'), progressFill = $('#progressFill'), foot = $('#foot');
let lastVh = 0, navHidden = false, started = false;

const ss = (x, a, b) => { const k = clamp01((x - a) / (b - a)); return k * k * (3 - 2 * k); };

function pick(vh) {
  for (let i = 0; i < TIMELINE.length; i++) {
    const c = TIMELINE[i];
    if (vh > c.end) continue;
    if (i === 0 || vh >= c.start) return { a: i, b: null, p: 0, type: 0 };
    const prev = TIMELINE[i - 1]; // between two chapters: blend them
    return { a: i - 1, b: i, p: (vh - prev.end) / (c.start - prev.end), type: TRANSITIONS[i - 1].type, title: TRANSITIONS[i - 1].title };
  }
  return { a: TIMELINE.length - 1, b: null, p: 0, type: 0 };
}

// frame budget: if frames average over ~22 ms for a second, drop the pixel ratio a step; if they
// stay under ~12 ms for a few seconds, step back up. Ignored while the tab is hidden.
const perf = { acc: 0, n: 0, good: 0 };
function adaptResolution(dt) {
  if (document.hidden || dt <= 0 || dt >= 0.1) return;
  perf.acc += dt; perf.n++;
  if (perf.acc < 1) return;
  const avg = perf.acc / perf.n; perf.acc = 0; perf.n = 0;
  let next = pixelRatio;
  if (avg > 0.022 && pixelRatio > 1) { next = Math.max(1, pixelRatio - 0.25); perf.good = 0; }
  else if (avg < 0.012) { if (++perf.good >= 4 && pixelRatio < MAX_PR) { next = Math.min(MAX_PR, pixelRatio + 0.25); perf.good = 0; } }
  else perf.good = 0;
  if (next !== pixelRatio) { pixelRatio = next; renderer.setPixelRatio(pixelRatio); resize(); }
}

function frame(time) {
  lenis.raf(time);
  const size = `${innerWidth}x${innerHeight}`;
  if (size !== lastSize) { lastSize = size; resize(); }
  const dt = Math.min(clock.getDelta(), 0.1), t = clock.elapsedTime;
  adaptResolution(dt);
  mouse.x += (mouse.tx - mouse.x) * Math.min(1, dt * 4); mouse.y += (mouse.ty - mouse.y) * Math.min(1, dt * 4);
  const vh = effectiveVh(Math.max(0, Math.min(END, scrollVh())));
  let s = pick(vh);
  if (jump.active) s = { a: jump.from, b: jump.to, p: jump.p.v, type: 0 };
  if (!pagesApi.open) {
    const A0 = chapters[s.a], B0 = s.b !== null ? chapters[s.b] : null;
    A0.update(jump.active ? TIMELINE[jump.from].start + 20 : vh, t, dt, mouse);
    if (B0) B0.update(jump.active ? jump.toVh : vh, t, dt, mouse);
    painter.render(A0, B0, s.p, s.type, t);
    // chapters off screen get no update: let them stop anything running (the screen's video)
    chapters.forEach((c) => { if (c !== A0 && c !== B0) c.sleep?.(t); });
    updateUI(vh, s, dt);
    updateHover(s.b === null ? s.a : -1);
  } else chapters.forEach((c) => c.sleep?.(t)); // a page covers the scene: stop the screen's video
  lastVh = vh;
  requestAnimationFrame(frame);
}

function updateUI(vh, s) {
  const intro = !started;
  heroMeta.classList.toggle('off', intro || vh > 18);
  // caption
  const list = ride.active ? RIDE_CAPTIONS : CAPTIONS;
  let ci = -1; list.forEach((c, i) => { if (vh >= c[0] && vh <= c[1]) ci = i; });
  const key = ci < 0 ? -1 : (ride.active ? 'r' : 'c') + ci;
  if (key !== capIdx) {
    capIdx = key;
    caption.classList.remove('on');
    if (ci >= 0) setTimeout(() => { if (capIdx !== key) return; caption.textContent = list[ci][2]; caption.classList.toggle('right', list[ci][3] === 'right'); caption.classList.add('on'); }, 220);
  }
  // diagonal slice title rides the paper band
  if (s.type === 1 && s.b !== null && !jump.active) {
    // the chapter title surfaces in the thick of the cloud bank and drifts with it
    sliceTitle.textContent = s.title || '';
    const k = ss(s.p, 0.3, 0.46) * (1 - ss(s.p, 0.54, 0.7));
    sliceTitle.style.opacity = String(k);
    sliceTitle.style.transform = `translateX(${(0.5 - s.p) * 12}vw) scale(${0.96 + 0.04 * k})`;
  } else sliceTitle.style.opacity = '0';
  // panels
  const pi = chapters[1].activeProject(vh); // the card held in front of the deck
  if (pi !== shownProject && pi >= 0) renderProject(pi);
  shownProject = pi;
  const quiet = jump.active;
  setOn(pPanel, pi >= 0 && !quiet);
  setOn(cPanel, vh > 568 && vh < 612 && !quiet);
  setOn(tPanel, vh > 712 && vh < 768 && !quiet);
  const tlP = range(vh, 712, 742);
  tlItems.forEach((li, i) => li.classList.toggle('on', tlP * tlItems.length > i + 0.05));
  setOn(contact, vh > 884 && vh < 955 && !quiet);
  foot.classList.toggle('on', vh > 965);
  // progress
  progressFill.style.transform = `scaleX(${vh / END})`;
  let cur = 0; NAV.forEach((n, i) => { if (vh >= n.vh - 40) cur = i; });
  tickBtns.forEach((b, i) => { b.classList.toggle('on', i === cur); b.setAttribute('aria-current', i === cur ? 'step' : 'false'); });
  // nav hides while scrolling down
  const d = vh - lastVh;
  if (Math.abs(d) > 0.2) { const hide = d > 0 && vh > 10 && !menu.classList.contains('open'); if (hide !== navHidden) { navHidden = hide; nav.classList.toggle('hide', hide); } }
}

// first frame, then the reveal
resize();
requestAnimationFrame(frame);
if (location.hash.startsWith('#/work') || location.hash.startsWith('#/film/')) pagesApi.go(location.hash);

const introEl = $('#intro');
if (reduced || params.has('skip')) { introEl.classList.add('gone'); started = true; }
else {
  // reference opening: emblem shrinks away, then the dark breaks up in mosaic blocks from the
  // top-right (a giant emblem lingers a beat longer) while the camera glides into the hero shot
  await new Promise((r) => { const w = () => (shown >= 1 ? r() : requestAnimationFrame(w)); w(); });
  chapters[0].introK = 1;
  // the emblem holds a beat once the ring is full, then zooms out slowly and smoothly; it only
  // starts fading partway through, so the zoom itself is clearly seen (it used to last 0.32 s)
  const out = gsap.timeline({ delay: 0.4 });
  out.to('#ldMark', { scale: 0.28, duration: 1.3, ease: 'power2.inOut' });
  out.to('#ldMark', { opacity: 0, duration: 0.6, ease: 'power1.in' }, 0.75);
  await out;
  ink.fill([23, 22, 21]);
  introEl.classList.add('gone');
  gsap.to(chapters[0], { introK: 0, duration: 3.0, ease: 'expo.out' });
  await ink.reveal({ color: [23, 22, 21], duration: 1.4, emblem: true });
  started = true;
}

if (import.meta.env.DEV) window.__app = { chapters, lenis, scrollToVh, painter, renderer };
