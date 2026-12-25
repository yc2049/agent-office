// Little sound effects, made on the spot by the browser (no audio files). Quiet on purpose.
// Browsers only allow sound after the first click or key press, so before that nothing plays.

const KEY = 'agentOffice2.muted';

export class Sounds {
  constructor() {
    this.muted = localStorage.getItem(KEY) === '1';
    this.ctx = null;
    this.last = new Map();
    this.played = []; // names, newest last (for the tests)
    const wake = () => { this.touched = true; };
    addEventListener('pointerdown', wake, { once: true, capture: true });
    addEventListener('keydown', wake, { once: true, capture: true });
  }

  get allowed() { return navigator.userActivation ? navigator.userActivation.hasBeenActive : !!this.touched; }

  setMuted(m) {
    this.muted = m;
    localStorage.setItem(KEY, m ? '1' : '0');
    if (this.out) this.out.gain.setTargetAtTime(m ? 0 : LOUD, this.ctx.currentTime, 0.01); // also cuts a sound that is playing
  }

  // gap: least time between two of the same, so ten agents at once don't make a din
  play(name, gap = 0.05) {
    if (this.muted || !this.allowed || document.hidden) return;
    const now = performance.now() / 1000;
    if (now - (this.last.get(name) ?? -1e9) < gap) return;
    this.last.set(name, now);
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.out = this.ctx.createGain();
      this.out.gain.value = LOUD;
      const soft = this.ctx.createDynamicsCompressor();
      this.out.connect(soft).connect(this.ctx.destination);
      const n = this.ctx.sampleRate;
      this.noiseBuf = this.ctx.createBuffer(1, n, n);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    }
    clearTimeout(this.rest);
    this.rest = setTimeout(() => this.ctx.suspend(), 4000); // costs nothing while it's quiet
    this.played.push(name);
    if (this.played.length > 50) this.played.shift();
    // one the browser held back is dropped, not played late together with others
    this.ctx.resume().then(() => { if (!this.muted && performance.now() / 1000 - now < 0.6) SOUNDS[name](this, this.ctx.currentTime + 0.005); }, () => {});
  }

  // one note: from → to Hz over `len` seconds
  tone(t, { from, to = from, len = 0.15, type = 'sine', vol = 0.3, attack = 0.005 }) {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    if (to !== from) o.frequency.exponentialRampToValueAtTime(to, t + len);
    this.shape(g, t, vol, attack, len);
    o.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + len + 0.05);
    return o;
  }

  // a puff of filtered noise
  hiss(t, { freq = 2000, to = freq, len = 0.1, vol = 0.2, q = 1, type = 'bandpass', attack = 0.003 }) {
    const s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    s.buffer = this.noiseBuf;
    s.loop = true;
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    if (to !== freq) f.frequency.exponentialRampToValueAtTime(to, t + len);
    this.shape(g, t, vol, attack, len);
    s.connect(f).connect(g).connect(this.out);
    s.start(t, Math.random() * 0.5);
    s.stop(t + len + 0.05);
  }

  shape(g, t, vol, attack, len) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  }
}

const LOUD = 0.8;
const notes = (s, t, list, step, opt) => list.forEach((f, i) => s.tone(t + i * step, { from: f, len: 0.22, type: 'triangle', vol: 0.22, ...opt }));

export const SOUNDS = {
  // squeaky toy hammer
  bonk(s, t) {
    s.tone(t, { from: 210, to: 70, len: 0.14, vol: 0.5 });
    s.tone(t + 0.015, { from: 900, to: 1500, len: 0.07, type: 'square', vol: 0.06 });
    s.tone(t + 0.09, { from: 1400, to: 800, len: 0.09, type: 'square', vol: 0.05 });
  },
  // sluuurp, aah
  coffee(s, t) {
    s.hiss(t, { freq: 700, to: 2600, len: 0.42, vol: 0.2, q: 4, attack: 0.12 });
    notes(s, t + 0.5, [523, 784], 0.09, { len: 0.25 });
  },
  purr(s, t) {
    for (let i = 0; i < 26; i++) s.hiss(t + i * 0.042, { freq: i % 13 < 7 ? 330 : 260, len: 0.04, vol: 0.05 + 1.6 * Math.sin((Math.PI * (i + 1)) / 27), q: 1 });
  },
  meow(s, t) {
    s.tone(t, { from: 620, to: 940, len: 0.16, type: 'triangle', vol: 0.2, attack: 0.03 });
    s.tone(t + 0.13, { from: 930, to: 520, len: 0.28, type: 'triangle', vol: 0.2, attack: 0.03 });
  },
  // sad trombone
  fired(s, t) {
    for (const [i, f] of [311, 293, 277].entries()) s.tone(t + i * 0.28, { from: f, to: f * 0.985, len: 0.27, type: 'sawtooth', vol: 0.15, attack: 0.03 });
    s.tone(t + 0.84, { from: 262, to: 215, len: 0.9, type: 'sawtooth', vol: 0.15, attack: 0.03 });
  },
  pass(s, t) {
    s.hiss(t, { freq: 1800, len: 0.06, vol: 0.3 });
    notes(s, t + 0.03, [523, 659, 784, 1047], 0.075);
  },
  fail(s, t) {
    s.hiss(t, { freq: 260, to: 70, len: 0.9, vol: 0.9, type: 'lowpass', attack: 0.05 });
    notes(s, t + 0.05, [294, 233], 0.2, { len: 0.35, vol: 0.13 });
  },
  shutter(s, t) {
    s.hiss(t, { freq: 4200, len: 0.045, vol: 0.6 });
    s.hiss(t + 0.07, { freq: 2600, len: 0.06, vol: 0.55 });
  },
  done(s, t) { notes(s, t, [784, 1047], 0.11, { type: 'sine', vol: 0.16, len: 0.35 }); },
  party(s, t) {
    s.tone(t, { from: 380, to: 760, len: 0.16, type: 'sawtooth', vol: 0.08 });
    s.tone(t + 0.16, { from: 760, len: 0.32, type: 'sawtooth', vol: 0.08 });
    for (let i = 0; i < 5; i++) s.hiss(t + 0.25 + i * 0.16, { freq: 1300 + i * 250, len: 0.05, vol: 0.28 });
    notes(s, t + 0.5, [523, 659, 784, 659, 784, 1047], 0.13);
  },
  // a buzz that rises, then a two-tone siren
  swarm(s, t) {
    s.tone(t, { from: 90, to: 260, len: 0.7, type: 'sawtooth', vol: 0.13, attack: 0.15 });
    s.tone(t + 0.02, { from: 97, to: 274, len: 0.7, type: 'sawtooth', vol: 0.1, attack: 0.15 });
    for (let i = 0; i < 4; i++) s.tone(t + 0.72 + i * 0.17, { from: i % 2 ? 587 : 784, len: 0.16, type: 'square', vol: 0.06 });
  },
  // something wet and very large wakes up
  zerg(s, t) {
    s.tone(t, { from: 58, to: 41, len: 1.5, type: 'sawtooth', vol: 0.2, attack: 0.2 });
    s.tone(t, { from: 87, to: 55, len: 1.4, type: 'triangle', vol: 0.3, attack: 0.25 });
    for (let i = 0; i < 9; i++) s.hiss(t + 0.1 + i * 0.13, { freq: 260 + (i % 3) * 170, to: 90, len: 0.12, vol: 0.5, type: 'lowpass', q: 7, attack: 0.02 });
    for (let i = 0; i < 6; i++) s.tone(t + 0.9 + i * 0.07, { from: 1500 + (i % 2) * 500, to: 700, len: 0.06, type: 'square', vol: 0.025 });
  },
  // plop
  hatch(s, t) {
    s.tone(t, { from: 160, to: 520, len: 0.09, vol: 0.22 });
    s.hiss(t + 0.02, { freq: 900, to: 300, len: 0.09, vol: 0.18, type: 'lowpass', q: 5 });
  },
  // whoosh, sizzle
  cook(s, t) {
    s.hiss(t, { freq: 300, to: 1500, len: 0.3, vol: 0.4, attack: 0.08 });
    for (let i = 0; i < 14; i++) s.hiss(t + 0.25 + i * 0.075, { freq: 3200 + (i % 5) * 620, len: 0.06, vol: 0.12 + (i % 3) * 0.05, q: 3 });
  },
  // the boss has a megaphone
  horn(s, t) {
    for (const [i, len] of [[0, 0.14], [0.2, 0.5]]) { s.tone(t + i, { from: 349, len, type: 'sawtooth', vol: 0.12, attack: 0.02 }); s.tone(t + i, { from: 440, len, type: 'sawtooth', vol: 0.09, attack: 0.02 }); }
  },
  // a Codex agent is done: its chime, slightly out of tune
  chime(s, t) { notes(s, t, [659, 880], 0.13, { type: 'square', vol: 0.05, len: 0.2 }); s.tone(t + 0.3, { from: 845, len: 0.3, type: 'triangle', vol: 0.12 }); },
  open(s, t) { s.tone(t, { from: 520, to: 700, len: 0.07, vol: 0.13 }); },
  close(s, t) { s.tone(t, { from: 620, to: 440, len: 0.07, vol: 0.12 }); },
};
