import '@fontsource/roboto/400.css'; import '@fontsource/roboto/700.css'; import '@fontsource/noto-sans-devanagari/400.css'; import '@fontsource/noto-sans-devanagari/700.css';
import './style.css';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Carrot, Cookie, CupSoda, Droplet, Leaf, Milk, Minus, Package, Plus, SprayCan, Wheat, X } from 'lucide-react';
import { drawing } from './art.js';
import hi from './hi.js';

// ---- small persistent stores ----
export function store(key, initial) {
  let v; try { v = JSON.parse(localStorage.getItem(key)) ?? initial; } catch { v = initial; }
  const subs = new Set();
  return {
    get: () => v,
    set: n => { v = typeof n === 'function' ? n(v) : n; try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* storage full or blocked: keep it in memory */ } subs.forEach(f => f()); },
    use() { return useSyncExternalStore(f => (subs.add(f), () => subs.delete(f)), () => v); },
  };
}
export const lang = store('rw.lang', 'hi');
export const t = (s, vars = {}) => (lang.get() === 'hi' && hi[s] || s).replace(/\{(\w+)\}/g, (_, k) => vars[k]).replace(/\b1 items\b/, '1 item');
const isHi = () => lang.get() === 'hi';
export const nameOf = p => isHi() ? p.name_hi : p.name_en;
export const shopName = s => isHi() ? s.name_hi || s.name : s.name;
export const placeName = s => isHi() ? s.locality_hi : s.locality;
export const landmarkOf = s => isHi() ? s.landmark_hi || s.landmark : s.landmark;
const UNITS = { kg: 'किलो', g: 'ग्राम', l: 'लीटर', ml: 'मिली', pc: 'पीस', pack: 'का पैक' };
export const UNIT_NAMES = () => [['kg', t('kg')], ['g', t('g')], ['L', t('litre')], ['ml', t('ml')], ['pc', t('piece')], ['pack', t('in a pack')]];
export const sizeOf = p => isHi() ? String(p.size || '').replace(/[a-z]+/gi, u => UNITS[u.toLowerCase()] || u) : p.size;
// "07:00" becomes "7 am" or "सुबह 7".
export const clock = v => { const [h, m] = v.split(':').map(Number), n = `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''}`; return isHi() ? `${h < 4 ? 'रात' : h < 12 ? 'सुबह' : h < 16 ? 'दोपहर' : h < 20 ? 'शाम' : 'रात'} ${n}` : `${n} ${h < 12 ? 'am' : 'pm'}`; };
export const far = m => { const near = Math.max(100, Math.round(m / 100) * 100); return near < 1000 ? t('About {n} metres away', { n: near }) : t('About {n} km away', { n: (m / 1000).toFixed(1) }); };
export const rs = paise => (paise < 0 ? '−' : '') + '₹' + (Math.abs(paise) / 100).toLocaleString('en-IN', { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 });
export const toPaise = s => /^\d+(\.\d{1,2})?$/.test(String(s).trim()) ? Math.round(Number(s) * 100) : NaN;
export const day = ms => new Date(ms).toLocaleDateString(isHi() ? 'hi-IN' : 'en-IN', { day: 'numeric', month: isHi() ? 'long' : 'short' });
export const when = ms => { const d = new Date(ms); return `${day(ms)}, ${clock(`${d.getHours()}:${d.getMinutes()}`)}`; };
export const methodName = m => ({ cash: t('Cash'), upi: t('UPI'), khata: t('Khata') })[m];
export const mapsLink = a => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(a)}`;

// ---- server ----
export function client(tokenStore) {
  const api = async (method, path, body) => {
    let r;
    try { r = await fetch('/api' + path, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenStore.get() || ''}` }, body: body && JSON.stringify(body) }); }
    catch { throw Object.assign(new Error('No internet. Trying again…'), { offline: true }); }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { if (r.status === 401 && tokenStore.get()) tokenStore.set(null); throw new Error(d.error || 'Something went wrong. Try again'); }
    return d;
  };
  // "In use" means on screen and touched in the last 3 minutes.
  const PAUSE = 180_000, back = new Set(); let touched = Date.now();
  const inUse = () => !document.hidden && Date.now() - touched < PAUSE;
  const touch = () => { const slept = Date.now() - touched >= PAUSE; touched = Date.now(); if (slept) back.forEach(f => f()); };
  for (const e of ['pointerdown', 'keydown', 'scroll']) addEventListener(e, touch, { passive: true, capture: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { touched = Date.now(); back.forEach(f => f()); } });
  // Re-reads every 8 seconds while the page is visible or hidden, so alerts still ring in a background tab.
  // With `idle`, it rests while nobody is using the screen, and reads again the moment they come back.
  const useLive = (path, every = 8000, idle = false) => {
    const [s, set] = useState({ data: null, error: null });
    const seq = useRef(0), who = tokenStore.use(), was = useRef(who), at = useRef(path), last = useRef(0);
    at.current = path;
    const reload = useCallback(async () => {
      // The path of this moment: a button pressed before signing up must still refresh what is there after it.
      const path = at.current; if (!path) return;
      const n = ++seq.current; last.current = Date.now();
      try { const data = await api('GET', path); if (n === seq.current) set({ data, error: null }); }
      catch (e) { if (n === seq.current) set(p => ({ ...p, error: e.message })); }
    }, [path]);
    useEffect(() => { set({ data: null, error: null }); reload(); return () => { seq.current++; }; }, [reload]);
    useEffect(() => {
      if (!path || !every) return;
      const i = setInterval(() => { if (!idle || inUse()) reload(); }, every), again = () => { if (Date.now() - last.current > Math.min(every, 60_000)) reload(); };
      if (idle) back.add(again);
      return () => { clearInterval(i); back.delete(again); };
    }, [reload, every, idle]);
    // Signing up or logging out changes the answers, but the screen stays as it is meanwhile.
    useEffect(() => { if (was.current !== who) { was.current = who; reload(); } }, [who, reload]);
    return { ...s, reload };
  };
  return { api, useLive };
}

// ---- toast and sound ----
let push = () => {};
export const toast = (msg, kind = 'ok') => push({ msg, kind, id: Math.random(), at: Date.now() });
export const hush = () => push(null);
export function Toaster() {
  const [m, set] = useState(null), ref = useRef();
  push = set;
  // A popover sits above open sheets, so errors inside a sheet are never hidden behind it.
  useEffect(() => { const el = ref.current; if (el.matches(':popover-open')) el.hidePopover(); if (m) el.showPopover(); }, [m]);
  useEffect(() => { if (!m) return; const i = setTimeout(() => set(null), 3500); return () => clearTimeout(i); }, [m]);
  // An old message does not follow the person to the next screen.
  useEffect(() => { const f = () => set(x => x && Date.now() - x.at > 400 ? null : x); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  return <div ref={ref} popover="manual" className="toasts" role="status">{m && <div key={m.id} className={`toast ${m.kind}`}>{m.msg}</div>}</div>;
}
let audio;
// Phones only allow sound after a tap, so the first tap anywhere unlocks it.
addEventListener('pointerdown', () => { try { audio ||= new AudioContext(); audio.resume(); } catch { /* no sound on this device */ } });
export function ring() {
  if (!audio) return;
  [0, 0.18, 0.5, 0.68].forEach((at, i) => {
    const o = audio.createOscillator(), g = audio.createGain(), s = audio.currentTime + at;
    o.frequency.value = i % 2 ? 1175 : 880; g.gain.setValueAtTime(0.25, s); g.gain.exponentialRampToValueAtTime(0.001, s + 0.16);
    o.connect(g).connect(audio.destination); o.start(s); o.stop(s + 0.17);
  });
}
// Rings once for each key that was not there on the previous read.
export function useAlert(keys, msg) {
  const seen = useRef(null);
  useEffect(() => {
    if (!keys) return;
    if (seen.current && keys.some(k => !seen.current.has(k))) { ring(); toast(msg, 'alert'); }
    seen.current = new Set([...(seen.current || []), ...keys]);
  }, [keys?.join()]);
}

// ---- controls ----
export function Btn({ onClick, kind = 'main', children, disabled, ...p }) {
  const [busy, set] = useState(false);
  const go = async e => { set(true); try { await onClick?.(e); } catch (x) { toast(t(x.message), 'bad'); } finally { set(false); } };
  return <button type="button" className={`btn ${kind}`} disabled={disabled || busy} onClick={go} {...p}>{children}</button>;
}
export function Form({ onSubmit, children, label }) {
  const [busy, set] = useState(false);
  return <form onSubmit={async e => { e.preventDefault(); if (busy) return; set(true); try { await onSubmit(Object.fromEntries(new FormData(e.target)), e.target); } catch (x) { toast(t(x.message), 'bad'); } finally { set(false); } }}>
    {children}<button className="btn main" disabled={busy}>{label}</button></form>;
}
export const Field = ({ label, hint, ...p }) => <label className="field"><span>{label}</span><input autoComplete="off" {...p} />{hint && <small>{hint}</small>}</label>;
export const Money = ({ label, ...p }) => <label className="field"><span>{label}</span><div className="money"><b aria-hidden="true">₹</b><input inputMode="decimal" autoComplete="off" {...p} /></div></label>;
export const Stepper = ({ qty, set, min = 0 }) => <div className="stepper">
  <button type="button" aria-label={t('Less')} disabled={qty <= min} onClick={() => set(qty - 1)}><Minus size={18} /></button><b>{qty}</b>
  <button type="button" aria-label={t('More')} disabled={qty >= 99} onClick={() => set(qty + 1)}><Plus size={18} /></button></div>;
export const Switch = ({ on, set, label }) => <label className="switch"><span>{label}</span><input type="checkbox" role="switch" checked={!!on} onChange={e => set(e.target.checked)} /><i /></label>;
export const Pick = ({ value, set, options, name }) => <div className="pick" role="radiogroup" aria-label={name}>
  {options.filter(Boolean).map(o => <label key={o.id} className={o.off ? 'off' : ''}><input type="radio" name={name} checked={value === o.id} disabled={!!o.off} onChange={() => set(o.id)} /><span><b>{o.label}</b>{o.off && <small>{o.off}</small>}</span></label>)}</div>;
export function Sheet({ title, close, children }) {
  const ref = useRef();
  useEffect(() => { const d = ref.current; d.showModal(); return () => d.close(); }, []);
  return <dialog ref={ref} className="sheet" aria-label={title} onCancel={e => { e.preventDefault(); close(); }} onClick={e => e.target === ref.current && close()}>
    <div className="sheet-in"><header><h2>{title}</h2><button type="button" className="icon" aria-label={t('Close')} onClick={close}><X /></button></header>{children}</div></dialog>;
}
export const LangPick = () => { const l = lang.use(); return <div className="lang">{[['hi', 'हिंदी'], ['en', 'English']].map(([id, n]) => <button type="button" key={id} data-other aria-pressed={l === id} onClick={() => { lang.set(id); document.documentElement.lang = id; }}>{n}</button>)}</div>; };
document.documentElement.lang = lang.get();
const SYMBOL = { staples: Wheat, oil: Droplet, masala: Leaf, dairy: Milk, snacks: Cookie, drinks: CupSoda, home: SprayCan, veg: Carrot };
export const Pack = ({ p }) => { const d = drawing(p), Icon = SYMBOL[p.category_id] || Package; return d ? <span className="pack" aria-hidden="true" dangerouslySetInnerHTML={{ __html: d }} /> : <span className={`pack c-${p.category_id || 'none'}`} aria-hidden="true"><Icon size={28} /></span>; };
export const State = ({ live, children, empty }) => live.data === null ? <p className="quiet">{live.error ? t(live.error) : t('Loading…')}</p> : <>{live.error && <p className="offline">{t(live.error)}</p>}{empty || children}</>;

export function Handover({ order, submit, close }) {
  const [method, set] = useState(order.method === 'khata' && !order.khata_ok ? null : order.method);
  return <Sheet title={t('Hand over')} close={close}>
    <p className="bigsum">{rs(order.total)}</p>
    <Form label={t('Complete order')} onSubmit={async f => { await submit({ code: f.code.trim(), method }); toast(t('Order completed')); close(); }}>
      <Field label={t('Customer code')} name="code" inputMode="numeric" maxLength={4} required className="code" />
      <fieldset><legend>{t('How did they pay?')}</legend>
        <Pick name="paid" value={method} set={set} options={['cash', 'upi', 'khata'].map(m => ({ id: m, label: methodName(m), off: m === 'khata' && !order.khata_ok && t('Not allowed for this bill') }))} /></fieldset>
    </Form></Sheet>;
}

export const Options = ({ label, name, options, ...p }) => <label className="field"><span>{label}</span><select name={name} {...p}>{options.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>;
export const HALF_HOURS = Array.from({ length: 48 }, (_, i) => `${String(i >> 1).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);
// One reading of the phone's position, only after a tap. Needs https (or localhost).
export const locate = () => new Promise((ok, no) => {
  if (!navigator.geolocation) return no(new Error('Your location could not be found'));
  navigator.geolocation.getCurrentPosition(p => ok({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }), e => no(new Error(e.code === 1 ? 'Location is not allowed on this phone. You can carry on without it' : 'Your location could not be found')), { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
});
