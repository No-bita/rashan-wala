import { useContext, useState } from 'react';
import { CircleCheck, Info, MapPin, RotateCcw } from 'lucide-react';
import { NameField, PhoneField, SignForm, hush, nameOf, t } from '../../shared/core.jsx';
import { Me, api, invite, spot, token } from './session.js';

export const keep = typed => e => { typed[e.target.name] = e.target.value; };
export function Localities({ pick, set, tiles }) {
  const { localities } = useContext(Me);
  return <div className={tiles ? 'tiles' : 'rows'} role="radiogroup" aria-label={t('Choose your locality')}>{localities.map(l => <label className="row radio" key={l.id}><input type="radio" name="locality" value={l.id} checked={pick === l.id} onChange={() => set(l.id)} /><i className="ic"><MapPin /></i><div className="grow"><h3>{nameOf(l)}</h3>{!tiles && <small>{t('PIN')} {l.pin}</small>}</div>{pick === l.id && <CircleCheck className="yes" size={tiles ? 22 : 28} />}</label>)}</div>;
}
// Name, number and (if neither it nor the position is known yet) locality, asked right before the first order. If sending the order then fails, the person is
// already signed up and the basket is still there, so pressing the button again just sends it.
// `phone` is given when the number was asked on the step before. `typed` keeps what was filled in if they go a step back.
export function SignUp({ label, then, dock, phone, typed }) {
  const me = useContext(Me), [pick, choose] = useState(typed.locality ?? null), set = v => { typed.locality = v; choose(v); };
  return <SignForm label={label} dock={dock} onSubmit={async f => {
    if (!token.get()) {
      const { locality = pick, lat, lng, accuracy } = spot.get();
      if (!locality && lat === undefined) { document.querySelector('[role=radiogroup]').scrollIntoView({ block: 'center' }); throw new Error('Choose your locality'); }
      const r = await api('POST', '/join', { name: f.name, phone: phone || f.phone, ref: invite.get().ref, locality, place: lat === undefined ? undefined : { lat, lng, accuracy } });
      hush(); token.set(r.token); invite.set({}); spot.set({ locality }); await me.reload();
    }
    await then?.();
  }}>
    <div className="card" onInput={keep(typed)}>{dock && <p>{t('The shop uses this to know whose order it is.')}</p>}<NameField defaultValue={typed.name} />{!phone && <><PhoneField defaultValue={typed.phone} /><small className="tip"><RotateCcw size={18} />{t('Ordered before? Use the same number.')}</small></>}</div>
    {!me.user.locality && !me.user.located_at && <><h2>{t('Choose your locality')}</h2><Localities tiles pick={pick} set={set} /></>}
    {me.testing && <small className="tip"><Info size={18} />{t('This is a test. Use made-up names and amounts only.')}</small>}</SignForm>;
}
