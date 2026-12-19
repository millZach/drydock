// Grey dry dock, 72 x 44 m. The layout is data: the server builds collision from it and the client
// builds the visible meshes from the same list, so what you see is what stops a bullet.
//
// Axes: x runs along the dock (spawns at either end), z across it, y up. Floor is y = 0.
// Everything placed with pair() is repeated turned 180 degrees, so both ends are identical.

const solids = [];

/** Axis-aligned box (optionally turned by ry). x, z = centre, y = underside. */
function box(x, y, z, w, h, d, mat, ry = 0) {
  solids.push({ kind: 'box', x, y, z, w, h, d, mat, ry });
}
/** Solid wedge climbing along x from (x0, y0) to (x1, y1). */
function ramp(x0, x1, z0, z1, y0, y1, mat) {
  solids.push({ kind: 'ramp', x0, x1, z0, z1, y0, y1, mat });
}
function pair(fn) {
  const from = solids.length;
  fn();
  for (const s of solids.slice(from)) {
    if (s.kind === 'box') solids.push({ ...s, x: -s.x, z: -s.z });
    else solids.push({ ...s, x0: -s.x0, x1: -s.x1, z0: -s.z1, z1: -s.z0 });
  }
}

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

// ---- the ship: two hull sections on keel blocks, with a gap amidships joining the lanes
pair(() => {
  box(12.75, 2.6, 0, 18.5, 5.9, 10, 'steel');
  box(23.5, 3.4, 0, 3, 5.1, 6, 'steel');
  for (const x of [5.5, 10.5, 15.5, 20.5]) box(x, 0, 0, 1.4, 2.6, 1.4, 'timber');
  for (const x of [8, 13, 18]) { box(x, 0, 3.6, 0.8, 2.6, 0.8, 'timber'); box(x, 0, -3.6, 0.8, 2.6, 0.8, 'timber'); }
  box(13, 8.5, 0, 2.4, 1.1, 2.4, 'crate');           // the only cover on deck
});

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
  box(29.5, 0, 0, 0.5, 3, 7, 'steel');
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

export const SOLIDS = solids;

/** Materials a mag grip holds on to. */
export const GRIPPABLE = new Set(['steel', 'container', 'crane']);

/** Spawn points per end. yaw 0 looks along -z, so +x players look toward -x. */
const end = (sx) => [
  [33, 0, -11], [33, 0, 0], [33, 0, 11], [34, QUAY, 19.4], [34, QUAY, -19.4],
].map(([x, y, z]) => ({ x: x * sx, y, z: z * sx, yaw: sx > 0 ? Math.PI / 2 : -Math.PI / 2 }));
export const SPAWNS = [end(1), end(-1)];

/** Paths the practice targets walk. */
export const TARGET_PATHS = [
  [[2, 0, 11], [-2, 0, 8]],
  [[22, 0, 8], [13, 0, 13]],
  [[-12, 0, 12], [-22, 0, 14]],
  [[0.2, BRIDGE, -12], [0.2, BRIDGE, 12]],
  [[-11.5, QUAY, 20], [-24, QUAY, 20]],
  [[-14, 0, -9], [-24, 0, -11]],
  [[14, QUAY, -18], [-12, QUAY, -18]],
  [[5, 8.5, 3.4], [21, 8.5, 3.4]],
];

const quad = (a, b, c, d) => [a, b, c, a, c, d];

/** Triangles of one solid as [x,y,z] corners, wound counter-clockwise seen from outside. */
export function solidTriangles(s) {
  if (s.kind === 'box') {
    const hw = s.w / 2, hd = s.d / 2, c = Math.cos(s.ry), n = Math.sin(s.ry);
    const p = (x, y, z) => [s.x + x * c + z * n, s.y + y, s.z - x * n + z * c];
    const a = p(-hw, 0, -hd), b = p(hw, 0, -hd), d = p(hw, 0, hd), e = p(-hw, 0, hd);
    const A = p(-hw, s.h, -hd), B = p(hw, s.h, -hd), D = p(hw, s.h, hd), E = p(-hw, s.h, hd);
    return [
      ...quad(E, D, B, A), ...quad(a, b, d, e),
      ...quad(e, d, D, E), ...quad(b, a, A, B),
      ...quad(d, b, B, D), ...quad(a, e, E, A),
    ];
  }
  const { x0, x1, z0, z1, y0, y1 } = s;
  const a = [x0, y0, z0], b = [x0, y0, z1], c = [x1, y0, z0], d = [x1, y0, z1], C = [x1, y1, z0], D = [x1, y1, z1];
  const tris = [...quad(a, b, D, C), ...quad(a, c, d, b), ...quad(c, C, D, d), a, C, c, b, d, D];
  // the list above is wound for x1 > x0; a ramp climbing toward -x needs it flipped
  if (x1 < x0) for (let i = 0; i < tris.length; i += 3) [tris[i + 1], tris[i + 2]] = [tris[i + 2], tris[i + 1]];
  return tris;
}
