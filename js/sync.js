// Sync progress between devices through a private GitHub Gist.
// The token (with only the "gist" permission) stays on this device and is never part of exported progress.

import { store, mergeProgress, progressKey } from './storage.js';

const KEY = 'zhongwen-sync-v1';
const FILE = 'hanzi-progress.json';
const API = 'https://api.github.com';
export const TOKEN_URL = 'https://github.com/settings/tokens/new?scopes=gist&description=Hanzi%20app%20sync';

let cfg = loadCfg();
let running = null;
let timer = null;
const listeners = new Set();
let status = { state: cfg.token ? 'idle' : 'off', message: '' };

function loadCfg() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
}
function saveCfg() {
  try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch { /* ignore */ }
}
function setStatus(state, message = '') {
  status = { state, message };
  for (const f of listeners) f(status);
}

export const sync = {
  get connected() { return !!cfg.token; },
  get lastSync() { return cfg.lastSync || 0; },
  get user() { return cfg.user || ''; },
  get status() { return status; },
  onStatus(f) { listeners.add(f); return () => listeners.delete(f); },

  /** Check the token, find (or create) the progress gist, then sync. */
  async connect(token) {
    token = token.trim();
    if (!token) throw new Error('Paste a token first');
    const user = await api('/user', { token });
    cfg = { token, user: user.login, gistId: await findGist(token) };
    saveCfg();
    await this.syncNow();
  },

  disconnect() {
    cfg = {};
    saveCfg();
    setStatus('off');
  },

  /** Pull, merge, push. `overwrite` pushes this device's progress as it is (used after a reset). */
  async syncNow({ overwrite = false } = {}) {
    if (!cfg.token) return false;
    if (running) return running;
    running = (async () => {
      setStatus('syncing');
      try {
        const local = store.state;
        let merged = local;
        let remoteKey = null;
        if (cfg.gistId && !overwrite) {
          const remote = await readGist();
          if (remote) {
            merged = mergeProgress(local, remote);
            remoteKey = progressKey(remote);
          }
        }
        const changedLocally = progressKey(merged) !== progressKey(local);
        if (changedLocally) {
          store.applySynced(merged);
          window.dispatchEvent(new Event('progress-synced'));
        }
        if (progressKey(merged) !== remoteKey) await writeGist(merged);
        cfg.lastSync = Date.now();
        saveCfg();
        setStatus('ok');
        return true;
      } catch (e) {
        if (e.status === 401) setStatus('error', 'The token is invalid or expired. Disconnect and connect with a new one.');
        else if (!navigator.onLine || e.name === 'TypeError') setStatus('offline', 'Offline. Will sync when you are back online.');
        else setStatus('error', e.message || 'Sync failed');
        return false;
      } finally {
        running = null;
      }
    })();
    return running;
  },

  /** Sync a few seconds after progress changes (bundles several quick changes into one upload). */
  schedule(delay = 4000) {
    if (!cfg.token) return;
    clearTimeout(timer);
    timer = setTimeout(() => this.syncNow(), delay);
  },
};

async function api(path, { token = cfg.token, method = 'GET', body } = {}) {
  const res = await fetch(API + path, {
    method,
    cache: 'no-store',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const err = new Error(res.status === 401 ? 'Invalid token' : `GitHub error ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return res.status === 204 ? null : res.json();
}

async function findGist(token) {
  for (let page = 1; page <= 5; page++) {
    const list = await api(`/gists?per_page=100&page=${page}`, { token });
    const hit = list.find(g => g.files && g.files[FILE]);
    if (hit) return hit.id;
    if (list.length < 100) break;
  }
  return null; // created on first write
}

async function readGist() {
  try {
    const g = await api(`/gists/${cfg.gistId}`);
    const f = g.files?.[FILE];
    if (!f) return null;
    const text = f.truncated ? await (await fetch(f.raw_url, { cache: 'no-store' })).text() : f.content;
    return JSON.parse(text);
  } catch (e) {
    if (e.status === 404) { cfg.gistId = null; saveCfg(); return null; } // gist was deleted: make a new one
    throw e;
  }
}

async function writeGist(data) {
  const { settings, ...progress } = data; // settings are per device
  const content = JSON.stringify(progress, null, 1);
  if (cfg.gistId) {
    await api(`/gists/${cfg.gistId}`, { method: 'PATCH', body: { files: { [FILE]: { content } } } });
  } else {
    const g = await api('/gists', { method: 'POST', body: { description: 'Hanzi app progress (synced automatically)', public: false, files: { [FILE]: { content } } } });
    cfg.gistId = g.id;
    saveCfg();
  }
}

// Sync when the app opens, when it comes back to the foreground, after changes, and when it goes to the background.
export function startAutoSync() {
  store.onChange(() => sync.schedule());
  if (cfg.token) sync.syncNow();
  document.addEventListener('visibilitychange', () => {
    if (!cfg.token) return;
    if (document.visibilityState === 'visible') sync.syncNow();
    else if (timer) { clearTimeout(timer); timer = null; sync.syncNow(); }
  });
  window.addEventListener('online', () => { if (cfg.token) sync.syncNow(); });
}
