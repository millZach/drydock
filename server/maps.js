// Which map a match is on. A player's page says which ones it has loaded, and nobody waits for a map: it is one that both have.
import { MAPS } from '../shared/maps/index.js';
import { World } from '../shared/world.js';

const worlds = {};
/** The same one for every match on this machine, made when the first of them needs it, and never changed. */
export const worldOf = (id) => (worlds[id] ??= new World(MAPS[id]));
export const isOpen = (id) => Object.hasOwn(MAPS, id) && MAPS[id].open !== false;

/** What somebody says they have loaded, as far as matches are played there. null: a page from before there was a second map. */
export const loaded = (v) => (Array.isArray(v) ? Object.keys(MAPS).filter((id) => isOpen(id) && v.includes(id)) : null);
const OLD = ['dock'];
export const shared = (a, b) => (a.maps ?? OLD).filter((id) => (b.maps ?? OLD).includes(id));
