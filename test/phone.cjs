// Goes through the offline test app in a browser: NODE_PATH=$(npm root -g) node test/phone.cjs <folder for pictures>
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const out = process.argv[2], site = path.resolve(__dirname, '../dist/phone'), TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
fs.mkdirSync(out, { recursive: true });
const asked = [], srv = http.createServer((q, r) => { let p = new URL(q.url, 'http://x').pathname; asked.push(p); if (p.endsWith('/')) p += 'index.html'; const f = path.join(site, p); if (!fs.existsSync(f)) return r.writeHead(404).end(); r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }).end(fs.readFileSync(f)); });
(async () => {
  await new Promise(r => srv.listen(0, r)); const b = await chromium.launch(), c = await b.newContext({ viewport: { width: 390, height: 844 } }), p = await c.newPage(), errs = [];
  p.setDefaultTimeout(9000); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text())); p.on('dialog', d => d.accept());
  const url = `http://localhost:${srv.address().port}/`, tap = n => p.getByRole('button', { name: n, exact: true }).first().click(), tab = n => p.getByRole('navigation').getByRole('button', { name: n }).click();
  const shot = async n => { await p.waitForTimeout(400); await p.screenshot({ path: `${out}/${n}.png` }); };
  let last; const as = async (who, see) => { last = who; await p.locator('.tbar').click(); await Promise.all([p.waitForEvent('load'), p.locator('.tbox button', { hasText: who }).first().click()]); await p.getByText(see).first().waitFor().catch(async e => { await p.screenshot({ path: `${out}/fail.png` }); throw e; }); };
  await p.goto(url); await p.getByText('राशन-वाला').first().waitFor(); await shot('1-first'); await p.locator('.tbar').click(); await shot('2-switch'); await tap('Close');
  // Seema's new order goes all the way through, one phone, four changes of person.
  await as('Gupta', 'दुकान खुली है'); await shot('3-shop'); await tab('ऑर्डर'); await tap('सामान और दाम जाँचें'); await p.getByText('हरी मिर्च').first().waitFor(); await shot('4-check');
  for (const i of await p.locator('.money input').all()) if (!await i.inputValue()) await i.fill('15');
  await p.locator('.btn.main').last().click(); await p.getByText('ग्राहक की मंज़ूरी का इंतज़ार').first().waitFor();
  await as('Seema', 'पास की दुकानें').catch(() => p.locator('nav').waitFor()); await tab('ऑर्डर'); await p.locator('.card.shop.gold').first().click(); await p.getByText('नकद', { exact: true }).click(); await shot('5-bill'); await p.locator('.btn.main').last().click();
  await p.getByText('दुकान में पैकिंग हो रही है').first().waitFor(); await as('Gupta', 'दुकान खुली है'); await tab('ऑर्डर'); await p.getByText('सीमा देवी').first().waitFor();
  const pack = p.locator('.card', { hasText: 'सीमा देवी' }).getByRole('button', { name: 'पैक हो गया' }); await pack.click();
  await as('Seema', 'ऑर्डर'); await tab('ऑर्डर'); await p.locator('.card.shop', { hasText: 'गुप्ता' }).first().click(); await p.getByText(/^\d{4}$/).first().waitFor(); const code = (await p.getByText(/^\d{4}$/).first().innerText()).trim(); await shot('6-code');
  await as('Gupta', 'दुकान खुली है'); await tab('ऑर्डर'); await p.locator('.card', { hasText: 'सीमा देवी' }).getByRole('button', { name: 'सामान सौंपें' }).click(); await p.locator('input.code').fill(code); await shot('7-handover'); await p.locator('.btn.main').last().click(); await p.waitForTimeout(600);
  await as('Seema', 'ऑर्डर'); await tab('ऑर्डर'); await p.getByText('सामान मिल गया').first().waitFor();
  // Closing and opening keeps everything.
  await p.reload(); await p.getByText('सामान मिल गया').first().waitFor();
  await as('Vikas', 'आपकी दुकान जुड़ गई'); await as('Team page', 'Vikas Kirana'); await shot('8-team');
  await p.getByLabel('Shop name in Hindi').fill('विकास किराना'); await p.getByLabel('Landmark in Hindi').fill('बस स्टैंड के पास'); await tap('Approve shop'); await p.getByLabel('Shop name in Hindi').waitFor({ state: 'detached' });
  await as('New person', 'राशन-वाला'); await tap('आगे बढ़ें'); await tap('आगे बढ़ें'); await p.getByRole('button', { name: /राशन ख़रीदें/ }).click(); await p.getByText('बाज़ार चौक, कटिहार').click(); await tap('आगे बढ़ें'); await p.getByText('विकास किराना').first().waitFor(); await shot('9-new');
  await as('Start again', 'राशन-वाला'); await as('Team page', 'Waiting');
  assert.deepEqual(errs, []); assert.ok(!asked.some(x => x.startsWith('/api')), 'nothing may leave the phone'); console.log('Offline app passed'); await b.close(); srv.close();
})().catch(async e => { console.error(e.message.slice(0, 700)); process.exit(1); });
