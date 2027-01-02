// One item's whole life, on two phones: the shopkeeper adds it, a new customer finds and orders it, pays, and gets it.
// NODE_PATH=$(npm root -g) node test/order.cjs <folder for pictures>
const { chromium } = require('playwright'), { spawn, execFileSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const out = process.argv[2], root = path.resolve(__dirname, '..'), base = 'http://localhost:4395', quiet = '--disable-warning=ExperimentalWarning';
const env = { ...process.env, DB_FILE: path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-')), 'a.db'), PORT: '4395', SHOP_CODE: 'cholesamosa' };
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
  // Shopkeeper: log in, add an item that is not in the ready list
  await tap(s, 'क्या आपकी दुकान है?'); await s.getByLabel('फ़ोन नंबर').fill('1000000001'); await tap(s, 'आगे बढ़ें'); await s.getByLabel('आपका कोड', { exact: true }).fill('cholesamosa'); await tap(s, 'अपनी दुकान खोलें'); await s.getByLabel('नया पासवर्ड', { exact: true }).fill('dukaan-1'); await tap(s, 'पासवर्ड सेव करें');
  await tap(s, 'सामान जोड़ें'); await s.getByPlaceholder('सामान खोजें').fill('सत्तू'); await tap(s, 'सूची में नहीं है? ख़ुद जोड़ें');
  await s.getByLabel('मात्रा').fill('1'); await s.locator('[name=price]').fill('120'); await shot(s, 'shop-adds-item'); await tap(s, 'सेव करें'); await s.getByPlaceholder('सामान खोजें').or(s.getByText('सत्तू')).first().waitFor();
  // Customer: finds it from the first screen, orders two
  await c.getByPlaceholder('दुकान या सामान खोजें').fill('सत्तू'); await c.locator('button.row', { hasText: '₹120' }).waitFor(); await shot(c, 'customer-finds-item'); await c.locator('button.row', { hasText: '₹120' }).click();
  await c.getByRole('button', { name: /^जोड़ें: सत्तू/ }).click(); await c.locator('.stepper button').last().click(); await shot(c, 'customer-adds-two'); await tap(c, 'टोकरी देखें'); await tap(c, 'आगे बढ़ें');
  await c.getByLabel('घर का नंबर, गली या परिवार का नाम').fill('मकान 9, मेन रोड'); await tap(c, 'आगे बढ़ें'); await c.getByText('भुगतान का तरीका चुनें').waitFor(); await c.getByText('यूपीआई', { exact: true }).click(); await shot(c, 'customer-chooses-upi'); await tap(c, 'आगे बढ़ें'); await c.getByLabel('आपका नाम').fill('गीता देवी'); await c.getByLabel('फ़ोन नंबर').fill('1000000077'); await c.getByText('मेन रोड, कटिहार').click(); await c.getByRole('button', { name: /का ऑर्डर भेजें$/ }).click(); await c.getByText('दुकानदार जल्द ही इसे मंज़ूर करेंगे।').waitFor(); await c.getByText('₹240').first().waitFor(); await shot(c, 'order-sent');
  // Shopkeeper: accepts it with one tap, and the customer is not asked again
  await s.goto(`${base}/#/orders`); await tap(s, 'देखें और मंज़ूर करें'); await s.getByText('सत्तू').first().waitFor(); await s.getByText('भुगतान: यूपीआई · ₹240').waitFor(); await shot(s, 'shop-accepts'); await tap(s, 'ऑर्डर मंज़ूर करें');
  await tap(s, 'पैक हो गया'); const code = await c.locator('.codebox b').innerText(); await shot(c, 'customer-code');
  await tap(s, 'सामान सौंपें'); await s.locator('input.code').fill(code); await shot(s, 'shop-handover'); await tap(s, 'ऑर्डर पूरा करें'); await c.getByRole('heading', { name: 'सामान मिल गया' }).first().waitFor(); await shot(c, 'customer-received');
  await tab(c, 'ऑर्डर'); await c.getByText('₹240').first().waitFor();
  const token = JSON.parse(await c.evaluate(() => localStorage.getItem('rw.token'))), [o] = await (await fetch(base + '/api/orders', { headers: { authorization: `Bearer ${token}` } })).json();
  assert.deepEqual([o.status, o.method, o.payment_state, o.total, o.lines.length], ['done', 'upi', 'confirmed', 24000, 1]); assert.deepEqual(errs, []);
  console.log('Item to paid order passed'); await b.close(); process.exit();
})().catch(e => { console.error(e.message.slice(0, 600)); process.exit(1); });
