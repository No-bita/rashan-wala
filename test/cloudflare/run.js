// Runs every rule check inside Cloudflare's local engine: npm run test:cloud
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '../..'), at = 'http://localhost:4555', tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-'));
const w = spawn('node', ['node_modules/wrangler/bin/wrangler.js', 'dev', '-c', 'test/cloudflare/wrangler.jsonc', '--port', '4555', '--inspector-port', '9555', '--persist-to', tmp, '--show-interactive-dev-session=false'], { cwd: root, stdio: 'ignore' });
let bad = 0;
try {
  let n; for (let i = 0; !n; i++) try { n = await (await fetch(`${at}/count`)).json(); } catch { if (i > 120) throw new Error('The local engine did not start'); await new Promise(r => setTimeout(r, 500)); }
  for (const r of await Promise.all(Array.from({ length: n }, (_, i) => fetch(`${at}/${i}`).then(r => r.json())))) { console.log(r.ok ? 'ok    ' : 'FAILED', r.name); if (!r.ok) { bad++; console.log(r.error); } }
  console.log(`${n - bad} pass, ${bad} fail`);
} catch (e) { bad++; console.error(e.message); }
w.kill(); process.exitCode = bad ? 1 : 0;
