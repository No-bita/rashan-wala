// Backups kept beside the app: its own small database, so nothing that goes wrong in the main one can touch them.
import zlib from 'node:zlib';
import { dump } from './backup.js';

const DAILY = 14, OTHER = 5, PART = 900_000; // One row may hold about 2 MB on Cloudflare, so a big backup is cut in parts.
export function vaultOn(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS backups(at INTEGER PRIMARY KEY, why TEXT NOT NULL, people INTEGER NOT NULL, shops INTEGER NOT NULL, orders INTEGER NOT NULL, bytes INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS backup_parts(at INTEGER NOT NULL, n INTEGER NOT NULL, part TEXT NOT NULL, PRIMARY KEY(at, n))`);
  const drop = at => { db.prepare('DELETE FROM backup_parts WHERE at=?').run(at); db.prepare('DELETE FROM backups WHERE at=?').run(at); };
  return {
    list: () => db.prepare('SELECT * FROM backups ORDER BY at DESC').all().map(r => ({ ...r })),
    save(b, packed) {
      db.transaction(() => {
        drop(b.at); db.prepare('INSERT INTO backups VALUES(?,?,?,?,?,?)').run(b.at, b.why, b.people, b.shops, b.orders, packed.length);
        for (let n = 0; n * PART < packed.length; n++) db.prepare('INSERT INTO backup_parts VALUES(?,?,?)').run(b.at, n, packed.slice(n * PART, (n + 1) * PART));
        for (const [test, keep] of [["why='daily'", DAILY], ["why<>'daily'", OTHER]]) for (const { at } of db.prepare(`SELECT at FROM backups WHERE ${test} ORDER BY at DESC`).all().slice(keep)) drop(at);
      });
    },
    read: at => db.prepare('SELECT part FROM backup_parts WHERE at=? ORDER BY n').all(at).map(r => r.part).join('') || null,
  };
}
export const counts = db => Object.fromEntries([['people', 'users'], ['shops', 'shops'], ['orders', 'orders']].map(([k, t]) => [k, db.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n]));
export const unpack = packed => JSON.parse(zlib.gunzipSync(Buffer.from(packed, 'base64')).toString());
// Read back before it counts as saved.
export async function backUp(db, vault, at, why) {
  const text = JSON.stringify(dump(db, at, true)), packed = zlib.gzipSync(text).toString('base64');
  await vault.save({ at, why, ...counts(db) }, packed);
  if (await vault.read(at) !== packed) throw new Error('The backup could not be read back');
  return text;
}
