// Tiny synthesised sound effects (no audio files needed).
let ctx = null;
let master = null;
let volume = 0.5;
const last = new Map();

const SOUNDS = {
  swing: { type: 'sawtooth', from: 320, to: 90, time: 0.1, gain: 0.12 },
  shoot: { type: 'triangle', from: 640, to: 220, time: 0.09, gain: 0.14 },
  hit: { type: 'square', from: 190, to: 70, time: 0.07, gain: 0.12 },
  hurt: { type: 'sawtooth', from: 130, to: 50, time: 0.18, gain: 0.25 },
  die: { type: 'square', from: 260, to: 40, time: 0.22, gain: 0.12 },
  boom: { type: 'sawtooth', from: 110, to: 28, time: 0.45, gain: 0.35 },
  pickup: { type: 'sine', from: 660, to: 1320, time: 0.14, gain: 0.2 },
  level: { type: 'triangle', from: 440, to: 1180, time: 0.5, gain: 0.25 },
  dash: { type: 'sine', from: 480, to: 140, time: 0.14, gain: 0.14 },
  horn: { type: 'sawtooth', from: 150, to: 110, time: 0.7, gain: 0.18 },
  ui: { type: 'triangle', from: 520, to: 420, time: 0.05, gain: 0.1 },
};

export function setVolume(v) {
  volume = v;
  if (master) master.gain.value = v;
}

export function sfx(name) {
  const s = SOUNDS[name];
  if (!s || volume <= 0) return;
  if (!ctx) {
    // Browsers only allow audio after a user gesture.
    if (!navigator.userActivation?.hasBeenActive) return;
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = volume;
    master.connect(ctx.destination);
  }
  const now = ctx.currentTime;
  if (now - (last.get(name) ?? -1) < 0.05) return;
  last.set(name, now);
  if (ctx.state === 'suspended') ctx.resume();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = s.type;
  osc.frequency.setValueAtTime(s.from, now);
  osc.frequency.exponentialRampToValueAtTime(s.to, now + s.time);
  gain.gain.setValueAtTime(s.gain, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + s.time);
  osc.connect(gain).connect(master);
  osc.start(now);
  osc.stop(now + s.time);
}
