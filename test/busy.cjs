// A busy counter: the bell repeats, oldest order first, a double tap packs only one, half-checked bills survive, finished items, removing, search.
// NODE_PATH=$(npm root -g) node test/busy.cjs <folder for pictures>
const { chromium } = require('playwright'), { spawn, execFileSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const out = process.argv[2], root = path.resolve(__dirname, '..'), base = 'http://localhost:4401', quiet = '--disable-warning=ExperimentalWarning';
const env = { ...process.env, DB_FILE: path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-')), 'a.db'), PORT: '4401', SHOP_CODE: 'cholesamosa' };
fs.mkdirSync(out, { recursive: true }); execFileSync('node', [quiet, 'test/sample.js', '--json', '--no-orders'], { cwd: root, env });
const srv = spawn('node', [quiet, 'server/index.js'], { cwd: root, env, stdio: 'ignore' }); process.on('exit', () => srv.kill());
const call = async (method, url, token, body) => { const r = await fetch(`${base}/api${url}`, { method, headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) }); assert.ok(r.ok, url); return r.json(); };
(async () => {
  for (let i = 0; i < 50; i++) { try { if ((await fetch(base + '/api/me')).ok) break; } catch { /* starting */ } await new Promise(r => setTimeout(r, 100)); }
  await require('./all-day.cjs')(base, { 1000000001: 'cholesamosa' });
  const shop = (await call('POST', '/login', null, { phone: '1000000001', code: 'cholesamosa' })).token, names = ['गीता देवी', 'सीमा देवी', 'राजू कुमार'], buyers = [];
  await call('POST', '/my/password', shop, { password: 'dukaan-1' });
  for (const [i, name] of names.entries()) buyers.push((await call('POST', '/join', null, { phone: `100000008${i}`, name, locality: 'main-road' })).token);
  const items = (await call('GET', '/shops/1', buyers[0])).items; let key = 0;
  const order = async (who, n = 1) => (await call('POST', '/orders', buyers[who], { key: `b${++key}`, shopId: 1, lines: items.slice(0, n).map(i => ({ productId: i.id, qty: 1 })), fulfilment: 'pickup' })).id;
  const approve = async (id, who) => { await call('POST', `/my/orders/${id}/quote`, shop, { lines: (await call('GET', `/orders/${id}`, buyers[who])).lines.map(l => ({ id: l.id, available: true, qty: 1, price: 5000 })) }); await call('POST', `/orders/${id}/approve`, buyers[who], { method: 'cash', total: 5000 }); };
  const b = await chromium.launch(), errs = [], x = await b.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, hasTouch: true }), s = await x.newPage(); s.setDefaultTimeout(12000); s.on('pageerror', e => errs.push(e.message));
  await x.addInitScript(t => { localStorage['rw.token'] = JSON.stringify(t); localStorage['rw.role'] = '"shop"'; window.rings = []; const real = AudioContext.prototype.createOscillator; AudioContext.prototype.createOscillator = function () { if (!rings.length || Date.now() - rings.at(-1) > 1000) rings.push(Date.now()); return real.call(this); }; }, shop);
  const tap = (n, i = 0) => s.getByRole('button', { name: n, exact: true }).nth(i).click(), at = u => s.goto(`${base}/#${u}`), rings = () => s.evaluate(() => window.rings.length); let n = 0; const shot = async name => { await s.waitForTimeout(400); await s.screenshot({ path: `${out}/${++n}-${name}.png` }); };
  await s.goto(base); await s.getByText('दुकान खुली है').waitFor(); await s.getByText('गुप्ता किराना स्टोर').click(); // the first tap lets the phone make sounds

  // Three orders, approved. Oldest on top; a double tap packs only the first
  const ids = []; for (const i of [0, 1, 2]) { ids.push(await order(i)); await approve(ids[i], i); }
  await s.reload(); await at('/orders'); await s.getByText('राजू कुमार').waitFor(); assert.deepEqual(await s.locator('article h3').allInnerTexts(), names); await shot('oldest-first');
  const spot = await s.getByRole('button', { name: 'पैक हो गया' }).first().boundingBox(), hit = () => s.mouse.click(spot.x + spot.width / 2, spot.y + spot.height / 2); await hit(); await s.waitForTimeout(150); await hit(); await s.waitForTimeout(450); await hit(); await shot('packed-one'); await s.waitForTimeout(1500);
  const state = async () => (await call('GET', '/my/orders', shop)).filter(o => ids.includes(o.id)).sort((a, z) => a.id - z.id).map(o => o.status); assert.deepEqual(await state(), ['packed', 'approved', 'approved']);
  await tap('पैक हो गया'); await s.waitForTimeout(600); assert.deepEqual(await state(), ['packed', 'packed', 'approved'], 'a real second tap works');

  // Removing asks first
  await at('/items'); await s.getByText('दाम बदलें').first().click(); await tap('सामान हटाएँ'); await s.getByText('बटन से ख़त्म दिखाएँ').waitFor(); await shot('remove-asks'); await tap('अभी नहीं'); await s.keyboard.press('Escape'); const have = async () => (await call('GET', '/my/items', shop)).items.length, before = await have();
  await s.getByText('दाम बदलें').last().click(); await tap('सामान हटाएँ'); await tap('हाँ, हटाएँ'); await s.getByRole('dialog').first().waitFor({ state: 'detached' }); assert.equal(await have(), before - 1);
  // Search by sound
  for (const [w, name] of [['namak', 'टाटा नमक'], ['मूँग', 'मूंग दाल'], ['chawal', 'बासमती चावल']]) { await s.getByPlaceholder('अपना सामान खोजें').or(s.getByRole('searchbox')).first().fill(w); await s.getByRole('heading', { name }).first().waitFor(); assert.ok(await s.locator('.rows .row').count() < 4, w); } await shot('search');

  // The bell repeats on any screen until the order is opened
  const was = await rings(), id = await order(0, 3); await s.waitForFunction(k => window.rings.length > k, was, { timeout: 12000 }); const first = await rings(); await at('/khata'); await s.waitForTimeout(1500); assert.equal(await rings(), first, 'moving around does not ring'); await s.waitForFunction(k => window.rings.length > k, first, { timeout: 25000 });
  await at(`/order/${id}/check`); await s.locator('.check').first().waitFor(); const quietFrom = await rings();
  // Half-checked bill survives leaving and a closed page
  const price = s.locator('.check input[inputmode=decimal]'); await price.first().click(); await s.keyboard.type('333'); await s.locator('.check').nth(1).locator('label.tall').click(); await s.getByText('मेरी दुकान में भी ख़त्म दिखाएँ').waitFor(); await shot('finished-too');
  await at('/khata'); await s.waitForTimeout(300); await s.reload(); await at(`/order/${id}/check`); await price.first().waitFor(); assert.equal(await price.first().inputValue(), '333'); assert.equal(await price.count(), 2, 'finished item still finished');
  await tap('ग्राहक को बिल भेजें'); await s.getByRole('heading', { name: 'ऑर्डर', exact: true }).waitFor(); assert.equal(await s.evaluate(() => localStorage['rw.bills']), '{}'); const mine = (await call('GET', '/my/items', shop)).items; assert.equal(mine.find(i => i.product_id === items[1].id).in_stock, 0); assert.equal(mine.find(i => i.product_id === items[0].id).in_stock, 1);
  assert.deepEqual(errs, []); console.log('Busy counter passed', { quietFrom }); await b.close(); process.exit();
})().catch(e => { console.error(e.stack.slice(0, 900)); process.exit(1); });
