import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { CircleCheck } from 'lucide-react';
import { Btn, Field, Form, State, Toaster, hush, lang, t } from '../../shared/core.jsx';
import { Me, api, go, invite, role, spot, token, useLive } from './session.js';
import { Customer } from './customer.jsx';
import { Register, Shop } from './shop.jsx';
import { Top } from './parts.jsx';

// Only the shopkeeper side needs a code.
function ShopLogin() {
  const [ask, set] = useState(false);
  if (ask) return <Ask back={() => set(false)} />;
  return <div className="start flat seller"><Top back={() => role.set('buy')} title={t('Shopkeeper login')} />
    <Form label={t('Continue')} onSubmit={async f => { const r = await api('POST', '/login', { ...f, ref: invite.get().ref }); hush(); go('/'); token.set(r.token); }}>
      <Field label={t('Phone number')} name="phone" type="tel" inputMode="numeric" maxLength={14} required className="xl" /><Field label={t('Your code')} name="code" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={40} required className="xl" /></Form>
    <Btn kind="text" onClick={() => set(true)}>{t('No code? Ask for one')}</Btn></div>;
}
function Ask({ back }) {
  const [sent, set] = useState(false);
  return <div className="start flat seller"><Top back={back} title={t('Ask for a code')} />{sent ? <div className="card cen"><i className="big"><CircleCheck size={40} /></i><h1>{t('Request sent')}</h1><p>{t('Our team will give you a code. Then log in with your phone number.')}</p><Btn onClick={back}>{t('Continue')}</Btn></div> :
    <Form label={t('Ask for a code')} onSubmit={async f => { await api('POST', '/access', { ...f, ref: invite.get().ref }); set(true); }}><Field label={t('Your name')} name="name" maxLength={60} required /><Field label={t('Phone number')} name="phone" type="tel" inputMode="numeric" maxLength={14} required /></Form>}</div>;
}

// The app opens straight on the shops. Someone who last used the shopkeeper side comes back to it.
function Inside() {
  const r = role.use() || 'buy', live = useLive('/me', r === 'shop' ? 60000 : 600_000, r !== 'shop'), here = spot.use(), me = live.data, user = me?.user || here, ready = !!(me && r === 'buy');
  // A shared shop link opens that shop at once.
  useEffect(() => { const { shop, ref } = invite.get(); if (ready && shop) { invite.set({ ref }); go(`/shop/${shop}`); } }, [ready]);
  if (!me) return <State live={live} />;
  if (r === 'shop' && !me.by_code) return <ShopLogin />;
  if (me.user && !me.user.name) return <div className={`start ${r === 'shop' ? 'seller' : ''}`}><h1>{t('What is your name?')}</h1><Form label={t('Continue')} onSubmit={async f => { await api('PATCH', '/me', f); await live.reload(); }}><Field label={t('Your name')} name="name" maxLength={60} required className="xl" /></Form></div>;
  return <Me.Provider value={{ ...me, user, reload: live.reload }}>
    {r === 'buy' ? <Customer /> : me.shop ? <Shop /> : <Register reload={live.reload} />}
  </Me.Provider>;
}
function App() { lang.use(); return <><Toaster /><Inside /></>; }
createRoot(document.getElementById('root')).render(<App />);
