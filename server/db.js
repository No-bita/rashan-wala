import crypto from 'node:crypto';
import { categories, localities, products } from './catalog.js';

// Tables and shared rules. The same code runs on a computer (node-db.js) and on Cloudflare (worker/index.js).
// Money is stored as whole paise. Times are epoch milliseconds.
export function setUp(db) {
  db.exec(`
  CREATE TABLE IF NOT EXISTS localities(id TEXT PRIMARY KEY, name_en TEXT NOT NULL, name_hi TEXT NOT NULL, pin TEXT NOT NULL, sort INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, phone TEXT UNIQUE NOT NULL, name TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL,
    code_salt TEXT, code_hash TEXT, first_login_at INTEGER, ref_code TEXT UNIQUE NOT NULL, referred_by INTEGER REFERENCES users(id),
    locality TEXT REFERENCES localities(id), lat REAL, lng REAL, accuracy REAL, located_at INTEGER);
  CREATE TABLE IF NOT EXISTS access_requests(phone TEXT PRIMARY KEY, name TEXT NOT NULL, referred_by INTEGER REFERENCES users(id), at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS shops(id INTEGER PRIMARY KEY, owner_id INTEGER UNIQUE NOT NULL REFERENCES users(id),
    name TEXT NOT NULL, name_hi TEXT NOT NULL DEFAULT '', locality TEXT NOT NULL REFERENCES localities(id), landmark TEXT NOT NULL, landmark_hi TEXT NOT NULL DEFAULT '',
    opens TEXT NOT NULL, closes TEXT NOT NULL, lat REAL, lng REAL, status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','stopped')),
    is_open INTEGER NOT NULL DEFAULT 1, delivers INTEGER NOT NULL DEFAULT 1, delivery_code TEXT UNIQUE NOT NULL, created_at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER REFERENCES users(id), delivery_shop_id INTEGER REFERENCES shops(id), is_admin INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, by_code INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE IF NOT EXISTS categories(id TEXT PRIMARY KEY, name_en TEXT NOT NULL, name_hi TEXT NOT NULL, sort INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS products(id INTEGER PRIMARY KEY, category_id TEXT NOT NULL REFERENCES categories(id),
    name_en TEXT NOT NULL, name_hi TEXT NOT NULL, size TEXT NOT NULL, match_key TEXT UNIQUE NOT NULL, starter INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE IF NOT EXISTS items(id INTEGER PRIMARY KEY, shop_id INTEGER NOT NULL REFERENCES shops(id), product_id INTEGER NOT NULL REFERENCES products(id),
    price INTEGER NOT NULL CHECK(price > 0), in_stock INTEGER NOT NULL DEFAULT 1, updated_at INTEGER NOT NULL, UNIQUE(shop_id, product_id));
  CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY, client_key TEXT NOT NULL, shop_id INTEGER NOT NULL REFERENCES shops(id), customer_id INTEGER NOT NULL REFERENCES users(id),
    fulfilment TEXT NOT NULL CHECK(fulfilment IN ('pickup','delivery')), address TEXT NOT NULL, landmark TEXT NOT NULL DEFAULT '', note TEXT NOT NULL,
    status TEXT NOT NULL, method TEXT, payment_state TEXT NOT NULL DEFAULT 'due', total INTEGER,
    code TEXT NOT NULL, code_fails INTEGER NOT NULL DEFAULT 0, code_locked_until INTEGER NOT NULL DEFAULT 0,
    reason TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, UNIQUE(customer_id, client_key));
  CREATE TABLE IF NOT EXISTS order_lines(id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders(id), product_id INTEGER REFERENCES products(id),
    name_en TEXT NOT NULL, name_hi TEXT NOT NULL, size TEXT NOT NULL, asked_qty INTEGER NOT NULL, asked_price INTEGER,
    qty INTEGER NOT NULL, price INTEGER, available INTEGER NOT NULL DEFAULT 1);
  CREATE TABLE IF NOT EXISTS order_events(id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders(id), event TEXT NOT NULL, actor TEXT NOT NULL, at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS khata(shop_id INTEGER NOT NULL REFERENCES shops(id), customer_id INTEGER NOT NULL REFERENCES users(id),
    status TEXT NOT NULL CHECK(status IN ('requested','approved','stopped')), credit_limit INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(shop_id, customer_id));
  CREATE TABLE IF NOT EXISTS khata_entries(id INTEGER PRIMARY KEY, shop_id INTEGER NOT NULL, customer_id INTEGER NOT NULL,
    kind TEXT NOT NULL CHECK(kind IN ('udhar','payment','reversal')), amount INTEGER NOT NULL, order_id INTEGER REFERENCES orders(id),
    note TEXT NOT NULL DEFAULT '', flag TEXT NOT NULL DEFAULT '', flag_note TEXT NOT NULL DEFAULT '', reverses INTEGER UNIQUE REFERENCES khata_entries(id), at INTEGER NOT NULL,
    FOREIGN KEY(shop_id, customer_id) REFERENCES khata(shop_id, customer_id));
  CREATE TABLE IF NOT EXISTS shop_activity(id INTEGER PRIMARY KEY, shop_id INTEGER NOT NULL REFERENCES shops(id), kind TEXT NOT NULL, at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS faults(key TEXT PRIMARY KEY, side TEXT NOT NULL, what TEXT NOT NULL, place TEXT NOT NULL, n INTEGER NOT NULL, first INTEGER NOT NULL, last INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS push_phones(endpoint TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), p256dh TEXT NOT NULL, auth TEXT NOT NULL, lang TEXT NOT NULL, site TEXT NOT NULL, at INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS i_push_user ON push_phones(user_id);
  CREATE TABLE IF NOT EXISTS push_last(user_id INTEGER PRIMARY KEY REFERENCES users(id), at INTEGER NOT NULL, result TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS login_tries(key TEXT PRIMARY KEY, n INTEGER NOT NULL, at INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS i_orders_shop ON orders(shop_id, status);
  CREATE INDEX IF NOT EXISTS i_orders_newest ON orders(shop_id);
  CREATE INDEX IF NOT EXISTS i_orders_customer ON orders(customer_id);
  CREATE INDEX IF NOT EXISTS i_orders_unsettled ON orders(shop_id) WHERE payment_state IN ('collected','missing');
  CREATE INDEX IF NOT EXISTS i_items_product ON items(product_id);
  CREATE INDEX IF NOT EXISTS i_referred ON users(referred_by) WHERE referred_by IS NOT NULL;
  CREATE INDEX IF NOT EXISTS i_lines ON order_lines(order_id);
  CREATE INDEX IF NOT EXISTS i_khata ON khata_entries(shop_id, customer_id);
  CREATE INDEX IF NOT EXISTS i_khata_customer ON khata(customer_id);
  CREATE INDEX IF NOT EXISTS i_events ON order_events(order_id);
  `);
  // Databases made before customers could sign up without a code: everyone logged in there had used one.
  if (!db.prepare("SELECT 1 x FROM pragma_table_info('sessions') WHERE name='by_code'").get()) db.exec('ALTER TABLE sessions ADD COLUMN by_code INTEGER NOT NULL DEFAULT 0; UPDATE sessions SET by_code=1 WHERE user_id IS NOT NULL');
  // Everyone logged in before this was noted gets a fresh 90 days.
  if (!db.prepare("SELECT 1 x FROM pragma_table_info('sessions') WHERE name='used_at'").get()) db.exec(`ALTER TABLE sessions ADD COLUMN used_at INTEGER NOT NULL DEFAULT 0; UPDATE sessions SET used_at=${Date.now()}`);
  if (!db.prepare("SELECT 1 x FROM pragma_table_info('orders') WHERE name='no_code'").get()) db.exec('ALTER TABLE orders ADD COLUMN no_code INTEGER NOT NULL DEFAULT 0');
  // not_received: 0 no, 1 the customer says so and the team has not closed it, 2 closed by the team.
  if (!db.prepare("SELECT 1 x FROM pragma_table_info('orders') WHERE name='not_received'").get()) db.exec('ALTER TABLE orders ADD COLUMN not_received INTEGER NOT NULL DEFAULT 0');
  // The team's code is only for the first time. After that the shopkeeper has a password of their own.
  if (!db.prepare("SELECT 1 x FROM pragma_table_info('users') WHERE name='own_password'").get()) db.exec('ALTER TABLE users ADD COLUMN own_password INTEGER NOT NULL DEFAULT 0');
  // direct: the customer has agreed to the total and how to pay. A bill changed by the shop needs their approval again.
  if (!db.prepare("SELECT 1 x FROM pragma_table_info('orders') WHERE name='direct'").get()) db.exec('ALTER TABLE orders ADD COLUMN direct INTEGER NOT NULL DEFAULT 0');
  // What the shop charges for bringing an order home. Empty: the shop has not said, and the bill does not mention it. 0: free.
  // An order keeps the charge it was placed with.
  for (const table of ['shops', 'orders']) if (!db.prepare(`SELECT 1 x FROM pragma_table_info('${table}') WHERE name='delivery_fee'`).get()) db.exec(`ALTER TABLE ${table} ADD COLUMN delivery_fee INTEGER`);
  db.exec('CREATE INDEX IF NOT EXISTS i_orders_not_received ON orders(id) WHERE not_received=1');
  if (!db.prepare("SELECT 1 x FROM pragma_table_info('khata_entries') WHERE name='client_key'").get()) db.exec('ALTER TABLE khata_entries ADD COLUMN client_key TEXT');
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS i_khata_key ON khata_entries(shop_id, customer_id, client_key) WHERE client_key IS NOT NULL');
  const loc = db.prepare('INSERT OR IGNORE INTO localities VALUES(?,?,?,?,?)');
  localities.forEach((l, i) => loc.run(...l, i));
  const cat = db.prepare('INSERT OR IGNORE INTO categories VALUES(?,?,?,?)');
  categories.forEach((c, i) => cat.run(...c, i));
  const prod = db.prepare('INSERT OR IGNORE INTO products(category_id,name_en,name_hi,size,match_key,starter) VALUES(?,?,?,?,?,1)');
  for (const [c, en, hi, size] of products) prod.run(c, en, hi, size, matchKey(en, size));
  return db;
}

// Two shops typing "Tata salt 1kg" and "tata Salt 1 KG" must land on the same
// product, otherwise comparing shops silently fails.
export const matchKey = (name, size) => `${name}|${size}`.normalize('NFC').toLowerCase().replace(/[\s.\-]+/g, '');

// On until the team removes the sample data.
export const testing = db => !db.prepare("SELECT 1 x FROM settings WHERE key='live'").get();

export const tx = (db, fn) => db.transaction(fn);

// Every person gets an invite code. No look-alike characters, because people read it out.
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function addUser(db, phone, name, now, referredBy = null) {
  const old = db.prepare('SELECT id FROM users WHERE phone=?').get(phone);
  if (old) return old.id;
  for (;;) {
    const ref = Array.from({ length: 6 }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join('');
    if (db.prepare('SELECT 1 x FROM users WHERE ref_code=?').get(ref)) continue;
    return Number(db.prepare('INSERT INTO users(phone,name,created_at,ref_code,referred_by) VALUES(?,?,?,?,?)').run(phone, name, now, ref, referredBy).lastInsertRowid);
  }
}
// Login codes are personal, shown to the team once and stored only as a hash.
const hash = (code, salt) => crypto.scryptSync(code, salt, 32);
export function setCode(db, userId, code, own) {
  const salt = crypto.randomBytes(12).toString('hex');
  db.prepare('UPDATE users SET code_salt=?,code_hash=?,own_password=? WHERE id=?').run(salt, hash(code, salt).toString('hex'), own, userId);
}
export function giveCode(db, userId) {
  const code = String(crypto.randomInt(100000, 1000000)); setCode(db, userId, code, 0);
  db.prepare('DELETE FROM sessions WHERE user_id=?').run(userId);
  db.prepare('DELETE FROM push_phones WHERE user_id=?').run(userId);
  return code;
}
export const codeMatches = (u, code) => !!u?.code_hash && crypto.timingSafeEqual(hash(String(code), u.code_salt), Buffer.from(u.code_hash, 'hex'));
// Empties everything people have added. The list of areas, categories and usual items stays.
export function clearAll(db) {
  db.exec(`PRAGMA defer_foreign_keys = ON; DELETE FROM push_phones; DELETE FROM push_last; DELETE FROM shop_activity; DELETE FROM khata_entries; DELETE FROM khata; DELETE FROM order_events; DELETE FROM order_lines; DELETE FROM orders;
    DELETE FROM items; DELETE FROM sessions WHERE user_id IS NOT NULL OR delivery_shop_id IS NOT NULL; DELETE FROM access_requests; DELETE FROM login_tries; DELETE FROM shops; DELETE FROM users; DELETE FROM products WHERE starter=0`);
}
