// Small pieces used by both the customer and the shopkeeper side.
import { matches, prepare, words } from '../../shared/search.js';
import { useContext } from 'react';
import { ArrowLeft, Search } from 'lucide-react';
import { nameOf, rs, sizeOf, t } from '../../shared/core.jsx';
import { Me, go } from './session.js';

export const Tabs = ({ items, at }) => <nav className="tabs" aria-label={t('Main menu')}>{items.map(([p, Icon, label, n]) => <button key={p} aria-current={at === p ? 'page' : undefined} onClick={() => go(p)}><Icon size={24} />{t(label)}{n > 0 && <em>{n}</em>}</button>)}</nav>;
export const SearchBox = ({ q, set, label }) => <div className="search"><Search size={20} /><input type="search" aria-label={label} placeholder={label} value={q} onChange={e => set(e.target.value)} /></div>;
export const Cats = ({ cat, set, only }) => { const { categories } = useContext(Me); return <div className="pills">{[{ id: '', name_en: t('All'), name_hi: t('All') }, ...categories.filter(c => !only || only.has(c.id))].map(c => <button key={c.id} aria-pressed={cat === c.id} onClick={() => set(c.id)}>{nameOf(c)}</button>)}</div>; };
export const finder = (q, cat) => { const ws = words(q); return p => (!cat || p.category_id === cat) && (!ws.length || matches(prepare(`${p.name_en} ${p.name_hi} ${p.size} ${sizeOf(p)}`), ws)); };
export const Top = ({ title, sub, back, right }) => <header className="top">{back && <button className="icon" aria-label={t('Back')} onClick={() => typeof back === 'string' ? go(back) : back()}><ArrowLeft /></button>}<div><h1>{title}</h1>{sub && <small>{sub}</small>}</div>{right}</header>;

export const Lines = ({ o, pictures: Pic }) => <div className="rows">{o.lines.map(l => { const priceNew = !!l.available && !!l.asked_price && l.price !== l.asked_price, qtyNew = !!l.available && l.qty !== l.asked_qty; return <div className="row" key={l.id}>{Pic && <Pic p={{ ...l, category_id: null }} />}
  <div className="grow"><h3 className={l.available ? '' : 'strike'}>{nameOf(l)}</h3><small>{[sizeOf(l), l.available && (l.price ? `${l.qty} × ${rs(l.price)}` : `${t('Quantity')} ${l.qty}`)].filter(Boolean).join(' · ')}</small>
    {!l.available && <b className="was">{t('Not available')}</b>}{priceNew && <b className="was">{t('Was {x}', { x: rs(l.asked_price) })}</b>}{qtyNew && <b className="was">{t('You asked for {n}', { n: l.asked_qty })}</b>}</div>
  {l.available ? <span className="amt">{l.price ? rs(l.price * l.qty) : <small>{t('Price from shop')}</small>}</span> : null}</div>; })}
  {o.total && <div className="row"><h3 className="grow">{t('Total')}</h3><span className="amt total">{rs(o.total)}</span></div>}</div>;
export const Choice = ({ name, value, set, options }) => <div className="pick" role="radiogroup" aria-label={name}>{options.filter(Boolean).map(({ id, Icon, label, sub, off }) => <label key={id} className={off ? 'off' : ''}><input type="radio" name={name} checked={value === id} disabled={!!off} onChange={() => set(id)} /><span><Icon size={26} /><b>{label}</b>{sub && <small>{sub}</small>}</span></label>)}</div>;
