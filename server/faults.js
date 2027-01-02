// What broke, for the team page. Messages can carry something a person typed, so anything in quotes, any longer number and
// any Hindi text is taken out before it is kept.
import crypto from 'node:crypto';
const KEEP = 50;
export const clean = (v, max = 200) => String(v ?? '').replace(/"[^"]*"|'[^']*'|`[^`]*`|“[^”]*”/g, '"…"').replace(/["'`“”].*$/s, m => m.startsWith('"…"') ? m : '…').replace(/[^\x20-\x7E…]+/g, '…').replace(/\S+@\S+\.\w+/g, '…').replace(/\d[\d\s-]{3,}\d/g, '#').slice(0, max);
export function note(db, at, side, what, where) {
  // The line of code stays whole, because it is what finds the mistake. Order and shop numbers go.
  const line = /(?:^| )([\w.-]{1,60}(?::\d{1,7}){1,2})$/.exec(String(where ?? ''))?.[1] || '';
  const w = clean(what) || 'Unknown', p = `${clean(String(where ?? '').slice(0, 200).replace(line, ''), 120).replace(/\d+/g, '#').trim()} ${line}`.trim(), key = crypto.createHash('sha256').update(`${side}|${w}|${p}`).digest('hex').slice(0, 24);
  db.prepare('INSERT INTO faults VALUES(?,?,?,?,1,?,?) ON CONFLICT(key) DO UPDATE SET n=n+1,last=excluded.last').run(key, side, w, p, at, at);
  db.prepare('DELETE FROM faults WHERE key NOT IN (SELECT key FROM faults ORDER BY last DESC LIMIT ?)').run(KEEP);
}
