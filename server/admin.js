import crypto from 'node:crypto';
import { addUser, giveCode, tx } from './db.js';
import { dump } from './backup.js';
import { clearAll, fillDemo } from './demo-data.js';

// The team page: approve shops, hand out login codes and fill in Hindi names.
export function adminRoutes(app, { db, q, one, run, now, adminCode, guard, sessionOf, Fail, bad, text, phoneOf }) {
  const DEV = /[\u0900-\u097F]/, sha = v => crypto.createHash('sha256').update(String(v)).digest();
  const hindi = (v, what) => { const s = text(v, 100, `Enter the ${what} in Hindi`); bad(!DEV.test(s), `Enter the ${what} in Hindi`); return s; };
  app.post('/api/team/login', (req, res) => {
    guard([[`team ${req.ip}`, 10]], () => !!adminCode && crypto.timingSafeEqual(sha(req.body?.code), sha(adminCode)), 'Wrong team code');
    const token = crypto.randomBytes(24).toString('base64url');
    run('INSERT INTO sessions(token,is_admin,created_at,used_at) VALUES(?,1,?,?)', token, now(), now());
    res.json({ token });
  });
  const team = (req, _r, next) => { const s = sessionOf(req); if (!s.is_admin || now() - s.created_at > 12 * 3600_000) throw new Fail(401, 'Please log in again'); next(); };
  app.get('/api/team', team, (_req, res) => res.json({
    shops: q(`SELECT s.id,s.name,s.name_hi,s.landmark,s.landmark_hi,s.status,s.lat IS NOT NULL has_location,l.name_en locality,u.name owner,u.phone,(SELECT COUNT(*) FROM items i WHERE i.shop_id=s.id) items,(SELECT COUNT(*) FROM push_phones p WHERE p.user_id=u.id) alert_phones,a.at alert_at,a.result alert_result
      FROM shops s LEFT JOIN push_last a ON a.user_id=s.owner_id JOIN users u ON u.id=s.owner_id JOIN localities l ON l.id=s.locality ORDER BY s.status='pending' DESC,s.id DESC`),
    reports: q(`SELECT o.id,o.total,o.method,o.fulfilment,o.address,o.updated_at finished,(SELECT MAX(at) FROM order_events e WHERE e.order_id=o.id AND e.event='not_received') at,c.name customer,c.phone customer_phone,s.name shop,u.phone shop_phone
      FROM orders o JOIN users c ON c.id=o.customer_id JOIN shops s ON s.id=o.shop_id JOIN users u ON u.id=s.owner_id WHERE o.not_received=1 ORDER BY o.id`),
    requests: q(`SELECT a.phone,a.name,a.at,r.name invited_by,EXISTS(SELECT 1 FROM users u WHERE u.phone=a.phone AND u.code_hash IS NOT NULL) has_code FROM access_requests a LEFT JOIN users r ON r.id=a.referred_by ORDER BY a.at`),
    people: q(`SELECT u.phone,u.name,u.code_hash IS NOT NULL has_code,u.first_login_at,r.name invited_by,(SELECT COUNT(*) FROM users x WHERE x.referred_by=u.id AND x.first_login_at IS NOT NULL) invited FROM users u LEFT JOIN users r ON r.id=u.referred_by ORDER BY u.id DESC`),
    products: q('SELECT id,name_en,name_hi,size FROM products WHERE starter=0').filter(p => !DEV.test(p.name_hi)),
  }));
  app.post('/api/team/shops/:id', team, (req, res) => {
    const b = req.body || {}, s = one('SELECT * FROM shops WHERE id=?', Number(req.params.id) || 0);
    bad(!s, 'Shop not found', 404); bad(!['approved', 'stopped'].includes(b.status), 'Choose approve or stop');
    if (b.status === 'approved') run(`UPDATE shops SET status='approved',name_hi=?,landmark_hi=? WHERE id=?`, hindi(b.name_hi, 'shop name'), hindi(b.landmark_hi, 'landmark'), s.id);
    else run(`UPDATE shops SET status='stopped' WHERE id=?`, s.id);
    res.json({});
  });
  app.post('/api/team/reports/:id/close', team, (req, res) => {
    const id = Number(req.params.id) || 0;
    tx(db, () => { if (run('UPDATE orders SET not_received=2 WHERE id=? AND not_received=1', id).changes) run('INSERT INTO order_events(order_id,event,actor,at) VALUES(?,?,?,?)', id, 'report_closed', 'team', now()); });
    res.json({});
  });
  app.post('/api/team/codes', team, (req, res) => {
    const phone = phoneOf(req.body?.phone);
    res.json(tx(db, () => {
      const ask = one('SELECT * FROM access_requests WHERE phone=?', phone), id = addUser(db, phone, text(req.body?.name || ask?.name || one('SELECT name FROM users WHERE phone=?', phone)?.name, 60, 'Enter a name'), now(), ask?.referred_by);
      if (ask) { run('UPDATE users SET referred_by=COALESCE(referred_by,?) WHERE id=? AND first_login_at IS NULL AND id<>?', ask.referred_by, id, ask.referred_by); run('DELETE FROM access_requests WHERE phone=?', phone); }
      return { phone, code: giveCode(db, id) };
    }));
  });
  app.get('/api/team/backup', team, (_req, res) => res.json(dump(db, now())));
  app.post('/api/team/demo', team, (req, res) => {
    // Sample people all have numbers starting with 1. If anyone else is here, their orders and khata are never wiped.
    bad(one("SELECT 1 x FROM users WHERE phone NOT LIKE '1%'"), 'Someone in the app has a real phone number, so nothing was changed', 409);
    bad(one('SELECT 1 x FROM users') && req.body?.again !== true, 'There are already people in the app', 409);
    tx(db, () => { clearAll(db); fillDemo(db, now(), req.body?.orders !== false); }); res.json({});
  });
  app.delete('/api/team/requests/:phone', team, (req, res) => { run('DELETE FROM access_requests WHERE phone=?', req.params.phone); res.json({}); });
  app.post('/api/team/products/:id', team, (req, res) => { run('UPDATE products SET name_hi=? WHERE id=? AND starter=0', hindi(req.body?.name_hi, 'item name'), Number(req.params.id) || 0); res.json({}); });
}
