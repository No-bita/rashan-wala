import { client, store } from '../../shared/core.jsx';
import { open, up, useScreen } from '../../shared/back.js';
import { createContext } from 'react';
export const token = store('rw.token', null);
export const role = store('rw.role', null);
// The basket lives on the phone so it opens instantly on a weak network. It belongs to one shop.
const EMPTY = { shop: null, lines: {}, extras: [] };
export const basket = store('rw.basket', EMPTY);
// The address stays on this phone and is cleared on log out.
export const address = store('rw.home', { address: '', landmark: '' });
// Bills the shopkeeper is still checking, so a phone call or a closed page loses nothing. Dropped once sent.
export const bills = store('rw.bills', {});
// Before sign-up, the chosen locality and position stay on this phone.
export const spot = store('rw.spot', {});
// Who invited this person, and which shop the link pointed at.
export const invite = store('rw.invite', {});
const link = new URLSearchParams(location.search);
if (link.has('ref')) { invite.set({ ref: link.get('ref').slice(0, 12), shop: Number(link.get('shop')) || null }); history.replaceState(history.state, '', '/' + location.hash); }
if (link.has('from')) { role.set('shop'); history.replaceState(history.state, '', '/' + location.hash); }
export const { api, useLive } = client(token, () => { forget(); import('./alerts.js').then(a => a.alertsOff(true)).catch(() => {}); });
export const Me = createContext(null);
export const useRoute = useScreen; history.scrollRestoration = 'manual';
// The screen that back leads to. Tabs lead to the first tab, and the first tab (also when an alert opened it) leads out of the app.
const above = p => {
  const [, page, id, act] = p.split('/'), shop = basket.get().shop?.id;
  if (!page || page === 'now') return null;
  if (page === 'basket') return id || shop ? `/shop/${id || shop}` : '/';
  return page === 'checkout' ? '/basket' : page === 'order' ? '/orders' : page === 'items' && id ? id === 'new' ? '/items/add' : '/items' : page === 'khata' && id ? act ? `/khata/${id}` : '/khata' : page === 'shop' && ['edit', 'preview'].includes(id) ? '/shop' : '/';
};
const under = p => { const a = above(p); return a ? [...under(a), a] : []; };
// `before` replaces the screens that back leads to, as after an order is sent.
export const go = (p, before = under(p)) => open([...before, p]);
// The arrow on the screen does what the phone's back does. Opened from a link, there is nothing to go back to, so it goes to `p`.
export const back = p => { if (!up()) go(p); };
export const newKey = () => crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`;
// Every edit gets a new key, so sending the same basket twice on a bad network makes one order.
export const editBasket = f => basket.set(b => { const n = { ...f(b), key: newKey() }; return Object.keys(n.lines).length || n.extras.length ? n : EMPTY; });
export const clearBasket = () => basket.set(EMPTY);
export const setQty = (shop, id, qty) => editBasket(b => { const lines = b.shop?.id === shop.id ? { ...b.lines } : {}; if (qty > 0) lines[id] = qty; else delete lines[id]; return { shop: { id: shop.id, name: shop.name, name_hi: shop.name_hi }, lines, extras: b.shop?.id === shop.id ? b.extras : [] }; });
export const count = b => Object.keys(b.lines).length + b.extras.length;
const forget = () => { clearBasket(); address.set({ address: '', landmark: '' }); spot.set({}); bills.set({}); };
export const signOut = async () => { await (await import('./alerts.js')).alertsOff(); await api('POST', '/logout').catch(() => {}); forget(); role.set(null); go('/'); token.set(null); };
export const STATUS = o => o.no_code ? 'Completed' : ({ placed: 'The shop is checking your items', quoted: 'Check the final bill', approved: 'The shop is packing', packed: o.fulfilment === 'pickup' ? 'Ready. Collect it from the shop' : 'Packed and coming to you', out: 'Packed and coming to you', done: 'Items received', cancelled: 'Cancelled', rejected: 'The shop declined' })[o.status];
