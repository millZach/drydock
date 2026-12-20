// What a map is made of. Every map in this folder is one object:
//   id, name     how the code and the players call it
//   solids       everything that stops a person or a bullet, from layout() below. Axes: x and z level, y up, in metres
//   spawns       two lists of { x, y, z, yaw }, as long as each other: where a match starts. The same place in both lists is an equal start,
//                and no place in one list can see a place in the other
//   grid         { x, z, top }: people walk inside -x..x, -z..z (each a whole number and a half), and no floor is above top
//   rest(n)      may somebody come back to life at this walkable place { x, y, z }?
//   leaps        above this height bots also look for jumps from one roof to the next
//   high         a bot that wants to be up high goes above this; 4 unless the map says otherwise
//   ways         what tools/nav.mjs saved for it, or null while it is being drawn
export const quad = (a, b, c, d) => [a, b, c, a, c, d];

/** The same triangles wound the other way round. */
const swap = (tris) => tris.map((_, i) => tris[i % 3 === 0 ? i : i % 3 === 1 ? i + 1 : i - 1]);

export function layout() {
  const solids = [];
  /** Axis-aligned box (optionally turned by ry). x, z = centre, y = underside. */
  function box(x, y, z, w, h, d, mat, ry = 0) {
    solids.push({ kind: 'box', x, y, z, w, h, d, mat, ry });
  }
  /** The same box by where it begins and ends. */
  const block = (x0, x1, z0, z1, y0, y1, mat) => box((x0 + x1) / 2, y0, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, mat);
  /** Solid wedge climbing along x from (x0, y0) to (x1, y1). */
  function ramp(x0, x1, z0, z1, y0, y1, mat) {
    solids.push({ kind: 'ramp', x0, x1, z0, z1, y0, y1, mat });
  }
  /** The same along z, from (z0, y0) to (z1, y1): it has `along: 'z'`. */
  function climb(x0, x1, z0, z1, y0, y1, mat) {
    solids.push({ kind: 'ramp', along: 'z', x0, x1, z0, z1, y0, y1, mat });
  }
  /** Any closed shape, as triangles wound counter-clockwise seen from outside. */
  function mesh(tris, mat) { solids.push({ kind: 'mesh', tris, mat }); }
  /** Everything placed inside is repeated turned 180 degrees, so both ends are identical. */
  function pair(fn) {
    const from = solids.length;
    fn();
    for (const s of solids.slice(from)) {
      if (s.kind === 'box') solids.push({ ...s, x: -s.x, z: -s.z });
      else if (s.kind === 'mesh') solids.push({ ...s, tris: s.tris.map(([x, y, z]) => [-x, y, -z]) });
      else solids.push(s.along ? { ...s, x0: -s.x1, x1: -s.x0, z0: -s.z0, z1: -s.z1 } : { ...s, x0: -s.x0, x1: -s.x1, z0: -s.z1, z1: -s.z0 });
    }
  }
  /** Everything placed inside is repeated with left and right swapped, for a map that has an up and a down. */
  function mirror(fn) {
    const from = solids.length;
    fn();
    for (const s of solids.slice(from)) {
      if (s.kind === 'box') solids.push({ ...s, x: -s.x, ry: -s.ry });
      else if (s.kind === 'mesh') solids.push({ ...s, tris: swap(s.tris.map(([x, y, z]) => [-x, y, z])) });
      else solids.push(s.along ? { ...s, x0: -s.x1, x1: -s.x0 } : { ...s, x0: -s.x0, x1: -s.x1 });
    }
  }
  return { solids, box, block, ramp, climb, mesh, pair, mirror };
}

/** Triangles of one solid as [x,y,z] corners, wound counter-clockwise seen from outside. */
export function solidTriangles(s) {
  if (s.kind === 'mesh') return s.tris;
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
  // one that climbs along z is worked out as if it climbed along x, then x and z change places
  if (s.along) return swap(solidTriangles({ ...s, along: null, x0: s.z0, x1: s.z1, z0: s.x0, z1: s.x1 }).map(([x, y, z]) => [z, y, x]));
  const { x0, x1, z0, z1, y0, y1 } = s;
  const a = [x0, y0, z0], b = [x0, y0, z1], c = [x1, y0, z0], d = [x1, y0, z1], C = [x1, y1, z0], D = [x1, y1, z1];
  const tris = [...quad(a, b, D, C), ...quad(a, c, d, b), ...quad(c, C, D, d), a, C, c, b, d, D];
  // the list above is wound for x1 > x0; a ramp climbing toward -x needs it flipped
  if (x1 < x0) for (let i = 0; i < tris.length; i += 3) [tris[i + 1], tris[i + 2]] = [tris[i + 2], tris[i + 1]];
  return tris;
}
