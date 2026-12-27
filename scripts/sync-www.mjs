import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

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

// Build lightweight OTA web bundle (www/ota-bundle.zip) excluding downloads/ for in-app live updates
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[i] = c >>> 0;
}
function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function collectOtaFiles(dirPath, relBase = '') {
  const list = [];
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    if (!relBase && (entry.name === 'downloads' || entry.name === 'ota-bundle.zip')) continue;
    const full = path.join(dirPath, entry.name);
    const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      list.push(...collectOtaFiles(full, rel));
    } else if (entry.isFile()) {
      list.push({ full, rel });
    }
  }
  return list;
}

function writeOtaZip(files, zipOutPath) {
  const localChunks = [];
  const centralChunks = [];
  let offset = 0;
  for (const { full, rel } of files) {
    const raw = fs.readFileSync(full);
    const comp = zlib.deflateRawSync(raw, { level: 6 });
    const useStore = comp.length >= raw.length;
    const payload = useStore ? raw : comp;
    const method = useStore ? 0 : 8;
    const crc = crc32(raw);
    const nameBuf = Buffer.from(rel, 'utf8');

    const lfh = Buffer.alloc(30 + nameBuf.length);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt16LE(0x0800, 6);
    lfh.writeUInt16LE(method, 8);
    lfh.writeUInt16LE(0, 10);
    lfh.writeUInt16LE(0x5421, 12);
    lfh.writeUInt32LE(crc, 14);
    lfh.writeUInt32LE(payload.length, 18);
    lfh.writeUInt32LE(raw.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28);
    nameBuf.copy(lfh, 30);

    const cdh = Buffer.alloc(46 + nameBuf.length);
    cdh.writeUInt32LE(0x02014b50, 0);
    cdh.writeUInt16LE(20, 4);
    cdh.writeUInt16LE(20, 6);
    cdh.writeUInt16LE(0x0800, 8);
    cdh.writeUInt16LE(method, 10);
    cdh.writeUInt16LE(0, 12);
    cdh.writeUInt16LE(0x5421, 14);
    cdh.writeUInt32LE(crc, 16);
    cdh.writeUInt32LE(payload.length, 20);
    cdh.writeUInt32LE(raw.length, 24);
    cdh.writeUInt16LE(nameBuf.length, 28);
    cdh.writeUInt16LE(0, 30);
    cdh.writeUInt16LE(0, 32);
    cdh.writeUInt16LE(0, 34);
    cdh.writeUInt16LE(0, 36);
    cdh.writeUInt32LE(0, 38);
    cdh.writeUInt32LE(offset, 42);
    nameBuf.copy(cdh, 46);

    localChunks.push(lfh, payload);
    centralChunks.push(cdh);
    offset += lfh.length + payload.length;
  }

  const centralBuf = Buffer.concat(centralChunks);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  fs.writeFileSync(zipOutPath, Buffer.concat([...localChunks, centralBuf, eocd]));
}

writeOtaZip(collectOtaFiles(outDir), path.join(outDir, 'ota-bundle.zip'));
console.log('Synced web bundle to www/ (+ ota-bundle.zip)');
