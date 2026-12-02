/**
 * Copy static web assets (index.html, assets, css, js) into dist/ for Vercel deployment.
 * Keeps root files intact for Electron and local node server.js.
 */
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const outDir = path.join(rootDir, 'dist');

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

fs.copyFileSync(path.join(rootDir, 'index.html'), path.join(outDir, 'index.html'));

for (const dir of ['assets', 'css', 'js']) {
  const src = path.join(rootDir, dir);
  const dest = path.join(outDir, dir);
  if (fs.existsSync(src)) {
    fs.cpSync(src, dest, { recursive: true });
  }
}

console.log('[prepare-vercel] Static files copied to dist/');
