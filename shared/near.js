// Puts open shops first, then the nearest, then the same locality. Used by the server for people who have
// signed up, and on the phone itself before that, so a visitor's position never leaves their phone.
const metres = (a, b) => { const r = x => x * Math.PI / 180, h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2; return Math.round(12742000 * Math.asin(Math.sqrt(h))); };
export const nearest = (shops, at) => shops
  // A very rough phone position would give a misleading distance, so it is ignored.
  .map(s => ({ ...s, distance: at?.lat != null && at.accuracy <= 1000 && s.lat !== null ? metres(at, s) : null }))
  .sort((a, b) => b.is_open - a.is_open || (a.distance ?? Infinity) - (b.distance ?? Infinity) || b.same - a.same || 0);
