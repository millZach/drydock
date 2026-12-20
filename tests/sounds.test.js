// What a map sounds like (client/maps/<id>.sounds.json) has to fit the map, the files and the credits.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import test from 'node:test';
import { recordings } from '../client/audio.js';
import { MAPS } from '../shared/maps/index.js';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'), size = (n) => statSync(new URL(`../public/audio/${n}.ogg`, import.meta.url)).size;

for (const map of Object.values(MAPS)) {
  const file = `client/maps/${map.id}.sounds.json`; if (!existsSync(new URL(`../${file}`, import.meta.url))) continue;
  const sounds = JSON.parse(read(file)), mats = new Set(map.solids.map((s) => s.mat)); mats.delete('bound');
  test(`${map.id}: every surface has one sound`, () => {
    const named = Object.values(sounds.ground).flatMap((g) => g.mats);
    assert.deepEqual([...named].sort(), [...mats].sort());
  });
  test(`${map.id}: every recording is there, and they are small`, () => assert.ok(recordings(sounds).reduce((n, f) => n + size(f), 0) <= 400e3));
}

test('a map without its own sounds brings no recordings', () => assert.deepEqual(recordings(null), []));
