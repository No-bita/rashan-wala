// Alerts on a shopkeeper's phone while the app is closed (standard web push). The text is locked for that one phone,
// so the browser maker's service that carries it cannot read it. Uses only what both Node and Cloudflare have built in.
const { subtle } = globalThis.crypto, enc = new TextEncoder(), EC = { name: 'ECDSA', namedCurve: 'P-256' }, DH = { name: 'ECDH', namedCurve: 'P-256' };
export const to64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const from64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const join = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let i = 0; for (const p of parts) { out.set(p, i); i += p.length; } return out; };
const hkdf = async (salt, key, info, len) => new Uint8Array(await subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, await subtle.importKey('raw', key, 'HKDF', false, ['deriveBits']), len * 8));

// Only the browser makers' own services. Without this list anyone could make the server call any address.
const HOSTS = /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)$/;
export function validSub(s) {
  try {
    const u = new URL(s.endpoint);
    return u.protocol === 'https:' && !u.port && HOSTS.test(u.hostname) && s.endpoint.length < 1000 && from64(s.keys.p256dh).length === 65 && from64(s.keys.auth).length === 16;
  } catch { return false; }
}
export async function newKeys() {
  const pair = await subtle.generateKey(EC, true, ['sign', 'verify']);
  return { public: to64(await subtle.exportKey('raw', pair.publicKey)), private: await subtle.exportKey('jwk', pair.privateKey) };
}
// RFC 8291. `fixed` is only for checking against the example in that document.
export async function seal(message, p256dh, auth, fixed) {
  const theirs = from64(p256dh), pair = fixed?.pair || await subtle.generateKey(DH, true, ['deriveBits']), ours = new Uint8Array(await subtle.exportKey('raw', pair.publicKey)), salt = fixed?.salt || crypto.getRandomValues(new Uint8Array(16));
  const shared = new Uint8Array(await subtle.deriveBits({ name: 'ECDH', public: await subtle.importKey('raw', theirs, DH, false, []) }, pair.privateKey, 256));
  const ikm = await hkdf(from64(auth), shared, join(enc.encode('WebPush: info\0'), theirs, ours), 32);
  const key = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16), iv = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const body = await subtle.encrypt({ name: 'AES-GCM', iv }, await subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt']), join(enc.encode(message), new Uint8Array([2])));
  return join(salt, new Uint8Array([0, 0, 16, 0, ours.length]), ours, new Uint8Array(body));
}
// `site` is the app's own address: the services ask who is sending, and it must not be a person's email.
export async function request(sub, message, keys, site, now) {
  const part = o => to64(enc.encode(JSON.stringify(o))), head = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(sub.endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: site })}`;
  const sign = await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, await subtle.importKey('jwk', keys.private, EC, false, ['sign']), enc.encode(head));
  return { method: 'POST', body: await seal(JSON.stringify(message), sub.p256dh, sub.auth), headers: { authorization: `vapid t=${head}.${to64(sign)}, k=${keys.public}`, 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: '3600', urgency: 'high' } };
}
