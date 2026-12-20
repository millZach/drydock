// The steps people take at each speed, from motion capture (art/gait.py writes gait.json). Pure numbers, so a test can check that
// a foot on the ground stays where it is. Lengths are in legs, hip to ankle; angles in radians, left and forward positive.
import WAYS from './gait.json' with { type: 'json' };

for (const rows of Object.values(WAYS)) for (const g of rows) g.mid = g.up.reduce((a, b) => a + b) / g.up.length;       // how high the hips are on average

const mix = (a, b, k) => a + (b - a) * k, FOOT = ['x', 'y', 'z', 'toe'], BODY = ['up', 'side', 'hy', 'hp', 'hr', 'cy', 'cp', 'cr'];
const read = (q, u) => { const f = (((u % 1) + 1) % 1) * q.length, i = Math.floor(f); return mix(q[i % q.length], q[(i + 1) % q.length], f - i); };
const between = (rows, v) => { let i = 0; while (i < rows.length - 2 && v > rows[i + 1].v) i++; return [rows[i], rows[i + 1], Math.max(0, Math.min(1, (v - rows[i].v) / (rows[i + 1].v - rows[i].v)))]; };
const one = (n, v, creep) => { const of = (rows) => { const [a, b, k] = between(rows, v); return mix(a[n], b[n], k); }; return mix(of(WAYS.run), of(WAYS.creep), creep); };

/** How far one whole stride carries you, in legs. creep: 0 runs, 1 always keeps a foot down (scoped, crouched). */
export const stride = (v, creep = 0) => one('s', v, creep);

/** The body at one moment of a stride: phase 0 is the left foot furthest ahead, 0.5 the right one. */
export function gait(v, phase, creep = 0) {
  const at = (rows, n, u) => { const [a, b, k] = between(rows, v); return mix(read(a[n], u), read(b[n], u), k); }, get = (n, u) => creep <= 0 ? at(WAYS.run, n, u) : creep >= 1 ? at(WAYS.creep, n, u) : mix(at(WAYS.run, n, u), at(WAYS.creep, n, u), creep);
  const out = { L: {}, R: {} }; for (const n of FOOT) { out.L[n] = get(n, phase); out.R[n] = get(n, phase + 0.5); } for (const n of BODY) out[n] = get(n, phase); out.bob = out.up - one('mid', v, creep); return out;
}
