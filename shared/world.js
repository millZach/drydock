// Collision world: every solid baked into one BVH. Used unchanged by the browser and by Node.
// The capsule push and the walkable lift come from doom-town-zombies' collision.js.
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { SOLIDS, GRIPPABLE, solidTriangles } from './map.js';

const _seg = new THREE.Line3();
const _box = new THREE.Box3();
const _tri = new THREE.Vector3();
const _cap = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _nrm = new THREE.Vector3();
const _ray = new THREE.Ray();

export class World {
  constructor(solids = SOLIDS) {
    const pos = [], owner = [];
    solids.forEach((s, i) => {
      const t = solidTriangles(s);
      for (const v of t) pos.push(...v);
      for (let k = 0; k < t.length / 3; k++) owner.push(i);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    this.solids = solids;
    this.owner = owner;
    this.bvh = new MeshBVH(g);      // adds an index, so triangle order must be read back through it
    this.index = g.index.array;
  }

  /**
   * Push a capsule out of the geometry. `lo`/`hi` are the end points of its core segment and are
   * changed in place. Contacts flatter than `walkable` only lift, so slopes don't push you back.
   * Returns the most upward contact normal, for ground detection.
   */
  capsule(lo, hi, radius, walkable) {
    _seg.start.copy(lo); _seg.end.copy(hi);
    let maxUp = 0;
    for (let iter = 0; iter < 2; iter++) {
      _box.makeEmpty().expandByPoint(_seg.start).expandByPoint(_seg.end).expandByScalar(radius);
      this.bvh.shapecast({
        intersectsBounds: b => b.intersectsBox(_box),
        intersectsTriangle: tri => {
          const dist = tri.closestPointToSegment(_seg, _tri, _cap);
          if (dist >= radius) return;
          if (dist > 1e-5) _dir.subVectors(_cap, _tri).divideScalar(dist);
          else { tri.getNormal(_nrm); _dir.copy(_nrm); }
          if (_dir.y > maxUp) maxUp = _dir.y;
          const depth = radius - dist;
          if (_dir.y >= walkable) {
            const lift = Math.min(depth / _dir.y, radius);
            _seg.start.y += lift; _seg.end.y += lift;
          } else {
            _seg.start.addScaledVector(_dir, depth);
            _seg.end.addScaledVector(_dir, depth);
          }
        },
      });
    }
    lo.copy(_seg.start); hi.copy(_seg.end);
    return maxUp;
  }

  /** Nearest surface along a ray, or null: { dist, nx, ny, nz, solid }. */
  raycast(ox, oy, oz, dx, dy, dz, far) {
    _ray.origin.set(ox, oy, oz); _ray.direction.set(dx, dy, dz);
    const hit = this.bvh.raycastFirst(_ray, THREE.DoubleSide, 0, far);
    if (!hit) return null;
    const n = hit.face.normal;
    const s = n.x * dx + n.y * dy + n.z * dz > 0 ? -1 : 1;
    const solid = this.solids[this.owner[Math.floor(this.index[hit.faceIndex * 3] / 3)]];
    return { dist: hit.distance, nx: n.x * s, ny: n.y * s, nz: n.z * s, solid };
  }

  /** True when nothing stands between two points. */
  clear(ax, ay, az, bx, by, bz) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, d = Math.hypot(dx, dy, dz);
    return d < 1e-4 || !this.raycast(ax, ay, az, dx / d, dy / d, dz / d, d);
  }

  ground(x, y, z, drop) {
    const hit = this.raycast(x, y, z, 0, -1, 0, drop);
    return hit ? y - hit.dist : null;
  }

  /** Nearest grippable wall within reach, or null: { nx, nz }. */
  gripNear(x, y, z, reach) {
    let best = null;
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      const hit = this.raycast(x, y, z, Math.cos(a), 0, Math.sin(a), reach);
      if (hit && Math.abs(hit.ny) < 0.3 && GRIPPABLE.has(hit.solid.mat) && (!best || hit.dist < best.dist)) best = hit;
    }
    return best;
  }
}
