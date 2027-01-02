// The database on an ordinary computer or server: one SQLite file.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { setUp } from './db.js';
import { vaultOn } from './vault.js';

export const dbFile = process.env.DB_FILE || path.resolve(import.meta.dirname, '../data/rashan.db');

const wrap = db => { db.transaction = fn => { db.exec('BEGIN IMMEDIATE'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } }; return db; };
// Backups sit in a second file, so copy that one to another computer now and then.
export const openVault = (file = `${dbFile}.backups`) => vaultOn(wrap(new DatabaseSync(file)));
export function openDb(file = dbFile) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  const version = db.prepare('PRAGMA user_version').get().user_version, used = db.prepare("SELECT 1 x FROM sqlite_master WHERE name='users'").get();
  if (used && version !== 2) throw new Error(`${file} was made by an older version. Move it away or set DB_FILE to a new file.`);
  db.exec('PRAGMA user_version = 2; PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000');
  return setUp(wrap(db));
}
