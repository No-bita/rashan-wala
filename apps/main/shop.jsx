import { matches, prepare, words } from '../../shared/search.js';
import { useContext, useEffect, useRef, useState } from 'react';
import { Banknote, BellRing, Check, ChevronRight, ClipboardList, Clock, Eye, KeyRound, LayoutDashboard, MapPin, NotebookText, Package, Pencil, Phone, Plus, Settings, Share2, ShieldCheck, ShoppingBag, Smartphone, Store, User } from 'lucide-react';
import { Btn, Field, Form, HALF_HOURS, LangPick, Money, Note, Options, Pack, Sheet, SignForm, State, Stepper, Sure, Switch, UNIT_NAMES, clock, day, hoursOf, landmarkOf, locate, methodName, nameOf, replaces, rs, shopName, sizeOf, t, toPaise, toast, useAlert, when, ring } from '../../shared/core.jsx';
import { minutesLeft } from '../../shared/hours.js';
import { useBack } from '../../shared/back.js';
import { PasswordForm, leave } from './login.jsx';
import { Me, api, basket, bills, count, go, newKey, role, signOut, useLive, useRoute } from './session.js';
import { Cats, Choice, Lines, SearchBox, Tabs, Top, finder } from './parts.jsx';
import { Storefront } from './customer.jsx';
import { shareShop } from './invite.jsx';
import { Entry } from './khata.jsx';
import { alertsOff, alertsOn, canAlert, useAlertsOn } from './alerts.js';

const rupees = v => { const p = toPaise(v); if (!(p > 0)) throw new Error('Enter a valid amount'); return p; };
const place = me => nameOf(me.localities.find(l => l.id === me.shop.locality));
const Call = ({ phone }) => <a className="icon grey" aria-label={t('Call')} href={`tel:${phone}`}><Phone size={22} /></a>;
const total = ks => ks.reduce((s, k) => s + Math.max(0, k.due || 0), 0);

// ---- S1, S2: add a shop in two steps. The same fields are used to edit it later. ----
const About = ({ v = {} }) => <><Field label={t('Shop name in Hindi')} name="nameHi" maxLength={60} required defaultValue={v.nameHi ?? v.name_hi} /><Field data-other label={t('Shop name in English')} placeholder={t('Not necessary')} name="name" maxLength={60} defaultValue={v.nameHi !== undefined ? v.name : v.name === v.name_hi ? '' : v.name} /></>;
const Where = ({ v = {} }) => { const { localities } = useContext(Me), hours = HALF_HOURS.map(h => [h, clock(h)]), [delivers, set] = useState(v.delivers ?? 1); return <><Options label={t('Locality')} name="locality" defaultValue={v.locality} options={localities.map(l => [l.id, nameOf(l)])} />
  <Field label={t('Landmark')} placeholder={t('Like: near Shiv Mandir')} name="landmark" maxLength={100} required defaultValue={v.name ? landmarkOf(v) : ''} />
  <div className="two"><Options label={t('Opens')} name="opens" defaultValue={v.opens || '08:00'} options={hours} /><Options label={t('Closes')} name="closes" defaultValue={v.closes || '20:00'} options={hours} /></div><small>{t('No new orders come outside these hours. The same time in both means open all day.')}</small>
  <div className="card"><Switch on={delivers} set={set} label={t('We deliver to homes')} />{!!delivers && <div className="group"><Money label={t('Delivery charge')} name="deliveryFee" defaultValue={v.delivery_fee === null || v.delivery_fee === undefined ? '' : v.delivery_fee / 100} /><small>{t('It is added to every home delivery. Write 0 if it is free. Leave it empty and the bill will not show it.')}</small></div>}</div><input type="hidden" name="delivers" value={delivers ? '1' : ''} /></>; };
const shaped = f => { const fee = f.deliveryFee?.trim() ? toPaise(f.deliveryFee) : f.deliveryFee === undefined ? undefined : null; if (fee && !(fee > 0) || Number.isNaN(fee)) throw new Error('Enter a valid amount'); return { ...f, delivers: !!f.delivers, deliveryFee: fee }; };

export function Register({ reload }) {
  const [step, set] = useState(1), [one, setOne] = useState({}), back = () => step === 1 ? leave() : set(1), only = n => ({ style: { display: step === n ? 'contents' : 'none' } });
  useBack(step, back);
  return <div className="start flat seller"><Top back={back} title={step === 1 ? t('Add your shop') : t('Where is the shop?')} sub={t('Step {n} of 2', { n: step })} />
    <div className="steps" aria-hidden="true"><i className="on" /><i className={step === 2 ? 'on' : ''} /></div>
    {/* Both steps stay, so nothing typed is lost between them. */}<div {...only(1)}><SignForm dock label={t('Continue')} onSubmit={f => { setOne(f); set(2); scrollTo(0, 0); }}><div className="card"><About /></div></SignForm></div>
    <div {...only(2)}><SignForm dock label={t('Add shop')} onSubmit={async f => { await api('POST', '/my/shop', { ...one, ...shaped(f) }); go('/'); await reload(); }}><Where /></SignForm></div></div>;
}

// The shop always gives a reason when it cancels, a customer never does.
const byCustomer = o => o.status === 'cancelled' && !o.reason;
export function Shop() {
  const alerts = useAlertsOn(), route = useRoute(), orders = useLive('/my/orders'), khata = useLive('/my/khata', 60000), items = useLive('/my/items', 60000);
  // Khata refreshes once a minute, and straight away when a khata or handover screen opens.
  useEffect(() => { if (/^\/khata|\/hand$/.test(route)) khata.reload(); }, [route]);
  // Half an hour before closing the shop is told once, on whichever screen it is.
  // A new order keeps ringing every 20 seconds until it is opened, or the order list is.
  const opened = useRef(new Set()), [, setBell] = useState(0), unseen = orders.data?.filter(o => o.status === 'placed' && !opened.current.has(o.id)).length || 0;
  useEffect(() => { const [, p, n] = route.split('/'), all = orders.data || []; for (const o of all) if (p === 'orders' || (['order', 'now'].includes(p) && o.id === Number(n))) opened.current.add(o.id); setBell(x => x + 1); }, [route, !orders.data]);
  useEffect(() => { if (!unseen) return; ring(); const i = setInterval(ring, 20_000); return () => clearInterval(i); }, [unseen > 0]);
  const { shop } = useContext(Me), [now, tick] = useState(Date.now); useEffect(() => { const i = setInterval(() => tick(Date.now()), 20_000); return () => clearInterval(i); }, []);
  const left = minutesLeft(shop.opens, shop.closes, now), soon = shop.status === 'approved' && !!shop.is_open && left > 0 && left <= 30;
  useAlert([soon && Math.floor(now / 60_000) + left].filter(Boolean), t('New orders will stop at {x}', { x: clock(shop.closes) }));
  useAlert(orders.data?.filter(o => o.status === 'placed').map(o => o.id), t('New order'));
  useAlert(orders.data?.filter(o => o.status === 'approved' && !o.direct).map(o => o.id), n => t('Order {n}: bill approved. Pack it now', { n }));
  useAlert(orders.data?.filter(o => o.not_received === 1).map(o => o.id), n => t('Order {n}: the customer says items did not arrive', { n }));
  useAlert(orders.data?.filter(byCustomer).map(o => o.id), n => t('Order {n}: the customer cancelled', { n }));
  const [, page, id, act] = route.split('/'), order = page === 'order' && orders.data?.find(o => o.id === Number(id)), k = page === 'khata' && khata.data?.find(x => x.customer_id === Number(id));
  const needs = orders.data?.filter(o => ['placed', 'approved'].includes(o.status)).length, tab = { items: '/items', orders: '/orders', order: '/orders', shop: '/shop' }[page] || '/';
  const full = page === 'order' || (page === 'items' && id === 'new') || (page === 'khata' && !!id) || (page === 'shop' && !!id);
  return <div className={`app seller ${full ? 'full' : ''}`}>
    {page === 'items' ? id === 'add' ? <AddItems live={items} /> : id === 'new' ? <OwnItem live={items} name={act} /> : <Items live={items} />
      : page === 'orders' ? <Orders live={orders} />
      : page === 'order' ? <State live={orders}>{!order ? <Gone /> : act === 'check' && ['placed', 'quoted', 'approved'].includes(order.status) ? <Quote key={id} o={order} reload={() => { items.reload(); return orders.reload(); }} /> : act === 'hand' && ['packed', 'out'].includes(order.status) ? <Hand key={id} o={order} khata={khata.data?.find(x => x.customer_id === order.customer_id)} reload={() => { orders.reload(); khata.reload(); }} /> : <Details o={order} reload={orders.reload} />}</State>
      : page === 'khata' ? id === 'new' ? <AddCustomer reload={khata.reload} /> : id ? <State live={khata}>{!k ? <Gone /> : k.status === 'requested' || act === 'limit' ? <Limit key={id} k={k} reload={khata.reload} /> : <OpenKhata key={id} id={id} list={khata} />}</State> : <Khata live={khata} />
      : page === 'shop' ? id === 'edit' ? <Edit /> : id === 'preview' ? <Preview /> : <MyShop alerts={alerts} /> : <Dashboard focus={page === 'now' ? Number(id) : null} alerts={alerts} left={left} soon={soon} orders={orders} khata={khata} items={items} />}
    {!full && <Tabs at={tab} items={[['/', LayoutDashboard, 'Dashboard'], ['/items', Package, 'My items'], ['/orders', ClipboardList, 'Orders', needs], ['/shop', Settings, 'My shop']]} />}</div>;
}
const Gone = () => <><Top back="/" title={t('Not found')} /><main className="main"><p className="quiet">{t('Not found')}</p></main></>;

// ---- S3, S4: waiting for our visit, then the dashboard ----
// The next order, complete enough to act on without opening it. It stays until it is dealt with, even if others arrive.
function Work({ os, items, focus, reload }) {
  const held = useRef(null), [, again] = useState(0), [rest, setRest] = useState(true), todo = os.filter(o => ['placed', 'approved'].includes(o.status)).sort((a, b) => (a.status === 'approved') - (b.status === 'approved') || a.id - b.id);
  const wanted = useRef(null); if (wanted.current !== focus) { wanted.current = focus; if (focus) held.current = focus; }
  // Cancelled while it was on this screen: say so until the shopkeeper has seen it.
  const off = os.find(x => x.id === held.current && byCustomer(x)), o = off || todo.find(x => x.id === held.current) || todo[0], at = o && `${o.id} ${o.status}`; held.current = o?.id;
  // Buttons rest for a moment when another order takes this place, so a second tap never lands on it.
  useEffect(() => { setRest(true); const i = setTimeout(() => setRest(false), 1000); return () => clearTimeout(i); }, [at]);
  const ready = os.filter(x => x.status === 'packed').sort((a, b) => a.id - b.id), more = todo.length - 1;
  // One tap is offered only when nothing needs a look: every price known, nothing marked finished, no half-made bill.
  const finished = new Set(items?.filter(i => !i.in_stock).map(i => i.product_id)), plain = o && items && !bills.get()[o.id] && o.lines.every(l => l.price > 0 && !finished.has(l.product_id)), sum = plain && o.lines.reduce((n, l) => n + l.price * l.qty, o.delivery_fee || 0);
  const go1 = (path, body, said) => async () => { try { await post(o, path, body); toast(said); } finally { await reload(); } };
  if (off) return <section className="card gold work" key={at}><h2>{off.customer.name} · {t('Order {n}', { n: off.id })}</h2><h3>{t('The customer cancelled this order. Do not give the items.')}</h3><Btn onClick={() => { held.current = null; again(x => x + 1); }}>{t('OK')}</Btn></section>;
  return <>{o && <section className="card gold work" key={at}><div className="row"><i className="ic o">{o.status === 'placed' ? <BellRing /> : <Package />}</i><h2 className="grow">{t(o.status === 'placed' ? 'New orders: {n}' : 'Orders to pack: {n}', { n: todo.filter(x => x.status === o.status).length })}</h2><Call phone={o.customer.phone} /></div>
      <div><h3>{o.customer.name}</h3><small>{[t('Order {n}', { n: o.id }), o.fulfilment === 'pickup' ? t('Pick up') : t('Home delivery'), when(o.created_at)].join(' · ')}</small>{o.address && <p>{o.address}{o.landmark && `, ${o.landmark}`}</p>}{o.note && <p><b>{t('Customer note')}:</b> {o.note}</p>}</div>
      <Lines o={o} />{o.method && <Pays o={o} />}{o.status === 'approved' ? <><Btn disabled={rest} onClick={go1('pack', undefined, t('Order {n}: packed', { n: o.id }))}>{t('Mark packed')}</Btn><Btn kind="line" disabled={rest} onClick={() => go(`/order/${o.id}/check`)}>{t('Something is different')}</Btn></>
        : o.direct && plain && agreed(o) ? <><Btn disabled={rest} onClick={go1('accept', undefined, t('Accepted. Pack it now'))}>{t(o.method === 'khata' ? 'Yes, accept on khata' : 'Accept order')}</Btn>{o.method === 'khata' ? <Stop o={o} reload={reload} decline off={rest} /> : <Btn kind="line" disabled={rest} onClick={() => go(`/order/${o.id}/check`)}>{t('Something is different')}</Btn>}</>
        : plain ? <><Btn disabled={rest} onClick={go1('quote', { lines: o.lines.map(l => ({ id: l.id, available: true, finished: false, qty: l.qty, price: l.price })) }, t('Bill sent'))}>{t('All available, send bill of {p}', { p: rs(sum) })}</Btn><Btn kind="line" disabled={rest} onClick={() => go(`/order/${o.id}/check`)}>{t('Something is different')}</Btn></>
        : <Btn disabled={rest} onClick={() => go(`/order/${o.id}/check`)}>{t('Check items and prices')}</Btn>}
      {more > 0 && <Btn kind="text" onClick={() => go('/orders')}>{t('{n} more waiting', { n: more })}</Btn>}</section>}
    {ready.length > 0 && <section className="group"><h2>{t('Ready to hand over')}</h2>{ready.slice(0, 3).map(x => <Ready key={x.id} o={x} reload={reload} />)}{ready.length > 3 && <Btn kind="text" onClick={() => go('/orders')}>{t('See all: {n}', { n: ready.length })}</Btn>}</section>}</>;
}
// An accepted bill needs nothing more from the customer, as long as a khata order still fits the limit.
const agreed = o => o.method !== 'khata' || o.khata_ok;
const Pays = ({ o }) => <div className="card"><div className="row"><i className="ic o">{o.method === 'khata' ? <NotebookText /> : o.method === 'upi' ? <Smartphone /> : <Banknote />}</i><div className="grow"><h3>{t('Payment')}: {methodName(o.method)} · {rs(o.total)}</h3>
  {o.khata && <small>{o.khata.status !== 'approved' ? t('Khata is stopped') : t('Due now {a}. With this order {b}. Limit {c}', { a: rs(o.khata.due), b: rs(o.khata.due + o.total), c: rs(o.khata.credit_limit) })}</small>}{o.khata && !o.khata_ok && <p><b className="was">{t('This is more than the khata limit. Send the bill, and the customer will choose another way to pay.')}</b></p>}</div></div></div>;
// The fourth digit completes the order with the payment the customer chose. Anything else is on the full screen.
function Ready({ o, reload }) {
  const [code, set] = useState(''), [busy, setBusy] = useState(false), box = useRef(), quick = o.method !== 'khata' || o.khata_ok;
  const type = async v => {
    v = v.replace(/\D/g, '').slice(0, 4); set(v); if (v.length < 4 || busy) return;
    setBusy(true); try { await post(o, 'handover', { code: v, method: o.method }); box.current?.blur(); toast(t('Order completed')); } catch (e) { set(''); toast(t(e.message), 'bad'); } finally { setBusy(false); await reload(); }
  };
  return <div className="card ready"><div className="row"><div className="grow"><h3>{o.customer.name}</h3><small>{t('Order {n}', { n: o.id })} · {o.fulfilment === 'pickup' ? t('Pick up') : t('Home delivery')}</small></div><Call phone={o.customer.phone} /></div>
    {quick ? <><p>{o.method === 'khata' ? t('{p} will go to khata. Then enter the code.', { p: rs(o.total) }) : t('First take {p} by {m}. Then enter the code.', { p: rs(o.total), m: methodName(o.method) })}</p><input ref={box} className="code" inputMode="numeric" autoComplete="off" maxLength={4} aria-label={`${t('Customer code')}: ${o.customer.name}`} placeholder="••••" value={code} readOnly={busy} onChange={e => type(e.target.value)} /><Btn kind="text" onClick={() => go(`/order/${o.id}/hand`)}>{t('Different payment, or no code')}</Btn></>
      : <Btn kind="line" onClick={() => go(`/order/${o.id}/hand`)}>{t('Hand over')}</Btn>}</div>;
}
const turnOn = look => async () => { try { await alertsOn(); toast(t('Lock the phone now. A test alert comes in a few seconds')); } finally { await look(); } };
function Dashboard({ orders, khata, items, left, soon, focus, alerts: [on, look] }) {
  const me = useContext(Me), { shop } = me, os = orders.data || [], ks = khata.data || [], today = new Date().toDateString();
  const asks = ks.filter(k => k.status === 'requested' || k.open).length;
  const Go = ({ Icon, to, children }) => <button className="row" onClick={() => go(to)}><i className="ic o"><Icon /></i><h3 className="grow">{children}</h3><ChevronRight /></button>;
  if (shop.status === 'pending') return <main className="main page"><div className="card cen"><i className="big o"><Store size={40} /></i><h1>{t('Your shop is added')}</h1><p>{t('Our team will visit and check your shop. After that, customers can see it.')}</p></div>
    <h2>{t('Do this until then')}</h2><div className="rows"><Go Icon={Package} to="/items/add">{t('Add your items')}</Go><Go Icon={NotebookText} to="/khata">{t('Start customer khata')}</Go></div><small>{t('You do not need to give any documents.')}</small></main>;
  return <main className="main page"><div><h1>{shopName(shop)}</h1><small>{place(me)}</small></div>
    {shop.status === 'stopped' && <div className="card gold"><h3>{t('Customers cannot see your shop right now')}</h3><p>{t('Please talk to the Rashan-Wala team.')}</p></div>}
    {orders.data && <Work os={os} items={items.data?.items} focus={focus} reload={() => { khata.reload(); return orders.reload(); }} />}
    {canAlert && on === false && <div className="card"><div className="row"><i className="ic o"><BellRing /></i><div className="grow"><h3>{t('Hear orders when the app is closed')}</h3><small>{t('Your phone will show an alert for each new order.')}</small></div></div><Btn kind="line" onClick={turnOn(look)}>{t('Turn on alerts')}</Btn></div>}
    {!canAlert && <small>{t('Keep this page open to hear new orders.')}</small>}
    <div className={`card ${shop.is_open && left > 0 ? 'live' : ''}`}><Switch on={shop.is_open} set={async v => { await api('POST', '/my/open', { open: v }); await me.reload(); }} label={v => <><b className="h2">{v && left > 0 ? t('Shop is open') : t('Shop is closed')}</b><small>{!v ? t('Customers cannot order now') : left > 0 ? t('Customers can order') : t('It opens by itself at {x}', { x: clock(shop.opens) })}</small></>} />{!left && <Btn kind="line" onClick={() => go('/shop/edit')}><Clock size={18} />{t('Change hours')}</Btn>}</div>
    {soon && <div className="card gold"><h3>{t('Closing in {n} minutes', { n: left })}</h3><p>{t('No new orders after {x}. You can finish the orders you have.', { x: clock(shop.closes) })}</p><Btn kind="line" onClick={() => go('/shop/edit')}><Clock size={18} />{t('Change hours')}</Btn></div>}
    <State live={orders}>
      <button className="khata" onClick={() => go('/khata')}><NotebookText size={34} /><div className="grow"><h2>{t('Udhar khata')}</h2><p>{asks ? t('To check: {n}', { n: asks }) : t('Total to collect')}</p></div><b>{khata.data ? rs(total(ks)) : ''}</b></button>
      <div className="two"><button className="card cen num" onClick={() => go('/orders')}><b>{os.filter(o => new Date(o.created_at).toDateString() === today).length}</b><small>{t("Today's orders")}</small></button><button className="card cen num out" onClick={() => go('/items')}><b>{items.data ? items.data.items.filter(i => !i.in_stock).length : '–'}</b><small>{t('Finished items')}</small></button></div></State>
    <div className="two"><Btn onClick={() => go('/items/add')}><Plus size={20} />{t('Add items')}</Btn>{shop.status === 'approved' && <Btn kind="line" onClick={() => shareShop(me)}><Share2 size={20} />{t('Share shop')}</Btn>}</div></main>;
}

// ---- S5, S6, S7: items ----
function Items({ live }) {
  const [q, setQ] = useState(''), [cat, setCat] = useState(''), [open, set] = useState(null), items = live.data?.items || [], list = items.filter(finder(q.trim(), cat));
  return <main className="main page"><div className="row"><div className="grow"><h1>{t('My items')}</h1><small>{live.data ? t('{n} in total', { n: items.length }) : '…'}</small></div><Btn kind="small" onClick={() => go('/items/add')}><Plus size={18} />{t('Add')}</Btn></div><State live={live}>
    {!items.length ? <p className="quiet">{t('Add your first items from the ready list. You only fill in the price.')}</p> : <><SearchBox q={q} set={setQ} label={t('Search your items')} /><Cats cat={cat} set={setCat} only={new Set(items.map(i => i.category_id))} />
      {!list.length && <p className="quiet">{t('Nothing found')}</p>}{list.length > 0 && <div className="rows">{list.map(i => <div className="row" key={i.id}><Pack p={i} /><div className="grow"><h3>{nameOf(i)}</h3><small>{sizeOf(i)}</small><button className="link" aria-label={`${t('Change price')}: ${nameOf(i)} ${sizeOf(i)}`} onClick={() => set(i)}>{rs(i.price)} · {t('Change price')}</button></div>
        <Switch tall name={`${nameOf(i)} ${sizeOf(i)}`} on={i.in_stock} set={async v => { await api('PATCH', `/my/items/${i.id}`, { inStock: v }); await live.reload(); }} label={v => v ? t('Available') : t('Finished')} /></div>)}</div>}</>}
    {open && <Sheet title={`${nameOf(open)} ${sizeOf(open)}`} close={() => set(null)}><Form label={t('Save')} onSubmit={async f => { await api('PATCH', `/my/items/${open.id}`, { price: rupees(f.price) }); set(null); await live.reload(); }}><Money label={t('Your price')} name="price" defaultValue={open.price / 100} required /></Form><Sure label={t('Remove item')} title={t('Remove {x}?', { x: nameOf(open) })} yes={t('Yes, remove it')} note={t('If it is only finished for now, use the switch in the list instead.')} go={async () => { await api('DELETE', `/my/items/${open.id}`); set(null); await live.reload(); }} /></Sheet>}
  </State></main>;
}
function AddItems({ live }) {
  const [q, setQ] = useState(''), [cat, setCat] = useState(''), all = live.data?.templates || [], list = all.filter(finder(q.trim(), cat));
  return <><Top back="/items" title={t('Add items')} sub={t('Just fill in your price')} /><main className="main"><State live={live}><SearchBox q={q} set={setQ} label={t('Search items')} /><Cats cat={cat} set={setCat} only={new Set(all.map(i => i.category_id))} />
    {!list.length && <p className="quiet">{t('Nothing found')}</p>}
    {list.length > 0 && <div className="rows">{list.map(p => <form className="row" key={p.id} onSubmit={async e => { e.preventDefault(); const el = e.target, b = el.querySelector('button'); if (b.disabled) return; b.disabled = true; try { await api('POST', '/my/items', { productId: p.id, price: rupees(el.price.value) }); toast(t('{x} added', { x: nameOf(p) })); await live.reload(); } catch (x) { toast(t(x.message), 'bad'); b.disabled = false; el.price.focus(); } }}><Pack p={p} /><div className="grow"><h3>{nameOf(p)}</h3><small>{sizeOf(p)}</small></div><div className="money slim"><b>₹</b><input name="price" inputMode="decimal" autoComplete="off" aria-label={`${t('Your price')}: ${nameOf(p)} ${sizeOf(p)}`} /></div><button className="btn small" aria-label={`${t('Add')}: ${nameOf(p)} ${sizeOf(p)}`}>{t('Add')}</button></form>)}</div>}
    <Btn kind="line" onClick={() => go(`/items/new/${encodeURIComponent(q.trim())}`)}>{t('Not in the list? Add it yourself')}</Btn></State></main></>;
}
function OwnItem({ live, name }) {
  const { categories } = useContext(Me); let start = ''; try { start = decodeURIComponent(name || ''); } catch { /* bad link */ }
  return <><Top back="/items/add" title={t('New item')} /><main className="main"><Form label={t('Save')} onSubmit={async f => { if (!/^\d+(\.\d+)?$/.test(f.n.trim()) || !(Number(f.n) > 0)) throw new Error('Enter a valid quantity'); await api('POST', '/my/items', { name: f.name.trim() || f.nameHi, nameHi: f.nameHi, size: `${Number(f.n)} ${f.unit}`, category: f.category, price: rupees(f.price) }); toast(t('{x} added', { x: f.nameHi })); await live.reload(); go('/items'); }}>
    <Field label={t('Name in Hindi')} name="nameHi" maxLength={60} required defaultValue={start} /><Field label={t('Name in English')} placeholder={t('Not necessary')} name="name" maxLength={60} />
    <div className="two"><Field label={t('Quantity')} name="n" inputMode="decimal" maxLength={6} required defaultValue="1" /><Options label={t('Unit')} name="unit" options={UNIT_NAMES()} /></div>
    <Options label={t('Category')} name="category" options={categories.map(c => [c.id, nameOf(c)])} /><Money label={t('Your price')} name="price" required className="xl" /></Form></main></>;
}

// ---- S8, S9, S10: orders ----
const TELL = { quoted: 'Waiting for the customer to approve', approved: 'Pack this order', packed: 'Packed', out: 'Packed', done: 'Completed', cancelled: 'Cancelled', rejected: 'You declined' };
const post = (o, p, b) => api('POST', `/my/orders/${o.id}/${p}`, b);
function Orders({ live }) {
  // Oldest first, so nobody is forgotten. After packing, buttons rest a moment: the next order slides up under the finger.
  const [rest, setRest] = useState(false), os = live.data || [], past = os.filter(o => ['done', 'cancelled', 'rejected'].includes(o.status));
  const pack = o => async () => { setRest(true); try { await post(o, 'pack'); toast(t('Order {n}: packed', { n: o.id })); } finally { await live.reload(); setTimeout(() => setRest(false), 1500); } };
  const groups = [['New', o => o.status === 'placed', o => o.direct ? <Btn onClick={() => go(`/order/${o.id}`)}>{t('See and accept')}</Btn> : <Btn onClick={() => go(`/order/${o.id}/check`)}>{t('Check items and prices')}</Btn>],
    ['To pack', o => o.status === 'approved', o => <Btn kind="line" disabled={rest} onClick={pack(o)}>{t('Mark packed')}</Btn>],
    ['To deliver', o => ['packed', 'out'].includes(o.status) && o.fulfilment === 'delivery', o => <Btn kind="line" onClick={() => go(`/order/${o.id}/hand`)}>{t('Hand over')}</Btn>],
    ['Customer will collect', o => ['packed', 'out'].includes(o.status) && o.fulfilment === 'pickup', o => <Btn kind="line" onClick={() => go(`/order/${o.id}/hand`)}>{t('Hand over')}</Btn>],
    ['Waiting for the customer to approve', o => o.status === 'quoted', o => <Btn kind="line" onClick={() => go(`/order/${o.id}/check`)}>{t('Change bill')}</Btn>]];
  return <main className="main page"><h1>{t('Orders')}</h1><State live={live}>{!os.length && <Note Icon={ClipboardList} text={t('No orders yet.')} />}
    {groups.map(([h, f, Do]) => { const g = os.filter(f).sort((a, b) => a.id - b.id); return g.length > 0 && <section className="group" key={h}><h2>{t(h)}</h2>{g.map(o => <article className={`card ${o.status === 'placed' ? 'gold' : ''}`} key={o.id}><div className="row"><button className="row grow plain" onClick={() => go(`/order/${o.id}`)}><div className="grow"><h3>{o.customer.name}</h3><small>{[t('Order {n}', { n: o.id }), t('{n} items', { n: o.lines.length }), o.total && rs(o.total)].filter(Boolean).join(' · ')}</small><small>{o.status === 'placed' ? when(o.created_at) : o.address}</small><div className="tg"><span className="tag white">{o.fulfilment === 'pickup' ? t('Pick up') : t('Home delivery')}</span></div></div></button><Call phone={o.customer.phone} /></div>{Do(o)}</article>)}</section>; })}
    {past.length > 0 && <><h2>{t('Past orders')}</h2><div className="rows">{past.map(o => <button className="row" key={o.id} onClick={() => go(`/order/${o.id}`)}><div className="grow"><h3>{o.customer.name}</h3><small>{[t('Order {n}', { n: o.id }), t('{n} items', { n: o.lines.length })].join(' · ')}</small><small>{day(o.created_at)}{o.status === 'done' && ` · ${methodName(o.method)}`}</small><div className="tg"><span className={`tag ${o.status === 'done' ? 'ok' : ''}`}>{t(TELL[o.status])}</span>{o.no_code > 0 && <span className="tag gold">{o.not_received === 1 ? t('Customer: not received') : t('Without code')}</span>}</div></div>{o.total > 0 && <span className="amt">{rs(o.total)}</span>}</button>)}</div></>}
  </State></main>;
}
function Stop({ o, reload, decline, off }) {
  const [ask, set] = useState(false), [why, setWhy] = useState(null), reasons = [decline && o.method === 'khata' && ['Not on khata this time', t('Not on khata this time')], ['Items are finished', t('Items are finished')], ['The shop is closing', t('The shop is closing')], ['Too far to deliver', t('Too far to deliver')], ['', t('Something else')]].filter(Boolean);
  return <><Btn kind="stop" disabled={off} onClick={() => set(true)}>{decline ? t('Decline order') : t('Cancel order')}</Btn>{ask && <Sheet title={decline ? t('Decline this order?') : t('Cancel this order?')} close={() => set(false)}><Form kind="bad" label={decline ? t('Decline order') : t('Yes, cancel it')} onSubmit={async f => { if (why === null) throw new Error('Choose a reason'); await post(o, decline ? 'reject' : 'cancel', { reason: why || f.reason }); set(false); await reload(); go('/orders'); }}>
    <p>{t('The customer will see this reason.')}</p><div className="rows" role="radiogroup" aria-label={t('Reason for the customer')}>{reasons.map(([id, x]) => <label className="row radio" key={x}><input type="radio" name="why" checked={why === id} onChange={() => setWhy(id)} /><i className="dot" /><h3 className="grow">{x}</h3></label>)}</div>{why === '' && <Field label={t('Reason for the customer')} name="reason" maxLength={200} required />}</Form></Sheet>}</>;
}
const Person = ({ o }) => <div className="card"><div className="row"><div className="grow"><h3>{o.customer.name}</h3><small>{o.fulfilment === 'pickup' ? t('Pick up') : t('Home delivery')}</small></div><Call phone={o.customer.phone} /></div>{o.address && <p>{o.address}{o.landmark && <><br />{o.landmark}</>}</p>}{o.note && <p><b>{t('Customer note')}:</b> {o.note}</p>}</div>;
function Details({ o, reload }) {
  const check = () => go(`/order/${o.id}/check`), one = o.status === 'placed' && o.direct && agreed(o), next = { placed: one ? [t(o.method === 'khata' ? 'Yes, accept on khata' : 'Accept order'), async () => { try { await post(o, 'accept'); toast(t('Accepted. Pack it now')); } finally { await reload(); } }] : [t('Check items and prices'), check], quoted: [t('Change bill'), () => go(`/order/${o.id}/check`)], approved: [t('Mark packed'), async () => { try { await post(o, 'pack'); } finally { await reload(); } }], packed: [t('Hand over'), () => go(`/order/${o.id}/hand`)] }[o.status];
  return <><Top back="/orders" title={t('Order {n}', { n: o.id })} sub={o.status === 'placed' ? t('New order') : t(TELL[o.status])} /><main className="main"><Person o={o} />{byCustomer(o) && <div className="card gold"><h3>{t('The customer cancelled this order. Do not give the items.')}</h3></div>}{o.reason && <div className="card"><p>{t(o.reason)}</p></div>}<Lines o={o} pictures={Pack} />{o.method && (['placed', 'approved'].includes(o.status) ? <Pays o={o} /> : <p>{t('Payment')}: <b>{methodName(o.method)}</b></p>)}{o.no_code > 0 && <p><span className="tag gold">{t('Without code')}</span></p>}{o.not_received === 1 && <div className="card gold"><h3>{t('The customer says the items did not arrive')}</h3><p>{t('Please call them. Our team can see this too.')}</p></div>}
    {next && <Btn kind={o.status === 'quoted' ? 'line' : 'main'} onClick={next[1]}>{next[0]}</Btn>}{(one || o.status === 'approved') && <Btn kind="line" onClick={check}>{t('Something is different')}</Btn>}{['placed', 'quoted', 'approved', 'packed'].includes(o.status) && <Stop o={o} reload={reload} decline={o.status === 'placed'} />}</main></>;
}
function Quote({ o, reload }) {
  const [ls, set] = useState(() => { const old = bills.get()[o.id], kept = old?.at === o.updated_at ? old.lines : {}; return o.lines.map(l => ({ ...l, available: !!l.available, text: l.price ? String(l.price / 100) : '', ...kept[l.id] })); }), [tried, setTried] = useState(false);
  const edit = (id, p) => { const next = ls.map(l => l.id === id ? { ...l, ...p } : l); set(next); bills.set(b => Object.fromEntries([...Object.entries(b).filter(([k]) => k !== String(o.id)).slice(-19), [o.id, { at: o.updated_at, lines: Object.fromEntries(next.map(l => [l.id, { available: l.available, finished: l.finished, qty: l.qty, text: l.text }])) }]])); };
  const drop = () => bills.set(({ [o.id]: _, ...b }) => b);
  // Nothing changed on a bill the customer has agreed to: accept it, do not ask them again.
  const same = ls.every((l, i) => l.available && l.qty === o.lines[i].qty && toPaise(l.text) === o.lines[i].price), accept = same && o.status === 'placed' && o.direct && agreed(o);
  const sum = ls.reduce((s, l) => s + (l.available ? (toPaise(l.text) || 0) * l.qty : 0), o.delivery_fee || 0), guess = o.lines.reduce((s, l) => s + (l.asked_price || 0) * l.asked_qty, o.delivery_fee || 0);
  return <><Top back="/orders" title={o.status !== 'placed' ? t('Change bill') : t('Check items and prices')} sub={`${o.customer.name} · ${t('Order {n}', { n: o.id })}`} right={!o.address && !o.note && <Call phone={o.customer.phone} />} /><main className="main has-foot high">
    {(o.address || o.note) && <Person o={o} />}<div className="rows">{ls.map(l => <div className="check" key={l.id}><div className="row"><Pack p={{ ...l, category_id: null }} /><div className="grow"><h3 className={l.available ? '' : 'strike'}>{nameOf(l)}</h3><small>{sizeOf(l) || t('Typed by the customer')}</small></div><Switch tall name={nameOf(l)} on={l.available} set={v => edit(l.id, { available: v, finished: !v })} label={v => v ? t('Available') : t('Finished')} /></div>
      {l.available && <div className="row"><Stepper min={1} qty={l.qty} set={v => edit(l.id, { qty: v })} /><div className="grow each"><label htmlFor={`price-${l.id}`}>{t('Price each')}</label><div className="money"><b>₹</b><input id={`price-${l.id}`} inputMode="decimal" autoComplete="off" aria-invalid={tried && !(toPaise(l.text) > 0)} aria-label={`${t('Price each')}: ${nameOf(l)}`} value={l.text} {...replaces} onChange={e => edit(l.id, { text: e.target.value })} /></div></div></div>}
      {l.available && toPaise(l.text) > 0 && <p className="row sumline"><span className="grow">{l.qty} × {rs(toPaise(l.text))}</span><b className="amt">{rs(toPaise(l.text) * l.qty)}</b></p>}
      {!l.available && l.product_id && l.finished !== undefined && <Switch on={l.finished} set={v => edit(l.id, { finished: v })} label={t('Mark finished in my shop too')} />}</div>)}</div>
    <div className="card live"><div className="row"><div className="grow"><h3>{t('New total')}</h3><small>{t("Customer's estimate: {p}", { p: rs(guess) })}</small>{o.delivery_fee > 0 && <small>{t('With {p} delivery charge', { p: rs(o.delivery_fee) })}</small>}</div><span className="amt total">{rs(sum)}</span></div></div></main>
    <div className="foot"><Btn onClick={async () => { const bad = ls.find(l => l.available && !(toPaise(l.text) > 0)); if (bad) { setTried(true); document.getElementById(`price-${bad.id}`).focus(); throw new Error('Fill in the price of every item'); } if (accept) { await post(o, 'accept', { checked: true }); drop(); toast(t('Accepted. Pack it now')); await reload(); return go('/'); } await post(o, 'quote', { lines: ls.map(l => ({ id: l.id, available: l.available, finished: !l.available && !!l.finished, qty: l.qty, price: l.available ? toPaise(l.text) : 0 })) }); drop(); toast(t('Bill sent')); await reload(); go('/orders'); }} disabled={same && o.status === 'approved'}>{accept ? t('Accept order') : same && o.status === 'approved' ? t('Nothing has changed') : t('Send bill to customer')}</Btn><Stop o={o} reload={reload} decline={o.status === 'placed'} /></div></>;
}
function Hand({ o, khata, reload }) {
  const [method, set] = useState(o.method === 'khata' && !o.khata_ok ? null : o.method), [ask, setAsk] = useState(false), due = khata?.due || 0;
  const finish = async code => { if (!method) throw new Error('Choose how they paid'); await post(o, 'handover', { ...code, method }); toast(t('Order completed')); reload(); go('/orders'); };
  return <><Top back="/orders" title={t('Handed over?')} sub={`${o.customer.name} · ${t('Order {n}', { n: o.id })}`} right={<Call phone={o.customer.phone} />} /><main className="main"><div className="cen"><small>{t('Total bill')}</small><p className="bigsum">{rs(o.total)}</p></div>
    <Form label={t('Complete order')} onSubmit={f => finish({ code: f.code.trim() })}><Field label={t("Enter the customer's 4-digit code")} name="code" inputMode="numeric" maxLength={4} required className="code" />
      <fieldset><legend>{t('How did they pay?')}</legend><Choice name={t('How did they pay?')} value={method} set={set} options={[{ id: 'cash', Icon: Banknote, label: t('Cash') }, { id: 'upi', Icon: Smartphone, label: t('UPI') }, { id: 'khata', Icon: NotebookText, label: t('Khata'), off: !o.khata_ok, sub: !o.khata_ok && t('Not allowed for this bill') }]} /></fieldset>
      <div className="card"><div className="row"><i className="ic o">{method === 'khata' ? <NotebookText /> : <Banknote />}</i><p className="grow">{method === 'khata' ? t("{x}'s due will go from {a} to {b}.", { x: o.customer.name, a: rs(due), b: rs(due + o.total) }) : t('Take the money first, then complete the order.')}</p></div></div></Form>
    <Btn kind="text" onClick={() => { if (!method) throw new Error('Choose how they paid'); setAsk(true); }}>{t('Customer does not have the code?')}</Btn>
    {ask && <Sheet title={t('Complete without the code?')} close={() => setAsk(false)}><p>{t('Do this only after giving the items to {x}. They will see that no code was used.', { x: o.customer.name })}</p><p>{t('Payment')}: <b>{rs(o.total)} · {methodName(method)}</b></p><Btn onClick={() => finish({ noCode: true })}>{t('Items given, complete it')}</Btn><Btn kind="line" onClick={() => setAsk(false)}>{t('Not now')}</Btn></Sheet>}</main></>;
}

// ---- S11, S12, S13: khata ----
function Khata({ live }) {
  const [q, setQ] = useState(''), ks = live.data || [], asks = ks.filter(k => k.status === 'requested'), owe = ks.filter(k => k.due > 0), s = q.trim().toLowerCase();
  const list = ks.filter(k => k.status !== 'requested' && (!s || matches(prepare(`${k.name} ${k.phone}`), words(s)))).sort((a, b) => !!b.open - !!a.open || b.due - a.due);
  return <><Top back="/" title={t('Udhar khata')} /><main className="main"><State live={live}><div className="sum o"><small>{t('Total to collect')}</small><b>{rs(total(ks))}</b><p>{t('Customers who owe: {n}', { n: owe.length })}</p></div>
    {asks.map(k => <div className="card gold" key={k.customer_id}><div className="row"><div className="grow"><h3>{k.name || k.phone}</h3><small>{t('Wants a khata')}</small></div><Btn kind="small" aria-label={`${t('View')}: ${k.name}`} onClick={() => go(`/khata/${k.customer_id}`)}>{t('View')}</Btn></div></div>)}
    <Btn onClick={() => go('/khata/new')}><Plus size={20} />{t('Add customer')}</Btn>
    {list.length + (s ? 1 : 0) > 0 ? <><SearchBox q={q} set={setQ} label={t('Search customers')} />{!list.length ? <p className="quiet">{t('Nothing found')}</p> : <div className="rows">{list.map(k => <button className="row" key={k.customer_id} onClick={() => go(`/khata/${k.customer_id}`)}><i className="ic"><User /></i><div className="grow"><h3>{k.name || k.phone}</h3><small>{k.status === 'stopped' ? t('Khata stopped') : t('Limit {p}', { p: rs(k.credit_limit) })}</small>{k.open > 0 && <span className="tag gold">{t('Entry reported')}</span>}</div><span className={`amt ${k.due > 0 ? 'owed' : 'paid'}`}>{rs(Math.abs(k.due))}{k.due < 0 && <small>{t('Advance')}</small>}</span></button>)}</div>}</> : !asks.length && <Note Icon={NotebookText} text={t('No khata customers yet.')} />}
  </State></main></>;
}
function LimitField({ start }) {
  const [v, set] = useState(start ? String(start / 100) : '');
  return <><Money label={t('How much credit will you give?')} name="limit" required className="xl" value={v} onChange={e => set(e.target.value)} /><div className="pills wrap">{['500', '1000', '2000', '3000'].map(x => <button type="button" key={x} aria-pressed={v === x} onClick={() => set(x)}>{rs(x * 100)}</button>)}</div><small>{t('Udhar cannot go above this. You can change it later.')}</small></>;
}
function Limit({ k, reload }) {
  const fresh = k.status === 'requested', back = fresh ? '/khata' : `/khata/${k.customer_id}`;
  return <><Top back={back} title={fresh ? t('Open khata') : t('Khata limit')} sub={k.name} right={<Call phone={k.phone} />} /><main className="main"><Form label={fresh ? t('Open khata') : k.status === 'stopped' ? t('Restart khata') : t('Save')} onSubmit={async f => { await api('PUT', `/my/khata/${k.customer_id}`, { status: 'approved', limit: rupees(f.limit) }); await reload(); go(`/khata/${k.customer_id}`); }}><LimitField start={k.credit_limit} /></Form>
    {k.status === 'approved' ? <Sure label={t('Stop khata')} title={t('Stop this khata?')} yes={t('Yes, stop it')} note={t('What is due stays. New udhar cannot be added.')} go={async () => { await api('PUT', `/my/khata/${k.customer_id}`, { status: 'stopped' }); await reload(); go(back); }} /> : <Btn kind="text" onClick={() => go(back)}>{t('Not now')}</Btn>}</main></>;
}
const AddCustomer = ({ reload }) => <><Top back="/khata" title={t('Add customer')} /><main className="main"><Form label={t('Open khata')} onSubmit={async f => { await api('POST', '/my/khata', { ...f, limit: rupees(f.limit) }); await reload(); go('/khata'); }}><Field label={t('Customer name')} name="name" maxLength={60} required /><Field label={t('Phone number')} name="phone" type="tel" inputMode="numeric" maxLength={14} required /><LimitField /></Form></main></>;
function OpenKhata({ id, list }) {
  const live = useLive(`/my/khata/${id}`, 60000);
  return <State live={live}>{live.data && <OneKhata k={live.data} reload={() => Promise.all([live.reload(), list.reload()])} />}</State>;
}
function OneKhata({ k, reload }) {
  const [form, set] = useState(null), [undo, setUndo] = useState(null), path = `/my/khata/${k.customer_id}`;
  // One key per entry being written. It is kept after a failed save until the list shows what was really saved, so a second try is not a second udhar.
  const draft = useRef(null), start = kind => { if (draft.current?.n !== k.entries.length) draft.current = { key: newKey(), n: k.entries.length }; set(kind); };
  const done = async p => { try { await p; } catch (e) { reload(); throw e; } draft.current = null; set(null); setUndo(null); await reload(); };
  const settle = (e, reverse, amount) => done(api('POST', `/my/khata/entries/${e.id}/resolve`, { reverse, amount }));
  return <><Top back="/khata" title={k.name || k.phone} sub={k.phone} right={<Call phone={k.phone} />} /><main className="main">
    <div className="sum o"><small>{k.due < 0 ? t('Advance') : t('Due')}</small><b>{rs(Math.abs(k.due))}</b><p>{k.status === 'stopped' ? t('Khata stopped') : t('Limit {p}', { p: rs(k.credit_limit) })}</p></div>
    <div className="two"><Btn kind="line" disabled={k.status === 'stopped'} onClick={() => start('udhar')}>{t('Add udhar')}</Btn><Btn kind="got" disabled={k.due <= 0} onClick={() => start('payment')}>{t('Got payment')}</Btn></div>
    <div className="rows">{!k.entries.length && <p>{t('No entries yet.')}</p>}{k.entries.map(e => <Entry key={e.id} e={e}>{e.flag === 'open' && !e.reversed ? <div className="two"><Btn kind="line" onClick={() => settle(e, false)}>{t('Entry is right')}</Btn><Btn onClick={() => setUndo(e)}>{t('Correct it')}</Btn></div> : !e.reversed && e.kind !== 'reversal' && <button className="link" onClick={() => setUndo(e)}>{t('Correct it')}</button>}</Entry>)}</div>
    <Btn kind="line" onClick={() => go(`/khata/${k.customer_id}/limit`)}>{t('Change limit or stop khata')}</Btn>
    {form && <Sheet title={form === 'udhar' ? t('Add udhar') : t('Got payment')} close={() => set(null)}><Form label={t('Save')} onSubmit={f => done(api('POST', `${path}/entries`, { kind: form, amount: rupees(f.amount), note: f.note, key: draft.current.key }))}><Money label={t('Amount')} name="amount" required autoFocus className="xl" /><Field label={t('Note (optional)')} name="note" maxLength={100} /></Form></Sheet>}
    {undo && <Sheet title={t('Correct this entry')} close={() => setUndo(null)}><Entry e={undo} /><Form label={t('Save the right amount')} onSubmit={f => settle(undo, true, rupees(f.amount))}><Money label={t('What is the right amount?')} name="amount" required className="xl" defaultValue={undo.amount / 100} /></Form><small>{t('You and the customer will both see the old and the new entry.')}</small><Btn kind="stop" onClick={() => settle(undo, true)}>{t('This entry should not be here. Remove it')}</Btn></Sheet>}</main></>;
}

// ---- My shop ----
function MyShop({ alerts: [on, look] }) {
  const me = useContext(Me), { shop } = me, [pw, setPw] = useState(false), ok = shop.status === 'approved', Row = ({ on, children }) => <div className="row"><i className={`tick ${on ? 'on' : ''}`}>{on ? <Check size={16} /> : null}</i><span className="grow">{children}</span></div>;
  return <main className="main page"><h1>{t('My shop')}</h1><div className="card"><div className="row"><div className="grow"><h2>{shopName(shop)}</h2><p className="where">{landmarkOf(shop)}, {place(me)}</p></div>{ok && <ShieldCheck className="yes" size={28} />}</div><small className="row"><Clock size={16} />{hoursOf(shop)}</small>
      <div className="two"><Btn kind="line" onClick={() => go('/shop/edit')}><Pencil size={18} />{t('Edit')}</Btn><Btn kind="line" disabled={!ok} onClick={() => go('/shop/preview')}><Eye size={18} />{t('See as customer')}</Btn></div></div>
    <div className="card"><h3>{t('Shop check')}</h3><Row on={ok}>{ok ? t('Checked by our team') : t('Waiting for our team to approve')}</Row><Row on={shop.has_location}>{shop.has_location ? t('Shop location is saved') : t('Shop location is not saved')}</Row>
      <small>{t('Do this standing at your shop. Customers nearby will see it first.')}</small><Btn kind="line" onClick={async () => { await api('PUT', '/my/shop/location', await locate()); await me.reload(); toast(t('Location saved')); }}><MapPin size={20} />{shop.has_location ? t('Update location') : t('Save this location')}</Btn></div>
    {ok && <Btn onClick={() => shareShop(me)}><Share2 size={20} />{t('Share your shop on WhatsApp')}</Btn>}
    <div className="card"><h3>{t('Order alerts')}</h3>{!canAlert ? <small>{t('This browser cannot show alerts. Keep the app open to hear new orders.')}</small> : <><small>{on ? t('On for this phone. If a test alert does not come, turn off battery saving for your browser.') : t('Your phone will show an alert for each new order.')}</small>{on ? <><Btn kind="line" onClick={async () => { await api('POST', '/my/alerts/test'); toast(t('Lock the phone now. A test alert comes in a few seconds')); }}>{t('Send a test alert')}</Btn><Btn kind="text" onClick={async () => { await alertsOff(); await look(); }}>{t('Turn off alerts')}</Btn></> : <Btn kind="line" onClick={turnOn(look)}>{t('Turn on alerts')}</Btn>}</>}</div>
    <Btn kind="line" onClick={() => setPw(true)}><KeyRound size={18} />{t('Change password')}</Btn>{pw && <Sheet title={t('Change password')} close={() => setPw(false)}><PasswordForm done={() => { setPw(false); toast(t('Password changed')); }} /></Sheet>}
    <div className="card"><h3>{t('Language')}</h3><LangPick /></div><Btn kind="buy" onClick={() => { go('/'); role.set('buy'); }}><ShoppingBag size={20} />{t('Switch to customer')}</Btn><Sure label={t('Log out')} title={t('Log out?')} yes={t('Yes, log out')} note={count(basket.get()) > 0 && t('The items in your basket will be removed.')} go={signOut} /></main>;
}
function Edit() {
  const me = useContext(Me);
  return <><Top back="/shop" title={t('Shop details')} /><main className="main"><Form label={t('Save')} onSubmit={async f => { await api('PUT', '/my/shop', shaped(f)); await me.reload(); toast(t('Saved')); go('/shop'); }}><About v={me.shop} /><Where v={me.shop} /></Form></main></>;
}
const Preview = () => { const { shop } = useContext(Me); return <div className="buyer"><Storefront id={shop.id} preview /></div>; };
