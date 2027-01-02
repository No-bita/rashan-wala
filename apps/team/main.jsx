import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Btn, Field, Form, State, Toaster, client, rs, store, toast } from '../../shared/core.jsx';

// For the Rashan-Wala team only, so it is in English.
const token = store('rw.team', null), { api, useLive } = client(token);
const Login = () => <div className="start"><h1>Rashan-Wala team</h1><Form label="Log in" onSubmit={async f => token.set((await api('POST', '/team/login', f)).token)}><Field label="Team code" name="code" type="password" required /></Form></div>;

function Team() {
  const live = useLive('/team', 60000), d = live.data, [code, setCode] = useState(null);
  const act = async p => { const r = await p; await live.reload(); return r; };
  const give = async b => { setCode(await act(api('POST', '/team/codes', b))); scrollTo(0, 0); };
  const save = async () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(await api('GET', '/team/backup'))], { type: 'application/json' }));
    Object.assign(document.createElement('a'), { href: url, download: `rashan-wala-${new Date().toISOString().slice(0, 10)}.json` }).click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
  };
  return <div className="app full"><header className="top"><div><h1>Rashan-Wala team</h1></div><button className="link" onClick={async () => { await api('POST', '/logout').catch(() => {}); token.set(null); }}>Log out</button></header><main className="main"><State live={live}>{d && <>
    {code && <div className="codebox"><small>Code for {code.phone}. Shown only once.</small><b>{code.code}</b><small>Give it to this person only. They log in with it once and then make their own password. Any older code or password has stopped working.</small></div>}
    {d.testing && <GoLive real={d.testing.real} go={() => act(api('POST', '/team/go-live', { sure: true, tests: d.testing.real }))} />}
    {d.reports.length > 0 && <><h2>Customers who say items did not arrive</h2>{d.reports.map(r => <Report key={r.id} r={r} act={act} />)}</>}
    <h2>Shops</h2>{!d.shops.length && <p className="quiet">No shops yet.</p>}{d.shops.map(s => <Shop key={s.id} s={s} act={act} />)}
    <h2>Shopkeepers asking for a code</h2>{!d.requests.length && <p className="quiet">Nobody is waiting.</p>}
    {d.requests.length > 0 && <div className="rows">{d.requests.map(r => <div key={r.phone}><h3>{r.name}</h3><small>{r.phone}{r.invited_by && ` · invited by ${r.invited_by}`}{r.has_code ? ' · already has a code' : ''}</small><p><small>Call this number to check it is theirs before giving a code.</small></p><div className="two"><Btn kind="line" onClick={() => act(api('DELETE', `/team/requests/${r.phone}`))}>Remove</Btn><Btn onClick={() => give({ phone: r.phone })}>Give code</Btn></div></div>)}</div>}
    <h2>Add a shopkeeper</h2><div className="card"><Form label="Give code" onSubmit={async (f, el) => { await give(f); el.reset(); }}><Field label="Name" name="name" maxLength={60} required /><Field label="Phone number" name="phone" type="tel" inputMode="numeric" required /></Form></div>
    {d.products.length > 0 && <><h2>Items without a Hindi name</h2>{d.products.map(p => <div className="card" key={p.id}><h3>{p.name_en} {p.size}</h3><Form label="Save" onSubmit={async f => { await act(api('POST', `/team/products/${p.id}`, f)); toast('Saved'); }}><Field label="Name in Hindi" name="name_hi" maxLength={60} required /></Form></div>)}</>}
    <h2>People</h2><div className="rows">{d.people.map(p => <div className="row" key={p.phone}><div className="grow"><h3>{p.name || p.phone}</h3><small>{[p.phone, p.first_login_at ? 'has joined' : 'not joined yet', p.invited_by && `invited by ${p.invited_by}`, p.invited > 0 && `invited ${p.invited}`].filter(Boolean).join(' · ')}</small></div><Btn kind="small" aria-label={`New code for ${p.phone}`} onClick={() => give({ phone: p.phone, name: p.name || p.phone })}>New code</Btn></div>)}</div>
    <h2>Backup</h2><div className="card"><p><small>Saves shops, items, orders and khata to a file. Login codes and people's exact locations are left out. The file has names, phone numbers and addresses, so keep it private.</small></p><Btn kind="line" onClick={save}>Download backup</Btn></div>
  </>}</State></main></div>;
}
function GoLive({ real, go }) {
  const [sure, set] = useState(false);
  return <div className="card gold"><h3>Testing is on</h3><p><small>The shared shopkeeper code opens every shop. When you finish testing, remove the sample data here. The shared code stops and the "This is a test" line disappears at the same moment, and each shopkeeper then needs their own code from this page.</small></p>
    {!sure ? <Btn kind="line" onClick={() => set(true)}>Remove sample data</Btn>
      : <><p>This deletes every shop, order and khata in the app and logs everyone out. It cannot be undone.</p>{real.length > 0 && <><p>These numbers do not start with 1. Go on only if every one of them was used for testing:</p><p><b>{real.join(', ')}</b></p></>}<Btn kind="stop" onClick={async () => { await go(); toast('Sample data removed'); }}>Yes, remove everything</Btn><Btn kind="line" onClick={() => set(false)}>Not yet</Btn></>}</div>;
}
const when = at => new Date(at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
// "Accepted" means the phone's alert service took it. Whether the phone showed it cannot be seen from here.
const alertsOf = s => `Order alerts: ${s.alert_phones ? `on, ${s.alert_phones} ${s.alert_phones === 1 ? 'phone' : 'phones'}` : 'off'}${s.alert_at ? ` · last one ${when(s.alert_at)}: ${{ accepted: 'accepted for delivery', 'phone gone': 'failed, that phone has turned alerts off', 'no answer': 'failed, the alert service did not answer' }[s.alert_result] || `failed, the alert service ${s.alert_result}`}` : ''}`;
function Report({ r, act }) {
  const [sure, set] = useState(false);
  return <div className="card gold"><h3>Order {r.id} · {rs(r.total)} · {{ cash: 'cash', upi: 'UPI', khata: 'khata' }[r.method]}</h3><p>The shop finished this order without the customer's code. The customer says the items did not arrive.</p>
    <small>Finished {when(r.finished)} · reported {when(r.at)}</small><small>{r.fulfilment === 'pickup' ? 'Pick up from the shop' : `Home delivery: ${r.address}`}</small>
    <div className="two"><a className="btn line" href={`tel:${r.customer_phone}`}>Call customer</a><a className="btn line" href={`tel:${r.shop_phone}`}>Call shop</a></div><small>Customer: {r.customer}, {r.customer_phone}<br />Shop: {r.shop}, {r.shop_phone}</small>
    {!sure ? <Btn kind="line" onClick={() => set(true)}>Mark as settled</Btn> : <><p>Settled with both sides? It leaves this list, and the customer sees that the team has closed it.</p><Btn onClick={async () => { await act(api('POST', `/team/reports/${r.id}/close`)); toast('Settled'); }}>Yes, it is settled</Btn><Btn kind="line" onClick={() => set(false)}>Not yet</Btn></>}</div>;
}
function Shop({ s, act }) {
  const set = b => act(api('POST', `/team/shops/${s.id}`, b));
  return <div className={`card ${s.status === 'pending' ? 'gold' : ''}`}><div className="row"><div className="grow"><h3>{s.name}</h3><small>{s.landmark}, {s.locality}</small><small>{s.owner} · {s.phone} · {s.items} items · {s.has_location ? 'location saved' : 'no location yet'}</small><small>{alertsOf(s)}</small></div><span className={`tag ${s.status === 'approved' ? 'ok' : ''}`}>{{ pending: 'Waiting', approved: 'Approved', stopped: 'Hidden' }[s.status]}</span></div>
    {s.status === 'approved' ? <><small>{s.name_hi} · {s.landmark_hi || 'landmark needs Hindi'}</small><Btn kind="stop" onClick={() => set({ status: 'stopped' })}>Hide from customers</Btn></> : null}
    {(s.status !== 'approved' || !s.name_hi || !s.landmark_hi) && <Form label={s.status === 'approved' ? 'Save Hindi names' : 'Approve shop'} onSubmit={async f => { await set({ ...f, status: 'approved' }); toast('Saved'); }}><Field label="Shop name in Hindi" name="name_hi" maxLength={60} required defaultValue={s.name_hi} /><Field label="Landmark in Hindi" name="landmark_hi" maxLength={100} required defaultValue={s.landmark_hi} /></Form>}</div>;
}
const App = () => <><Toaster />{token.use() ? <Team /> : <Login />}</>;
createRoot(document.getElementById('root')).render(<App />);
