// Grey dry dock, 72 x 44 m. The layout is data: the server builds collision from it and the client
// builds the visible meshes from the same list, so what you see is what stops a bullet.
//
// Axes: x runs along the dock (spawns at either end), z across it, y up. Floor is y = 0.

import { layout } from './build.js';
import ways from './dock.ways.json' with { type: 'json' };

const { solids, box, ramp, mesh, pair } = layout();

export const QUAY = 4.5;
export const BRIDGE = 10;
const CW = 6.06, CH = 2.59, CD = 2.44;   // shipping container

// ---- shell of the dock
box(0, -1, 0, 74, 1, 46, 'floor');
pair(() => {
  box(0, 0, 19.5, 72, QUAY, 5, 'concrete');          // quay along each side
  box(0, 0, 22.5, 74, 6.4, 1, 'wall');
  box(36.5, 0, 0, 1, 6.4, 46, 'wall');
  box(0, 6.4, 22.5, 74, 26, 1, 'bound');             // unseen, keeps players inside
  box(36.5, 6.4, 0, 1, 26, 46, 'bound');
});

// ---- the ship: two hull sections on keel blocks, with a gap amidships joining the lanes.
// An icebreaker, so both ends are spoon shaped and the two halves can be identical.
export const DECK = 8.5;
export const HULL_X = [3.5, 15, 16.5, 18, 19.5, 20.5, 21.5, 22.5, 23.5, 24.3, 25, 25.6];
const cross = (a, b, c) => {
  const u = b.map((v, i) => v - a[i]), w = c.map((v, i) => v - a[i]);
  return [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
};
const clamp01 = (v) => Math.max(0, Math.min(1, v));
/** Half of the hull's outline at x, keel to deck, as [z, y]. Blender models the plating from this too. */
export function hullSection(x) {
  const t = clamp01((x - 15) / 10.6), b = clamp01((x - 15) / 9.2);
  const deck = 0.35 + 4.65 * (1 - t ** 3) ** 0.8, keel = 4.2 * (1 - b * b) ** 0.9;
  const ky = 2.6 + 3.4 * clamp01((x - 21) / 4.6) ** 1.7, turn = 0.15 + 0.85 * t ** 0.8, e = 2 - 0.7 * t;
  const out = [0, 0.12, 0.3, 0.55, 1].map((h) => [keel + (deck - keel) * (1 - (1 - h) ** e), ky + (DECK - ky) * h * turn]);
  return [...out, [deck, DECK]];
}
function hull() {
  const rings = HULL_X.map((x) => {
    const half = hullSection(x);
    return [...half.slice().reverse().map(([z, y]) => [x, y, -z]), ...half.map(([z, y]) => [x, y, z])];
  });
  const n = rings[0].length, first = rings[0], last = rings.at(-1), tris = [];
  const add = (a, b, c) => { if (Math.hypot(...cross(a, b, c)) > 1e-6) tris.push(a, b, c); };   // the stem closes to a line
  for (let i = 0; i + 1 < rings.length; i++) {
    const a = rings[i], b = rings[i + 1];
    for (let j = 0; j < n; j++) { const k = (j + 1) % n; add(a[j], b[j], b[k]); add(a[j], b[k], a[k]); }
  }
  for (let j = 1; j + 1 < n; j++) { add(first[0], first[j], first[j + 1]); add(last[0], last[j + 1], last[j]); }
  mesh(tris, 'steel');
}
pair(() => {
  hull();
  box(23.1, 1, 0, 1.7, 3.2, 0.3, 'steel');           // rudder at one end, ice knife at the other
  box(21.75, 1, 0, 0.3, 1.9, 1.9, 'steel');          // propeller, and the shored plate that mirrors it
  for (const x of [5.5, 10.5, 15.5, 20.5]) box(x, 0, 0, 1.4, 2.6, 1.4, 'timber');
  for (const x of [8, 13, 18]) { box(x, 0, 3.6, 0.8, 2.6, 0.8, 'timber'); box(x, 0, -3.6, 0.8, 2.6, 0.8, 'timber'); }
  box(13, 8.5, 0, 2.4, 1.1, 2.4, 'crate');           // the only cover on deck
});

// ---- the lifting girder runs far above everyone's head
box(0, 15, 0, 2.4, 1.6, 43.8, 'crane');

// ---- gantry crane: the power spot. Sees both lanes and both quays, and is seen from all of them.
box(0, BRIDGE - 0.4, 0, 3, 0.4, 34, 'crane');
pair(() => {
  box(0.75, BRIDGE - 0.4, 19.5, 4.5, 0.4, 5, 'crane');            // landing over the quay
  ramp(14, 3, 20, 22, QUAY, BRIDGE, 'crane');                     // stair up from the quay
  box(1.1, QUAY, 17.5, 0.7, BRIDGE - 0.4 - QUAY, 0.7, 'crane');
  box(-1.1, QUAY, 17.5, 0.7, BRIDGE - 0.4 - QUAY, 0.7, 'crane');
  box(1.44, BRIDGE, 9, 0.12, 0.45, 16, 'crane');                  // kick plates, not real cover
  box(-1.44, BRIDGE, 9, 0.12, 0.45, 16, 'crane');
  box(0.85, BRIDGE, 6, 0.9, 1.1, 1.4, 'crate');
});

// ---- stairs from the floor to the quays, one near each end on both sides
pair(() => {
  ramp(26, 17, 14.8, 17, 0, QUAY, 'concrete');
  box(16, 0, 15.9, 2, QUAY, 2.2, 'concrete');
  ramp(-26, -17, 14.8, 17, 0, QUAY, 'concrete');
  box(-16, 0, 15.9, 2, QUAY, 2.2, 'concrete');
});

// ---- cover in the lanes. Long shots exist, but never the full length of the dock.
pair(() => {
  box(9, 0, 9.5, CW, CH, CD, 'container');
  box(-6, 0, 12.2, CW, CH, CD, 'container', Math.PI / 2);
  box(-15, 0, 8, CW, CH, CD, 'container');
  box(-15, CH, 8, CW, CH, CD, 'container');
  box(28, 0, 10, CW, CH, CD, 'container', Math.PI / 2);
  box(28, CH, 10, CW, CH, CD, 'container', Math.PI / 2);
  box(-28, 0, 9, CW, CH, CD, 'container', Math.PI / 2);
  box(29.5, 0, 0, 0.5, 3.4, 7, 'steel');
  box(2, 0, 14.2, 2.4, 1.15, 1.6, 'crate');
  box(19, 0, 11.6, 1.6, 1.15, 2.4, 'crate');
  box(-21.5, 0, 12.2, 2.4, 1.15, 1.6, 'crate');
  box(0.4, 0, 7.4, 1.2, 1.15, 1.2, 'crate');
});

// ---- cover on the quays
pair(() => {
  box(27, QUAY, 20.3, 2.4, 3.4, 3.4, 'container');
  box(-27, QUAY, 20.3, 2.4, 3.4, 3.4, 'container');
  box(20.5, QUAY, 18.4, 2, 1.15, 1.4, 'crate');
  box(-9, QUAY, 20.6, 3, 2.1, 1.8, 'steel');
  box(-18.5, QUAY, 18.2, 2, 1.15, 1.4, 'crate');
});

/** Where a match starts, per end; after that people come back anywhere out of sight (nav.js). yaw 0 looks along -z, so +x players look toward -x. */
const end = (sx) => [
  [33, 0, -11], [33, 0, 0], [33, 0, 11], [34, QUAY, 19.4], [34, QUAY, -19.4],
].map(([x, y, z]) => ({ x: x * sx, y, z: z * sx, yaw: sx > 0 ? Math.PI / 2 : -Math.PI / 2 }));

export default {
  id: 'dock', name: 'Dry Dock', solids, ways,
  spawns: [end(1), end(-1)],
  grid: { x: 35.5, z: 21.5, top: 25 },
  rest: (n) => Math.abs(n.y) < 0.05 || Math.abs(n.y - QUAY) < 0.05,       // on the floor or a quay, never on the crane, the ship or the stairs
  leaps: QUAY + 1,
};
