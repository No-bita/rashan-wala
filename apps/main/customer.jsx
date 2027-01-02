import { matches, prepare, words } from '../../shared/search.js';
import { useContext, useEffect, useRef, useState } from 'react';
import { Banknote, Check, ChevronRight, CircleCheck, ClipboardList, Clock, Globe, House, LocateFixed, LogOut, MapPin, NotebookText, Plus, ReceiptText, ShoppingBasket, Smartphone, Store, UserRound, X } from 'lucide-react';
import { Btn, Field, Form, hush, LangPick, Note, Pack, Sheet, State, Stepper, Sure, day, far, hoursOf, landmarkOf, locate, mapsLink, methodName, nameOf, placeName, pop, rs, shopName, sizeOf, t, toast, useAlert, usePop, when } from '../../shared/core.jsx';
import { Me, STATUS, address, api, basket, clearBasket, count, editBasket, go, role, setQty, signOut, spot, token, useLive, useRoute } from './session.js';
import { useBack } from '../../shared/back.js';
import { nearest } from '../../shared/near.js';
import { Localities, SignUp } from './signup.jsx';
import { Login, before, depth } from './login.jsx';
import { Cats, Choice, Hero, Lines, charge, SearchBox, Tabs, Top, finder } from './parts.jsx';
import { Entry } from './khata.jsx';
import { Invite } from './invite.jsx';

const OVER = ['done', 'cancelled', 'rejected'];
// Open is the normal state, so only a closed shop gets a tag.
const ClosedTag = ({ s }) => s.is_open ? null : <span className="tag">{t('Closed now')}</span>;

export function Customer() {
  const route = useRoute(), guest = !token.use(), [waiting, setWaiting] = useState(false);
  // Every 8 seconds only while an order is on its way. Otherwise nothing changes except by the customer's own taps.
  const orders = useLive(guest ? null : '/orders', waiting ? 8000 : 600_000, !waiting), busy = !!orders.data?.some(o => !OVER.includes(o.status));
  useEffect(() => setWaiting(busy), [busy]);
  useAlert(orders.data?.filter(o => o.status === 'quoted').map(o => `${o.id}-${o.updated_at}`), t('Check the final bill'));
  useAlert(orders.data?.filter(o => o.no_code).map(o => o.id), n => t('Order {n}: the shop finished it without your code', { n }));
  const [, page, id, extra] = route.split('/');
  const active = orders.data?.filter(o => !OVER.includes(o.status)).length;
  const tab = { khata: '/khata', orders: '/orders', order: '/orders', me: '/me' }[page] || '/';
  const full = ['shop', 'basket', 'checkout', 'place'].includes(page);
  return <div className={`app ${full ? 'full' : ''}`}>
    {page === 'shop' ? <Storefront key={id} id={id} find={extra} /> : page === 'basket' ? <Basket /> : page === 'checkout' ? <Checkout reload={orders.reload} /> : page === 'place' ? <Place /> :
      guest && ['orders', 'order', 'khata', 'me'].includes(page) ? <SignUpTab page={page} /> : page === 'orders' ? <Orders live={orders} /> : page === 'order' ? <Order key={id} id={id} reloadAll={orders.reload} /> : page === 'khata' ? <Khata /> : page === 'me' ? <Profile /> : <Home />}
    {!full && <Tabs at={tab} items={[['/', House, 'Home'], ['/khata', NotebookText, 'Khata'], ['/orders', ClipboardList, 'Orders', active], ['/me', UserRound, 'Profile']]} />}
  </div>;
}

function SignUpTab({ page }) {
  const [at, set] = useState({ step: 'number' }), first = at.step === 'number';
  useBack(depth(at), () => set(before(at)));
  return <main className="main page"><h1>{page === 'khata' ? t('My khata') : page === 'me' ? t('Profile') : t('Orders')}</h1>
    <Login side="buy" at={at} set={set} intro={<Hero title={t('Enter your phone number')} text={page === 'khata' ? t('Then your khata shows here.') : page === 'me' ? t('The shop uses this to know whose order it is.') : t('Then your orders show here.')} />} />
    {page === 'me' && first && <><h2>{t('Language')}</h2><LangPick /></>}</main>;
}

// Locality is one tap. The phone's current position is optional.
function Place() {
  const me = useContext(Me), guest = !token.use(), [pick, set] = useState(me.user.locality), saved = me.user.located_at, here = useRef(true);
  // They may have chosen an area and left while the phone was still looking.
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  return <><Top back="/" title={t('Where are you now?')} /><main className="main has-foot">
    <div className="card mint"><div className="row"><i className="ic"><LocateFixed /></i><div className="grow"><h3>{saved ? t('Location saved') : t('See the nearest shops first')}</h3><small>{saved ? when(saved) : t('This is optional.')}</small></div></div>
      <Btn kind={saved ? 'line' : 'main'} onClick={async () => { const p = await locate(); if (!here.current) return; if (guest) spot.set(s => ({ ...s, ...p, located_at: Date.now() })); else { await api('PUT', '/me/location', p); await me.reload(); } toast(t('Location saved')); go('/'); }}>{saved ? t('Update my location') : t('Use my current location')}</Btn>
      <small>{t('Shopkeepers cannot see your exact location. When our delivery app starts, only your delivery person will.')}</small>
      {saved && <Btn kind="stop" onClick={async () => { if (guest) spot.set(({ locality }) => ({ locality })); else { await api('DELETE', '/me/location'); await me.reload(); } toast(t('Location deleted')); }}>{t('Delete my location')}</Btn>}</div>
    <h2>{t('Choose your locality')}</h2>
    <Localities pick={pick} set={set} />
  </main><div className="foot"><Btn disabled={!pick && !saved} onClick={async () => { if (!pick) return go('/'); if (guest) spot.set(s => ({ ...s, locality: pick })); else { await api('PATCH', '/me', { locality: pick }); await me.reload(); } go('/'); }}>{t('Continue')}</Btn></div></>;
}

function Home() {
  const me = useContext(Me), b = basket.use(), shops = useLive('/shops', 60000, true), [q, setQ] = useState(''), [found, setFound] = useState(null), s = q.trim();
  useEffect(() => { shops.reload(); }, [me.user.located_at, me.user.locality]);
  useEffect(() => { setFound(null); if (!s) return; let on = true; const i = setTimeout(() => api('GET', `/find?q=${encodeURIComponent(s.slice(0, 60))}`).then(d => on && setFound(d), e => on && setFound({ error: e.message })), 500); return () => { on = false; clearTimeout(i); }; }, [s]);
  const guest = !token.use(), home = me.localities.find(l => l.id === me.user.locality), at = me.user.located_at, list = shops.data || [];
  const all = guest ? nearest(list.map(x => ({ ...x, same: x.locality === home?.name_en })), me.user) : list, match = all.filter(x => !s || matches(prepare(`${x.name} ${x.name_hi} ${x.locality} ${x.locality_hi}`), words(s)));
  // Nothing found: the way on is to open a shop, so the shops stay in reach under the message.
  const none = s && found?.length === 0 && !match.length, shown = none ? all : match;
  return <><header className="top home"><button className="row" onClick={() => go('/place')}><i className="sq"><MapPin /></i><div className="grow"><small>{t('Rashan-Wala')}</small><h3>{home ? nameOf(home) : at ? t('Your current location') : t('Choose your locality')}</h3></div>{home || at ? <span className="link">{t('Change')}</span> : <ChevronRight />}</button><SearchBox q={q} set={setQ} label={t('Search shop or item')} /></header>
    <main className={`main ${count(b) ? 'has-dock' : ''}`}><State live={shops}>
      {s && found?.length > 0 && <><h2>{t('Items')}</h2><div className="rows">{found.map(p => <button className="row" key={`${p.shop_id}-${p.id}`} onClick={() => go(`/shop/${p.shop_id}/${encodeURIComponent(nameOf(p))}`)}><Pack p={p} /><div className="grow"><h3>{nameOf(p)}</h3><small>{sizeOf(p)} · {shopName({ name: p.name, name_hi: p.shop_hi })}</small></div><span className="amt">{rs(p.price)}</span></button>)}</div></>}
      {s && !found && <p className="quiet late" role="status">{t('Searching…')}</p>}{found?.error && <p className="offline">{t(found.error)}</p>}
      {none && <p className="quiet">{t('Nothing found. Open a shop and type what you need in the basket.')}</p>}
      {(!s || shown.length > 0) && <h2>{s && !none || !home && !at || shown[0]?.distance > 50_000 ? t('Shops') : t('Shops near you')}</h2>}
      {!s && !shown.length && <Note Icon={Store} text={t('No shops here yet.')} />}
      {shown.map(x => <button className="card shop" key={x.id} onClick={() => go(`/shop/${x.id}`)}><i className={`ic lg ${x.is_open ? '' : 'off'}`}><Store size={30} /></i><div className="grow"><h3>{shopName(x)}</h3><p className="where">{placeName(x)}</p><small>{x.distance !== null && `${far(x.distance)} · `}{x.delivers ? t('Delivers home') : t('Pick up only')}</small>{!x.is_open && <div className="tg"><ClosedTag s={x} /></div>}</div><ChevronRight /></button>)}
      {!s && !me.shop && <Btn kind="text" onClick={() => role.set('shop')}><Store size={20} />{t('Do you have a shop?')}</Btn>}
    </State></main>
    {count(b) > 0 && <div className="dock"><Btn onClick={() => go('/basket')}><ShoppingBasket size={22} />{t('View basket: {n} items', { n: count(b) })}</Btn></div>}</>;
}

export function Storefront({ id, find, preview }) {
  const live = useLive(`/shops/${id}`, 60000, true), b = basket.use(), [q, setQ] = useState(() => { try { return decodeURIComponent(find || ''); } catch { return ''; } }), [cat, setCat] = useState(''), [swap, setSwap] = useState(null);
  const { shop, items = [] } = live.data || {}, here = b.shop?.id === shop?.id, lines = here ? b.lines : {}, stock = items.filter(i => i.in_stock);
  const total = stock.reduce((s, i) => s + (lines[i.id] || 0) * i.price, 0), n = here ? count(b) : 0, list = items.filter(finder(q.trim(), cat));
  const bar = usePop(b.shop?.id === Number(id) ? Object.values(b.lines).reduce((s, v) => s + v, 0) : 0);
  const add = i => b.shop && !here ? setSwap(i) : setQty(shop, i.id, 1);
  return <><Top back={preview ? '/shop' : '/'} title={shop ? shopName(shop) : b.shop?.id === Number(id) ? shopName(b.shop) : ''} sub={shop && `${landmarkOf(shop)}, ${placeName(shop)}`} />
    <main className="main has-foot"><State live={live}>{shop && <>
      {preview && <p className="card gold">{t('This is how customers see your shop.')}</p>}<div className="tg"><ClosedTag s={shop} /><span className="tag white"><Clock size={15} />{hoursOf(shop)}</span><span className="tag white">{!shop.delivers ? t('Pick up only') : shop.delivery_fee > 0 ? t('Home delivery {p}', { p: rs(shop.delivery_fee) }) : t('Delivers home')}</span></div>
      <SearchBox q={q} set={setQ} label={t('Search in this shop')} /><Cats cat={cat} set={setCat} only={new Set(items.map(i => i.category_id))} />
      {!items.length ? <p className="quiet">{t('This shop has not added items yet.')}</p> : !list.length ? <><p className="quiet">{t('Not found here. Type it in the basket and the shop will check.')}</p>{n > 0 && <Btn kind="line" onClick={() => go('/basket')}>{t('Type what you need')}</Btn>}</> :
        <div className="rows">{list.map(p => <div className="row" key={p.id}><Pack p={p} /><div className="grow"><h3>{nameOf(p)}</h3><small>{sizeOf(p)}</small><span className="amt">{rs(p.price)}</span></div>{!p.in_stock ? <span className="tag">{t('Finished')}</span> : preview ? null : lines[p.id] ? <Stepper qty={lines[p.id]} set={v => setQty(shop, p.id, v)} /> : <Btn kind="small" aria-label={`${t('Add')}: ${nameOf(p)} ${sizeOf(p)}`} onClick={() => add(p)}><Plus size={18} />{t('Add')}</Btn>}</div>)}</div>}
    </>}</State></main>
    {shop && !preview && <div className="foot bar">{n > 0 && <div ref={bar}><small>{t('{n} items', { n })}</small><b>{rs(total)}</b></div>}<Btn disabled={!shop.is_open} kind={n ? 'main' : 'line'} onClick={() => { go(n ? '/basket' : `/basket/${shop.id}`); }}>{!shop.is_open ? t('Closed now') : n ? <><ShoppingBasket size={22} />{t('View basket')}</> : t('Type what you need')}</Btn></div>}
    {swap && <Sheet title={t('Start a new basket?')} close={() => setSwap(null)}><p>{t('Your basket has items from {shop}. One order goes to one shop.', { shop: shopName(b.shop) })} <b>{t('The items in the old basket will be removed.')}</b></p><Btn onClick={() => { setQty(shop, swap.id, 1); setSwap(null); }}>{t('Start a new basket')}</Btn><Btn kind="line" onClick={() => setSwap(null)}>{t('Keep the old basket')}</Btn></Sheet>}</>;
}

// A basket line is only charged if the shop still has it.
const useBasketShop = id => { const live = useLive(`/shops/${id}`, 60000, true), b = basket.use(), items = new Map((live.data?.items || []).map(i => [i.id, i])); const lines = Object.entries(b.lines).map(([k, qty]) => ({ p: items.get(Number(k)), id: Number(k), qty })); const have = lines.filter(l => l.p?.in_stock); return { live, b, shop: live.data?.shop, lines, have, total: have.reduce((s, l) => s + l.p.price * l.qty, 0) }; };

// The rows of a basket, on the basket page and at checkout.
const Things = ({ shop, lines, extras }) => <>{lines.map(l => l.p?.in_stock ? <div className="row" key={l.id}><Pack p={l.p} /><div className="grow"><h3>{nameOf(l.p)}</h3><small>{sizeOf(l.p)}</small></div><div className="qty"><Stepper qty={l.qty} set={v => setQty(shop, l.id, v)} /><span className="amt">{rs(l.p.price * l.qty)}</span></div></div>
  : <div className="row" key={l.id}><div className="grow"><h3 className="strike">{l.p ? nameOf(l.p) : t('This item')}</h3><b className="was">{t('Finished. It will not be ordered.')}</b></div><button className="icon" aria-label={t('Remove')} onClick={() => setQty(shop, l.id, 0)}><X /></button></div>)}
  {extras.map((x, i) => <div className="row" key={`x${i}`}><Pack p={{}} /><div className="grow"><h3>{x}</h3><small>{t('The shop will tell you the price')}</small></div><button className="icon" aria-label={`${t('Remove')} ${x}`} onClick={() => editBasket(v => ({ ...v, extras: v.extras.filter((_, j) => j !== i) }))}><X /></button></div>)}</>;

function Basket() {
  const forShop = Number(useRoute().split('/')[2]) || null, { shop: kept } = basket.use(), id = forShop || kept?.id;
  // Nothing left in it: back leads to the shops.
  useEffect(() => { if (!id) go('/basket', ['/']); }, [id]);
  if (!id) return <><Top back="/" title={t('Your basket')} /><main className="main"><Note Icon={ShoppingBasket} text={t('Your basket is empty.')}><Btn onClick={() => go('/')}>{t('See shops')}</Btn></Note></main></>;
  return <BasketOf key={id} id={id} />;
}
function BasketOf({ id }) {
  const { live, b, shop, lines, have, total } = useBasketShop(id), other = b.shop && shop && b.shop.id !== shop.id, mine = other ? [] : lines, extras = other ? [] : b.extras;
  return <><Top back={`/shop/${id}`} title={t('Your basket')} sub={shop && shopName(shop)} /><main className="main has-foot"><State live={live}>{shop && <>
    {other && <p className="card gold">{t('Your basket has items from {shop}. Adding here starts a new one.', { shop: shopName(b.shop) })}</p>}
    {(mine.length > 0 || extras.length > 0) && <div className="rows"><Things shop={shop} lines={mine} extras={extras} />
      <div className="row"><h3 className="grow">{extras.length ? t('Estimated total') : t('Price of items')}</h3><span className="amt total">{rs(total)}</span></div></div>}
    <h2>{t('Anything else?')}</h2>
    <form className="row" onSubmit={e => { e.preventDefault(); const v = e.target.x.value.trim(); if (!v) return; if (extras.length >= 20) return toast(t('You can type up to 20 items'), 'bad'); editBasket(o => ({ shop: { id: shop.id, name: shop.name, name_hi: shop.name_hi }, lines: other ? {} : o.lines, extras: [...extras, v] })); e.target.reset(); }}><div className="grow"><input name="x" maxLength={80} aria-label={t('Type it here, like 6 lemons')} placeholder={t('Type it here, like 6 lemons')} /></div><button className="btn small">{t('Add')}</button></form>
    <small>{t('The shop will tell you the price.')}</small>
  </>}</State></main>{shop && <div className="foot"><Btn disabled={!shop.is_open || (!(have.length && !other) && !extras.length)} onClick={() => go('/checkout')}>{shop.is_open ? t('Continue') : t('Closed now')}</Btn></div>}</>;
}

const Pay = ({ value, set, khata: k, total }) => <><Choice name={t('How will you pay?')} value={value} set={set} options={[{ id: 'cash', Icon: Banknote, label: t('Cash') }, { id: 'upi', Icon: Smartphone, label: t('UPI') }, k?.status === 'approved' && { id: 'khata', Icon: NotebookText, label: t('Khata'), sub: k.left < total ? t('Over the limit. {p} left', { p: rs(k.left) }) : t('{p} left', { p: rs(k.left) }), off: k.left < total }]} />{value !== 'khata' && <small>{t('Pay the shop directly when you get your items.')}</small>}</>;
function Checkout({ reload }) { const b = basket.use(); return b.shop ? <Send id={b.shop.id} reload={reload} /> : <Basket />; }
const CHANGED = 'Prices or items changed. Check the total again';
function Send({ id, reload }) {
  const { live, b, shop, lines, have, total: goods } = useBasketShop(id), things = [...have.map(l => l.p), ...b.extras.map(() => ({}))], home = address.use(), [how, setHow] = useState(null), [paid, setPaid] = useState(null), [note, setNote] = useState(''), [asking, setAsking] = useState(false), [missed, setMissed] = useState(false), pay = useRef(), at = useRef(), street = useRef(), typed = useRef({}).current;
  useBack(asking, () => setAsking(false));
  // What was used last time is kept on this phone and shown in one line at the bottom. `way` is saved only when an order is sent.
  const [openWay, setOpenWay] = useState(() => !home.way || home.way === 'delivery' && !home.address.trim()), [openPay, setOpenPay] = useState(() => !home.method);
  const way = shop?.delivers ? how || home.way || 'delivery' : 'pickup', fee = way === 'delivery' ? shop?.delivery_fee ?? null : null, total = goods + (fee || 0), count = have.length + b.extras.length;
  // Only listed items: the price is known, so the customer agrees to it here and is asked again only if the shop changes something.
  const direct = have.length > 0 && !b.extras.length, khata = live.data?.khata, want = paid || home.method, method = want === 'khata' && !(khata?.status === 'approved' && khata.left >= total) ? null : want || null;
  const showWay = openWay || way !== home.way, showPay = openPay || !method, guest = !token.get(), sendIt = direct ? t('Send order of {p}', { p: rs(total) }) : t('Send order to shop');
  const send = async () => {
    const r = await api('POST', '/orders', { ...(direct && { method, total }), key: b.key, shopId: shop.id, lines: have.map(l => ({ productId: l.id, qty: l.qty })), extras: b.extras, askMissing: true, fulfilment: way, address: home.address, landmark: home.landmark, note }).catch(async e => {
      // Back to where the new total and the payment are shown. The warning would close together with the sign-up page, so it is said here.
      if (e.message === CHANGED) { await live.reload(); if (asking) { setAsking(false); toast(t(CHANGED), 'bad'); } } throw e; });
    address.set(a => ({ ...a, way, ...(direct && { method }) }));
    hush(); go(`/order/${r.id}`, ['/']); clearBasket(); reload();
  };
  const show = ref => setTimeout(() => ref.current?.scrollIntoView({ block: 'center' }), 0);
  const next = () => {
    if (way === 'delivery' && !home.address.trim()) { setMissed(true); setOpenWay(true); setTimeout(() => street.current?.focus(), 0); throw new Error('Enter your delivery address'); }
    if (direct && !method) { show(pay); pop(pay.current, 0.97); throw new Error('Choose how you will pay'); }
    if (!guest) return send();
    hush(); setAsking(true); scrollTo(0, 0);
  };
  if (asking) return <><Top back={() => setAsking(false)} title={t('Your name and phone number')} sub={shop && shopName(shop)} /><main className="main has-foot">
    <div className="card mint"><div className="row"><div className="grow"><h3>{t('Your order')}</h3><small>{t('{n} items', { n: count })} · {way === 'delivery' ? t('Home delivery') : t('Pick up')}</small></div>{goods > 0 ? <span className="amt total">{rs(total)}<small>{direct && method ? methodName(method) : t('Estimated total')}</small></span> : <small>{t('Price from shop')}</small>}</div>
      <div className="packs" aria-hidden="true">{things.slice(0, things.length > 5 ? 4 : 5).map((p, i) => <Pack key={i} p={p} />)}{things.length > 5 && <b>+{things.length - 4}</b>}</div></div>
    <SignUp dock typed={typed} label={sendIt} then={send} /></main></>;
  const both = !showWay + (direct && !showPay);
  return <><Top back="/basket" title={t('Check and send order')} sub={shop && shopName(shop)} /><main className={`main has-foot pay-${both}`}><State live={live}>{shop && <>
    <section className="rows"><div className="row"><h2 className="grow">{t('Your items')}</h2><small>{t('{n} items', { n: count })}</small></div><Things shop={shop} lines={lines} extras={b.extras} /><button className="link" onClick={() => go(`/shop/${id}`)}><Plus size={18} />{t('Add more items')}</button></section>
    {showWay && <section className="card" ref={at}><h2>{t('How will you get it?')}</h2><Choice name={t('How will you get it?')} value={way} set={v => { setHow(v); setOpenWay(true); }} options={[{ id: 'delivery', Icon: House, label: t('Bring it home'), sub: !shop.delivers && t('This shop does not deliver'), off: !shop.delivers }, { id: 'pickup', Icon: Store, label: t('Pick up') }]} /></section>}
    {showWay && way === 'delivery' && <section className="card"><h2>{t('Home address')}</h2>
      <label className="field"><span>{t('House number, street or family name')}</span><input ref={street} name="address" maxLength={300} autoComplete="off" aria-invalid={missed && !home.address.trim() || undefined} placeholder={t('Like: house 9, Main Road')} value={home.address} onChange={e => { const v = e.target.value; address.set(a => ({ ...a, address: v })); }} /></label>
      <label className="field"><span>{t('Landmark')}</span><input name="landmark" maxLength={100} autoComplete="off" placeholder={t('Like: near Shiv Mandir')} value={home.landmark} onChange={e => { const v = e.target.value; address.set(a => ({ ...a, landmark: v })); }} /></label></section>}
    {direct && showPay && <section className="card" ref={pay}><h2>{t('How will you pay?')}</h2><Pay value={method} set={v => { setPaid(v); setOpenPay(true); }} khata={khata} total={total} /></section>}
    <details className="card"><summary>{t('Note for the shop')}<ChevronRight /></summary><input name="note" maxLength={300} autoComplete="off" aria-label={t('Note for the shop')} placeholder={t('Like: after 5 pm')} value={note} onChange={e => setNote(e.target.value)} /></details>
    <section className="card bill"><h2>{t('Bill')}</h2>{have.length > 0 && <p><span>{t('Price of items')}</span><b className="amt">{rs(goods)}</b></p>}{b.extras.length > 0 && <p><span>{t('Items you typed')}</span><small>{t('Price from shop')}</small></p>}{fee !== null && <p><span>{t('Delivery charge')}</span><b className="amt">{charge(fee)}</b></p>}{goods > 0 && <p className="end"><b>{direct ? t('Total') : t('Estimated total')}</b><b className="amt total">{rs(total)}</b></p>}</section>
    <small>{direct ? t('The shop accepts and packs it. You are asked again only if the shop changes something.') : t('The shop first sends a final bill. Nothing is packed until you approve it.')}</small></>}</State></main>
    {shop && <div className="foot send">{!showWay && <div className="row"><i className="ic">{way === 'delivery' ? <MapPin /> : <Store />}</i><div className="grow"><b className="clip">{way === 'delivery' ? home.address : t('Pick up')}</b><small className="clip">{way === 'delivery' ? home.landmark : `${landmarkOf(shop)}, ${placeName(shop)}`}</small></div><button className="link" aria-label={`${t('Change')}: ${t('How will you get it?')}`} onClick={() => { setOpenWay(true); show(at); }}>{t('Change')}</button></div>}
      {direct && !showPay && <div className="row"><i className="ic">{method === 'khata' ? <NotebookText /> : method === 'upi' ? <Smartphone /> : <Banknote />}</i><b className="grow">{t('Payment')}: {methodName(method)}</b><button className="link" aria-label={`${t('Change')}: ${t('How will you pay?')}`} onClick={() => { setOpenPay(true); show(pay); }}>{t('Change')}</button></div>}
      <div className="go"><div>{goods > 0 ? <><b>{rs(total)}</b><small>{direct ? [t('Total'), method && methodName(method)].filter(Boolean).join(' · ') : t('Estimated total')}</small></> : <small>{t('Price from shop')}</small>}</div><Btn disabled={!shop.is_open || !count} onClick={next}>{!shop.is_open ? t('Closed now') : guest ? t('Continue') : t('Send order')}</Btn></div></div>}</>;
}

function Orders({ live }) {
  const os = live.data || [], now = os.filter(o => !OVER.includes(o.status)), past = os.filter(o => OVER.includes(o.status));
  return <main className="main page"><h1>{t('Orders')}</h1><State live={live}>{!os.length && <Note Icon={ClipboardList} text={t('No orders yet.')}><Btn onClick={() => go('/')}>{t('See shops')}</Btn></Note>}
    {now.length > 0 && <h2>{t('Current')}</h2>}{now.map(o => <button key={o.id} className={`card shop ${o.status === 'quoted' ? 'gold' : ''}`} onClick={() => go(`/order/${o.id}`)}><i className="ic lg"><ReceiptText size={28} /></i><div className="grow"><h3>{shopName(o.shop)}</h3><small>{[t('Order {n}', { n: o.id }), t('{n} items', { n: o.lines.length }), o.total && rs(o.total)].filter(Boolean).join(' · ')}</small><div className="tg"><span className={`tag ${o.status === 'quoted' ? 'gold' : 'ok'}`}>{t(STATUS(o))}</span></div></div><ChevronRight /></button>)}
    {past.length > 0 && <><h2>{t('Past orders')}</h2><div className="rows">{past.map(o => <button className="row" key={o.id} onClick={() => go(`/order/${o.id}`)}><div className="grow"><h3>{shopName(o.shop)}</h3><small>{[t('Order {n}', { n: o.id }), t('{n} items', { n: o.lines.length })].join(' · ')}</small><small>{day(o.created_at)}</small><div className="tg"><span className={`tag ${o.status === 'done' ? 'ok' : ''}`}>{t(STATUS(o))}</span>{o.no_code > 0 && <span className="tag gold">{t('Without code')}</span>}</div></div>{o.total && <span className="amt">{rs(o.total)}</span>}</button>)}</div></>}
  </State></main>;
}

const STEPS = { placed: 1, quoted: 2, approved: 3, packed: 4, out: 4, done: 5 };
const stepOf = o => o.direct ? { placed: 1, approved: 2, packed: 3, out: 3, done: 4 }[o.status] : STEPS[o.status];
const Track = ({ o, box }) => { const at = stepOf(o); return <ol className="card track" ref={box}>{(o.direct ? [t('Order to shop'), t('Shop accepts'), t('Packing'), t('Items to you')] : [t('Order to shop'), t('Final bill from shop'), t('Your approval'), t('Packing'), t('Items to you')]).map((x, i) => <li key={x} className={i < at ? 'dn' : i === at ? 'nw' : ''} aria-current={i === at ? 'step' : undefined}><i>{i < at && <Check size={16} />}</i>{x}</li>)}</ol>; };

function Order({ id, reloadAll }) {
  const [over, setOver] = useState(false), live = useLive(`/orders/${id}`, over ? 600_000 : 8000, over), o = live.data, [picked, set] = useState(null), [sure, setSure] = useState(false), [lost, setLost] = useState(false), step = useRef(), track = useRef(), pay = useRef();
  // Only when the order really moves on: the finished steps and the new one show themselves in turn.
  useEffect(() => { const now = o && stepOf(o), old = step.current; step.current = now || old; if (old && now > old) [...track.current?.querySelectorAll('i') || []].slice(old, now + 1).forEach((el, i) => pop(el, 0.6, i * 80)); }, [o?.status]);
  useEffect(() => setOver(!!o && OVER.includes(o.status)), [o?.status]);
  const post = async (p, b) => { try { await api('POST', `/orders/${id}/${p}`, b); } finally { await live.reload(); reloadAll(); } };
  const bill = o && <details className="card" open={!!o?.code}><summary>{t('See items')} · {t('{n} items', { n: o.lines.length })}<ChevronRight /></summary><Lines o={o} /></details>;
  // What they chose before the shop changed the bill stays chosen, if it still fits.
  const k = o?.khata, choice = picked || o?.method, method = choice === 'khata' && !(k?.left >= o.total) ? null : choice || null, quoted = o?.status === 'quoted', stop = <Btn kind="stop" onClick={() => setSure(true)}>{t('Cancel order')}</Btn>, pays = o?.method === 'khata' ? t('{p} will go to khata', { p: rs(o.total) }) : o && t('Pay {p} by {m}', { p: rs(o.total || 0), m: methodName(o.method) });
  return <><Top back="/orders" title={o ? t(STATUS(o)) : t('Order {n}', { n: id })} sub={o && `${t('Order {n}', { n: o.id })} · ${shopName(o.shop)}`} /><main className={`main ${quoted ? 'has-foot high' : ''}`}><State live={live}>{o && <>
    {o.status === 'placed' && <div className="card cen"><i className="big"><Clock size={40} /></i><h2>{t('Order sent')}</h2><p>{o.direct ? t('The shop will accept it soon.') : t('The final bill will appear here.')}</p></div>}
    {o.code && <div className="codebox"><small>{t('Your code')}</small><b>{o.code}</b><small>{t('Give this code only after you get your items.')}</small></div>}
    {o.code && <div className="card"><h3>{t('Check before you give the code')}</h3><ol className="todo">{[t('Match every item and its quantity with the bill below.'), t('Packets should be sealed. Check the expiry date.'), o.method === 'khata' ? t('Do not pay now. {p} goes to your khata.', { p: rs(o.total) }) : t('Pay only {p}, the amount on the bill.', { p: rs(o.total) }), t('Tell the code last, when everything is right.')].map(x => <li key={x}>{x}</li>)}</ol><small>{t('Something missing or wrong? Tell the shopkeeper before giving the code.')}</small></div>}
    {o.code && bill}
    {o.reason && <div className="card"><small>{t('Shop says')}</small><h3>{t(o.reason)}</h3></div>}
    {quoted && o.method && <div className="card gold"><h3>{t('The shop has changed your order')}</h3><p>{t('Check the new bill. Nothing is packed until you approve it.')}</p></div>}
    {quoted && <><Lines o={o} pictures={Pack} /><section className="group" ref={pay}><h2>{t('How will you pay?')}</h2>
      <Pay value={method} set={set} khata={k} total={o.total} /></section></>}
    {!quoted && !['cancelled', 'rejected'].includes(o.status) && <Track o={o} box={track} />}
    {['cancelled', 'rejected'].includes(o.status) && <Btn onClick={() => go('/')}>{t('See shops')}</Btn>}
    {(['approved', 'packed', 'out'].includes(o.status) || o.status === 'placed' && o.direct > 0) && <div className="card"><div className="row"><i className="ic">{o.method === 'khata' ? <NotebookText /> : <Banknote />}</i><h3 className="grow">{pays}</h3></div></div>}
    {o.status === 'done' && <div className="card"><h3>{o.method === 'khata' ? t('{p} added to khata', { p: rs(o.total) }) : t('Paid {p} by {m}', { p: rs(o.total), m: methodName(o.method) })}</h3>{o.method !== 'khata' && <p>{o.payment_state === 'confirmed' ? t('The shop has confirmed your payment.') : o.payment_state === 'missing' ? t('The shop says this payment has not reached them. Please talk to the shop.') : t('Waiting for the shop to confirm the payment.')}</p>}</div>}
    {o.no_code > 0 && <div className="card gold"><h3>{t('Finished without your code')}</h3>{o.not_received === 1 ? <><p>{t('You said the items did not arrive. The shop and our team can see this.')}</p><Btn kind="line" onClick={() => post('not-received', { received: true })}>{t('I got the items now')}</Btn></>
      : o.not_received === 2 ? <p>{t('You said the items did not arrive. Our team has closed this.')}</p>
      : <><p>{t('Did not get your items? Tell our team.')}</p><Btn kind="line" onClick={() => setLost(true)}>{t('Items not received')}</Btn></>}</div>}
    {lost && <Sheet title={t('Items not received?')} close={() => setLost(false)}><p>{t('Our team will see this order, your name and your phone number. The shop will see it too.')}</p><Btn kind="bad" onClick={async () => { await post('not-received'); setLost(false); }}>{t('Yes, tell the team')}</Btn><Btn kind="line" onClick={() => setLost(false)}>{t('Not now')}</Btn></Sheet>}
    {o.status === 'done' && !o.no_code && <Invite />}
    {!quoted && !o.code && bill}
    {o.fulfilment === 'pickup' && !OVER.includes(o.status) && <a className="btn line" href={mapsLink(o.shop.lat !== null ? `${o.shop.lat},${o.shop.lng}` : `${o.shop.name}, ${o.shop.landmark}, ${o.shop.locality}`)} target="_blank" rel="noreferrer"><MapPin size={20} />{t('Directions')}</a>}
    {['placed', 'approved'].includes(o.status) && stop}
    {sure && <Sheet title={t('Cancel this order?')} close={() => setSure(false)}><Btn kind="bad" onClick={async () => { setSure(false); await post('cancel'); }}>{t('Yes, cancel it')}</Btn><Btn kind="line" onClick={() => setSure(false)}>{t('Keep order')}</Btn></Sheet>}
  </>}</State></main>{quoted && <div className="foot above"><Btn onClick={async () => { if (!method) { pay.current.scrollIntoView(); return pop(pay.current, 0.97); } await post('approve', { method, total: o.total, sent: o.updated_at }); toast(t('Bill approved')); }}>{method ? t('Approve bill of {p}', { p: rs(o.total) }) : t('Choose how you will pay')}</Btn>{stop}</div>}</>;
}

function Khata() {
  const live = useLive('/khata', 60000, true), [flag, setFlag] = useState(null), [ask, setAsk] = useState(false), ks = live.data || [];
  useBack(!!flag, () => setFlag(null));
  if (flag) return <Wrong {...flag} close={() => setFlag(null)} done={live.reload} />;
  return <main className="main page"><h1>{t('My khata')}</h1><State live={live}>{!ks.length && <Note Icon={NotebookText} text={t('You have no khata yet. Ask a shop you know.')} />}
    {ks.map(k => k.status === 'requested' ? <div className="card shop" key={k.shop_id}><i className="ic lg"><Store size={28} /></i><div className="grow"><h3>{shopName(k)}</h3><small>{t('Waiting for the shop to approve')}</small></div></div> : <section key={k.shop_id}>
      <div className="sum"><p>{shopName(k)} · {placeName(k)}</p><small>{k.due < 0 ? t('The shop owes you') : t('You owe')}</small><b>{rs(Math.abs(k.due))}</b><p>{k.status === 'stopped' ? t('Khata stopped') : `${t('Limit {p}', { p: rs(k.credit_limit) })} · ${t('You can still use {p}', { p: rs(k.left) })}`}</p></div>
      <div className="rows">{!k.entries.length && <p>{t('No entries yet.')}</p>}{k.entries.map(e => <Entry key={e.id} e={e} mine>{!e.flag && !e.reversed && e.kind !== 'reversal' && <button className="link" onClick={() => { setFlag({ e, k }); scrollTo(0, 0); }}>{t('Something wrong?')}</button>}</Entry>)}</div></section>)}
    <Btn kind="line" onClick={() => setAsk(true)}><Plus size={20} />{ks.length ? t('Ask another shop for khata') : t('Ask a shop for khata')}</Btn>
    {ask && <AskKhata has={new Set(ks.map(k => k.shop_id))} close={() => setAsk(false)} done={live.reload} />}
  </State></main>;
}
function AskKhata({ has, close, done }) {
  const me = useContext(Me), live = useLive('/shops', 0), list = live.data?.filter(s => !has.has(s.id) && s.id !== me.shop?.id);
  return <Sheet title={t('Which shop?')} close={close}><State live={live}>{list?.length === 0 && <p>{t('No other shops right now.')}</p>}{list?.map(s => <div className="row" key={s.id}><div className="grow"><h3>{shopName(s)}</h3><small>{placeName(s)}</small></div><Btn kind="small" aria-label={`${t('Ask')}: ${shopName(s)}`} onClick={async () => { await api('POST', '/khata/request', { shopId: s.id }); await done(); toast(t('Khata request sent')); close(); }}>{t('Ask')}</Btn></div>)}</State></Sheet>;
}
function Wrong({ e, k, close, done }) {
  const [why, set] = useState(null), reasons = [['The amount is wrong', t('The amount is wrong')], ['I did not take these items', t('I did not take these items')], ['I have already paid', t('I have already paid')], ['', t('Something else')]];
  return <><Top back={close} title={t('What is wrong?')} sub={shopName(k)} /><main className="main"><div className="rows"><Entry e={e} mine /></div>
    <Form label={t('Tell the shop')} onSubmit={async f => { if (why === null) throw new Error('Say what is wrong'); await api('POST', `/khata/entries/${e.id}/flag`, { note: why || f.note }); await done(); toast(t('The shop has been told')); close(); }}>
      <div className="rows" role="radiogroup" aria-label={t('What is wrong?')}>{reasons.map(([id, x]) => <label className="row radio" key={x}><input type="radio" name="why" checked={why === id} onChange={() => set(id)} /><i className="dot" /><h3 className="grow">{x}</h3></label>)}</div>
      {why === '' && <Field label={t('Say what is wrong')} name="note" maxLength={200} required autoFocus />}<small>{t('The entry is not deleted. Any correction is shown to both of you.')}</small></Form></main></>;
}

// Who you are, what you set, where else you can go, and leaving. Every row is one big button, except the language, which shows both choices in their own words.
function Profile() {
  const me = useContext(Me), at = me.user.located_at, area = me.localities.find(l => l.id === me.user.locality);
  return <main className="main page"><h1>{t('Profile')}</h1><div className="card mint shop"><i className="ic lg"><UserRound size={30} /></i><div className="grow"><h2>{me.user.name}</h2><b className="tel">{me.user.phone?.replace(/^(\d{5})(\d{5})$/, '$1 $2')}</b></div></div>
    <div className="rows"><button className="row" onClick={() => go('/place')}><i className="ic"><MapPin /></i><div className="grow"><h3>{t('Your place')}</h3>{area && <small>{nameOf(area)}</small>}<small>{at ? t('Current location saved: {x}', { x: when(at) }) : area ? null : t('Not chosen yet')}</small></div><ChevronRight /></button>
      <div><div className="row"><i className="ic"><Globe /></i><h3 className="grow">{t('Language')}</h3></div><LangPick /></div></div>
    <div className="rows"><Invite row /><button className="row" onClick={() => { go('/'); role.set('shop'); }}><i className="ic o"><Store /></i><div className="grow"><h3>{t('Switch to shopkeeper')}</h3><small>{t('Your items, orders and khata')}</small></div><ChevronRight /></button></div>
    <div className="rows"><Sure row label={<><i className="ic no"><LogOut /></i><h3 className="grow">{t('Log out')}</h3></>} title={t('Log out?')} yes={t('Yes, log out')} note={count(basket.get()) > 0 && t('The items in your basket will be removed.')} go={signOut} /></div></main>;
}
