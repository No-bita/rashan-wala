import { useEffect, useRef, useState } from 'react';
import { ChevronRight, CircleCheck, Eye, EyeOff, KeyRound, ShoppingBasket, Store } from 'lucide-react';
import { useBack } from '../../shared/back.js';
import { Btn, NameField, PhoneField, SignField, SignForm, hush, t } from '../../shared/core.jsx';
import { api, go, invite, role, spot, token } from './session.js';
import { Hero, Top } from './parts.jsx';
import { SignUp, keep } from './signup.jsx';

// The number decides what comes next: a customer is in, a shop's number needs its password, and a number that is both is asked which.
const enter = (side, r) => { hush(); invite.set({}); if (side !== (role.get() || 'buy')) go('/'); role.set(side); token.set(r.token); };
const buy = async phone => { const { locality, lat, lng, accuracy } = spot.get(); enter('buy', await api('POST', '/join', { phone, ref: invite.get().ref, locality, place: lat === undefined ? undefined : { lat, lng, accuracy } })); spot.set({ locality }); };
const Number = ({ phone, back }) => <div className="card row num"><b className="tel grow">{phone.replace(/^(\d{5})(\d{5})$/, '$1 $2')}</b><button className="link" onClick={back}>{t('Change number')}</button></div>;
const Pick = ({ Icon, title, text, sell, onClick }) => <button className={`card shop choose ${sell ? 'gold' : 'mint'}`} onClick={onClick}><i className={`ic lg ${sell ? 'o' : ''}`}><Icon size={30} /></i><div className="grow"><h2>{title}</h2><small>{text}</small></div><ChevronRight /></button>;

export function PasswordField({ label, show = false, ...p }) {
  const [seen, set] = useState(show), Icon = seen ? EyeOff : Eye;
  return <div className="secret" data-other><SignField label={label} Icon={KeyRound} type={seen ? 'text' : 'password'} autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={40} {...p} /><button type="button" className="icon" aria-label={seen ? t('Hide') : t('Show')} onClick={() => set(!seen)}><Icon size={22} /></button></div>;
}
// Each step remembers the one it came from, so back goes there.
export const depth = at => at.was ? 1 + depth(at.was) : 0, before = at => ({ ...at, ...at.was && { step: at.was.step, was: at.was.was } });
// `side` is where they came from. `known` is the number of someone already logged in as a customer who now wants their shop.
export function Login({ side, known, testing, dock, intro, at, set }) {
  const { step, phone, own } = at, to = (step, more) => { scrollTo(0, 0); set({ ...at, step, ...more, was: at }); }, back = () => { scrollTo(0, 0); set({ ...at, step: 'number', was: undefined }); }, typed = useRef({}).current;
  const next = async ({ phone }) => {
    const w = await api('POST', '/who', { phone });
    if (w.shop) return to(w.buyer && phone !== known ? 'choose' : 'code', { phone, own: w.own });
    if (side === 'shop') return to('none', { phone, member: w.known });
    return w.known ? buy(phone) : to('name', { phone });
  };
  const Act = ({ children }) => <div className="group">{children}</div>;
  return step === 'number' ? <>{intro}<SignForm key="n" dock={dock} label={t('Continue')} onSubmit={next}><div className="card"><PhoneField defaultValue={phone || known} /></div></SignForm></>
    : step === 'choose' ? <><Number phone={phone} back={back} /><h2>{t('Do you want to buy or sell?')}</h2><Pick Icon={ShoppingBasket} title={t('Buy')} text={t('Order from shops near you')} onClick={() => buy(phone)} /><Pick sell Icon={Store} title={t('Sell')} text={t('Your items, orders and khata')} onClick={() => to('code')} /></>
    : step === 'code' ? <><Number phone={phone} back={back} /><SignForm key="c" dock={dock} label={t('Open my shop')} onSubmit={async f => enter('shop', await api('POST', '/login', { phone, code: f.code, ref: invite.get().ref }))}>
        <div className="card"><PasswordField key="p" label={own ? t('Your password') : t('Your code')} name="code" autoComplete="current-password" data-ask={own ? t('Enter your password') : t('Enter your code')} />{!own && <small>{t('The code our team gave you. Next you make your own password.')}</small>}</div></SignForm>
        <button className="card shop" onClick={() => to('ask')}><b className="grow">{own ? t('Forgot your password? Ask for a new code') : t('No code? Ask for one')}</b><ChevronRight /></button></>
    : step === 'name' ? <><Number phone={phone} back={back} /><SignUp dock={dock} typed={typed} phone={phone} label={t('Continue')} /></>
    : step === 'ask' ? <Ask phone={phone} typed={typed} dock={dock} back={back} />
    : <Act><Number phone={phone} back={back} /><h2>{t('There is no shop on this number yet')}</h2><Pick sell Icon={Store} title={t('Open my shop')} text={t('Ask our team for a code')} onClick={() => to('ask')} />
        <Pick Icon={ShoppingBasket} title={t('Buy')} text={t('Order from shops near you')} onClick={() => { if (at.member) return buy(phone); go('/'); role.set('buy'); }} />{testing && <Btn kind="text" onClick={() => to('code')}>{t('I have a code')}</Btn>}</Act>;
}
function Ask({ phone, typed, back, dock }) {
  const [sent, set] = useState(false);
  return sent ? <div className="card cen"><i className="big"><CircleCheck size={40} /></i><h1>{t('Request sent')}</h1><p>{t('Our team will give you a code. Then log in with your phone number.')}</p><Btn onClick={back}>{t('Continue')}</Btn></div> :
    <><Hero title={t('Get your shop on the app')} /><SignForm dock={dock} label={t('Ask for a code')} onSubmit={async f => { await api('POST', '/access', { ...f, ref: invite.get().ref }); set(true); }}><div className="card" onInput={keep(typed)}><NameField defaultValue={typed.name} /><PhoneField defaultValue={typed.phone || phone} /></div>
      <ol className="todo">{[t('Send your name and number.'), t('Our team will give you a code.'), t('Log in with your number and code.')].map(x => <li key={x}>{x}</li>)}</ol></SignForm></>;
}
export const leave = () => { go('/'); role.set('buy'); };
export function ShopLogin({ me }) {
  const [at, set] = useState({ step: 'number' }), first = at.step === 'number', back = () => first ? leave() : set(before(at));
  useBack(1 + depth(at), back);
  useEffect(() => { scrollTo(0, 0); }, [at.step]);
  return <div className="start flat seller"><Top back={back} title={at.step === 'ask' ? t('Ask for a code') : t('Shopkeeper login')} />
    <Login side="shop" dock known={me.user?.phone} testing={me.testing} at={at} set={set} intro={<Hero title={t('Welcome to your shop')} text={t('Enter your phone number to begin.')} />} /></div>;
}
// Asked once after the team's code, and again only when the shopkeeper wants to change it.
export function PasswordForm({ done, dock }) {
  return <SignForm dock={dock} label={t('Save password')} onSubmit={async f => { await api('POST', '/my/password', { password: f.password }); await done(); }}>
    <div className="card"><PasswordField show label={t('New password')} name="password" autoComplete="new-password" pattern=".*\S.*" data-ask={t('Use at least 6 letters or numbers')} /><small>{t('Use at least 6 letters or numbers')}</small><small>{t('Do not use your phone number, or share it with anyone.')}</small></div>
    <small className="tip"><KeyRound size={18} />{t('If you forget it, our team gives you a new code.')}</small></SignForm>;
}
export const FirstPassword = ({ done }) => <div className="start seller"><Hero title={t('Make your own password')} text={t('Next time, open your shop with this password.')} /><PasswordForm dock done={done} /></div>;
