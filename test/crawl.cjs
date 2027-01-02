// What an AI tool without JavaScript gets, before and after the sample data is removed. CLOUD=1 uses Cloudflare's local engine.
// npm run build:site && NODE_PATH=$(npm root -g) node test/crawl.cjs <folder for pictures>
const { chromium } = require('playwright'), { spawn, execFileSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const out = process.argv[2], root = path.resolve(__dirname, '..'), cloud = !!process.env.CLOUD, port = cloud ? '4408' : '4407', base = `http://localhost:${port}`, tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-')); fs.mkdirSync(out, { recursive: true });
const env = { ...process.env, DB_FILE: path.join(tmp, 'a.db'), PORT: port, TEAM_CODE: 'crawl-team' };
const srv = spawn('node', cloud ? ['node_modules/wrangler/bin/wrangler.js', 'dev', '-c', 'test/cloudflare/site.jsonc', '--port', port, '--inspector-port', '9408', '--persist-to', tmp, '--var', 'TEAM_CODE:crawl-team', '--show-interactive-dev-session=false'] : ['--no-warnings', 'server/index.js'], { cwd: root, env, stdio: 'ignore' }); process.on('exit', () => srv.kill());
const get = async p => { const r = await fetch(base + p, { headers: { 'user-agent': 'GPTBot/1.0' } }); return { s: r.status, type: r.headers.get('content-type') || '', text: await r.text() }; };
const post = async (p, body, token = '') => (await fetch(`${base}/api${p}`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(body) })).json();
(async () => {
  for (let i = 0; ; i++) { try { if ((await fetch(base + '/api/me')).ok) break; } catch { /* starting */ } if (i > 80) throw new Error('did not start'); await new Promise(r => setTimeout(r, 400)); }
  const home = await get('/'); assert.match(home.text, /href="\/ui\/"/); const robots = await get('/robots.txt'); assert.match(robots.text, /Disallow: \/team\//);
  const list = await get('/llms.txt'), links = [...new Set([...list.text.matchAll(/\]\((\/[^)]+)\)/g)].map(m => m[1]))]; assert.ok(links.length > 35); assert.match(list.type, /charset=utf-8/i);
  for (const l of links) { const p = await get(l); assert.equal(p.s, 200, l); assert.match(p.type, /html/); assert.match(p.text, /[\u0900-\u097F]{3}/, l); assert.ok(!/<script/i.test(p.text), l); for (const [, src] of p.text.matchAll(/(?:src|href)="(\/ui\/[^"]+)"/g)) assert.ok(fs.existsSync(path.join(root, 'dist/site', src)) || fs.existsSync(path.join(root, 'dist/site', `${src}.html`)) || src === '/ui/', `${l} → ${src}`); }
  const img = await fetch(base + '/ui/01-home-first-visit.jpg'); assert.equal(img.headers.get('content-type'), 'image/jpeg');
  const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: 1000, height: 1000 }, javaScriptEnabled: false })).newPage(); await p.goto(`${base}/ui/`); await p.screenshot({ path: `${out}/1-all.png` }); await p.goto(`${base}/ui/10-checkout`); await p.screenshot({ path: `${out}/2-one.png`, fullPage: true });
  const { token } = await post('/team/login', { code: 'crawl-team' }); await post('/team/go-live', { sure: true, tests: [] }, token);
  for (const l of ['/ui/', '/ui', '/ui/10-checkout', '/ui/01-home-first-visit.jpg', '/llms.txt']) assert.equal((await get(l)).s, 410, `${l} ended`); assert.equal((await get('/')).s, 200);
  console.log('AI-readable copies passed'); await b.close(); process.exit();
})().catch(e => { console.error(e.message.slice(0, 500)); process.exit(1); });
