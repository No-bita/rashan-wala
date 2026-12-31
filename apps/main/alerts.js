// Turning alerts on and off for this phone. The alert itself is shown by public/sw.js.
import { useEffect, useState } from 'react';
import { lang } from '../../shared/core.jsx';
import { api, go, role } from './session.js';

export const canAlert = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const current = async () => canAlert ? (await (await navigator.serviceWorker.getRegistration('/'))?.pushManager.getSubscription()) || null : null;
const tell = s => api('POST', '/my/alerts', { phone: s.toJSON(), lang: lang.get(), site: location.origin });
export async function alertsOn() {
  // Asked first: phones only show the question straight after a tap.
  if (await Notification.requestPermission() !== 'granted') throw new Error('Alerts are blocked. Allow notifications for this app in your browser settings');
  await navigator.serviceWorker.register('/sw.js'); const reg = await navigator.serviceWorker.ready, { key } = await api('GET', '/my/alerts');
  await (await reg.pushManager.getSubscription())?.unsubscribe(); let s;
  try { s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }); } catch { throw new Error('Alerts could not be switched on'); }
  await tell(s); await api('POST', '/my/alerts/test');
}
// Also on log out, so the next person using this phone never sees this shop's orders.
export async function alertsOff(ended) {
  const s = await current().catch(() => null); if (!s) return;
  if (!ended) await api('DELETE', '/my/alerts', { endpoint: s.endpoint }).catch(() => {}); await s.unsubscribe().catch(() => {});
}
// null while finding out. Each opening tells the server again, in case it has lost this phone, and clears old alerts from the tray.
export function useAlertsOn() {
  const [on, set] = useState(null), look = async () => { const s = await current().catch(() => null), yes = !!s && Notification.permission === 'granted'; set(yes); return yes && s; };
  useEffect(() => {
    look().then(s => s && tell(s)).catch(() => {});
    const clear = async () => { if (!canAlert || document.hidden) return; for (const n of await (await navigator.serviceWorker.getRegistration('/'))?.getNotifications() || []) if (n.tag !== 'test') n.close(); };
    clear().catch(() => {}); const seen = () => clear().catch(() => {}); document.addEventListener('visibilitychange', seen); return () => document.removeEventListener('visibilitychange', seen);
  }, []);
  return [on, look];
}
if (canAlert) navigator.serviceWorker.addEventListener('message', e => { if (typeof e.data?.open === 'string') { role.set('shop'); go(e.data.open); } });
