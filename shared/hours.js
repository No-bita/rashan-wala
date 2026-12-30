// Shop hours are always India time, whatever the phone or server is set to. The same opening and closing time means open all day.
export const indiaTime = at => new Date(at + 19_800_000).toISOString().slice(11, 16);
const minutes = v => Number(v.slice(0, 2)) * 60 + Number(v.slice(3));
// Minutes left until closing: 0 when it is outside the shop's hours, Infinity when it never closes.
export function minutesLeft(opens, closes, at) {
  if (opens === closes) return Infinity;
  const day = 1440, from = v => (minutes(v) - minutes(opens) + day) % day, now = from(indiaTime(at)), end = from(closes);
  return now < end ? end - now : 0;
}
