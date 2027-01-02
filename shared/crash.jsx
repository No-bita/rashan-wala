import { Component } from 'react';
import { TriangleAlert } from 'lucide-react';
import { t } from './core.jsx';

// Tells the team page what broke: the message, the screen and the line of code. Never who it was or what they typed.
let side = () => 'phone', told = new Set();
function tell(e) {
  const what = String(e?.message || e || '').slice(0, 500), at = /([\w.-]+\.m?jsx?(?:\?[\w=.-]*)?:\d+:\d+)/.exec(e?.stack || '')?.[1] || '';
  if (e?.expected || !what || /^Script error|ResizeObserver loop/.test(what) || told.has(what) || told.size >= 5) return;
  told.add(what);
  fetch('/api/oops', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ side: side(), what: `${e?.name || 'Error'}: ${what}`, where: `${location.hash.slice(1).split('?')[0] || '/'} ${at}` }) }).catch(() => {});
}
export function watch(who) {
  side = who;
  // Only our own code. A browser add-on's mistakes are not ours.
  const ours = e => !e?.stack || e.stack.includes(location.origin);
  addEventListener('error', e => { if (e.error && ours(e.error)) tell(e.error); });
  addEventListener('unhandledrejection', e => { if (ours(e.reason)) tell(e.reason); });
}
// Instead of a blank page. It opens from the first screen, in case the broken one is where they were.
export class Safe extends Component {
  state = { broke: false };
  static getDerivedStateFromError() { return { broke: true }; }
  componentDidCatch(e) { tell(e); }
  render() {
    if (!this.state.broke) return this.props.children;
    return <div className="start"><div className="card cen"><i className="big bad"><TriangleAlert size={40} /></i><h1>{t('Something went wrong')}</h1><p>{t('Open the app again. Orders you have sent are safe.')}</p>
      <button className="btn main" onClick={() => { history.replaceState(null, '', location.pathname); location.reload(); }}>{t('Open again')}</button></div></div>;
  }
}
