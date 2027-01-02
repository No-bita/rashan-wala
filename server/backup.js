// Copies of the data. The file a person downloads moves it to an ordinary server and leaves out logins, login codes and customers'
// exact positions. The copies kept online (`full`) also hold the scrambled passwords, so going back needs no new codes.
import crypto from 'node:crypto';
import { setUp } from './db.js';

const TABLES = ['localities', 'categories', 'users', 'access_requests', 'shops', 'products', 'items', 'orders', 'order_lines', 'order_events', 'khata', 'khata_entries', 'shop_activity'];
const PLACE = ['lat', 'lng', 'accuracy', 'located_at'];
const SKIP = { users: [...PLACE, 'code_salt', 'code_hash', 'own_password'], shops: ['delivery_code'], orders: ['code'] }, SKIP_FULL = { users: PLACE };
const digits = n => String(crypto.randomInt(10 ** (n - 1), 10 ** n));
const isLive = db => !!db.prepare("SELECT 1 x FROM settings WHERE key='live'").get();

export const dump = (db, now, full = false) => ({ format: 'rashan-wala-backup', version: 2, at: now, ...(full && { full, live: isLive(db) }), tables: Object.fromEntries(TABLES.map(t => [t,
  db.prepare(`SELECT * FROM ${t}`).all().map(r => Object.fromEntries(Object.entries(r).filter(([k]) => !(full ? SKIP_FULL : SKIP)[t]?.includes(k))))])) });

const check = data => { if (data?.format !== 'rashan-wala-backup' || data.version !== 2 || TABLES.some(t => !Array.isArray(data.tables?.[t]))) throw new Error('This is not a Rashan-Wala backup file.'); };
function fill(db, data) {
  for (const t of TABLES) {
    const known = new Set(db.prepare(`SELECT name FROM pragma_table_info('${t}')`).all().map(c => c.name)), taken = new Set();
    for (const row of data.tables[t]) {
      const r = { ...row };
      if (t === 'orders') r.code ??= digits(4);
      if (t === 'shops' && !r.delivery_code) { do r.delivery_code = digits(6); while (taken.has(r.delivery_code)); taken.add(r.delivery_code); }
      const cols = Object.keys(r); if (cols.some(c => !known.has(c))) throw new Error(`The backup has a column this version does not know, in ${t}.`);
      db.prepare(`INSERT INTO ${t}(${cols.join(',')}) VALUES(${cols.map(() => '?').join(',')})`).run(...Object.values(r));
    }
  }
}
export function load(db, data) {
  check(data);
  if (db.prepare('SELECT 1 x FROM users').get()) throw new Error('The new database already has people in it. Nothing was changed.');
  db.transaction(() => { db.exec('PRAGMA defer_foreign_keys = ON; DELETE FROM products; DELETE FROM categories; DELETE FROM localities'); fill(db, data); });
}
// Puts everything back as it was then. All or nothing. People who were in the app then stay logged in.
export function goBack(db, data) {
  check(data); if (!data.full) throw new Error('This backup was not made for going back.');
  db.transaction(() => {
    db.exec('PRAGMA defer_foreign_keys = ON');
    const same = new Set(data.tables.users.map(u => `${u.id} ${u.phone}`)), gone = db.prepare('SELECT id,phone FROM users').all().filter(u => !same.has(`${u.id} ${u.phone}`));
    // A number given to one person now may belong to another after going back, so these logins must end.
    for (const { id } of gone) for (const t of ['sessions', 'push_phones', 'push_last']) db.prepare(`DELETE FROM ${t} WHERE user_id=?`).run(id);
    db.exec('DELETE FROM sessions WHERE delivery_shop_id IS NOT NULL');
    for (const t of [...TABLES].reverse()) db.exec(`DELETE FROM ${t}`);
    fill(db, data);
    db.exec("DELETE FROM settings WHERE key='live'"); if (data.live) db.exec("INSERT INTO settings VALUES('live','1')");
  });
  setUp(db); // Areas and items added to the app since then.
}
