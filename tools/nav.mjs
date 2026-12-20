// Works out where people can walk and saves it, so neither a player nor the server waits for it.
// Run after changing the map: npm test fails until you do.
//   node tools/nav.mjs
import { writeFileSync } from 'node:fs';
import { World } from '../shared/world.js';
import { Nav } from '../shared/nav.js';

const nav = new Nav(new World()), text = JSON.stringify(nav.save());
writeFileSync(new URL('../shared/ways.json', import.meta.url), `${text}\n`);
console.log(`${nav.nodes.length} places, ${nav.spots.length} to come back at, ${(text.length / 1000).toFixed(0)} KB`);
