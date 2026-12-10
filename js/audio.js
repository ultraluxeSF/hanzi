// Audio: plays a recorded file from /audio if one exists (audio/<hanzi>.mp3),
// otherwise falls back to the device's built-in Chinese voice (Web Speech API).

import { store } from './storage.js';

let voices = [];
const fileCache = new Map(); // hanzi -> true/false (file exists)

function loadVoices() {
  if (!('speechSynthesis' in window)) return;
  voices = speechSynthesis.getVoices().filter(v => /^zh[-_](CN|Hans)/i.test(v.lang) || v.lang === 'zh');
  if (!voices.length) voices = speechSynthesis.getVoices().filter(v => /^zh/i.test(v.lang) && !/HK|TW/i.test(v.lang));
}
if ('speechSynthesis' in window) {
  loadVoices();
  speechSynthesis.onvoiceschanged = loadVoices;
}

export function chineseVoices() { loadVoices(); return voices; }
export function hasSpeech() { return 'speechSynthesis' in window; }

function pickVoice() {
  const uri = store.state.settings.voiceURI;
  return voices.find(v => v.voiceURI === uri)
    || voices.find(v => /Tingting|Xiaoxiao|Yunxi|Google 普通话|Lili|Meijia/i.test(v.name))
    || voices[0];
}

// audio/index.json lists the hanzi that have recorded files, e.g. ["你好", "谢谢"]
fetch('audio/index.json').then(r => (r.ok ? r.json() : [])).then(list => {
  for (const hz of list) fileCache.set(hz, true);
}).catch(() => {});

async function tryFile(hz, slow) {
  const a = new Audio(`audio/${encodeURIComponent(hz)}.mp3`);
  a.playbackRate = slow ? 0.7 : 1;
  try { await a.play(); return true; } catch { return false; }
}

// iPhone (iOS 17+): use the "playback" audio session so sound plays even when the
// ring/silent switch is on, like in a normal app.
try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* not supported */ }

let current = null; // keep a reference: some browsers drop utterances that are garbage-collected mid-speech
let speakTimer = null;

export async function speak(hz, { slow } = {}) {
  const isSlow = slow ?? store.state.settings.slowAudio;
  if (fileCache.get(hz) && await tryFile(hz, isSlow)) return;
  if (!hasSpeech()) return;
  if (!voices.length) loadVoices();
  const wasBusy = speechSynthesis.speaking || speechSynthesis.pending;
  speechSynthesis.cancel();
  if (speechSynthesis.paused) speechSynthesis.resume(); // Safari can get stuck paused
  const u = new SpeechSynthesisUtterance(hz);
  u.lang = 'zh-CN';
  const v = pickVoice();
  if (v) u.voice = v;
  u.rate = isSlow ? 0.55 : 0.85;
  u.volume = 1;
  current = u;
  u.onend = u.onerror = () => { if (current === u) current = null; };
  clearTimeout(speakTimer);
  // Speaking immediately after cancel() is silently dropped by Safari, so wait a moment if something was playing
  if (wasBusy) speakTimer = setTimeout(() => speechSynthesis.speak(u), 80);
  else speechSynthesis.speak(u);
}
