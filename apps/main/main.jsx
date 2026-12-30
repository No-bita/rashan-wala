import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ChevronRight, CircleCheck, Globe, ShoppingBag, ShoppingBasket, Store } from 'lucide-react';
import { Btn, Field, Form, LangPick, State, Toaster, hush, lang, store, t } from '../../shared/core.jsx';
import { Me, api, go, invite, role, spot, token, useLive } from './session.js';
import { Customer, Place } from './customer.jsx';
import { Register, Shop } from './shop.jsx';
import { Top } from './parts.jsx';

const started = store('rw.started', false);
const setLang = id => { lang.set(id); document.documentElement.lang = id; };

function Start() {
  const [step, set] = useState('hello'), l = lang.use();
  if (step === 'hello') return <div className="hello"><i className="basket"><ShoppingBasket size={64} /></i><h1>{t('Rashan-Wala')}</h1><p>{t('Rashan from the shops you already know')}</p><Btn kind="line" onClick={() => set('lang')}>{t('Continue')}</Btn></div>;
  return <div className="start"><div className="cen"><i className="big"><Globe size={40} /></i><h1>{t('Choose your language')}</h1></div>
    {[['hi', 'हिंदी', 'हिंदी में आगे बढ़ें'], ['en', 'English', 'Continue in English']].map(([id, n, sub]) => <button key={id} data-other className={`choice ${l === id ? 'on' : ''}`} aria-pressed={l === id} onClick={() => setLang(id)}><div className="grow"><h2>{n}</h2><small>{sub}</small></div>{l === id && <CircleCheck size={28} />}</button>)}
    <div className="foot"><Btn onClick={() => started.set(true)}>{t('Continue')}</Btn></div></div>;
}
// Only the shopkeeper side needs a code.
function ShopLogin() {
  const [ask, set] = useState(false);
  if (ask) return <Ask back={() => set(false)} />;
  return <div className="start flat seller"><Top back={() => role.set(null)} title={t('Shopkeeper login')} />
    <Form label={t('Continue')} onSubmit={async f => { const r = await api('POST', '/login', { ...f, ref: invite.get().ref }); hush(); go('/'); token.set(r.token); }}>
      <Field label={t('Phone number')} name="phone" type="tel" inputMode="numeric" maxLength={14} required className="xl" /><Field label={t('Your code')} name="code" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={40} required className="xl" /></Form>
    <Btn kind="text" onClick={() => set(true)}>{t('No code? Ask for one')}</Btn></div>;
}
function Ask({ back }) {
  const [sent, set] = useState(false);
  return <div className="start flat"><Top back={back} title={t('Ask for a code')} />{sent ? <div className="card cen"><i className="big"><CircleCheck size={40} /></i><h1>{t('Request sent')}</h1><p>{t('Our team will give you a code. Then log in with your phone number.')}</p><Btn onClick={back}>{t('Continue')}</Btn></div> :
    <Form label={t('Ask for a code')} onSubmit={async f => { await api('POST', '/access', { ...f, ref: invite.get().ref }); set(true); }}><Field label={t('Your name')} name="name" maxLength={60} required /><Field label={t('Phone number')} name="phone" type="tel" inputMode="numeric" maxLength={14} required /></Form>}</div>;
}

function Role() {
  return <div className="start"><h1>{t('What do you want to do?')}</h1>
    <button className="choice on" onClick={() => role.set('buy')}><i className="sq"><ShoppingBag size={28} /></i><div className="grow"><h2>{t('Buy rashan')}</h2><small>{t('Order from shops near you')}</small></div><ChevronRight /></button>
    <button className="choice sell" onClick={() => role.set('shop')}><i className="sq"><Store size={28} /></i><div className="grow"><h2>{t('Add my shop')}</h2><small>{t('Handle your items, orders and khata')}</small></div><ChevronRight /></button>
    <small className="cen">{t('You can switch at any time.')}</small></div>;
}
function Inside() {
  const r = role.use(), live = useLive('/me', r === 'shop' ? 60000 : 600_000, r !== 'shop'), here = spot.use(), me = live.data, user = me?.user || here, ready = !!(me && r === 'buy' && user.locality);
  // A shared shop link opens that shop once the person has chosen where they are.
  useEffect(() => { const { shop, ref } = invite.get(); if (ready && shop) { invite.set({ ref }); go(`/shop/${shop}`); } }, [ready]);
  if (!me) return <State live={live} />;
  if (!r) return <Role />;
  if (r === 'shop' && !me.by_code) return <ShopLogin />;
  if (me.user && !me.user.name) return <div className="start"><h1>{t('What is your name?')}</h1><Form label={t('Continue')} onSubmit={async f => { await api('PATCH', '/me', f); await live.reload(); }}><Field label={t('Your name')} name="name" maxLength={60} required className="xl" /></Form></div>;
  return <Me.Provider value={{ ...me, user, reload: live.reload }}>
    {r === 'buy' ? user.locality ? <Customer /> : <Place first /> : me.shop ? <Shop /> : <Register reload={live.reload} />}
  </Me.Provider>;
}
function App() { lang.use(); return <><Toaster />{started.use() ? <Inside /> : <Start />}</>; }
createRoot(document.getElementById('root')).render(<App />);
