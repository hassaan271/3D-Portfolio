// Focus-bracket cursor. Default: 2 px dot inside four corner brackets 22 px apart.
// Over a control: brackets frame its rect. Over a 3D screen: brackets snap to its
// projected corners. Press: pinch in 4 px. Mouse and trackpad only.

export function createCursor() {
  const fine = window.matchMedia('(pointer: fine)').matches;
  const el = document.getElementById('cursor');
  const label = document.getElementById('cursorLabel');
  const dot = el.querySelector('.c-dot');
  const brs = [...el.querySelectorAll('.br')]; // tl, tr, bl, br
  const api = { x: innerWidth / 2, y: innerHeight / 2, active: fine, screen: null, setScreen() {}, overUI: false };
  if (!fine) return api;
  document.documentElement.classList.add('has-cursor');

  const cur = brs.map(() => ({ x: api.x, y: api.y }));
  let pressed = false;
  let target = null; // element under cursor
  let screenCorners = null;

  addEventListener('pointermove', (e) => {
    api.x = e.clientX; api.y = e.clientY;
    const t = e.target.closest('a, button, [data-cursor]');
    target = t && !t.closest('#hotspots') ? t : null;
    api.overUI = !!e.target.closest('a, button, .panel, .menu, .page, input, .contact');
  }, { passive: true });
  addEventListener('pointerdown', () => (pressed = true));
  addEventListener('pointerup', () => (pressed = false));
  document.addEventListener('mouseleave', () => (el.style.opacity = 0));
  document.addEventListener('mouseenter', () => (el.style.opacity = 1));

  api.setScreen = (corners, text) => {
    screenCorners = corners;
    el.classList.toggle('screen', !!corners);
    el.classList.toggle('labelled', !!text);
    if (text) label.textContent = text;
  };

  const pinch = () => (pressed ? 4 : 0);
  function frame() {
    const { x, y } = api;
    dot.style.transform = `translate(${x}px, ${y}px)`;
    label.style.left = x + 'px'; label.style.top = y + 'px';
    let goal;
    const p = pinch();
    if (target) {
      const r = target.getBoundingClientRect();
      const pad = 6 - p;
      goal = [{ x: r.left - pad, y: r.top - pad }, { x: r.right + pad, y: r.top - pad }, { x: r.left - pad, y: r.bottom + pad }, { x: r.right + pad, y: r.bottom + pad }];
    } else if (screenCorners) {
      goal = screenCorners.map((c, i) => ({ x: c.x + (i % 2 ? -p : p), y: c.y + (i < 2 ? p : -p) }));
    } else {
      const h = 11 - p;
      goal = [{ x: x - h, y: y - h }, { x: x + h, y: y - h }, { x: x - h, y: y + h }, { x: x + h, y: y + h }];
    }
    const k = target || screenCorners ? 0.22 : 0.45; // ~350 ms settle when framing
    brs.forEach((b, i) => {
      cur[i].x += (goal[i].x - cur[i].x) * k;
      cur[i].y += (goal[i].y - cur[i].y) * k;
      b.style.transform = `translate(${cur[i].x}px, ${cur[i].y}px)`;
    });
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  return api;
}

// Magnetic lean for neon buttons (up to 8 px toward the cursor).
export function magnetic(root = document) {
  if (!window.matchMedia('(pointer: fine)').matches) return;
  root.addEventListener('pointermove', (e) => {
    const b = e.target.closest('.btn-primary');
    if (!b) return;
    const r = b.getBoundingClientRect();
    const dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
    const dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
    b.style.setProperty('--mx', `${Math.max(-1, Math.min(1, dx)) * 8}px`);
    b.style.setProperty('--my', `${Math.max(-1, Math.min(1, dy)) * 5}px`);
  });
  root.addEventListener('pointerout', (e) => {
    const b = e.target.closest && e.target.closest('.btn-primary');
    if (b && !b.contains(e.relatedTarget)) { b.style.setProperty('--mx', '0px'); b.style.setProperty('--my', '0px'); }
  });
}
