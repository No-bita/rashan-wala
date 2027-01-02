// The nightly backup, going back to it, and what people see when something breaks, in Cloudflare's local engine.
// npm run build:site && NODE_PATH=$(npm root -g) node test/backup.cjs <folder for pictures>
const { chromium } = require('playwright'), { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const out = process.argv[2], root = path.resolve(__dirname, '..'), base = 'http://localhost:4405', tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-')); fs.mkdirSync(out, { recursive: true });
const srv = spawn('node', ['node_modules/wrangler/bin/wrangler.js', 'dev', '-c', 'test/cloudflare/site.jsonc', '--port', '4405', '--inspector-port', '9405', '--persist-to', tmp, '--var', 'TEAM_CODE:backup-team', '--show-interactive-dev-session=false'], { cwd: root, stdio: 'ignore' }); process.on('exit', () => srv.kill());
const call = async (method, p, body, token = '') => { const r = await fetch(`${base}/api${p}`, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) }); return { s: r.status, d: await r.json() }; };
(async () => {
  for (let i = 0; ; i++) { try { if ((await fetch(`${base}/api/me`)).ok) break; } catch { /* starting */ } if (i > 80) throw new Error('did not start'); await new Promise(r => setTimeout(r, 400)); }
  await call('POST', '/fill-samples'); const join = async phone => (await call('POST', '/join', { phone, name: 'गीता देवी' })).d.token, early = await join('1000000071');
  const b = await chromium.launch(), page = async (url, w = 390) => { const p = await (await b.newContext({ viewport: { width: w, height: 844 }, deviceScaleFactor: 2 })).newPage(); p.setDefaultTimeout(12000); await p.goto(base + url); return p; }, shot = (p, n, full) => p.screenshot({ path: `${out}/${n}.png`, fullPage: !!full }), tap = (p, n) => p.getByRole('button', { name: n }).first().click();
  const t = await page('/team/'); await t.getByLabel('Team code').fill('backup-team'); await tap(t, 'Log in'); await t.getByText('No backup yet').waitFor();
  // The nightly run
  assert.ok((await fetch(`${base}/cdn-cgi/handler/scheduled?cron=30+20+*+*+*`)).ok); await t.reload(); await t.getByText(/nightly/).waitFor(); await shot(t, '1-nightly', true);
  const late = await join('1000000072'), before = (await call('GET', '/shops', null, early)).d.length; assert.equal((await call('GET', '/me', null, late)).s, 200);
  await t.reload(); await tap(t, /^Go back to/); await t.getByText('Put the whole app back').scrollIntoViewIfNeeded(); await shot(t, '2-sure'); await tap(t, 'No, keep today'); assert.equal((await call('GET', '/me', null, late)).s, 200);
  await tap(t, /^Go back to/); await tap(t, 'Yes, go back'); await t.getByText(/saved before going back/).waitFor(); assert.equal((await call('GET', '/me', null, late)).s, 401); assert.equal((await call('GET', '/me', null, early)).s, 200); assert.equal((await call('GET', '/shops', null, early)).d.length, before); assert.equal((await call('POST', '/login', { phone: '1000000001', code: 'cholesamosa' })).s, 200);
  await t.getByText(/saved before going back/).locator('..').locator('..').getByRole('button').click(); await tap(t, 'Yes, go back'); await t.waitForTimeout(1500); assert.equal((await call('POST', '/who', { phone: '1000000072' })).d.known, true, 'undone');
  await tap(t, 'Back up now'); await t.getByText(/made by you/).waitFor();
  // A broken answer breaks a screen: a clear page instead of white, and the team hears of it
  const c = await page('/'); await c.getByText('गुप्ता किराना स्टोर').first().waitFor(); await c.route('**/api/shops/*', r => r.fulfill({ json: { shop: { id: 1, name: 'x', opens: 5 }, items: null } })); await c.getByText('गुप्ता किराना स्टोर').first().click(); await c.getByText('कुछ गड़बड़ हो गई').waitFor(); await shot(c, '3-broke');
  await c.unroute('**/api/shops/*'); await tap(c, 'फिर से खोलें'); await c.getByText('गुप्ता किराना स्टोर').first().waitFor(); await t.reload(); await t.getByText("On a customer's phone").waitFor(); await shot(t, '4-team-sees-it'); await tap(t, 'Clear this list'); await t.getByText("On a customer's phone").waitFor({ state: 'detached' });
  // Nothing loads at all
  const w = await (await b.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2 })).newPage(); await w.route('**/assets/*.js', r => r.abort()); await w.goto(base); await w.getByText('ऐप खुल नहीं पाया').waitFor({ timeout: 8000 }); await shot(w, '5-did-not-load');
  for (const p of [t, c]) for (const width of [320, 390]) { await p.setViewportSize({ width, height: 844 }); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `sideways at ${width}`); }
  console.log('Backup and errors passed'); await b.close(); process.exit();
})().catch(e => { console.error(e.message.slice(0, 700)); process.exit(1); });
