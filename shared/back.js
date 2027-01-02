// The phone's back button. What is on screen is a list: the screens from the first one down, then one LAYER for each open sheet or step.
// The browser's history is kept equal to that list, so the phone's back always means "one up". Each history entry remembers its own list, so a reload keeps it.
// Entries are only added after a tap: Chrome skips the others when the phone's back is pressed.
import { useLayoutEffect, useRef, useSyncExternalStore } from 'react';

const LAYER = '+', hash = () => location.hash.slice(1) || '/', saved = () => history.state?.list || null;
const write = (list, how) => history[how]({ list }, '', '#' + list.findLast(x => x !== LAYER));
if (!saved()) write([hash()], 'replaceState');
let screens = saved().filter(x => x !== LAYER), layers = [], goal = 0, late, due;

// Moves the history to the list, a step at a time. Going back is not instant, so it carries on from `moved`.
function sync() {
  if (goal) return;
  const want = [...screens, ...layers.map(() => LAYER)], have = saved() || []; let same = 0;
  while (same < want.length && want[same] === have[same]) same++;
  if (same === want.length && same === have.length) return;
  const extra = have.length - Math.min(same + 1, want.length);
  if (extra > 0) { goal = have.length - extra; late = setTimeout(() => { goal = 0; write(screens.slice(-1), 'replaceState'); }, 1500); return history.go(-extra); }
  for (let i = same; i < want.length; i++) write(want.slice(0, i + 1), i < Math.max(1, have.length) ? 'replaceState' : 'pushState');
}
// Waits for React, so a sheet that closes and a screen that opens in the same moment are one change.
const soon = () => { clearTimeout(due); due = setTimeout(sync); };
const show = to => { const other = to.at(-1) !== screens.at(-1); screens = to; if (other) dispatchEvent(new Event('hashchange')); soon(); };

addEventListener('popstate', () => {
  const list = saved();
  if (goal) { if (list?.length > goal) return; const there = list?.length === goal; goal = 0; clearTimeout(late); if (there) return sync(); }
  // An address typed by hand or a plain link: a fresh start from there.
  if (!list) { write([hash()], 'replaceState'); return show([hash()]); }
  const to = list.filter(x => x !== LAYER);
  if (to.join() === screens.join()) { while (layers.length > list.length - to.length) layers.pop().close(); return soon(); }
  show(to); scrollTo(0, 0);
});
// Sheets and steps do not survive a reload, so their entries go too.
soon();

export const useScreen = () => useSyncExternalStore(f => (addEventListener('hashchange', f), () => removeEventListener('hashchange', f)), () => screens.at(-1));
// `list` is the screen to open, after the ones that back should lead to.
export const open = list => { show(list); scrollTo(0, 0); };
// One screen up. False if this is the first one, as when a shared link or an alert opened it.
export const up = () => screens.length > 1 && (open(screens.slice(0, -1)), true);
// `n` sheets or steps are open here (true is one). The phone's back calls `close` to shut the last of them.
export function useBack(n, close) {
  const f = useRef(); f.current = close;
  useLayoutEffect(() => {
    if (!+n) return;
    const mine = Array.from({ length: +n }, () => ({ close: () => f.current() })); layers.push(...mine); soon();
    return () => { layers = layers.filter(x => !mine.includes(x)); soon(); };
  }, [+n]);
}
