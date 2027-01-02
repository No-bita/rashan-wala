// Measures the agreed two-week success targets from what shopkeepers actually did.
import { openDb } from './node-db.js';
const db = openDb();
const since = Date.now() - 14 * 864e5, IST = 5.5 * 3600e3;
const rows = db.prepare('SELECT s.id,s.name,l.name_en locality FROM shops s JOIN localities l ON l.id=s.locality').all().map(s => {
  const added = db.prepare(`SELECT COUNT(*) n FROM shop_activity WHERE shop_id=? AND kind='add' AND at>?`).get(s.id, since).n;
  const days = db.prepare(`SELECT COUNT(DISTINCT CAST((at+?)/86400000 AS INTEGER)) n FROM shop_activity WHERE shop_id=? AND kind IN ('price','stock') AND at>?`).get(IST, s.id, since).n;
  const r = db.prepare(`SELECT COUNT(*) n, COALESCE(SUM(first-o.created_at<=600000),0) fast FROM orders o LEFT JOIN
    (SELECT order_id,MIN(at) first FROM order_events WHERE event IN ('quoted','approved','rejected') GROUP BY order_id) e ON e.order_id=o.id
    WHERE o.shop_id=? AND o.created_at>? AND NOT (o.status='cancelled' AND first IS NULL)`).get(s.id, since);
  return { Shop: `${s.name}, ${s.locality}`, 'Items added (target 30)': added, 'Days price/stock updated in 14 (target 6)': days, Orders: r.n, 'Answered within 10 min': r.n ? `${Math.round(100 * r.fast / r.n)}%` : '-' };
});
console.table(rows);
