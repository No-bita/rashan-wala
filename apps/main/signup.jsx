import { useContext } from 'react';
import { Field, Form, hush, t } from '../../shared/core.jsx';
import { Me, api, invite, spot, token } from './session.js';

// Name and number only, asked right before the first order. If sending the order then fails, the person is
// already signed up and the basket is still there, so pressing the button again just sends it.
export function SignUp({ label, then }) {
  const me = useContext(Me);
  return <Form label={label} onSubmit={async f => {
    if (!token.get()) {
      const { locality, lat, lng, accuracy } = spot.get();
      const r = await api('POST', '/join', { ...f, ref: invite.get().ref, locality, place: lat === undefined ? undefined : { lat, lng, accuracy } });
      hush(); token.set(r.token); invite.set({}); spot.set({ locality }); await me.reload();
    }
    await then?.();
  }}>
    <p>{t('The shop uses this to know whose order it is.')}</p>
    <Field label={t('Your name')} name="name" maxLength={60} required className="xl" autoComplete="name" /><Field label={t('Phone number')} name="phone" type="tel" inputMode="numeric" maxLength={14} required className="xl" autoComplete="tel" />
    <small>{t('Ordered before? Use the same number.')}</small><small>{t('This is a test. Use made-up names and amounts only.')}</small></Form>;
}
