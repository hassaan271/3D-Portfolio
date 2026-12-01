import gsap from 'gsap';
import { projects, films } from '../content.js';

// Hash routes: #/work/<slug> and #/film/<id>. Headlight wipe between the city and a page.
// Back returns to the exact scroll point (the city never scrolls while a page is open).

export function createPages({ onOpen, onClose, reduced, coverFor }) {
  const page = document.getElementById('page');
  const wipe = document.getElementById('wipe');
  const bars = wipe.querySelectorAll('i');
  let open = false;

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const todo = (what) => `<span class="todo">${what} — to be added</span>`;

  function projectHTML(p) {
    const links = [p.live && `<a class="btn-neon" href="${esc(p.live)}" target="_blank" rel="noopener"><span>Live site ↗</span><i class="chip">→</i></a>`,
      p.github && `<a class="btn-ghost" href="${esc(p.github)}" target="_blank" rel="noopener">GitHub ↗</a>`].filter(Boolean).join('');
    return `
      <a class="btn-ghost back" href="#/">← Back to the city</a>
      <header class="page-hero"><div id="pageCover"></div><h1 class="display">${esc(p.name)}</h1></header>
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
      </div>`;
  }

  function filmHTML(f) {
    return `
      <a class="btn-ghost back" href="#/">← Back to the city</a>
      <div class="film-page">
        <video src="${esc(f.src)}" controls playsinline autoplay muted loop></video>
        <div class="marquee-strip"><h1 class="display">${esc(f.title)}</h1></div>
      </div>`;
  }

  function render(route) {
    const [, kind, id] = route.split('/');
    if (kind === 'work') {
      const i = projects.findIndex((p) => p.slug === id);
      if (i < 0) return false;
      page.innerHTML = projectHTML(projects[i]);
      const cover = coverFor(i);
      if (cover) { const c = page.querySelector('#pageCover'); c.replaceWith(cover); }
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
    const want = route.startsWith('/work/') || route.startsWith('/film/');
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
