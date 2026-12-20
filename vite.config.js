import path from 'node:path';
import { defineConfig } from 'vite';
import { shrinkAll } from './tools/shrink.mjs';

// Where the lobby, the matches and the big files are, for a page that is put somewhere else (npm run build:page).
const GAME = 'https://duel-test-84708bdf.wayline-fit.workers.dev/';

let out;
const small = { name: 'shrink-models', apply: 'build', configResolved(c) { out = path.resolve(c.root, c.build.outDir, 'models'); }, closeBundle: { order: 'post', handler: () => shrinkAll(out) } };
export default defineConfig(({ mode }) => {
  const away = mode === 'page'; if (away) process.env.VITE_SERVER ??= GAME;      // read by client/files.js
  return { base: './', publicDir: away ? false : 'public', plugins: away ? [] : [small], build: { target: 'es2022', chunkSizeWarningLimit: 1300 } };
});
