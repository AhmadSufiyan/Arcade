import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const requiredFiles = [
  'index.html',
  'style.css',
  'manifest.json',
  'sw.js',
  'render.yaml',
  'capacitor.config.json',
  'assets/icon.svg',
  'src/main.js',
];

for (const file of requiredFiles) {
  if (!fs.existsSync(path.resolve(file))) {
    throw new Error(`Missing required asset: ${file}`);
  }
}

const noop = () => {};
const mockCtx = {
  setTransform: noop, fillRect: noop, strokeRect: noop, clearRect: noop,
  beginPath: noop, closePath: noop, moveTo: noop, lineTo: noop, roundRect: noop,
  bezierCurveTo: noop, quadraticCurveTo: noop, clip: noop, arc: noop, ellipse: noop,
  fill: noop, stroke: noop, save: noop, restore: noop, translate: noop, rotate: noop, scale: noop,
  setLineDash: noop, fillText: noop,
  createRadialGradient: () => ({ addColorStop: noop }),
  createLinearGradient: () => ({ addColorStop: noop }),
};
const mockEl = () => ({
  style: {}, classList: { toggle: noop, add: noop, remove: noop },
  setAttribute: noop, addEventListener: noop, blur: noop, setPointerCapture: noop,
  getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }),
  getContext: () => mockCtx,
  value: '0.65', textContent: '', disabled: false,
});

globalThis.window = globalThis;
globalThis.innerWidth = 1280;
globalThis.innerHeight = 720;
globalThis.devicePixelRatio = 1;
globalThis.location = { protocol: 'https:' };
globalThis.addEventListener = noop;
globalThis.matchMedia = () => ({ matches: false });
globalThis.requestAnimationFrame = () => 1;
globalThis.cancelAnimationFrame = noop;
globalThis.localStorage = { getItem: () => null, setItem: noop };
globalThis.document = { getElementById: () => mockEl() };

const cache = new Map();
async function loadMod(filePath) {
  const abs = path.resolve(filePath);
  if (cache.has(abs)) return cache.get(abs);
  const mod = new vm.SourceTextModule(fs.readFileSync(abs, 'utf8'), { identifier: abs });
  cache.set(abs, mod);
  await mod.link(async (spec, ref) => loadMod(path.resolve(path.dirname(ref.identifier), spec)));
  await mod.evaluate();
  return mod;
}

await loadMod('src/main.js');
const { game } = globalThis.__AETHER_DRIFT__;
const { Enemy } = (await loadMod('src/entities/Enemy.js')).namespace;

// Verify core gameplay, power scaling, 5-bullet cap, and 5s atomic mushroom blast
game.startGame();
const pl = game.player;
const baseDmg = pl._buildShotPattern()[0].damage;
pl.applyPowerUp('spread');
pl.applyPowerUp('double');
if (pl._buildShotPattern()[0].damage <= baseDmg) {
  throw new Error('Expected +25% power scaling per bonus');
}

for (let tier = 0; tier <= 4; tier++) {
  pl.spreadTier = tier;
  if (pl._buildShotPattern().length > 5) {
    throw new Error('Bullet count exceeded max cap of 5');
  }
}

pl.hp = 30;
pl.applyPowerUp('health');
if (pl.hp !== 80) {
  throw new Error(`Expected health bonus +50% (30 -> 80), got ${pl.hp}`);
}

game.enemies.push(new Enemy('swarmer', 640, 480, 1));
game._triggerAtomicBomb();
for (let i = 0; i < 310; i++) {
  game._fixedUpdate(1 / 60);
  game._render(0, 60);
}
if (game.mushroomBlast !== null) {
  throw new Error('Expected mushroom blast to finish after 5 seconds');
}

console.log('ALL SMOKE TESTS PASSED');
