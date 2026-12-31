import { giveCode } from '../server/db.js';
import { openDb } from '../server/node-db.js';
import { fillDemo } from './sample-data.js';

const db = openDb();
if (db.prepare('SELECT COUNT(*) n FROM users').get().n) { console.error('This database already has people in it. Nothing was changed.'); process.exit(1); }
const codes = Object.fromEntries(fillDemo(db, Date.now(), !process.argv.includes('--no-orders')).map(([phone, id]) => [phone, giveCode(db, id)]));
if (process.argv.includes('--json')) console.log(JSON.stringify(codes));
else { console.log('Sample data ready. Personal login codes (shown only now):'); for (const [p, c] of Object.entries(codes)) console.log(`  ${p}  code ${c}  ${db.prepare('SELECT name FROM users WHERE phone=?').get(p).name}${db.prepare('SELECT 1 x FROM shops s JOIN users u ON u.id=s.owner_id WHERE u.phone=?').get(p) ? ' (shopkeeper)' : ' (customer)'}`); }
