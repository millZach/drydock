// Hill Town: white houses stacked up a steep hillside, 62 x 50 m and five terraces of 3 m, from the harbour square (y = 0) to the
// church terrace (y = 12) with the belfry above it. The layout is data, like the dock's: see build.js.
//
// Axes: x runs along the hill (a start at either side), z across it: the sea is at z = 25, the church at z = -25. y up.
// Left and right are mirror images, so everything off the middle is written once, for x > 0.
//
// Walls stand on whole metres, because people are looked for at the half metres between them (nav.js).

import { layout, quad } from './build.js';
import ways from './hilltown.ways.json' with { type: 'json' };

const { solids, box, block, ramp, climb, mesh, mirror } = layout();

const T = 0.3;                                       // thickness of a wall you can be on both sides of
const roofs = [];                                    // where nobody comes back to life: on or in a building
/** Two heights other code asks for: the belfry's floor, and the roof beside it, 4.5 m above the church square. */
export const BELFRY = 19.5, LEDGE = 16.5;

/** A piece of terrace: stone to just below its top, and paved. */
const ground = (x0, x1, z0, z1, y) => { block(x0, x1, z0, z1, 0, y - 0.2, 'stone'); block(x0, x1, z0, z1, y - 0.2, y, 'paving'); };
/** A house nobody can enter: plaster with a flat roof to walk on. */
const house = (x0, x1, z0, z1, y0, y1) => { block(x0, x1, z0, z1, y0, y1 - 0.25, 'plaster'); block(x0, x1, z0, z1, y1 - 0.25, y1, 'roof'); roofs.push([x0, x1, z0, z1]); };
const kerb = (x0, x1, z0, z1, y, h = 0.45) => block(x0, x1, z0, z1, y, y + h, 'parapet');

/**
 * A wall with openings, its middle on the line from a to b (`across`: along z, at x = at). An opening is
 * [where its middle is, width, underside, top], the heights above y0.
 */
function wall(across, at, a, b, y0, y1, openings = [], mat = 'plaster') {
  const put = (p, q, lo, hi) => { if (q - p > 1e-6 && hi - lo > 1e-6) across ? block(at - T / 2, at + T / 2, p, q, lo, hi, mat) : block(p, q, at - T / 2, at + T / 2, lo, hi, mat); };
  let from = a;
  for (const [mid, width, sill, top] of openings.slice().sort((p, q) => p[0] - q[0])) {
    put(from, mid - width / 2, y0, y1); put(mid - width / 2, mid + width / 2, y0, y0 + sill); put(mid - width / 2, mid + width / 2, y0 + top, y1); from = mid + width / 2;
  }
  put(from, b, y0, y1);
}
const DOOR = 2.2, SILL = 1, HEAD = 2.1;
const door = (mid, width = 1.2) => [mid, width, 0, DOOR], pane = (mid, width = 1.2) => [mid, width, SILL, HEAD];

/** The low wall beside a flight of stairs from (z0, y0) to (z1, y1), as high above every step and solid down to y0. */
function flank(x0, x1, z0, z1, y0, y1, h = 0.9) {
  const a = [x0, y0, z0], b = [x1, y0, z0], c = [x1, y0, z1], d = [x0, y0, z1], A = [x0, y0 + h, z0], B = [x1, y0 + h, z0], C = [x1, y1 + h, z1], D = [x0, y1 + h, z1];
  mesh([...quad(a, d, c, b), ...quad(A, B, C, D), ...quad(a, b, B, A), ...quad(b, c, C, B), ...quad(c, d, D, C), ...quad(d, a, A, D)], 'parapet');
}

/** A wooden fishing boat on two chocks, pointed at both ends. */
function boat(x, y, z, ry, l = 5.6, w = 2, h = 0.95) {
  const c = Math.cos(ry), n = Math.sin(ry), up = y + 0.2, plan = [[-1, 0], [-0.62, 0.36], [0, 0.5], [0.62, 0.36], [1, 0], [0.62, -0.36], [0, -0.5], [-0.62, -0.36]];
  const ring = (k, g, t) => plan.map(([a, b]) => { const p = a * l / 2 * k, q = b * w * g; return [x + p * c + q * n, up + t + Math.abs(a) ** 3 * t * 0.25, z - p * n + q * c]; });
  const low = ring(0.82, 0.55, 0), top = ring(1, 1, h), tris = [], N = plan.length;
  for (let i = 0; i < N; i++) { const j = (i + 1) % N; tris.push(low[i], low[j], top[j], low[i], top[j], top[i]); }
  for (let i = 1; i + 1 < N; i++) tris.push(top[0], top[i], top[i + 1], low[0], low[i + 1], low[i]);
  mesh(tris, 'boat');
  for (const s of [-1, 1]) box(x + s * c * l * 0.25, y, z - s * n * l * 0.25, 0.3, 0.3, 1.3, 'timber', ry);
}

/** A thin sloping roof from its edge at (z0, y0) up to the wall at (z1, y1), the heights of its upper side. */
function lean(x0, x1, z0, z1, y0, y1, t, mat) {
  const [a, b, c, d] = [[x0, y0 - t, z0], [x1, y0 - t, z0], [x1, y1 - t, z1], [x0, y1 - t, z1]], [A, B, C, D] = [a, b, c, d].map(([x, y, z]) => [x, y + t, z]);
  mesh([...quad(a, d, c, b), ...quad(A, B, C, D), ...quad(a, b, B, A), ...quad(b, c, C, B), ...quad(c, d, D, C), ...quad(d, a, A, D)], mat);
}

// ---- what the town stands on
block(-32, 32, -26, 25, -1, 0, 'quay');
ground(-7, 7, 5, 14, 3); ground(-4, 4, -4, 5, 6); ground(-4, 4, -13, -4, 9); ground(-3, 3, -25, -13, 12);
mirror(() => {
  ground(7, 13, 11, 14, 3); ground(13, 16, 6, 14, 3); ground(16, 25, 2, 11, 3); ground(25, 31, 4, 12, 3);
  ground(4, 16, -4, 6, 6); ground(16, 17, 2, 8, 6); ground(16, 25, -1, 2, 6); ground(25, 31, -6, 4, 6);
  ground(4, 16, -12, -4, 9); ground(16, 25, -12, -1, 9); ground(25, 31, -14, -6, 9);
  ground(3, 25, -25, -12, 12); ground(25, 31, -25, -14, 12); ground(16, 18, -12, -10, 12);
});

// ---- the long stair, from the harbour square to the belfry's gate, four flights on one line
climb(-3, 3, 19, 14, 0, 3, 'steps');
climb(-3, 3, 10, 5, 3, 6, 'steps');
climb(-3, 3, 1, -4, 6, 9, 'steps');
climb(-3, 3, -8, -13, 9, 12, 'steps');
mirror(() => { flank(3, 3.4, 19, 14, 0, 3); flank(3, 3.4, 10, 5, 3, 6); });

// ---- the other ways up, none in sight of the next
mirror(() => {
  climb(25, 28, 17, 12, 0, 3, 'steps'); climb(28, 31, 9, 4, 3, 6, 'steps'); climb(25, 28, -1, -6, 6, 9, 'steps'); climb(28, 31, -9, -14, 9, 12, 'steps');      // the edge of town, from side to side
  climb(13, 16, 1, -4, 6, 9, 'steps');                 // an alley between the houses on the market street
  ramp(23, 18, -12, -10, 9, 12, 'steps');              // out of the garden
});

// ---- houses nobody can enter. A one-storey roof lies level with the terrace above it, and is walked on
mirror(() => {
  house(7, 13, 6, 11, 0, 6);                           // on the promenade over the harbour square
  house(16, 25, 11, 15, 0, 6);
  house(3, 13, -4, 0, 6, 9);                           // along the market street
  house(3, 13, -12, -8, 9, 12);                        // under the church terrace
  house(19, 25, -8, -4, 9, 12);                        // in the garden
  lean(19.4, 24.6, -2.54, -4, 11.2, 11.815, 0.14, 'tile');      // the tiled canopy along its front: it hides whoever stands under it
});
/** The edge of town: houses too tall for anybody to get onto. */
const tall = (x0, x1, z0, z1, y0, y1) => block(x0, x1, z0, z1, y0, y1, 'plaster');
mirror(() => {
  tall(16, 25, -25, -20, 12, 22); tall(24, 31, 20, 25, 0, 13);
  for (const [z0, z1, y] of [[12, 25, 13], [4, 12, 16], [-6, 4, 19], [-14, -6, 20], [-25, -14, 22]]) tall(31, 32, z0, z1, 0, y);
  tall(7, 32, -26, -25, 0, 22);
});

// ---- garden walls, too high to look over
mirror(() => {
  wall(true, 25, -12, -6, 9, 12.6, [door(-9, 1.4)]); wall(true, 25, -20, -12, 12, 14.4, [[-17, 2, 0, 2.4]]); wall(true, 25, -1, 0.2, 6, 8.4); wall(false, -14, 25, 28, 12, 14.4);
  wall(true, 28, -14, -11, 9, 14.4); wall(false, -6, 28, 31, 9, 11.4);
});

// ---- the boathouse on the quay: in from the square, out to the alley behind it or to the water
mirror(() => {
  wall(true, 15, 17 - T / 2, 23 + T / 2, 0, 2.75, [door(18.5, 1.6), pane(21, 1.6)]); wall(true, 22, 17 - T / 2, 23 + T / 2, 0, 2.75);
  wall(false, 17, 15 + T / 2, 22 - T / 2, 0, 2.75, [door(19.5)]); wall(false, 23, 15 + T / 2, 22 - T / 2, 0, 2.75, [pane(17), door(20.5)]);
  block(15 - T / 2, 22 + T / 2, 17 - T / 2, 23 + T / 2, 2.75, 3, 'roof'); roofs.push([15, 22, 17, 23]);
  block(16.8, 19.4, 19.7, 20.9, 0, 1.15, 'crate');
});

// ---- the tall house between the first street and the market street: a door on each, and its own stair inside
mirror(() => {
  wall(true, 17, 2 - T / 2, 8 + T / 2, 3, 5.75); wall(true, 25, 2 - T / 2, 8 + T / 2, 3, 5.75, [door(6.5)]);
  wall(false, 2, 17 + T / 2, 25 - T / 2, 3, 5.75); wall(false, 8, 17 + T / 2, 25 - T / 2, 3, 5.75, [pane(18.5), door(20.5), pane(23)]);
  const z = 3.85, lo = 2 + T / 2, hi = 8 - T / 2, l = 17 + T / 2, r = 25 - T / 2;
  ramp(18, 23, lo, z, 3, 6, 'steps');
  block(l - T, r + T, z, hi + T, 5.75, 6, 'timber'); block(l - T, 19.3, lo - T, z, 5.75, 6, 'timber'); block(23, r + T, lo - T, z, 5.75, 6, 'timber'); block(19.3, 23, lo - T, lo, 5.75, 6, 'timber');
  wall(true, 17, 2 - T / 2, 8 + T / 2, 6, 8.75, [door(6.5)]); wall(true, 25, 2 - T / 2, 8 + T / 2, 6, 8.75, [door(3.5)]);
  wall(false, 2, l, r, 6, 8.75, [pane(18.5)]); wall(false, 8, l, r, 6, 8.75, [pane(18.5), pane(21), pane(23.5)]);
  block(l - T, r + T, lo - T, hi + T, 8.75, 9, 'roof'); roofs.push([17, 25, 2, 8]);
});

// ---- the belfry: a gatehouse over the top of the long stair, with a wing on either side. A stair climbs to each wing's roof and on to
// the bells, which are open to all sides. From the ground only a recoil jump reaches that roof
block(-2.5, 2.5, -18, -13, 14.9, BELFRY, 'plaster');
mirror(() => {
  block(1.5, 2.5, -18, -13, 12, 14.9, 'plaster');
  for (const z of [-18, -13.45]) block(2.05, 2.5, z, z + 0.45, BELFRY, 22.7, 'plaster');
  house(2.5, 8, -18, -13, 12, LEDGE); ramp(7, 2.5, -16.5, -14.5, LEDGE, BELFRY, 'steps');
  ramp(12, 4.5, -20, -18, 12, LEDGE, 'steps'); block(2.5, 4.5, -20, -18, 12, LEDGE, 'stone');
});
kerb(-2.05, 2.05, -13.15, -13, BELFRY);
{
  const r = 2.75, y = 23.1, c = [[-r, y, -15.5 + r], [r, y, -15.5 + r], [r, y, -15.5 - r], [-r, y, -15.5 - r]], top = [0, y + 4.4, -15.5];
  block(-r, r, -15.5 - r, -15.5 + r, 22.7, y, 'stone');
  mesh([...c.flatMap((p, i) => [p, c[(i + 1) % 4], top]), c[0], c[2], c[1], c[0], c[3], c[2]], 'tile');       // too steep to stand on
}
box(0, 21.75, -15.5, 0.9, 0.95, 0.9, 'bell');

// ---- the church, seen from its square
block(-7, 7, -25, -24, 12, 24, 'church');

// ---- cover
box(0, 0, 22, 2.2, 0.9, 2.2, 'stone', Math.PI / 4);
mirror(() => {
  boat(8.5, 0, 20.5, 0.5); block(8.9, 10.3, 14, 14.45, 0, 0.69, 'crate'); box(12.8, 0, 15.2, 1.3, 1.15, 1.3, 'crate', 0.2); block(12, 14, 23, 25, 0, 2.1, 'crate');
  box(23.4, 0, 17.4, 1.2, 1.15, 1.2, 'crate'); block(27, 28.6, 0.4, 2.2, 6, 8.4, 'plaster');
  box(11, 3, 12.6, 2.4, 0.8, 0.9, 'planter'); box(22.5, 3, 10.6, 1.6, 1, 0.7, 'planter');
  box(7.5, 6, 3, 3.2, 1.1, 1.2, 'stall'); box(12.2, 6, 4.6, 1.2, 1.15, 1.2, 'crate');
  box(12, 6, 10, 0.8, 1.5, 0.8, 'plaster'); wall(true, 21, 12, 14.4, 6, 8.1);
  box(5.4, 9, -1.4, 0.8, 1.5, 0.8, 'plaster'); box(10.5, 12, -10, 0.8, 1.5, 0.8, 'plaster'); wall(true, 21, 3.5, 8, 9, 11.1);
  box(7.5, 9, -6, 2.2, 0.8, 1.2, 'planter'); box(7.5, 9.8, -6, 0.24, 1.5, 0.24, 'trunk');
  box(6.5, 12, -21, 1.5, 0.8, 1.5, 'planter'); box(6.5, 12.8, -21, 0.24, 1.5, 0.24, 'trunk'); block(26.6, 27.8, -18.6, -15.6, 12, 14.3, 'plaster');
});

// ---- the edges. Nobody gets past them at any height: the unseen part stands a finger's breadth behind the wall below it
block(-32, 32, 25, 26, -1, 45, 'bound');
block(-32, 32, -26, -25.01, 12, 45, 'bound'); block(-7, 7, -25, -24.01, 24, 45, 'bound');
mirror(() => block(31.01, 32, -26, 25, 13, 45, 'bound'));

const LEVELS = [0, 3, 6, 9, 12];
/** Where a match starts, per side: at the edge of town beside a stair, one on every terrace, facing the way out. The last number
 *  is half turns from uphill (along -z). */
const start = (sx) => [
  [29.5, 0, 14.5, 0.75], [26.5, 3, 5.5, 0.7], [29.5, 6, -4.5, 0.88], [26.5, 9, -12.5, 0.88], [29.5, 12, -23.5, 0.88],
].map(([x, y, z, turn]) => ({ x: x * sx, y, z, yaw: sx * turn * Math.PI }));

export default {
  id: 'hilltown', name: 'Hill Town', open: false, solids, ways,
  spawns: [start(1), start(-1)],
  grid: { x: 30.5, z: 24.5, top: 22 },
  /** In a street, a yard or a square: not on a stair, a roof or in a house, and not in the middle, where everybody looks. */
  rest: (n) => LEVELS.some((y) => Math.abs(n.y - y) < 0.05) && Math.abs(n.x) > 4 && !roofs.some(([x0, x1, z0, z1]) => Math.abs(n.x) > x0 && Math.abs(n.x) < x1 && n.z > z0 && n.z < z1),
  leaps: 2.5,
  high: 12.5,
};
