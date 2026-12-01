// Ambient sound, synthesized: desert wind, a far-off engine rumble, the odd gust. Off until the visitor turns it on.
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
    // wind: band-passed noise with slow gusts
    const rain = ctx.createBufferSource(); rain.buffer = noiseBuffer(ctx); rain.loop = true;
    const rf = ctx.createBiquadFilter(); rf.type = 'bandpass'; rf.frequency.value = 520; rf.Q.value = 0.7;
    const rg = ctx.createGain(); rg.gain.value = 0.16;
    const gust = ctx.createOscillator(); gust.frequency.value = 0.11; const gg = ctx.createGain(); gg.gain.value = 0.1; gust.connect(gg).connect(rg.gain); gust.start();
    const sweep = ctx.createOscillator(); sweep.frequency.value = 0.05; const sg = ctx.createGain(); sg.gain.value = 220; sweep.connect(sg).connect(rf.frequency); sweep.start();
    rain.connect(rf).connect(rg).connect(master); rain.start();
    // distant engine rumble: low brown noise with a slow swell
    const tr = ctx.createBufferSource(); tr.buffer = noiseBuffer(ctx, 4, true); tr.loop = true;
    const tf = ctx.createBiquadFilter(); tf.type = 'lowpass'; tf.frequency.value = 260;
    const tg = ctx.createGain(); tg.gain.value = 0.5;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
    const lg = ctx.createGain(); lg.gain.value = 0.25; lfo.connect(lg).connect(tg.gain); lfo.start();
    tr.connect(tf).connect(tg).connect(master); tr.start();
    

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
