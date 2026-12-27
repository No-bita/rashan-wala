import { rs, t, when } from '../../shared/core.jsx';
// One ledger line, identical for shopkeeper and customer so both read the same book.
export function Entry({ e, mine, children }) {
  const adds = e.kind === 'udhar' || e.amount < 0;
  const flag = { open: mine ? t('You reported this') : t('Customer says: {x}', { x: t(e.flag_note) }), kept: t('Shop kept this entry') }[e.flag];
  return <div className={e.reversed ? 'undone' : ''}><div className="row"><div className="grow"><h3>{t({ udhar: 'Udhar', payment: 'Payment', reversal: 'Correction' }[e.kind])}</h3>
    <small>{[when(e.at), e.order_id && t('Order {n}', { n: e.order_id }), e.note].filter(Boolean).join(' · ')}</small></div><span className={`amt ${adds ? '' : 'paid'}`}>{adds ? '+' : '−'}{rs(Math.abs(e.amount))}</span></div>
    {e.reversed ? <span className="tag">{t('Corrected')}</span> : flag && <span className="tag gold" style={{ whiteSpace: 'normal' }}>{flag}</span>}{children}</div>;
}
