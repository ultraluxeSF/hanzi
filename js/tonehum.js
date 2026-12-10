// Synthesised "tone melodies": a hummed pitch line for each Mandarin tone, so the shape of the
// tone can be heard on its own before it is heard inside real syllables. Uses the Web Audio API.

// The audio context is created only when a melody is actually played (always from a tap),
// and suspended again shortly after. On iPhone an always-open audio context can silence
// the built-in Chinese voice that speaks words, so it must not stay active.
let ctx = null;
let idleTimer = null;
function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  clearTimeout(idleTimer);
  return ctx;
}
function releaseSoon() {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => { if (ctx && ctx.state === 'running') ctx.suspend().catch(() => {}); }, 1500);
}

// Pitch levels 1 (low) … 5 (high), in Hz, roughly a comfortable speaking range
const LEVEL = { 1: 150, 2: 175, 3: 205, 4: 245, 5: 290 };

// [time (0–1), level] points for each tone, and its length in seconds
export const TONE_SHAPES = {
  1: { dur: 0.65, pts: [[0, 5], [1, 5]] },
  2: { dur: 0.6, pts: [[0, 3], [0.25, 3.2], [1, 5]] },
  3: { dur: 0.8, pts: [[0, 2], [0.45, 1], [0.65, 1], [1, 4]] },
  4: { dur: 0.45, pts: [[0, 5], [1, 1]] },
  5: { dur: 0.22, pts: [[0, 2.6], [1, 2.4]] },
};

function hz(level) {
  const lo = Math.floor(level), hi = Math.ceil(level);
  return LEVEL[lo] + (LEVEL[hi] - LEVEL[lo]) * (level - lo);
}

/** Hum one tone. Resolves when done. */
export function humTone(tone) {
  const ac = audio();
  const shape = TONE_SHAPES[tone];
  if (!ac || !shape) return Promise.resolve();
  const t0 = ac.currentTime + 0.03;
  const end = t0 + shape.dur;

  // two oscillators + a soft filter give a voice-like hum rather than a beep
  const out = ac.createGain();
  out.gain.setValueAtTime(0, t0);
  out.gain.linearRampToValueAtTime(0.32, t0 + 0.04);
  out.gain.setValueAtTime(0.32, end - 0.08);
  out.gain.linearRampToValueAtTime(0, end);
  const filter = ac.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 1400;
  filter.connect(out);
  out.connect(ac.destination);

  const oscs = [['triangle', 1, 1], ['sawtooth', 1, 0.18], ['sine', 2, 0.12]].map(([type, mult, vol]) => {
    const o = ac.createOscillator();
    o.type = type;
    const g = ac.createGain();
    g.gain.value = vol;
    o.connect(g); g.connect(filter);
    const [, firstLevel] = shape.pts[0];
    o.frequency.setValueAtTime(hz(firstLevel) * mult, t0);
    for (const [t, level] of shape.pts.slice(1)) o.frequency.linearRampToValueAtTime(hz(level) * mult, t0 + t * shape.dur);
    o.start(t0);
    o.stop(end + 0.02);
    return o;
  });
  return new Promise(res => { oscs[0].onended = () => { releaseSoon(); res(); }; });
}

/** SVG path of the tone line, drawn in a 0 0 120 60 box (for animated cards). */
export function tonePath(tone) {
  const shape = TONE_SHAPES[tone];
  const x = t => 10 + t * 100;
  const y = l => 54 - (l - 1) * 11.5;
  if (tone === 5) return `M58 ${y(2.5)} L62 ${y(2.5)}`;
  if (tone === 3) return `M${x(0)} ${y(2)} C ${x(0.3)} ${y(0.6)}, ${x(0.55)} ${y(0.6)}, ${x(0.7)} ${y(1.3)} S ${x(0.9)} ${y(3.4)}, ${x(1)} ${y(4)}`;
  return 'M' + shape.pts.map(([t, l]) => `${x(t)} ${y(l)}`).join(' L');
}

export function toneDuration(tone) { return (TONE_SHAPES[tone]?.dur || 0.5) * 1000; }
