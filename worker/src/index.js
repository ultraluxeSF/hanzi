// hanzi-push: sends a Chinese word as a push notification every few hours, inside the hours the learner chose.
// Subscriptions live in KV (binding SUBS). VAPID keys are created on first use and kept in KV too.

import { sendPush, generateVapidKeys } from './webpush.js';
import WORDS from './words.json';

const SUBJECT = 'https://ultraluxesf.github.io/hanzi/';
const ALLOWED_INTERVALS = [30, 60, 120, 180, 240];

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', ...cors } });

async function vapidKeys(env) {
  const stored = await env.SUBS.get('vapid', 'json');
  if (stored) return stored;
  const keys = await generateVapidKeys();
  await env.SUBS.put('vapid', JSON.stringify(keys));
  return keys;
}

async function subKey(endpoint) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint)));
  return 'sub:' + [...hash.slice(0, 16)].map(b => b.toString(16).padStart(2, '0')).join('');
}

function cleanPrefs(p = {}) {
  const hhmm = v => (/^\d{2}:\d{2}$/.test(v || '') ? v : null);
  let tz = 'Asia/Tashkent';
  try { if (p.tz) { new Intl.DateTimeFormat('en', { timeZone: p.tz }); tz = p.tz; } } catch { /* keep default */ }
  return {
    interval: ALLOWED_INTERVALS.includes(Number(p.interval)) ? Number(p.interval) : 120,
    start: hhmm(p.start) || '09:00',
    end: hhmm(p.end) || '22:00',
    tz,
    source: p.source === 'learned' ? 'learned' : 'all',
  };
}

/** Is the current time inside the learner's active hours (in their time zone)? */
export function inWindow(prefs, now = new Date()) {
  const t = new Intl.DateTimeFormat('en-GB', { timeZone: prefs.tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now);
  const { start, end } = prefs;
  if (start === end) return true;
  return start < end ? t >= start && t < end : t >= start || t < end; // overnight windows like 22:00–02:00
}

export function pickWord(rec) {
  const learned = new Set(rec.learned || []);
  let pool = rec.prefs.source === 'learned' && learned.size ? WORDS.filter(w => learned.has(w[0])) : WORDS;
  const recent = new Set(rec.recent || []);
  const fresh = pool.filter(w => !recent.has(w[0]));
  if (fresh.length) pool = fresh;
  return pool[Math.floor(Math.random() * pool.length)];
}

function payloadFor(word) {
  const [id, hz, py, en] = word;
  return { title: `${hz}  ${py}`, body: en, url: `#/word/${encodeURIComponent(id)}`, tag: 'hanzi-word', hz, py, en };
}

async function deliver(env, key, rec, now = Date.now()) {
  const word = pickWord(rec);
  const status = await sendPush(rec.subscription, payloadFor(word), await vapidKeys(env), SUBJECT);
  if (status === 404 || status === 410) { await env.SUBS.delete(key); return { status, removed: true }; }
  if (status >= 200 && status < 300) {
    rec.recent = [...(rec.recent || []), word[0]].slice(-40);
    rec.lastSent = now;
    rec.nextAt = now + rec.prefs.interval * 60000 - 2 * 60000; // small tolerance for the 15-minute timer
  }
  rec.lastStatus = status;
  rec.lastRun = now;
  rec.lastError = status >= 200 && status < 300 ? '' : sendPush.lastBody || `HTTP ${status}`;
  await env.SUBS.put(key, JSON.stringify(rec));
  return { status, word: word[1] };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
    try {
      if (url.pathname === '/vapid') return json({ publicKey: (await vapidKeys(env)).publicKey });

      if (request.method === 'POST') {
        const data = await request.json();
        const endpoint = data.subscription?.endpoint || data.endpoint;
        if (!endpoint || !/^https:\/\//.test(endpoint)) return json({ error: 'missing endpoint' }, 400);
        const key = await subKey(endpoint);

        if (url.pathname === '/subscribe') {
          const sub = data.subscription;
          if (!sub?.keys?.p256dh || !sub?.keys?.auth) return json({ error: 'bad subscription' }, 400);
          const prev = await env.SUBS.get(key, 'json');
          const prefs = cleanPrefs(data.prefs);
          const rec = {
            subscription: { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } },
            prefs,
            learned: Array.isArray(data.learned) ? data.learned.slice(0, 5000).map(String) : prev?.learned || [],
            recent: prev?.recent || [],
            created: prev?.created || Date.now(),
            // keep the existing rhythm when only the word list changes; restart it when the timing changes
            nextAt: prev && prev.prefs?.interval === prefs.interval ? prev.nextAt : Date.now() + prefs.interval * 60000,
            lastSent: prev?.lastSent || 0,
          };
          await env.SUBS.put(key, JSON.stringify(rec));
          return json({ ok: true, prefs, nextAt: rec.nextAt });
        }
        if (url.pathname === '/unsubscribe') {
          await env.SUBS.delete(key);
          return json({ ok: true });
        }
        if (url.pathname === '/test') {
          const rec = await env.SUBS.get(key, 'json');
          if (!rec) return json({ error: 'not subscribed' }, 404);
          const word = pickWord(rec);
          const status = await sendPush(rec.subscription, payloadFor(word), await vapidKeys(env), SUBJECT);
          if (status === 404 || status === 410) { await env.SUBS.delete(key); return json({ ok: false, status, removed: true }); }
          rec.recent = [...(rec.recent || []), word[0]].slice(-40);
          await env.SUBS.put(key, JSON.stringify(rec));
          return json({ ok: status >= 200 && status < 300, status, word: word[1] });
        }
      }
      return json({ ok: true, service: 'hanzi-push', words: WORDS.length });
    } catch (e) {
      return json({ error: String(e?.message || e) }, 500);
    }
  },

  // Runs every 15 minutes (see wrangler.toml)
  async scheduled(event, env, ctx) {
    ctx.waitUntil(runSchedule(env));
  },
};

export async function runSchedule(env, now = Date.now()) {
  let cursor;
  const results = [];
  do {
    const list = await env.SUBS.list({ prefix: 'sub:', cursor });
    for (const { name } of list.keys) {
      const rec = await env.SUBS.get(name, 'json');
      if (!rec || now < (rec.nextAt || 0) || !inWindow(rec.prefs, new Date(now))) continue;
      try { results.push(await deliver(env, name, rec, now)); }
      catch (e) {
        results.push({ error: String(e) });
        rec.lastRun = now; rec.lastError = String(e?.message || e).slice(0, 200);
        await env.SUBS.put(name, JSON.stringify(rec)).catch(() => {});
      }
    }
    cursor = list.list_complete ? null : list.cursor;
  } while (cursor);
  return results;
}
