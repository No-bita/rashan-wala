import { useContext, useState } from 'react';
import { CircleCheck, MapPin } from 'lucide-react';
import { Field, Form, hush, nameOf, t } from '../../shared/core.jsx';
import { Me, api, invite, spot, token } from './session.js';

export function Localities({ pick, set }) {
  const { localities } = useContext(Me);
  return <div className="rows" role="radiogroup" aria-label={t('Choose your locality')}>{localities.map(l => <label className="row radio" key={l.id}><input type="radio" name="locality" value={l.id} checked={pick === l.id} onChange={() => set(l.id)} /><i className="ic"><MapPin /></i><div className="grow"><h3>{nameOf(l)}</h3><small>{t('PIN')} {l.pin}</small></div>{pick === l.id && <CircleCheck className="yes" size={28} />}</label>)}</div>;
}
// Name, number and (if neither it nor the position is known yet) locality, asked right before the first order. If sending the order then fails, the person is
// already signed up and the basket is still there, so pressing the button again just sends it.
export function SignUp({ label, then }) {
  const me = useContext(Me), [pick, set] = useState(null);
  return <Form label={label} onSubmit={async f => {
    if (!token.get()) {
      const { locality = pick, lat, lng, accuracy } = spot.get();
      if (!locality && lat === undefined) { document.querySelector('[role=radiogroup]').scrollIntoView({ block: 'center' }); throw new Error('Choose your locality'); }
      const r = await api('POST', '/join', { name: f.name, phone: f.phone, ref: invite.get().ref, locality, place: lat === undefined ? undefined : { lat, lng, accuracy } });
      hush(); token.set(r.token); invite.set({}); spot.set({ locality }); await me.reload();
    }
    await then?.();
  }}>
    <p>{t('The shop uses this to know whose order it is.')}</p>
    <Field label={t('Your name')} name="name" maxLength={60} required className="xl" autoComplete="name" /><Field label={t('Phone number')} name="phone" type="tel" inputMode="numeric" maxLength={14} required className="xl" autoComplete="tel" />
    {!me.user.locality && !me.user.located_at && <><h2>{t('Choose your locality')}</h2><Localities pick={pick} set={set} /></>}
    <small>{t('Ordered before? Use the same number.')}</small><small>{t('This is a test. Use made-up names and amounts only.')}</small></Form>;
}
