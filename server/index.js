import path from 'node:path';
import crypto from 'node:crypto';
import { openDb, openVault, dbFile } from './node-db.js';
import { backUp } from './vault.js';
import { note } from './faults.js';
import { createApp } from './app.js';

const adminCode = process.env.TEAM_CODE || crypto.randomBytes(5).toString('hex');
const port = Number(process.env.PORT) || 4000;
const db = openDb(), vault = openVault();
// Once a day, looked at every hour, so a computer that was off catches up.
const daily = async () => { try { const last = vault.list().find(b => b.why === 'daily'); if (!last || Date.now() - last.at > 23.5 * 36e5) await backUp(db, vault, Date.now(), 'daily'); } catch (e) { console.error(e); note(db, Date.now(), 'server', `Daily backup failed. ${e.name}: ${e.message}`, 'backup'); } };
setTimeout(daily, 60_000); setInterval(daily, 36e5);
createApp(db, { vault, adminCode, shopCode: process.env.SHOP_CODE, dist: path.resolve(import.meta.dirname, '../dist') }).listen(port, () => {
  console.log(`App:       http://localhost:${port}/\nTeam page: http://localhost:${port}/team/\nDatabase:  ${dbFile}`);
  if (!process.env.TEAM_CODE) console.log(`Team code for this run: ${adminCode} (set TEAM_CODE to choose your own)`);
});
