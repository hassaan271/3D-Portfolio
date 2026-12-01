import gsap from 'gsap';

// S00 Ignition — 2.6 s, counter tied to real loading (minimum 1.2 s).
export function runIntro({ getProgress, word = 'HASSAAN' }) {
  const el = document.getElementById('intro');
  const nameEl = document.getElementById('introName');
  const count = document.getElementById('introCount');
  const needle = document.getElementById('tachNeedle');
  const ticksG = document.getElementById('tachTicks');
  const lamps = el.querySelectorAll('.lamp');
  const beam = document.getElementById('beam');

  // letters + ticks
  const letters = [...word].map((ch) => { const s = document.createElement('span'); s.textContent = ch; nameEl.appendChild(s); return s; });
  const ticks = letters.map((_, i) => {
    const a = Math.PI + (Math.PI * (i + 0.5)) / letters.length;
    const x1 = 200 + Math.cos(a) * 150, y1 = 200 + Math.sin(a) * 150;
    const x2 = 200 + Math.cos(a) * 136, y2 = 200 + Math.sin(a) * 136;
    const l = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    l.setAttribute('x1', x1); l.setAttribute('y1', y1); l.setAttribute('x2', x2); l.setAttribute('y2', y2);
    l.setAttribute('class', 'tick'); ticksG.appendChild(l);
    return l;
  });

  return new Promise((resolve) => {
    const shown = { v: 0 };
    const start = performance.now();
    const tl = gsap.timeline();
    letters.forEach((s, i) => {
      tl.to(s, { scale: 1.15, duration: 0.14, ease: 'back.out(2.4)', onStart: () => ticks[i].classList.add('on') }, 0.4 + i * 0.07)
        .to(s, { scale: 1, duration: 0.12, ease: 'power2.out' }, 0.54 + i * 0.07);
    });

    // counter follows loading, never faster than 1.2 s overall
    const tickCounter = () => {
      const t = (performance.now() - start) / 1000;
      const target = Math.min(getProgress(), t / 1.2) * 100;
      shown.v += (target - shown.v) * 0.25;
      if (target >= 100 && shown.v > 99.5) shown.v = 100;
      const v = Math.round(shown.v);
      count.textContent = String(v).padStart(3, '0');
      needle.style.transform = `rotate(${-90 + v * 1.8}deg)`;
      if (v >= 100 && t >= 1.4) return ignite();
      requestAnimationFrame(tickCounter);
    };
    requestAnimationFrame(tickCounter);

    function ignite() {
      const t2 = gsap.timeline({ onComplete: () => { el.classList.add('gone'); resolve(); } });
      t2.to(lamps, { opacity: 0.3, duration: 0.08 })
        .to(lamps, { opacity: 1, scale: 1.25, duration: 0.12, ease: 'steps(2)' })
        .to([nameEl, '#tach', count], { opacity: 0, duration: 0.2 }, '<')
        .set(beam, { opacity: 1 })
        .to(lamps, { scaleX: 6, scaleY: 0.25, opacity: 0, duration: 0.4, ease: 'power2.in' })
        .to(beam, { width: '120vw', duration: 0.35, ease: 'expo.out' }, '<0.1')
        .to(beam, { height: '120vh', duration: 0.45, ease: 'expo.inOut' })
        .to(el, { backgroundColor: 'rgba(0,0,0,0)', duration: 0.01 }, '<0.2')
        .to(beam, { opacity: 0, duration: 0.25, ease: 'power2.out' })
        .to(el, { opacity: 0, duration: 0.2 }, '<');
    }
  });
}
