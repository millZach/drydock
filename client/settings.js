// Per-player preferences, kept in this browser only.
const KEY = 'drydock.settings';
export const FIELDS = [
  { k: 'sens', label: 'Mouse sensitivity', min: 0.2, max: 4, step: 0.05, def: 1 },
  { k: 'scopeSens', label: 'Scoped sensitivity', min: 0.3, max: 2, step: 0.05, def: 1 },
  { k: 'padSens', label: 'Stick sensitivity', min: 0.4, max: 2.5, step: 0.05, def: 1 },
  { k: 'fov', label: 'Field of view', min: 70, max: 110, step: 1, def: 90 },
  { k: 'rifle', label: 'Rifle', options: ['a', 'b'], def: 'a' },
  { k: 'quality', label: 'Graphics', options: ['high', 'medium', 'low'], def: 'high' },
  { k: 'rate', label: 'Frame rate', options: ['monitor', '60', '120', '240'], names: ['As fast as the monitor', '60', '120', '240'], def: 'monitor' },
  { k: 'count', label: 'Show frame rate', def: false },
  { k: 'volume', label: 'Volume', min: 0, max: 1, step: 0.05, def: 0.7 },
  { k: 'assist', label: 'Controller aim assist', def: true },
  { k: 'invertY', label: 'Invert look', def: false },
  { k: 'toggleScope', label: 'Click to scope instead of hold', def: false },
];

const defaults = Object.fromEntries(FIELDS.map(f => [f.k, f.def]));
let saved = {};
try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* private window */ }

export const settings = { name: '', ...defaults };
for (const k of Object.keys(settings)) if (typeof saved[k] === typeof settings[k] && (FIELDS.find(f => f.k === k)?.options?.includes(saved[k]) ?? true)) settings[k] = saved[k];

export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* private window */ }
}
