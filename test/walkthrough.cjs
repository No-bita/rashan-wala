// Drives the real app in phone-sized browsers, in Hindi. Makes its own throwaway database and server.
// Usage: npm run build && NODE_PATH=$(npm root -g) node test/walkthrough.cjs <screenshot folder>
const { chromium } = require('playwright'), assert = require('node:assert/strict'), { execFileSync, spawn } = require('node:child_process'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const out = process.argv[2], root = path.join(__dirname, '..'), PORT = process.env.CLOUD ? '4312' : '4311', base = `http://localhost:${PORT}`;
fs.mkdirSync(out, { recursive: true });
// With CLOUD=1 it runs the Cloudflare version in Cloudflare's local engine instead (build it first with: npm run build:site).
const cloud = !!process.env.CLOUD, tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-')), quiet = '--disable-warning=ExperimentalWarning';
const env = { ...process.env, DB_FILE: path.join(tmp, 'w.db'), PORT, TEAM_CODE: 'walkthrough-team', SHOP_CODE: 'cholesamosa' };
if (cloud) fs.writeFileSync(path.join(tmp, 'vars'), 'TEAM_CODE=walkthrough-team\n');
let codes = cloud ? {} : JSON.parse(execFileSync('node', [quiet, 'test/sample.js', '--json', '--no-orders'], { cwd: root, env }));
const server = cloud ? spawn('node', ['node_modules/wrangler/bin/wrangler.js', 'dev', '-c', 'test/cloudflare/site.jsonc', '--port', PORT, '--inspector-port', '9312', '--persist-to', tmp, '--env-file', path.join(tmp, 'vars'), '--show-interactive-dev-session=false'], { cwd: root, env, stdio: ['ignore', fs.openSync(path.join(tmp, 'log'), 'w'), 'inherit'] })
  : spawn('node', [quiet, 'server/index.js'], { cwd: root, env, stdio: 'ignore' });
process.on('exit', () => server.kill());
const seed = async () => {
  for (let i = 0; ; i++) try { if ((await fetch(base + '/api/me')).ok) break; throw 0; } catch (e) { if (i > 120) throw new Error('Server did not start: ' + (cloud ? fs.readFileSync(path.join(tmp, 'log'), 'utf8') : '')); await new Promise(r => setTimeout(r, 500)); }
  if (!cloud) return;
  const post = async (p, body, token) => { const r = await fetch(base + '/api' + p, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(body) }), d = await r.json(); assert.ok(r.ok, `${p}: ${d.error}`); return d; };
  const { token } = await post('/team/login', { code: 'walkthrough-team' }); await post('/fill-samples', {}, token);
  for (const n of ['1', '2', '3', '4', '11', '12']) { const phone = '10000000' + n.padStart(2, '0'); codes[phone] = (await post('/team/codes', { phone }, token)).code; }
};
(async () => {
  await seed(); await require('./all-day.cjs')(base, Object.fromEntries(['1000000001', '1000000002', '1000000003'].map(p => [p, codes[p]])));
  const b = await chromium.launch(), errors = [], pages = {}; let step = '';
  const open = async (url, name, geo) => {
    const c = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, ...(geo && { permissions: ['geolocation'], geolocation: { latitude: 25.5452, longitude: 87.5668, accuracy: 15 } }) }), p = pages[name] = await c.newPage(); p.setDefaultTimeout(12000);
    await c.route('https://wa.me/**', r => r.fulfill({ body: 'ok' }));
    p.on('pageerror', e => errors.push(`${name}: ${e.message}`)); p.on('console', m => m.type() === 'error' && !/status of 4/.test(m.text()) && errors.push(`${name}: ${m.text()}`));
    for (let i = 0; ; i++) try { await p.goto(base + url); break; } catch (e) { if (i > 20) throw e; await new Promise(r => setTimeout(r, 200)); }
    return p;
  };
  const tap = (p, n) => p.getByRole('button', { name: n, exact: true }).first().click();
  const tab = (p, n) => p.getByRole('navigation').getByRole('button', { name: n }).click();
  const latin = p => p.evaluate(() => { const bad = [], skip = '[data-other],script,noscript,style,svg'; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); while (w.nextNode()) if (/[A-Za-z]/.test(w.currentNode.data) && !w.currentNode.parentElement.closest(skip)) bad.push(w.currentNode.data); for (const e of document.querySelectorAll('[aria-label],[placeholder]')) for (const a of ['aria-label', 'placeholder']) if (/[A-Za-z]/.test(e.getAttribute(a) || '')) bad.push(e.getAttribute(a)); for (const e of document.querySelectorAll('input')) if (/[A-Za-z]/.test(e.value) && !e.closest('[data-other]') && !['radio', 'checkbox'].includes(e.type)) bad.push(e.value); return bad; });
  const shot = async (p, n, hindi = true) => { step = n; await p.waitForTimeout(450); if (hindi) assert.deepEqual(await latin(p), [], `${n}: English left in Hindi screen`);
    for (const w of [320, 390]) { await p.setViewportSize({ width: w, height: 844 }); const s = await p.evaluate(() => document.documentElement.scrollWidth); assert.ok(s <= w, `${n} scrolls sideways at ${w} (${s})`); }
    await p.waitForTimeout(80); await p.screenshot({ path: `${out}/${n}.png` }); };
  const shopLogin = async (p, phone) => { await tap(p, 'क्या आपकी दुकान है?'); await login(p, phone, codes[phone]); };
  const enterCode = async (p, code) => { await p.getByLabel('आपका कोड', { exact: true }).fill(code); await tap(p, 'अपनी दुकान खोलें'); };
  const login = async (p, phone, code) => { await p.getByLabel('फ़ोन नंबर').fill(phone); await tap(p, 'आगे बढ़ें'); await enterCode(p, code); await p.getByLabel('नया पासवर्ड', { exact: true }).fill('dukaan-1'); await tap(p, 'पासवर्ड सेव करें'); };
  try {
    // --- start and place ---
    const c = await open('/', 'customer', true); await c.getByText('गुप्ता किराना स्टोर').waitFor(); await shot(c, '01-opens-on-shops'); // no questions first
    await c.getByRole('button', { name: /अपना इलाक़ा चुनें/ }).click(); await shot(c, '05-place');
    await tap(c, 'मेरी अभी की जगह लें'); await c.getByRole('button', { name: /आपकी अभी की जगह/ }).click(); await c.getByRole('heading', { name: 'जगह सेव हो गई' }).waitFor(); await c.locator('label.row', { hasText: 'स्टेशन रोड, कटिहार' }).click(); await tap(c, 'आगे बढ़ें');
    await c.getByText('आपके पास की दुकानें').waitFor(); await c.getByText('श्री राम जनरल स्टोर').waitFor(); await shot(c, '06-home');
    assert.match(await c.locator('.card.shop').first().innerText(), /श्री राम[^]*दूर/, 'nearest shop first, before sign-up'); assert.ok(!(await c.content()).includes('Vikas'), 'unapproved shop hidden');
    await c.getByRole('searchbox').fill('सरसों'); await c.getByText('फॉर्च्यून सरसों तेल').first().waitFor(); await shot(c, '07-search'); await c.getByRole('searchbox').fill('');
    // --- shopkeeper logs in alongside ---
    const s = await open('/', 'shop'); await tap(s, 'क्या आपकी दुकान है?'); await shot(s, 's00-login'); await s.getByLabel('फ़ोन नंबर').fill('1000000001'); await tap(s, 'आगे बढ़ें'); await enterCode(s, '000000'); await s.getByText('फ़ोन नंबर या कोड गलत है').waitFor(); await shot(s, 's00a-wrong-code'); await tap(s, 'नंबर बदलें'); await login(s, '1000000001', codes['1000000001']); await s.getByText('दुकान खुली है').waitFor();
    // --- order ---
    await c.getByRole('button', { name: /गुप्ता किराना स्टोर/ }).click();
    const add = async n => { await c.getByRole('searchbox').fill(n); await c.getByRole('button', { name: /^जोड़ें: / }).first().click(); };
    await c.getByText('सब्ज़ी').first().waitFor(); for (const n of ['आशीर्वाद', 'संपन्न', 'सरसों', 'नमक']) await add(n);
    await c.getByRole('searchbox').fill('सरसों'); await tap(c, 'बढ़ाएँ'); await c.getByRole('searchbox').fill(''); assert.equal(await c.getByRole('link', { name: 'दुकान को कॉल करें' }).count(), 0, 'no call button'); await shot(c, '08-shop'); await tap(c, 'टोकरी देखें');
    await c.getByPlaceholder('यहाँ लिखें, जैसे 6 नींबू').fill('6 नींबू'); await tap(c, 'जोड़ें'); await shot(c, '09-basket');
    // another shop must not silently mix into this basket
    await c.goto(`${base}/#/shop/2`); await c.getByRole('button', { name: /^जोड़ें: / }).first().click(); await shot(c, '10-one-shop'); await tap(c, 'पुरानी टोकरी रखें'); await c.goto(`${base}/#/basket`);
    await tap(c, 'आगे बढ़ें'); await c.getByLabel('घर का नंबर, गली या परिवार का नाम').fill('मकान 12, स्टेशन रोड'); await c.getByLabel('पहचान की जगह').fill('शिव मंदिर के पास'); await c.getByLabel('दुकान के लिए संदेश').or(c.locator('[name=note]')).first().isVisible() || await c.getByText('दुकानदार के लिए संदेश').click(); await c.locator('[name=note]').fill('शाम को'); await shot(c, '11-delivery'); await tap(c, 'आगे बढ़ें'); await c.getByText('आपका नाम और फ़ोन नंबर').waitFor(); await shot(c, '11b-sign-up'); await tap(c, 'वापस'); assert.equal(await c.locator('[name=note]').inputValue(), 'शाम को', 'delivery details kept'); assert.equal(await c.getByLabel('घर का नंबर, गली या परिवार का नाम').inputValue(), 'मकान 12, स्टेशन रोड'); await tap(c, 'आगे बढ़ें'); await c.getByLabel('आपका नाम').fill('राहुल शर्मा'); await c.getByLabel('फ़ोन नंबर').fill('1000000011'); await tap(c, 'दुकान को ऑर्डर भेजें');
    await c.getByText('पक्का बिल आते ही यहाँ दिखेगा।').waitFor(); await shot(c, '12-waiting');
    await s.getByText('नए ऑर्डर: 1').waitFor(); await shot(s, 's04-dashboard'); await tab(s, 'ऑर्डर'); await shot(s, 's08-orders'); await tap(s, 'सामान और दाम जाँचें'); await s.getByText('शिव मंदिर के पास').waitFor(); await tap(s, 'ग्राहक को बिल भेजें'); await s.getByText('हर सामान का दाम भरें').waitFor();
    await s.getByLabel('एक का दाम: 6 नींबू').fill('30'); await s.getByLabel('एक का दाम: टाटा संपन्न तूर दाल').fill('172'); await s.locator('label.tall', { has: s.getByRole('switch', { name: 'टाटा नमक' }) }).click(); await shot(s, 's09-check'); await tap(s, 'ग्राहक को बिल भेजें');
    await c.getByText('आप भुगतान कैसे करेंगे?').waitFor(); await c.getByText('बाकी सीमा').click(); assert.ok(!/^0+$/m.test(await c.locator('main').innerText()), 'no stray zeros'); await shot(c, '13-final-bill'); const total = (await c.locator('.total').innerText()).replace(/\D/g, ''); await c.getByRole('button', { name: /का बिल मंज़ूर करें/ }).click();
    await tap(s, 'पैक हो गया'); await c.locator('.codebox b').waitFor(); const code = await c.locator('.codebox b').innerText(); await shot(c, '14-code');
    await tap(s, 'सामान सौंपें'); await s.getByLabel('ग्राहक से 4 अंकों का कोड लें').fill(code === '1111' ? '1112' : '1111'); await tap(s, 'ऑर्डर पूरा करें'); await s.getByText(/कोड गलत है/).waitFor(); await s.getByLabel('ग्राहक से 4 अंकों का कोड लें').fill(code); assert.match(await s.locator('main').innerText(), /₹250 से/); await shot(s, 's10-handover'); await tap(s, 'ऑर्डर पूरा करें'); await c.getByText('पड़ोसियों को जोड़ें').waitFor(); await shot(c, '15-received');
    await tab(c, 'ऑर्डर'); await c.getByText('पुराने ऑर्डर').waitFor(); await shot(c, '16-orders');
    // --- khata ---
    await tab(c, 'खाता'); await c.locator('.sum b').waitFor(); assert.equal((await c.locator('.sum b').innerText()).replace(/\D/g, ''), String(250 + Number(total))); await shot(c, '17-khata');
    await tap(c, 'कुछ गलत है?'); await c.getByText('रकम गलत है').click(); await shot(c, '18-khata-mistake'); await tap(c, 'दुकानदार को बताएँ'); await c.getByText('आपने शिकायत की है').waitFor();
    await tap(c, 'दूसरी दुकान से खाता माँगें'); await c.getByRole('button', { name: /^माँगें: अन्नपूर्णा/ }).click(); await c.getByText('दुकानदार की मंज़ूरी का इंतज़ार').waitFor();
    await tab(s, 'मुख्य'); await s.getByRole('button', { name: /उधार खाता/ }).click(); await s.getByText('शिकायत वाली एंट्री').waitFor(); await shot(s, 's11-khata'); await s.getByRole('button', { name: /राहुल शर्मा/ }).click(); await s.getByText('रकम गलत है').waitFor(); await shot(s, 's13-one-khata');
    await tap(s, 'पैसे मिले'); await s.getByLabel('रकम').fill('100'); await tap(s, 'सेव करें'); const left = 150 + Number(total); await s.waitForFunction(n => document.querySelector('.sum b')?.textContent.replace(/\D/g, '') === String(n), left);
    await s.locator('.rows > div', { hasText: 'रकम गलत है' }).getByRole('button', { name: 'सुधारें' }).click(); await tap(s.getByRole('dialog'), 'यह एंट्री गलत है, इसे हटाएँ'); await s.getByText('सुधार दिया गया').waitFor(); await s.waitForFunction(() => /150/.test(document.querySelector('.sum b').textContent));
    await s.goto(`${base}/#/khata`); await tap(s, 'ग्राहक जोड़ें'); await s.getByLabel('ग्राहक का नाम').fill('मोहन यादव'); await s.getByLabel('फ़ोन नंबर').fill('1000000031'); await tap(s, '₹1,000'); await tap(s, 'खाता खोलें'); await s.getByText('मोहन यादव').waitFor();
    const a = await open('/', 'annapurna'); codes['1000000003'] = 'Cholesamosa '; await shopLogin(a, '1000000003'); await a.getByRole('button', { name: /जाँचना बाकी: 1/ }).click(); await tap(a, 'देखें: राहुल शर्मा'); await tap(a, '₹1,000'); await shot(a, 's12-open-khata'); await tap(a, 'खाता खोलें'); await a.getByText('अभी कोई एंट्री नहीं है।').waitFor();
    await s.goto(`${base}/#/items`); await s.getByText('कुल 51').waitFor(); await shot(s, 's05-items'); await tap(s, 'दाम बदलें: टाटा चाय 250 ग्राम'); await s.getByLabel('आपका दाम').fill('141'); await tap(s, 'सेव करें'); await s.getByText('₹141').waitFor(); await s.locator('label.tall', { has: s.getByRole('switch', { name: 'टाटा चाय 250 ग्राम' }) }).click(); await tab(s, 'मुख्य'); await s.getByRole('button', { name: /^2\s*ख़त्म सामान/ }).waitFor();
    await tap(s, 'सामान जोड़ें'); await s.getByLabel(/^आपका दाम: /).first().fill('99'); await s.getByRole('button', { name: /^जोड़ें: / }).first().click(); await s.getByText(/ जुड़ गया/).waitFor(); await shot(s, 's06-ready-list'); await tap(s, 'सूची में नहीं है? ख़ुद जोड़ें'); await s.getByLabel('नाम (हिंदी में)').fill('हरी मटर'); await s.getByLabel('किस तरह का सामान?').or(s.getByLabel('श्रेणी')).selectOption('veg'); await s.getByLabel('आपका दाम').fill('90'); await shot(s, 's07-own-item'); await tap(s, 'सेव करें'); await s.getByRole('heading', { name: 'हरी मटर' }).waitFor(); await s.getByText('कुल 53').waitFor();
    await tab(s, 'मेरी दुकान'); await shot(s, 's14-my-shop'); await tap(s, 'ग्राहक की तरह देखें'); await s.getByText('ग्राहकों को आपकी दुकान ऐसी दिखती है।').waitFor(); await shot(s, 's15-preview'); await tap(s, 'वापस'); await tap(s, 'बदलें'); await shot(s, 's16-edit'); await tap(s, 'सेव करें'); await s.getByRole('heading', { name: 'गुप्ता किराना स्टोर' }).waitFor();
    // --- invite: link, request a code, team gives it, joins, counted ---
    await tab(c, 'प्रोफ़ाइल'); await shot(c, '19-profile'); const [wa] = await Promise.all([c.waitForEvent('popup'), c.getByRole('button', { name: /व्हाट्सऐप पर भेजें/ }).click()]); const text = new URL(wa.url()).searchParams.get('text'), link = text.match(/http\S+/)[0]; assert.match(link, /\?ref=\w{6}$/); await wa.close();
    const n = await open(`${link.replace(base, '')}&shop=3`, 'invited'); await n.getByRole('heading', { name: 'अन्नपूर्णा किराना' }).waitFor(); // the shared shop opens, without sharing location
    await n.goto(`${base}/#/khata`); await n.getByLabel('फ़ोन नंबर').waitFor(); await shot(n, '20-khata-before-sign-up'); await tab(n, 'प्रोफ़ाइल'); await shot(n, '20b-profile-before-sign-up');
    const k = await open('/', 'wants a shop'); await tap(k, 'क्या आपकी दुकान है?'); await k.getByLabel('फ़ोन नंबर').fill('1000000022'); await tap(k, 'आगे बढ़ें'); await k.getByText('इस नंबर पर अभी कोई दुकान नहीं है').waitFor(); await shot(k, 's00a-no-shop'); await k.getByRole('button', { name: /^अपनी दुकान खोलें/ }).click(); await k.getByLabel('आपका नाम').fill('मोहन यादव'); await shot(k, 's00b-ask-code'); await tap(k, 'कोड माँगें'); await k.getByText('आपकी माँग पहुँच गई').waitFor(); await tap(k, 'आगे बढ़ें');
    const t = await open('/team/', 'team'); await t.getByLabel('Team code').fill('walkthrough-team'); await tap(t, 'Log in'); await t.getByRole('heading', { name: 'मोहन यादव' }).first().waitFor(); await shot(t, 't1-team', false);
    await t.getByLabel('Shop name in Hindi').fill('विकास किराना'); await t.getByLabel('Landmark in Hindi').fill('बस स्टैंड के पास'); await tap(t, 'Approve shop'); await tap(t, 'Give code'); await t.locator('.codebox b').waitFor(); const fresh = await t.locator('.codebox b').innerText();
    await login(k, '1000000022', fresh); await k.getByLabel('दुकान का नाम (हिंदी में)').waitFor(); await s.goto(`${base}/`); await s.getByText('दुकान खुली है').waitFor(); // a shopkeeper comes back to the dashboard
    await n.goto(`${base}/#/`); await n.getByText('विकास किराना').waitFor();
    // --- pickup with cash, by someone who types everything ---
    await n.goto(`${base}/#/basket/1`); await n.getByPlaceholder('यहाँ लिखें, जैसे 6 नींबू').fill('झाड़ू'); await tap(n, 'जोड़ें'); await tap(n, 'आगे बढ़ें'); await n.getByText('दुकान से लेंगे').click(); await tap(n, 'आगे बढ़ें'); await n.getByLabel('आपका नाम').fill('सोनू'); await n.getByLabel('फ़ोन नंबर').fill('1000000021'); await tap(n, 'दुकान को ऑर्डर भेजें'); await n.getByText('अपना इलाक़ा चुनें').nth(1).waitFor(); await shot(n, '20c-sign-up-asks-area'); await n.getByText('गांधी चौक, कटिहार').click(); await tap(n, 'दुकान को ऑर्डर भेजें'); await n.getByText('ऑर्डर भेज दिया गया').waitFor(); await tap(n, 'ऑर्डर रद्द करें'); await tap(n, 'हाँ, रद्द करें'); await n.getByRole('heading', { name: 'रद्द' }).waitFor(); await c.reload(); await c.getByText('आपके लिंक से जुड़े लोग: 1').waitFor();
    await tab(n, 'प्रोफ़ाइल'); await n.getByRole('button', { name: /दुकानदार मोड में जाएँ/ }).click(); await n.getByText('दुकानदार लॉग इन').waitFor(); await tap(n, 'वापस'); await n.getByText('आपके पास की दुकानें').waitFor();
    // --- new shopkeeper ---
    const w = await open('/', 'new shop'); await shopLogin(w, '1000000012'); await w.getByLabel('दुकान का नाम (हिंदी में)').fill('सीमा किराना'); await shot(w, 's01-details'); await tap(w, 'आगे बढ़ें'); await w.getByLabel('पहचान की जगह').fill('डाकघर के पास'); await shot(w, 's02-place'); await tap(w, 'दुकान जोड़ें'); await w.getByText('आपकी दुकान जुड़ गई').waitFor(); await shot(w, 's03-waiting');
    // --- English, location denied, delete location ---
    await tap(c, 'English'); await shot(c, '21-profile-english', false); assert.ok(!/[\u0900-\u097F]/.test((await c.locator('main').innerText()).replace('राहुल शर्मा', '').replace('हिंदी', '')), 'English profile has no Hindi');
    await c.getByRole('button', { name: /^Your place/ }).click(); await tap(c, 'Delete my location'); await c.getByText('See the nearest shops first').waitFor(); await c.context().clearPermissions(); await tap(c, 'Use my current location'); await c.getByText(/You can carry on without it|could not be found/).waitFor(); await tap(c, 'Continue'); await c.getByText('Shops near you').waitFor();
    assert.equal(await c.evaluate(() => /away/.test(document.body.innerText)), false); await tab(c, 'Profile'); await tap(c, 'Log out'); await tap(c, 'Not now'); await tap(c, 'Log out'); await tap(c, 'Yes, log out'); await c.getByText('Do you have a shop?').waitFor(); assert.ok(!(await c.evaluate(() => localStorage.getItem('rw.home'))).includes('मकान'), 'address cleared');
    assert.deepEqual(errors, []); console.log('Walkthrough passed');
  } catch (e) { for (const [n, p] of Object.entries(pages)) await p.screenshot({ path: `${out}/FAIL-${n}.png` }).catch(() => {}); console.error('after', step, e, errors); process.exitCode = 1; }
  await b.close(); server.kill();
})();
