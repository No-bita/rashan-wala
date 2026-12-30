// The sample shops have real hours. Tests must pass at night too, so this keeps the shops open all day.
module.exports = async (base, codes) => {
  for (const [phone, code] of Object.entries(codes)) {
    const call = async (method, path, token, body) => { const r = await fetch(base + '/api' + path, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) }), d = await r.json(); if (!r.ok) throw new Error(`${path}: ${d.error}`); return d; };
    const { token } = await call('POST', '/login', '', { phone, code }), { shop: s } = await call('GET', '/me', token);
    await call('PUT', '/my/shop', token, { nameHi: s.name_hi, name: s.name, landmark: s.landmark_hi, locality: s.locality, delivers: !!s.delivers, opens: '00:00', closes: '00:00' });
  }
};
