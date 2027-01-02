import { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { NameField, SignForm, State, Toaster, lang, t } from '../../shared/core.jsx';
import { Me, api, go, invite, role, spot, token, useLive } from './session.js';
import { Customer } from './customer.jsx';
import { Safe, watch } from '../../shared/crash.jsx';
import { Register, Shop } from './shop.jsx';
import { FirstPassword, ShopLogin } from './login.jsx';

// The app opens straight on the shops. Someone who last used the shopkeeper side comes back to it.
function Inside() {
  const r = role.use() || 'buy', live = useLive('/me', r === 'shop' ? 60000 : 600_000, r !== 'shop'), here = spot.use(), me = live.data, user = me?.user || here, ready = !!(me && r === 'buy');
  // A shared shop link opens that shop at once.
  useEffect(() => { const { shop, ref } = invite.get(); if (ready && shop) { invite.set({ ref }); go(`/shop/${shop}`, []); } }, [ready]);
  if (!me) return <State live={live} />;
  if (r === 'shop' && !me.by_code) return <ShopLogin me={me} />;
  if (r === 'shop' && !me.own_password) return <FirstPassword done={live.reload} />;
  if (me.user && !me.user.name) return <div className={`start ${r === 'shop' ? 'seller' : ''}`}><h1>{t('What is your name?')}</h1><SignForm dock label={t('Continue')} onSubmit={async f => { await api('PATCH', '/me', f); await live.reload(); }}><div className="card"><NameField /></div></SignForm></div>;
  return <Me.Provider value={{ ...me, user, reload: live.reload }}>
    {r === 'buy' ? <Customer /> : me.shop ? <Shop /> : <Register reload={live.reload} />}
  </Me.Provider>;
}
function App() { lang.use(); return <><Toaster /><Inside /></>; }
watch(() => role.get() === 'shop' ? 'shopkeeper' : 'customer');
createRoot(document.getElementById('root')).render(<Safe><App /></Safe>);
