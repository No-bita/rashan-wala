// Closing time on the shopkeeper's phone, and handing over when the code is wrong or missing.
// NODE_PATH=$(npm root -g) node test/closing.cjs <folder for pictures>
const { chromium } = require('playwright'), { spawn, execFileSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const out = process.argv[2], root = path.resolve(__dirname, '..'), base = 'http://localhost:4400', quiet = '--disable-warning=ExperimentalWarning';
const env = { ...process.env, DB_FILE: path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-')), 'a.db'), PORT: '4400', SHOP_CODE: 'cholesamosa', TEAM_CODE: 'closing-team' };
fs.mkdirSync(out, { recursive: true }); execFileSync('node', [quiet, 'test/sample.js', '--json', '--no-orders'], { cwd: root, env });
const srv = spawn('node', [quiet, 'server/index.js'], { cwd: root, env, stdio: 'ignore' }); process.on('exit', () => srv.kill());
const call = async (method, url, token, body) => { const r = await fetch(`${base}/api${url}`, { method, headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) }); assert.ok(r.ok, url); return r.json(); };
const half = h => { const d = new Date(Date.now() + 19_800_000 + h * 36e5); return `${d.toISOString().slice(11, 13)}:00`; }; // the India hour, h hours from now
(async () => {
  for (let i = 0; i < 50; i++) { try { if ((await fetch(base + '/api/me')).ok) break; } catch { /* starting */ } await new Promise(r => setTimeout(r, 100)); }
  const shop = (await call('POST', '/login', null, { phone: '1000000001', code: 'cholesamosa' })).token, buyer = (await call('POST', '/join', null, { phone: '1000000079', name: 'गीता देवी', locality: 'main-road' })).token;
  await call('POST', '/my/password', shop, { password: 'dukaan-1' });
  const hours = (opens, closes) => call('PUT', '/my/shop', shop, { nameHi: 'गुप्ता किराना स्टोर', name: 'Gupta Kirana Store', landmark: 'शिव मंदिर के पास', locality: 'main-road', delivers: true, opens, closes });
  const b = await chromium.launch(), errs = [];
  const phone = async (token, role, time) => { const x = await b.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, timezoneId: 'America/New_York' }); if (time) await x.clock.install({ time }); const p = await x.newPage(); p.setDefaultTimeout(12000); p.on('pageerror', e => errs.push(e.message)); await p.addInitScript(([t, r]) => { localStorage['rw.token'] = JSON.stringify(t); localStorage['rw.role'] = JSON.stringify(r); }, [token, role]); await p.goto(base); return p; };
  const tap = (p, n) => p.getByRole('button', { name: n, exact: true }).first().click(), at = (p, u) => p.goto(`${base}/#${u}`), alert = (p, x) => p.locator('[popover]').getByText(x).waitFor();
  let n = 0; const shot = async (p, name) => { await new Promise(r => setTimeout(r, 400)); await p.screenshot({ path: `${out}/${++n}-${name}.png` }); };

  // Closing time. Only this phone's clock is moved: 8:59 pm in India, then 9:00, then 9:31
  await hours('07:00', '21:30'); const s = await phone(shop, 'shop', new Date('2026-12-30T20:59:00+05:30')); await s.getByText('दुकान खुली है').waitFor(); assert.equal(await s.getByText('मिनट में बंद').count(), 0); await at(s, '/items'); await s.getByText('मेरा सामान').first().waitFor();
  await s.clock.fastForward(65_000); await alert(s, 'रात 9:30 बजे से नए ऑर्डर बंद होंगे'); await shot(s, 'warning-anywhere'); await at(s, '/'); await s.getByText('दुकान 30 मिनट में बंद होगी').waitFor(); await s.clock.fastForward(5000); await shot(s, 'closing-soon');
  await s.clock.fastForward(31 * 60_000); await s.getByText('सुबह 7 बजे अपने आप खुलेगी').waitFor(); assert.equal(await s.getByText('मिनट में बंद').count(), 0); await shot(s, 'closed'); await tap(s, 'समय बदलें'); await s.locator('[name=closes]').waitFor();
  await s.clock.fastForward(9.6 * 36e5); await at(s, '/'); await s.getByText('दुकान खुली है').waitFor(); await s.context().close();

  // What a customer sees outside the hours (real time)
  await hours(half(3), half(6)); const c = await phone(buyer, 'buy'); await at(c, '/shop/1'); await c.getByText('अभी बंद है').first().waitFor(); await shot(c, 'customer-closed');
  // On the list only the closed shop is marked, and it comes after the open ones
  await at(c, '/'); const cards = c.locator('.card.shop'); await cards.first().waitFor(); const texts = await cards.allInnerTexts(); assert.ok(texts.length > 1); assert.match(texts.find(x => /गुप्ता/.test(x)), /अभी बंद है/); assert.doesNotMatch(texts.join(), /जाँची हुई|अभी खुली है/); { const shut = texts.map(x => /अभी बंद है/.test(x)); assert.deepEqual(shut, [...shut].sort((a, b) => a - b)); } await shot(c, 'list-closed');
  await hours('00:00', '00:00'); const item = (await call('GET', '/shops/1', buyer)).items[0];
  const packed = async key => { const id = (await call('POST', '/orders', buyer, { key, shopId: 1, lines: [{ productId: item.id, qty: 1 }], fulfilment: 'pickup' })).id; await call('POST', `/my/orders/${id}/quote`, shop, { lines: (await call('GET', `/orders/${id}`, buyer)).lines.map(l => ({ id: l.id, available: true, qty: 1, price: 5000 })) }); await call('POST', `/orders/${id}/approve`, buyer, { method: 'cash', total: 5000 }); await call('POST', `/my/orders/${id}/pack`, shop); return id; };
  // Wrong codes count down, then lock; the shop can still finish, and both sides see how
  const id = await packed('a'), { code } = await call('GET', `/orders/${id}`, buyer), wrong = code === '1111' ? '2222' : '1111'; await c.reload(); await at(c, `/order/${id}`); await c.getByText('बिल के हिसाब से सिर्फ़ ₹50 दें।').waitFor(); await shot(c, 'check-before-code');
  const h = await phone(shop, 'shop'); await at(h, `/order/${id}/hand`); const box = h.locator('input.code'); await box.fill(wrong);
  for (const x of [/4 मौक़े बाकी/, /3 मौक़े बाकी/, /2 मौक़े बाकी/, /सिर्फ़ 1 मौक़ा बाकी/]) { await tap(h, 'ऑर्डर पूरा करें'); await alert(h, x); if (/3/.test(x)) await shot(h, 'tries-left'); } await tap(h, 'ऑर्डर पूरा करें'); await alert(h, '10 मिनट रुकें'); await shot(h, 'locked');
  await tap(h, 'ग्राहक के पास कोड नहीं है?'); await shot(h, 'without-code'); await tap(h, 'अभी नहीं'); assert.equal((await call('GET', `/orders/${id}`, buyer)).status, 'packed'); await tap(h, 'ग्राहक के पास कोड नहीं है?'); await tap(h, 'सामान दे दिया, पूरा करें');
  await alert(c, `ऑर्डर ${id}: दुकानदार ने आपके कोड के बिना पूरा किया`); await c.getByText('सामान नहीं मिला?').waitFor(); await c.getByRole('heading', { name: 'पूरा हुआ' }).waitFor(); await c.waitForTimeout(3600); await shot(c, 'customer-sees'); await h.getByText('बिना कोड के').first().waitFor(); await shot(h, 'shop-sees');
  // Not received: the customer tells the team, the shop hears of it, the team settles it
  await tap(c, 'सामान नहीं मिला'); await shot(c, 'report-asks'); await tap(c, 'हाँ, टीम को बताएँ'); await c.getByText('दुकानदार और हमारी टीम इसे देख सकते हैं').waitFor(); await shot(c, 'reported'); await alert(h, `ऑर्डर ${id}: ग्राहक का कहना है कि सामान नहीं मिला`); await at(h, `/order/${id}`); await h.getByText('कृपया उन्हें कॉल करें').waitFor(); await h.waitForTimeout(3600); await shot(h, 'shop-told');
  const w = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage(); w.on('pageerror', e => errs.push(e.message)); await w.goto(`${base}/team/`); await w.getByLabel('Team code').fill('closing-team'); await tap(w, 'Log in'); await w.getByText('Customers who say items did not arrive').waitFor(); await w.getByText('Customers who say items did not arrive').scrollIntoViewIfNeeded(); await shot(w, 'team');
  await tap(w, 'Mark as settled'); await tap(w, 'Yes, it is settled'); await w.getByText('Customers who say items did not arrive').waitFor({ state: 'detached' }); await c.reload(); await c.getByText('टीम ने यह मामला पूरा कर दिया है').waitFor();
  assert.deepEqual(errs, []); console.log('Closing and codes passed'); await b.close(); process.exit();
})().catch(e => { console.error(e.stack.slice(0, 900)); process.exit(1); });
