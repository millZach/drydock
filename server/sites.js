// Where on Earth a match should run. These are the places Cloudflare really starts one; asking for South America,
// Africa or the Middle East gets you the nearest of these anyway.
const SITES = { wnam: [37, -121], enam: [39, -77], weur: [50, 4], eeur: [50, 20], 'apac-ne': [35, 138], 'apac-se': [1, 104], oc: [-34, 151] };
const KM = 6371, RAD = Math.PI / 180;

/** Kilometres between two [latitude, longitude]. Somebody whose place is unknown is near everybody. */
export function apart(a, b) {
  if (!a || !b) return 0;
  const s = Math.sin((b[0] - a[0]) * RAD / 2), t = Math.sin((b[1] - a[1]) * RAD / 2);
  return 2 * KM * Math.asin(Math.min(1, Math.sqrt(s * s + Math.cos(a[0] * RAD) * Math.cos(b[0] * RAD) * t * t)));
}

/** The site that is fairest to two people: the one whose further player is the least far away. */
export function between(a, b) {
  const far = ([, at]) => Math.max(apart(a, at), apart(b, at));
  return Object.entries(SITES).reduce((x, y) => (far(y) < far(x) ? y : x))[0];
}
export const isSite = (v) => Object.hasOwn(SITES, v);

/** A place from a request's numbers, or null. */
export function place(lat, lon) {
  const p = [lat, lon].map((v) => (v === null || v === undefined || v === '' ? NaN : Number(v)));
  return p.every(Number.isFinite) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180 ? p : null;
}
