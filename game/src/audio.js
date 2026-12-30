// Button & Broom — every sound synthesised with WebAudio, no files.
// Granite rumble while a stone slides, a woody clack on contact, broom
// swishes while sweeping, and a small chime when an end is scored.

let ctx = null, master = null, muted = false;
let rumbleGain = null, rumbleFilter = null;

export function ensureAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.8;
    master.connect(ctx.destination);
    // Looping filtered noise = stone rumble; gain follows stone speed.
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { // brownish noise, like granite on ice
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.2;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    rumbleFilter = ctx.createBiquadFilter();
    rumbleFilter.type = 'lowpass'; rumbleFilter.frequency.value = 420;
    rumbleGain = ctx.createGain(); rumbleGain.gain.value = 0;
    src.connect(rumbleFilter).connect(rumbleGain).connect(master);
    src.start();
  } catch { ctx = null; }
}

export function setMuted(m) {
  muted = m;
  if (master) master.gain.value = m ? 0 : 0.8;
}
export function isMuted() { return muted; }

// Call each frame with the fastest stone's speed (px/s) and sweep 0..1.
export function updateSlide(speed, sweep) {
  if (!ctx || !rumbleGain) return;
  const g = Math.min(0.5, speed / 900) * (speed > 8 ? 1 : 0);
  rumbleGain.gain.setTargetAtTime(g, ctx.currentTime, 0.08);
  rumbleFilter.frequency.setTargetAtTime(300 + speed * 0.9 + sweep * 500, ctx.currentTime, 0.08);
}

export function clack(force) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator(), g = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(190 + Math.min(300, force), t);
  osc.frequency.exponentialRampToValueAtTime(90, t + 0.09);
  g.gain.setValueAtTime(Math.min(0.7, 0.12 + force / 420), t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
  osc.connect(g).connect(master);
  osc.start(t); osc.stop(t + 0.16);
}

export function swish() {
  if (!ctx) return;
  const t = ctx.currentTime;
  const len = ctx.sampleRate * 0.18;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource(); src.buffer = buf;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2400; f.Q.value = 0.8;
  const g = ctx.createGain(); g.gain.value = 0.16;
  src.connect(f).connect(g).connect(master);
  src.start(t);
}

export function chime(good) {
  if (!ctx) return;
  const notes = good ? [523.25, 659.25, 783.99] : [392, 329.63, 261.63];
  notes.forEach((fq, i) => {
    const t = ctx.currentTime + i * 0.13;
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = 'sine'; osc.frequency.value = fq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.22, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    osc.connect(g).connect(master);
    osc.start(t); osc.stop(t + 0.55);
  });
}

export function release() {
  if (!ctx) return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator(), g = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(220, t);
  osc.frequency.exponentialRampToValueAtTime(330, t + 0.12);
  g.gain.setValueAtTime(0.12, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
  osc.connect(g).connect(master);
  osc.start(t); osc.stop(t + 0.2);
}
