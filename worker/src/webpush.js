// Web Push without libraries: payload encryption (RFC 8291, "aes128gcm" from RFC 8188)
// and VAPID authentication (RFC 8292), using only the Web Crypto API (Cloudflare Workers, browsers, Node 20+).

const enc = new TextEncoder();

export function b64uEncode(bytes) {
  let s = '';
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function b64uDecode(str) {
  const s = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function concat(...parts) {
  const len = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(len);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

async function hmac(key, data) {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, data));
}

/** Private key (32-byte d) + its uncompressed public key → JWK, for importing into Web Crypto. */
export function rawToJwk(d, publicRaw) {
  return {
    kty: 'EC', crv: 'P-256', ext: true,
    x: b64uEncode(publicRaw.slice(1, 33)), y: b64uEncode(publicRaw.slice(33, 65)),
    ...(d ? { d: b64uEncode(d) } : {}),
  };
}

/**
 * Encrypt a push message for one subscription.
 * @param {{p256dh: string, auth: string}} keys  from PushSubscription.toJSON().keys
 * @param {Uint8Array} plaintext
 * @param {object} [test]  fixed { salt, asPrivate, asPublic } for test vectors only
 * @returns {Promise<{body: Uint8Array, debug: object}>}
 */
export async function encryptPayload(keys, plaintext, test = null) {
  const uaPublic = b64uDecode(keys.p256dh);
  const authSecret = b64uDecode(keys.auth);
  const salt = test?.salt || crypto.getRandomValues(new Uint8Array(16));

  // Application server key pair (new for every message)
  let asPrivateKey, asPublic;
  if (test) {
    asPrivateKey = await crypto.subtle.importKey('jwk', rawToJwk(test.asPrivate, test.asPublic), { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
    asPublic = test.asPublic;
  } else {
    const kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    asPrivateKey = kp.privateKey;
    asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
  }

  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdhSecret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, asPrivateKey, 256));

  // RFC 8291 section 3.4
  const prkKey = await hmac(authSecret, ecdhSecret);
  const keyInfo = concat(enc.encode('WebPush: info'), new Uint8Array([0]), uaPublic, asPublic);
  const ikm = (await hmac(prkKey, concat(keyInfo, new Uint8Array([1])))).slice(0, 32);

  // RFC 8188 section 2.2 / 2.3
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, concat(enc.encode('Content-Encoding: aes128gcm'), new Uint8Array([0, 1])))).slice(0, 16);
  const nonce = (await hmac(prk, concat(enc.encode('Content-Encoding: nonce'), new Uint8Array([0, 1])))).slice(0, 12);

  // Single record: plaintext + 0x02 delimiter
  const padded = concat(plaintext, new Uint8Array([2]));
  const aesKey = await crypto.subtle.importKey('raw', cek, { name: 'AES-GCM' }, false, ['encrypt']);
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aesKey, padded));

  const rs = new Uint8Array([0, 0, 16, 0]); // record size 4096
  const header = concat(salt, rs, new Uint8Array([asPublic.length]), asPublic);
  return { body: concat(header, ciphertext), debug: { ecdhSecret, prkKey, keyInfo, ikm, prk, cek, nonce, header } };
}

// ---------- VAPID ----------
export async function generateVapidKeys() {
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const publicKey = b64uEncode(await crypto.subtle.exportKey('raw', kp.publicKey));
  const privateJwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
  return { publicKey, privateJwk };
}

/** Authorization header for a push service request. */
export async function vapidAuthorization(endpoint, vapid, subject, now = Date.now()) {
  const aud = new URL(endpoint).origin;
  const header = b64uEncode(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64uEncode(enc.encode(JSON.stringify({ aud, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject })));
  const unsigned = `${header}.${claims}`;
  const key = await crypto.subtle.importKey('jwk', vapid.privateJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(unsigned))); // 64-byte r||s
  return `vapid t=${unsigned}.${b64uEncode(sig)}, k=${vapid.publicKey}`;
}

/**
 * Send one push message. Returns the push service's HTTP status
 * (201 = accepted; 404/410 = subscription is gone and should be deleted).
 */
export async function sendPush(subscription, payloadObj, vapid, subject, { ttl = 1800, urgency = 'high' } = {}) {
  const { body } = await encryptPayload(subscription.keys, enc.encode(JSON.stringify(payloadObj)));
  const res = await fetch(subscription.endpoint, {
    method: 'POST',
    headers: {
      Authorization: await vapidAuthorization(subscription.endpoint, vapid, subject),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: String(ttl),
      Urgency: urgency,
    },
    body,
  });
  sendPush.lastBody = res.ok ? '' : (await res.text().catch(() => '')).slice(0, 200);
  return res.status;
}
