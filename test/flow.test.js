import { from64, seal, to64 } from '../server/push.js';
import { matches, prepare, words } from '../shared/search.js';
import { minutesLeft } from '../shared/hours.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { addUser, giveCode } from '../server/db.js';
import { openDb } from '../server/node-db.js';
import { dump, load } from '../server/backup.js';
import { backUp, vaultOn } from '../server/vault.js';
import { clean } from '../server/faults.js';
import { serve } from './serve.js';
import { fillDemo } from './sample-data.js';

async function setup({ check = true } = {}) {
  const sent = [], stale = [], seen = new Map(), db = openDb(':memory:'), clock = { t: Math.floor(Date.now() / 864e5) * 864e5 + 6.5 * 36e5 }; // noon in India, shops are open
  const vault = vaultOn(db), srv = await serve(db, { vault, adminCode: 'team-code-9', deliveryApp: true, now: () => clock.t, testWait: 0, audit: check ? url => stale.push(url) : null, send: async (url, o) => { sent.push({ url, ...o }); if (url.includes('silent')) throw new Error('no network'); return { status: url.includes('gone') ? 410 : url.includes('refuse') ? 403 : 201 }; } });
  const as = token => async (method, path, body) => {
    const out = await ask(token, method, path, body);
    if (method === 'GET' && out.s === 200) seen.set(token + path, [token, path]);
    if (method !== 'GET' && check) for (const [t, p] of seen.values()) { await ask(t, 'GET', p); assert.deepEqual(stale, [], `old answer kept after ${method} ${path}`); }
    return out;
  };
  const ask = async (token, method, path, body) => {
    const r = await srv.fetch('/api' + path, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) });
    return { s: r.status, ...{ d: await r.json() } };
  };
  const anon = as('');
  const codes = {}, login = async (phone, ref) => { codes[phone] ||= giveCode(db, addUser(db, phone, 'Name', clock.t)); return as((await anon('POST', '/login', { phone, code: codes[phone], ref })).d.token); };
  const team = as((await anon('POST', '/team/login', { code: 'team-code-9' })).d.token);
  const [ram, gupta, asha, imran] = await Promise.all(['1000000001', '1000000002', '1000000011', '1000000012'].map(login));
  for (const [o, n] of [[ram, 'Ram'], [gupta, 'Gupta']]) await o('POST', '/my/shop', { name: n, locality: 'main-road', landmark: 'A', opens: '08:00', closes: '20:00', delivers: true });
  for (const id of [1, 2]) await team('POST', `/team/shops/${id}`, { status: 'approved', name_hi: 'दुकान', landmark_hi: 'पास' });
  await ram('POST', '/my/items', { productId: 1, price: 27000 });
  await ram('POST', '/my/items', { productId: 2, price: 52000 });
  await gupta('POST', '/my/items', { productId: 1, price: 26000 });
  const code = db.prepare('SELECT delivery_code c FROM shops WHERE id=1').get().c;
  const helper = as((await anon('POST', '/delivery/login', { code })).d.token);
  let k = 0;
  const place = async (extra = {}, who = asha) => (await who('POST', '/orders', { key: `k${++k}`, shopId: 1, lines: [{ productId: 1, qty: 2 }], fulfilment: 'delivery', address: 'Home', ...extra })).d.id;
  const quote = async (id, edit = {}) => { const o = (await ram('GET', '/my/orders')).d.find(x => x.id === id); return ram('POST', `/my/orders/${id}/quote`, { lines: o.lines.map(l => ({ id: l.id, qty: l.qty, price: l.price ?? 1000, available: true, ...edit })) }); };
  const ready = async (id, method) => { await quote(id); const t = (await asha('GET', `/orders/${id}`)).d.total; const r = await asha('POST', `/orders/${id}/approve`, { method, total: t }); await ram('POST', `/my/orders/${id}/pack`); return r; };
  return { vault, sent, db, clock, login, codes, team, as, anon, ram, gupta, asha, imran, helper, code, place, quote, ready, end: () => srv.close() };
}
const run = (name, fn, o) => test(name, async () => { const c = await setup(o); try { await fn(c); } finally { c.end(); } });

run('compare ranks fuller basket first, then cheaper', async ({ asha }) => {
  const both = (await asha('POST', '/match', { lines: [{ productId: 1, qty: 1 }, { productId: 2, qty: 1 }] })).d;
  assert.deepEqual(both.map(m => [m.shop.name, m.found, m.total]), [['Ram', 2, 79000], ['Gupta', 1, 26000]]);
  const single = (await asha('POST', '/match', { lines: [{ productId: 1, qty: 1 }] })).d;
  assert.equal(single[0].shop.name, 'Gupta');
});

run('full delivery with cash: edited bill, code, shop confirms', async ({ asha, ram, helper, place, quote }) => {
  const id = await place({ extras: ['2 lemons'] });
  await quote(id, { qty: 1, price: 28000 });
  let o = (await asha('GET', `/orders/${id}`)).d;
  assert.equal(o.total, 56000); assert.equal(o.lines[0].asked_price, 27000); assert.equal(o.code, undefined);
  assert.equal((await asha('POST', `/orders/${id}/approve`, { method: 'cash', total: 1 })).s, 409);
  assert.equal((await asha('POST', `/orders/${id}/approve`, { method: 'cash', total: 56000 })).s, 200);
  await ram('POST', `/my/orders/${id}/pack`);
  const { code } = (await asha('GET', `/orders/${id}`)).d;
  assert.match(code, /^\d{4}$/);
  const seen = JSON.stringify([(await ram('GET', '/my/orders')).d, (await helper('GET', '/delivery/orders')).d]);
  assert.ok(!/"code/.test(seen), 'code must never reach shop or helper');
  await helper('POST', `/delivery/orders/${id}/start`);
  assert.equal((await helper('POST', `/delivery/orders/${id}/handover`, { code: '0000', method: 'cash' })).s, 400);
  assert.equal((await helper('POST', `/delivery/orders/${id}/handover`, { code, method: 'cash' })).s, 200);
  assert.equal((await asha('GET', `/orders/${id}`)).d.payment_state, 'collected');
  await ram('POST', `/my/orders/${id}/payment`, { received: true });
  assert.equal((await asha('GET', `/orders/${id}`)).d.payment_state, 'confirmed');
});

run('khata: approval needed, limit reserved, posted once, flagged and reversed', async ({ asha, ram, place, quote, ready, helper }) => {
  const a = await place(); assert.equal((await ready(a, 'khata')).s, 400);
  await asha('POST', '/khata/request', { shopId: 1 });
  const cid = (await ram('GET', '/my/khata')).d[0].customer_id;
  assert.equal((await ram('POST', `/my/khata/${cid}/entries`, { kind: 'udhar', amount: 100 })).s, 400);
  await ram('PUT', `/my/khata/${cid}`, { status: 'approved', limit: 60000 });
  const b = await place(); assert.equal((await ready(b, 'khata')).s, 200);
  const c = await place(); assert.equal((await ready(c, 'khata')).s, 400, 'open khata order uses the limit');
  await helper('POST', `/delivery/orders/${b}/start`);
  const { code } = (await asha('GET', `/orders/${b}`)).d;
  const twice = await Promise.all([1, 2].map(() => helper('POST', `/delivery/orders/${b}/handover`, { code, method: 'khata' })));
  assert.deepEqual(twice.map(r => r.s).sort(), [200, 409]);
  let k = (await asha('GET', '/khata')).d[0];
  assert.equal(k.due, 54000); assert.equal(k.left, 6000);
  assert.equal((await ram('POST', `/my/khata/${cid}/entries`, { kind: 'payment', amount: 54001 })).s, 400);
  await ram('POST', `/my/khata/${cid}/entries`, { kind: 'payment', amount: 4000 });
  await asha('POST', `/khata/entries/${k.entries[0].id}/flag`, { note: 'wrong' });
  assert.equal((await ram('POST', `/my/khata/entries/${k.entries[0].id}/resolve`, { reverse: true })).s, 200);
  assert.equal((await ram('POST', `/my/khata/entries/${k.entries[0].id}/resolve`, { reverse: true })).s, 400);
  k = (await asha('GET', '/khata')).d[0];
  assert.equal(k.due, -4000); assert.equal(k.entries.length, 3);
});

run('a sent bill can be corrected until the customer approves it', async ({ asha, ram, clock, place, quote }) => {
  const id = await place(); await quote(id, { price: 28000 }); const seen = (await asha('GET', `/orders/${id}`)).d;
  clock.t += 1000; assert.equal((await quote(id, { price: 28000, qty: 2 })).s, 200);
  assert.equal((await asha('POST', `/orders/${id}/approve`, { method: 'cash', total: seen.total, sent: seen.updated_at })).s, 409, 'same total, but not the bill they saw');
  await quote(id, { price: 25000 }); const o = (await asha('GET', `/orders/${id}`)).d; assert.equal(o.total, 50000);
  assert.equal((await asha('POST', `/orders/${id}/approve`, { method: 'cash', total: o.total, sent: o.updated_at })).s, 200);
  assert.equal((await quote(id, { price: 1000 })).s, 200, 'may change until packed'); assert.equal((await ram('POST', `/my/orders/${id}/pack`)).s, 409, 'but not packed until approved again');
  const again = (await asha('GET', `/orders/${id}`)).d; await asha('POST', `/orders/${id}/approve`, { method: 'cash', total: again.total, sent: again.updated_at }); await ram('POST', `/my/orders/${id}/pack`);
  assert.equal((await quote(id, { price: 900 })).s, 409, 'fixed once packed'); assert.equal((await asha('GET', `/orders/${id}`)).d.total, again.total);
});

run('only listed items: agreed at checkout, accepted with one tap, asked again only if the shop changes it', async ({ asha, imran, ram, gupta }) => {
  const its = (await asha('GET', '/shops/1')).d.items.filter(i => i.in_stock), [a] = its, get = async id => (await asha('GET', `/orders/${id}`)).d; let n = 0;
  const send = (extra, who = asha) => who('POST', '/orders', { key: `d${++n}`, shopId: 1, lines: [{ productId: a.id, qty: 2 }], fulfilment: 'pickup', askMissing: true, method: 'cash', total: a.price * 2, ...extra }), accept = (id, b) => ram('POST', `/my/orders/${id}/accept`, b);
  for (const [bad, s] of [[{ total: 1 }, 409], [{ total: undefined }, 409], [{ method: 'card' }, 400], [{ method: null }, 400], [{ extras: ['6 lemons'] }, 409], [{ method: 'khata' }, 400]]) assert.equal((await send(bad)).s, s, JSON.stringify(bad));
  assert.equal((await asha('GET', '/orders')).d.length, 0, 'none of those became orders');
  const { id } = (await send()).d; let o = await get(id); assert.deepEqual([o.status, o.method, o.total, o.direct], ['placed', 'cash', a.price * 2, 1]);
  assert.equal((await gupta('POST', `/my/orders/${id}/accept`)).s, 404, 'not another shop'); assert.equal((await ram('POST', `/my/orders/${id}/pack`)).s, 409, 'accepted first');
  assert.equal((await accept(id)).s, 200); assert.equal((await get(id)).status, 'approved'); assert.equal((await accept(id)).s, 409);
  // While packing, the shop changes it: the customer must agree again, and it cannot be accepted for them
  const line = o.lines[0].id; await ram('POST', `/my/orders/${id}/quote`, { lines: [{ id: line, available: true, qty: 1, price: a.price }] });
  o = await get(id); assert.deepEqual([o.status, o.direct, o.total, o.method], ['quoted', 0, a.price, 'cash']); assert.equal((await accept(id)).s, 400); assert.equal((await ram('POST', `/my/orders/${id}/pack`)).s, 409);
  assert.equal((await asha('POST', `/orders/${id}/approve`, { method: 'upi', total: o.total, sent: o.updated_at })).s, 200); assert.equal((await ram('POST', `/my/orders/${id}/pack`)).s, 200);
  // Typed items have no price, so they are never accepted without a bill
  const typed = (await send({ method: undefined, total: undefined, extras: ['6 lemons'] })).d.id; assert.equal((await accept(typed)).s, 400);
  // Finished after ordering: only accepted once the shopkeeper has looked
  const f = (await send()).d.id, mine = (await ram('GET', '/my/items')).d.items.find(i => i.product_id === a.id); await ram('PATCH', `/my/items/${mine.id}`, { inStock: false });
  assert.equal((await accept(f)).s, 409); assert.equal((await send()).s, 409, 'and cannot be ordered'); assert.equal((await accept(f, { checked: true })).s, 200); assert.equal((await ram('GET', '/my/items')).d.items.find(i => i.id === mine.id).in_stock, 1);
  // Khata: waiting orders count towards the limit, and the shop sees what is due
  await ram('POST', '/my/khata', { phone: '1000000011', name: 'Asha', limit: a.price * 5 }); const cid = (await ram('GET', '/my/khata')).d[0].customer_id;
  const k = (await send({ method: 'khata' })).d.id, k2 = (await send({ method: 'khata' })).d.id; assert.ok(k && k2); assert.equal((await send({ method: 'khata' })).s, 400, 'a third would pass the limit');
  const seen = (await ram('GET', '/my/orders')).d.find(x => x.id === k); assert.deepEqual([seen.khata.due, seen.khata.credit_limit, seen.khata_ok], [0, a.price * 5, true]); assert.ok(!('khata' in (await get(k))));
  assert.equal((await accept(k)).s, 200); await ram('PUT', `/my/khata/${cid}`, { status: 'stopped' }); assert.equal((await accept(k2)).s, 400, 'khata stopped meanwhile'); assert.equal((await ram('POST', `/my/orders/${k2}/reject`, { reason: 'Not on khata this time' })).s, 200);
  assert.equal((await imran('POST', `/orders/${id}/cancel`)).s, 404);
});

run('khata: a repeated save counts once, and an entry can be corrected to the right amount', async ({ gupta, asha, ram }) => {
  await ram('POST', '/my/khata', { phone: '9000000077', name: 'Geeta', limit: 50000 }); const cid = (await ram('GET', '/my/khata')).d.find(k => k.name === 'Geeta').customer_id, mine = async () => (await ram('GET', `/my/khata/${cid}`)).d; assert.equal((await gupta('GET', `/my/khata/${cid}`)).s, 404, 'only this shop'); assert.equal('entries' in (await ram('GET', '/my/khata')).d[0], false);
  const add = (kind, amount, key) => ram('POST', `/my/khata/${cid}/entries`, { kind, amount, key }), fix = (id, amount) => ram('POST', `/my/khata/entries/${id}/resolve`, { reverse: true, amount });
  assert.equal((await add('udhar', 40000, 'a')).s, 200); assert.equal((await add('udhar', 40000, 'a')).s, 200, 'repeat is fine, even near the limit'); assert.equal((await mine()).due, 40000);
  assert.equal((await add('udhar', 5000, 'a')).s, 409); assert.equal((await add('payment', 10000, 'b')).s, 200); await add('payment', 10000, 'b'); assert.equal((await mine()).due, 30000);
  let [pay, udhar] = (await mine()).entries;
  assert.equal((await fix(udhar.id, 40000)).s, 400); assert.equal((await fix(udhar.id, 60001)).s, 400, 'over the limit'); assert.equal((await fix(udhar.id, 0)).s, 400); assert.equal((await mine()).due, 30000, 'nothing half done');
  assert.equal((await fix(udhar.id, 25000)).s, 200); assert.equal((await mine()).due, 15000); assert.equal((await fix(udhar.id, 20000)).s, 400, 'only once');
  assert.equal((await fix(pay.id, 25001)).s, 400); assert.equal((await fix(pay.id, 25000)).s, 200); assert.equal((await mine()).due, 0); assert.equal((await mine()).entries.length, 6);
});

run('shops take orders only inside their hours, by India time', async ({ asha, ram, clock, place, quote }) => {
  const noon = clock.t, at = (h, m = 0) => { clock.t = noon + (h - 12) * 36e5 + m * 6e4; }, open = async () => (await asha('GET', '/shops')).d.find(s => s.name === 'Ram').is_open;
  const order = key => asha('POST', '/orders', { key, shopId: 1, lines: [{ productId: 1, qty: 1 }], fulfilment: 'pickup' }), hours = (opens, closes) => ram('PUT', '/my/shop', { name: 'Ram', locality: 'main-road', landmark: 'A', opens, closes, delivers: true });
  at(7, 59); assert.equal(await open(), 0); assert.equal((await order('early')).s, 400); at(8); assert.equal(await open(), 1);
  at(19, 59); assert.equal(await open(), 1); const id = await place(); at(20); assert.equal(await open(), 0, 'a kept answer is not used past closing'); assert.equal((await order('late')).s, 400);
  assert.equal((await quote(id)).s, 200, 'orders already in can be finished');
  await hours('18:00', '02:00'); at(23); assert.equal(await open(), 1); at(25, 30); assert.equal(await open(), 1); at(26); assert.equal(await open(), 0); at(12); assert.equal(await open(), 0);
  await hours('00:00', '00:00'); at(3); assert.equal(await open(), 1); await ram('POST', '/my/open', { open: false }); assert.equal(await open(), 0, 'the switch still closes it');
  for (const [o, c, h, m, left] of [['08:00', '20:00', 19, 30, 30], ['08:00', '20:00', 19, 29, 31], ['08:00', '20:00', 20, 0, 0], ['08:00', '20:00', 7, 59, 0], ['18:00', '02:00', 25, 45, 15], ['09:00', '00:00', 23, 40, 20], ['00:00', '00:00', 5, 0, Infinity]]) { at(h, m); assert.equal(minutesLeft(o, c, clock.t), left, `${o}-${c} ${h}:${m}`); }
});

run('wrong codes say how many tries are left, and the shop can finish without the code', async ({ asha, ram, helper, place, ready }) => {
  const id = await place(); await ready(id, 'cash'); const { code } = (await asha('GET', `/orders/${id}`)).d, bad = code === '0000' ? '1111' : '0000', give = b => ram('POST', `/my/orders/${id}/handover`, { method: 'cash', ...b });
  for (const left of [4, 3, 2, 1]) assert.match((await give({ code: bad })).d.error, new RegExp(`left: ${left}`)); assert.match((await give({ code: bad })).d.error, /5 times/); assert.equal((await give({ code })).s, 429);
  assert.equal((await helper('POST', `/delivery/orders/${id}/handover`, { method: 'cash', noCode: true })).s, 429, 'only the shop itself');
  assert.equal((await give({ noCode: true })).s, 200); const o = (await asha('GET', `/orders/${id}`)).d; assert.deepEqual([o.status, o.no_code, o.payment_state], ['done', 1, 'confirmed']); assert.equal((await ram('GET', '/my/orders')).d.find(x => x.id === id).no_code, 1);
  const b = await place(); await ready(b, 'cash'); const c = (await asha('GET', `/orders/${b}`)).d.code; await ram('POST', `/my/orders/${b}/handover`, { method: 'cash', code: c }); assert.equal((await asha('GET', `/orders/${b}`)).d.no_code, 0);
});

test('search finds items by how they sound, in Hindi or Roman letters', () => {
  const find = (q, name) => matches(prepare(name), words(q));
  for (const [q, name] of [['namak', 'टाटा नमक'], ['cheeni', 'चीनी'], ['chini', 'चीनी'], ['मूँग', 'मूंग दाल'], ['moong dal', 'मूंग दाल'], ['chawal', 'बासमती चावल'], ['aata', 'खुला गेहूं आटा'], ['atta', 'खुला गेहूं आटा'], ['doodh', 'दूध का पैकेट'], ['dahi', 'दही'], ['gur', 'गुड़'], ['gud', 'गुड़'], ['mirchi', 'लाल मिर्च'], ['pyaj', 'प्याज़'], ['chai', 'टाटा चाय'], ['chana', 'चना दाल'], ['1 kg', 'Salt 1 kg'], ['घि', 'अमूल घी']]) assert.ok(find(q, name), `${q} finds ${name}`);
  for (const [q, name] of [['namak', 'चीनी'], ['cheeni', 'टाटा नमक'], ['doodh', 'दाल'], ['tel', 'टाटा नमक'], ['xyz', 'चीनी'], ['namak chini', 'टाटा नमक']]) assert.ok(!find(q, name), `${q} does not find ${name}`);
});

run('an item finished on a bill can be marked finished in the shop too, and comes back if the bill is corrected', async ({ asha, ram, gupta, place }) => {
  const id = await place({ lines: [{ productId: 1, qty: 1 }, { productId: 2, qty: 1 }] }), stock = async who => (await who('GET', '/my/items')).d.items.find(i => i.product_id === 1).in_stock;
  const o = (await ram('GET', '/my/orders')).d[0], send = first => ram('POST', `/my/orders/${id}/quote`, { lines: o.lines.map((l, i) => ({ id: l.id, qty: 1, price: 1000, available: true, ...(i === 0 && first) })) });
  await send({ available: false }); assert.equal(await stock(ram), 1, 'only if the shop says so');
  await send({ available: false, finished: true }); assert.equal(await stock(ram), 0); assert.equal(await stock(gupta), 1, 'other shops keep it');
  assert.equal((await asha('GET', `/find?q=${encodeURIComponent((await ram('GET', '/my/items')).d.items[0].name_en.split(' ')[0])}`)).d.some(x => x.shop_id === 1 && x.id === 1), false);
  await send({}); assert.equal(await stock(ram), 1);
});

run('a customer can report items not received, only when no code was used', async ({ asha, imran, ram, team, place, ready }) => {
  const id = await place(), say = (b, who = asha, n = id) => who('POST', `/orders/${n}/not-received`, b), list = async () => (await team('GET', '/team')).d.reports; await ready(id, 'cash'); assert.equal((await say()).s, 409, 'not before it is finished');
  await ram('POST', `/my/orders/${id}/handover`, { method: 'cash', noCode: true }); assert.equal((await say({}, imran)).s, 404); assert.deepEqual(await list(), []);
  assert.equal((await say()).s, 200); assert.equal((await say()).s, 200); const [r, ...more] = await list(); assert.equal(more.length, 0); assert.deepEqual([r.id, r.shop, r.customer_phone.length, r.total > 0, r.at > 0], [id, 'Ram', 10, true, true]);
  assert.equal((await ram('GET', '/my/orders')).d.find(o => o.id === id).not_received, 1); assert.equal((await asha('POST', `/team/reports/${id}/close`)).s, 401);
  await say({ received: true }); assert.deepEqual(await list(), []); await say(); assert.equal((await list()).length, 1);
  assert.equal((await team('POST', `/team/reports/${id}/close`)).s, 200); assert.deepEqual(await list(), []); assert.equal((await say()).s, 409, 'closed stays closed'); assert.equal((await asha('GET', `/orders/${id}`)).d.not_received, 2);
  const b = await place(); await ready(b, 'cash'); await ram('POST', `/my/orders/${b}/handover`, { method: 'cash', code: (await asha('GET', `/orders/${b}`)).d.code }); assert.equal((await say({}, asha, b)).s, 409, 'the code proves it arrived');
});

test('alerts are locked exactly as the web push standard says', async () => { // the worked example in RFC 8291, appendix A
  const d = 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw', pub = 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8', raw = from64(pub), C = { name: 'ECDH', namedCurve: 'P-256' };
  const privateKey = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', d, x: to64(raw.slice(1, 33)), y: to64(raw.slice(33)) }, C, false, ['deriveBits']), publicKey = await crypto.subtle.importKey('raw', raw, C, true, []);
  const out = await seal('When I grow up, I want to be a watermelon', 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', 'BTBZMqHH6r4Tts7J_aSIgg', { pair: { privateKey, publicKey }, salt: from64('DGv6ra1nlYgDCS1FRnbzlw') });
  assert.equal(to64(out), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
});

run('a shopkeeper with alerts on is told about orders, and only that shop', async ({ sent, db, as, anon, asha, ram, gupta, place, quote }) => {
  const wait = async n => { for (let i = 0; i < 100 && sent.length < n; i++) await new Promise(r => setTimeout(r, 10)); assert.equal(sent.length, n); return sent.at(-1); }, keys = { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' };
  const on = (who, endpoint, site = 'https://app.example') => who('POST', '/my/alerts', { phone: { endpoint, keys }, site }), fcm = 'https://fcm.googleapis.com/fcm/send/ram';
  const { key } = (await ram('GET', '/my/alerts')).d; assert.equal(from64(key).length, 65); assert.equal((await gupta('GET', '/my/alerts')).d.key, key); const joiner = as((await anon('POST', '/join', { phone: '1000000088', name: 'Nita' })).d.token); assert.equal((await joiner('GET', '/my/alerts')).s, 403, 'shopkeepers only');
  for (const u of ['http://fcm.googleapis.com/x', 'https://evil.example/x', 'https://fcm.googleapis.com.evil.example/x', 'https://fcm.googleapis.com:8443/x', 'https://127.0.0.1/x', 'nonsense']) assert.equal((await on(ram, u)).s, 400, u);
  const first = await place(); assert.equal(sent.length, 0, 'nobody switched alerts on'); assert.equal((await on(ram, fcm)).s, 200); assert.equal((await on(ram, fcm)).s, 200);
  const id = await place(), r = await wait(1); assert.equal(r.url, fcm); assert.ok(!Buffer.from(r.body).toString('latin1').includes(`order/${id}`), 'unreadable on the way');
  const [, jwt, k] = /^vapid t=(.+), k=(.+)$/.exec(r.headers.authorization), [h, c, s] = jwt.split('.'); assert.equal(k, key); const claims = JSON.parse(new TextDecoder().decode(from64(c))); assert.deepEqual([claims.aud, claims.sub], ['https://fcm.googleapis.com', 'https://app.example']);
  const E = { name: 'ECDSA', namedCurve: 'P-256' }; assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, await crypto.subtle.importKey('raw', from64(key), E, false, ['verify']), from64(s), new TextEncoder().encode(`${h}.${c}`)));
  await quote(id); const o = (await asha('GET', `/orders/${id}`)).d; assert.equal(sent.length, 1, 'not for the shop\'s own taps'); await asha('POST', `/orders/${id}/approve`, { method: 'cash', total: o.total }); await wait(2); await asha('POST', `/orders/${id}/cancel`); await wait(3);
  await ram('POST', '/my/alerts/test'); await wait(4); await ram('DELETE', '/my/alerts', { endpoint: fcm }); await asha('POST', `/orders/${first}/cancel`); await new Promise(r => setTimeout(r, 30)); assert.equal(sent.length, 4);
  await on(ram, `${fcm}-gone`); await place(); await wait(5); for (let i = 0; i < 50 && db.prepare('SELECT COUNT(*) n FROM push_phones').get().n; i++) await new Promise(r => setTimeout(r, 10)); assert.equal(db.prepare('SELECT COUNT(*) n FROM push_phones').get().n, 0, 'a phone that is gone is forgotten');
});

run('an alert says the order number and item count, never who ordered', async ({ sent, asha, ram, place }) => {
  const E = { name: 'ECDH', namedCurve: 'P-256' }, me = await crypto.subtle.generateKey(E, true, ['deriveBits']), mine = new Uint8Array(await crypto.subtle.exportKey('raw', me.publicKey)), auth = crypto.getRandomValues(new Uint8Array(16)), enc = new TextEncoder();
  await ram('POST', '/my/alerts', { phone: { endpoint: 'https://fcm.googleapis.com/fcm/send/ram', keys: { p256dh: to64(mine), auth: to64(auth) } }, site: 'https://app.example' }); const id = await place(); for (let i = 0; i < 100 && !sent.length; i++) await new Promise(r => setTimeout(r, 10));
  const b = sent[0].body, salt = b.slice(0, 16), theirs = b.slice(21, 86), kdf = async (salt, key, info, n) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, await crypto.subtle.importKey('raw', key, 'HKDF', false, ['deriveBits']), n * 8));
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', theirs, E, false, []) }, me.privateKey, 256)), ikm = await kdf(auth, shared, new Uint8Array([...enc.encode('WebPush: info\0'), ...mine, ...theirs]), 32);
  const key = await crypto.subtle.importKey('raw', await kdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['decrypt']), plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: await kdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12) }, key, b.slice(86)));
  assert.deepEqual(JSON.parse(new TextDecoder().decode(plain.slice(0, -1))), { title: 'नया ऑर्डर आया है', body: `ऑर्डर ${id} · 1 सामान`, url: `/now/${id}`, tag: `order-${id}` });
});

run('hundreds of mixed actions by many people never leave an old answer behind', async ({ team, ram, gupta, asha, imran, clock }) => {
  let x = 7; const pick = l => l[(x = x * 48271 % 2147483647) % l.length], shops = [[ram, 1], [gupta, 2]], buyers = [asha, imran]; let n = 0, done = 0;
  for (const [s] of shops) for (const phone of ['1000000011', '1000000012']) await s('POST', '/my/khata', { phone, name: 'C', limit: 300000 });
  const look = async () => { for (const [s] of shops) for (const p of ['/me', '/my/orders', '/my/items', '/my/khata']) { const { d } = await s('GET', p); if (p === '/my/khata') for (const k of d) await s('GET', `/my/khata/${k.customer_id}`); }
    for (const c of buyers) { for (const p of ['/me', '/shops', '/shops/1', '/shops/2', '/find?q=atta', '/khata']) await c('GET', p); for (const o of (await c('GET', '/orders')).d.slice(0, 4)) await c('GET', `/orders/${o.id}`); } };
  const act = async () => { const [s, id] = pick(shops), c = pick(buyers), os = (await s('GET', '/my/orders')).d, mine = (await c('GET', '/orders')).d, open = os.filter(o => ['placed', 'quoted', 'approved', 'packed'].includes(o.status)), go = pick(open.length ? open : [null]), done1 = os.find(o => o.no_code), whose = o => o.customer.phone === '1000000011' ? asha : imran, who = go && whose(go), m = pick(mine.length ? mine : [null]), k = pick((await s('GET', '/my/khata')).d), e = pick((await s('GET', `/my/khata/${k.customer_id}`)).d.entries.concat({ id: 0 })), i = pick((await s('GET', '/my/items')).d.items);
    return pick([
      () => c('POST', '/orders', { key: `r${++n}`, shopId: id, lines: [{ productId: 1, qty: 1 }], fulfilment: 'pickup' }), () => c('POST', '/orders', { key: `r${++n}`, shopId: id, lines: [{ productId: 1, qty: 1 }, { productId: 2, qty: 1 }], askMissing: true, fulfilment: 'pickup' }),
      ...Array(5).fill(() => go && { placed: () => s('POST', `/my/orders/${go.id}/quote`, { lines: go.lines.map((l, j) => ({ id: l.id, qty: 1, price: 9000, available: !j || pick([true, false]), finished: true })) }), quoted: () => who('POST', `/orders/${go.id}/approve`, { method: pick(['cash', 'khata']), total: go.total }), approved: () => s('POST', `/my/orders/${go.id}/pack`), packed: () => s('POST', `/my/orders/${go.id}/handover`, { method: go.method, noCode: true }) }[go.status]()),
      () => done1 && whose(done1)('POST', `/orders/${done1.id}/not-received`, { received: pick([true, false]) }), () => m && c('POST', `/orders/${m.id}/cancel`), () => go && s('POST', `/my/orders/${go.id}/cancel`, { reason: 'x' }),
      () => s('POST', `/my/khata/${k.customer_id}/entries`, { kind: pick(['udhar', 'payment']), amount: 20000 }), () => s('PUT', `/my/khata/${k.customer_id}`, { status: pick(['approved', 'stopped']), limit: pick([10000, 300000]) }), () => c('POST', `/khata/entries/${e.id}/flag`, { note: 'x' }), () => s('POST', `/my/khata/entries/${e.id}/resolve`, { reverse: pick([true, false]) }),
      () => s('PATCH', `/my/items/${i.id}`, { price: pick([25000, 26000]) }), () => s('PATCH', `/my/items/${i.id}`, { inStock: true }), () => s('POST', '/my/open', { open: true }), () => c('PATCH', '/me', { name: pick(['A', 'B']) }), () => c('PUT', '/me/location', { lat: 25 + n / 1000, lng: 87, accuracy: 10 }), () => team('POST', `/team/reports/${m?.id || done1?.id || 0}/close`),
    ])(); };
  await look(); // one bill that also marks an item finished, so the shop's page, list and search must all change
  const first = (await asha('POST', '/orders', { key: 'first', shopId: 1, lines: [{ productId: 1, qty: 1 }, { productId: 2, qty: 1 }], fulfilment: 'pickup' })).d.id, fl = (await ram('GET', '/my/orders')).d.find(o => o.id === first).lines;
  assert.equal((await ram('POST', `/my/orders/${first}/quote`, { lines: fl.map((l, j) => ({ id: l.id, qty: 1, price: 9000, available: !j, finished: true })) })).s, 200);
  for (let i = 0; i < 130; i++) { clock.t += 1000; const r = await act(); if (r?.s === 200) done++; if (i % 20 === 0) await look(); }
  assert.ok(done > 80, `only ${done} went through`); const all = (await ram('GET', '/my/orders')).d.concat((await gupta('GET', '/my/orders')).d); for (const st of ['done', 'cancelled']) assert.ok(all.some(o => o.status === st), st); assert.ok(all.some(o => o.method === 'khata'));
});

run('one shop\'s changes do not make the others be read again', async ({ db, ram, gupta, asha, imran }) => {
  let reads = 0; const real = db.prepare.bind(db); db.prepare = sql => { reads++; return real(sql); }; const cost = async (who, p) => { reads = 0; await who('GET', p); return reads; };
  for (const [w, p] of [[gupta, '/my/orders'], [gupta, '/my/items'], [imran, '/orders'], [ram, '/my/orders'], [ram, '/my/items'], [ram, '/me']]) { assert.ok(await cost(w, p) > 0); assert.equal(await cost(w, p), 0, p); }
  await asha('POST', '/orders', { key: 'only-ram', shopId: 1, lines: [{ productId: 1, qty: 1 }], fulfilment: 'pickup' });
  assert.ok(await cost(ram, '/my/orders') > 0); for (const [w, p] of [[gupta, '/my/orders'], [gupta, '/my/items'], [imran, '/orders'], [ram, '/my/items'], [ram, '/me']]) assert.equal(await cost(w, p), 0, p);
  await ram('POST', '/my/open', { open: false }); assert.ok(await cost(gupta, '/my/orders') > 0, 'an unlisted change forgets everything');
}, { check: false });

run('a login ends after 90 days without use, and use keeps it going', async ({ login, clock, db }) => {
  const day = 864e5, a = await login('1000000031'), b = await login('1000000032'); await a('GET', '/me'); await b('GET', '/me');
  for (let i = 0; i < 3; i++) { clock.t += 60 * day; assert.equal((await a('GET', '/me')).s, 200, `use ${i}`); if (i === 0) assert.equal((await b('GET', '/me')).s, 200); }
  assert.equal((await b('GET', '/me')).s, 401); clock.t += 90 * day + 1000; assert.equal((await a('GET', '/me')).s, 401);
  await login('1000000033'); assert.equal(db.prepare('SELECT COUNT(*) n FROM sessions').get().n, 1, 'old logins are removed');
}, { check: false });

run('the team sees how the last alert went, and nothing about the order', async ({ team, ram, db, anon }) => {
  const keys = { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' }, at = async () => { const s = (await team('GET', '/team')).d.shops.find(x => x.id === 1); return [s.alert_phones, s.alert_result]; };
  assert.deepEqual(await at(), [0, null]);
  for (const [name, want] of [['fine', [1, 'accepted']], ['refuse', [1, 'refused 403']], ['silent', [1, 'no answer']], ['gone', [0, 'phone gone']]]) {
    db.prepare('DELETE FROM push_phones').run(); db.prepare('DELETE FROM push_last').run(); db.prepare('DELETE FROM login_tries').run(); assert.equal((await ram('POST', '/my/alerts', { phone: { endpoint: `https://fcm.googleapis.com/fcm/send/${name}`, keys }, site: 'https://app.example' })).s, 200); await ram('POST', '/my/alerts/test');
    for (let i = 0; i < 100 && !(await at())[1]; i++) await new Promise(r => setTimeout(r, 10)); assert.deepEqual(await at(), want); }
  assert.deepEqual(Object.keys(db.prepare('SELECT * FROM push_last').get()), ['user_id', 'at', 'result']);
  const phone = db.prepare('SELECT phone p FROM users WHERE id=(SELECT owner_id FROM shops WHERE id=1)').get().p; await ram('POST', '/my/alerts', { phone: { endpoint: 'https://fcm.googleapis.com/fcm/send/x', keys }, site: 'https://app.example' }); await team('POST', '/team/codes', { phone }); assert.equal((await at())[0], 0, 'a new code also stops alerts on old phones');
});

run('people cannot see or change what is not theirs', async ({ asha, imran, gupta, ram, helper, anon, place }) => {
  const id = await place();
  assert.equal((await imran('GET', `/orders/${id}`)).s, 404);
  assert.equal((await imran('POST', `/orders/${id}/cancel`)).s, 404);
  assert.equal((await gupta('POST', `/my/orders/${id}/reject`)).s, 404);
  assert.equal((await asha('GET', '/my/orders')).s, 403);
  assert.equal((await helper('GET', '/my/orders')).s, 401);
  assert.equal((await ram('GET', '/delivery/orders')).s, 401);
  for (const p of ['/orders', '/khata', '/my/items', '/team']) assert.equal((await anon('GET', p)).s, 401);
  const item = (await ram('GET', '/my/items')).d.items[0].id;
  assert.equal((await gupta('PATCH', `/my/items/${item}`, { price: 1 })).s, 404);
});

run('guards: closed shop, own shop, double tap, code lock, new shop code logs helpers out', async ({ asha, ram, helper, place, ready, clock }) => {
  const body = { key: 'same', shopId: 1, lines: [{ productId: 1, qty: 1 }], fulfilment: 'pickup' };
  const [x, y] = [await asha('POST', '/orders', body), await asha('POST', '/orders', body)];
  assert.equal(x.d.id, y.d.id);
  assert.equal((await ram('POST', '/orders', body)).s, 400);
  await ram('POST', '/my/open', { open: false });
  assert.equal((await asha('POST', '/orders', { ...body, key: 'z' })).s, 400);
  await ram('POST', '/my/open', { open: true });
  const id = await place(); await ready(id, 'cash'); await helper('POST', `/delivery/orders/${id}/start`);
  const { code } = (await asha('GET', `/orders/${id}`)).d;
  for (let i = 0; i < 5; i++) await helper('POST', `/delivery/orders/${id}/handover`, { code: '0000', method: 'cash' });
  assert.equal((await helper('POST', `/delivery/orders/${id}/handover`, { code, method: 'cash' })).s, 429);
  clock.t += 601_000;
  assert.equal((await helper('POST', `/delivery/orders/${id}/failed`, { reason: 'Nobody home' })).s, 200);
  await ram('POST', '/my/delivery-code');
  assert.equal((await helper('GET', '/delivery/orders')).s, 401);
});

run('typed items join the shared product so shops stay comparable', async ({ ram, gupta }) => {
  await ram('POST', '/my/items', { name: 'Green Peas', size: '1 kg', category: 'staples', price: 9000 });
  await gupta('POST', '/my/items', { name: 'green  peas', size: '1KG', category: 'staples', price: 8000 });
  const [a, b] = await Promise.all([ram, gupta].map(async s => (await s('GET', '/my/items')).d.items.find(i => /peas/i.test(i.name_en)).product_id));
  assert.equal(a, b);
});

run('login codes are personal and guessing is stopped', async ({ anon, codes, team, clock }) => {
  assert.equal((await anon('POST', '/login', { phone: '1000000011', code: codes['1000000012'] })).s, 401);
  assert.equal((await anon('POST', '/login', { phone: '1999999999', code: '' })).s, 401);
  for (let i = 0; i < 6; i++) await anon('POST', '/login', { phone: '1000000012', code: '000000' });
  assert.equal((await anon('POST', '/login', { phone: '1000000012', code: codes['1000000012'] })).s, 429);
  assert.equal((await anon('POST', '/login', { phone: '1000000011', code: codes['1000000011'] })).s, 200, 'others are not locked out');
  clock.t += 601_000;
  const fresh = (await team('POST', '/team/codes', { phone: '1000000012' })).d.code;
  assert.equal((await anon('POST', '/login', { phone: '1000000012', code: codes['1000000012'] })).s, 401, 'old code stops working');
  assert.equal((await anon('POST', '/login', { phone: '1000000012', code: fresh })).s, 200);
});

run('new shops stay hidden until the team approves them', async ({ login, asha, team, ram }) => {
  const owner = await login('1000000005'), form = { name: 'Vikas', locality: 'main-road', landmark: 'Bus stand', opens: '08:00', closes: '20:00', delivers: true };
  await owner('POST', '/my/shop', form); await owner('POST', '/my/items', { productId: 1, price: 100 });
  const order = { key: 'v', shopId: 3, lines: [{ productId: 1, qty: 1 }], fulfilment: 'pickup' };
  const hidden = async () => { assert.ok(!(await asha('GET', '/shops')).d.some(s => s.id === 3)); assert.equal((await asha('GET', '/shops/3')).s, 404); assert.equal((await asha('POST', '/orders', order)).s, 404); assert.ok(!(await asha('GET', '/find?q=atta')).d.some(x => x.shop_id === 3)); assert.ok(!(await asha('POST', '/match', { lines: order.lines })).d.some(m => m.shop.id === 3)); };
  await hidden();
  assert.equal((await ram('POST', '/team/shops/3', { status: 'approved' })).s, 401, 'shopkeepers cannot approve');
  assert.equal((await team('POST', '/team/shops/3', { status: 'approved', name_hi: 'Vikas', landmark_hi: 'पास' })).s, 400, 'Hindi name needed');
  await team('POST', '/team/shops/3', { status: 'approved', name_hi: 'विकास किराना', landmark_hi: 'बस स्टैंड के पास' });
  assert.equal((await asha('GET', '/shops/3')).d.shop.name_hi, 'विकास किराना');
  await owner('PUT', '/my/shop', { ...form, closes: '21:00' }); assert.equal((await asha('GET', '/shops/3')).d.shop.name_hi, 'विकास किराना', 'editing times keeps the Hindi name');
  await owner('PUT', '/my/shop', { ...form, name: 'विकास किराना', landmark: 'बस स्टैंड के पास' }); const kept = (await asha('GET', '/shops/3')).d.shop; assert.deepEqual([kept.name, kept.name_hi, kept.landmark], ['Vikas', 'विकास किराना', 'Bus stand'], 'saving in Hindi keeps the English name');
  await team('POST', '/team/shops/3', { status: 'stopped' }); await hidden();
});

run('current location: optional, private, sorts shops, can be deleted', async ({ asha, ram, team, helper, place, db }) => {
  assert.equal((await asha('GET', '/shops')).d[0].distance, null);
  await ram('PUT', '/my/shop/location', { lat: 25.55, lng: 87.57, accuracy: 10 });
  assert.equal((await asha('PUT', '/me/location', { lat: 200, lng: 1, accuracy: 1 })).s, 400);
  await asha('PUT', '/me/location', { lat: 25.54123, lng: 87.57, accuracy: 20 });
  const first = (await asha('GET', '/shops')).d[0]; assert.equal(first.name, 'Ram'); assert.ok(Math.abs(first.distance - 975) < 5);
  await place();
  const seen = JSON.stringify([await asha('GET', '/me'), await ram('GET', '/my/orders'), await ram('GET', '/my/khata'), await team('GET', '/team'), await helper('GET', '/delivery/orders')]);
  assert.ok(!seen.includes('25.54123'), 'exact position must not reach the shop, team or anyone else');
  await asha('PUT', '/me/location', { lat: 25.54123, lng: 87.57, accuracy: 5000 }); assert.equal((await asha('GET', '/shops')).d[0].distance, null, 'rough position gives no distance');
  await asha('DELETE', '/me/location'); assert.deepEqual({ ...db.prepare("SELECT lat,lng,located_at FROM users WHERE phone='1000000011'").get() }, { lat: null, lng: null, located_at: null });
});

run('referral: counted once, only for first login, never for yourself', async ({ asha, anon, team, login }) => {
  const me = async () => (await asha('GET', '/me')).d.user, ref = (await me()).ref_code;
  assert.equal((await anon('POST', '/access', { name: 'New', phone: '1000000021', ref })).s, 200);
  const ask = (await team('GET', '/team')).d.requests[0]; assert.equal(ask.phone, '1000000021');
  const { code } = (await team('POST', '/team/codes', { phone: ask.phone })).d;
  assert.equal((await me()).invited, 0, 'not counted before they join');
  for (let i = 0; i < 2; i++) await anon('POST', '/login', { phone: '1000000021', code });
  assert.equal((await me()).invited, 1);
  await login('1000000022', ref.toLowerCase()); assert.equal((await me()).invited, 2);
  await login('1000000011', ref); await login('1000000012', ref); assert.equal((await me()).invited, 2, 'existing users and yourself do not count');
});

run('Hindi typing: shop name pair is kept, typed item joins the ready list', async ({ login, db }) => {
  const o = await login('1000000006'), form = { nameHi: 'सीमा किराना', name: '', locality: 'main-road', landmark: 'डाकघर के पास', opens: '08:00', closes: '20:00', delivers: false };
  assert.equal((await o('POST', '/my/shop', { ...form, nameHi: '' })).s, 400); await o('POST', '/my/shop', form);
  const names = () => { const s = db.prepare('SELECT name,name_hi FROM shops WHERE id=3').get(); return [s.name, s.name_hi]; };
  assert.deepEqual(names(), ['सीमा किराना', 'सीमा किराना']); await o('PUT', '/my/shop', { ...form, name: 'Seema Kirana' }); assert.deepEqual(names(), ['Seema Kirana', 'सीमा किराना']);
  await o('POST', '/my/items', { name: 'बेसन', nameHi: 'बेसन', size: '500 g', category: 'staples', price: 5000 });
  assert.equal((await o('GET', '/my/items')).d.items[0].name_en, 'Besan');
});

run('delivery app is off unless switched on', async () => {
  const srv = await serve(openDb(':memory:'), {}), post = (p, b) => srv.fetch('/api' + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
  assert.equal((await post('/delivery/login', { code: '1' })).status, 404);
  assert.equal((await post('/team/login', { code: undefined })).status, 401, 'no team code means nobody gets in');
  srv.close();
});

run('repeated checks are answered from memory, but never go stale or cross between people', async ({ asha, imran, ram, place, quote, anon, db }) => {
  const id = await place(), state = async w => (await w('GET', `/orders/${id}`));
  assert.equal((await state(asha)).d.status, 'placed'); assert.equal((await state(asha)).d.status, 'placed');
  assert.equal((await state(imran)).s, 404, 'another customer still gets nothing'); assert.equal((await state(anon)).s, 401);
  await quote(id); assert.equal((await state(asha)).d.status, 'quoted', 'a change shows at once');
  assert.equal((await ram('GET', '/my/orders')).d[0].status, 'quoted');
  await asha('POST', '/logout'); assert.equal((await state(asha)).s, 401, 'logged out means logged out'); assert.ok(db);
});

run('backup keeps orders and khata, leaves out codes and exact positions', async ({ asha, imran, ram, place, ready, team, db, clock }) => {
  await ram('POST', '/my/khata', { phone: '1000000011', name: 'Asha', limit: 100000 }); await ram('POST', '/my/khata/3/entries', { kind: 'udhar', amount: 5000 });
  await asha('PUT', '/me/location', { lat: 25.5, lng: 87.5, accuracy: 10 }); await ready(await place(), 'cash');
  db.prepare('UPDATE users SET referred_by=4 WHERE id=3').run();
  assert.equal((await asha('GET', '/team/backup')).s, 401, 'only the team can download it'); assert.equal((await imran('GET', '/team/backup')).s, 401);
  const file = (await team('GET', '/team/backup')).d, raw = JSON.stringify(file);
  for (const k of ['code_hash', 'code_salt', 'accuracy', 'located_at', 'delivery_code', '"code"', 'token']) assert.ok(!raw.includes(k), `${k} left out`);
  assert.ok(file.tables.users.every(u => !('lat' in u)));
  const fresh = openDb(':memory:'); load(fresh, JSON.parse(raw));
  assert.deepEqual(dump(fresh, clock.t).tables, file.tables); assert.match(fresh.prepare('SELECT code FROM orders').get().code, /^\d{4}$/);
  assert.throws(() => load(fresh, file), /already has people/); assert.throws(() => load(openDb(':memory:'), {}), /not a Rashan-Wala/);
});

run('going back to a backup: everything as it was, and it can be undone', async ({ anon, as, asha, ram, place, ready, team, db, clock, vault, codes }) => {
  const all = () => dump(db, 0, true), money = () => ram('GET', '/my/khata').then(r => JSON.stringify(r.d));
  await ram('POST', '/my/khata', { phone: '1000000011', name: 'Asha', limit: 100000 }); await ram('POST', '/my/khata/3/entries', { kind: 'udhar', amount: 5000 }); const open = await place(); await ready(await place(), 'cash');
  await asha('PUT', '/me/location', { lat: 25.5, lng: 87.5, accuracy: 10 }); await backUp(db, vault, clock.t, 'daily'); const then = all(), owed = await money(), at = clock.t; clock.t += 60_000;
  assert.ok(!('lat' in then.tables.users[0]), 'customers\' exact positions are not in it');
  const late = as((await anon('POST', '/join', { name: 'Later', phone: '1000000061' })).d.token); await place({}, late); await ram('POST', '/my/khata/3/entries', { kind: 'udhar', amount: 700 }); await asha('POST', `/orders/${open}/cancel`); const after = all(); assert.notEqual(await money(), owed);
  for (const [who, s] of [[anon, 401], [asha, 401], [ram, 401]]) { assert.equal((await who('POST', `/team/backups/${at}/go-back`, { sure: true })).s, s); assert.equal((await who('POST', '/team/backups')).s, s); assert.equal((await who('DELETE', '/team/faults')).s, s); }
  assert.equal((await team('POST', `/team/backups/${at}/go-back`, {})).s, 400); assert.equal((await team('POST', '/team/backups/5/go-back', { sure: true })).s, 404); assert.deepEqual(all(), after, 'nothing changed yet');
  assert.equal((await team('POST', `/team/backups/${at}/go-back`, { sure: true })).s, 200); assert.deepEqual(all(), then); assert.equal(await money(), owed);
  assert.equal((await late('GET', '/me')).s, 401, 'someone who joined later is logged out'); assert.equal((await asha('GET', `/orders/${open}`)).d.status, 'placed'); assert.equal((await ram('GET', '/my/orders')).s, 200);
  assert.equal((await anon('POST', '/login', { phone: '1000000001', code: codes['1000000001'] })).s, 200, 'the same code still works');
  const again = as((await anon('POST', '/join', { name: 'Other', phone: '1000000062' })).d.token); assert.equal((await again('GET', '/orders')).d.length, 0); assert.equal((await late('GET', '/me')).s, 401, 'and never becomes someone else');
  const undo = (await team('GET', '/team')).d.backups.list.find(b => b.why === 'before going back'); assert.equal((await team('POST', `/team/backups/${undo.at}/go-back`, { sure: true })).s, 200); assert.deepEqual(all(), after, 'undone');
});

run('backups: 14 daily and 5 others stay, large ones survive, a broken one changes nothing', async ({ team, db, clock, vault }) => {
  for (let i = 0; i < 20; i++) await backUp(db, vault, clock.t + i * 864e5, 'daily'); for (let i = 0; i < 8; i++) { clock.t += 1000; assert.equal((await team('POST', '/team/backups')).s, 200); }
  const { list, now } = (await team('GET', '/team')).d.backups; assert.deepEqual([list.filter(b => b.why === 'daily').length, list.filter(b => b.why === 'by hand').length], [14, 5]); assert.deepEqual(now, { people: 4, shops: 2, orders: 0 });
  assert.equal(db.prepare('SELECT COUNT(DISTINCT at) n FROM backup_parts').get().n, 19);
  const big = 'x'.repeat(2_000_001); vault.save({ at: 7, why: 'daily', people: 0, shops: 0, orders: 0 }, big); assert.equal(vault.read(7), null, 'the oldest goes first'); vault.save({ at: clock.t * 2, why: 'daily', people: 0, shops: 0, orders: 0 }, big); assert.equal(vault.read(clock.t * 2), big);
  const before = JSON.stringify(dump(db, 0, true)); assert.equal((await team('POST', `/team/backups/${clock.t * 2}/go-back`, { sure: true })).s, 500); assert.equal(JSON.stringify(dump(db, 0, true)), before);
});

run('a backup from testing brings testing back; one from after does not', async ({ team, db, vault, clock }) => {
  await backUp(db, vault, 5, 'daily'); await team('POST', '/team/go-live', { sure: true, tests: [] }); await backUp(db, vault, 6, 'daily'); assert.equal((await team('GET', '/team')).d.testing, null);
  await team('POST', '/team/backups/5/go-back', { sure: true }); assert.ok((await team('GET', '/team')).d.testing); clock.t += 1000; await team('POST', '/team/backups/6/go-back', { sure: true }); assert.equal((await team('GET', '/team')).d.testing, null);
});

run('what broke shows on the team page, without anything about people', async ({ anon, asha, team, db }) => {
  assert.equal(clean('Unexpected token in "Asha 9876543210" at 98765 43210, गीता देवी a@b.in'), 'Unexpected token in "…" at #, … … …');
  for (let i = 0; i < 3; i++) await anon('POST', '/oops', { side: 'customer', what: "Cannot read 'गीता' of undefined", where: '/order/12 index-4x.js:9:169599' });
  await anon('POST', '/oops', { side: 'nonsense', what: {}, where: null }); const list = (await team('GET', '/team')).d.faults; assert.equal(list.length, 2); const f = list.find(x => x.side === 'customer'); assert.deepEqual([f.n, f.place, f.what], [3, '/order/# index-4x.js:9:169599', 'Cannot read "…" of undefined']);
  db.exec('ALTER TABLE items RENAME TO items_x'); assert.equal((await asha('GET', '/shops/1')).s, 500); db.exec('ALTER TABLE items_x RENAME TO items'); const s = (await team('GET', '/team')).d.faults.find(x => x.side === 'server'); assert.match(s.place, /^GET \/api\/shops/); assert.match(s.what, /items/);
  assert.equal((await team('DELETE', '/team/faults')).s, 200); assert.equal((await team('GET', '/team')).d.faults.length, 0);
  for (let i = 0; i < 20; i++) await anon('POST', '/oops', { what: `x${'abcdefghijklmnopqrstuvwxyz'[i]}` }); assert.equal((await anon('POST', '/oops', { what: 'y' })).s, 429);
});

run('beta sign-up: look freely, join with a number, but the shop side needs the code', async ({ anon, as, asha, ram, clock, db }) => {
  const shops = await anon('GET', '/shops'); assert.equal(shops.s, 200); assert.ok(shops.d.length === 2 && shops.d.every(s => !('phone' in s)), 'shop numbers are never sent');
  assert.ok(!('phone' in (await anon('GET', '/shops/1')).d.shop)); assert.equal((await anon('GET', '/me')).d.user, null); assert.equal((await as('made-up')('GET', '/shops')).s, 401);
  for (const [m, p] of [['GET', '/orders'], ['GET', '/khata'], ['POST', '/orders'], ['PATCH', '/me'], ['PUT', '/me/location'], ['GET', '/my/orders']]) assert.equal((await anon(m, p, m === 'GET' ? undefined : {})).s, 401, p);
  assert.equal((await anon('POST', '/join', { name: '', phone: '1000000041' })).s, 400); assert.equal((await anon('POST', '/join', { name: 'N', phone: '12' })).s, 400);
  const ref = (await asha('GET', '/me')).d.user.ref_code, n = as((await anon('POST', '/join', { name: 'New', phone: '1000000041', locality: 'main-road', place: { lat: 25.5, lng: 87.5, accuracy: 10 }, ref })).d.token);
  const me = (await n('GET', '/me')).d; assert.deepEqual([me.user.name, me.user.locality, me.by_code, me.shop], ['New', 'main-road', false, null]); assert.ok(me.user.located_at && !('lat' in me.user));
  assert.equal((await asha('GET', '/me')).d.user.invited, 1); assert.ok(!('phone' in (await n('GET', '/shops/1')).d.shop));
  assert.equal((await n('POST', '/orders', { key: 'j', shopId: 1, lines: [{ productId: 1, qty: 1 }], fulfilment: 'pickup' })).s, 200);
  // Typing a shopkeeper's number does not open their shop.
  const fake = as((await anon('POST', '/join', { name: 'Fake', phone: '1000000001' })).d.token);
  assert.equal((await fake('GET', '/me')).d.shop, null); assert.equal((await fake('GET', '/me')).d.user.name, 'Name', 'their name is not overwritten');
  for (const [m, p, b] of [['GET', '/my/orders'], ['GET', '/my/khata'], ['GET', '/my/items'], ['PUT', '/my/shop', {}], ['POST', '/my/items', { productId: 1, price: 1 }]]) assert.equal((await fake(m, p, b)).s, 403, p);
  assert.equal((await n('POST', '/my/shop', {})).s, 403, 'a shop cannot be added without a code'); assert.equal((await ram('GET', '/my/orders')).s, 200);
  for (let i = 0; i < 60; i++) await anon('POST', '/join', { name: 'x', phone: String(1000001000 + i) }); assert.equal((await anon('POST', '/join', { name: 'x', phone: '1000002000' })).s, 429); clock.t += 601_000;
  assert.equal((await anon('POST', '/join', { name: 'x', phone: '1000002000' })).s, 200); assert.ok(db);
});

run('a short team code works, no team code means nobody', async () => {
  for (const [adminCode, code, s] of [['7', '7', 200], ['7', '8', 401], [undefined, '', 401]]) { const srv = await serve(openDb(':memory:'), { adminCode }); assert.equal((await srv.fetch('/api/team/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code }) })).status, s); srv.close(); }
});

run('going live empties the samples and ends the shared code, once, and never touches a real person', async () => {
  const db = openDb(':memory:'), now = Date.now(); db.transaction(() => fillDemo(db, now)); const srv = await serve(db, { adminCode: 'team-code-9', shopCode: 'cholesamosa' });
  const call = async (method, p, body, token = '') => { const r = await srv.fetch('/api' + p, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) }); return { s: r.status, d: await r.json() }; };
  const team = (await call('POST', '/team/login', { code: 'team-code-9' })).d.token, shop = await call('POST', '/login', { phone: '1000000001', code: 'cholesamosa' }), go = (t = team, sure = true) => call('POST', '/team/go-live', { sure }, t), rows = t => db.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n;
  assert.equal(shop.s, 200); assert.equal((await go('')).s, 401); assert.equal((await go(shop.d.token)).s, 401, 'only the team'); assert.equal((await go(team, false)).s, 400, 'asks first'); assert.equal((await call('GET', '/me')).d.testing, true);
  db.exec("INSERT INTO access_requests VALUES('9000000001','Real',NULL,1); INSERT INTO users(phone,name,created_at,ref_code) VALUES('9000000002','Real',1,'REAL')");
  const seen = (await call('GET', '/team', null, team)).d.testing.real; assert.deepEqual(seen, ['9000000001', '9000000002']);
  for (const tests of [undefined, [], ['9000000001']]) assert.equal((await call('POST', '/team/go-live', { sure: true, tests }, team)).s, 409, 'a number the team has not confirmed stops it'); assert.ok(rows('orders') > 0);
  const usual = db.prepare('SELECT COUNT(*) n FROM products WHERE starter=1').get().n; assert.equal((await call('POST', '/team/go-live', { sure: true, tests: seen }, team)).s, 200);
  for (const t of ['users', 'shops', 'items', 'orders', 'order_lines', 'order_events', 'khata', 'khata_entries', 'access_requests']) assert.equal(rows(t), 0, t);
  assert.equal(rows('products'), usual); assert.equal((await call('GET', '/shops')).d.length, 0); assert.equal((await call('GET', '/my/orders', null, shop.d.token)).s, 401, 'old logins end');
  assert.equal((await call('POST', '/login', { phone: '1000000001', code: 'cholesamosa' })).s, 401, 'the shared code has ended'); assert.equal((await call('GET', '/team', null, team)).d.testing, null);
  const own = await call('POST', '/team/codes', { phone: '1000000001', name: 'New' }, team); assert.equal((await call('POST', '/login', { phone: '1000000001', code: own.d.code })).s, 200, 'a personal code works');
  assert.equal((await call('GET', '/me')).d.testing, false, 'the test line goes too'); assert.equal((await go()).s, 409, 'only once'); assert.equal(rows('users'), 1); srv.close();
});

run('the number decides: customer, shop or both; and shopkeepers make their own password', async ({ anon, as, asha, ram, gupta, team, place }) => {
  const who = async phone => (await anon('POST', '/who', { phone })).d;
  assert.deepEqual(await who('1000000099'), { known: false, shop: false, buyer: false, own: false }); await anon('POST', '/join', { name: 'Only buys', phone: '1000000098' }); assert.deepEqual(await who('1000000098'), { known: true, shop: false, buyer: false, own: false });
  const shopPhone = (await ram('GET', '/me')).d.user.phone; assert.deepEqual(await who(shopPhone), { known: true, shop: true, buyer: false, own: false });
  const joined = await anon('POST', '/join', { phone: shopPhone }); assert.equal(joined.s, 200, 'a known number needs no name'); assert.equal((await anon('POST', '/join', { phone: '1000000099' })).s, 400, 'a new one does');
  assert.equal((await who(shopPhone)).buyer, true, 'now both'); const buyer = as(joined.d.token); assert.equal((await buyer('GET', '/my/orders')).s, 403, 'buying never opens the shop'); assert.equal((await buyer('POST', '/my/password', { password: 'mine-now' })).s, 403);
  const { code } = (await team('POST', '/team/codes', { phone: shopPhone })).d, log = code => anon('POST', '/login', { phone: shopPhone, code }), one = as((await log(code)).d.token), two = as((await log(code)).d.token);
  assert.equal((await one('GET', '/me')).d.own_password, false);
  for (const password of ['', '12345', '111111', '123456', shopPhone, 'x'.repeat(41)]) assert.equal((await one('POST', '/my/password', { password })).s, 400, password);
  assert.equal((await one('POST', '/my/password', { password: ' Meri Dukaan ' })).s, 200); assert.equal((await one('GET', '/me')).d.own_password, true); assert.equal((await two('GET', '/me')).s, 401, 'other phones log in again');
  assert.equal((await log(code)).s, 401, 'the first code has ended'); assert.equal((await log('meri dukaan')).s, 401); assert.equal((await log('Meri Dukaan')).s, 200); assert.equal((await who(shopPhone)).own, true);
  const fresh = (await team('POST', '/team/codes', { phone: shopPhone })).d.code; assert.equal((await log('Meri Dukaan')).s, 401, 'forgotten: a new code replaces it'); assert.equal((await as((await log(fresh)).d.token)('GET', '/me')).d.own_password, false);
  assert.ok(asha && gupta && place); for (let i = 0; i < 60; i++) await who('1000000099'); assert.equal((await anon('POST', '/who', { phone: '1000000099' })).s, 429, 'numbers cannot be tried in bulk');
});

run('one shared shopkeeper code opens any number, only on the shop side', async ({ anon }) => {
  assert.equal((await anon('POST', '/login', { phone: '1000000001', code: 'cholesamosa' })).s, 401, 'off unless set');
  const srv = await serve(openDb(':memory:'), { shopCode: 'cholesamosa' }), call = async (method, p, body, token = '') => { const r = await srv.fetch('/api' + p, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) }); return { s: r.status, d: await r.json() }; };
  for (const code of ['', 'chole', 'cholesamosa1']) assert.equal((await call('POST', '/login', { phone: '1000000061', code })).s, 401);
  const { token } = (await call('POST', '/login', { phone: '1000000061', code: ' Cholesamosa' })).d, me = (await call('GET', '/me', null, token)).d;
  assert.deepEqual([me.by_code, me.user.name, me.shop], [true, '', null]); srv.close();
});

test('sample data adds up and moves through every step', async () => {
  const db = openDb(':memory:'), now = Math.floor(Date.now() / 864e5) * 864e5 + 6.5 * 36e5; db.transaction(() => fillDemo(db, now)); const srv = await serve(db, { adminCode: 'team-code-9', now: () => now });
  const as = token => async (method, p, body) => { const r = await srv.fetch('/api' + p, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) }); return { s: r.status, d: await r.json() }; }, anon = as(''), team = as((await anon('POST', '/team/login', { code: 'team-code-9' })).d.token);
  assert.equal((await team('POST', '/team/demo', { again: true })).s, 404, 'nothing online can wipe the data');
  const cust = async p => as((await anon('POST', '/join', { name: 'x', phone: p })).d.token), rahul = await cust('1000000011'), mohan = await cust('1000000013'), t = (await team('GET', '/team')).d;
  assert.deepEqual([t.shops.length, t.people.length], [4, 8]);
  const shop = as((await anon('POST', '/login', { phone: '1000000001', code: (await team('POST', '/team/codes', { phone: '1000000001' })).d.code })).d.token), list = async () => (await shop('GET', '/my/orders')).d;
  assert.deepEqual((await list()).map(o => o.status).sort(), ['approved', 'done', 'done', 'done', 'packed', 'placed', 'quoted', 'rejected']);
  for (const o of await list()) if (o.total !== null) assert.equal(o.total, o.lines.filter(l => l.available).reduce((s, l) => s + l.qty * l.price, 0), `order ${o.id} adds up`);
  const bill = (await rahul('GET', '/orders')).d.find(o => o.status === 'quoted'), k0 = (await rahul('GET', '/khata')).d[0]; assert.ok(k0.due > 0);
  assert.equal((await rahul('POST', `/orders/${bill.id}/approve`, { method: 'khata', total: bill.total })).s, 200); assert.equal((await shop('POST', `/my/orders/${bill.id}/pack`)).s, 200);
  const bag = (await mohan('GET', '/orders')).d.find(o => o.status === 'packed'); assert.match(bag.code, /^\d{4}$/); assert.equal((await shop('POST', `/my/orders/${bag.id}/handover`, { code: bag.code, method: 'khata' })).s, 200);
  const ks = (await shop('GET', '/my/khata')).d; assert.equal(ks.filter(k => k.status === 'requested').length, 1); assert.equal(ks.reduce((n, k) => n + k.open, 0), 1);
  srv.close();
});

run('a long history shortens the shop list, but never hides unfinished or unpaid orders', async ({ db, ram, asha, place, clock }) => {
  const open = await place(asha), unpaid = await place(asha), shop = db.prepare('SELECT shop_id FROM orders WHERE id=?').get(open).shop_id;
  db.prepare(`UPDATE orders SET status='done',payment_state='missing' WHERE id=?`).run(unpaid);
  for (let i = 0; i < 60; i++) db.prepare(`INSERT INTO orders(client_key,shop_id,customer_id,fulfilment,address,note,status,payment_state,code,created_at,updated_at) SELECT 'old-'||?,shop_id,customer_id,'pickup','','','done','confirmed','1111',?,? FROM orders WHERE id=?`).run(i, clock.t, clock.t, open);
  const ids = async () => (await ram('GET', '/my/orders')).d.map(o => o.id);
  assert.equal((await ids()).length, 62, 'the last day is complete'); clock.t += 2 * 864e5; await ram('POST', '/my/open', { open: true });
  const list = await ids(); assert.equal(list.length, 32); assert.ok(list.includes(open) && list.includes(unpaid)); assert.deepEqual(list, [...list].sort((a, b) => b - a)); assert.ok(shop);
});
