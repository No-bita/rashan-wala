// Made-up shops, people, orders and khata for an EMPTY database. Phone numbers start with 1,
// which no Indian mobile number does, so nobody real can be called by accident.
import { addUser } from './db.js';
import { products } from './catalog.js';

export function fillDemo(db, now, orders = true) {
  const people = [], person = (phone, name) => { const id = addUser(db, phone, name, now); people.push([phone, id]); return id; };
  // Positions are made up, spread around Katihar town.
  const shops = [
    ['1000000001', 'सुरेश गुप्ता', 'Gupta Kirana Store', 'गुप्ता किराना स्टोर', 'main-road', 'Near Shiv Mandir', 'शिव मंदिर के पास', '07:00', '21:30', 1, 25.5390, 87.5710, 'approved', 1, i => i % 9 !== 4],
    ['1000000002', 'राम प्रसाद', 'Shree Ram General Store', 'श्री राम जनरल स्टोर', 'station-road', 'Opposite the station gate', 'स्टेशन गेट के सामने', '08:00', '21:00', 1, 25.5455, 87.5665, 'approved', 0.97, i => i % 3 !== 1],
    ['1000000003', 'अनीता साह', 'Annapurna Kirana', 'अन्नपूर्णा किराना', 'gandhi-chowk', 'Next to the bank', 'बैंक के बगल में', '09:00', '20:00', 0, 25.5330, 87.5780, 'approved', 1.04, i => i % 11 !== 7],
    ['1000000004', 'विकास कुमार', 'Vikas Kirana', '', 'bazaar-chowk', 'Near the bus stand', '', '08:00', '20:00', 1, null, null, 'pending', 1, i => i < 12],
  ];
  const ids = shops.map(([phone, owner, name, hi, loc, mark, markHi, opens, closes, delivers, lat, lng, status, rate, has], n) => {
    const id = Number(db.prepare('INSERT INTO shops(owner_id,name,name_hi,locality,landmark,landmark_hi,opens,closes,delivers,lat,lng,status,delivery_code,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(person(phone, owner), name, hi, loc, mark, markHi, opens, closes, delivers, lat, lng, status, String(111111 * (n + 1)), now).lastInsertRowid);
    products.forEach(([, en, , size, price], i) => { if (has(i)) db.prepare('INSERT INTO items(shop_id,product_id,price,updated_at) SELECT ?,id,?,? FROM products WHERE name_en=? AND size=?').run(id, Math.max(1, Math.round(price * rate)) * 100, now, en, size); });
    return id;
  });
  const rahul = person('1000000011', 'राहुल शर्मा'); person('1000000012', 'सीमा देवी');
  db.prepare(`INSERT INTO khata VALUES(?,?,'approved',200000)`).run(ids[0], rahul);
  db.prepare(`INSERT INTO khata_entries(shop_id,customer_id,kind,amount,note,at) VALUES(?,?,'udhar',45000,'दुकान से ख़रीदा',?),(?,?,'payment',20000,'',?)`).run(ids[0], rahul, now - 10 * 864e5, ids[0], rahul, now - 6 * 864e5);
  if (orders) fillOrders(db, now, ids, rahul, person);
  return people;
}

// One order at every step, so each screen has something to show. Times run backwards from now.
function fillOrders(db, now, [gupta, ram, annapurna], rahul, person) {
  const run = (sql, ...a) => Number(db.prepare(sql).run(...a).lastInsertRowid), MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
  const seema = person('1000000012', 'सीमा देवी'), mohan = person('1000000013', 'मोहन यादव'), pooja = person('1000000014', 'पूजा कुमारी');
  for (const [id, loc] of [[rahul, 'main-road'], [seema, 'station-road'], [mohan, 'main-road'], [pooja, 'gandhi-chowk']]) run('UPDATE users SET locality=? WHERE id=?', loc, id);
  const homes = { [rahul]: ['मकान 12, मेन रोड', 'शिव मंदिर के पास'], [seema]: ['मकान 5, स्टेशन रोड', 'स्टेशन गेट के सामने'], [mohan]: ['मकान 27, मेन रोड', 'पानी की टंकी के पास'], [pooja]: ['मकान 8, गांधी चौक', 'बैंक के बगल में'] };
  let n = 0;
  // lines: [English name, size, quantity, change]. change: 'gone', a new price in rupees, or nothing. No size means typed by the customer.
  const order = (shop, who, ago, status, method, lines, { pickup, note = '', reason = '', pay = 'due', steps = [] } = {}) => {
    const at = now - ago, billed = !['placed', 'rejected'].includes(status);
    const ls = lines.map(([name, size, qty, change]) => {
      const p = size && db.prepare('SELECT p.*,i.price FROM products p JOIN items i ON i.product_id=p.id WHERE i.shop_id=? AND p.name_en=? AND p.size=?').get(shop, name, size);
      if (size && !p) throw new Error(`Sample item missing: ${name} ${size}`);
      const price = billed && typeof change === 'number' ? change * 100 : p?.price ?? null;
      return [p?.id ?? null, p?.name_en ?? name, p?.name_hi ?? name, size || '', qty, p?.price ?? null, qty, price, billed && change === 'gone' ? 0 : 1];
    });
    const total = billed ? ls.reduce((s, l) => s + (l[8] ? l[6] * l[7] : 0), 0) : null, [home, mark] = pickup ? ['', ''] : homes[who];
    const id = run(`INSERT INTO orders(client_key,shop_id,customer_id,fulfilment,address,landmark,note,status,method,payment_state,total,code,reason,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      `sample-${++n}`, shop, who, pickup ? 'pickup' : 'delivery', home, mark, note, status, method, pay, total, String(4000 + n * 137), reason, at, at + steps.length * 4 * MIN);
    for (const l of ls) run('INSERT INTO order_lines(order_id,product_id,name_en,name_hi,size,asked_qty,asked_price,qty,price,available) VALUES(?,?,?,?,?,?,?,?,?,?)', id, ...l);
    run(`INSERT INTO order_events(order_id,event,actor,at) VALUES(?,'placed','customer',?)`, id, at);
    steps.forEach(([event, actor], i) => run('INSERT INTO order_events(order_id,event,actor,at) VALUES(?,?,?,?)', id, event, actor, at + (i + 1) * 4 * MIN));
    if (method === 'khata' && status === 'done') run(`INSERT INTO khata_entries(shop_id,customer_id,kind,amount,order_id,at) VALUES(?,?,'udhar',?,?,?)`, shop, who, total, id, at + steps.length * 4 * MIN);
    return id;
  };
  const Q = ['quoted', 'shop'], A = ['approved', 'customer'], P = ['packed', 'shop'], D = ['done', 'shop'];
  const khata = (shop, who, status, limit) => run('INSERT INTO khata VALUES(?,?,?,?)', shop, who, status, limit);
  const entry = (shop, who, kind, amount, note, at, flag = '', flagNote = '') => run('INSERT INTO khata_entries(shop_id,customer_id,kind,amount,note,flag,flag_note,at) VALUES(?,?,?,?,?,?,?,?)', shop, who, kind, amount * 100, note, flag, flagNote, at);
  khata(gupta, mohan, 'approved', 100000); khata(gupta, seema, 'requested', 0); khata(ram, rahul, 'approved', 100000);
  entry(gupta, mohan, 'udhar', 320, 'दुकान से ख़रीदा', now - 8 * DAY); entry(gupta, mohan, 'udhar', 150, 'दुकान से ख़रीदा', now - 2 * DAY, 'open', 'The amount is wrong');
  // Finished
  order(gupta, rahul, 5 * DAY, 'done', 'cash', [['Basmati Rice', '1 kg', 2], ['Tata Salt', '1 kg', 1]], { pay: 'confirmed', steps: [Q, A, P, D] });
  order(gupta, rahul, 3 * DAY, 'done', 'khata', [['Besan', '500 g', 2]], { pay: 'khata', steps: [Q, A, P, D] });
  order(ram, rahul, 2 * DAY, 'cancelled', null, [['Basmati Rice', '1 kg', 1]], { reason: '', steps: [Q, ['cancelled', 'customer']] });
  order(gupta, pooja, DAY, 'rejected', null, [['Chana Dal', '1 kg', 1]], { reason: 'Items are finished', steps: [['rejected', 'shop']] });
  order(gupta, pooja, 20 * HOUR, 'done', 'upi', [['Chana Dal', '1 kg', 2]], { pickup: true, pay: 'confirmed', steps: [Q, A, P, D] });
  // In progress: one for each thing somebody has to do next
  order(gupta, mohan, 90 * MIN, 'packed', 'khata', [['Tata Salt', '1 kg', 2], ['Besan', '500 g', 1]], { steps: [Q, A, P] });
  order(gupta, pooja, 60 * MIN, 'approved', 'cash', [['Basmati Rice', '1 kg', 1], ['Chana Dal', '1 kg', 1]], { pickup: true, note: 'शाम 5 बजे के बाद', steps: [Q, A] });
  order(gupta, rahul, 30 * MIN, 'quoted', null, [['Basmati Rice', '1 kg', 1, 125], ['Chana Dal', '1 kg', 1], ['Besan', '500 g', 1, 'gone'], ['6 नींबू', '', 1, 30]], { steps: [Q] });
  order(gupta, seema, 6 * MIN, 'placed', null, [['Basmati Rice', '1 kg', 2], ['Tata Salt', '1 kg', 1], ['हरी मिर्च 100 ग्राम', '', 1]], { note: 'जल्दी चाहिए' });
  order(annapurna, seema, 4 * MIN, 'placed', null, [['Tata Salt', '1 kg', 1]], { pickup: true });
  // A few finished items on the shelf
  run(`UPDATE items SET in_stock=0 WHERE shop_id=? AND product_id IN (SELECT product_id FROM items WHERE shop_id=? ORDER BY product_id DESC LIMIT 2)`, gupta, gupta);
}

// Empties everything people have added, ready for fresh samples.
export function clearAll(db) {
  db.exec(`PRAGMA defer_foreign_keys = ON; DELETE FROM push_phones; DELETE FROM push_last; DELETE FROM shop_activity; DELETE FROM khata_entries; DELETE FROM khata; DELETE FROM order_events; DELETE FROM order_lines; DELETE FROM orders;
    DELETE FROM items; DELETE FROM sessions WHERE user_id IS NOT NULL OR delivery_shop_id IS NOT NULL; DELETE FROM access_requests; DELETE FROM login_tries; DELETE FROM shops; DELETE FROM users; DELETE FROM products WHERE starter=0`);
}
