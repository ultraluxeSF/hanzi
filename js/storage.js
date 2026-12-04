// Progress, spaced repetition and settings, kept in localStorage on this device.

const KEY = 'zhongwen-progress-v1';
const DAY = 24 * 60 * 60 * 1000;
// Leitner boxes: days until the next review for each box
const INTERVALS = [0, 1, 2, 4, 7, 15, 30, 60];

const defaults = () => ({
  version: 1,
  completed: {},          // lessonId -> { date, accuracy }
  srs: {},                // wordId -> { box, due }
  writing: {},            // char -> times written correctly
  settings: { toneColors: true, slowAudio: false, voiceURI: '' },
  streak: { last: '', count: 0 },
});

let state = load();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaults();
    const data = JSON.parse(raw);
    const d = defaults();
    return { ...d, ...data, settings: { ...d.settings, ...(data.settings || {}) } };
  } catch {
    return defaults();
  }
}

const listeners = new Set();

function save({ silent = false } = {}) {
  state.updatedAt = Date.now();
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* storage full or blocked */ }
  if (!silent) for (const f of listeners) f();
}

// Ask the browser to keep this site's data even when the device is low on space.
export async function requestPersistentStorage() {
  try {
    if (navigator.storage?.persisted && await navigator.storage.persisted()) return true;
    return navigator.storage?.persist ? await navigator.storage.persist() : false;
  } catch { return false; }
}

/** Combine progress from two devices without losing anything. Settings stay as they are on this device. */
export function mergeProgress(local, remote) {
  const out = { ...local, completed: { ...local.completed }, srs: { ...local.srs }, writing: { ...local.writing } };
  for (const [id, r] of Object.entries(remote.completed || {})) {
    const l = out.completed[id];
    out.completed[id] = l ? { date: Math.max(l.date || 0, r.date || 0), accuracy: Math.max(l.accuracy || 0, r.accuracy || 0) } : r;
  }
  for (const [id, r] of Object.entries(remote.srs || {})) {
    const l = out.srs[id];
    if (!l) { out.srs[id] = r; continue; }
    const lt = l.t || 0, rt = r.t || 0;
    out.srs[id] = rt > lt || (rt === lt && (r.box || 0) > (l.box || 0)) ? r : l;
  }
  for (const [ch, n] of Object.entries(remote.writing || {})) out.writing[ch] = Math.max(out.writing[ch] || 0, n || 0);
  const ls = local.streak || { last: '', count: 0 }, rs = remote.streak || { last: '', count: 0 };
  const lt = Date.parse(ls.last) || 0, rt = Date.parse(rs.last) || 0;
  out.streak = rt > lt || (rt === lt && rs.count > ls.count) ? rs : ls;
  return out;
}

/** Comparable fingerprint of the progress part of a state (ignores settings and timestamps). */
export function progressKey(s) {
  return JSON.stringify([s.completed, s.srs, s.writing, s.streak]);
}

export const store = {
  get state() { return state; },

  isDone(lessonId) { return !!state.completed[lessonId]; },

  completeLesson(lessonId, accuracy, wordIds) {
    const prev = state.completed[lessonId];
    state.completed[lessonId] = { date: Date.now(), accuracy: Math.max(accuracy, prev?.accuracy || 0) };
    for (const id of wordIds) if (!state.srs[id]) state.srs[id] = { box: 1, due: Date.now() + DAY, t: Date.now() };
    bumpStreak();
    save();
  },

  review(wordId, correct) {
    const item = state.srs[wordId] || { box: 0, due: 0 };
    item.box = correct ? Math.min(item.box + 1, INTERVALS.length - 1) : 1;
    item.due = Date.now() + (correct ? INTERVALS[item.box] * DAY : 10 * 60 * 1000);
    item.t = Date.now();
    state.srs[wordId] = item;
    save();
  },

  dueWordIds(now = Date.now()) {
    return Object.entries(state.srs).filter(([, v]) => v.due <= now).map(([k]) => k);
  },

  learnedWordIds() { return Object.keys(state.srs); },

  wroteChar(ch) { state.writing[ch] = (state.writing[ch] || 0) + 1; save(); },

  setSetting(k, v) { state.settings[k] = v; save(); },

  exportJSON() { return JSON.stringify(state, null, 2); },

  importJSON(text) {
    const data = JSON.parse(text);
    if (!data || typeof data !== 'object' || !data.completed) throw new Error('Not a progress file');
    state = { ...defaults(), ...data, settings: { ...defaults().settings, ...(data.settings || {}) } };
    save();
  },

  reset() { const settings = state.settings; state = defaults(); state.settings = settings; save(); },

  /** Replace progress with merged data from sync (keeps this device's settings). */
  applySynced(data) {
    state = { ...defaults(), ...data, settings: state.settings };
    save({ silent: true });
  },

  onChange(f) { listeners.add(f); return () => listeners.delete(f); },
};

function bumpStreak() {
  const today = new Date().toDateString();
  const yesterday = new Date(Date.now() - DAY).toDateString();
  if (state.streak.last === today) return;
  state.streak.count = state.streak.last === yesterday ? state.streak.count + 1 : 1;
  state.streak.last = today;
}
