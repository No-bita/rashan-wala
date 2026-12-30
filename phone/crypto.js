// The few node:crypto features the server uses, made from the phone's own random numbers.
import { sha256 } from '@noble/hashes/sha2.js';
import { scrypt } from '@noble/hashes/scrypt.js';
class Bytes extends Uint8Array {
  toString(kind) {
    if (kind === 'hex') return Array.from(this, b => b.toString(16).padStart(2, '0')).join('');
    return btoa(String.fromCharCode(...this)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
}
globalThis.Buffer ??= { from: hex => Bytes.from(hex.match(/../g) || [], x => parseInt(x, 16)) };
const text = v => new TextEncoder().encode(v);
export default {
  randomBytes: n => crypto.getRandomValues(new Bytes(n)),
  randomInt(min, max) {
    if (max === undefined) [min, max] = [0, min];
    const range = max - min, limit = Math.floor(2 ** 32 / range) * range; let v;
    do { v = crypto.getRandomValues(new Uint32Array(1))[0]; } while (v >= limit);
    return min + v % range;
  },
  createHash: () => { let all = ''; const h = { update: v => { all += v; return h; }, digest: () => Bytes.from(sha256(text(all))) }; return h; },
  scryptSync: (code, salt, dkLen) => Bytes.from(scrypt(text(code), text(salt), { N: 16384, r: 8, p: 1, dkLen })),
  timingSafeEqual: (a, b) => a.length === b.length && a.reduce((d, x, i) => d | (x ^ b[i]), 0) === 0,
};
