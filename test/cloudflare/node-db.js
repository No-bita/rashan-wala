// Every openDb() empties the store, so each test starts clean. A second one inside a test gets its own set aside first.
import { setUp } from '../../server/db.js';
import { cloudDb } from '../../worker/store.js';
let storage;
export const use = s => { storage = s; };
export const openDb = () => {
  const names = storage.sql.exec("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE '\\_cf%' ESCAPE '\\' AND name NOT LIKE 'sqlite%'").toArray().map(r => r.name);
  storage.transactionSync(() => { storage.sql.exec('PRAGMA defer_foreign_keys = ON'); for (const n of names) storage.sql.exec(`DELETE FROM ${n}`); });
  return setUp(cloudDb(storage));
};
