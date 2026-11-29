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
const { Boss } = (await loadMod('src/entities/Boss.js')).namespace;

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

// Verify separated ship movement direction and weapon fire direction
pl.reset(640, 480);
let firedShots = [];
pl.update(
  0.1,
  {
    moveX: 0,
    moveY: 1, // Moving DOWN
    hasMove: true,
    hasAim: true,
    aimAngle: -Math.PI / 2, // Aiming & Firing UP
    fireHeld: true,
    dashPressed: false,
    useMouseAim: false,
    mouseX: 640,
    mouseY: 0,
  },
  1280,
  720,
  {
    onShoot: (shots) => {
      firedShots = shots;
    },
    onDash: noop,
    onAfterimage: noop,
  }
);

if (firedShots.length === 0) {
  throw new Error('Expected shots to fire when aiming and fireHeld is true');
}
if (firedShots[0].kind !== 'bullet') {
  throw new Error(`Expected default shot kind to be 'bullet', got ${firedShots[0].kind}`);
}
if (firedShots[0].vy >= 0) {
  throw new Error(`Expected bullet vy to be negative (firing UP), got ${firedShots[0].vy}`);
}
if (pl.vy <= 0) {
  throw new Error(`Expected ship vy to be positive (moving DOWN), got ${pl.vy}`);
}

// Verify Atom Bomb stores instead of exploding on touch, and detonates on demand
pl.nukeCount = 0;
const bombRes = pl.applyPowerUp('bomb');
if (bombRes.triggerBomb !== false || pl.nukeCount !== 1) {
  throw new Error(`Expected atomic bomb to store in inventory (nukeCount: 1, triggerBomb: false), got nukeCount=${pl.nukeCount}`);
}
pl.applyPowerUp('bomb');
if (pl.nukeCount !== 2) {
  throw new Error(`Expected nukeCount to be 2 after second atom pickup, got ${pl.nukeCount}`);
}
const detonated = game.detonateAtomicBomb();
if (!detonated || pl.nukeCount !== 1 || !game.nuclearMissile) {
  throw new Error('Expected detonateAtomicBomb() to launch slow-motion nuclear missile and decrement nukeCount to 1');
}
if (game.nuclearMissile.vy >= 0 || game.nuclearMissile.age !== 0) {
  throw new Error('Expected nuclear missile to have upward velocity and initial zero age');
}
// Advance frames to simulate slow-motion flight until detonation
for (let i = 0; i < 120; i++) {
  game._fixedUpdate(1 / 60);
}
if (game.nuclearMissile !== null || !game.mushroomBlast) {
  throw new Error('Expected nuclear missile to detonate into mushroom blast after flight reaches apex');
}

// Clean up mushroom blast for subsequent tests
game.mushroomBlast = null;

// Verify weapon switch between bullets and laser
pl.weaponMode = 'bullet';
if (pl._buildShotPattern()[0].kind !== 'bullet') {
  throw new Error('Expected bullet shot pattern');
}
pl.toggleWeapon();
if (pl.weaponMode !== 'laser' || pl._buildShotPattern()[0].kind !== 'laser') {
  throw new Error('Expected laser shot pattern after toggle');
}

// Verify easy Scout targets and progressive difficulty scaling
const scout = new Enemy('scout', 100, 100, 1);
if (scout.hp > 12 || scout.speed > 110) {
  throw new Error(`Expected easy scout target (hp <= 12, speed <= 110), got hp=${scout.hp}, speed=${scout.speed}`);
}
const heavy = new Enemy('heavy', 100, 100, 6);
if (heavy.hp < 150) {
  throw new Error(`Expected armored heavy cruiser (hp >= 150), got hp=${heavy.hp}`);
}

game.waveManager.startWave(1);
if (game.waveManager._spawnQueue.some((e) => e.type !== 'scout')) {
  throw new Error('Expected Wave 1 to start exclusively with easy scout targets');
}

// Verify Boss 5x power scaling every 10 waves
const bossWave5 = new Boss(1280, 5);
if (bossWave5.decaTier !== 0 || bossWave5.decaPowerMultiplier !== 1 || bossWave5.maxHp !== 650) {
  throw new Error(`Expected Wave 5 boss to have standard tier power (1x, hp=650), got ${bossWave5.decaPowerMultiplier}x, hp=${bossWave5.maxHp}`);
}

const bossWave10 = new Boss(1280, 10);
if (bossWave10.decaTier !== 1 || bossWave10.decaPowerMultiplier !== 5 || bossWave10.maxHp !== 5150) {
  throw new Error(`Expected Wave 10 boss to have 5x power multiplier and 5150 maxHp, got ${bossWave10.decaPowerMultiplier}x, hp=${bossWave10.maxHp}`);
}
if (!bossWave10.name.includes('[TITAN 5X POWER]')) {
  throw new Error(`Expected Wave 10 boss name to include TITAN 5X POWER badge, got ${bossWave10.name}`);
}

const bossWave20 = new Boss(1280, 20);
if (bossWave20.decaTier !== 2 || bossWave20.decaPowerMultiplier !== 25) {
  throw new Error(`Expected Wave 20 boss to have 25x power multiplier (5^2), got ${bossWave20.decaPowerMultiplier}x`);
}

// Verify SoundEngine has nuclear missile launch and deep sub-bass infrasound audio methods
if (typeof game.sound.playNukeLaunch !== 'function' || typeof game.sound._playNuclearSubBass !== 'function') {
  throw new Error('Expected playNukeLaunch and _playNuclearSubBass audio methods on SoundEngine');
}

// Verify U-turn flight orientation when turning back from top
pl.reset(640, 22); // Placed at top boundary
pl.update(
  0.1,
  {
    moveX: 0,
    moveY: 1, // Flying back down
    hasMove: true,
    hasAim: false,
    aimAngle: null,
    fireHeld: false,
    dashPressed: false,
    useMouseAim: false,
    mouseX: 640,
    mouseY: 22,
  },
  1280,
  720,
  { onShoot: noop, onDash: noop, onAfterimage: noop }
);
if (pl.moveAngle < 1.0 || pl.moveAngle > 2.2) {
  throw new Error(`Expected moveAngle to point downwards (~PI/2) for U-turn, got ${pl.moveAngle}`);
}
if (pl.vy <= 0) {
  throw new Error(`Expected ship vy to be moving downwards away from top, got ${pl.vy}`);
}

// Verify motion tilt properties, sensitivity scale control, and agile flight dynamics
if (
  typeof game.input.tiltEnabled !== 'boolean' ||
  typeof game.input.calibrateTilt !== 'function' ||
  typeof game.input.setTiltSensitivity !== 'function' ||
  typeof game.input.updateMotion !== 'function'
) {
  throw new Error('Expected tilt motion capture properties and sensitivity functions on InputManager');
}

game.input.setTiltSensitivity(2.4);
if (Math.abs(game.input.tiltSensitivity - 2.4) > 0.001) {
  throw new Error(`Expected tiltSensitivity to be 2.4, got ${game.input.tiltSensitivity}`);
}

// Test motion smoothing update
game.input.tiltEnabled = true;
game.input.hasMotionData = true;
game.input.targetTiltX = 0.8;
game.input.targetTiltY = -0.5;
game.input.tiltX = 0;
game.input.tiltY = 0;
game.input.updateMotion(1 / 60);
if (game.input.tiltX <= 0 || game.input.tiltY >= 0) {
  throw new Error('Expected updateMotion to smoothly blend towards target tilt vector');
}

// Test agile tilt flight dynamics without floaty lag
pl.reset(640, 360);
pl.update(
  1 / 60,
  {
    moveX: 1,
    moveY: 0,
    hasMove: true,
    isTiltActive: true,
    tiltSensitivity: 2.0,
    hasAim: false,
    aimAngle: null,
    fireHeld: false,
    dashPressed: false,
    useMouseAim: false,
    mouseX: 640,
    mouseY: 360,
  },
  1280,
  720,
  { onShoot: noop, onDash: noop, onAfterimage: noop }
);
if (pl.vx <= 50) {
  throw new Error(`Expected immediate agile velocity response for tilt steering, got ${pl.vx}`);
}

// Verify responsive Game Over ("SIGNAL LOST") rendering on mobile portrait & compact landscape
game.renderer.width = 360;
game.renderer.height = 640;
game.state = 'GAME_OVER';
game._render(0, 60);

game.renderer.width = 640;
game.renderer.height = 360;
game._render(0, 60);

// Verify transparent ScoreCard HUD rendering
game.renderer.width = 1280;
game.renderer.height = 720;
game.state = 'PLAYING';
game._render(0, 60);

console.log('ALL SMOKE TESTS PASSED');
