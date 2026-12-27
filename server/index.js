import path from 'node:path';
import crypto from 'node:crypto';
import { openDb, dbFile } from './node-db.js';
import { createApp } from './app.js';

const adminCode = process.env.TEAM_CODE || crypto.randomBytes(5).toString('hex');
if (adminCode.length < 8) { console.error('TEAM_CODE must be at least 8 characters.'); process.exit(1); }
const port = Number(process.env.PORT) || 4000;
createApp(openDb(), { adminCode, dist: path.resolve(import.meta.dirname, '../dist') }).listen(port, () => {
  console.log(`App:       http://localhost:${port}/\nTeam page: http://localhost:${port}/team/\nDatabase:  ${dbFile}`);
  if (!process.env.TEAM_CODE) console.log(`Team code for this run: ${adminCode} (set TEAM_CODE to choose your own)`);
});
