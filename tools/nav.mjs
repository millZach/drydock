// Works out where people can walk on a map and saves it, so neither a player nor the server waits for it.
// Run after changing a map: npm test fails until you do.
//   node tools/nav.mjs [dock]          every map when none is named
import { writeFileSync } from 'node:fs';
import { MAPS } from '../shared/maps/index.js';
import { World } from '../shared/world.js';
import { Nav } from '../shared/nav.js';

for (const id of process.argv[2] ? [process.argv[2]] : Object.keys(MAPS)) {
  const nav = new Nav(new World(MAPS[id])), text = JSON.stringify(nav.save());
  writeFileSync(new URL(`../shared/maps/${id}.ways.json`, import.meta.url), `${text}\n`);
  console.log(`${id}: ${nav.nodes.length} places, ${nav.spots.length} to come back at, ${(text.length / 1000).toFixed(0)} KB`);
}
