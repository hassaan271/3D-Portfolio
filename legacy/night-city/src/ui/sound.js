// Ambient sound, synthesized: rain, distant traffic, faint neon hum. Off until the visitor turns it on.
export function createSound(button) {
  let ctx = null, master = null, on = false;

  function noiseBuffer(c, seconds = 2, brown = false) {
    const b = c.createBuffer(1, c.sampleRate * seconds, c.sampleRate);
    const d = b.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1;
      if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w;
    }
    return b;
  }

  function build() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
    // rain: band-passed white noise
    const rain = ctx.createBufferSource(); rain.buffer = noiseBuffer(ctx); rain.loop = true;
    const rf = ctx.createBiquadFilter(); rf.type = 'bandpass'; rf.frequency.value = 2600; rf.Q.value = 0.4;
    const rg = ctx.createGain(); rg.gain.value = 0.11;
    rain.connect(rf).connect(rg).connect(master); rain.start();
    // traffic: low brown noise with slow swell
    const tr = ctx.createBufferSource(); tr.buffer = noiseBuffer(ctx, 4, true); tr.loop = true;
    const tf = ctx.createBiquadFilter(); tf.type = 'lowpass'; tf.frequency.value = 260;
    const tg = ctx.createGain(); tg.gain.value = 0.5;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
    const lg = ctx.createGain(); lg.gain.value = 0.25; lfo.connect(lg).connect(tg.gain); lfo.start();
    tr.connect(tf).connect(tg).connect(master); tr.start();
    // neon hum: 50 Hz + harmonics, very quiet
    [50, 100, 150].forEach((f, i) => {
      const o = ctx.createOscillator(); o.frequency.value = f;
      const g = ctx.createGain(); g.gain.value = [0.012, 0.008, 0.004][i];
      o.connect(g).connect(master); o.start();
    });
  }

  button.addEventListener('click', () => {
    if (!ctx) build();
    on = !on;
    if (on) ctx.resume();
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.linearRampToValueAtTime(on ? 0.6 : 0, ctx.currentTime + 0.6);
    button.textContent = on ? 'Sound on' : 'Sound off';
    button.setAttribute('aria-pressed', String(on));
  });
}
