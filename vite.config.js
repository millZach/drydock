import path from 'node:path';
import { defineConfig } from 'vite';
import { shrinkAll } from './tools/shrink.mjs';

let out;
const small = { name: 'shrink-models', apply: 'build', configResolved(c) { out = path.resolve(c.root, c.build.outDir, 'models'); }, closeBundle: { order: 'post', handler: () => shrinkAll(out) } };
export default defineConfig({ base: './', plugins: [small], build: { target: 'es2022', chunkSizeWarningLimit: 1300 } });
