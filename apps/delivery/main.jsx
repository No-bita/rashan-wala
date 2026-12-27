import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { LogOut, MapPin, Phone } from 'lucide-react';
import { Btn, Field, Form, Handover, LangPick, Sheet, State, Toaster, client, lang, mapsLink, nameOf, rs, store, t, useAlert, methodName } from '../../shared/core.jsx';

const token = store('rw.delivery', null);
const { api, useLive } = client(token);

function Login() {
  return <div className="welcome ride"><div className="sign"><h1>Rashan-Wala<br />{t('Delivery')}</h1></div><div className="body"><LangPick />
    <Form label={t('Start work')} onSubmit={async f => token.set((await api('POST', '/delivery/login', { code: f.code.trim() })).token)}>
      <Field label={t('Shop code')} hint={t('Ask the shopkeeper for the 6-digit code.')} name="code" inputMode="numeric" maxLength={6} required className="code" /></Form></div></div>;
}

function Job({ o, reload }) {
  const [sheet, set] = useState(null);
  const post = async (path, body) => { await api('POST', `/delivery/orders/${o.id}/${path}`, body); reload(); };
  return <article className={`card ${o.status === 'out' ? 'gold' : ''}`}>
    <div className="row"><h2 className="grow">{o.customer.name || o.customer.phone}</h2><small>{t('Order {n}', { n: o.id })}</small></div>
    <h3>{o.address}</h3>
    {o.note && <p>{t('Customer note')}: {o.note}</p>}
    <p className="total amt" style={{ whiteSpace: 'normal' }}>{o.method === 'khata' ? t('Put on khata, collect nothing') : `${t('Collect {p}', { p: rs(o.total) })} · ${methodName(o.method)}`}</p>
    <details><summary>{t('{n} items', { n: o.lines.filter(l => l.available).length })}</summary>{o.lines.filter(l => l.available).map(l => <p key={l.id}>{l.qty} × {nameOf(l)} {l.size}</p>)}</details>
    <div className="links"><a href={`tel:${o.customer.phone}`}><Phone size={18} />{t('Call')}</a><a href={mapsLink(o.address)} target="_blank" rel="noreferrer"><MapPin size={18} />{t('Directions')}</a></div>
    {o.status === 'packed' ? <Btn onClick={() => post('start')}>{t('Start delivery')}</Btn> : <><Btn onClick={() => set('hand')}>{t('Arrived, hand over')}</Btn><Btn kind="stop" onClick={() => set('fail')}>{t("Couldn't deliver")}</Btn></>}
    {sheet === 'hand' && <Handover order={o} close={() => set(null)} submit={b => post('handover', b)} />}
    {sheet === 'fail' && <Sheet title={t("Couldn't deliver")} close={() => set(null)}><p>{t('Order goes back to the shop.')}</p>{['Nobody home', 'Wrong address', 'Customer refused'].map(r => <Btn key={r} kind="line" onClick={async () => { await post('failed', { reason: r }); set(null); }}>{t(r)}</Btn>)}</Sheet>}
  </article>;
}

function Jobs() {
  const live = useLive('/delivery/orders');
  const all = live.data?.orders, by = s => all?.filter(o => o.status === s) || [];
  useAlert(all && by('packed').map(o => o.id), t('New delivery'));
  return <div className="app"><header className="top ride"><div><h1>{live.data?.shop.name || t('Delivery')}</h1><small>{live.data?.shop.locality}</small></div>
    <button className="icon" aria-label={t('Log out')} onClick={async () => { await api('POST', '/logout').catch(() => {}); token.set(null); }}><LogOut /></button></header>
    <main className="main"><State live={live}>
      {!by('out').length && !by('packed').length && <p className="quiet">{t('No deliveries right now. New ones ring here while this page is open.')}</p>}
      {[['out', 'Out now'], ['packed', 'Ready at the shop']].map(([s, h]) => by(s).length > 0 && <section className="main" style={{ padding: 0 }} key={s}><h2>{t(h)}</h2>{by(s).map(o => <Job key={o.id} o={o} reload={live.reload} />)}</section>)}
      {by('done').length > 0 && <><h2>{t('Done today')}</h2><div className="rows">{by('done').map(o => <div className="row" key={o.id}><div className="grow">{o.customer.name}<small>{methodName(o.method)}</small></div><span className="amt">{rs(o.total)}</span></div>)}</div></>}
    </State></main></div>;
}
function App() { lang.use(); return <><Toaster />{token.use() ? <Jobs /> : <Login />}</>; }
createRoot(document.getElementById('root')).render(<App />);
