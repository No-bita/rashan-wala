import { useContext } from 'react';
import { ChevronRight, MessageCircle } from 'lucide-react';
import { Btn, shopName, t } from '../../shared/core.jsx';
import { Me } from './session.js';

// Opens WhatsApp with a ready message. The person picks who gets it; we never see their contacts.
const send = text => { window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener'); };
export const shareShop = me => send(t('Order from {shop} on Rashan-Wala. Open this link: {link}', { shop: shopName(me.shop), link: `${location.origin}/?ref=${me.user.ref_code}&shop=${me.shop.id}` }));
export function Invite({ row }) {
  const { user } = useContext(Me), joined = user.invited ? t('People who joined from your link: {n}', { n: user.invited }) : t('You choose who gets the message. We do not see your contacts.');
  const share = () => send(t('I order rashan from our local shops on Rashan-Wala. You can join too: {link}', { link: `${location.origin}/?ref=${user.ref_code}` }));
  if (row) return <button className="row" onClick={share}><i className="ic"><MessageCircle /></i><div className="grow"><h3>{t('Invite your neighbours')}</h3><b className="yes">{t('Share on WhatsApp')}</b><small>{joined}</small></div><ChevronRight /></button>;
  return <div className="card mint"><div><h3>{t('Invite your neighbours')}</h3><small>{joined}</small></div>
    <Btn onClick={share}><MessageCircle size={20} />{t('Share on WhatsApp')}</Btn></div>;
}
