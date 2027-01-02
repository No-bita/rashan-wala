// Moves the data between Cloudflare and an ordinary server. Left out on purpose: logins, login codes and
// people's exact positions. Handover and shop codes are made fresh when the backup is loaded.
import crypto from 'node:crypto';

const TABLES = ['localities', 'categories', 'users', 'access_requests', 'shops', 'products', 'items', 'orders', 'order_lines', 'order_events', 'khata', 'khata_entries', 'shop_activity'];
const SKIP = { users: ['lat', 'lng', 'accuracy', 'located_at', 'code_salt', 'code_hash', 'own_password'], shops: ['delivery_code'], orders: ['code'] };
const digits = n => String(crypto.randomInt(10 ** (n - 1), 10 ** n));

export const dump = (db, now) => ({ format: 'rashan-wala-backup', version: 2, at: now, tables: Object.fromEntries(TABLES.map(t => [t,
  db.prepare(`SELECT * FROM ${t}`).all().map(r => Object.fromEntries(Object.entries(r).filter(([k]) => !SKIP[t]?.includes(k))))])) });

export function load(db, data) {
  if (data?.format !== 'rashan-wala-backup' || data.version !== 2 || TABLES.some(t => !Array.isArray(data.tables?.[t]))) throw new Error('This is not a Rashan-Wala backup file.');
  if (db.prepare('SELECT 1 x FROM users').get()) throw new Error('The new database already has people in it. Nothing was changed.');
  db.transaction(() => {
    db.exec('PRAGMA defer_foreign_keys = ON; DELETE FROM products; DELETE FROM categories; DELETE FROM localities');
    for (const t of TABLES) {
      const known = new Set(db.prepare(`SELECT name FROM pragma_table_info('${t}')`).all().map(c => c.name)), taken = new Set();
      for (const row of data.tables[t]) {
        const r = { ...row };
        if (t === 'orders') r.code = digits(4);
        if (t === 'shops') { do r.delivery_code = digits(6); while (taken.has(r.delivery_code)); taken.add(r.delivery_code); }
        const cols = Object.keys(r); if (cols.some(c => !known.has(c))) throw new Error(`The backup has a column this version does not know, in ${t}.`);
        db.prepare(`INSERT INTO ${t}(${cols.join(',')}) VALUES(${cols.map(() => '?').join(',')})`).run(...Object.values(r));
      }
    }
  });
}
