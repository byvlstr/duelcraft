import { build } from 'esbuild';
import fs from 'fs';
// Main game code goes to dist/main.js. Code that only some maps need (the map builder) is split
// into dist/chunks/ and downloaded the first time such a map is chosen.
fs.rmSync('dist/chunks', { recursive: true, force: true });
await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'esm', splitting: true, outdir: 'dist', chunkNames: 'chunks/[name]-[hash]', target: 'es2022', loader: { '.json': 'json' } });
fs.mkdirSync('dist/models', { recursive: true });
fs.copyFileSync('template.html', 'dist/index.html');
fs.copyFileSync('config.json', 'dist/config.json');
for (const f of fs.readdirSync('models')) fs.copyFileSync('models/' + f, 'dist/models/' + f);
fs.mkdirSync('dist/sounds', { recursive: true });
for (const f of fs.readdirSync('sounds')) fs.copyFileSync('sounds/' + f, 'dist/sounds/' + f);
fs.mkdirSync('dist/music', { recursive: true });
for (const f of fs.readdirSync('music')) fs.copyFileSync('music/' + f, 'dist/music/' + f);
fs.mkdirSync('dist/maps', { recursive: true });
for (const f of fs.readdirSync('maps')) fs.copyFileSync('maps/' + f, 'dist/maps/' + f);
const kb = f => (fs.statSync(f).size / 1024).toFixed(0) + 'KB';
console.log('ok main.js', kb('dist/main.js'), '| chunks', fs.readdirSync('dist/chunks').map(f => f + ' ' + kb('dist/chunks/' + f)).join(', '));
