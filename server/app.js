import { indiaTime } from '../shared/hours.js';
import { newKeys, request, validSub } from './push.js';
import { exact, matches, prepare, words as wordsOf } from '../shared/search.js';
import express from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import { addUser, codeMatches, matchKey, testing, tx, setCode } from './db.js';
import { adminRoutes } from './admin.js';
import { note } from './faults.js';
import { nearest } from '../shared/near.js';

class Fail extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const bad = (cond, msg, status = 400) => { if (cond) throw new Fail(status, msg); };
const text = (v, max, msg) => { const s = typeof v === 'string' ? v.trim() : ''; bad(msg && !s, msg); bad(s.length > max, 'That text is too long'); return s; };
const int = (v, min, max, msg) => { bad(!Number.isInteger(v) || v < min || v > max, msg); return v; };
const phoneOf = v => { const p = String(v ?? '').replace(/\D/g, ''); bad(p.length !== 10, 'Enter a 10-digit phone number'); return p; };
const MAX_MONEY = 10_000_000; // ₹1 lakh
const money = v => int(v, 1, MAX_MONEY, 'Enter a valid amount');
const METHODS = ['cash', 'upi', 'khata'];

export function createApp(db, { adminCode, shopCode, now = Date.now, dist, deliveryApp = false, behindProxy = false, send = (url, o) => fetch(url, { ...o, signal: AbortSignal.timeout(8000) }), later = () => {}, testWait = 8000, audit = null, vault = null } = {}) {
  const app = express();
  if (behindProxy) app.set('trust proxy', 1);
  app.use(express.json({ limit: '100kb' }));
  // Phones ask the same questions every few seconds. The last answer is kept, per login, until something it shows changes or
  // a half hour begins (shops open and close then). `shows` says what an answer is made of and `changes` what a request alters:
  //   s = a shop's orders and khata, i = a shop's items, u = what one customer sees, find = prices across shops.
  // Anything not listed in `changes` forgets every answer, so a new route is safe until someone lists it here.
  const order = req => { const o = one('SELECT shop_id s,customer_id c FROM orders WHERE id=?', Number(req.params.id) || 0); return o && [`s${o.s}`, `u${o.c}`]; };
  const entry = req => { const e = one('SELECT shop_id s,customer_id c FROM khata_entries WHERE id=?', Number(req.params.id) || 0); return e && [`s${e.s}`, `u${e.c}`]; };
  const khataOf = req => req.shop && [`s${req.shop.id}`, `u${Number(req.params.cid) || 0}`], stock = req => req.shop && [`i${req.shop.id}`, 'find'], none = () => [];
  const shows = {
    '/api/me': r => [`u${r.uid}`], '/api/shops': r => [`u${r.uid}`], '/api/shops/:id': r => [`u${r.uid}`, `i${Number(r.params.id)}`], '/api/find': () => ['find'],
    '/api/orders': r => [`u${r.uid}`], '/api/orders/:id': r => [`u${r.uid}`], '/api/khata': r => [`u${r.uid}`],
    '/api/my/orders': r => [`s${r.shop.id}`], '/api/my/items': r => [`i${r.shop.id}`], '/api/my/khata': r => [`s${r.shop.id}`], '/api/my/khata/:cid': r => [`s${r.shop.id}`],
  };
  const changes = {
    'POST /api/orders': (r, sent) => sent.id && order({ params: sent }), 'POST /api/orders/:id/approve': order, 'POST /api/orders/:id/cancel': order, 'POST /api/orders/:id/not-received': order,
    'POST /api/my/orders/:id/quote': r => { const o = order(r); return o && [...o, ...stock(r)]; }, 'POST /api/my/orders/:id/accept': r => { const o = order(r); return o && [...o, ...stock(r)]; }, 'POST /api/my/orders/:id/reject': order, 'POST /api/my/orders/:id/cancel': order, 'POST /api/my/orders/:id/pack': order, 'POST /api/my/orders/:id/handover': order,
    'POST /api/khata/request': r => { const id = Number(r.body?.shopId); return id && [`s${id}`, `u${r.uid}`]; }, 'POST /api/khata/entries/:id/flag': entry, 'POST /api/my/khata/entries/:id/resolve': entry,
    'PUT /api/my/khata/:cid': khataOf, 'POST /api/my/khata/:cid/entries': khataOf, 'POST /api/my/items': stock, 'PATCH /api/my/items/:id': stock, 'DELETE /api/my/items/:id': stock,
    'PUT /api/me/location': r => [`u${r.uid}`], 'DELETE /api/me/location': r => [`u${r.uid}`],
    'POST /api/match': none, 'POST /api/oops': none, 'POST /api/who': none, 'POST /api/access': none, 'POST /api/my/alerts': none, 'DELETE /api/my/alerts': none, 'POST /api/my/alerts/test': none,
  };
  const kept = new Map(), count = new Map(), more = x => count.set(x, (count.get(x) || 0) + 1);
  const stamp = parts => [Math.floor(now() / 1_800_000), 'all', ...parts].map((x, i) => i ? count.get(x) || 0 : x).join();
  app.use('/api', (req, res, next) => {
    const send = res.json.bind(res);
    // Browsers may reuse an answer only after asking, and forget them all when a login ends.
    res.set('cache-control', 'private, no-cache');
    if (req.method !== 'GET') {
      res.json = body => { const parts = changes[`${req.method} ${req.route?.path}`]?.(req, body || {}); if (parts) { parts.forEach(more); if (parts.length) more('any'); } else { more('all'); kept.clear(); } return send(body); };
      return next();
    }
    if (req.path.startsWith('/team')) return next();
    const key = `${req.get('authorization')} ${req.originalUrl}`, old = kept.get(key), same = old && old.stamp === stamp(old.parts);
    if (same && !audit) return res.type('json').send(old.body);
    res.json = body => {
      if (same && res.statusCode === 200 && JSON.stringify(body) !== old.body) audit(req.originalUrl);
      if (res.statusCode === 200) { if (kept.size >= 1000) kept.clear(); const parts = shows[req.route?.path]?.(req) || ['any']; kept.set(key, { parts, stamp: stamp(parts), body: JSON.stringify(body) }); }
      return send(body);
    };
    next();
  });
  const q = (sql, ...a) => db.prepare(sql).all(...a);
  const one = (sql, ...a) => db.prepare(sql).get(...a);
  const run = (sql, ...a) => db.prepare(sql).run(...a);
  const digits = n => String(crypto.randomInt(10 ** (n - 1), 10 ** n));

  // ---- login ----
  // Counts wrong tries by network and by phone number, so one person's code cannot be guessed from many places.
  // Kept in the database, because the server may restart at any quiet moment.
  const guard = (keys, ok, msg) => {
    const live = k => { const f = one('SELECT n,at FROM login_tries WHERE key=?', k); return f && now() - f.at < 600_000 ? f : null; };
    bad(keys.some(([k, max]) => (live(k)?.n || 0) >= max), 'Too many tries. Wait 10 minutes', 429);
    if (ok()) return;
    run('DELETE FROM login_tries WHERE at<?', now() - 600_000);
    for (const [k] of keys) run('INSERT INTO login_tries VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET n=n+1', k, now());
    if (msg) throw new Fail(401, msg);
  };
  // A login ends after 90 days without use. The last use is noted once a day at most.
  const UNUSED = 90 * 864e5;
  const session = (userId, shopId, byCode = 0) => {
    const token = crypto.randomBytes(24).toString('base64url');
    run('DELETE FROM sessions WHERE used_at<?', now() - UNUSED);
    run('INSERT INTO sessions(token,user_id,delivery_shop_id,created_at,used_at,by_code) VALUES(?,?,?,?,?,?)', token, userId, shopId, now(), now(), byCode);
    return token;
  };
  const sessionOf = req => {
    const s = one('SELECT * FROM sessions WHERE token=?', (req.get('authorization') || '').replace('Bearer ', ''));
    bad(!s || now() - s.used_at > UNUSED, 'Please log in again', 401);
    if (now() - s.used_at > 864e5) run('UPDATE sessions SET used_at=? WHERE token=?', now(), s.token);
    return s;
  };
  const user = (req, _r, next) => { const s = sessionOf(req); bad(!s.user_id, 'Please log in again', 401); req.uid = s.user_id; req.byCode = !!s.by_code; next(); };
  // Anyone may look at shops and prices. Without a login there is simply no person attached.
  const visitor = (req, res, next) => { if (/^Bearer \S/.test(req.get('authorization') || '')) return user(req, res, next); req.uid = null; next(); };
  // Customers give only a phone number in the beta, so the shopkeeper side always asks for the personal code too.
  const keeper = (req, res, next) => user(req, res, () => { bad(!req.byCode, 'Log in as a shopkeeper first', 403); next(); });
  const owner = (req, res, next) => keeper(req, res, () => {
    req.shop = one('SELECT * FROM shops WHERE owner_id=?', req.uid);
    bad(!req.shop, 'Set up your shop first', 403); next();
  });
  const helper = (req, _r, next) => { const s = sessionOf(req); bad(!s.delivery_shop_id, 'Please log in again', 401); req.shopId = s.delivery_shop_id; next(); };

  const referrer = v => one('SELECT id FROM users WHERE ref_code=?', String(v ?? '').toUpperCase())?.id ?? null;
  const joined = (u, ref) => {
    if (u.first_login_at) return;
    const by = referrer(ref);
    run('UPDATE users SET first_login_at=?,referred_by=COALESCE(referred_by,?) WHERE id=?', now(), by === u.id ? null : by, u.id);
  };
  // BETA ONLY: a customer gives a name and number and is in. Nothing proves the number is theirs, so anyone who
  // types it sees that customer's orders and khata. Add a real check here before real customers use this.
  // What a number is, so the app knows what to ask next. Only the shop's side is ever protected by the answer that follows.
  app.post('/api/who', (req, res) => {
    const phone = phoneOf(req.body?.phone); guard([[`who ${req.ip}`, 60]], () => false);
    const u = one(`SELECT id,name,own_password,code_hash IS NOT NULL OR EXISTS(SELECT 1 FROM shops WHERE owner_id=u.id) shop,
      EXISTS(SELECT 1 FROM orders WHERE customer_id=u.id) OR EXISTS(SELECT 1 FROM khata WHERE customer_id=u.id) OR EXISTS(SELECT 1 FROM sessions WHERE user_id=u.id AND by_code=0) buyer FROM users u WHERE phone=?`, phone);
    res.json({ known: !!u?.name, shop: !!u?.shop, buyer: !!(u?.shop && u.buyer), own: !!(u?.shop && u.own_password) });
  });
  app.post('/api/join', (req, res) => {
    const b = req.body || {}, phone = phoneOf(b.phone), name = one(`SELECT name FROM users WHERE phone=? AND name<>''`, phone)?.name || text(b.name, 60, 'Enter your name');
    const locality = b.locality == null ? null : localityOf(b.locality), at = b.place ? placeOf(b.place) : null;
    guard([[`join ${req.ip}`, 60]], () => false);
    const id = tx(db, () => {
      const id = addUser(db, phone, name, now()), u = one('SELECT * FROM users WHERE id=?', id);
      if (!u.name) run('UPDATE users SET name=? WHERE id=?', name, id);
      if (locality) run('UPDATE users SET locality=? WHERE id=?', locality, id);
      if (at) run('UPDATE users SET lat=?,lng=?,accuracy=?,located_at=? WHERE id=?', ...at, b.place.accuracy, now(), id);
      joined(u, b.ref); return id;
    });
    res.json({ token: session(id, null) });
  });
  app.post('/api/login', (req, res) => {
    const phone = phoneOf(req.body?.phone), find = () => one('SELECT * FROM users WHERE phone=?', phone), code = String(req.body?.code ?? '').trim();
    // BETA ONLY: one code shared by all shopkeepers, for any number. Anyone who knows it can open any shop.
    const shared = !!shopCode && code.toLowerCase() === shopCode.toLowerCase() && !one(`SELECT 1 x FROM settings WHERE key='live'`);
    guard([[`ip ${req.ip}`, 30], [`phone ${phone}`, 6]], () => shared || codeMatches(find(), code), 'Phone number or code is wrong');
    if (shared) addUser(db, phone, '', now());
    const u = find();
    joined(u, req.body?.ref);
    res.json({ token: session(u.id, null, 1) });
  });
  // Any other phone logged in to this shop has to use the new password.
  app.post('/api/my/password', keeper, (req, res) => {
    const p = String(req.body?.password ?? '').trim(), { phone } = one('SELECT phone FROM users WHERE id=?', req.uid);
    bad(p.length < 6, 'Use at least 6 letters or numbers'); bad(p.length > 40, 'That text is too long');
    bad(/^(.)\1+$/.test(p) || '01234567890'.includes(p) || p === phone || p.toLowerCase() === shopCode?.toLowerCase(), 'This password is too easy to guess');
    tx(db, () => { setCode(db, req.uid, p, 1); run('DELETE FROM sessions WHERE user_id=? AND by_code=1 AND token<>?', req.uid, req.get('authorization').replace('Bearer ', '')); }); res.json({});
  });
  // Someone invited by a link asks the team for a code. The answer never says whether a number is already known.
  app.post('/api/access', (req, res) => {
    const phone = phoneOf(req.body?.phone), name = text(req.body?.name, 60, 'Enter your name');
    guard([[`ask ${req.ip}`, 10]], () => false);
    if (one('SELECT COUNT(*) n FROM access_requests').n < 1000) run('INSERT OR IGNORE INTO access_requests VALUES(?,?,?,?)', phone, name, referrer(req.body?.ref), now());
    res.json({});
  });
  if (deliveryApp) app.post('/api/delivery/login', (req, res) => {
    const s = one('SELECT id FROM shops WHERE delivery_code=?', String(req.body?.code ?? ''));
    guard([[`ip ${req.ip}`, 30]], () => !!s, 'Wrong shop code');
    res.json({ token: session(null, s.id) });
  });
  app.post('/api/logout', (req, res) => { run('DELETE FROM sessions WHERE token=?', sessionOf(req).token); res.set('clear-site-data', '"cache"'); res.json({}); });
  app.get('/api/me', visitor, (req, res) => res.json({
    // The exact position is never sent back. Only the delivery app (v2) may read it.
    user: one(`SELECT u.id,u.phone,u.name,u.locality,u.ref_code,u.located_at,(SELECT COUNT(*) FROM users r WHERE r.referred_by=u.id AND r.first_login_at IS NOT NULL) invited FROM users u WHERE id=?`, req.uid) || null, by_code: !!req.byCode, own_password: !!one('SELECT 1 x FROM users WHERE id=? AND own_password=1', req.uid),
    shop: req.byCode && one('SELECT id,name,name_hi,locality,landmark,landmark_hi,opens,closes,is_open,delivers,delivery_fee,status,lat IS NOT NULL has_location FROM shops WHERE owner_id=?', req.uid) || null,
    categories: q('SELECT id,name_en,name_hi FROM categories ORDER BY sort'), localities: q('SELECT id,name_en,name_hi,pin FROM localities ORDER BY sort'),
    testing: !one(`SELECT 1 x FROM settings WHERE key='live'`), // until the team removes the sample data
  }));
  const localityOf = v => { bad(!one('SELECT 1 x FROM localities WHERE id=?', String(v)), 'Choose your locality'); return String(v); };
  const placeOf = b => { const ok = (v, max) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= max; bad(!ok(b?.lat, 90) || !ok(b?.lng, 180) || !ok(b?.accuracy, 1e7), 'Your location could not be found'); return [b.lat, b.lng]; };
  app.patch('/api/me', user, (req, res) => {
    const b = req.body || {};
    if (b.name !== undefined) run('UPDATE users SET name=? WHERE id=?', text(b.name, 60, 'Enter your name'), req.uid);
    if (b.locality !== undefined) run('UPDATE users SET locality=? WHERE id=?', localityOf(b.locality), req.uid);
    res.json({});
  });
  // One current position, replaced each time. No history and no background tracking.
  app.put('/api/me/location', user, (req, res) => { const p = placeOf(req.body); run('UPDATE users SET lat=?,lng=?,accuracy=?,located_at=? WHERE id=?', ...p, req.body.accuracy, now(), req.uid); res.json({}); });
  app.delete('/api/me/location', user, (req, res) => { run('UPDATE users SET lat=NULL,lng=NULL,accuracy=NULL,located_at=NULL WHERE id=?', req.uid); res.json({}); });

  // ---- khata rules ----
  const balance = (shop, cust) => one(`SELECT COALESCE(SUM(CASE WHEN kind='udhar' THEN amount ELSE -amount END),0) b FROM khata_entries WHERE shop_id=? AND customer_id=?`, shop, cust).b;
  // Khata orders already agreed but not handed over also use up the limit.
  const reserved = (shop, cust, except = 0) => one(`SELECT COALESCE(SUM(total),0) r FROM orders WHERE shop_id=? AND customer_id=? AND method='khata' AND (status IN ('approved','packed','out') OR status='placed' AND direct=1) AND id<>?`, shop, cust, except).r;
  const khataFor = (shop, cust, except = 0) => {
    const k = one('SELECT status,credit_limit FROM khata WHERE shop_id=? AND customer_id=?', shop, cust);
    if (!k) return null;
    const due = balance(shop, cust);
    return { ...k, due, left: k.status === 'approved' ? Math.max(0, k.credit_limit - due - reserved(shop, cust, except)) : 0 };
  };
  const canKhata = (o, except) => { const k = khataFor(o.shop_id, o.customer_id, except); return !!k && k.status === 'approved' && k.left >= o.total; };
  const entriesFor = (shop, cust) => q('SELECT id,kind,amount,order_id,note,flag,flag_note,reverses,at,EXISTS(SELECT 1 FROM khata_entries r WHERE r.reverses=e.id) reversed FROM khata_entries e WHERE shop_id=? AND customer_id=? ORDER BY id DESC', shop, cust);

  // ---- alerts on the shopkeeper's phone while the app is closed ----
  const keys = async () => {
    const saved = () => { const r = one(`SELECT value FROM settings WHERE key='push'`); return r && JSON.parse(r.value); };
    if (!saved()) run(`INSERT OR IGNORE INTO settings VALUES('push',?)`, JSON.stringify(await newKeys()));
    return saved();
  };
  // Never slows down or breaks the action that caused it. A phone that is gone is forgotten.
  const alertUser = (uid, make, wait = 0) => {
    const phones = q('SELECT * FROM push_phones WHERE user_id=?', uid); if (!phones.length) return;
    later((async () => {
      if (wait) await new Promise(r => setTimeout(r, wait));
      const k = await keys();
      const all = await Promise.all(phones.map(async p => {
        let r; try { r = await send(p.endpoint, await request(p, make(p.lang === 'hi'), k, p.site, now())); } catch { return 'no answer'; }
        if ([404, 410].includes(r.status)) { run('DELETE FROM push_phones WHERE endpoint=?', p.endpoint); return 'phone gone'; }
        return r.status >= 200 && r.status < 300 ? 'accepted' : `refused ${r.status}`;
      }));
      // For the team page: only when and how it went, never what it said.
      run('INSERT INTO push_last VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET at=excluded.at,result=excluded.result', uid, now(), all.includes('accepted') ? 'accepted' : all[0]);
    })().catch(() => {}));
  };
  // Anyone can read a locked phone's screen, so an alert never names the customer.
  const alertShop = (o, hiTitle, enTitle) => {
    const { owner_id } = one('SELECT owner_id FROM shops WHERE id=?', o.shop_id), { n } = one('SELECT COUNT(*) n FROM order_lines WHERE order_id=?', o.id);
    alertUser(owner_id, inHi => ({ title: inHi ? hiTitle : enTitle, body: inHi ? `ऑर्डर ${o.id} · ${n} सामान` : `Order ${o.id} · ${n} items`, url: `${/^(New|Bill)/.test(enTitle) ? '/now' : '/order'}/${o.id}`, tag: `order-${o.id}` }));
  };
  app.get('/api/my/alerts', keeper, async (_req, res) => { res.json({ key: (await keys()).public }); });
  app.post('/api/my/alerts', keeper, (req, res) => {
    const s = req.body?.phone, site = String(req.body?.site ?? '');
    bad(!validSub(s) || !/^https?:\/\/[a-z0-9.:-]{1,200}$/i.test(site), 'Alerts could not be switched on');
    run('INSERT INTO push_phones VALUES(?,?,?,?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id,p256dh=excluded.p256dh,auth=excluded.auth,lang=excluded.lang,site=excluded.site,at=excluded.at', s.endpoint, req.uid, s.keys.p256dh, s.keys.auth, req.body.lang === 'en' ? 'en' : 'hi', site, now());
    run('DELETE FROM push_phones WHERE user_id=? AND endpoint NOT IN (SELECT endpoint FROM push_phones WHERE user_id=? ORDER BY at DESC LIMIT 5)', req.uid, req.uid);
    res.json({});
  });
  app.delete('/api/my/alerts', keeper, (req, res) => { run('DELETE FROM push_phones WHERE user_id=? AND endpoint=?', req.uid, String(req.body?.endpoint ?? '')); res.json({}); });
  // Comes a few seconds later, so there is time to lock the phone.
  app.post('/api/my/alerts/test', keeper, (req, res) => {
    guard([[`alert ${req.uid}`, 10]], () => false);
    alertUser(req.uid, inHi => ({ title: inHi ? 'सूचना चालू है' : 'Alerts are working', body: inHi ? 'नया ऑर्डर आने पर ऐसी ही सूचना आएगी।' : 'A new order will look like this.', url: '/', tag: 'test' }), testWait);
    res.json({});
  });

  // ---- customer: browse and compare ----
  // Open means switched on and inside the shop's hours, by India time.
  const OPEN = () => { const at = `'${indiaTime(now())}'`; return `(s.is_open AND (s.opens=s.closes OR CASE WHEN s.opens<s.closes THEN ${at}>=s.opens AND ${at}<s.closes ELSE ${at}>=s.opens OR ${at}<s.closes END))`; };
  const SHOP = () => `s.id,s.name,s.name_hi,s.landmark,s.landmark_hi,s.opens,s.closes,${OPEN()} is_open,s.delivers,s.delivery_fee,s.lat,s.lng,l.name_en locality,l.name_hi locality_hi`;
  const FROM = 'FROM shops s JOIN localities l ON l.id=s.locality';
  app.get('/api/shops', visitor, (req, res) => {
    const me = one('SELECT lat,lng,accuracy,locality FROM users WHERE id=?', req.uid);
    const list = q(`SELECT ${SHOP()},s.locality=? same ${FROM} WHERE s.status='approved' ORDER BY s.name`, me?.locality ?? '');
    res.json(nearest(list, me));
  });
  const openShop = id => { const s = one(`SELECT s.*,${OPEN()} open_now FROM shops s WHERE s.id=? AND s.status='approved'`, Number(id) || 0); bad(!s, 'Shop not found', 404); return s; };
  app.get('/api/shops/:id', visitor, (req, res) => {
    const shop = one(`SELECT ${SHOP()} ${FROM} WHERE s.id=?`, openShop(req.params.id).id);
    res.json({ shop, khata: khataFor(shop.id, req.uid), items: q(`SELECT p.*,i.price,i.in_stock FROM items i JOIN products p ON p.id=i.product_id JOIN categories c ON c.id=p.category_id WHERE i.shop_id=? ORDER BY c.sort,p.name_en,p.id`, shop.id) });
  });
  // Looks through the shared list of products first, then only at the shops that keep a match. CROSS JOIN fixes that order.
  const names = new Map(), nameKey = p => { const k = `${p.name_en} ${p.name_hi}`; if (names.size > 20_000) names.clear(); if (!names.has(k)) names.set(k, prepare(k)); return names.get(k); };
  app.get('/api/find', visitor, (req, res) => {
    const words = wordsOf(text(String(req.query.q ?? ''), 60)).slice(0, 6);
    const hits = words.length ? q('SELECT id,name_en,name_hi FROM products').filter(p => matches(nameKey(p), words)) : [], ids = l => JSON.stringify(l.map(p => p.id));
    res.json(!hits.length ? [] : q(`SELECT p.*,i.price,s.id shop_id,s.name,s.name_hi shop_hi FROM products p CROSS JOIN items i ON i.product_id=p.id JOIN shops s ON s.id=i.shop_id
      WHERE p.id IN (SELECT value FROM json_each(?)) AND i.in_stock=1 AND s.status='approved' ORDER BY ${OPEN()} DESC,p.id IN (SELECT value FROM json_each(?)) DESC,p.name_en,p.id,s.name LIMIT 30`, ids(hits), ids(hits.filter(p => exact(nameKey(p), words)))));
  });
  const cleanLines = v => {
    bad(!Array.isArray(v) || v.length > 100, 'Your list is empty');
    const m = new Map();
    for (const l of v) m.set(int(l?.productId, 1, 1e9, 'Item not found'), int(l?.qty, 1, 99, 'Enter a valid quantity'));
    return m;
  };
  app.post('/api/match', user, (req, res) => {
    const want = cleanLines(req.body?.lines), ids = JSON.stringify([...want.keys()]);
    const out = q(`SELECT ${SHOP()} ${FROM} WHERE s.status='approved'`).map(shop => {
      const have = new Map(q('SELECT product_id,price FROM items WHERE shop_id=? AND product_id IN (SELECT value FROM json_each(?)) AND in_stock=1', shop.id, ids).map(i => [i.product_id, i.price]));
      let total = 0; const missing = [];
      for (const [id, qty] of want) have.has(id) ? total += have.get(id) * qty : missing.push(id);
      return { shop, total, found: want.size - missing.length, missing };
    }).filter(m => m.found > 0);
    out.sort((a, b) => b.shop.is_open - a.shop.is_open || b.found - a.found || a.total - b.total);
    res.json(out);
  });

  // ---- orders ----
  const event = (id, name, actor) => run('INSERT INTO order_events(order_id,event,actor,at) VALUES(?,?,?,?)', id, name, actor, now());
  const move = (o, from, to, actor, extra = {}) => {
    bad(!from.includes(o.status), 'This order has already moved on. Refresh and try again', 409);
    const set = { ...extra, status: to, updated_at: now() };
    run(`UPDATE orders SET ${Object.keys(set).map(k => `${k}=?`).join(',')} WHERE id=?`, ...Object.values(set), o.id);
    event(o.id, to, actor);
  };
  // The handover code is only ever included for the customer.
  const view = (o, who, known) => {
    const { code, code_fails, code_locked_until, client_key, ...pub } = o;
    const c = one('SELECT name,phone FROM users WHERE id=?', o.customer_id);
    const s = known || one(`SELECT ${SHOP()} ${FROM} WHERE s.id=?`, o.shop_id);
    const v = { ...pub, customer: c, shop: s, lines: q('SELECT * FROM order_lines WHERE order_id=? ORDER BY id', o.id) };
    if (['packed', 'out'].includes(o.status)) v.khata_ok = canKhata(o, o.id);
    // The shop decides on a khata order knowing what is due and what the limit is.
    if (who === 'shop' && o.status === 'placed' && o.direct && o.method === 'khata') { v.khata = khataFor(o.shop_id, o.customer_id, o.id); v.khata_ok = canKhata(o, o.id); }
    if (who === 'customer') {
      if (['packed', 'out'].includes(o.status)) v.code = code;
      if (o.status === 'quoted') v.khata = khataFor(o.shop_id, o.customer_id);
    }
    return v;
  };
  const RECENT = 'ORDER BY id DESC LIMIT 100';
  const mine = req => { const o = one('SELECT * FROM orders WHERE id=? AND customer_id=?', Number(req.params.id) || 0, req.uid); bad(!o, 'Order not found', 404); return o; };
  const shopOrder = (id, shopId) => { const o = one('SELECT * FROM orders WHERE id=? AND shop_id=?', Number(id) || 0, shopId); bad(!o, 'Order not found', 404); return o; };

  app.post('/api/orders', user, (req, res) => {
    const b = req.body || {};
    const key = text(b.key, 60, 'Order not found');
    const again = one('SELECT id FROM orders WHERE customer_id=? AND client_key=?', req.uid, key);
    if (again) return res.json({ id: again.id });
    const shop = openShop(b.shopId);
    bad(!shop.open_now, 'This shop is closed right now');
    bad(shop.owner_id === req.uid, 'You cannot order from your own shop');
    bad(!['pickup', 'delivery'].includes(b.fulfilment), 'Choose pickup or delivery');
    bad(b.fulfilment === 'delivery' && !shop.delivers, 'This shop does not deliver');
    const address = b.fulfilment === 'delivery' ? text(b.address, 300, 'Enter your delivery address') : '';
    const landmark = b.fulfilment === 'delivery' ? text(b.landmark, 100) : '', note = text(b.note, 300);
    const extras = (Array.isArray(b.extras) ? b.extras : []).slice(0, 20).map(x => text(x, 80)).filter(Boolean);
    const want = cleanLines(b.lines || []);
    const lines = [];
    for (const [id, qty] of want) {
      const p = one('SELECT p.*,i.price FROM products p LEFT JOIN items i ON i.product_id=p.id AND i.shop_id=? AND i.in_stock=1 WHERE p.id=?', shop.id, id);
      bad(!p, 'Item not found');
      if (p.price || b.askMissing) lines.push([p.id, p.name_en, p.name_hi, p.size, qty, p.price]);
    }
    for (const x of extras) lines.push([null, x, x, '', 1, null]);
    bad(!lines.length, 'Your list is empty');
    // Only listed items: the customer agrees to the total and the payment now, and the shop just accepts.
    const fee = b.fulfilment === 'delivery' ? shop.delivery_fee : null, direct = b.method !== undefined, total = lines.reduce((s, [,,,, qty, price]) => s + qty * price, 0) + (fee || 0);
    if (direct) {
      bad(!METHODS.includes(b.method), 'Choose how you will pay');
      bad(lines.some(l => !l[5]) || b.total !== total, 'Prices or items changed. Check the total again', 409);
      bad(total > MAX_MONEY, 'Enter a valid amount');
      bad(b.method === 'khata' && !canKhata({ shop_id: shop.id, customer_id: req.uid, total }), 'This bill is more than your khata limit');
    }
    const id = tx(db, () => {
      const oid = Number(run(`INSERT INTO orders(client_key,shop_id,customer_id,fulfilment,address,landmark,note,status,method,total,direct,delivery_fee,code,created_at,updated_at) VALUES(?,?,?,?,?,?,?,'placed',?,?,?,?,?,?,?)`,
        key, shop.id, req.uid, b.fulfilment, address, landmark, note, direct ? b.method : null, direct ? total : null, direct ? 1 : 0, fee, digits(4), now(), now()).lastInsertRowid);
      for (const [pid, en, hi, size, qty, price] of lines) run('INSERT INTO order_lines(order_id,product_id,name_en,name_hi,size,asked_qty,asked_price,qty,price) VALUES(?,?,?,?,?,?,?,?,?)', oid, pid, en, hi, size, qty, price, qty, price);
      event(oid, 'placed', 'customer');
      return oid;
    });
    alertShop({ id, shop_id: shop.id, customer_id: req.uid }, 'नया ऑर्डर आया है', 'New order');
    res.json({ id });
  });
  app.get('/api/orders', user, (req, res) => res.json(q(`SELECT * FROM orders WHERE customer_id=? ${RECENT}`, req.uid).map(o => view(o, 'customer'))));
  app.get('/api/orders/:id', user, (req, res) => res.json(view(mine(req), 'customer')));
  app.post('/api/orders/:id/approve', user, (req, res) => {
    const o = mine(req), { method } = req.body || {};
    bad(!METHODS.includes(method), 'Choose how you will pay');
    // The bill the customer saw must be the bill they approve.
    // The shop may correct a sent bill, even to the same total, so the time it was sent is compared too.
    bad(o.status === 'quoted' && (req.body.total !== o.total || (req.body.sent !== undefined && req.body.sent !== o.updated_at)), 'The bill has changed. Check it again', 409);
    bad(o.status === 'quoted' && method === 'khata' && !canKhata(o), 'This bill is more than your khata limit');
    tx(db, () => move(o, ['quoted'], 'approved', 'customer', { method }));
    alertShop(o, 'बिल मंज़ूर हुआ। अब पैक करें', 'Bill approved. Pack it now');
    res.json({});
  });
  app.post('/api/orders/:id/cancel', user, (req, res) => { const o = mine(req); tx(db, () => move(o, ['placed', 'quoted', 'approved'], 'cancelled', 'customer')); if (o.status !== 'placed') alertShop(o, 'ग्राहक ने ऑर्डर रद्द किया। पैक न करें', 'The customer cancelled. Do not pack it'); else alertShop(o, 'ग्राहक ने ऑर्डर रद्द किया', 'The customer cancelled'); res.json({}); });

  // Only for orders the shop finished without the code. The customer can take it back until the team has closed it.
  app.post('/api/orders/:id/not-received', user, (req, res) => {
    const o = mine(req), says = req.body?.received ? 0 : 1;
    bad(!o.no_code || o.not_received === 2, 'This order has already moved on. Refresh and try again', 409);
    if (o.not_received !== says) tx(db, () => { run('UPDATE orders SET not_received=? WHERE id=?', says, o.id); event(o.id, says ? 'not_received' : 'received', 'customer'); });
    if (says && !o.not_received) alertShop(o, 'ग्राहक का कहना है कि सामान नहीं मिला', 'The customer says items did not arrive');
    res.json({});
  });

  // Used by the shop counter and by the delivery app.
  const LOCKED = 'Wrong code 5 times. Wait 10 minutes';
  const handover = (o, body, actor) => {
    // Packed goes straight to handover. 'out' is only used by the delivery app (v2).
    bad(!['packed', 'out'].includes(o.status), 'This order has already moved on. Refresh and try again', 409);
    bad(!METHODS.includes(body?.method), 'Choose how they paid');
    // The shop may finish without the code if the customer does not have it. Both sides then see that it was done this way.
    const free = actor === 'shop' && body.noCode === true;
    bad(!free && o.code_locked_until > now(), LOCKED, 429);
    if (!free && String(body.code ?? '') !== o.code) {
      const n = o.code_fails + 1;
      run('UPDATE orders SET code_fails=?,code_locked_until=? WHERE id=?', n >= 5 ? 0 : n, n >= 5 ? now() + 600_000 : 0, o.id);
      throw n >= 5 ? new Fail(429, LOCKED) : new Fail(400, `Wrong code. Tries left: ${5 - n}. Look at the customer's phone`);
    }
    bad(body.method === 'khata' && !canKhata(o, o.id), 'Khata is not allowed for this bill');
    tx(db, () => {
      const payment_state = body.method === 'khata' ? 'khata' : actor === 'shop' ? 'confirmed' : 'collected';
      move(o, ['packed', 'out'], 'done', actor, { method: body.method, payment_state, no_code: free ? 1 : 0 });
      if (free) event(o.id, 'no_code', actor);
      if (body.method === 'khata') run(`INSERT INTO khata_entries(shop_id,customer_id,kind,amount,order_id,at) VALUES(?,?,'udhar',?,?,?)`, o.shop_id, o.customer_id, o.total, o.id, now());
    });
  };

  // ---- customer khata ----
  app.get('/api/khata', user, (req, res) => res.json(q('SELECT k.shop_id,s.name,s.name_hi,l.name_en locality,l.name_hi locality_hi FROM khata k JOIN shops s ON s.id=k.shop_id JOIN localities l ON l.id=s.locality WHERE k.customer_id=? ORDER BY s.name', req.uid)
    .map(k => ({ ...k, ...khataFor(k.shop_id, req.uid), entries: entriesFor(k.shop_id, req.uid) }))));
  app.post('/api/khata/request', user, (req, res) => {
    const s = openShop(req.body?.shopId);
    bad(s.owner_id === req.uid, 'You cannot open a khata at your own shop');
    run(`INSERT OR IGNORE INTO khata(shop_id,customer_id,status) VALUES(?,?,'requested')`, s.id, req.uid);
    res.json({});
  });
  app.post('/api/khata/entries/:id/flag', user, (req, res) => {
    const e = one('SELECT * FROM khata_entries WHERE id=? AND customer_id=?', Number(req.params.id) || 0, req.uid);
    bad(!e, 'Entry not found', 404); bad(e.kind === 'reversal' || one('SELECT 1 x FROM khata_entries WHERE reverses=?', e.id), 'This entry is already corrected');
    run(`UPDATE khata_entries SET flag='open',flag_note=? WHERE id=?`, text(req.body?.note, 200, 'Say what is wrong'), e.id);
    res.json({});
  });

  // ---- shopkeeper ----
  const newDeliveryCode = () => { let c; do c = digits(6); while (one('SELECT 1 x FROM shops WHERE delivery_code=?', c)); return c; };
  const DEV = /[\u0900-\u097F]/;
  const clock = v => { bad(!/^([01]\d|2[0-3]):[03]0$/.test(v), 'Choose opening and closing time'); return v; };
  // If nothing was typed in Hindi, the team adds the Hindi name when approving.
  const shopFields = (b, old) => { const inHi = text(b?.nameHi, 60), name = text(b?.name, 60) || inHi, landmark = text(b?.landmark, 100, 'Enter a landmark near your shop'); const hi = (v, was, wasHi) => DEV.test(v) ? v : v === was ? wasHi : '';
    const keep = (v, was, wasHi) => wasHi && v === wasHi ? was : v;
    bad(!name, 'Enter your shop name');
    return [keep(name, old?.name, old?.name_hi), DEV.test(inHi) ? inHi : hi(name, old?.name, old?.name_hi), localityOf(b?.locality), keep(landmark, old?.landmark, old?.landmark_hi), hi(landmark, old?.landmark, old?.landmark_hi), clock(b?.opens), clock(b?.closes), b?.delivers ? 1 : 0, b?.deliveryFee === undefined ? old?.delivery_fee ?? null : b.deliveryFee === null ? null : int(b.deliveryFee, 0, MAX_MONEY, 'Enter a valid amount')]; };
  app.post('/api/my/shop', keeper, (req, res) => {
    bad(one('SELECT 1 x FROM shops WHERE owner_id=?', req.uid), 'You already have a shop');
    run('INSERT INTO shops(name,name_hi,locality,landmark,landmark_hi,opens,closes,delivers,delivery_fee,owner_id,delivery_code,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', ...shopFields(req.body), req.uid, newDeliveryCode(), now());
    res.json({});
  });
  app.put('/api/my/shop', owner, (req, res) => { run('UPDATE shops SET name=?,name_hi=?,locality=?,landmark=?,landmark_hi=?,opens=?,closes=?,delivers=?,delivery_fee=? WHERE id=?', ...shopFields(req.body, req.shop), req.shop.id); res.json({}); });
  app.put('/api/my/shop/location', owner, (req, res) => { run('UPDATE shops SET lat=?,lng=? WHERE id=?', ...placeOf(req.body), req.shop.id); res.json({}); });
  app.post('/api/my/open', owner, (req, res) => { run('UPDATE shops SET is_open=? WHERE id=?', req.body?.open ? 1 : 0, req.shop.id); res.json({}); });
  if (deliveryApp) app.post('/api/my/delivery-code', owner, (req, res) => {
    tx(db, () => { run('UPDATE shops SET delivery_code=? WHERE id=?', newDeliveryCode(), req.shop.id); run('DELETE FROM sessions WHERE delivery_shop_id=?', req.shop.id); });
    res.json({});
  });

  const active = (shopId, kind) => run('INSERT INTO shop_activity(shop_id,kind,at) VALUES(?,?,?)', shopId, kind, now());
  app.get('/api/my/items', owner, (req, res) => res.json({
    items: q('SELECT i.id,i.price,i.in_stock,p.id product_id,p.category_id,p.name_en,p.name_hi,p.size FROM items i JOIN products p ON p.id=i.product_id JOIN categories c ON c.id=p.category_id WHERE i.shop_id=? ORDER BY c.sort,p.name_en,p.id', req.shop.id),
    templates: q('SELECT p.* FROM products p JOIN categories c ON c.id=p.category_id WHERE p.starter=1 AND p.id NOT IN (SELECT product_id FROM items WHERE shop_id=?) ORDER BY c.sort,p.name_en,p.id', req.shop.id),
  }));
  app.post('/api/my/items', owner, (req, res) => {
    const b = req.body || {}, price = money(b.price);
    tx(db, () => {
      let pid = b.productId;
      if (pid) bad(!one('SELECT 1 x FROM products WHERE id=?', Number(pid) || 0), 'Item not found');
      else {
        const name = text(b.name, 60, 'Enter the item name'), size = text(b.size, 20, 'Enter the size, like 1 kg'), hi = text(b.nameHi, 60) || name;
        bad(!one('SELECT 1 x FROM categories WHERE id=?', String(b.category)), 'Choose a category');
        // The same item typed in Hindi joins the ready-list item instead of making a second one.
        const same = one('SELECT id FROM products WHERE name_hi=? AND lower(size)=lower(?) ORDER BY starter DESC,id', hi, size);
        if (!same) run('INSERT OR IGNORE INTO products(category_id,name_en,name_hi,size,match_key) VALUES(?,?,?,?,?)', b.category, name, hi, size, matchKey(name, size));
        pid = (same || one('SELECT id FROM products WHERE match_key=?', matchKey(name, size))).id;
      }
      bad(one('SELECT 1 x FROM items WHERE shop_id=? AND product_id=?', req.shop.id, pid), 'This item is already in your shop');
      run('INSERT INTO items(shop_id,product_id,price,updated_at) VALUES(?,?,?,?)', req.shop.id, pid, price, now());
      active(req.shop.id, 'add');
    });
    res.json({});
  });
  const myItem = req => { const i = one('SELECT * FROM items WHERE id=? AND shop_id=?', Number(req.params.id) || 0, req.shop.id); bad(!i, 'Item not found', 404); return i; };
  app.patch('/api/my/items/:id', owner, (req, res) => {
    const i = myItem(req), b = req.body || {};
    run('UPDATE items SET price=?,in_stock=?,updated_at=? WHERE id=?', b.price === undefined ? i.price : money(b.price), b.inStock === undefined ? i.in_stock : b.inStock ? 1 : 0, now(), i.id);
    active(req.shop.id, b.price === undefined ? 'stock' : 'price');
    res.json({});
  });
  app.delete('/api/my/items/:id', owner, (req, res) => { run('DELETE FROM items WHERE id=?', myItem(req).id); active(req.shop.id, 'remove'); res.json({}); });

  // Everything unfinished or unpaid, the last day (up to 100), and at least the 30 newest. Never walks through a shop's whole history.
  app.get('/api/my/orders', owner, (req, res) => {
    const id = req.shop.id, ids = new Set(q(`SELECT id FROM orders WHERE shop_id=? AND status IN ('placed','quoted','approved','packed','out')`, id).map(o => o.id));
    for (const o of q(`SELECT id FROM orders WHERE shop_id=? AND payment_state IN ('collected','missing')`, id)) ids.add(o.id);
    q(`SELECT id,created_at FROM orders WHERE shop_id=? ${RECENT}`, id).forEach((o, i) => { if (i < 30 || o.created_at > now() - 864e5) ids.add(o.id); });
    const shop = one(`SELECT ${SHOP()} ${FROM} WHERE s.id=?`, id);
    res.json([...ids].sort((a, b) => b - a).map(i => view(one('SELECT * FROM orders WHERE id=?', i), 'shop', shop)));
  });
  const act = (name, fn) => app.post(`/api/my/orders/:id/${name}`, owner, (req, res) => { fn(shopOrder(req.params.id, req.shop.id), req.body || {}); res.json({}); });
  // The customer has already agreed to this exact bill, so accepting it is enough.
  act('accept', (o, b) => {
    bad(!o.direct, 'Check every item first');
    // `checked` means the shopkeeper looked at each item, so one marked finished by mistake is back.
    const gone = o.status === 'placed' ? q('SELECT l.product_id id FROM order_lines l LEFT JOIN items i ON i.product_id=l.product_id AND i.shop_id=? WHERE l.order_id=? AND COALESCE(i.in_stock,0)=0', o.shop_id, o.id) : [];
    bad(gone.length && b.checked !== true, 'An item is marked finished. Check the items first', 409);
    bad(o.status === 'placed' && o.method === 'khata' && !canKhata(o, o.id), 'Khata is not allowed for this bill');
    tx(db, () => { move(o, ['placed'], 'approved', 'shop'); for (const g of gone) if (run('UPDATE items SET in_stock=1,updated_at=? WHERE shop_id=? AND product_id=?', now(), o.shop_id, g.id).changes) active(o.shop_id, 'stock'); });
  });
  act('quote', (o, b) => {
    const by = new Map((Array.isArray(b.lines) ? b.lines : []).map(l => [l?.id, l]));
    let total = o.delivery_fee || 0, any = false;
    const stock = []; // items the shop also wants marked finished, or that turned out to be there after all
    const next = q('SELECT id,product_id,available FROM order_lines WHERE order_id=?', o.id).map(({ id, product_id, available }) => {
      const l = by.get(id); bad(!l, 'Check every item first');
      if (product_id && !l.available && l.finished === true) stock.push([0, product_id]);
      if (product_id && l.available && !available) stock.push([1, product_id]);
      if (!l.available) return [id, null];
      const qty = int(l.qty, 1, 99, 'Enter a valid quantity'), price = money(l.price);
      any = true; total += qty * price; return [id, qty, price];
    });
    bad(!any, 'Nothing is available. Decline the order instead');
    bad(total > MAX_MONEY, 'Enter a valid amount');
    tx(db, () => {
      for (const [id, qty, price] of next) qty === null ? run('UPDATE order_lines SET available=0 WHERE id=?', id) : run('UPDATE order_lines SET qty=?,price=?,available=1 WHERE id=?', qty, price, id);
      move(o, ['placed', 'quoted', 'approved'], 'quoted', 'shop', { total, direct: 0 });
      for (const [on, pid] of stock) if (run('UPDATE items SET in_stock=?,updated_at=? WHERE shop_id=? AND product_id=? AND in_stock<>?', on, now(), o.shop_id, pid, on).changes) active(o.shop_id, 'stock');
    });
  });
  act('reject', (o, b) => tx(db, () => move(o, ['placed'], 'rejected', 'shop', { reason: text(b.reason, 200) })));
  act('cancel', (o, b) => tx(db, () => move(o, ['quoted', 'approved', 'packed', 'out'], 'cancelled', 'shop', { reason: text(b.reason, 200) })));
  act('pack', o => tx(db, () => move(o, ['approved'], 'packed', 'shop')));
  const sendOut = (o, actor) => { bad(o.fulfilment !== 'delivery', 'This order is for pickup'); tx(db, () => move(o, ['packed'], 'out', actor, { reason: '' })); };
  act('send', o => sendOut(o, 'shop'));
  act('handover', (o, b) => handover(o, b, 'shop'));
  act('payment', (o, b) => {
    bad(!['collected', 'missing'].includes(o.payment_state), 'This payment is already settled', 409);
    const st = b.received ? 'confirmed' : 'missing';
    tx(db, () => { run('UPDATE orders SET payment_state=? WHERE id=?', st, o.id); event(o.id, `payment_${st}`, 'shop'); });
  });

  // The list has balances only. The entries come when one khata is opened.
  app.get('/api/my/khata', owner, (req, res) => {
    const sums = new Map(q(`SELECT customer_id,SUM(CASE WHEN kind='udhar' THEN amount ELSE -amount END) due,SUM(flag='open') open FROM khata_entries WHERE shop_id=? GROUP BY customer_id`, req.shop.id).map(x => [x.customer_id, x]));
    res.json(q('SELECT k.customer_id,k.status,k.credit_limit,u.name,u.phone FROM khata k JOIN users u ON u.id=k.customer_id WHERE k.shop_id=? ORDER BY u.name', req.shop.id).map(k => ({ ...k, due: sums.get(k.customer_id)?.due || 0, open: sums.get(k.customer_id)?.open || 0 })));
  });
  app.get('/api/my/khata/:cid', owner, (req, res) => { const { cid, k } = account(req); res.json({ customer_id: cid, ...one('SELECT name,phone FROM users WHERE id=?', cid), ...k, entries: entriesFor(req.shop.id, cid) }); });
  app.post('/api/my/khata', owner, (req, res) => {
    const phone = phoneOf(req.body?.phone), name = text(req.body?.name, 60, 'Enter the customer name'), limit = money(req.body?.limit);
    tx(db, () => {
      addUser(db, phone, name, now());
      const c = one('SELECT id,name FROM users WHERE phone=?', phone);
      if (!c.name) run('UPDATE users SET name=? WHERE id=?', name, c.id);
      bad(c.id === req.uid, 'You cannot open a khata at your own shop');
      bad(one(`SELECT 1 x FROM khata WHERE shop_id=? AND customer_id=? AND status<>'requested'`, req.shop.id, c.id), 'This customer already has a khata');
      run(`INSERT INTO khata VALUES(?,?,'approved',?) ON CONFLICT DO UPDATE SET status='approved',credit_limit=excluded.credit_limit`, req.shop.id, c.id, limit);
    });
    res.json({});
  });
  const account = req => { const cid = Number(req.params.cid) || 0, k = khataFor(req.shop.id, cid); bad(!k, 'Khata not found', 404); return { cid, k }; };
  app.put('/api/my/khata/:cid', owner, (req, res) => {
    const { cid, k } = account(req), b = req.body || {};
    bad(!['approved', 'stopped'].includes(b.status), 'Khata not found');
    run('UPDATE khata SET status=?,credit_limit=? WHERE shop_id=? AND customer_id=?', b.status, b.status === 'approved' ? money(b.limit) : k.credit_limit, req.shop.id, cid);
    res.json({});
  });
  app.post('/api/my/khata/:cid/entries', owner, (req, res) => {
    const { cid, k } = account(req), b = req.body || {}, amount = money(b.amount), note = text(b.note, 100);
    bad(!['udhar', 'payment'].includes(b.kind), 'Entry not found');
    // Saving again after a lost reply must not add the entry twice.
    const key = b.key == null ? null : text(b.key, 60), again = key && one('SELECT kind,amount FROM khata_entries WHERE shop_id=? AND customer_id=? AND client_key=?', req.shop.id, cid, key);
    if (again) { bad(again.kind !== b.kind || again.amount !== amount, 'The first entry was already saved. Check the khata', 409); return res.json({}); }
    if (b.kind === 'udhar') { bad(k.status !== 'approved', 'This khata is stopped'); bad(amount > k.left, 'This goes over the khata limit'); }
    else bad(amount > k.due, 'This is more than the amount due');
    run('INSERT INTO khata_entries(shop_id,customer_id,kind,amount,note,client_key,at) VALUES(?,?,?,?,?,?,?)', req.shop.id, cid, b.kind, amount, note, key || null, now());
    res.json({});
  });
  // Entries are never edited or deleted. A mistake gets an opposite entry, and a new one if the right amount is given, so both sides keep the full history.
  app.post('/api/my/khata/entries/:id/resolve', owner, (req, res) => {
    const e = one('SELECT * FROM khata_entries WHERE id=? AND shop_id=?', Number(req.params.id) || 0, req.shop.id);
    bad(!e, 'Entry not found', 404); bad(e.kind === 'reversal' || one('SELECT 1 x FROM khata_entries WHERE reverses=?', e.id), 'This entry is already corrected');
    const right = req.body?.reverse && req.body.amount != null ? money(req.body.amount) : null;
    if (right !== null) {
      const k = khataFor(e.shop_id, e.customer_id), more = right - e.amount;
      bad(more === 0, 'This is the same amount');
      bad(e.kind === 'udhar' && more > 0 && more > k.left, 'This goes over the khata limit');
      bad(e.kind === 'payment' && more > 0 && more > k.due, 'This is more than the amount due');
    }
    tx(db, () => {
      if (req.body?.reverse) run(`INSERT INTO khata_entries(shop_id,customer_id,kind,amount,order_id,reverses,at) VALUES(?,?,'reversal',?,?,?,?)`, e.shop_id, e.customer_id, e.kind === 'udhar' ? e.amount : -e.amount, e.order_id, e.id, now());
      if (right !== null) run('INSERT INTO khata_entries(shop_id,customer_id,kind,amount,order_id,note,at) VALUES(?,?,?,?,?,?,?)', e.shop_id, e.customer_id, e.kind, right, e.order_id, e.note, now());
      run('UPDATE khata_entries SET flag=? WHERE id=?', e.flag ? (req.body?.reverse ? 'fixed' : 'kept') : '', e.id);
    });
    res.json({});
  });

  // ---- delivery app: parked until v2 ----
  if (deliveryApp) {
  app.get('/api/delivery/orders', helper, (req, res) => res.json({
    shop: one('SELECT s.name,l.name_en locality FROM shops s JOIN localities l ON l.id=s.locality WHERE s.id=?', req.shopId),
    orders: q(`SELECT * FROM orders WHERE shop_id=? AND fulfilment='delivery' AND (status IN ('packed','out') OR (status='done' AND updated_at>?)) ORDER BY id`, req.shopId, now() - 12 * 3600_000).map(o => view(o, 'helper')),
  }));
  app.post('/api/delivery/orders/:id/start', helper, (req, res) => { sendOut(shopOrder(req.params.id, req.shopId), 'helper'); res.json({}); });
  app.post('/api/delivery/orders/:id/handover', helper, (req, res) => {
    const o = shopOrder(req.params.id, req.shopId);
    bad(o.fulfilment !== 'delivery', 'This order is for pickup');
    handover(o, req.body, 'helper'); res.json({});
  });
  app.post('/api/delivery/orders/:id/failed', helper, (req, res) => {
    const o = shopOrder(req.params.id, req.shopId), reason = text(req.body?.reason, 200, 'Choose a reason');
    tx(db, () => move(o, ['out'], 'packed', 'helper', { reason })); res.json({});
  });

  }

  // A screen that broke on someone's phone. Nothing here says whose.
  app.post('/api/oops', (req, res) => {
    guard([[`oops ${req.ip}`, 20]], () => false);
    note(db, now(), ['customer', 'shopkeeper', 'team'].includes(req.body?.side) ? req.body.side : 'phone', req.body?.what, req.body?.where); res.json({});
  });
  adminRoutes(app, { vault, db, q, one, run, now, adminCode, guard, sessionOf, Fail, bad, text, phoneOf });

  app.use('/api', (_req, _res) => { throw new Fail(404, 'Not found'); });
  // The copies of the screens for AI tools end with the sample data.
  app.use(['/ui', '/llms.txt'], (_req, res, next) => testing(db) ? next() : res.status(410).send('Testing has ended.'));
  if (dist) { if (deliveryApp) app.use('/delivery', express.static(path.join(dist, 'delivery'))); app.use('/team', express.static(path.join(dist, 'team'))); app.use(express.static(path.join(dist, 'main'), { extensions: ['html'] })); }
  app.use((e, req, res, _next) => {
    const status = e.status || 500;
    if (status === 500) {
      console.error(e);
      try { note(db, now(), 'server', `${e.name}: ${e.message}`, `${req.method} ${req.route?.path || req.path} ${/([\w.-]+:\d+):\d+\)?$/m.exec(e.stack || '')?.[1] || ''}`.trim()); } catch (x) { console.error(x); }
    }
    if (e.message === 'Please log in again') res.set('clear-site-data', '"cache"');
    res.status(status).json({ error: e instanceof Fail ? e.message : 'Something went wrong. Try again' });
  });
  return app;
}
