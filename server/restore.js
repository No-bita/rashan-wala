// Usage: DB_FILE=new.db npm run restore -- backup.json
import fs from 'node:fs';
import { dbFile, openDb } from './node-db.js';
import { load } from './backup.js';
const file = process.argv[2];
if (!file) { console.error('Give the backup file: npm run restore -- backup.json'); process.exit(1); }
try { load(openDb(), JSON.parse(fs.readFileSync(file, 'utf8'))); console.log(`Loaded into ${dbFile}. Give everyone a new login code from the team page.`); }
catch (e) { console.error(e.message); process.exit(1); }
