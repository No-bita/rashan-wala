// Small pieces used by both the customer and the shopkeeper side.
import { matches, prepare, words } from '../../shared/search.js';
import { useContext } from 'react';
import { ArrowLeft, Search } from 'lucide-react';
import { nameOf, rs, sizeOf, t } from '../../shared/core.jsx';
import { Me, back as goBack, go } from './session.js';

export const Tabs = ({ items, at }) => <nav className="tabs" aria-label={t('Main menu')}>{items.map(([p, Icon, label, n]) => <button key={p} aria-current={at === p ? 'page' : undefined} onClick={() => go(p)}><Icon size={24} />{t(label)}{n > 0 && <em>{n}</em>}</button>)}</nav>;
export const SearchBox = ({ q, set, label }) => <div className="search"><Search size={20} /><input type="search" aria-label={label} placeholder={label} value={q} onChange={e => set(e.target.value)} /></div>;
export const Cats = ({ cat, set, only }) => { const { categories } = useContext(Me); return <div className="pills">{[{ id: '', name_en: t('All'), name_hi: t('All') }, ...categories.filter(c => !only || only.has(c.id))].map(c => <button key={c.id} aria-pressed={cat === c.id} onClick={() => set(c.id)}>{nameOf(c)}</button>)}</div>; };
export const finder = (q, cat) => { const ws = words(q); return p => (!cat || p.category_id === cat) && (!ws.length || matches(prepare(`${p.name_en} ${p.name_hi} ${p.size} ${sizeOf(p)}`), ws)); };
export const Top = ({ title, sub, back, right }) => <header className="top">{back && <button className="icon" aria-label={t('Back')} onClick={() => typeof back === 'string' ? goBack(back) : back()}><ArrowLeft /></button>}<div><h1>{title}</h1>{sub && <small>{sub}</small>}</div>{right}</header>;

export const charge = fee => fee ? rs(fee) : t('Free');

// A small village shop: green for customers, orange for shopkeepers.
export const Stall = () => <svg className="stall" viewBox="0 0 220 128" aria-hidden="true">
  <ellipse cx="110" cy="122" rx="100" ry="5" fill="#0f172a" opacity=".1" /><path d="M32 30h156v90H32z" fill="#fff6e3" /><path d="M32 30h7v90h-7zM181 30h7v90h-7z" fill="#a86b32" />
  <path d="M39 76h142v5H39z" fill="#d9a566" />
  <path d="M48 58h15v18H48z" fill="#e05d44" /><path d="M48 63h15v6H48z" fill="#fff" /><path d="M66 54h13v22H66z" fill="#f0b429" /><path d="M69 49h7v5h-7z" fill="#a86b32" /><path d="M69 61h7v8h-7z" fill="#fff" opacity=".85" />
  <path d="M84 60h16v16H84z" fill="#3b82a0" /><path d="M84 60h16v4H84z" fill="#28617a" /><rect x="105" y="56" width="15" height="20" rx="3" fill="#dcecef" /><path d="M105 64h15v9a3 3 0 0 1-3 3h-9a3 3 0 0 1-3-3z" fill="#d97706" /><path d="M106 52h13v5h-13z" fill="#b42318" />
  <rect x="124" y="56" width="15" height="20" rx="3" fill="#dcecef" /><path d="M124 62h15v11a3 3 0 0 1-3 3h-9a3 3 0 0 1-3-3z" fill="#5b8c3a" /><path d="M125 52h13v5h-13z" fill="#b42318" /><path d="M145 55h12v21h-12z" fill="#8e4585" /><path d="M145 61h12v7h-12z" fill="#fff" opacity=".85" /><path d="M161 60h14v16h-14z" fill="#e05d44" /><path d="M161 60h14v5h-14z" fill="#f0b429" />
  <path d="M26 96h168v25H26z" fill="#c98a4b" /><path d="M22 91h176v7H22z" fill="#a86b32" /><path d="M66 98v23M110 98v23M154 98v23" stroke="#a86b32" strokeWidth="2" />
  <path d="M128 91h34l-4-5h-26zM144 86v-4" fill="#526075" stroke="#526075" strokeWidth="3" /><path d="M130 80h28" stroke="#526075" strokeWidth="4" strokeLinecap="round" /><path d="M136 78a8 7 0 0 1 16 0z" fill="#e05d44" />
  <path d="M10 120c-4-14-1-25 4-29h20c6 5 8 16 4 29z" fill="#ead7b0" /><ellipse cx="24" cy="91" rx="12" ry="4.5" fill="#fffaf0" stroke="#cdb482" strokeWidth="2" /><path d="M186 120c-3-10-1-18 3-21h16c5 4 6 12 3 21z" fill="#ead7b0" /><ellipse cx="197" cy="99" rx="10" ry="4" fill="#e9a03b" stroke="#cdb482" strokeWidth="2" />
  {Array.from({ length: 8 }, (_, i) => <path key={i} d={`M${18 + i * 23} 12h23v22a11.5 9 0 0 1-23 0z`} fill={i % 2 ? '#fff' : 'var(--pen)'} />)}<path d="M18 12h184v22" fill="none" /><path d="M16 6h188v8H16z" fill="var(--deep)" />
</svg>;
export const Hero = ({ title, text }) => <div className="hero"><Stall /><div><h2>{title}</h2>{text && <p>{text}</p>}</div></div>;

export const Lines = ({ o, pictures: Pic }) => <div className="rows">{o.lines.map(l => { const priceNew = !!l.available && !!l.asked_price && l.price !== l.asked_price, qtyNew = !!l.available && l.qty !== l.asked_qty; return <div className="row" key={l.id}>{Pic && <Pic p={{ ...l, category_id: null }} />}
  <div className="grow"><h3 className={l.available ? '' : 'strike'}>{nameOf(l)}</h3><small>{[sizeOf(l), l.available && (l.price ? `${l.qty} × ${rs(l.price)}` : `${t('Quantity')} ${l.qty}`)].filter(Boolean).join(' · ')}</small>
    {!l.available && <b className="was">{t('Not available')}</b>}{priceNew && <b className="was">{t('Was {x}', { x: rs(l.asked_price) })}</b>}{qtyNew && <b className="was">{t('You asked for {n}', { n: l.asked_qty })}</b>}</div>
  {l.available ? <span className="amt">{l.price ? rs(l.price * l.qty) : <small>{t('Price from shop')}</small>}</span> : null}</div>; })}
  {o.delivery_fee !== null && o.delivery_fee !== undefined && <div className="row"><span className="grow">{t('Delivery charge')}</span><span className="amt">{charge(o.delivery_fee)}</span></div>}
  {o.total && <div className="row"><h3 className="grow">{t('Total')}</h3><span className="amt total">{rs(o.total)}</span></div>}</div>;
export const Choice = ({ name, value, set, options }) => <div className="pick" role="radiogroup" aria-label={name}>{options.filter(Boolean).map(({ id, Icon, label, sub, off }) => <label key={id} className={off ? 'off' : ''}><input type="radio" name={name} checked={value === id} disabled={!!off} onChange={() => set(id)} /><span><Icon size={26} /><b>{label}</b>{sub && <small>{sub}</small>}</span></label>)}</div>;
