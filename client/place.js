// One map as it is drawn: its models, scans, sky, light and shadows. client/maps/<id>.json says what they are (docs/hilltown.md
// lists the parts); a map nobody has dressed yet is drawn plain. load() brings a map into this computer's memory, as many as there
// are. show() puts one on the graphics card, which has room for one at a time, and hide() takes it off again.
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { recordings } from './audio.js';
import { FILES } from './files.js';
import { openLight, readLight } from './light.js';
import { readModel } from './model.js';
import { plainMesh } from './plain.js';
import { makeSea } from './sea.js';
import { Scans } from './surface.js';
import { unpack } from './unpack.js';

const TOLD = import.meta.glob('./maps/*.json', { eager: true, import: 'default' }), told = (name) => TOLD[`./maps/${name}.json`];
const files = new Map();          // path -> what came, for all maps together: some scans and sounds belong to more than one
const box = ([a, b]) => new THREE.Box3(new THREE.Vector3(...a), new THREE.Vector3(...b));

/** What a map looks like, from its file. Whatever that leaves out comes from the solids, and without a file the light is the dock's. */
export function lookOf(map) {
  const { _about, dressed, ...own } = told(map.id) ?? {}, from = own.light ? map.id : 'dock', { sets: means, sky: air } = told(`${from}.surfaces`), { x, z } = map.grid;
  const bare = !own.models?.length || dressed ? plainMesh(map, dressed && box(dressed)) : null, all = bare?.geometry.boundingBox;      // drawn plain
  const people = own.people ? box(own.people) : box([[-x - 1, all.min.y, -z - 1], [x + 1, all.max.y + 3, z + 1]]);
  return {
    models: [], scenery: [], sets: {}, materials: {}, light: told(from).light, sea: null, fly: [x - 2.5, people.max.y + 1, z - 1.5], ...own,
    from, means, air, bare, people, sounds: told(`${map.id}.sounds`) ?? null, near: own.near ? box(own.near) : all, far: own.far ? box(own.far) : all,
  };
}

export class Place {
  /** full: the player wants the scans at full size. there() is called once everything is loaded. */
  constructor(map, full, there = () => {}) {
    const look = this.look = lookOf(map);
    Object.assign(this, { map, full, there, group: new THREE.Group(), solid: [], scans: new Scans(look, full), ready: false, hurry: false, part: 0 });
    this.meshes = new Array(look.models.length);
  }

  /** A file, from the network the first time and from memory after that. */
  file(path) {
    let f = files.get(path); if (f) return f;
    f = fetch(`${FILES}${path}`).then((r) => { if (!r.ok) throw new Error(`${path}: ${r.status}`); return r.blob(); });
    files.set(path, f); f.catch(() => files.delete(path));
    return f;
  }
  async bytes(path, rest) { const b = await (await this.file(path)).arrayBuffer(); files.delete(path); return unpack(b, rest); }

  /**
   * Everything that can be done without the graphics card. With `rest` it is background work: two files at a time, and
   * `await rest()` before every piece, which is a few milliseconds. Asking again without it ends that consideration.
   */
  load(rest) { if (!rest) this.hurry = true; return (this.loading ??= this.bring(rest).then(() => { this.ready = true; this.there(); }, (e) => { this.loading = null; throw e; })); }

  async bring(rest) {
    const { look, scans } = this, { models } = look, wait = () => (this.hurry ? null : rest()); let done = 0;
    const jobs = [
      ...models.map((name, i) => async () => { this.meshes[i] = (await readModel(await this.bytes(`models/${name}.bin`, wait), wait)).meshes; }),
      ...(models.length ? [async () => { this.light = await readLight(await this.bytes(`models/${look.from}.light.bin`, wait), wait); }] : []),
      ...[`textures/${look.from}.sky.avif`, ...scans.files('.1k.avif')].map((f) => () => this.file(f)),
      ...recordings(look.sounds).map((n) => () => this.file(`audio/${n}.ogg`).catch(() => {})),                       // a map can do without
    ], all = jobs.length;
    await Promise.all(Array.from({ length: rest ? 2 : all }, async () => { while (jobs.length) { const job = jobs.shift(); if (!this.hurry) await rest(); await job(); this.part = ++done / all; } }));
    if (!models.length) this.light = openLight(look);
    if (!this.hurry) await this.index(wait);
  }

  /** Into the scene and onto the graphics card. view lends the renderer, the daylight and the three materials. */
  async show({ renderer, scene, day, mat, paint, leaf }) {
    const { look, group } = this;
    const [, , sky] = await Promise.all([this.load(), this.scans.show(renderer, (f) => this.file(f)), this.file(`textures/${look.from}.sky.avif`)]);
    if (!group.children.length) this.build(mat, paint, leaf);
    day.set(look, this.light); await day.sky(scene, sky); scene.add(group);
  }

  build(mat, paint, leaf) {
    const { look, group } = this, add = (o) => { o.matrixAutoUpdate = false; group.add(o); };
    look.models.forEach((name, i) => {
      for (const { geometry, decal, thin } of this.meshes[i]) {
        const o = new THREE.Mesh(geometry, decal ? paint : thin ? leaf : mat); if (decal) o.layers.set(1); else if (!look.scenery.includes(name)) this.solid.push(geometry);
        add(o);
      }
    });
    if (look.bare) { this.solid.push(look.bare.geometry); add(look.bare); }
    if (look.sea) add(makeSea(look.sea));
  }

  /** Search trees for the art, so a bullet hole sits on the surface you see. */
  async index(rest) {
    const { look, meshes } = this, all = meshes.flatMap((m, i) => (look.scenery.includes(look.models[i]) ? [] : m.filter((v) => !v.decal).map((v) => v.geometry)));
    for (const g of all) if (!g.boundsTree) { await rest(); g.boundsTree = new MeshBVH(g, { indirect: true }); }
  }

  /** The full-size scans, in place of the half-size ones. True when they are there, false when the map was put away before that. */
  async sharpen({ renderer }, rest) { return !this.full || this.scans.sharpen(renderer, (f) => this.file(f), rest); }

  /** Only fetch them, for later. */
  async stock(rest) { if (this.full) for (const f of this.scans.files('.avif')) { await rest(); await this.file(f); } }

  hide({ scene, day }) {
    scene.remove(this.group); this.group.traverse((o) => o.geometry?.dispose());
    this.scans.hide(); day.clear();
  }
}
