// Made-up shops and people for an EMPTY database. Phone numbers start with 1,
// which no Indian mobile number does, so nobody real can be called by accident.
import { addUser } from './db.js';
import { products } from './catalog.js';

export function fillDemo(db, now) {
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
  return people;
}
