// The mistakes that would cost a shopkeeper money: missed approvals, double udhar, joined prices, wrong bills, wrong khata entries.
// NODE_PATH=$(npm root -g) node test/shopkeeper.cjs <folder for pictures>
const { chromium } = require('playwright'), { spawn, execFileSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const out = process.argv[2], root = path.resolve(__dirname, '..'), base = 'http://localhost:4399', quiet = '--disable-warning=ExperimentalWarning';
const env = { ...process.env, DB_FILE: path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-')), 'a.db'), PORT: '4399', SHOP_CODE: 'cholesamosa' };
fs.mkdirSync(out, { recursive: true }); execFileSync('node', [quiet, 'test/sample.js', '--json', '--no-orders'], { cwd: root, env });
const srv = spawn('node', [quiet, 'server/index.js'], { cwd: root, env, stdio: 'ignore' }); process.on('exit', () => srv.kill());
const call = async (method, url, token, body) => { const r = await fetch(`${base}/api${url}`, { method, headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) }); assert.ok(r.ok, url); return r.json(); };
(async () => {
  for (let i = 0; i < 50; i++) { try { if ((await fetch(base + '/api/me')).ok) break; } catch { /* starting */ } await new Promise(r => setTimeout(r, 100)); }
  const shop = (await call('POST', '/login', null, { phone: '1000000001', code: 'cholesamosa' })).token, buyer = (await call('POST', '/join', null, { phone: '1000000079', name: 'गीता देवी', locality: 'main-road' })).token;
  await call('POST', '/my/password', shop, { password: 'dukaan-1' });
  await require('./all-day.cjs')(base, { 1000000001: 'cholesamosa', 1000000002: 'cholesamosa', 1000000003: 'cholesamosa' });
  const b = await chromium.launch(), errs = [];
  const phone = async (token, role) => { const p = await (await b.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, hasTouch: true })).newPage(); p.setDefaultTimeout(12000); p.on('pageerror', e => errs.push(e.message)); await p.addInitScript(([t, r]) => { localStorage['rw.token'] = JSON.stringify(t); localStorage['rw.role'] = JSON.stringify(r); }, [token, role]); await p.goto(base); return p; };
  const tap = (p, n) => p.getByRole('button', { name: n, exact: true }).first().click(), at = (p, u) => p.goto(`${base}/#${u}`), alert = (p, x) => p.locator('[popover]').getByText(x).waitFor();
  let n = 0; const shot = async (p, name) => { await p.waitForTimeout(400); await p.screenshot({ path: `${out}/${++n}-${name}.png` }); };
  const s = await phone(shop, 'shop');
  const item = (await call('GET', '/shops/1', buyer)).items[0], order = async key => (await call('POST', '/orders', buyer, { key, shopId: 1, lines: [{ productId: item.product_id ?? item.id, qty: 2 }], fulfilment: 'pickup' })).id;

  // Tapping an old price and typing replaces it, by mouse and by finger; a second tap only places the cursor
  await at(s, '/items'); const price = s.getByRole('dialog').locator('[name=price]');
  for (const how of ['click', 'tap']) { await s.getByText('दाम बदलें').first().click(); await price[how](); await s.keyboard.type('30'); assert.equal(await price.inputValue(), '30', how); await price[how](); await s.keyboard.type('5'); assert.equal((await price.inputValue()).length, 3, 'second tap adds'); await s.keyboard.press('Escape'); await price.waitFor({ state: 'detached' }); }

  // A sent bill can be corrected; the customer is told and sees the new one
  const id = await order('a'); await at(s, `/order/${id}/check`); const each = s.locator('.check input[inputmode=decimal]').first(); await each.click(); await s.keyboard.type('300'); assert.equal(await each.inputValue(), '300'); await tap(s, 'ग्राहक को बिल भेजें');
  const c = await phone(buyer, 'buy'); await at(c, `/order/${id}`); await c.getByText('₹600').first().waitFor(); await c.getByText('नकद', { exact: true }).click();
  await tap(s, 'बिल बदलें'); await each.click(); await s.keyboard.type('250'); await shot(s, 'change-bill'); await tap(s, 'ग्राहक को बिल भेजें'); await alert(c, 'पक्का बिल जाँचें'); await c.getByText('₹500').first().waitFor();
  // The customer approves: the shop is told, and the main screen says what to do
  await at(s, '/'); await s.getByText('ऐप बंद हो, तब भी').waitFor(); await tap(c, '₹500 का बिल मंज़ूर करें'); await alert(s, `ऑर्डर ${id}: बिल मंज़ूर हुआ। अब पैक करें`); await s.getByText('पैक करने हैं: 1').waitFor(); await shot(s, 'approved'); await s.waitForTimeout(3600); await shot(s, 'to-pack');
  await s.getByText('पैक करने हैं: 1').click(); await s.getByRole('button', { name: 'पैक हो गया' }).waitFor();
  // The customer cancels while the shop is packing
  await call('POST', `/orders/${id}/cancel`, buyer); await alert(s, `ऑर्डर ${id}: ग्राहक ने रद्द कर दिया`); await s.getByText('सामान न दें').waitFor(); await s.waitForTimeout(3600); await shot(s, 'cancelled'); assert.equal(await s.getByRole('button', { name: 'पैक हो गया' }).count(), 0);

  // The reply is lost after the udhar is saved. Trying again must not add it twice; a new one afterwards must count
  const k = async () => call('GET', `/my/khata/${(await call('GET', '/my/khata', shop)).find(x => x.status === 'approved' && x.due > 0).customer_id}`, shop), was = await k(); let lost = 0;
  await s.route('**/entries', async r => { if (lost++) return r.continue(); await r.fetch(); await r.abort(); });
  await at(s, `/khata/${was.customer_id}`); const add = async amount => { await tap(s, 'उधार जोड़ें'); await s.getByLabel('रकम').fill(amount); await s.getByRole('dialog').getByRole('button', { name: 'सेव करें' }).click(); };
  await add('100'); await alert(s, 'इंटरनेट नहीं है'); assert.equal((await k()).due, was.due + 10000); await s.waitForTimeout(500); await s.getByRole('dialog').getByRole('button', { name: 'सेव करें' }).click(); await s.getByRole('dialog').waitFor({ state: 'detached' }); assert.equal((await k()).due, was.due + 10000, 'saved once');
  await add('100'); await s.getByRole('dialog').waitFor({ state: 'detached' }); assert.equal((await k()).due, was.due + 20000, 'a second real one counts');
  // Closing the sheet after a lost reply, seeing the entry in the list, then adding another
  lost = 0; await add('10'); await alert(s, 'इंटरनेट नहीं है'); await s.waitForTimeout(500); await s.keyboard.press('Escape'); await s.getByRole('dialog').waitFor({ state: 'detached' }); await add('10'); await s.getByRole('dialog').waitFor({ state: 'detached' }); assert.equal((await k()).due, was.due + 22000);
  // Correcting an entry asks for the right amount
  const before = await k(), wrong = before.entries.find(e => e.amount === 10000 && !e.reversed); await s.locator('.rows > div', { hasText: '₹100' }).first().getByRole('button', { name: 'सुधारें' }).click(); const right = s.getByRole('dialog').locator('[name=amount]'); await right.click(); await s.keyboard.type('80'); assert.equal(await right.inputValue(), '80'); await shot(s, 'correct-entry'); await tap(s, 'सही रकम सेव करें'); await s.getByRole('dialog').waitFor({ state: 'detached' });
  const after = await k(); assert.equal(after.due, before.due - 2000); assert.equal(after.entries.length, before.entries.length + 2); assert.ok(wrong && after.entries[0].amount === 8000); await shot(s, 'corrected');
  assert.deepEqual(errs, []); console.log('Shopkeeper passed'); await b.close(); process.exit();
})().catch(e => { console.error(e.stack.slice(0, 900)); process.exit(1); });
