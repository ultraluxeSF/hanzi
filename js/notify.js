// Word notifications: subscribes this device to the hanzi-push Cloudflare Worker,
// which sends a word (hanzi, pinyin, English) on the chosen rhythm inside the chosen hours.

import { store } from './storage.js';

export const INTERVALS = [[30, 'Every 30 minutes'], [60, 'Every hour'], [120, 'Every 2 hours'], [180, 'Every 3 hours'], [240, 'Every 4 hours']];
export const DEFAULT_PREFS = { enabled: false, interval: 120, start: '09:00', end: '22:00', source: 'all' };

let serverPromise = null;
/** The Worker's address, written to push-config.json by the deploy workflow. */
export function pushServer() {
  if (!serverPromise) {
    serverPromise = fetch('push-config.json', { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : {}))
      .then(c => (c.server ? c.server.replace(/\/$/, '') : null))
      .catch(() => null);
  }
  return serverPromise;
}

export function prefs() { return { ...DEFAULT_PREFS, ...(store.state.settings.notify || {}) }; }
function savePrefs(p) { store.setSetting('notify', p); }

export const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export function supportStatus() {
  if (!('serviceWorker' in navigator) || !('Notification' in window)) return 'unsupported';
  if (isIOS() && !isStandalone()) return 'needs-install'; // iPhone/iPad allow notifications only for apps on the Home Screen
  if (!('PushManager' in window)) return 'unsupported';
  return 'ok';
}

function b64uToBytes(str) {
  const s = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  return Uint8Array.from(atob(s), c => c.charCodeAt(0));
}

async function post(path, body) {
  const server = await pushServer();
  if (!server) throw new Error('The notification server is not set up yet.');
  const res = await fetch(server + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Server error ${res.status}`);
  return data;
}

async function currentSubscription() {
  const reg = await navigator.serviceWorker.ready;
  return reg.pushManager.getSubscription();
}

function serverPrefs(p) {
  return { interval: p.interval, start: p.start, end: p.end, source: p.source, tz: Intl.DateTimeFormat().resolvedOptions().timeZone };
}

/** Turn notifications on (must be called from a tap). */
export async function enableNotifications(p) {
  const server = await pushServer();
  if (!server) throw new Error('The notification server is not set up yet.');
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error(permission === 'denied'
    ? 'Notifications are blocked for this app. Allow them in your phone settings (Settings → Notifications → 中文), then try again.'
    : 'Notifications were not allowed.');
  const { publicKey } = await (await fetch(server + '/vapid')).json();
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uToBytes(publicKey) });
  await post('/subscribe', { subscription: sub.toJSON(), prefs: serverPrefs(p), learned: store.learnedWordIds() });
  savePrefs({ ...p, enabled: true });
}

/** Save new timing / word settings (when already on). */
export async function updateNotifications(p) {
  savePrefs({ ...p, enabled: prefs().enabled });
  if (!prefs().enabled) return;
  const sub = await currentSubscription();
  if (!sub) { savePrefs({ ...p, enabled: false }); throw new Error('This device is no longer subscribed. Turn notifications on again.'); }
  await post('/subscribe', { subscription: sub.toJSON(), prefs: serverPrefs(p), learned: store.learnedWordIds() });
}

export async function disableNotifications() {
  const sub = await currentSubscription().catch(() => null);
  if (sub) {
    await post('/unsubscribe', { endpoint: sub.endpoint }).catch(() => {});
    await sub.unsubscribe().catch(() => {});
  }
  savePrefs({ ...prefs(), enabled: false });
}

export async function sendTestNotification() {
  const sub = await currentSubscription();
  if (!sub) throw new Error('This device is not subscribed.');
  return post('/test', { endpoint: sub.endpoint });
}

// Keep the server's list of learned words up to date (for "only words I've learned").
let timer = null;
export function startLearnedSync() {
  store.onChange(() => {
    const p = prefs();
    if (!p.enabled || p.source !== 'learned') return;
    clearTimeout(timer);
    timer = setTimeout(() => updateNotifications(p).catch(() => {}), 5000);
  });
}
