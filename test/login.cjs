// The number decides: customer, new, shop, or both. NODE_PATH=$(npm root -g) node test/login.cjs <folder for pictures>
const { chromium } = require('playwright'), { spawn, execFileSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const out = process.argv[2], root = path.resolve(__dirname, '..'), base = 'http://localhost:4404', quiet = '--disable-warning=ExperimentalWarning';
const env = { ...process.env, DB_FILE: path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-')), 'a.db'), PORT: '4404', SHOP_CODE: 'cholesamosa' };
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
  const call = async (method, p, body, token = '') => { const r = await fetch(`${base}/api${p}`, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) }); return r.json(); };
  const fit = async p => { for (const w of [320, 390]) { await p.setViewportSize({ width: w, height: 844 }); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `sideways at ${w}`); } }, num = async (p, v) => { await p.getByLabel('फ़ोन नंबर').fill(v); await tap(p, 'आगे बढ़ें'); };
  await call('POST', '/join', { phone: '1000000091', name: 'गीता देवी' });
  // From Khata: a known customer is in with the number alone, and stays on the page
  await c.goto(`${base}/#/khata`); await fit(c); await shot(c, 'number'); await num(c, '1000000091'); await c.getByLabel('फ़ोन नंबर').waitFor({ state: 'detached' }); assert.ok(c.url().endsWith('/khata'));
  // A new number is asked for a name, and can go back to correct the number
  const w = await phone(); await w.goto(`${base}/#/me`); await num(w, '1000000092'); await w.getByLabel('आपका नाम').waitFor(); await fit(w); await shot(w, 'new-name'); await tap(w, 'नंबर बदलें'); assert.equal(await w.getByLabel('फ़ोन नंबर').inputValue(), '1000000092'); await num(w, '1000000093'); await w.getByLabel('आपका नाम').fill('सोनू'); await w.getByText('मेन रोड, कटिहार').click(); await tap(w, 'आगे बढ़ें'); await w.getByRole('heading', { name: 'सोनू' }).waitFor(); await shot(w, 'profile');
  // A shop's number typed on the customer side goes to the code, then to a password of its own
  await s.goto(`${base}/#/me`); await num(s, '1000000001'); await s.getByLabel('आपका कोड', { exact: true }).waitFor(); await fit(s); await shot(s, 'shop-code'); await s.getByLabel('आपका कोड', { exact: true }).fill('nope'); await tap(s, 'अपनी दुकान खोलें'); await s.getByText('फ़ोन नंबर या कोड गलत है').waitFor(); await s.getByLabel('आपका कोड', { exact: true }).fill('cholesamosa'); await tap(s, 'अपनी दुकान खोलें');
  const pass = s.getByLabel('नया पासवर्ड', { exact: true }); await pass.fill('123456'); await fit(s); await tap(s, 'पासवर्ड सेव करें'); await s.getByText('यह पासवर्ड आसानी से पता चल सकता है').waitFor(); await shot(s, 'too-easy'); await pass.fill('gupta-ji'); await shot(s, 'own-password'); await tap(s, 'पासवर्ड सेव करें'); await s.getByRole('heading', { name: 'गुप्ता किराना स्टोर' }).waitFor();
  // Changed from My shop
  await tab(s, 'मेरी दुकान'); await tap(s, 'पासवर्ड बदलें'); await s.getByLabel('नया पासवर्ड', { exact: true }).fill('nayi-dukaan'); await shot(s, 'change-password'); await tap(s, 'पासवर्ड सेव करें'); await s.getByText('पासवर्ड बदल गया').waitFor();
  // The same number has also ordered as a customer: now it is both, and is asked
  await call('POST', '/join', { phone: '1000000001' }); const b2 = await phone(); await tap(b2, 'क्या आपकी दुकान है?'); await fit(b2); await shot(b2, 'shop-side-number'); await num(b2, '1000000001'); await b2.getByText('आपको ख़रीदना है या बेचना है?').waitFor(); await fit(b2); await shot(b2, 'buy-or-sell');
  await b2.getByRole('button', { name: /^ख़रीदना है/ }).click(); await b2.getByText('श्री राम जनरल स्टोर').waitFor(); await tab(b2, 'प्रोफ़ाइल'); await b2.getByText('10000 00001').waitFor();
  // Already logged in to buy, and now wants the shop: straight to the password, which can be shown
  await b2.getByRole('button', { name: /दुकानदार मोड में जाएँ/ }).click(); await tap(b2, 'आगे बढ़ें'); const own = b2.getByLabel('आपका पासवर्ड', { exact: true }); await own.fill('nayi-dukaan'); assert.equal(await own.getAttribute('type'), 'password'); await tap(b2, 'दिखाएँ'); assert.equal(await own.getAttribute('type'), 'text'); await fit(b2); await shot(b2, 'password'); await tap(b2, 'अपनी दुकान खोलें'); await b2.getByRole('heading', { name: 'गुप्ता किराना स्टोर' }).waitFor();
  // No shop on this number
  const x = await phone(); await tap(x, 'क्या आपकी दुकान है?'); await num(x, '1000000094'); await x.getByText('इस नंबर पर अभी कोई दुकान नहीं है').waitFor(); await fit(x); await shot(x, 'no-shop'); await x.getByRole('button', { name: /^अपनी दुकान खोलें/ }).click(); assert.equal(await x.getByLabel('फ़ोन नंबर').inputValue(), '1000000094'); await x.getByLabel('आपका नाम').fill('नया दुकानदार'); await tap(x, 'कोड माँगें'); await x.getByText('आपकी माँग पहुँच गई').waitFor(); await shot(x, 'asked');
  assert.deepEqual(errs, []); console.log('Login passed'); await b.close(); process.exit();
})().catch(e => { console.error(e.message.slice(0, 600)); process.exit(1); });
