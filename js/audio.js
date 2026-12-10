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

// What the device reports, shown in Settings to help when there is no sound
export const status = { lastError: '', lastStart: 0 };

let current = null; // keep a reference: some browsers drop utterances that are garbage-collected mid-speech
let speakTimer = null;
let lastActive = 0;   // when the voice last spoke (or finished speaking)
const IDLE_MS = 3000; // after this long without speech, iOS lets the audio output fall asleep
let warmUpWorks = true; // switched off for this session if the wake-up ever blocks the voice

function utter(text, { rate = 0.85, volume = 1 } = {}) {
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'zh-CN';
  const v = pickVoice();
  if (v) u.voice = v;
  u.rate = rate;
  u.volume = volume;
  return u;
}

export async function speak(hz, { slow } = {}) {
  const isSlow = slow ?? store.state.settings.slowAudio;
  if (fileCache.get(hz) && await tryFile(hz, isSlow)) return;
  if (!hasSpeech()) return;
  if (!voices.length) loadVoices();
  const wasBusy = speechSynthesis.speaking || speechSynthesis.pending;
  const idle = !wasBusy && Date.now() - lastActive > IDLE_MS;
  speechSynthesis.cancel();
  if (speechSynthesis.paused) speechSynthesis.resume(); // Safari can get stuck paused

  const u = utter(hz, { rate: isSlow ? 0.55 : 0.85 });
  current = u;
  u.onstart = () => { lastActive = Date.now(); status.lastStart = Date.now(); status.lastError = ''; };
  u.onend = () => { lastActive = Date.now(); if (current === u) current = null; };
  u.onerror = e => {
    lastActive = Date.now();
    if (current === u) current = null;
    if (e.error === 'interrupted' || e.error === 'canceled') return;
    status.lastError = e.error || 'unknown error';
    // Some iPads fail with a chosen voice: try once more and let the system pick its own Chinese voice
    if (!u.__retry && u.voice) {
      const r = utter(hz, { rate: u.rate });
      r.voice = null; r.__retry = true;
      r.onstart = u.onstart; r.onend = u.onend;
      r.onerror = ev => { status.lastError = ev.error || 'unknown error'; };
      current = r;
      setTimeout(() => speechSynthesis.speak(r), 100);
    }
  };

  const go = () => {
    // After a pause the audio output is asleep and the first part of the word gets cut off.
    // A short silent utterance first wakes it up, so the real word plays from the very start.
    const useWarm = idle && warmUpWorks;
    if (useWarm) {
      const warm = utter('，', { rate: 2, volume: 0 });
      warm.onerror = () => {};
      speechSynthesis.speak(warm);
    }
    speechSynthesis.speak(u);
    lastActive = Date.now();
    if (useWarm) {
      // If the word hasn't started within 1.5 s, the wake-up got stuck on this device:
      // play the word directly and stop using the wake-up.
      let started = false;
      const prevStart = u.onstart;
      u.onstart = ev => { started = true; prevStart?.(ev); };
      setTimeout(() => {
        if (started || current !== u) return;
        warmUpWorks = false;
        speechSynthesis.cancel();
        const again = utter(hz, { rate: u.rate });
        again.onstart = prevStart; again.onend = u.onend; again.onerror = u.onerror;
        current = again;
        setTimeout(() => speechSynthesis.speak(again), 80);
      }, 1500);
    }
  };
  clearTimeout(speakTimer);
  // Speaking immediately after cancel() is silently dropped by Safari, so wait a moment if something was playing
  if (wasBusy) speakTimer = setTimeout(go, 80);
  else go();
}

// Coming back to the app counts as a pause
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') lastActive = 0; });

/** Diagnostic info for Settings. */
export function speechInfo() {
  if (!hasSpeech()) return { supported: false };
  loadVoices();
  const all = speechSynthesis.getVoices();
  const v = pickVoice();
  return { supported: true, total: all.length, chinese: voices.map(x => x.name), chosen: v ? v.name : '', lastError: status.lastError, lastStart: status.lastStart };
}
