import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import hi from '../shared/hi.js';
const read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
test('every on-screen text and server message has Hindi with the same blanks', () => {
  const ui = ['shared/core.jsx', 'shared/crash.jsx', 'apps/main/main.jsx', 'apps/main/customer.jsx', 'apps/main/shop.jsx', 'apps/main/khata.jsx', 'apps/main/parts.jsx', 'apps/main/invite.jsx', 'apps/main/signup.jsx', 'apps/main/session.js', 'apps/main/alerts.js', 'apps/delivery/main.jsx'].map(read).join('\n');
  const used = [...ui.matchAll(/\bt\((['"])(.+?)\1[,)]/g), ...ui.matchAll(/new Error\((')(.+?)'\)/g)].map(m => m[2]);
  const server = read('server/app.js');
  used.push(...[...server.matchAll(/bad\(.*?, '([A-Z][^']+)'/g), ...server.matchAll(/Fail\(\d+, '([^']+)'/g), ...server.matchAll(/'((?:Enter|Choose|Say|Wrong|Your list|Item not) ?[^']+)'/g)].map(m => m[1]));
  assert.ok(used.length > 200);
  assert.deepEqual([...new Set(used)].filter(s => !hi[s]), []);
  assert.deepEqual(Object.entries(hi).filter(([, h]) => /[A-Za-z]/.test(h.replace(/\{\w+\}/g, ''))), [], 'Hindi text must have no English letters');
  const blanks = s => (s.match(/\{\w+\}/g) || []).sort().join();
  assert.deepEqual(Object.entries(hi).filter(([en, h]) => blanks(en) !== blanks(h)), []);
});
