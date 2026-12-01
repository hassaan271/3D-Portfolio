import gsap from 'gsap';
import { projects, films, STATUS_LABEL } from '../content.js';
import { cardCanvas, coverCanvas } from '../paint/posters.js';

// Hash routes: #/work (index of every project), #/work/<slug> and #/film/<id>. Headlight wipe between the city and a page.
// Back returns to the exact scroll point (the city never scrolls while a page is open).

export function createPages({ onOpen, onClose, reduced }) {
  const page = document.getElementById('page');
  const wipe = document.getElementById('wipe');
  const bars = wipe.querySelectorAll('i');
  let open = false;

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const todo = (what) => `<span class="todo">${what} — to be added</span>`;

  const meta = (p) => [p.status && STATUS_LABEL[p.status], p.kind, p.year].filter(Boolean);
  /** Page header: the project's own image when it has one, else its card's desert painting. */
  function cover(p) {
    if (p.cover) { const img = new Image(); img.src = p.cover; img.alt = ''; img.decoding = 'async'; return img; }
    return coverCanvas(p);
  }

  // the index: every project as a card, filterable when statuses are set; a new entry in
  // content.js shows up here (and on the road) with no other change
  function indexHTML() {
    const used = [...new Set(projects.map((p) => p.status).filter(Boolean))];
    return `
      <a class="btn-line back" href="#/">← Back to the drive</a>
      <header class="index-head">
        <p class="caps">01 · Code — the index</p>
        <h1 class="display">All <span class="serif">the</span> work <sup>${projects.length}</sup></h1>
        ${used.length > 1 ? `<div class="row filters" role="group" aria-label="Filter projects">
          <button class="btn-line on" data-f="">All</button>${used.map((st) => `<button class="btn-line" data-f="${esc(st)}">${esc(STATUS_LABEL[st] || st)}</button>`).join('')}
        </div>` : ''}
      </header>
      <ul class="work-grid">${projects.map((p, i) => `
        <li data-status="${esc(p.status || '')}"><a class="work-card" href="#/work/${esc(p.slug)}">
          <div class="work-cover" data-i="${i}"></div>
          <div class="work-meta"><span class="caps">${String(i + 1).padStart(2, '0')}${meta(p).length ? ' · ' + meta(p).map(esc).join(' · ') : ''}</span>
          <h2 class="display">${esc(p.name)}</h2>${p.summary ? `<p>${esc(p.summary)}</p>` : ''}</div>
        </a></li>`).join('')}
      </ul>`;
  }

  function projectHTML(p) {
    const next = projects[(projects.indexOf(p) + 1) % projects.length];
    const links = [p.live && `<a class="btn-primary" href="${esc(p.live)}" target="_blank" rel="noopener"><span>Live site</span></a>`,
      p.github && `<a class="btn-line" href="${esc(p.github)}" target="_blank" rel="noopener">GitHub ↗</a>`].filter(Boolean).join('');
    return `
      <a class="btn-line back" href="#/">← Back to the drive</a>
      <header class="page-hero"><div id="pageCover"></div><h1 class="display">${esc(p.name)}</h1>${meta(p).length ? `<p class="caps">${meta(p).map(esc).join(' · ')}</p>` : ''}</header>
      <div class="page-body">
        <div>
          <section><h3>Overview</h3>${p.summary ? `<p>${esc(p.summary)}</p>` : todo('Overview')}</section>
          <section><h3>Contribution</h3>${p.role ? `<p>${esc(p.role)}</p>` : todo('Role and contribution')}</section>
        </div>
        <div>
          <section><h3>Stack</h3>${p.stack.length ? `<div class="chips">${p.stack.map((s) => `<span>${esc(s)}</span>`).join('')}</div>` : todo('Stack')}</section>
          <section><h3>Screens</h3>${todo('Screenshots')}</section>
          <section><h3>Links</h3><div class="row">${links || todo('Links')}</div></section>
        </div>
      </div>
      <nav class="page-next">
        <a class="btn-line" href="#/work">All projects</a>
        <a class="next" href="#/work/${esc(next.slug)}"><span class="caps">Next project</span><span class="display">${esc(next.name)} →</span></a>
      </nav>`;
  }

  // Instagram's official embed page for a post or reel URL (works without downloading anything)
  function igEmbed(url) {
    const m = String(url).match(/instagram\.com\/(reel|p|tv)\/([\w-]+)/);
    return m ? `https://www.instagram.com/${m[1]}/${m[2]}/embed/` : null;
  }

  function filmHTML(f) {
    const ig = f.instagram && igEmbed(f.instagram);
    const player = ig
      ? `<div class="ig-frame"><iframe src="${esc(ig)}" title="${esc(f.title)} on Instagram" loading="lazy" allowfullscreen allow="autoplay; encrypted-media; picture-in-picture" scrolling="no"></iframe></div>
         <a class="btn-line ig-link" href="${esc(f.instagram)}" target="_blank" rel="noopener">Open on Instagram ↗</a>`
      : `<video src="${esc(f.src)}" controls playsinline autoplay muted loop></video>`;
    return `
      <a class="btn-line back" href="#/">← Back to the drive</a>
      <div class="film-page${ig ? ' is-ig' : ''}">
        ${player}
        <div class="marquee-strip"><h1 class="display">${esc(f.title)}</h1></div>
      </div>`;
  }

  function render(route) {
    const [, kind, id] = route.split('/');
    if (kind === 'work' && !id) {
      page.innerHTML = indexHTML();
      page.querySelectorAll('.work-cover').forEach((el) => el.appendChild(cardCanvas(projects[+el.dataset.i]))); // the same card as in the deck
      page.querySelectorAll('[data-f]').forEach((b) => b.addEventListener('click', () => {
        page.querySelectorAll('[data-f]').forEach((x) => x.classList.toggle('on', x === b));
        page.querySelectorAll('.work-grid li').forEach((li) => { li.hidden = !!b.dataset.f && li.dataset.status !== b.dataset.f; });
      }));
      return true;
    }
    if (kind === 'work') {
      const p = projects.find((x) => x.slug === id);
      if (!p) return false;
      page.innerHTML = projectHTML(p);
      page.querySelector('#pageCover').replaceWith(cover(p));
      return true;
    }
    if (kind === 'film') {
      const f = films.find((x) => x.id === id);
      if (!f) return false;
      page.innerHTML = filmHTML(f);
      return true;
    }
    return false;
  }

  function wipeIn() {
    if (reduced) return gsap.to(page, { opacity: 0, duration: 0.1 });
    return gsap.fromTo(bars, { scaleY: 0 }, { scaleY: 1, duration: 0.5, ease: 'power2.in' });
  }
  function wipeOut() {
    if (reduced) return gsap.fromTo(page, { opacity: 0 }, { opacity: 1, duration: 0.2 });
    return gsap.to(bars, { scaleY: 0, duration: 0.6, ease: 'expo.out' });
  }

  async function go(hash) {
    const route = hash.replace(/^#/, '');
    const want = route === '/work' || route.startsWith('/work/') || route.startsWith('/film/');
    if (want) {
      await wipeIn();
      if (!render(route)) { await wipeOut(); return; }
      page.classList.add('on'); page.setAttribute('aria-hidden', 'false'); page.scrollTop = 0;
      if (!open) { open = true; onOpen(); }
      await wipeOut();
      page.querySelector('.back')?.focus({ preventScroll: true });
    } else if (open) {
      await wipeIn();
      page.querySelectorAll('video').forEach((v) => v.pause());
      page.classList.remove('on'); page.setAttribute('aria-hidden', 'true'); page.innerHTML = '';
      open = false; onClose();
      await wipeOut();
    }
  }

  addEventListener('hashchange', () => go(location.hash));
  page.addEventListener('click', (e) => {
    const a = e.target.closest('a.back');
    if (a) { e.preventDefault(); location.hash = '#/'; }
  });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && open) location.hash = '#/'; });
  return { go, get open() { return open; } };
}
