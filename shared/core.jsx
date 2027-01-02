import '@fontsource/roboto/400.css'; import '@fontsource/roboto/700.css'; import '@fontsource/noto-sans-devanagari/400.css'; import '@fontsource/noto-sans-devanagari/700.css';
import './style.css';
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { BellRing, Carrot, CircleCheck, Cookie, CupSoda, Droplet, Leaf, Milk, Minus, Package, Plus, SprayCan, TriangleAlert, UserRound, Wheat, WifiOff, X } from 'lucide-react';
import { drawing } from './art.js';
import hi from './hi.js';
import { useBack } from './back.js';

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
// The team page is always in English, whatever this phone's app language is.
export const lang = location.pathname.startsWith('/team') ? store('rw.team-lang', 'en') : store('rw.lang', 'hi');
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
export const far = m => { const near = Math.max(100, Math.round(m / 100) * 100); return near < 1000 ? t('About {n} metres away', { n: near }) : t('About {n} km away', { n: m < 10_000 ? (m / 1000).toFixed(1) : Math.round(m / 1000).toLocaleString('en-IN') }); };
export const rs = paise => (paise < 0 ? '−' : '') + '₹' + (Math.abs(paise) / 100).toLocaleString('en-IN', { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 });
export const toPaise = s => /^\d+(\.\d{1,2})?$/.test(String(s).trim()) ? Math.round(Number(s) * 100) : NaN;
export const day = ms => new Date(ms).toLocaleDateString(isHi() ? 'hi-IN' : 'en-IN', { day: 'numeric', month: isHi() ? 'long' : 'short' });
export const when = ms => { const d = new Date(ms); return `${day(ms)}, ${clock(`${d.getHours()}:${d.getMinutes()}`)}`; };
export const methodName = m => ({ cash: t('Cash'), upi: t('UPI'), khata: t('Khata') })[m];
export const mapsLink = a => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(a)}`;

// ---- server ----
// `ended` runs when the server says a login is over, so nothing private stays on a shared phone.
export function client(tokenStore, ended) {
  const api = async (method, path, body) => {
    let r;
    try { r = await fetch('/api' + path, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenStore.get() || ''}` }, body: body && JSON.stringify(body) }); }
    catch { throw Object.assign(new Error('No internet'), { offline: true, expected: true }); }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { if (r.status === 401 && tokenStore.get() && !path.endsWith('/login')) { ended?.(); tokenStore.set(null); } throw Object.assign(new Error(d.error || 'Something went wrong. Try again'), { expected: true }); }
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
  useEffect(() => { if (!m) return; const i = setTimeout(() => set(null), m.kind === 'bad' ? 5000 : 3500); return () => clearTimeout(i); }, [m]);
  // An old message does not follow the person to the next screen.
  useEffect(() => { const f = () => set(x => x && Date.now() - x.at > 400 ? null : x); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  return <div ref={ref} popover="manual" className="toasts" role="status">{m && <div key={m.id} className={`toast ${m.kind}`}>{m.kind === 'bad' ? <TriangleAlert /> : m.kind === 'alert' ? <BellRing /> : <CircleCheck />}{m.msg}</div>}</div>;
}
let audio, rang = 0;
// Phones only allow sound after a tap, so the first tap anywhere unlocks it.
addEventListener('pointerdown', () => { try { audio ||= new AudioContext(); audio.resume(); } catch { /* no sound on this device */ } });
export function ring() {
  if (!audio || Date.now() - rang < 1500) return;
  rang = Date.now();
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
    const fresh = seen.current && keys.find(k => !seen.current.has(k));
    if (fresh) { ring(); toast(typeof msg === 'function' ? msg(fresh) : msg, 'alert'); }
    seen.current = new Set([...(seen.current || []), ...keys]);
  }, [keys?.join()]);
}

// ---- motion: short, and only where it shows what just changed ----
export const pop = (el, from = 1.15, delay = 0) => { if (!matchMedia('(prefers-reduced-motion:reduce)').matches) el?.animate?.([{ transform: `scale(${from})` }, { transform: 'none' }], { duration: 220, delay, fill: 'backwards', easing: 'cubic-bezier(.23,1,.32,1)' }); };
// Plays when the value changes, not when the screen opens or its data is read again.
export function usePop(v) { const ref = useRef(), was = useRef(v); useEffect(() => { if (was.current !== v) { was.current = v; pop(ref.current); } }, [v]); return ref; }

// ---- controls ----
// 1 = working, 2 = slow enough that the button should say so.
function useBusy(tell = m => toast(m, 'bad')) {
  const [busy, set] = useState(0);
  useEffect(() => { if (busy !== 1) return; const i = setTimeout(() => set(2), 500); return () => clearTimeout(i); }, [busy]);
  return [busy, async f => { if (busy) return; set(1); try { await f(); } catch (x) { tell(t(x.message)); } finally { set(0); } }];
}
export function Btn({ onClick, kind = 'main', children, disabled, ...p }) {
  const [busy, run] = useBusy();
  return <button type="button" className={`btn ${kind}`} disabled={disabled || !!busy} aria-busy={!!busy} onClick={e => run(() => onClick?.(e))} {...p}>{busy === 2 && kind !== 'small' ? t('Please wait…') : children}</button>;
}
export function Form({ onSubmit, children, label, kind = 'main' }) {
  const [busy, run] = useBusy();
  return <form onSubmit={e => { e.preventDefault(); const el = e.target; run(() => onSubmit(Object.fromEntries(new FormData(el)), el)); }}>
    {children}<button className={`btn ${kind}`} disabled={!!busy} aria-busy={!!busy}>{busy === 2 ? t('Please wait…') : label}</button></form>;
}
// ---- login and sign-up ----
// Says what is wrong in the app's own words (`data-ask`), under the field itself or else above the button. The phone's own bubbles come in the phone's language.
// `dock` keeps the button at the bottom of the screen.
const Wrong = createContext({});
const Oops = ({ children }) => <p className="oops" role="alert"><TriangleAlert size={20} />{children}</p>;
// `at` is the field with the mistake, so it shows there and nowhere else.
const useWrong = name => { const w = useContext(Wrong); return !!name && w.at === name && w.m; };
export function Field({ label, hint, ...p }) { const bad = useWrong(p.name); return <label className="field"><span>{label}</span><input autoComplete="off" aria-invalid={!!bad || undefined} {...p} />{bad && <Oops>{bad}</Oops>}{hint && <small>{hint}</small>}</label>; }
export function SignForm({ onSubmit, children, label, dock }) {
  const [wrong, set] = useState({}), [busy, run] = useBusy(m => set({ m }));
  return <form className="sign" noValidate onInput={() => wrong.m && set({})} onSubmit={e => { e.preventDefault(); const el = e.target, bad = [...el.elements].find(x => !x.checkValidity());
    if (bad) { set({ at: bad.name, m: bad.dataset.ask || t('Please fill this in') }); return bad.focus(); }
    set({}); run(() => onSubmit(Object.fromEntries(new FormData(el)), el)); }}>
    <Wrong.Provider value={wrong}>{children}</Wrong.Provider><div className={dock ? 'foot' : 'act'}>{wrong.m && !wrong.at && <Oops>{wrong.m}</Oops>}<button className="btn main" disabled={!!busy} aria-busy={!!busy}>{busy === 2 ? t('Please wait…') : label}</button></div></form>;
}
export function SignField({ label, Icon, prefix, under, ...p }) {
  const id = useId(), bad = useWrong(p.name);
  return <div className="field"><label htmlFor={id}>{label}</label><div className={`lead ${prefix ? 'tel' : ''}`}>{Icon && <Icon size={22} />}{prefix && <b aria-hidden="true">{prefix}</b>}<input id={id} className="xl" autoComplete="off" required aria-invalid={!!bad || undefined} aria-describedby={`${id}n`} {...p} /></div>
    <div id={`${id}n`}>{bad && <Oops>{bad}</Oops>}{under}</div></div>;
}
export const NameField = p => <SignField label={t('Your name')} Icon={UserRound} name="name" maxLength={60} autoComplete="name" pattern=".*\S.*" data-ask={t('Enter your name')} {...p} />;
// Only the ten digits are kept. Hindi keyboards type Hindi digits, and phones fill in +91 or 0 in front.
const tenDigits = v => v.replace(/[०-९]/g, d => d.charCodeAt(0) - 0x966).replace(/\D/g, '').replace(/^(0|91)(?=[6-9]\d{9}$)/, '');
export function PhoneField({ defaultValue = '' }) {
  const [n, set] = useState(defaultValue.length), left = 10 - n;
  return <SignField label={t('Phone number')} prefix="+91" name="phone" type="tel" inputMode="numeric" maxLength={16} autoComplete="tel" pattern="[0-9]{10}" data-ask={t('Enter a 10-digit phone number')} defaultValue={defaultValue}
    onInput={e => { const v = tenDigits(e.target.value); if (v !== e.target.value) e.target.value = v; set(v.length); }}
    under={<div className={`ten ${left ? left < 0 ? 'over' : '' : 'full'}`}><span aria-hidden="true">{Array.from({ length: 10 }, (_, i) => <i key={i} className={i < n ? 'on' : ''} />)}</span><small>{!left && <CircleCheck size={18} />}{!n ? t('10 digits') : left > 0 ? t('{n} more digits', { n: left }) : left ? t('More than 10 digits') : t('Number complete')}</small></div>} />;
}
// Tapping an amount selects all of it, so typing replaces the old one instead of joining it (28 then 30 is 30, not 2830). A second tap places the cursor.
export const replaces = { onFocus: e => { e.target.fresh = true; e.target.select(); }, onClick: e => { if (e.target.fresh) e.target.select(); e.target.fresh = false; }, onInput: e => { e.target.fresh = false; } };
export const Money = ({ label, ...p }) => <label className="field"><span>{label}</span><div className="money"><b aria-hidden="true">₹</b><input inputMode="decimal" autoComplete="off" {...replaces} {...p} /></div></label>;
export const Stepper = ({ qty, set, min = 0 }) => <div className="stepper">
  <button type="button" aria-label={t('Less')} disabled={qty <= min} onClick={() => set(qty - 1)}><Minus size={18} /></button><b>{qty}</b>
  <button type="button" aria-label={t('More')} disabled={qty >= 99} onClick={() => set(qty + 1)}><Plus size={18} /></button></div>;
// Moves under the finger at once, and goes back by itself if saving fails. `label` is given the position shown.
export function Switch({ on, set, label, name, tall }) {
  const [next, setNext] = useState(null), v = next ?? !!on, box = <><input type="checkbox" role="switch" aria-label={name} checked={v} disabled={next !== null} onChange={async e => { const to = e.target.checked; setNext(to); try { await set(to); } catch (x) { toast(t(x.message), 'bad'); } finally { setNext(null); } }} /><i /></>;
  return tall ? <label className="switch tall">{box}<small>{label(v)}</small></label> : <label className="switch"><span>{typeof label === 'function' ? label(v) : label}</span>{box}</label>;
}
export const Pick = ({ value, set, options, name }) => <div className="pick" role="radiogroup" aria-label={name}>
  {options.filter(Boolean).map(o => <label key={o.id} className={o.off ? 'off' : ''}><input type="radio" name={name} checked={value === o.id} disabled={!!o.off} onChange={() => set(o.id)} /><span><b>{o.label}</b>{o.off && <small>{o.off}</small>}</span></label>)}</div>;
export function Sheet({ title, close, children }) {
  const ref = useRef(); useBack(true, close);
  useEffect(() => { const d = ref.current; d.showModal(); return () => d.close(); }, []);
  return <dialog ref={ref} className="sheet" aria-label={title} onCancel={e => { e.preventDefault(); close(); }} onClick={e => e.target === ref.current && close()}>
    <div className="sheet-in"><header><h2>{title}</h2><button type="button" className="icon" aria-label={t('Close')} onClick={close}><X /></button></header>{children}</div></dialog>;
}
export const LangPick = () => { const l = lang.use(); return <div className="lang">{[['hi', 'हिंदी'], ['en', 'English']].map(([id, n]) => <button type="button" key={id} data-other aria-pressed={l === id} onClick={() => { lang.set(id); document.documentElement.lang = id; }}>{n}</button>)}</div>; };
document.documentElement.lang = lang.get();
const SYMBOL = { staples: Wheat, oil: Droplet, masala: Leaf, dairy: Milk, snacks: Cookie, drinks: CupSoda, home: SprayCan, veg: Carrot };
export const Pack = ({ p }) => { const d = drawing(p), Icon = SYMBOL[p.category_id] || Package; return d ? <span className="pack" aria-hidden="true" dangerouslySetInnerHTML={{ __html: d }} /> : <span className={`pack c-${p.category_id || 'none'}`} aria-hidden="true"><Icon size={28} /></span>; };
// A red button that asks once more before doing something hard to undo.
export function Sure({ label, title, yes, note, go, row }) {
  const [ask, set] = useState(false);
  return <>{row ? <button className="row" onClick={() => set(true)}>{label}</button> : <Btn kind="stop" onClick={() => set(true)}>{label}</Btn>}{ask && <Sheet title={title} close={() => set(false)}>{note && <p>{note}</p>}<Btn kind="bad" onClick={async () => { await go(); set(false); }}>{yes}</Btn><Btn kind="line" onClick={() => set(false)}>{t('Not now')}</Btn></Sheet>}</>;
}
// An empty or broken screen: a picture, one sentence and, inside, the thing to do next.
export const Note = ({ Icon, text, children }) => <div className="note"><i className="big off"><Icon size={38} /></i><p>{text}</p>{children}</div>;
export const State = ({ live, children, empty }) => { const Icon = /^No internet/.test(live.error) ? WifiOff : TriangleAlert;
  if (live.data !== null) return <>{live.error && <p className="offline"><Icon size={22} /><span className="grow">{t(live.error)}</span><Btn kind="small" onClick={live.reload}>{t('Try again')}</Btn></p>}{empty || children}</>;
  return live.error ? <Note Icon={Icon} text={t(live.error)}><Btn kind="line" onClick={live.reload}>{t('Try again')}</Btn></Note> : <div className="wait" role="status"><p>{t('Loading…')}</p><i /><i /><i /></div>; };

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
export const hoursOf = s => s.opens === s.closes ? t('Open all day') : `${clock(s.opens)} – ${clock(s.closes)}`;
export const HALF_HOURS = Array.from({ length: 48 }, (_, i) => `${String(i >> 1).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);
// One reading of the phone's position, only after a tap. Needs https (or localhost).
// Asks for an exact position first. Indoors that often fails, so a quicker, rougher one is tried next. Off by more than 1 km is no use to anyone.
const position = o => new Promise((ok, no) => navigator.geolocation.getCurrentPosition(p => ok({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }), no, o));
// The browser's own time limits start only once permission is answered. If the question never appears, or is left open, it would wait for ever.
const LIMIT = 25_000;
export async function locate() {
  let t0; const slow = new Promise((_, no) => { t0 = setTimeout(() => no(new Error('Your phone did not give its location. You can carry on without it')), LIMIT); });
  try { return await Promise.race([find(), slow]); } finally { clearTimeout(t0); }
}
async function find() {
  const lost = new Error('Your location could not be found'); if (!navigator.geolocation) throw lost;
  const p = await position({ enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }).catch(e => e.code === 1 ? Promise.reject(e) : position({ enableHighAccuracy: false, timeout: 8000, maximumAge: 120_000 }))
    .catch(e => { throw e.code === 1 ? new Error('Location is not allowed on this phone. You can carry on without it') : lost; });
  if (p.accuracy > 1000) throw lost;
  return p;
}
