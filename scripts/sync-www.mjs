import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const outDir = path.join(root, 'www');

const FILES = ['index.html', 'privacy.html', 'robots.txt', 'style.css', 'manifest.json', 'sw.js', 'version.json'];
const DIRS = ['src', 'assets', 'downloads'];

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

for (const file of FILES) {
  const srcPath = path.join(root, file);
  if (fs.existsSync(srcPath)) {
    fs.copyFileSync(srcPath, path.join(outDir, file));
  }
}

for (const dir of DIRS) {
  const srcDir = path.join(root, dir);
  if (fs.existsSync(srcDir)) {
    fs.cpSync(srcDir, path.join(outDir, dir), { recursive: true });
  }
}

// Verify zero server-side secrets, PHP endpoints, or SQLite files leak into static www/ bundle
const FORBIDDEN_PATTERNS = [/\.php$/i, /\.sqlite$/i, /\.db$/i, /^\.env/i, /^admin$/i, /^api$/i];
function assertSafeBundle(dirPath) {
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    if (FORBIDDEN_PATTERNS.some((re) => re.test(entry.name))) {
      fs.rmSync(outDir, { recursive: true, force: true });
      throw new Error(`Security guard blocked forbidden file/directory in www/: ${entry.name}`);
    }
    if (entry.isDirectory()) {
      assertSafeBundle(path.join(dirPath, entry.name));
    }
  }
}
assertSafeBundle(outDir);

console.log('Synced web bundle to www/');
