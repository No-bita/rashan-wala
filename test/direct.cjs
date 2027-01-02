// Listed items only: a bill the shop changes, and khata orders. NODE_PATH=$(npm root -g) node test/direct.cjs <folder for pictures>
const { chromium } = require('playwright'), { spawn, execFileSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const out = process.argv[2], root = path.resolve(__dirname, '..'), base = 'http://localhost:4403', quiet = '--disable-warning=ExperimentalWarning';
const env = { ...process.env, DB_FILE: path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-')), 'a.db'), PORT: '4403', SHOP_CODE: 'cholesamosa' };
fs.mkdirSync(out, { recursive: true }); execFileSync('node', [quiet, 'test/sample.js', '--json', '--no-orders'], { cwd: root, env });
const srv = spawn('node', [quiet, 'server/index.js'], { cwd: root, env, stdio: 'ignore' }); process.on('exit', () => srv.kill());
(async () => {
  for (let i = 0; i < 50; i++) { try { if ((await fetch(base + '/api/me')).ok) break; } catch { /* starting */ } await new Promise(r => setTimeout(r, 100)); }
  await require('./all-day.cjs')(base, { 1000000001: 'cholesamosa', 1000000002: 'cholesamosa', 1000000003: 'cholesamosa' });
  const b = await chromium.launch(), errs = [];
  const phone = async () => { const p = await (await b.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2 })).newPage(); p.setDefaultTimeout(12000); p.on('pageerror', e => errs.push(e.message)); await p.goto(base); return p; };
  const tap = (p, n) => p.getByRole('button', { name: n, exact: true }).first().click(), tab = (p, n) => p.getByRole('navigation').getByRole('button', { name: n }).click();
  let n = 0; const shot = async (p, name) => { await p.waitForTimeout(400); await p.screenshot({ path: `${out}/${String(++n).padStart(2, '0')}-${name}.png` }); };
  const s = await phone(), c = await phone();
  const call = async (method, p, body, token = '') => { const r = await fetch(`${base}/api${p}`, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) }), d = await r.json(); if (!r.ok) throw new Error(`${p} ${r.status} ${JSON.stringify(d)}`); return d; };
  const shop = (await call('POST', '/login', { phone: '1000000001', code: 'cholesamosa' })).token, buyer = (await call('POST', '/join', { phone: '1000000077', name: 'गीता देवी', locality: 'main-road' })).token;
  await call('POST', '/my/password', { password: 'dukaan-1' }, shop);
  const fit = async p => { for (const w of [320, 390]) { await p.setViewportSize({ width: w, height: 844 }); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `sideways at ${w}`); } };
  const id = (await call('GET', '/shops', null, buyer)).find(x => /Gupta/.test(x.name)).id, item = (await call('GET', `/shops/${id}`, null, buyer)).items.find(i => i.in_stock), rs = n => `₹${(n / 100).toLocaleString('en-IN')}`;
  await s.evaluate(t => { localStorage['rw.token'] = JSON.stringify(t); localStorage['rw.role'] = '"shop"'; }, shop); await s.reload(); await c.evaluate(t => { localStorage['rw.token'] = JSON.stringify(t); }, buyer); await c.reload();
  const fill = async () => { await c.goto(`${base}/#/shop/${id}`); await c.locator('.row .btn.small').first().click(); await tap(c, 'टोकरी देखें'); await tap(c, 'आगे बढ़ें'); await c.getByText('दुकान से लेंगे').first().click(); }, first = async () => (await call('GET', '/orders', null, buyer))[0];
  const sends = async n => { await c.locator('.go b', { hasText: new RegExp(`^${rs(n)}$`) }).waitFor(); await tap(c, 'ऑर्डर भेजें'); };
  // The price rises while they are choosing: they see the new total before anything is sent
  await fill(); await c.getByText('नकद', { exact: true }).click(); await fit(c); await shot(c, 'pay-and-send'); const got = await call('GET', '/my/items', null, shop), mine = got.items.find(i => i.product_id === item.id) || got.items[0], was = mine.price;
  await call('PATCH', `/my/items/${mine.id}`, { price: was + 500 }, shop); await sends(was); await c.getByText('दाम या सामान बदल गया है').waitFor(); assert.equal((await call('GET', '/orders', null, buyer)).length, 0);
  await sends(was + 500); await c.getByText('दुकानदार जल्द ही इसे मंज़ूर करेंगे।').waitFor(); await fit(c); await shot(c, 'sent');
  // One tap accepts it from the main screen; then, while packing, the shop changes the price
  await s.getByText('नए ऑर्डर: 1').waitFor(); await s.waitForTimeout(1100); await fit(s); await shot(s, 'shop-new-order'); await tap(s, 'ऑर्डर मंज़ूर करें'); await s.getByText('पैक करने हैं: 1').waitFor(); assert.equal((await first()).status, 'approved'); await c.getByText('पैक कर रहे हैं').or(c.getByText('पैक हो रहा')).first().waitFor().catch(() => {}); await shot(c, 'accepted');
  await s.waitForTimeout(1100); await fit(s); await shot(s, 'shop-to-pack'); await tap(s, 'कुछ बदलना है'); assert.ok(await s.getByRole('button', { name: 'कुछ नहीं बदला' }).isDisabled()); await s.locator('.check input[inputmode=decimal]').first().fill('10'); await shot(s, 'shop-changes'); await tap(s, 'ग्राहक को बिल भेजें');
  await c.getByText('दुकानदार ने आपके ऑर्डर में बदलाव किया है').waitFor(); await fit(c); await shot(c, 'changed-bill'); await tap(c, '₹10 का बिल मंज़ूर करें'); await s.getByRole('heading', { name: 'पैक करने हैं' }).or(s.getByText('पैक करने हैं: 1')).first().waitFor(); assert.deepEqual([(await first()).status, (await first()).method], ['approved', 'cash']);
  await call('POST', `/my/orders/${(await first()).id}/pack`, {}, shop);
  // Khata: the shopkeeper sees what is due, then says yes to one and no to the next
  await call('POST', '/my/khata', { phone: '1000000077', name: 'गीता देवी', limit: 200000 }, shop); await call('PATCH', `/my/items/${mine.id}`, { price: was }, shop); await s.goto(`${base}/#/`);
  for (const yes of [true, false]) {
    await fill(); await c.reload(); await c.getByText('दुकान से लेंगे').first().click(); if (yes) await tap(c, 'बदलें: आप भुगतान कैसे करेंगे?'); if (yes) await c.getByText('बाकी सीमा').click(); if (yes) { await fit(c); await shot(c, 'khata-at-checkout'); } await sends(was); await c.getByText('दुकानदार जल्द ही इसे मंज़ूर करेंगे।').waitFor();
    await s.getByText('नए ऑर्डर: 1').waitFor(); await s.getByText(/अभी उधार/).waitFor(); await s.waitForTimeout(1100); await fit(s); if (yes) { await shot(s, 'shop-khata'); await tap(s, 'हाँ, खाते पर दें'); await s.getByText('पैक करने हैं: 1').waitFor(); assert.equal((await first()).status, 'approved'); await call('POST', `/my/orders/${(await first()).id}/pack`, {}, shop); }
    else { await tap(s, 'ऑर्डर मना करें'); await s.getByText('इस बार खाते पर नहीं').click(); await shot(s, 'shop-says-no'); await s.locator('form').getByRole('button', { name: 'ऑर्डर मना करें' }).click(); await c.getByText('इस बार खाते पर नहीं').waitFor(); assert.equal((await first()).status, 'rejected'); }
  }
  // A new customer: the price rises during sign-up. They go back, see the new total, and are not asked for their name again
  const w = await phone(); await w.goto(`${base}/#/shop/${id}`); await w.locator('.row .btn.small').first().click(); await tap(w, 'टोकरी देखें'); await tap(w, 'आगे बढ़ें'); await w.getByText('दुकान से लेंगे').click(); await tap(w, 'आगे बढ़ें'); await w.getByText('भुगतान का तरीका चुनें').waitFor(); await w.getByText('यूपीआई', { exact: true }).click(); await tap(w, 'आगे बढ़ें');
  await w.getByLabel('आपका नाम').fill('सोनू'); await w.getByLabel('फ़ोन नंबर').fill('1000000088'); await w.getByText('मेन रोड, कटिहार').click(); await fit(w); await w.evaluate(() => scrollTo(0, 0)); await shot(w, 'sign-up-with-payment'); await call('PATCH', `/my/items/${mine.id}`, { price: was + 700 }, shop); await tap(w, `${rs(was)} का ऑर्डर भेजें`);
  await w.getByText('दाम या सामान बदल गया है').waitFor(); await shot(w, 'price-changed-in-sign-up'); await w.locator('.go b', { hasText: rs(was + 700) }).waitFor(); await tap(w, 'ऑर्डर भेजें'); await w.getByText('दुकानदार जल्द ही इसे मंज़ूर करेंगे।').waitFor();
  assert.deepEqual(errs, []); console.log('Direct orders passed'); await b.close(); process.exit();
})().catch(e => { console.error(e.message.slice(0, 600)); process.exit(1); });
