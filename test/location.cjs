// Giving (or refusing) the phone's location, and ordering with only a location, no area.
// NODE_PATH=$(npm root -g) node test/location.cjs <folder for pictures>
const { chromium } = require('playwright'), { spawn, execFileSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const out = process.argv[2], root = path.resolve(__dirname, '..'), base = 'http://localhost:4397', quiet = '--disable-warning=ExperimentalWarning';
const env = { ...process.env, DB_FILE: path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-')), 'a.db'), PORT: '4397', SHOP_CODE: 'cholesamosa' };
fs.mkdirSync(out, { recursive: true }); execFileSync('node', [quiet, 'test/sample.js', '--json', '--no-orders'], { cwd: root, env });
const srv = spawn('node', [quiet, 'server/index.js'], { cwd: root, env, stdio: 'ignore' }); process.on('exit', () => srv.kill());
const KATIHAR = { latitude: 25.5393, longitude: 87.5713, accuracy: 30 };
const call = async (method, url, token, body) => { const r = await fetch(`${base}/api${url}`, { method, headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) }); assert.ok(r.ok, url); return r.json(); };
(async () => {
  for (let i = 0; i < 50; i++) { try { if ((await fetch(base + '/api/me')).ok) break; } catch { /* starting */ } await new Promise(r => setTimeout(r, 100)); }
  await require('./all-day.cjs')(base, { 1000000001: 'cholesamosa', 1000000002: 'cholesamosa', 1000000003: 'cholesamosa' });
  const b = await chromium.launch(), errs = [];
  const phone = async ({ at, fake, token }) => { const p = await (await b.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, permissions: at ? ['geolocation'] : [], geolocation: at })).newPage(); p.setDefaultTimeout(12000); p.on('pageerror', e => errs.push(e.message));
    if (fake) await p.addInitScript(`navigator.geolocation.getCurrentPosition = ${fake}`); if (token) await p.addInitScript(t => { localStorage['rw.token'] = JSON.stringify(t); }, token); await p.goto(base); return p; };
  const tap = (p, n) => p.getByRole('button', { name: n, exact: true }).first().click(), shot = async (p, name) => { await p.waitForTimeout(400); await p.screenshot({ path: `${out}/${name}.png` }); };
  const ask = async p => { await p.getByRole('button', { name: /अपना इलाक़ा चुनें/ }).click(); await tap(p, 'मेरी अभी की जगह लें'); };
  const here = p => p.getByRole('button', { name: /आपकी अभी की जगह/ });

  // A new customer gives only a location and orders all the way through
  const c = await phone({ at: KATIHAR }); await ask(c); await here(c).waitFor(); await c.getByText(/100 मीटर दूर/).waitFor(); await shot(c, '1-home-after-location');
  await here(c).click(); await shot(c, '2-place-again'); await tap(c, 'आगे बढ़ें'); await here(c).waitFor();
  await c.waitForTimeout(200); await c.reload(); await here(c).waitFor(); await c.getByText('गुप्ता किराना स्टोर').click(); await c.getByRole('button', { name: /^जोड़ें: / }).first().click(); await tap(c, 'टोकरी देखें'); await tap(c, 'आगे बढ़ें');
  await c.getByLabel('घर का नंबर, गली या परिवार का नाम').fill('मकान 9, मेन रोड'); await c.getByText('नकद', { exact: true }).click(); await tap(c, 'आगे बढ़ें'); await c.getByLabel('आपका नाम').fill('गीता देवी'); await c.getByLabel('फ़ोन नंबर').fill('1000000078'); assert.equal(await c.getByRole('radiogroup').count(), 0, 'area not asked again'); await shot(c, '3-sign-up'); await c.getByRole('button', { name: /का ऑर्डर भेजें$/ }).click(); await c.getByText('दुकानदार जल्द ही इसे मंज़ूर करेंगे।').waitFor();
  const shop = (await call('POST', '/login', null, { phone: '1000000001', code: 'cholesamosa' })).token, [o] = await call('GET', '/my/orders', shop);
  assert.equal(o.address, 'मकान 9, मेन रोड'); assert.ok(!/25\.5393|87\.5713/.test(JSON.stringify(o)) && !/"(lat|lng|accuracy)"/.test(JSON.stringify({ ...o, shop: 0 })), 'shopkeeper never sees the position');
  await call('POST', `/my/orders/${o.id}/quote`, shop, { lines: o.lines.map(l => ({ id: l.id, available: true, qty: l.qty, price: 5000 })) }); await c.getByText('नकद', { exact: true }).click(); await c.getByRole('button', { name: /का बिल मंज़ूर करें/ }).click();
  await c.waitForTimeout(500); await call('POST', `/my/orders/${o.id}/pack`, shop); const code = await c.locator('.codebox b').innerText(); await call('POST', `/my/orders/${o.id}/handover`, shop, { code, method: 'cash' }); await c.getByRole('heading', { name: 'सामान मिल गया' }).first().waitFor();
  await c.goto(`${base}/#/`); await here(c).waitFor(); await here(c).click(); await tap(c, 'मेरी जगह हटाएँ'); await c.getByText('यह ज़रूरी नहीं है।').waitFor(); assert.ok(await c.getByRole('button', { name: 'आगे बढ़ें', exact: true }).isDisabled());

  // The phone never answers, not even to ask: an area can be chosen meanwhile, and the wait ends by itself
  const silent = (async () => {
    const h = await phone({ fake: '() => {}' }), since = Date.now(); await ask(h); await h.getByText('फ़ोन से आपकी जगह नहीं मिली').waitFor({ timeout: 32000 }); assert.ok(Date.now() - since < 30000); assert.ok(await h.getByRole('button', { name: 'मेरी अभी की जगह लें' }).isEnabled()); await shot(h, '8-no-answer');
    await tap(h, 'मेरी अभी की जगह लें'); await h.locator('label.row', { hasText: 'मेन रोड, कटिहार' }).click(); await tap(h, 'आगे बढ़ें'); await h.getByRole('button', { name: /मेन रोड, कटिहार/ }).first().waitFor();
  })(); silent.catch(() => {});
  // Already signed up
  const { token } = await call('POST', '/join', null, { phone: '1000000088', name: 'x' }), d = await phone({ at: KATIHAR, token }); await ask(d); await here(d).waitFor(); await d.getByText(/100 मीटर दूर/).waitFor();
  // Far from every shop: a readable distance, not called "near you"
  const f = await phone({ at: { latitude: 12.97, longitude: 77.59, accuracy: 30 } }); await ask(f); await here(f).waitFor(); await f.getByText(/1,745 किलोमीटर दूर/).first().waitFor(); assert.equal(await f.getByText('आपके पास की दुकानें').count(), 0); await shot(f, '4-far-away');
  // Exact position fails indoors, the rougher one works
  const g = await phone({ fake: '(ok, no, o) => setTimeout(() => o.enableHighAccuracy ? no({ code: 3 }) : ok({ coords: { latitude: 25.539, longitude: 87.571, accuracy: 400 } }), 50)' }); await ask(g); await here(g).waitFor();
  // Refused, never found, or too rough: say so, stay put, and an area still works
  for (const [k, fake, msg] of [['5-refused', '(ok, no) => no({ code: 1 })', /जगह.*इजाज़त|जगह.*नहीं/], ['6-not-found', '(ok, no) => no({ code: 2 })', 'आपकी जगह नहीं मिल पाई'], ['7-too-rough', 'ok => ok({ coords: { latitude: 25.5, longitude: 87.5, accuracy: 5000 } })', 'आपकी जगह नहीं मिल पाई']]) {
    const p = await phone({ fake }); await ask(p); await p.getByText(msg).first().waitFor(); await shot(p, k); await p.locator('label.row', { hasText: 'मेन रोड, कटिहार' }).click(); await tap(p, 'आगे बढ़ें'); await p.getByRole('button', { name: /मेन रोड, कटिहार/ }).first().waitFor(); }
  await silent;
  assert.deepEqual(errs, []); console.log('Location passed'); await b.close(); process.exit();
})().catch(e => { console.error(e.message.slice(0, 700)); process.exit(1); });
