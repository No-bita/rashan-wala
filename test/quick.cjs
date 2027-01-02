// The shopkeeper's shortest path (bill, pack, code) from the first screen, and alerts while the app is closed.
// NODE_PATH=$(npm root -g) node test/quick.cjs <folder for pictures>
const { chromium } = require('playwright'), { spawn, execFileSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const out = process.argv[2], root = path.resolve(__dirname, '..'), base = 'http://localhost:4402', quiet = '--disable-warning=ExperimentalWarning';
const env = { ...process.env, DB_FILE: path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-')), 'a.db'), PORT: '4402', SHOP_CODE: 'cholesamosa', TEAM_CODE: 'quick-team' };
fs.mkdirSync(out, { recursive: true }); execFileSync('node', [quiet, 'test/sample.js', '--json', '--no-orders'], { cwd: root, env });
const srv = spawn('node', [quiet, 'server/index.js'], { cwd: root, env, stdio: 'ignore' }); process.on('exit', () => srv.kill());
const call = async (method, p, body, token = '') => { const r = await fetch(`${base}/api${p}`, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) }), d = await r.json(); if (!r.ok) throw new Error(`${p} ${r.status} ${JSON.stringify(d)}`); return d; };
(async () => {
  for (let i = 0; i < 50; i++) { try { if ((await fetch(base + '/api/me')).ok) break; } catch { /* starting */ } await new Promise(r => setTimeout(r, 100)); }
  await require('./all-day.cjs')(base, { 1000000001: 'cholesamosa' });
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--headless=new'] }), errs = [], ctx = await b.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2 }); await ctx.grantPermissions(['notifications'], { origin: base });
  // The real sign-up for alerts goes to the browser maker, so only that one step is stood in for here.
  await ctx.addInitScript(() => { const e = 'https://updates.push.services.mozilla.com/wpush/v2/test', make = () => ({ endpoint: e, toJSON: () => ({ endpoint: e, keys: { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' } }), unsubscribe: async () => localStorage.removeItem('fake') });
    PushManager.prototype.subscribe = async () => { localStorage.setItem('fake', '1'); return make(); }; PushManager.prototype.getSubscription = async () => localStorage.getItem('fake') ? make() : null; });
  const s = await ctx.newPage(); s.setDefaultTimeout(12000); s.on('pageerror', e => errs.push(e.message)); await s.goto(base);
  const tap = n => s.getByRole('button', { name: n, exact: true }).first().click(), at = p => s.evaluate(x => { location.hash = x; }, p); let n = 0; const shot = async name => { await s.waitForTimeout(400); await s.screenshot({ path: `${out}/${String(++n).padStart(2, '0')}-${name}.png` }); };
  const asha = (await call('POST', '/join', { phone: '1000000079', name: 'गीता देवी' })).token, ravi = (await call('POST', '/join', { phone: '1000000078', name: 'रवि' })).token, all = (await call('GET', '/shops', null, asha)).find(x => /Gupta/.test(x.name)), items = (await call('GET', `/shops/${all.id}`, null, asha)).items.filter(i => i.in_stock);
  const order = async (who, lines, extras = []) => (await call('POST', '/orders', { shopId: all.id, key: `k${Math.random()}`, fulfilment: 'pickup', lines, extras, note: '' }, who)).id, see = (id, who = asha) => call('GET', `/orders/${id}`, null, who);
  await tap('क्या आपकी दुकान है?'); await s.getByLabel('फ़ोन नंबर').fill('1000000001'); await tap('आगे बढ़ें'); await s.getByLabel('आपका कोड', { exact: true }).fill('cholesamosa'); await tap('अपनी दुकान खोलें'); await s.getByLabel('नया पासवर्ड', { exact: true }).fill('dukaan-1'); await tap('पासवर्ड सेव करें'); await s.getByText('ऐप बंद हो, तब भी').waitFor(); await shot('home-quiet');
  // Alerts on, and one arrives
  await tap('सूचना चालू करें'); await s.getByText('अब फ़ोन लॉक करें').waitFor(); await s.getByText('ऐप बंद हो, तब भी').waitFor({ state: 'detached' });
  const one = await order(asha, [{ productId: items[0].product_id ?? items[0].id, qty: 2 }, { productId: items[1].product_id ?? items[1].id, qty: 1 }]), two = await order(ravi, [{ productId: items[2].product_id ?? items[2].id, qty: 1 }]);
  const cdp = await ctx.newCDPSession(s); let reg; cdp.on('ServiceWorker.workerRegistrationUpdated', e => { reg ||= e.registrations[0]?.registrationId; }); await cdp.send('ServiceWorker.enable'); for (let i = 0; i < 40 && !reg; i++) await s.waitForTimeout(50);
  await cdp.send('ServiceWorker.deliverPushMessage', { origin: base, registrationId: reg, data: JSON.stringify({ title: 'नया ऑर्डर आया है', body: 'ऑर्डर 2 · 1 सामान', url: `/now/${two}`, tag: 'order-x' }) });
  let shown = []; for (let i = 0; i < 40 && !shown.length; i++) { await s.waitForTimeout(50); shown = await s.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map(x => [x.title, x.data.url, x.requireInteraction])); }
  assert.deepEqual(shown, [['नया ऑर्डर आया है', `/now/${two}`, true]]);
  // Shortest path: bill, pack, code. A double tap must not send the next customer's bill.
  await s.getByText('नए ऑर्डर: 2').waitFor(); await s.getByRole('heading', { name: 'गीता देवी' }).waitFor(); await shot('new-order');
  await s.waitForTimeout(1100); await s.getByRole('button', { name: /^सब है/ }).dblclick(); await s.getByRole('heading', { name: 'रवि' }).waitFor(); await s.getByRole('button', { name: /^सब है/ }).click({ force: true, timeout: 500 }).catch(() => {}); await s.waitForTimeout(500);
  assert.deepEqual([(await see(one)).status, (await see(two, ravi)).status], ['quoted', 'placed']); const o = await see(one); assert.equal(o.total, items[0].price * 2 + items[1].price); await call('POST', `/orders/${one}/approve`, { method: 'cash', total: o.total }, asha);
  // The order on screen stays when another one moves, and a tapped alert puts its own order first.
  await s.waitForTimeout(8500); await s.getByRole('heading', { name: 'रवि' }).waitFor(); await s.goto(`${base}/?from=alert#/now/${one}`); await s.getByText('पैक करने हैं: 1').waitFor(); await s.getByRole('button', { name: 'पैक हो गया' }).waitFor(); await shot('pack'); await s.waitForTimeout(1100); await tap('पैक हो गया');
  await s.locator('input.code').waitFor(); await s.locator('.ready').scrollIntoViewIfNeeded(); await shot('code-box'); const { code } = await see(one);
  await s.locator('input.code').pressSequentially(code === '1111' ? '2222' : '1111'); await s.getByText('कोड गलत है').first().waitFor(); assert.equal(await s.locator('input.code').inputValue(), ''); assert.equal((await see(one)).status, 'packed');
  await s.locator('input.code').pressSequentially(code); await s.getByText('ऑर्डर पूरा हुआ').first().waitFor(); const d = await see(one); assert.deepEqual([d.status, d.method, d.no_code], ['done', 'cash', 0]); await shot('done');
  // No one-tap bill when a price is missing or the item is marked finished
  await call('POST', `/orders/${two}/cancel`, null, ravi); const three = await order(ravi, [{ productId: items[3].product_id ?? items[3].id, qty: 1 }], ['झाड़ू']); await s.reload(); await s.getByRole('button', { name: 'सामान और दाम जाँचें' }).waitFor(); assert.equal(await s.getByRole('button', { name: /^सब है/ }).count(), 0); await shot('needs-a-look');
  // An open app follows a tapped alert; logging out stops alerts
  await s.evaluate(() => { location.hash = '/items'; }); await ctx.serviceWorkers()[0].evaluate(async u => { for (const c of await clients.matchAll({ includeUncontrolled: true })) c.postMessage({ open: u }); }, `/now/${three}`); await s.getByText('नए ऑर्डर: 1').waitFor();
  await at('/shop'); await s.getByText('जाँच सूचना भेजें').scrollIntoViewIfNeeded(); await shot('settings'); await tap('लॉग आउट'); await tap('हाँ, लॉग आउट करें'); await s.getByText('क्या आपकी दुकान है?').waitFor(); assert.equal(await s.evaluate(() => localStorage.getItem('fake')), null);
  const { DatabaseSync } = require('node:sqlite'); assert.equal(new DatabaseSync(env.DB_FILE).prepare('SELECT COUNT(*) n FROM push_phones').get().n, 0);
  // The team sees whether alerts work, without the order. (No alert service can be reached from this test.)
  const w = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage(); w.on('pageerror', e => errs.push(e.message)); await w.goto(`${base}/team/`); await w.getByLabel('Team code').fill('quick-team'); await w.getByRole('button', { name: 'Log in' }).click();
  const line = w.getByText(/^Order alerts: off · last one .*: failed, the alert service did not answer$/); await line.waitFor(); await line.scrollIntoViewIfNeeded(); await w.waitForTimeout(300); await w.screenshot({ path: `${out}/${String(++n).padStart(2, '0')}-team.png` });
  // A login ended by the server clears this phone too
  await s.evaluate(t => { localStorage.setItem('rw.token', JSON.stringify(t)); localStorage.setItem('rw.role', '"buy"'); localStorage.setItem('rw.home', JSON.stringify({ address: 'मकान 9', landmark: '' })); localStorage.setItem('fake', '1'); }, asha);
  await s.goto(base); await s.reload(); await s.getByRole('navigation').waitFor(); assert.match(await s.evaluate(() => localStorage.getItem('rw.home')), /मकान 9/);
  new DatabaseSync(env.DB_FILE).prepare('DELETE FROM sessions').run(); await call('POST', '/join', { phone: '1000000070', name: 'नया' }); await s.reload(); await s.waitForFunction(() => localStorage.getItem('rw.token') === 'null' && localStorage.getItem('fake') === null); assert.doesNotMatch(await s.evaluate(() => JSON.stringify(localStorage)), /मकान 9/);
  assert.deepEqual(errs, []); console.log('Quick path and alerts passed'); await b.close(); process.exit();
})().catch(e => { console.error(e.stack.slice(0, 900)); process.exit(1); });
