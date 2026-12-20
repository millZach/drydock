// Where things are. Normally everything is next to this page. A page that lives somewhere else (Vercel, GitHub Pages) is
// built with VITE_SERVER=https://…/ and then takes the lobby, the matches and the big files from there.
const away = import.meta.env?.VITE_SERVER;
export const SERVER = new URL(away || './', (globalThis.location?.href ?? 'http://localhost/').replace(/[?#].*/, '')).href;
export const FILES = away ? SERVER : import.meta.env?.BASE_URL ?? './';
