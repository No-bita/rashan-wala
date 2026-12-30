// TEST APK ONLY. Runs the real server code and a real SQLite database inside the phone, with no internet.
// Everything stays on this phone, so orders never reach another phone.
import initSqlJs from 'sql.js/dist/sql-wasm.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import { createApp } from '../server/app.js';
import { setUp } from '../server/db.js';
import { clearAll, fillDemo } from '../server/demo-data.js';

const TEAM = 'team', SHOP = 'cholesamosa';
// ---- the saved copy of the database ----
const disk = new Promise((ok, no) => { const r = indexedDB.open('rashan', 1); r.onupgradeneeded = () => r.result.createObjectStore('f'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const load = async () => { const d = await disk; return new Promise((ok, no) => { const r = d.transaction('f').objectStore('f').get('db'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); };
const save = async bytes => { const d = await disk; return new Promise((ok, no) => { const x = d.transaction('f', 'readwrite'); x.objectStore('f').put(bytes, 'db'); x.oncomplete = ok; x.onerror = x.onabort = () => no(x.error); }); };

function wrap(raw) {
  const rows = (sql, a) => { const s = raw.prepare(sql); try { s.bind(a); const out = []; while (s.step()) out.push(s.getAsObject()); return out; } finally { s.free(); } };
  const db = {
    exec: sql => { raw.exec(sql); },
    prepare: sql => ({ all: (...a) => rows(sql, a), get: (...a) => rows(sql, a)[0], run: (...a) => { rows(sql, a); return rows('SELECT last_insert_rowid() lastInsertRowid, changes() changes', [])[0]; } }),
    transaction: fn => { raw.exec('BEGIN IMMEDIATE'); try { const r = fn(); raw.exec('COMMIT'); return r; } catch (e) { raw.exec('ROLLBACK'); throw e; } },
    // Making a copy resets this setting, so it is switched back on each time.
    copy: () => { const b = raw.export(); raw.exec('PRAGMA foreign_keys = ON'); return b; },
  };
  raw.exec('PRAGMA foreign_keys = ON'); return db;
}
const ready = (async () => {
  const [SQL, bytes] = await Promise.all([initSqlJs({ locateFile: () => wasmUrl }), load()]);
  const db = wrap(new SQL.Database(bytes)); setUp(db);
  if (!bytes) { db.transaction(() => fillDemo(db, Date.now())); await save(db.copy()); }
  return { db, app: createApp(db, { adminCode: TEAM, shopCode: SHOP }) };
})();

// ---- the app's own requests are answered here instead of going out ----
const real = globalThis.fetch.bind(globalThis);
globalThis.fetch = async (url, o = {}) => {
  if (typeof url !== 'string' || !url.startsWith('/api')) return real(url, o);
  const { db, app } = await ready, method = o.method || 'GET';
  const { status, text } = app.handle({ method, url, headers: Object.fromEntries(Object.entries(o.headers || {}).map(([k, v]) => [k.toLowerCase(), v])), body: o.body ? JSON.parse(o.body) : undefined });
  // Saved before the answer is given, so closing the app right after a tap loses nothing.
  if (method !== 'GET') await save(db.copy());
  return new Response(text, { status, headers: { 'content-type': 'application/json' } });
};
const click = HTMLAnchorElement.prototype.click;
HTMLAnchorElement.prototype.click = function () { if (this.download) alert('Backup files are not available in this test app.'); else click.call(this); };

// ---- the test bar: be any person without typing ----
const PEOPLE = [
  ['Gupta', 'Shopkeeper with orders waiting', '1000000001', 'shop'], ['Vikas', 'Shopkeeper waiting for approval', '1000000004', 'shop'],
  ['Seema', 'Customer with a new order', '1000000012', 'buy'], ['Mohan', 'Customer with a packed order', '1000000013', 'buy'], ['Rahul', 'Customer with a bill to check', '1000000011', 'buy'],
];
const put = (k, v) => localStorage.setItem(k, JSON.stringify(v)), read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const post = async (path, body, token = '') => { const r = await fetch('/api' + path, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(body) }), d = await r.json(); if (!r.ok) throw new Error(d.error); return d; };
const away = path => { history.replaceState(null, '', path); location.reload(); };
const clean = () => { for (const k of ['rw.token', 'rw.role', 'rw.basket', 'rw.home', 'rw.spot', 'rw.invite', 'rw.team', 'rw.test']) localStorage.removeItem(k); };
const be = async ([name, , phone, role]) => {
  const { token } = await (role === 'shop' ? post('/login', { phone, code: SHOP }) : post('/join', { name, phone }));
  clean(); put('rw.started', true); put('rw.token', token); put('rw.role', role); put('rw.test', name); away('/');
};
const el = (tag, props, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const inTeam = location.pathname.startsWith('/team');
document.head.append(el('style', { textContent: `
  .tbar{display:flex;align-items:center;justify-content:space-between;width:100%;max-width:480px;margin:auto;min-height:44px;padding:6px 16px;background:#0f172a;color:#fff;font-size:14px;font-weight:600}
  .tbox{border:0;border-radius:18px;padding:16px;margin:auto;width:min(92vw,420px);max-height:86dvh;overflow:auto;color:#0f172a}.tbox::backdrop{background:#0f172a99}
  .tbox button{display:block;width:100%;min-height:52px;padding:8px 4px;text-align:left;border-top:1px solid #e2e8f0;font-weight:600}.tbox small{display:block;font-weight:400}.tbox p{margin:6px 0 10px}` }));
const box = el('dialog', { className: 'tbox' }), row = (title, sub, go) => el('button', { type: 'button', onclick: async e => { const b = e.currentTarget; if (b.dataset.busy) return; b.dataset.busy = 1; try { await go(); } catch (err) { alert(err.message); } finally { delete b.dataset.busy; } } }, title, el('small', { textContent: sub }));
box.append(el('h2', { textContent: 'Test as' }), el('p', {}, el('small', { textContent: 'This bar is only in the test app. Everything stays on this phone.' })),
  ...PEOPLE.map(p => row(p[0], p[1], () => be(p))),
  row('New person', `Starts from the first screen. Shopkeeper code: ${SHOP}`, () => { clean(); localStorage.removeItem('rw.started'); away('/'); }),
  row('Team page', 'Approve shops', async () => { put('rw.team', (await post('/team/login', { code: TEAM })).token); away('/team/'); }),
  row('Start again', 'Deletes everything and brings back the sample data', async () => {
    if (!confirm('Delete everything in this test app and bring back the sample data?')) return;
    const { db } = await ready; db.transaction(() => { clearAll(db); fillDemo(db, Date.now()); }); await save(db.copy()); clean(); localStorage.removeItem('rw.started'); away('/');
  }),
  row('Close', '', () => box.close()));
const name = inTeam ? 'Team page' : read('rw.test') || 'New person';
document.body.prepend(el('button', { type: 'button', className: 'tbar', onclick: () => box.showModal() }, el('span', { textContent: `TEST · ${name}` }), el('span', { textContent: 'Switch' })));
document.body.append(box);
