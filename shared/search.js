// Finds "नमक" for namak, "चीनी" for cheeni and "मूंग" for मूँग. Hindi and Roman spellings are both reduced to roughly how the word sounds:
// long and short vowels, breathy letters and nasals count as the same, and "a" only counts at the start of a word.
const CONS = { क: 'k', ख: 'k', ग: 'g', घ: 'g', ङ: 'n', च: 'c', छ: 'c', ज: 'j', झ: 'j', ञ: 'n', ट: 't', ठ: 't', ड: 'd', ढ: 'd', ण: 'n', त: 't', थ: 't', द: 'd', ध: 'd', न: 'n', प: 'p', फ: 'f', ब: 'b', भ: 'b', म: 'm', य: 'i', र: 'r', ल: 'l', व: 'v', श: 's', ष: 's', स: 's', ह: 'h' };
const VOWELS = { अ: 'a', आ: 'a', इ: 'i', ई: 'i', उ: 'u', ऊ: 'u', ऋ: 'ri', ए: 'e', ऐ: 'ai', ऑ: 'o', ओ: 'o', औ: 'au', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'u', 'ृ': 'ri', 'े': 'e', 'ै': 'i', 'ॉ': 'o', 'ो': 'o', 'ौ': 'u', 'ं': 'n', 'ँ': 'n' };
const roman = w => w.replace(/ee|ea/g, 'i').replace(/oo/g, 'u').replace(/chh?/g, 'C').replace(/ck|c|q/g, 'k').replace(/C/g, 'c').replace(/ph/g, 'f').replace(/sh/g, 's').replace(/([kgjtdb])h/g, '$1').replace(/w/g, 'v').replace(/z/g, 'j').replace(/y/g, 'i').replace(/x/g, 'ks');
const tidy = w => w.replace(/m(?=[pb])/g, 'n').replace(/(?!^)a/g, '').replace(/(.)\1+/g, '$1');
// ड़ and ढ़ are written both ways in Roman (gud, gur), so each spelling is kept.
const sound = (w, flap) => tidy(/[\u0900-\u097f]/.test(w) ? [...w.replace(/[डढ]़/g, flap)].map(c => CONS[c] ?? VOWELS[c] ?? (/[a-z0-9]/.test(c) ? c : '')).join('') : roman(w.replace(/[^a-z0-9]/g, '')));
const clean = s => String(s).normalize('NFC').toLowerCase();
export const words = q => clean(q).split(/\s+/).filter(Boolean);
export function prepare(text) {
  const t = clean(text), parts = t.split(/[\s\-/(),.]+/).filter(Boolean);
  return { text: t, sounds: [...new Set(parts.flatMap(w => [sound(w, 'ड'), sound(w, 'र')]))] };
}
export const exact = (p, ws) => ws.every(w => p.text.includes(w));
export const matches = (p, ws) => ws.every(w => { if (p.text.includes(w)) return true; const s = sound(w, 'ड'), short = s.replace(/[aeiou]$/, ''); return s.length > 1 && p.sounds.some(x => x.startsWith(s) || (short.length > 2 && x === short)); }); // mirchi finds मिर्च
