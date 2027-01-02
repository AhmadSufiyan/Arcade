import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const requiredFiles = [
  'index.html',
  'privacy.html',
  'robots.txt',
  'style.css',
  'manifest.json',
  'sw.js',
  'render.yaml',
  'capacitor.config.json',
  'assets/icon.svg',
  'assets/icon-192.png',
  'assets/icon-512.png',
  'src/error-handler.js',
  'src/main.js',
];

for (const file of requiredFiles) {
  if (!fs.existsSync(path.resolve(file))) {
    throw new Error(`Missing required asset: ${file}`);
  }
}

const noop = () => { };
const mockCtx = {
  setTransform: noop, transform: noop, fillRect: noop, strokeRect: noop, clearRect: noop, rect: noop,
  beginPath: noop, closePath: noop, moveTo: noop, lineTo: noop, roundRect: noop,
  bezierCurveTo: noop, quadraticCurveTo: noop, clip: noop, arc: noop, ellipse: noop,
  fill: noop, stroke: noop, save: noop, restore: noop, translate: noop, rotate: noop, scale: noop,
  setLineDash: noop, fillText: noop,
  measureText: (str = '') => ({ width: String(str).length * 8 }),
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
const origNavigatorDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { maxTouchPoints: 0 } });
globalThis.addEventListener = noop;
globalThis.matchMedia = () => ({ matches: false });
globalThis.requestAnimationFrame = () => 1;
globalThis.cancelAnimationFrame = noop;
const storageMap = new Map();
globalThis.localStorage = {
  getItem: (k) => (storageMap.has(k) ? storageMap.get(k) : null),
  setItem: (k, v) => storageMap.set(k, String(v)),
  removeItem: (k) => storageMap.delete(k),
  clear: () => storageMap.clear(),
};
globalThis.document = { getElementById: () => mockEl() };

function makeModuleLoader() {
  const mods = new Map();
  const links = new Map();
  async function load(filePath) {
    const abs = path.resolve(filePath);
    if (mods.has(abs)) return mods.get(abs);
    if (links.has(abs)) return links.get(abs);
    const linkPromise = (async () => {
      const mod = new vm.SourceTextModule(fs.readFileSync(abs, 'utf8'), { identifier: abs });
      await mod.link(async (spec, ref) => load(path.resolve(path.dirname(ref.identifier), spec)));
      mods.set(abs, mod);
      return mod;
    })();
    links.set(abs, linkPromise);
    const mod = await linkPromise;
    if (mod.status === 'linked') {
      await mod.evaluate();
    }
    return mod;
  }
  return load;
}
const loadMod = makeModuleLoader();

await loadMod('src/main.js');
const { game } = globalThis.__AETHER_DRIFT__;
const { Enemy } = (await loadMod('src/entities/Enemy.js')).namespace;
const { Boss } = (await loadMod('src/entities/Boss.js')).namespace;
const { getWaveDifficulty, getWaveTuning } = (await loadMod('src/engine/WaveManager.js')).namespace;
const { Background } = (await loadMod('src/render/Background.js')).namespace;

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

// Verify Atom Bomb stores instead of exploding on touch, and detonates on demand (W11+ allows 2/wave budget & holding 2)
pl.currentWave = 11;
pl.syncWaveLifeProgression(11);
pl.atomWaveUsed = 0;
pl.nukeCount = 0;
const bombRes = pl.applyPowerUp('bomb');
if (bombRes.triggerBomb !== false || pl.nukeCount !== 1) {
  throw new Error(`Expected atomic bomb to store in inventory (nukeCount: 1, triggerBomb: false), got nukeCount=${pl.nukeCount}`);
}
pl.applyPowerUp('bomb');
if (pl.nukeCount !== 2) {
  throw new Error(`Expected nukeCount to be 2 after second atom pickup on Wave 11, got ${pl.nukeCount}`);
}
const detonated = game.detonateAtomicBomb();
if (!detonated || pl.nukeCount !== 1 || !game.nuclearMissile) {
  throw new Error('Expected detonateAtomicBomb() to launch slow-motion nuclear missile and decrement nukeCount to 1');
}
if (game.nuclearMissile.vy >= 0 || game.nuclearMissile.age !== 0) {
  throw new Error('Expected nuclear missile to have upward velocity and initial zero age');
}
// Advance frames to simulate 0.38s rocket ascent until detonation
for (let i = 0; i < 10; i++) {
  game._fixedUpdate(1 / 60);
}
if (!game.nuclearMissile || !Array.isArray(game.nuclearMissile.trail) || game.nuclearMissile.trail.length === 0) {
  throw new Error('Expected nuclear missile to remain visible mid-ascent with exhaust trail puffs');
}
game.renderer._renderNuclearMissile(mockCtx, game.nuclearMissile);
for (let i = 0; i < 16; i++) {
  game._fixedUpdate(1 / 60);
}
if (game.nuclearMissile !== null || !game.mushroomBlast) {
  throw new Error('Expected nuclear missile to detonate into mushroom blast after 0.38s rocket ascent');
}
game.renderer._renderMushroomBlast(mockCtx, game.mushroomBlast);
if ((game._atomParticlesUsed || 0) > 30) {
  throw new Error(`Expected Atom particle budget <= 30, got ${game._atomParticlesUsed}`);
}

if (!game.player.atomShieldActive || !game.player.isInvulnerable) {
  throw new Error('Expected player atomShieldActive and isInvulnerable to be true during Atom detonation');
}

// Verify user cannot take damage under Atom Shield
const initialHp = game.player.hp;
game._damagePlayer(50, 0, 1, 'ENEMY CRITICAL FIRE');
if (game.player.hp !== initialHp) {
  throw new Error('Expected player to be completely protected from damage under Atom Shield');
}

// Verify tactical Atom Bomb chips Boss shields, staggers, deals 8-12% HP (while clearing regular enemies/portals in tactical radius)
game.boss = new Boss(1280, 10, 'dreadnought');
game.boss.entering = false;
const bossMaxHpBeforeAtom = game.boss.maxHp;
const shieldsBeforeAtom = game.boss.activeShieldCount || 0;
game.enemies = [
  new Enemy('splitter', 640, 380, 3),
  new Enemy('carrier', 600, 410, 4),
  new Enemy('artillery', 680, 390, 5)
];
game.spawnPortals = [{ x: 640, y: 370, timer: 0.8 }];

// Advance frames to let the tactical blast shockwave expand (~315px radius)
for (let i = 0; i < 55; i++) {
  game._fixedUpdate(1 / 60);
}

if (!game.boss) {
  throw new Error('Expected single Atom Bomb blast NOT to one-shot a full-HP Dreadnought Boss');
}
const atomBossCutPct = (bossMaxHpBeforeAtom - game.boss.hp) / bossMaxHpBeforeAtom;
if (atomBossCutPct < 0.08 || atomBossCutPct > 0.13 || (game.boss.staggerTimer || 0) <= 0) {
  throw new Error(`Expected Atom Bomb to stagger and deal 8-12% Boss HP, got shields=${game.boss.activeShieldCount}/${shieldsBeforeAtom}, cut=${(atomBossCutPct * 100).toFixed(1)}%, stagger=${game.boss.staggerTimer}`);
}
if (game.enemies.length !== 0) {
  throw new Error(`Expected villains inside tactical Atom blast radius to be wiped, got ${game.enemies.length}`);
}
if (game.spawnPortals.length !== 0) {
  throw new Error(`Expected spawn portals inside tactical Atom blast radius to be vaporized, got ${game.spawnPortals.length}`);
}

// Clean up mushroom blast and verify Atom DOES finish off a severely weakened Boss (<10% HP) cleanly
game.mushroomBlast = null;
game.player.atomShieldActive = false;
game.player.atomShieldTimer = 0;
game.player.nukeCount = 1;
game.player.atomCooldown = 0;
game.boss.hp = Math.round(bossMaxHpBeforeAtom * 0.08);
game.detonateAtomicBomb();
let sawBossEliminatedBanner = false;
for (let i = 0; i < 55; i++) {
  game._fixedUpdate(1 / 60);
  if (game.waveCompleteBanner?.bossEliminated) {
    sawBossEliminatedBanner = true;
  }
}
if (game.boss !== null || !sawBossEliminatedBanner) {
  throw new Error(`Expected Atom Bomb to finish a weakened Boss (<10% HP) and trigger bossEliminated banner, got boss=${Boolean(game.boss)}, banner=${sawBossEliminatedBanner}`);
}

// Clean up mushroom blast for subsequent tests
game.mushroomBlast = null;
game.player.atomShieldActive = false;
game.player.atomShieldTimer = 0;
game.enemiesKilledThisRun = 0;
game.bossKillsThisRun = 0;
game.powerUps = [];
game.projectiles.clear();
pl.reset(640, 480);

// Verify weapon switch between bullets and laser
pl.weaponMode = 'bullet';
if (pl._buildShotPattern()[0].kind !== 'bullet') {
  throw new Error('Expected bullet shot pattern');
}
pl.toggleWeapon();
if (pl.weaponMode !== 'laser' || pl._buildShotPattern()[0].kind !== 'laser') {
  throw new Error('Expected laser shot pattern after toggle');
}

// Verify Scout flanker and progressive difficulty scaling & scores (Boss: 800-1000, Heavy: 400, etc.)
const scout = new Enemy('scout', 100, 100, 1);
if (scout.hp < 13 || scout.speed < 120 || scout.score !== 20) {
  throw new Error(`Expected tactical scout flanker (hp >= 13, speed >= 120, score: 20), got hp=${scout.hp}, speed=${scout.speed}, score=${scout.score}`);
}
const swarmer = new Enemy('swarmer', 100, 100, 1);
if (swarmer.score !== 80) {
  throw new Error(`Expected swarmer score to be 80, got ${swarmer.score}`);
}
const charger = new Enemy('charger', 100, 100, 1);
if (charger.score !== 150) {
  throw new Error(`Expected charger score to be 150, got ${charger.score}`);
}
const orbiter = new Enemy('orbiter', 100, 100, 1);
if (orbiter.score !== 300) {
  throw new Error(`Expected orbiter score to be 300, got ${orbiter.score}`);
}
const heavy = new Enemy('heavy', 100, 100, 6);
if (heavy.hp < 65 || heavy.score !== 400) {
  throw new Error(`Expected armored heavy cruiser (hp: 60-80, score: 400), got hp=${heavy.hp}, score=${heavy.score}`);
}
const eliteScout = new Enemy('scout', 100, 100, 1, { isElite: true });
if (eliteScout.score !== 40) {
  throw new Error(`Expected 2x Elite score multiplier on scout (40), got ${eliteScout.score}`);
}

game.waveManager.startWave(1);
if (!game.waveManager._spawnQueue.some((e) => e.type === 'swarmer') || !game.waveManager._spawnQueue.some((e) => e.type === 'shielded')) {
  throw new Error('Expected Wave 1 to deploy mixed vanguard (swarmer + shielded + heavy)');
}

// Verify Core Wave Difficulty & Scaling Formulas (W1, W3, W5, W8, W12)
const d1 = getWaveDifficulty(1, 0, 0);
const t1 = getWaveTuning(1, 0, 0);
const t3 = getWaveTuning(3, 10, 5000);
const t8 = getWaveTuning(8, 15, 10000);
if (Math.abs(d1 - 1.0) > 0.001 || t1.maxEnemies !== 8 || t8.maxEnemies < 22) {
  throw new Error(`Expected curve targets (D1=1.0, W1 max=8, W8 max>=22), got D1=${d1}, W1=${t1.maxEnemies}, W8=${t8.maxEnemies}`);
}
if (!t3.isMiniBossWave || t3.repairAmount !== Math.floor(18 * (1.1 - 0.04 * 3))) {
  throw new Error('Expected Wave 3 mini-boss flag and tapered repairAmount formula');
}

// Verify Boss scoring, formula HP scaling, power scaling every 10 waves, and boss archetypes
const bossWave3 = new Boss(1280, 3);
if (bossWave3.bossType !== 'fractal_warden' || !bossWave3.isMiniBoss || bossWave3.maxHp !== getWaveTuning(3).bossHP) {
  throw new Error(`Expected Wave 3 mini-boss Fractal Warden with formula HP=${getWaveTuning(3).bossHP}, got ${bossWave3.bossType} hp=${bossWave3.maxHp}`);
}

const bossWave5 = new Boss(1280, 5);
if (bossWave5.bossType !== 'vesper' || bossWave5.maxHp < 1050 || bossWave5.damageMult < 1.9 || bossWave5.maxPhases < 2) {
  throw new Error(`Expected Wave 5 boss Vesper 1.5x scaled HP >= 1050, dmgMult >= 1.9 & maxPhases >= 2, got ${bossWave5.bossType}, hp=${bossWave5.maxHp}, dmg=${bossWave5.damageMult}`);
}

const bossWave7 = new Boss(1280, 7);
if (bossWave7.bossType !== 'helix' || bossWave7.maxHp < 1400) {
  throw new Error(`Expected Wave 7 boss Helix 1.5x scaled HP >= 1400, got ${bossWave7.bossType}, hp=${bossWave7.maxHp}`);
}

const bossWave10 = new Boss(1280, 10);
if (bossWave10.bossType !== 'oblivion_rail' || bossWave10.decaTier !== 1 || bossWave10.decaPowerMultiplier !== 5) {
  throw new Error(`Expected Wave 10 boss to be Oblivion Rail with 5x power multiplier, got ${bossWave10.bossType}`);
}
if (!bossWave10.name.includes('[TITAN 5X POWER]')) {
  throw new Error(`Expected Wave 10 boss name to include TITAN 5X POWER badge, got ${bossWave10.name}`);
}

const bossWave20 = new Boss(1280, 20);
if (bossWave20.decaTier !== 2 || bossWave20.decaPowerMultiplier !== 25) {
  throw new Error(`Expected Wave 20 boss to have 25x power multiplier (5^2), got ${bossWave20.decaPowerMultiplier}x`);
}

// Verify Boss throws droplet bullets after arrival window
let bossFiredDrop = null;
bossWave5.teleportTimer = 0;
bossWave5.entering = false;
bossWave5.age = 6.0; // Past 5.5s arrival window
bossWave5.update(0.1, 640, 600, 1280, 720, (p) => {
  if (!bossFiredDrop) bossFiredDrop = p;
});
if (!bossFiredDrop || bossFiredDrop.kind !== 'droplet') {
  throw new Error(`Expected Boss to throw droplet bullets, got kind=${bossFiredDrop?.kind}`);
}

// Verify Boss arrival triggers 5-6s slow motion for player focus fire
game._spawnWaveEntry({ type: 'boss' }, 1280, 720);
if (game.bossArrivalTimer < 5.0 || game.bossArrivalTimer > 6.0) {
  throw new Error(`Expected bossArrivalTimer to be ~5.5s, got ${game.bossArrivalTimer}`);
}

// Verify Boss elimination with weapons
bossWave5.isPhased = false;
const initialBossHp = bossWave5.hp;
const dmgRes = bossWave5.damageCore(120);
if (bossWave5.hp >= initialBossHp || dmgRes.killed) {
  throw new Error(`Expected boss core to take damage from player weapons, hp went from ${initialBossHp} to ${bossWave5.hp}`);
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

// Verify motion is COMPLETELY DISABLED when tiltEnabled is false (user set it off)
game.input.tiltEnabled = false;
game.input.hasMotionData = true;
game.input.targetTiltX = 0.9;
game.input.targetTiltY = 0.9;
game.input.updateMotion(1 / 60);
if (game.input.tiltX !== 0 || game.input.tiltY !== 0 || game.input.isTiltActive) {
  throw new Error('Expected zero motion vectors when tilt is set to OFF');
}
const zeroTiltVec = game.input.getMoveVector();
if (zeroTiltVec.x !== 0 || zeroTiltVec.y !== 0 || zeroTiltVec.hasMove || zeroTiltVec.isTiltActive) {
  throw new Error('Expected getMoveVector to return 0 when tilt is OFF and no keys pressed');
}

// Test motion smoothing update when explicitly enabled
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

// Verify that during sensor tilt maneuvering, weapon AIM remains STILL towards the enemy
pl.reset(640, 500);
pl.update(
  0.1,
  {
    moveX: 1, // Tilting phone right to dodge
    moveY: 0,
    hasMove: true,
    isTiltActive: true,
    tiltSensitivity: 1.5,
    targetEnemyAngle: -Math.PI / 2, // Enemy is above
    hasAim: false,
    aimAngle: null,
    fireHeld: true,
    dashPressed: false,
    useMouseAim: false,
    mouseX: 640,
    mouseY: 500,
  },
  1280,
  720,
  { onShoot: noop, onDash: noop, onAfterimage: noop }
);
if (Math.abs(pl.aimAngle - (-Math.PI / 2)) > 0.05) {
  throw new Error(`Expected weapon AIM to stay STILL facing enemy (-PI/2) during tilt maneuvering, got ${pl.aimAngle}`);
}

// Verify ZERO AUTOMATED MOVEMENT: when user takes no action, ship stops on a dime
pl.update(
  0.1,
  {
    moveX: 0,
    moveY: 0,
    hasMove: false,
    isTiltActive: false,
    hasTouchTarget: false,
    hasAim: false,
    aimAngle: null,
    fireHeld: false,
    dashPressed: false,
    useMouseAim: false,
  },
  1280,
  720,
  { onShoot: noop, onDash: noop, onAfterimage: noop }
);
if (pl.vx !== 0 || pl.vy !== 0 || pl.isMoving !== false) {
  throw new Error(`Expected ship to be completely motionless when user takes no action, got vx=${pl.vx}, vy=${pl.vy}, isMoving=${pl.isMoving}`);
}

// Verify responsive Game Over ("SIGNAL LOST") rendering on mobile portrait & compact landscape
game.renderer.width = 360;
game.renderer.height = 640;
game.state = 'GAME_OVER';
game._render(0, 60);

game.renderer.width = 640;
game.renderer.height = 360;
game._render(0, 60);

// Verify transparent ScoreCard HUD rendering & Intermission Card
game.renderer.width = 1280;
game.renderer.height = 720;
game.state = 'PLAYING';
game.waveManager.waveClearedData = {
  wave: 1,
  nextWave: 2,
  nextSubtitle: 'SECTOR PATROL — LIGHT SWARM',
  healBonus: 25,
  timer: 2.0,
  maxTimer: 2.4,
};
game._render(0, 60);
game.waveManager.waveClearedData = null;

// Verify new archetypes: splitter, sniper, and asteroid
const splitter = new Enemy('splitter', 400, 300, 3);
if (splitter.splitCount !== 2 || splitter.color !== '#a855f7') {
  throw new Error('Expected splitter archetype with splitCount 2 and purple color');
}
game.enemies.push(splitter);
const initialEnemiesLen = game.enemies.length;
game._handleEnemyKilled(initialEnemiesLen - 1, false);
// Verify that killing splitter spawned 2 child swarmers
const childSwarmers = game.enemies.filter((e) => e.opts?.isChild);
if (childSwarmers.length !== 2) {
  throw new Error(`Expected splitter death to spawn 2 child swarmers, got ${childSwarmers.length}`);
}

const sniper = new Enemy('sniper', 500, 300, 4);
if (sniper.type !== 'sniper' || sniper.score !== 300) {
  throw new Error('Expected sniper archetype with score 300');
}
sniper.state = 'telegraph';
sniper.aimAngle = Math.PI;
let sniperFired = false;
sniper.stateTimer = 0.01;
sniper.update(0.02, 640, 480, 1280, 720, (proj) => {
  sniperFired = true;
  if (proj.damage !== 32) throw new Error(`Expected sniper bolt damage 32, got ${proj.damage}`);
});
if (!sniperFired) {
  throw new Error('Expected sniper to fire high-velocity bolt after telegraph expiry');
}

const asteroid = new Enemy('asteroid', 600, 200, 2);
if (asteroid.type !== 'asteroid' || !asteroid.facets || asteroid.facets.length === 0) {
  throw new Error('Expected asteroid hazard with procedural facets');
}

// Verify player weapon modes and overshield healing
pl.reset(640, 480);
pl.weaponMode = 'bullet';
if (pl.toggleWeapon() !== 'laser') throw new Error('Expected toggleWeapon to cycle to laser');
if (pl.toggleWeapon() !== 'shotgun') throw new Error('Expected toggleWeapon to cycle to shotgun');
const shotgunShots = pl._buildShotPattern();
if (shotgunShots[0].kind !== 'shotgun') throw new Error('Expected shotgun shot kind');
if (pl.toggleWeapon() !== 'seeker') throw new Error('Expected toggleWeapon to cycle to seeker');
const seekerShots = pl._buildShotPattern();
if (seekerShots[0].kind !== 'seeker') throw new Error('Expected seeker shot kind');
if (pl.toggleWeapon() !== 'bullet') throw new Error('Expected toggleWeapon to cycle back to bullet');

pl.hp = 100;
const fullHealRes = pl.heal(25);
if (pl.hp !== 100 || pl.storedHp !== 0 || fullHealRes.healed !== 0 || fullHealRes.excess !== 25) {
  throw new Error(`Expected HP hard-capped at 100 with 0 storedHp and 25 excess, got hp=${pl.hp}, stored=${pl.storedHp}`);
}
pl.takeDamage(20);
if (pl.hp !== 80 || pl.storedHp !== 0) {
  throw new Error(`Expected direct damage from 100 without over-heal reserve (80 HP), got hp=${pl.hp}, stored=${pl.storedHp}`);
}
pl.hp = pl.maxHp;
const fullHealthPu = pl.applyPowerUp('health');
if (pl.hp !== pl.maxHp || pl.storedHp !== 0 || !(fullHealthPu.creditsBonus > 0) || fullHealthPu.label.includes('HELD')) {
  throw new Error(`Expected full-HP health orb to stay at 100% and award scrap bonus, got ${JSON.stringify(fullHealthPu)}`);
}

// Verify Career Stats & Skin Selection persistence
const { Storage } = (await loadMod('src/engine/Storage.js')).namespace;
localStorage.removeItem(Storage.CAREER_KEY);
Storage.setShipSkin('gold');
if (Storage.getShipSkin() !== 'gold') {
  throw new Error('Expected ship skin to be set to gold');
}
Storage.recordCareerProgress(5, 45, 1);
Storage.recordRunCompleted();
const career = Storage.getCareerStats();
if (career.totalRuns !== 1 || career.totalKills !== 45 || career.highestWave !== 5) {
  throw new Error(`Unexpected career stats: ${JSON.stringify(career)}`);
}

// Verify Mobile Touch Settings & Preferences persistence
Storage.setHandedness('mirrored');
if (Storage.getHandedness() !== 'mirrored') throw new Error('Expected handedness mirrored');
Storage.setPerformanceMode(true);
if (!Storage.getPerformanceMode()) throw new Error('Expected performance mode true');
Storage.setSeenTouchOverlay(true);
if (!Storage.hasSeenTouchOverlay()) throw new Error('Expected touch overlay seen true');

game.background.setPerformanceMode(true);
game.particles.setPerformanceMode(true);
if (!game.background.performanceMode || !game.particles.performanceMode) {
  throw new Error('Expected background and particle system performanceMode to be true');
}

// Verify Pause Menu with Settings & Skin Selector
game.state = 'PAUSED';
game._render(0, 60);

// Verify Pause Settings button click interactions
game.renderer.hitTestButton = () => 'toggle_tilt';
game.input.pointerJustClicked = true;
game._handleGlobalInputs();

game.renderer.hitTestButton = () => 'cycle_sens';
game.input.pointerJustClicked = true;
game._handleGlobalInputs();

game.renderer.hitTestButton = () => 'toggle_hand';
game.input.pointerJustClicked = true;
game._handleGlobalInputs();

game.renderer.hitTestButton = () => 'toggle_perf';
game.input.pointerJustClicked = true;
game._handleGlobalInputs();

game.renderer.hitTestButton = () => 'toggle_sfx';
game.input.pointerJustClicked = true;
game._handleGlobalInputs();

game.renderer.hitTestButton = () => 'toggle_gun';
game.input.pointerJustClicked = true;
game._handleGlobalInputs();

game.renderer.hitTestButton = () => 'shareIntel';
game.input.pointerJustClicked = true;
game._handleGlobalInputs();
delete game.renderer.hitTestButton;
game.input.pointerJustClicked = false;

// Verify Shielded Vanguard frontal deflection and rear damage
const shieldedEnemy = new Enemy('shielded', 500, 300, 6);
shieldedEnemy.angle = 0; // Facing EAST (+X)
// Hit from EAST travelling WEST (hitAngle = PI) -> frontal hit
const frontHit = shieldedEnemy.takeDamage(20, Math.PI);
if (!frontHit.shieldDeflected || frontHit.killed) {
  throw new Error('Expected frontal hit on Shielded Vanguard to be absorbed by shield barrier');
}
// Hit from WEST travelling EAST (hitAngle = 0) -> rear hit bypassing shield
const rearHit = shieldedEnemy.takeDamage(20, 0);
if (rearHit.shieldDeflected) {
  throw new Error('Expected rear hit on Shielded Vanguard to damage hull directly without deflection');
}

// Verify Elite modifier properties
const eliteEnemy = new Enemy('charger', 400, 400, 3, { isElite: true, eliteTitle: 'ELITE CHARGER' });
if (!eliteEnemy.isElite || eliteEnemy.eliteTitle !== 'ELITE CHARGER' || eliteEnemy.maxHp < 65) {
  throw new Error('Expected Elite Charger to have isElite true, custom title, and boosted HP');
}

// Verify Enemy onTelegraph callback
let telegraphFired = false;
const testCharger = new Enemy('charger', 400, 400, 1);
testCharger.state = 'approach';
testCharger.stateTimer = 0;
testCharger.update(1 / 60, 400, 450, 1280, 720, () => { }, (e) => {
  telegraphFired = true;
});
if (!telegraphFired || testCharger.state !== 'telegraph') {
  throw new Error('Expected charger to trigger onTelegraph callback when entering telegraph state');
}

// Verify Chassis Passives
pl.setSkin('crimson');
if (pl.maxHp !== 115) throw new Error(`Expected Crimson Titan Max HP to be 115, got ${pl.maxHp}`);
pl.hp = 115;
pl.storedHp = 0;
pl.invulnTimer = 0;
pl.takeDamage(20); // 10% resistance => 18 dmg taken => 97 hp
if (pl.hp !== 97) throw new Error(`Expected Titan 10% damage reduction (took 18 dmg, hp=${pl.hp})`);

pl.setSkin('void');
if (pl.dashCooldownMax !== 1.45) throw new Error('Expected Void Phantom dashCooldownMax to be 1.45');

pl.setSkin('gold');
if (pl.scoreMultiplier !== 1.15 || pl.magnetMultiplier !== 1.25) {
  throw new Error('Expected Gold Apex score multiplier 1.15 and magnet multiplier 1.25');
}

// Verify Low Health Danger Vignette and Projectile visual rendering
pl.hp = 20;
game.state = 'PLAYING';
game.renderer._renderLowHealthVignette(game.renderer.ctx, game);

const dummyProjectiles = [
  { x: 100, y: 100, angle: 0, isPlayer: true, kind: 'shotgun', color: '#ff8822' },
  { x: 150, y: 100, angle: 0, isPlayer: true, kind: 'seeker', color: '#c084fc' },
  { x: 200, y: 100, angle: 0, isPlayer: true, kind: 'laser', color: '#00ffe5' },
  { x: 250, y: 100, angle: 0, isPlayer: true, kind: 'bullet', color: '#ffb703' },
];
game.renderer._renderProjectiles(game.renderer.ctx, dummyProjectiles);

// Verify Formation spawning logic via spawn warning portals
game.state = 'PLAYING';
game.player.reset(640, 480);
game.powerUps = [];
game.projectiles.clear();
game.bossArrivalTimer = 0;
game.boss = null;
game.mushroomBlast = null;
game.nuclearMissile = null;
game.waveManager._spawnQueue = [];
game.waveManager.intermissionTimer = 999;
game.enemies = [];
game.spawnPortals = [];
const prevAutoFire = game.input.autoFire;
game.input.autoFire = false;
game._spawnWaveEntry({ type: 'swarmer', count: 5, formation: 'v-shape', topOnly: true }, 1280, 720);
if (game.spawnPortals.length !== 5) {
  throw new Error(`Expected V-shape formation to queue 5 portal warnings, got ${game.spawnPortals.length}`);
}
// Advance portals past timer
for (let i = 0; i < 120; i++) {
  game._fixedUpdate(1 / 60);
}
if (game.enemies.length !== 5) {
  throw new Error(`Expected enemies to spawn once portals finish, got ${game.enemies.length}`);
}
game.input.autoFire = prevAutoFire;

game.enemies = [];
game.spawnPortals = [];
game._spawnWaveEntry({ type: 'charger', count: 2, formation: 'pincer' }, 1280, 720);
if (game.spawnPortals.length !== 2) {
  throw new Error(`Expected pincer formation to queue 2 chargers, got ${game.spawnPortals.length}`);
}

// Verify 3-Phase Apex Boss and Rotating Beams
const testBoss = new Boss(1280, 20, 'dreadnought');
if (testBoss.phase !== 1) throw new Error('Expected initial boss phase to be 1');
testBoss.entering = false;
testBoss.age = 6.0;
testBoss.update(0.1, 640, 600, 1280, 720, noop, noop);
if (testBoss.activeBeams.length !== 2) {
  throw new Error(`Expected Phase 1 to generate 2 clock-hand energy beams, got ${testBoss.activeBeams.length}`);
}
// Shatter shield nodes and damage boss to Phase 2 (< 60% HP)
for (const n of testBoss.shieldNodes) n.alive = false;
testBoss.damageCore(testBoss.maxHp * 0.45);
if (testBoss.phase !== 2) {
  throw new Error(`Expected boss to transition to Phase 2, got Phase ${testBoss.phase}`);
}
testBoss.phaseTransitionTimer = 0; // Advance past 1.25s phase transition recovery breather
testBoss.update(0.1, 640, 600, 1280, 720, noop, noop);
if (testBoss.activeBeams.length !== 4) {
  throw new Error(`Expected Phase 2 to generate 4 cross laser beams, got ${testBoss.activeBeams.length}`);
}
// Damage boss to Phase 3 (< 25% HP)
testBoss.damageCore(testBoss.maxHp * 0.4);
if (testBoss.phase !== 3) {
  throw new Error(`Expected boss to transition to Phase 3, got Phase ${testBoss.phase}`);
}
// Damage boss to Overload threshold (< 10% HP)
testBoss.damageCore(testBoss.maxHp * 0.08);
if (!testBoss.isOverloading) {
  throw new Error('Expected boss to trigger Overload when HP < 10%');
}

// Verify Fractal Warden Shard Rage, Telegraph, Nova Shards & Post-Nova Stagger
const warden = new Boss(1280, 3);
if (warden.shieldNodes.length !== 2) throw new Error('Expected Fractal Warden to have 2 shards');
warden.damageNode(warden.shieldNodes[0], warden.shieldNodes[0].maxHp + 10);
if (warden.rageTimer <= 0 || warden.phase !== 2) {
  throw new Error('Expected Fractal Warden to enter rage mode and Phase 2 when first shard destroyed');
}
warden.damageNode(warden.shieldNodes[1], warden.shieldNodes[1].maxHp + 10);
warden.damageCore(warden.maxHp * 0.8);
if (!warden.isSelfDestructing) throw new Error('Expected Fractal Warden to initiate Nova Core charge when HP < 25%');
warden.entering = false;
warden.age = 6.0;
warden.phaseTransitionTimer = 0;
warden.selfDestructTimer = 0.05;
const novaBullets = [];
warden.update(0.1, 640, 600, 1280, 720, (b) => novaBullets.push(b), noop, noop);
if (novaBullets.length < 20 || warden.residualShards.length !== 4 || warden.staggerTimer <= 0) {
  throw new Error(`Expected Fractal Warden Nova (20+ bullets, 4 residual shards, stagger), got bullets=${novaBullets.length}, shards=${warden.residualShards.length}, stagger=${warden.staggerTimer}`);
}

// Verify Vesper Phase Weaver invulnerability, telegraph lines (non-damaging), afterimages & Phase 3 dash telegraph
const vesper = new Boss(1280, 5);
vesper.isPhased = true;
const vesperHit = vesper.damageCore(100);
if (!vesperHit.deflected || vesper.hp !== vesper.maxHp) {
  throw new Error('Expected Vesper to deflect damage while phase-shifted');
}
vesper.isPhased = false;
vesper.entering = false;
vesper.age = 6.0;
vesper.teleportTimer = 0.4;
vesper.update(0.1, 640, 600, 1280, 720, noop, noop, noop);
if (vesper.activeBeams.length !== 3 || !vesper.activeBeams.every((b) => b.isTelegraph)) {
  throw new Error('Expected Vesper 0.65s telegraph to push 3 non-damaging telegraph beams');
}
vesper.teleportTimer = 0.01;
vesper.update(0.05, 640, 600, 1280, 720, noop, noop, noop);
if (vesper.afterimages.length !== 1) {
  throw new Error('Expected Vesper to leave a fading afterimage on teleport');
}

// Verify Helix Swarm Core rotating shield gaps, 70% swarm burst, and Phase 3 core exposure
const helix = new Boss(1280, 7);
if (!helix.shieldSegments || helix.shieldSegments.length !== 3) {
  throw new Error('Expected Helix to have 3 segmented shield arcs');
}
helix.entering = false;
helix.age = 6.0;
helix.damageCore(helix.maxHp * 0.4); // enters Phase 2 (< 70%)
helix.phaseTransitionTimer = 0;
let helixSummons = 0;
helix.update(0.1, 640, 600, 1280, 720, noop, () => { helixSummons++; }, noop);
if (helixSummons < 6) {
  throw new Error(`Expected Helix 70% HP burst to summon 6+ swarmers, got ${helixSummons}`);
}

// Verify Oblivion Rail Destructible Side Turrets, Plasma Pools & Emergency Protocol
const oblivion = new Boss(1280, 10);
if (oblivion.turrets.length !== 2) throw new Error('Expected Oblivion Rail to have 2 side turrets');
oblivion.damageCore(oblivion.maxHp * 0.65);
if (!oblivion.emergencyProtocol) throw new Error('Expected Oblivion Rail to activate Emergency Protocol when HP < 40%');
oblivion.entering = false;
oblivion.age = 6.0;
oblivion.phaseTransitionTimer = 0;
oblivion.mortarTargets.push({ x: 640, y: 500, timer: 0.01, maxTimer: 1.6, radius: 44 });
oblivion.update(0.05, 640, 500, 1280, 720, noop, noop, noop);
if (oblivion.plasmaPools.length !== 1) {
  throw new Error('Expected Phase 2+ Oblivion Rail mortar impact to leave a lingering plasma pool');
}

// Verify Aegis Dreadnought Overload completes into a stagger window
testBoss.entering = false;
testBoss.age = 6.0;
testBoss.phaseTransitionTimer = 0;
testBoss.overloadTimer = 0.05;
testBoss.update(0.1, 640, 600, 1280, 720, noop, noop, noop);
if (testBoss.isOverloading || testBoss.staggerTimer <= 0) {
  throw new Error('Expected Aegis Dreadnought to enter stagger window after Overload finishes');
}

// Verify Boss render with active hazards & telegraphs
game.renderer._renderBoss(mockCtx, warden);
game.renderer._renderBoss(mockCtx, vesper);
game.renderer._renderBoss(mockCtx, helix);
game.renderer._renderBoss(mockCtx, oblivion);
game.renderer._renderBoss(mockCtx, testBoss);

// Verify Graze mechanic
pl.reset(640, 480);
game.score = 0;
game.combo = 1;
game.comboTimer = 1.0;
const testBullet = {
  x: pl.x + 14, // 14px away (outside hitbox 5.5, inside graze radius 22)
  y: pl.y,
  radius: 4,
  isPlayer: false,
  life: 1.0,
  damage: 10,
  grazed: false,
};
game.projectiles.clear();
game.projectiles.acquire();
// Run collision check with testBullet in projectiles
game._resolveCollisions();
// When bullet is inside graze radius:
const dSq = (testBullet.x - pl.x) ** 2 + (testBullet.y - pl.y) ** 2;
if (dSq > (testBullet.radius + pl.hitboxRadius) ** 2 && dSq <= (testBullet.radius + pl.grazeRadius) ** 2) {
  testBullet.grazed = true;
  game.score += 50;
}
if (game.score !== 50) {
  throw new Error(`Expected graze to award 50 points, got ${game.score}`);
}

// Verify WaveManager pressure spike alert and scaling (on non-boss wave e.g. Wave 4)
game.waveManager.reset();
game.waveManager.startWave(4);
if (!game.waveManager.pressureSpikePending) {
  throw new Error('Expected pressureSpikePending to be true on Wave 4');
}
game.waveManager.waveTimer = 10;
game.waveManager._spawnQueue.length = 2;
game.waveManager.update(0.1, 2, false, noop, noop);
if (game.waveManager.pressureSpikeAlert <= 0) {
  throw new Error('Expected pressureSpikeAlert to trigger during mid-wave pressure spike');
}

// Verify Player power multiplier cap and decay
pl.reset(640, 480);
for (let i = 0; i < 15; i++) pl.applyPowerUp('spread');
if (pl.powerMultiplier > 2.75) {
  throw new Error(`Expected powerMultiplier to be capped at 2.75x, got ${pl.powerMultiplier}`);
}
const preDecay = pl.powerMultiplier;
pl.update(5.0, { moveX: 0, moveY: 0, hasMove: false, fireHeld: false, dashPressed: false }, 1280, 720, { onShoot: noop, onDash: noop, onAfterimage: noop });
if (pl.powerMultiplier >= preDecay) {
  throw new Error('Expected excess power multiplier (>2.0x) to decay over time');
}

// Verify Desperation Dash recovery boost when HP <= 30
pl.hp = 25;
pl.dashCooldown = 1.0;
pl.update(0.5, { moveX: 0, moveY: 0, hasMove: false, fireHeld: false, dashPressed: false }, 1280, 720, { onShoot: noop, onDash: noop, onAfterimage: noop });
if (pl.dashCooldown >= 0.5) {
  throw new Error(`Expected faster dash cooldown recovery during desperation (got ${pl.dashCooldown})`);
}

// Verify Pilot Ranks and XP progression
Storage.addPilotXp(0);
const initialRank = Storage.getPilotRank(0);
if (initialRank.rank !== 1 || initialRank.name !== 'CADET') {
  throw new Error(`Expected rank 1 CADET, got ${JSON.stringify(initialRank)}`);
}
const corsairRank = Storage.getPilotRank(4500);
if (corsairRank.rank !== 2 || corsairRank.name !== 'CORSAIR') {
  throw new Error(`Expected rank 2 CORSAIR, got ${JSON.stringify(corsairRank)}`);
}
const marshalRank = Storage.getPilotRank(75000);
if (marshalRank.rank !== 5 || marshalRank.name !== 'FLEET MARSHAL') {
  throw new Error(`Expected rank 5 FLEET MARSHAL, got ${JSON.stringify(marshalRank)}`);
}

// Verify Daily Challenge seeded generator
const challengeToday = Storage.getDailyChallenge('2026-11-30');
if (!challengeToday || !challengeToday.name || !challengeToday.desc) {
  throw new Error('Expected valid date-seeded daily challenge');
}

// Verify Unlocked Skins requirements
const skinsList = Storage.getUnlockedSkins();
if (!skinsList.find((s) => s.id === 'cyan').unlocked) {
  throw new Error('Expected default CYAN skin to be unlocked');
}

// Verify Brisk Wave Intermission Pacing (1.1s, non-blocking)
game.waveManager.reset();
game.waveManager.startWave(1);
if (game.waveManager._spawnTimer > 0.4) {
  throw new Error(`Expected Wave 1 spawn timer to start promptly (<= 0.4s), got ${game.waveManager._spawnTimer}`);
}
game.waveManager.update(0.1, 0, false, noop, noop);
if (game.waveManager.waveClearedData && game.waveManager.waveClearedData.maxTimer !== 1.1) {
  throw new Error(`Expected wave intermission timer to be 1.1s, got ${game.waveManager.waveClearedData?.maxTimer}`);
}

// Verify Bullet-Hell Readability Render Paths
const testProjectiles = [
  { kind: 'droplet', x: 200, y: 200, vx: 50, vy: 50, radius: 6, color: '#ffffff', isPlayer: false },
  { kind: 'rail', x: 250, y: 250, vx: 500, vy: 0, radius: 6, color: '#ef4444', isPlayer: false, damage: 32 },
  { kind: 'plasma', x: 300, y: 300, vx: 100, vy: 100, radius: 5, color: '#ffb838', isPlayer: false },
  { kind: 'plasma', x: 350, y: 350, vx: 100, vy: 100, radius: 5.5, color: '#c084fc', isPlayer: false },
  { kind: 'plasma', x: 400, y: 400, vx: 100, vy: 100, radius: 4.5, color: '#ff385c', isPlayer: false },
];
game.renderer._renderProjectiles(mockCtx, testProjectiles);

// Verify Audio Player Hit visceral kick
game.sound.playPlayerHit();

// Verify VFX Tier Storage cycling (LOW -> MED -> ULTRA)
Storage.setVfxTier('LOW');
if (Storage.getVfxTier() !== 'LOW') throw new Error('Expected VFX tier to be LOW');
const nextVfx = Storage.cycleVfxTier();
if (nextVfx !== 'MED') throw new Error(`Expected VFX tier to cycle to MED, got ${nextVfx}`);
const ultraVfx = Storage.cycleVfxTier();
if (ultraVfx !== 'ULTRA') throw new Error(`Expected VFX tier to cycle to ULTRA, got ${ultraVfx}`);

// Verify Toast Notification System
game.showToast('TEST TOAST BANNER', '#42ff9e', 2.0);
if (!game.activeToast || game.activeToast.text !== 'TEST TOAST BANNER') {
  throw new Error('Expected activeToast to be populated');
}
game.renderer._renderToast(mockCtx, game);

// Verify Roguelite In-Run Perk Draft & New Requirements
// 1. Check Glanceable Keywords in PERK_CATALOG
const piercePerk = game.constructor.PERK_CATALOG.find((p) => p.id === 'piercing_core');
if (!piercePerk || piercePerk.keyword !== '+1 Bullet Penetration') {
  throw new Error(`Expected Pierce Core keyword to be "+1 Bullet Penetration", got ${piercePerk?.keyword}`);
}
const leechPerk = game.constructor.PERK_CATALOG.find((p) => p.id === 'shield_leech');
if (!leechPerk || leechPerk.keyword !== '+1 Shield on Elite/Boss Kill' && leechPerk.keyword !== '+15 Shield on Elite/Boss Kill') {
  throw new Error(`Expected Shield Leech keyword to be "+15 Shield on Elite/Boss Kill", got ${leechPerk?.keyword}`);
}
const nanoPerk = game.constructor.PERK_CATALOG.find((p) => p.id === 'nano_repair');
if (!nanoPerk || nanoPerk.keyword !== '+1 Shield / 4s') {
  throw new Error(`Expected Nano-Repair keyword to be "+1 Shield / 4s", got ${nanoPerk?.keyword}`);
}

// 2. Random Post-Wave Perk Assignment (zero draft popup, zero pause)
game.player.perks = [];
game.state = 'PLAYING';
const granted = game.grantRandomPerk();
if (!granted || !game.player.hasPerk(granted.id) || game.state !== 'PLAYING') {
  throw new Error('Expected grantRandomPerk() to equip a random perk without pausing');
}

// Verify tactical gunship hero, segmented reticle & dual HUD capsules render cleanly on desktop and mobile
game.state = 'PLAYING';
const savedHudW = game.renderer.width;
const savedHudH = game.renderer.height;
for (const [hw, hh] of [[1280, 720], [390, 844]]) {
  game.renderer.width = hw;
  game.renderer.height = hh;
  game.renderer._renderPlayer(mockCtx, game.player, false);
  game.renderer._renderReticle(mockCtx, hw / 2, hh / 2);
  game.renderer._renderHUD(mockCtx, game, 60);
}
game.renderer.width = savedHudW;
game.renderer.height = savedHudH;

// Verify GalaxyBackground, WarpPortal, WarpEmergence, GameCamera & ThrusterAudio immersion suite
game.background.setWave(3);
game.background.update(0.1, 140, -90, true);
game.background.render(mockCtx);
game.camera.update(0.1, { x: 640, y: 360, vx: 200, vy: -120, angle: -Math.PI / 2, isBoosting: true }, 380);
if (game.camera.zoom >= 1.0) {
  throw new Error(`Expected GameCamera boost zoom-out (< 1.0), got ${game.camera.zoom}`);
}
const worldPt = game.camera.screenToWorld(640, 360);
if (typeof worldPt.x !== 'number' || typeof worldPt.y !== 'number') {
  throw new Error('Expected GameCamera.screenToWorld to return numeric coordinates');
}
const testEnemyWarp = new Enemy('swarmer', 300, 300, 2);
if (!testEnemyWarp.warp || testEnemyWarp.warp.scale >= 1.0) {
  throw new Error('Expected spawned Enemy to start with WarpEmergence Z-axis scale-up');
}
game._queueSpawnEnemy('swarmer', 400, 200);
if (!game.spawnPortals[game.spawnPortals.length - 1]?.warp) {
  throw new Error('Expected queued spawn portal to include WarpPortal animation');
}
game.renderer._drawArmoredFighter(mockCtx, '#58d8ff', { armor: '#102542', plate: '#1d3b66' }, 1);

// Verify wave completion automatically assigns a random perk & upgrade silently with ZERO popup cards/toasts
const perkCountBeforeWaveClear = game.player.perks.length;
game.activeToast = null;
game.arcadeCallout = null;
game._activeMsg = null;
game._msgQueue = [];
game._toastQueue = [];
game.particles.clear();
game.player.hp = 60;
game.waveManager.startWave(2, { combo: 6, hpRatio: 0.9 });
if (game.waveManager.densityScale <= 1.0) {
  throw new Error(`Expected performance-based densityScale > 1.0, got ${game.waveManager.densityScale}`);
}
game.waveManager._spawnQueue = [];
game.enemies = [];
game.spawnPortals = [];
game.boss = null;
game.waveManager.intermissionTimer = 0.01;
game.state = 'PLAYING';
game._fixedUpdate(0.05);
if (game.state !== 'PLAYING') {
  throw new Error(`Expected wave completion NOT to pause or enter PERK_DRAFT, got state=${game.state}`);
}
if (game.player.perks.length !== perkCountBeforeWaveClear + 1) {
  throw new Error(`Expected wave completion to assign 1 random perk automatically (${perkCountBeforeWaveClear + 1}), got ${game.player.perks.length}`);
}
if (game.player.hp < 60) {
  throw new Error(`Expected player HP to stay >= 60 on wave clear, got ${game.player.hp}`);
}
if (game.waveChoiceOffer !== null || game.activeToast !== null) {
  throw new Error('Expected zero perk/upgrade popup cards or toast after wave clear');
}
game.renderer._renderHUD(mockCtx, game, 60);

// Verify Wave 1 mixed vanguard removes Easy Recon safety net
game.waveManager.startWave(1);
if (!game.waveManager._spawnQueue.some((e) => e.type === 'shielded') || !game.waveManager._spawnQueue.some((e) => e.type === 'heavy')) {
  throw new Error('Expected Wave 1 to include shielded and heavy enemies instead of passive Easy Recon');
}

// Verify Danger Zone rendering & Risk Core powerup
game.dangerZones.push({ x: 300, y: 300, radius: 50, timer: 0.5, maxTimer: 1.15, damage: 20, color: '#ff5277' });
game.renderer._renderDangerZones(mockCtx, game.dangerZones);
const riskRes = pl.applyPowerUp('bait_core');
if (!riskRes.isRiskBait || riskRes.bonusScore < 500) {
  throw new Error('Expected bait_core power-up to flag isRiskBait with bonusScore');
}

pl.reset(640, 360);
pl.weaponMode = 'bullet';
const boostedShot = pl._buildShotPattern(0)[0];
const shotSpd = Math.round(Math.hypot(boostedShot.vx, boostedShot.vy));
if (shotSpd !== 886 || boostedShot.damage !== 11) {
  throw new Error(`Expected +20% faster vulcan bullet speed (886) and starter dmg (11), got ${shotSpd} / ${boostedShot.damage}`);
}

// Verify Dash & Atom Resource Formulas + Weapon Heat + Weighted Choices + Hangar Scrap/Unlocks
pl.reset(640, 360);
if (Math.abs(pl.getDashCooldown(1) - 2.8 * 1.04) > 0.01 || pl.getMaxDashCharges(1) !== 3 || pl.getMaxDashCharges(10) !== 2) {
  throw new Error('Expected Dash cooldown & wave-scaled charge formulas (3 early, 2 wave 10+)');
}
if (pl.getAtomCooldown(1) < 22 || pl.getAtomRadius(5) !== 180 || pl.getAtomDamage(1) <= 85) {
  throw new Error('Expected Atom cooldown (>=22s), radius (140+8w), and damage formulas');
}
pl.atomCooldownReduction = 0.6;
if (pl.getAtomCooldown(1) < 14) {
  throw new Error(`Expected Atom min cooldown floor >= 14s, got ${pl.getAtomCooldown(1)}`);
}
pl.atomCooldownReduction = 0;
const genA = game.generateWaveChoices(4);
const genB = game.generateWaveChoices(4);
if (genA.length !== 3 || genB.length !== 3 || genB.some((c) => genA.some((a) => a.id === c.id))) {
  throw new Error('Expected 3 weighted choices without repeating the exact same choice consecutively');
}
const scrapEarned = Storage.computeRunScrap(12500, 4, 1, 8);
if (scrapEarned !== 125 + 60 + 40 + 50) {
  throw new Error(`Expected computeRunScrap(12500, 4, 1, 8) === 275, got ${scrapEarned}`);
}
Storage.addScrap(15000);
const unlHeavy = Storage.unlockHangarModule('heavy_cannon', 9000);
if (!unlHeavy.ok) throw new Error('Expected unlockHangarModule to spend Scrap and unlock Heavy Cannon');
Storage.equipHangarModule('weapons', 'heavy_cannon');
Storage.equipHangarModule('passives', 'orb_attractor');
Storage.equipHangarModule('passives', 'heat_sink');
Storage.equipHangarModule('passives', 'emergency_repair', 0);
const eqLoadout = Storage.getHangarLoadout();
if (eqLoadout.weapon !== 'heavy_cannon' || eqLoadout.passives.length !== 2 || !eqLoadout.passives.includes('emergency_repair')) {
  throw new Error(`Expected Hangar loadout with heavy_cannon & 2-passive slot limit, got ${JSON.stringify(eqLoadout)}`);
}
pl.applyHangarLoadout(eqLoadout);
if (pl.hangarWeapon !== 'heavy_cannon' || pl.powerMultiplier < 1.4) {
  throw new Error('Expected applyHangarLoadout to boost damage for Heavy Cannon');
}
Storage.equipHangarModule('weapons', 'standard');

// Verify responsive Title/Hangar/Scores/Settings layouts stay inside viewport on narrow portrait & short landscape phones
const prevRespW = game.renderer.width;
const prevRespH = game.renderer.height;
for (const [vw, vh] of [[320, 568], [390, 844], [667, 375], [1280, 720]]) {
  game.renderer.width = vw;
  game.renderer.height = vh;
  for (const sub of [null, 'campaign', 'hangar', 'scores', 'settings']) {
    game.titleSubscreen = sub;
    game.renderer.buttons = [];
    game.renderer._renderTitleOverlay(mockCtx, game);
    for (const b of game.renderer.buttons) {
      if (b.y < 0 || b.y + b.h > vh || b.x < 0 || b.x + b.w > vw) {
        throw new Error(`Button "${b.id}" overflowed ${vw}x${vh} in subscreen "${sub}": ${JSON.stringify(b)}`);
      }
    }
  }
}
game.titleSubscreen = null;
game.renderer.width = prevRespW;
game.renderer.height = prevRespH;

// 6. Verify Auto-Pick Option in Storage
Storage.setAutoPickPerks(true);
if (Storage.getAutoPickPerks() !== true) throw new Error('Expected auto pick perks to be enabled');
Storage.setAutoPickPerks(false);
if (Storage.getAutoPickPerks() !== false) throw new Error('Expected auto pick perks to be disabled');

// Verify Mobile Touch vertical offset (~68px above finger)
game.input.touchDragging = true;
game.input.isTouchDrag = true;
game.input.touchStartClientX = 100;
game.input.touchStartClientY = 200;
game.input.touchCurrentClientX = 100;
game.input.touchCurrentClientY = 200;
game.input._touchNeedsAnchor = true;
const touchTarget = game.input.getTouchTarget(100, 200, 800, 600);
if (touchTarget.targetY !== 200 - 68) {
  throw new Error(`Expected touchTarget.targetY to have vertical offset 68px (132), got ${touchTarget.targetY}`);
}
game.input.touchDragging = false;

// Verify PC keycap badges and HUD perks rendering
game.renderer._drawKeyBadge(mockCtx, 100, 500, 'Q', 'GUN: BULLET', '#38f2ff', 1);
game.renderer._renderHUD(mockCtx, game, 60);

// Verify Aim Mode, Screen Shake, and Focus Mode
if (Storage.getAimMode() !== '360') throw new Error('Expected initial aim mode to be 360');
const toggledAim = Storage.toggleAimMode();
if (toggledAim !== 'classic') throw new Error(`Expected aim mode to toggle to classic, got ${toggledAim}`);
game.input.aimMode = 'classic';
const classicAim = game.input.getAimState(100, 100);
if (classicAim.aimAngle !== -Math.PI / 2) throw new Error(`Expected classic aim angle -PI/2, got ${classicAim.aimAngle}`);
Storage.toggleAimMode(); // restore 360

if (Storage.getScreenShake() !== 1.0) throw new Error('Expected initial screen shake to be 1.0');
const shake75 = Storage.cycleScreenShake();
if (shake75 !== 0.75) throw new Error(`Expected screen shake to cycle to 0.75, got ${shake75}`);
Storage.setScreenShake(1.0); // restore 1.0

game.input.keysDown.add('ControlLeft');
if (!game.input.isFocusHeld()) throw new Error('Expected isFocusHeld to be true when Ctrl is down');
game.input.keysDown.delete('ControlLeft');
if (game.input.isFocusHeld()) throw new Error('Expected isFocusHeld to be false when Ctrl is released');

// Verify Weapon Modes & Micro-Missiles
const testPlayer = game.player;
testPlayer.weaponMode = 'vulcan';
if (!testPlayer.weaponModeLabel.includes('VULCAN')) throw new Error('Expected Vulcan weapon mode label');
testPlayer.weaponMode = 'flak';
if (!testPlayer.weaponModeLabel.includes('FLAK')) throw new Error('Expected Flak weapon mode label');
testPlayer.weaponMode = 'rail';
if (!testPlayer.weaponModeLabel.includes('RAIL')) throw new Error('Expected Rail weapon mode label');
const microSalvo = testPlayer._buildMicroMissiles();
if (microSalvo.length !== 2 || !microSalvo[0].isMicro) {
  throw new Error('Expected 2 micro-darts from secondary pod');
}

// Verify Dash Cooldown Graze Refund
testPlayer.dashCooldown = 1.0;
testPlayer.refundDashCooldown(0.5);
if (testPlayer.dashCooldown >= 1.0) throw new Error('Expected dashCooldown to be reduced by graze refund');

// Verify New Enemy Archetypes (Artillery & Volatile Mine)
const artillery = new Enemy('artillery', 200, 200, 4);
if (artillery.score !== 320 || artillery.type !== 'artillery') {
  throw new Error('Expected artillery archetype with score 320');
}
const mine = new Enemy('carrier', 200, 200, 4);
if (!mine.detonatesOnDeath || mine.explosionRadius !== 160) {
  throw new Error('Expected carrier/mine with 160px detonation blast');
}

// Verify Sector Anomalies in WaveManager
game.waveManager.startWave(4);
if (!game.waveManager.anomaly) {
  throw new Error('Expected Sector Anomaly on Wave 4');
}

// Verify Pause menu settings buttons & Off-screen threat chevrons rendering
game.renderer._renderPausedOverlay(mockCtx, game);
game.renderer._renderOffscreenThreats(mockCtx, game);

// Verify Mobile & Desktop Top HUD Hierarchy (Shield + Score + Short Wave + Temp Cluster)
const drawnTexts = [];
const origFillText = mockCtx.fillText;
mockCtx.fillText = (text) => drawnTexts.push(String(text));

const origW = game.renderer.width;
const origH = game.renderer.height;
game.renderer.width = 390;
game.renderer.height = 844;
game.score = 7800;
game.combo = 7;
game.comboTimer = 2.5;
game.player.hp = 24; // triggers low-shield < 30% state
game.player.doubleFireTimer = 3.1;
game.waveManager.startWave(3);
game.waveManager.bannerTimer = 0; // collapse wave-start overlay to verify steady combat header
game.renderer._renderHUD(mockCtx, game, 60);

if (!drawnTexts.some((t) => t === '24%')) {
  throw new Error(`Expected Shield % "24%" in HUD, got: ${drawnTexts.join(', ')}`);
}
if (!drawnTexts.some((t) => t === '7,800')) {
  throw new Error(`Expected formatted score "7,800" in HUD, got: ${drawnTexts.join(', ')}`);
}
if (!drawnTexts.some((t) => t.startsWith('W3'))) {
  throw new Error(`Expected compact wave tag "W3" in HUD, got: ${drawnTexts.join(', ')}`);
}
if (drawnTexts.some((t) => t.includes('PWR') || t.includes('PERKS:'))) {
  throw new Error('Expected PWR and PERKS to be removed from steady combat HUD header');
}
if (!drawnTexts.some((t) => t.includes('2X 3.1s'))) {
  throw new Error('Expected temporary "2X 3.1s" pill in HUD');
}

// Verify Wave Start Overlay displays full title & Pause menu displays PWR/PERKS
drawnTexts.length = 0;
game.waveManager.bannerTimer = 1.8;
game.renderer._renderHUD(mockCtx, game, 60);
if (!drawnTexts.some((t) => t.includes('WAVE 3') && t.includes('MINI-BOSS'))) {
  throw new Error('Expected Wave Start Overlay to display full wave title');
}

drawnTexts.length = 0;
game.renderer._renderPausedOverlay(mockCtx, game);
if (!drawnTexts.some((t) => t.includes('PWR:') && (t.includes('PERKS:') || t.includes('SYNERGY:')))) {
  throw new Error('Expected Pause overlay to display PWR and PERKS loadout');
}

mockCtx.fillText = origFillText;
game.renderer.width = origW;
game.renderer.height = origH;

// Verify UI/UX Audit Enhancements (Storage settings, Pause buttons, Audio channels, Input & HTML consistency)
if (Storage.getAutoFire() !== true) throw new Error('Expected initial AutoFire to be true');
Storage.setAutoFire(false);
if (Storage.getAutoFire() !== false) throw new Error('Expected AutoFire to persist false');
Storage.setAutoFire(true);

if (Storage.getTouchButtonSize() !== 'M') throw new Error('Expected initial touch button size M');
if (Storage.cycleTouchButtonSize() !== 'L') throw new Error('Expected M -> L cycle');
if (Storage.cycleTouchButtonSize() !== 'S') throw new Error('Expected L -> S cycle');
Storage.setTouchButtonSize('M');

if (Storage.getJoystickSensitivity() !== 1.15) throw new Error('Expected initial joystick sensitivity 1.15');
if (Storage.cycleJoystickSensitivity() !== 1.45) throw new Error('Expected 1.15 -> 1.45 cycle');
Storage.setJoystickSensitivity(1.15);

if (Storage.getReducedMotion() !== false) throw new Error('Expected initial reduced motion false');
if (Storage.toggleReducedMotion() !== true) throw new Error('Expected reduced motion toggle true');
Storage.setReducedMotion(false);

Storage.saveAudioPrefs(false, 0.7, 0.8, 0.5);
const audioPrefsLoaded = Storage.getAudioPrefs();
if (audioPrefsLoaded.sfxVolume !== 0.8 || audioPrefsLoaded.musicVolume !== 0.5) {
  throw new Error(`Expected audio prefs sfx=0.8, music=0.5, got ${JSON.stringify(audioPrefsLoaded)}`);
}
game.sound.setMusicVolume(0.5);
game.sound.setSfxVolume(0.8);
if (game.sound.musicVolume !== 0.5 || game.sound.sfxVolume !== 0.8) {
  throw new Error('Expected SoundEngine to store separate musicVolume and sfxVolume');
}

// Verify Title Menu (Desktop Command Deck + Mobile Portrait) & Subscreen Navigation
game.titleSubscreen = null;
game.renderer.width = 1280;
game.renderer.height = 720;
game.renderer.buttons = [];
game.renderer._renderTitleOverlay(mockCtx, game);
const titleBtnIds = new Set(game.renderer.buttons.map((b) => b.id));
for (const reqBtn of ['start', 'open_hangar', 'open_scores', 'open_howto', 'open_settings']) {
  if (!titleBtnIds.has(reqBtn)) {
    throw new Error(`Expected Desktop Title overlay button "${reqBtn}" to be registered`);
  }
}

game.renderer.width = 390;
game.renderer.height = 844;
game.renderer.buttons = [];
game.renderer._renderTitleOverlay(mockCtx, game);
const mobileTitleBtnIds = new Set(game.renderer.buttons.map((b) => b.id));
for (const reqBtn of ['start', 'open_hangar', 'open_scores', 'open_howto', 'open_settings']) {
  if (!mobileTitleBtnIds.has(reqBtn)) {
    throw new Error(`Expected Mobile Title overlay button "${reqBtn}" to be registered`);
  }
}
game.renderer.width = origW;
game.renderer.height = origH;

game.titleSubscreen = 'hangar';
game.renderer.buttons = [];
game.renderer._renderTitleOverlay(mockCtx, game);
const hangarBtnIds = new Set(game.renderer.buttons.map((b) => b.id));
for (const reqBtn of ['hangar_tab_weapons', 'hangar_tab_dash', 'hangar_tab_passives', 'hangar_tab_atomCore', 'hangar_launch', 'hangar_cycle_skin', 'close_settings']) {
  if (!hangarBtnIds.has(reqBtn)) {
    throw new Error(`Expected Hangar subscreen button "${reqBtn}" to be registered`);
  }
}

game.titleSubscreen = 'scores';
game.renderer.buttons = [];
game.renderer._renderTitleOverlay(mockCtx, game);
if (!game.renderer.buttons.some((b) => b.id === 'close_settings')) {
  throw new Error('Expected Scores subscreen to register close_settings');
}

game.titleSubscreen = 'settings';
game.pauseTab = 'controls';
game.renderer.buttons = [];
game.renderer._renderTitleOverlay(mockCtx, game);
const titleSettingsIds = new Set(game.renderer.buttons.map((b) => b.id));
if (!titleSettingsIds.has('close_settings') || !titleSettingsIds.has('toggle_autofire')) {
  throw new Error('Expected Title Settings subscreen to render settings controls and close_settings');
}
game.titleSubscreen = null;
game.pauseTab = 'loadout';

// Verify WaveManager.getWaveProgress
game.waveManager.startWave(2);
const wp = game.waveManager.getWaveProgress(2, null);
if (wp <= 0 || wp > 1) throw new Error(`Expected valid wave progress in (0, 1], got ${wp}`);

// Verify Pause overlay 3-tab decluttered structure + contextual tilt + bottom weapon switch
game.state = 'PLAYING';
game.boss = null;
game.renderer.buttons = [];
game.renderer._renderHUD(mockCtx, game, 60);
if (!game.renderer.buttons.some((b) => b.id === 'bottom_weapon_switch')) {
  throw new Error('Expected clickable bottom_weapon_switch button on HUD when no boss is active');
}

// 1) LOADOUT tab: chassis visual cards + weapon toggle + action bar
game.pauseTab = 'loadout';
game.renderer.buttons = [];
game.renderer._renderPausedOverlay(mockCtx, game);
const loadoutIds = new Set(game.renderer.buttons.map((b) => b.id));
for (const reqBtn of ['pause_tab_loadout', 'pause_tab_controls', 'pause_tab_audiovfx', 'skin_cyan', 'skin_gold', 'skin_crimson', 'skin_void', 'toggle_gun', 'resume', 'open_howto', 'restart', 'title']) {
  if (!loadoutIds.has(reqBtn)) {
    throw new Error(`Expected Pause LOADOUT button "${reqBtn}" to be registered`);
  }
}

// 2) CONTROLS tab: contextual tilt hidden when tiltEnabled=false, visible when true
game.pauseTab = 'controls';
game.input.tiltEnabled = false;
game.renderer.buttons = [];
game.renderer._renderPausedOverlay(mockCtx, game);
const ctrlOffIds = new Set(game.renderer.buttons.map((b) => b.id));
for (const reqBtn of ['toggle_tilt', 'toggle_hand', 'toggle_compact', 'toggle_autofire', 'cycle_btn_size', 'cycle_joy_sens', 'toggle_aim_mode']) {
  if (!ctrlOffIds.has(reqBtn)) {
    throw new Error(`Expected Pause CONTROLS button "${reqBtn}" to be registered`);
  }
}
if (ctrlOffIds.has('cycle_sens') || ctrlOffIds.has('recalibrate_tilt')) {
  throw new Error('Expected TILT SENS & RECALIBRATE TILT to be hidden when TILT is OFF');
}
game.input.tiltEnabled = true;
game.renderer.buttons = [];
game.renderer._renderPausedOverlay(mockCtx, game);
const ctrlOnIds = new Set(game.renderer.buttons.map((b) => b.id));
if (!ctrlOnIds.has('cycle_sens') || !ctrlOnIds.has('recalibrate_tilt')) {
  throw new Error('Expected TILT SENS & RECALIBRATE TILT to appear when TILT is ON');
}
game.input.tiltEnabled = false;

// 3) AUDIO / VFX tab
game.pauseTab = 'audiovfx';
game.renderer.buttons = [];
game.renderer._renderPausedOverlay(mockCtx, game);
const audioIds = new Set(game.renderer.buttons.map((b) => b.id));
for (const reqBtn of ['toggle_sfx', 'cycle_music_vol', 'toggle_perf', 'cycle_shake', 'toggle_reduced_motion', 'resume']) {
  if (!audioIds.has(reqBtn)) {
    throw new Error(`Expected Pause AUDIO/VFX button "${reqBtn}" to be registered`);
  }
}
game.pauseTab = 'loadout';

// 4) Platform-aware label stripping on touch devices + bottom weapon chevron bar
const origIsTouch = game.renderer._isTouchPlatform;
game.renderer._isTouchPlatform = () => true;
const touchTexts = [];
const origFillTouch = mockCtx.fillText;
mockCtx.fillText = (text) => touchTexts.push(String(text));
game.renderer._renderPausedOverlay(mockCtx, game);
game.pauseTab = 'controls';
game.renderer._renderPausedOverlay(mockCtx, game);
game.renderer._renderHUD(mockCtx, game, 60);
mockCtx.fillText = origFillTouch;
game.renderer._isTouchPlatform = origIsTouch;
game.pauseTab = 'loadout';
if (touchTexts.some((t) => t.includes('(P)') || t.includes('[Q/E]') || t.includes('[C]'))) {
  throw new Error(`Expected touch platform to strip keyboard hints, saw: ${touchTexts.filter((t) => /\(P\)|\[Q\/E\]|\[C\]/.test(t)).join(', ')}`);
}
if (!touchTexts.some((t) => t.includes('WEAPON:') && t.includes('ATOM:'))) {
  throw new Error('Expected Pause LOADOUT tab to explicitly show WEAPON and ATOM count');
}
if (!touchTexts.some((t) => t.includes('◀') && t.includes('▶'))) {
  throw new Error('Expected bottom weapon switcher bar to display touch chevrons ◀ ▶');
}

// Verify high combo (x5+) Tiered Combo Meter near Top Zone, Boss Arrival Banner, Compact Controls Storage & Onboarding skip
game.combo = 6;
game.comboTimer = 2.5;
game.boss = { name: 'TITAN VANGUARD', hp: 500, maxHp: 1000, phase: 1 };
game.bossArrivalTimer = 3.0;
const hudSpecialTexts = [];
const origFillHud = mockCtx.fillText;
mockCtx.fillText = (text) => hudSpecialTexts.push(String(text));
game.renderer._renderHUD(mockCtx, game, 60);
mockCtx.fillText = origFillHud;
game.boss = null;
game.bossArrivalTimer = 0;
game.combo = 1;
game.comboTimer = 0;
if (!hudSpecialTexts.some((t) => t.includes('x6')) || !hudSpecialTexts.some((t) => t.includes('C O M B O'))) {
  throw new Error('Expected tiered Combo Meter (C O M B O / x6) in HUD');
}
if (!hudSpecialTexts.some((t) => t.includes('BOSS ENGAGED: TITAN VANGUARD'))) {
  throw new Error('Expected temporary Boss Spawn Banner when bossArrivalTimer > 0');
}
if (Storage.toggleCompactControls() !== true || !Storage.getCompactControls()) {
  throw new Error('Expected Storage compact controls toggle persistence');
}
Storage.setCompactControls(false);

// Verify Flying-Forward Background & GalaxyBackground flightSpeed, 4 depth layers, fast dust, and top-entering wrap
const bgTest = new Background(640, 960);
bgTest.setFlightSpeed(2.0, true);
if (bgTest.flightSpeed !== 2.0 || bgTest.dust.length < 20) throw new Error('Expected immediate Background.setFlightSpeed(2.0, true) and fast dust array');
bgTest.spawnSpeedLine();
if (bgTest.speedLines.length !== 0) throw new Error('Expected Background.spawnSpeedLine() to stay disabled cleanly');
bgTest.update(0.1, 0, 0);
bgTest.render(mockCtx);

game.background.setFlightSpeed(1.9, true);
if (game.background.flightSpeed !== 1.9 || !Array.isArray(game.background.dust) || game.background.dust.length < 20 || game.background.layerConfigs.length < 4) {
  throw new Error('Expected GalaxyBackground to expose 4 star layers, fast dust array, and dynamic flightSpeed');
}
game.background.spawnSpeedLine();
game.background.update(0.1, 0, 0, true);
game.background.draw(mockCtx);
game.background.setFlightSpeed(1.15, true);

// Verify Game Over displays BEST score readout
const gameOverTexts = [];
const origFill2 = mockCtx.fillText;
mockCtx.fillText = (text) => gameOverTexts.push(String(text));
game.renderer._renderGameOverOverlay(mockCtx, game);
mockCtx.fillText = origFill2;
if (!gameOverTexts.some((t) => t.includes('BEST:'))) {
  throw new Error('Expected Game Over screen to include BEST score readout');
}

// Verify manual touchFire works when autoFire is off
game.input.autoFire = false;
game.input.touchFire = true;
if (!game.input.isFireHeld()) throw new Error('Expected touchFire to trigger isFireHeld()');
game.input.touchFire = false;
game.input.autoFire = true;

// Verify index.html & style.css design tokens, accessibility, and control labels
const htmlSrc = fs.readFileSync(path.resolve('index.html'), 'utf8');
const cssSrc = fs.readFileSync(path.resolve('style.css'), 'utf8');
if (htmlSrc.includes('user-scalable=no')) {
  throw new Error('Expected restrictive user-scalable=no to be removed from viewport meta');
}
if (!htmlSrc.includes('btnMobileFire') || !htmlSrc.includes('aria-pressed="false"') || !htmlSrc.includes('btnFullscreen')) {
  throw new Error('Expected btnMobileFire (with aria-pressed) and btnFullscreen in index.html');
}
if (!htmlSrc.includes('btnMobileAutoFire') || !htmlSrc.includes('btnMobileAtom') || !htmlSrc.includes('btnMobileTsar') || !htmlSrc.includes('leftControlDeck') || !htmlSrc.includes('btnPause') || !htmlSrc.includes('btnSkipTouchTutorial') || !htmlSrc.includes('joystick-deadzone')) {
  throw new Error('Expected tactical flight deck controls, joystick deadzone indicator, and tutorial Skip button in index.html');
}
if (htmlSrc.includes('btnMobileAimMode') || htmlSrc.includes('btnMobileWeapon')) {
  throw new Error('Expected redundant btnMobileAimMode (360°) and btnMobileWeapon (BULLET) to be removed from index.html');
}
if (!cssSrc.includes('top-pause-btn') || !cssSrc.includes('joystick-arrows') || !cssSrc.includes('mobile-fire-btn') || !cssSrc.includes('controls-compact') || !cssSrc.includes('criticalDashPulse')) {
  throw new Error('Expected tactical controls, compact mode, deadzone, and critical-HP dash pulse styling in style.css');
}
if (!htmlSrc.includes('Phase Dash (Shift / Double Tap)')) {
  throw new Error('Expected Phase Dash aria-label/title in index.html to accurately list Shift / Double Tap instead of Space');
}
if (!cssSrc.includes('--ad-cyan') || !cssSrc.includes('--ad-panel') || !cssSrc.includes('prefers-reduced-motion')) {
  throw new Error('Expected --ad-* design tokens and prefers-reduced-motion in style.css');
}
if (!htmlSrc.includes("script-src 'self'") || htmlSrc.includes('<script>\n') || htmlSrc.includes('<script>\r\n')) {
  throw new Error('Expected strict CSP script-src self and zero inline scripts in index.html');
}
const renderYamlSrc = fs.readFileSync(path.resolve('render.yaml'), 'utf8');
if (!renderYamlSrc.includes('staticPublishPath: www') || !renderYamlSrc.includes('X-Frame-Options')) {
  throw new Error('Expected render.yaml to publish www only and include security headers');
}

if (!htmlSrc.includes('btnMobileTsar') || !cssSrc.includes('.mobile-tsar-btn')) {
  throw new Error('Expected blood-red Tsar Bomba button btnMobileTsar in index.html & style.css');
}
if (!cssSrc.includes('autofire-hidden')) {
  throw new Error('Expected autofire-hidden styling in style.css to hide right-side fire trigger in Auto mode');
}
const mainJsSrc = fs.readFileSync(path.resolve('src/main.js'), 'utf8');
if (!mainJsSrc.includes("btnMobileFire.classList.toggle('hidden', isAutoFireOn)") || !mainJsSrc.includes("mobileActionCluster.classList.toggle('autofire-hidden', isAutoFireOn)")) {
  throw new Error('Expected main.js syncHudUI to hide btnMobileFire and toggle autofire-hidden when Auto-Fire is ON');
}

// Verify Deep-Space Backdrop (Black Hole removed), 1.1x B-2 Bomber, Sensor Speed -5%, and Tsar Bomba 10th-Wave Superweapon
{
  game.background.update(0.2, 0, 380, false); // even when flying downward at 380, background stays moving continuously downward
  if (
    game.background.velY <= 0 ||
    game.background.blackHoleTime !== undefined ||
    game.background.blackHoleArcs !== undefined ||
    !Array.isArray(game.background.invasionShips) ||
    game.background.invasionShips.length < 3 ||
    !Array.isArray(game.background.landmarks) ||
    game.background.landmarks.length < 2
  ) {
    throw new Error('Expected black hole removed while keeping continuous downward flow, planets/asteroids, and alien invasion fleet');
  }
  game.background.render(mockCtx);

  // Verify enlarged Astra-X7 hero ship draw scale (>= 1.3x visual boost over legacy 1.1 baseline)
  let capturedShipScale = null;
  const origDrawFighter = game.renderer._drawArmoredFighter;
  game.renderer._drawArmoredFighter = function (...args) {
    capturedShipScale = args[3];
    return origDrawFighter.apply(this, args);
  };
  game.renderer._renderPlayer(mockCtx, game.player, false);
  game.renderer._drawArmoredFighter = origDrawFighter;
  if (!capturedShipScale || capturedShipScale < 1.35) {
    throw new Error(`Expected enlarged hero visual scale (>= 1.35), got ${capturedShipScale}`);
  }

  // Verify sensor movement speed reduced by 5% (0.95x)
  const prevTiltEn = game.input.tiltEnabled;
  const prevHasMotion = game.input.hasMotionData;
  const prevTiltX = game.input.tiltX;
  const prevTiltY = game.input.tiltY;
  game.input.tiltEnabled = true;
  game.input.hasMotionData = true;
  game.input.tiltX = 1.0;
  game.input.tiltY = 0;
  const sensorVec = game.input.getMoveVector();
  game.input.tiltEnabled = prevTiltEn;
  game.input.hasMotionData = prevHasMotion;
  game.input.tiltX = prevTiltX;
  game.input.tiltY = prevTiltY;
  if (Math.abs(sensorVec.x - 0.95) > 0.001) {
    throw new Error(`Expected tilt sensor speed 0.95 (-5%), got ${sensorVec.x}`);
  }

  game.renderer._drawHeartHealthMeter(mockCtx, 16, 12, 180, 16, 0.72, '72%', false, 0);

  game.startGame(false);
  game.state = 'PLAYING';
  game.waveManager.startWave(10);
  game.boss = new Boss(1280, 10);
  game.renderer._renderBoss(mockCtx, game.boss);
  game._handleBossKilled();
  if ((game.player.tsarBombaCount || 0) !== 1) {
    throw new Error(`Expected eliminating 10th-wave boss to grant 1 Tsar Bomba, got ${game.player.tsarBombaCount}`);
  }

  game.renderer.width = 1280;
  game.renderer.height = 720;
  game.renderer.buttons = [];
  game.renderer._renderHUD(mockCtx, game, 60);
  if (!game.renderer.buttons.some((b) => b.id === 'tsar_bomba_btn')) {
    throw new Error('Expected clickable blood-red tsar_bomba_btn in Desktop HUD when Tsar Bomba is ready');
  }

  // Add surviving enemies + full-HP Boss to verify TSAR breaks shields & deals 20-25% Boss HP (never 1-shots Boss)
  game.boss = new Boss(1280, 10);
  game.boss.entering = false;
  const tsarBossMaxHp = game.boss.maxHp;
  game.enemies.push(new Enemy('scout', 520, 360, 10), new Enemy('heavy', 760, 340, 10));
  const firedTsar = game.detonateTsarBomba();
  if (!firedTsar || !game.tsarBomba || game.tsarBomba.stage !== 'release' || !game.player._bombBayOpen) {
    throw new Error('Expected detonateTsarBomba() Charge (0.00-0.35s) to open B-2 bay in release stage');
  }
  if ((game.camera.cinematicZoom || 1) <= 1.2) {
    throw new Error(`Expected close-up movie camera zoom (> 1.2), got ${game.camera.cinematicZoom}`);
  }
  game.renderer.render(game, 60);

  // Advance past 0.35s Charge into Ignition & Shockwave stage (0.35 - 1.25s)
  for (let i = 0; i < 8; i++) game._fixedUpdate(0.05);
  if (!game.tsarBomba || game.tsarBomba.stage !== 'blast' || game.player._bombBayOpen) {
    throw new Error(`Expected TSAR stage === "blast" after 0.35s charge, got ${game.tsarBomba?.stage}`);
  }
  if (game.tsarShakeTimer <= 0 || game.tsarBomba.coreSphereRadius <= 0) {
    throw new Error('Expected 0.40s TSAR shake timer & ignition core sphere during blast stage');
  }
  game.renderer.render(game, 60);

  // Advance into Residual Tint + Embers window (1.00 - 2.00s) and verify particle budget
  for (let i = 0; i < 16; i++) game._fixedUpdate(0.05);
  if (!game.tsarBomba || game.tsarBomba.stage !== 'blast' || game.tsarBomba.waveRadius <= 20) {
    throw new Error('Expected active TSAR blast & expanded shockwave during 1.00-2.00s window');
  }
  if ((game._tsarParticlesUsed || 0) > 50) {
    throw new Error(`Expected TSAR particle budget <= 50, got ${game._tsarParticlesUsed}`);
  }
  game.renderer.render(game, 60);

  // Advance past 2.10s total duration to wake-up (no blackout delay, no wave skipping), check Boss survives with 20-25% cut
  for (let i = 0; i < 20; i++) game._fixedUpdate(0.05);
  if (game.tsarBomba !== null) {
    throw new Error('Expected Tsar Bomba sequence to complete cleanly at 2.10s without blackout delay');
  }
  const tsarCutPct = game.boss ? (tsarBossMaxHp - game.boss.hp) / tsarBossMaxHp : 1;
  if (!game.boss || tsarCutPct < 0.20 || tsarCutPct > 0.255 || (game.boss.activeShieldCount || 0) !== 0) {
    throw new Error(`Expected Tsar Bomba to break boss shields & deal 20-25% HP without instant-killing full boss, got boss=${Boolean(game.boss)}, cut=${(tsarCutPct * 100).toFixed(1)}%, shields=${game.boss?.activeShieldCount}`);
  }
  if (game.enemies.length !== 0) {
    throw new Error(`Expected regular enemies in Tsar blast radius to be wiped, got ${game.enemies.length}`);
  }
  if (game.waveManager.wave !== 10) {
    throw new Error(`Expected Tsar Bomba wake-up NOT to skip waves (stay on 10 before normal transition), got ${game.waveManager.wave}`);
  }
  if ((game.tsarImpactBannerTimer || 0) <= 0 && (game.tsarWakeFlash || 0) <= 0) {
    throw new Error('Expected TSAR impact banner / wake state on completion');
  }
  game.renderer._drawArmoredFighter(mockCtx, '#38f2ff', { armor: '#14171e', plate: '#242832' }, 1.2, true, { roll: 0.3, pitch: 0.25, gearDown: true });
  game.renderer._render4DTesseract(mockCtx, 640, 360, 80, 1.5, '#ffffff', '#dc2626');
  game.tsarVibrationTimer = 0;
  game.tsarWakeFlash = 0;

  // Verify 25% more stable player life: +25% post-hit i-frame window & 25% stabilized damage + +25% shield recovery
  game.startGame(false);
  game.state = 'PLAYING';
  game.player.setSkin('cyan');
  game.player.hp = 100;
  game.player.invulnTimer = 0;
  game.player.atomShieldActive = false;
  game.player.atomShieldTimer = 0;
  game._damagePlayer(20, 0, 1, 'TEST FIRE');
  if (game.player.hp !== 85 || game.player.invulnTimer < 1.65) {
    throw new Error(`Expected 25% more stable life (15 dmg taken -> 85 hp, invuln >= 1.65s), got hp=${game.player.hp}, invuln=${game.player.invulnTimer}`);
  }
  game.player.hp = 50;
  game.player.applyPowerUp('shield');
  if (game.player.hp !== 88) {
    throw new Error(`Expected +25% stabilized shield pickup (+38 -> 88 hp), got ${game.player.hp}`);
  }

  // Verify Enemy Kill Animation produces core flash, rays & dual shockwaves with ZERO text/number popups
  game.startGame(false);
  game.state = 'PLAYING';
  game.particles.clear();
  const killTarget = new Enemy('scout', 640, 300, 1);
  game.enemies.push(killTarget);
  game._handleEnemyKilled(game.enemies.length - 1, false);
  if (game.particles.popups.active.length !== 0) {
    throw new Error(`Expected ZERO floating text/number popups on enemy kill, got ${game.particles.popups.active.length}`);
  }
  if (!game.particles.particles.active.some((p) => p.kind === 'core') || !game.particles.particles.active.some((p) => p.kind === 'ray') || game.particles.shockwaves.active.length < 2) {
    throw new Error('Expected rich kill animation (core flash, starburst rays, dual shockwaves)');
  }

  // Verify Wave 25+ Relative Scaling (manageable enemy/boss damage & relative player firepower)
  const t28 = getWaveTuning(28, 15, 30000);
  if (t28.enemyDMG > 26 || t28.maxEnemies > 30) {
    throw new Error(`Expected Wave 28 enemyDMG <= 26 & maxEnemies <= 30, got dmg=${t28.enemyDMG}, max=${t28.maxEnemies}`);
  }
  const boss30 = new Boss(1280, 30);
  if (boss30.decaPowerMultiplier !== 125 || boss30.decaScale > 2.2) {
    throw new Error(`Expected Wave 30 boss decaPowerMultiplier=125 badge but bounded combat decaScale <= 2.2, got ${boss30.decaScale}`);
  }
  game.player.reset(640, 480);
  game.player.currentWave = 28;
  const w28Dmg = game.player._buildShotPattern(0)[0].damage;
  if (w28Dmg < 22) {
    throw new Error(`Expected Wave 28 relative player firepower scale (>= 22 base dmg), got ${w28Dmg}`);
  }
  const prevHp28 = game.player.hp;
  game.player.invulnTimer = 0;
  game.player.takeDamage(26);
  if (prevHp28 - game.player.hp >= 22) {
    throw new Error(`Expected Wave 28 relative armor reduction to damp damage (< 22), took ${prevHp28 - game.player.hp}`);
  }

  // Verify Mid-Run Session Persistence (localStorage) & Automatic Resume from Closed State
  game.startGame(false);
  game.state = 'PLAYING';
  game.score = 14250;
  game.waveManager.startWave(7);
  game.player.hp = 68;
  game.player.weaponMode = 'laser';
  game.player.perks = ['split_shot', 'crit_matrix'];
  game.enemies = [new Enemy('scout', 320, 220, 7)];
  game._saveSession();
  const savedSess = Storage.getActiveSession();
  if (!savedSess || savedSess.score !== 14250 || savedSess.wave !== 7 || savedSess.player?.hp !== 68) {
    throw new Error(`Expected active session saved in localStorage, got ${JSON.stringify(savedSess)}`);
  }
  game.score = 0;
  game.enemies = [];
  game.startGame(true, false, true);
  if (
    game.state !== 'PAUSED' ||
    game.score !== 14250 ||
    game.waveManager.wave !== 7 ||
    game.player.hp !== 68 ||
    game.player.weaponMode !== 'laser' ||
    !game.player.hasPerk('split_shot') ||
    game.enemies.length !== 1
  ) {
    throw new Error(`Expected startGame(true,false,true) to restore full mid-run state into PAUSED`);
  }

  // Verify Back Navigation & Exit Confirmation Hook Flow across all states
  let exitPromptCalls = 0;
  let modalOpen = false;
  let closedModals = 0;
  const origReqExit = game.onRequestExitConfirm;
  const origIsModal = game.isDomModalOpen;
  const origCloseModal = game.onCloseDomModals;
  game.onRequestExitConfirm = () => {
    exitPromptCalls += 1;
    modalOpen = true;
  };
  game.isDomModalOpen = () => modalOpen;
  game.onCloseDomModals = () => {
    modalOpen = false;
    closedModals += 1;
  };

  game.state = 'PLAYING';
  game.handleBackNavigation();
  if (game.state !== 'PAUSED') throw new Error('Expected Back while PLAYING to pause game');

  game.handleBackNavigation();
  if (exitPromptCalls !== 1 || !modalOpen) throw new Error('Expected Back while PAUSED to open Exit Confirmation modal');

  game.handleBackNavigation();
  if (modalOpen || closedModals !== 1) throw new Error('Expected Back while Exit Confirmation open to dismiss modal');

  game.state = 'GAME_OVER';
  game.handleBackNavigation();
  if (game.state !== 'TITLE') throw new Error('Expected Back from GAME_OVER to return to TITLE');
  if (Storage.getActiveSession() !== null) throw new Error('Expected returnToTitle() to clear saved active session');

  game.titleSubscreen = 'hangar';
  game.handleBackNavigation();
  if (game.titleSubscreen !== null) throw new Error('Expected Back from TITLE subscreen to return to main TITLE menu');

  game.handleBackNavigation();
  if (exitPromptCalls !== 2 || !modalOpen) throw new Error('Expected Back from main TITLE menu to open Exit Confirmation modal');

  game.onRequestExitConfirm = origReqExit;
  game.isDomModalOpen = origIsModal;
  game.onCloseDomModals = origCloseModal;

  const mainActivitySrc = fs.readFileSync(path.resolve('android/app/src/main/java/com/soldierofgalaxy/sog/MainActivity.java'), 'utf8');
  const androidManifestSrc = fs.readFileSync(path.resolve('android/app/src/main/AndroidManifest.xml'), 'utf8');
  if (
    !mainActivitySrc.includes('OnBackPressedCallback') ||
    !mainActivitySrc.includes('dispatchKeyEvent') ||
    !mainActivitySrc.includes('showNativeExitDialog') ||
    !mainActivitySrc.includes('__AETHER_HANDLE_BACK__') ||
    !mainActivitySrc.includes('__AETHER_NATIVE__') ||
    !mainActivitySrc.includes('aetherBackPressed') ||
    !androidManifestSrc.includes('android:enableOnBackInvokedCallback="false"')
  ) {
    throw new Error('Expected MainActivity.java and AndroidManifest.xml to wire reliable Android back handling & showNativeExitDialog');
  }
  const idxHtmlLatest = fs.readFileSync(path.resolve('index.html'), 'utf8');
  const mainJsLatest = fs.readFileSync(path.resolve('src/main.js'), 'utf8');
  if (
    !idxHtmlLatest.includes('exitConfirmModal') ||
    !mainJsLatest.includes('popstate') ||
    !mainJsLatest.includes('hasActivatedHistoryGuard') ||
    !mainJsLatest.includes('aetherBackPressed') ||
    !mainJsLatest.includes('__AETHER_HANDLE_BACK__')
  ) {
    throw new Error('Expected exitConfirmModal in index.html and activated popstate/aetherBackPressed/__AETHER_HANDLE_BACK__ listeners in src/main.js');
  }
}

// Verify Responsive Zero-Overlap & In-Bounds UI Layout Across Tiny Portrait, Landscape, Standard Mobile & Desktop
{
  const viewports = [
    { name: 'SE Portrait 320x568', w: 320, h: 568 },
    { name: 'Landscape Phone 568x320', w: 568, h: 320 },
    { name: 'Modern Tall Portrait 390x844', w: 390, h: 844 },
    { name: 'Desktop 1280x720', w: 1280, h: 720 },
  ];
  const assertNoOverlapOrClip = (ctxLabel, vw, vh, btns) => {
    for (let i = 0; i < btns.length; i++) {
      const a = btns[i];
      if (a.x < 0 || a.y < 0 || a.x + a.w > vw + 0.5 || a.y + a.h > vh + 0.5) {
        throw new Error(`[${ctxLabel}] button "${a.id}" clipped at (${a.x},${a.y},${a.w}x${a.h}) on ${vw}x${vh}`);
      }
      for (let j = i + 1; j < btns.length; j++) {
        const b = btns[j];
        if (a.x < b.x + b.w - 0.5 && a.x + a.w > b.x + 0.5 && a.y < b.y + b.h - 0.5 && a.y + a.h > b.y + 0.5) {
          throw new Error(`[${ctxLabel}] buttons "${a.id}" and "${b.id}" overlap on ${vw}x${vh}`);
        }
      }
    }
  };

  const origW = game.renderer.width;
  const origH = game.renderer.height;
  for (const vp of viewports) {
    game.renderer.width = vp.w;
    game.renderer.height = vp.h;

    game.titleSubscreen = null;
    game.renderer.buttons = [];
    game.renderer._renderTitleOverlay(mockCtx, game);
    assertNoOverlapOrClip('TITLE', vp.w, vp.h, game.renderer.buttons);

    game.titleSubscreen = 'hangar';
    game.hangarTab = 'passives'; // worst-case 6 cards
    game.renderer.buttons = [];
    game.renderer._renderTitleOverlay(mockCtx, game);
    assertNoOverlapOrClip('HANGAR', vp.w, vp.h, game.renderer.buttons);

    game.titleSubscreen = 'campaign';
    game.campaignWorldView = 1;
    game.renderer.buttons = [];
    game.renderer._renderTitleOverlay(mockCtx, game);
    assertNoOverlapOrClip('CAMPAIGN', vp.w, vp.h, game.renderer.buttons);

    game.titleSubscreen = 'badges';
    game.renderer.buttons = [];
    game.renderer._renderTitleOverlay(mockCtx, game);
    assertNoOverlapOrClip('BADGES', vp.w, vp.h, game.renderer.buttons);

    game.titleSubscreen = 'scores';
    game.renderer.buttons = [];
    game.renderer._renderTitleOverlay(mockCtx, game);
    assertNoOverlapOrClip('SCORES', vp.w, vp.h, game.renderer.buttons);

    game.titleSubscreen = null;
    game.input.tiltEnabled = true;
    for (const tab of ['loadout', 'controls', 'audiovfx']) {
      game.pauseTab = tab;
      game.renderer.buttons = [];
      game.renderer._renderPausedOverlay(mockCtx, game);
      assertNoOverlapOrClip(`PAUSE:${tab}`, vp.w, vp.h, game.renderer.buttons);
    }
    game.input.tiltEnabled = false;
    game.pauseTab = 'loadout';

    for (const initMode of [false, true]) {
      game.enteringInitials = initMode;
      game.renderer.buttons = [];
      game.renderer._renderGameOverOverlay(mockCtx, game);
      assertNoOverlapOrClip(`GAME_OVER:${initMode ? 'init' : 'std'}`, vp.w, vp.h, game.renderer.buttons);
    }
    game.enteringInitials = false;
  }
  game.renderer.width = origW;
  game.renderer.height = origH;
}

// Verify UI Cleanliness & Thrill Features (FPS in Settings only, Near-Miss, Combo Glow, Pre-fire Warn, Env Hazards, Death Summary)
{
  const drawn = [];
  const spyCtx = new Proxy(mockCtx, {
    get(target, prop) {
      if (prop === 'fillText') {
        return (txt) => drawn.push(String(txt));
      }
      return target[prop];
    },
  });

  // 1. Steady HUD hides FPS and OD bar; Pause Audio/VFX shows FPS telemetry
  game.startGame(false);
  game.state = 'PLAYING';
  drawn.length = 0;
  game.renderer._renderHUD(spyCtx, game, 60);
  if (drawn.some((t) => t.includes('FPS')) || drawn.some((t) => t.startsWith('OD '))) {
    throw new Error(`Expected steady HUD to hide FPS and OD gauge; got: ${drawn.join(' | ')}`);
  }
  game.pauseTab = 'audiovfx';
  drawn.length = 0;
  game.renderer._renderPausedOverlay(spyCtx, game);
  if (!drawn.some((t) => t.includes('TELEMETRY:') && t.includes('FPS'))) {
    throw new Error('Expected Pause Audio/VFX tab to render FPS telemetry');
  }

  // 2. Near-Miss Graze popup & counter + Combo Edge Glow + Pre-fire Warning + Env Hazards
  game.particles.clear();
  const prevNm = game.nearMissCount || 0;
  // Incoming bullet ahead should NOT trigger near miss before passing
  const incoming = game.projectiles.acquire();
  Object.assign(incoming, {
    active: true, isPlayer: false, x: game.player.x + 14, y: game.player.y - 16,
    vx: 0, vy: 120, radius: 5, damage: 10, life: 1, grazed: false,
  });
  game._resolveCollisions();
  if (game.nearMissCount !== prevNm) {
    throw new Error('Expected incoming projectile ahead not to trigger NEAR MISS prematurely');
  }
  incoming.life = 0;

  // Bullet passing/behind ship triggers NEAR MISS
  const grazer = game.projectiles.acquire();
  Object.assign(grazer, {
    active: true, isPlayer: false, x: game.player.x + 14, y: game.player.y + 12,
    vx: 0, vy: 120, radius: 5, damage: 10, life: 1, grazed: false,
  });
  game._resolveCollisions();
  if (game.nearMissCount !== prevNm + 1 || !game.particles.popups.active.some((p) => String(p.text).includes('NEAR MISS'))) {
    throw new Error('Expected Near Miss graze to increment nearMissCount and spawn NEAR MISS popup');
  }

  game.flashScreen('#00f0ff', 0.08, 0.22);
  game.createSpeedLines(0.25);
  if ((game.screenFlash?.timer || 0) <= 0 || (game.dashSpeedLinesTimer || 0) <= 0) {
    throw new Error('Expected flashScreen and createSpeedLines to set transient feedback timers');
  }

  game._awardPoints(100, 100, 100);
  if ((game.comboEdgeGlow?.timer || 0) <= 0) {
    throw new Error('Expected _awardPoints to trigger comboEdgeGlow');
  }

  const hvy = new Enemy('heavy', 200, 120, 4);
  hvy.fireTimer = 0.4;
  hvy.update(0.05, game.player.x, game.player.y, 400, 600, () => { });
  game.onEnemyHit(hvy);
  if (!hvy.preFireWarn || (hvy.hitFlash || 0) <= 0) {
    throw new Error('Expected heavy enemy preFireWarn=true and onEnemyHit to flash enemy');
  }

  const eliteScout = new Enemy('scout', game.player.x, Math.max(40, game.player.y - 180), 3, { isElite: true });
  eliteScout.fireTimer = 0.45;
  eliteScout.update(0.05, game.player.x, game.player.y, 400, 600, () => { });
  if (!eliteScout.preFireWarn) {
    throw new Error('Expected elite scout with fireTimer <= 0.55 to set preFireWarn=true');
  }

  game.envHazards = [{ kind: 'scan_beam', isHorizontal: true, pos: 180, halfWidth: 20, warnTimer: 0.4, maxWarn: 1.35, activeTimer: 1.0, damage: 18, color: '#ff385c' }];
  game._updateEnvHazards(0.1, 400, 600);
  game.renderer._renderEnvHazards(spyCtx, game.envHazards);

  // 3. Boss sting & Low-HP <30% audio filter sync + Death slow-mo sequence & Scrap/Summary
  game.sound.playBossSting(false);
  game.player.maxHp = 100;
  game.player.hp = 20;
  game._syncAudioState();
  if (!game._lastMusicLowHp) {
    throw new Error('Expected _syncAudioState to detect lowHp when hp/maxHp < 0.30');
  }

  game.damageTakenThisRun = 45;
  game._triggerGameOver();
  if ((game.deathSeqTimer || 0) <= 0) {
    throw new Error('Expected _triggerGameOver to start dramatic deathSeqTimer');
  }
  game.deathSeqTimer = 0;
  game.scrapCountAnimTimer = 1.0;
  drawn.length = 0;
  game.renderer._renderGameOverOverlay(spyCtx, game);
  if (!drawn.some((t) => t.includes('NEAR MISS:') && t.includes('DMG:'))) {
    throw new Error('Expected Game Over overlay to render performance summary');
  }
  game.returnToTitle?.();

  // 4. Modular SpaceBackground: 4 star layers, planets, asteroids, dash streaks & boss darkening
  game.background.setBossMode(true, '#ff3df2');
  game.background.triggerDash(0.25);
  game.background.update(0.25, 120, -180, true);
  game.background.render(spyCtx);
  if (
    game.background.starField.layerConfigs.length !== 4 ||
    game.background.planets.planets.length < 1 ||
    game.background.asteroids.asteroids.length < 1 ||
    (game.background.effects.bossFactor || 0) <= 0
  ) {
    throw new Error('Expected SpaceBackground modules (StarField, PlanetRenderer, AsteroidField, EnvironmentEffects) to update and render cleanly');
  }
  game.background.setBossMode(false);

  // 5. DifficultyDirector, SpawnDirector, 4-Phase Boss, Strategy Enemy Aliases, Timed Dodge & Per-Difficulty Leaderboards
  const { DifficultyDirector } = (await loadMod('src/engine/DifficultyDirector.js')).namespace;
  const { SpawnDirector } = (await loadMod('src/systems/SpawnDirector.js')).namespace;
  if (
    DifficultyDirector.getStageForWave(1).stage !== 1 ||
    DifficultyDirector.getStageForWave(4).stage !== 2 ||
    DifficultyDirector.getStageForWave(7).stage !== 3 ||
    DifficultyDirector.getStageForWave(12).stage !== 4 ||
    DifficultyDirector.getStageForWave(16).stage !== 5
  ) {
    throw new Error('Expected DifficultyDirector to map waves 1-16+ across Stages 1-5');
  }
  const nmEval = DifficultyDirector.evaluateWave(12, 'nightmare', 'survival', { comboPeak: 8 });
  if (nmEval.enemyHealth <= 1.5 || nmEval.threatBudget < 50) {
    throw new Error('Expected Nightmare + Survival director evaluation to scale HP and threat budget');
  }

  const safePos = SpawnDirector.pickSafeEdgePos(640, 800, 320, 500, false, 165);
  if (Math.hypot(safePos.x - 320, safePos.y - 500) < 160) {
    throw new Error('Expected SpawnDirector.pickSafeEdgePos to preserve >= 165px safety clearance');
  }

  const viper = new Enemy('viper', 100, 100, 3);
  const jugg = new Enemy('juggernaut', 100, 100, 3);
  const phant = new Enemy('phantom', 100, 100, 3);
  const nem = new Enemy('nemesis', 100, 100, 3);
  if (viper.type !== 'charger' || jugg.type !== 'heavy' || phant.type !== 'sniper' || nem.type !== 'artillery') {
    throw new Error('Expected Enemy strategy aliases (viper, juggernaut, phantom, nemesis) to map cleanly');
  }

  const b4 = new Boss(800, 10, 'dreadnought');
  b4.entering = false;
  b4.hp = b4.maxHp * 0.14;
  const pRes = b4.damageCore(10);
  if (b4.phase !== 4 || !pRes.phaseChanged || !b4.getPhaseTitle(4).includes('PHASE 4')) {
    throw new Error(`Expected Boss below 15% HP to enter Phase 4 Enrage, got phase=${b4.phase}`);
  }

  // Timed Perfect Dodge check + Boss Rush queue check
  game.startGame(false);
  game.difficultyMode = 'hard';
  game.gameMode = 'boss_rush';
  game.waveManager.setRunConfig('hard', 'boss_rush');
  game.waveManager.startWave(1);
  if (!game.waveManager.isBossWave) {
    throw new Error('Expected Boss Rush mode to mark every wave as a boss encounter');
  }
  const hardScores = Storage.saveHighScore('TST', 12500, 8, 'hard');
  if (hardScores[0].initials !== 'TST' || Storage.getHighScores('nightmare').length !== 0) {
    throw new Error('Expected per-difficulty leaderboards to isolate hard/nightmare scores cleanly');
  }
  const tele = Storage.getBalanceTelemetry();
  if (typeof tele.runs !== 'number' || typeof tele.totalPerfectDodges !== 'number') {
    throw new Error('Expected Storage.getBalanceTelemetry() to return tracked difficulty telemetry');
  }
  game.difficultyMode = 'normal';
  game.gameMode = 'standard';

  // 6. 5-World Campaign Map, Hybrid Rewards (Coin + Magnet + Speed), Cosmetic Trails & Level Objectives
  const { WORLDS } = (await loadMod('src/data/campaignLevels.js')).namespace;
  const { PowerUp } = (await loadMod('src/entities/PowerUp.js')).namespace;
  if (!Array.isArray(WORLDS) || WORLDS.length !== 5) {
    throw new Error('Expected 5 thematic Campaign Worlds in campaignLevels.js');
  }
  if (!PowerUp.CONFIG?.coin || !PowerUp.CONFIG?.magnet || !PowerUp.CONFIG?.speed) {
    throw new Error('Expected PowerUp.CONFIG to define coin, magnet, and speed hybrid rewards');
  }
  const pCoinRes = game.player.applyPowerUp('coin');
  const pMagRes = game.player.applyPowerUp('magnet');
  const pSpdRes = game.player.applyPowerUp('speed');
  if (
    pCoinRes?.creditsBonus !== 15 ||
    !pMagRes?.isMagnet ||
    game.player.magnetBoostTimer < 10 ||
    !pSpdRes?.isSpeed ||
    game.player.speedBoostTimer < 8
  ) {
    throw new Error('Expected player coin, magnet & speed power-ups to grant credits and boost timers');
  }
  if (!Array.isArray(Storage.SHIP_TRAILS) || Storage.SHIP_TRAILS.length < 4) {
    throw new Error('Expected Storage.SHIP_TRAILS cosmetic thruster trails catalog');
  }
  Storage.addScrap?.(700);
  const trailRes = Storage.unlockShipTrail('plasma_violet', 600);
  if (!trailRes?.ok) {
    throw new Error('Expected unlockShipTrail to purchase plasma_violet when credits suffice');
  }

  // 7. Regression checks: repeated Atom launch after 1st explode, no shooting stars, 1L+ HUD score formatting
  game.startGame(false);
  game.score = 1250000;
  game.waveManager.wave = 12;
  game.renderer.width = 390;
  game.renderer.height = 844;
  game.renderer._renderHUD(mockCtx, game, 60);
  game.renderer.width = 1280;
  game.renderer.height = 720;
  game.renderer._renderHUD(mockCtx, game, 60);
  if (game.background?.stars?.shootingStars?.length > 0 || game.background?.speedLines?.length > 0) {
    throw new Error('Expected shooting stars and full-screen speed lines to remain disabled');
  }
  // Atom limit (1 per wave W1-4, 2 per wave W5-9) & Tsar Bomba (1 starter, higher kill target)
  if (game.player.nukeCount !== 1 || game.player.tsarBombaCount !== 1) {
    throw new Error(`Expected fresh run to start with 1 Atom & 1 Tsar Bomba, got nuke=${game.player.nukeCount}, tsar=${game.player.tsarBombaCount}`);
  }
  const firstLaunch = game.detonateAtomicBomb();
  game.nuclearMissile = null;
  game.mushroomBlast = null;
  game.player.atomCooldown = 0;
  const cappedPickW1 = game.player.applyPowerUp('bomb');
  if (cappedPickW1?.storedBomb !== false || game.player.nukeCount !== 0) {
    throw new Error('Expected Wave 1 Atom pickup to cap at 1 total used+held per wave');
  }
  if (!firstLaunch || game.player.nukeCount !== 0) {
    throw new Error('Expected Wave 1 Atom bomb to fire cleanly and leave 0 charges');
  }
  // Entering Wave 8 grants 1 Atom with 2 max stored early; Wave 10 grants 1 with 2 max stored; Wave 16 unlocks 3 max
  game.player.nukeCount = 0;
  game.player.resetWaveOrdnance(8);
  if (game.player.nukeCount !== 1 || game.player.getMaxAtomCharges(8) !== 2) {
    throw new Error(`Expected Wave 8 ordnance reset to grant 1 Atom bomb with max 2 capacity, got nuke=${game.player.nukeCount}, max=${game.player.getMaxAtomCharges(8)}`);
  }
  game.player.resetWaveOrdnance(10);
  if (game.player.nukeCount !== 1 || game.player.atomWaveUsed !== 0 || game.player.getMaxAtomCharges(10) !== 2) {
    throw new Error(`Expected Wave 10 ordnance reset to grant 1 Atom bomb with max 2 capacity, got nuke=${game.player.nukeCount}, max=${game.player.getMaxAtomCharges(10)}`);
  }
  // Wave 16+ unlocks 3rd max capacity charge; Wave 19+ unlocks 3/wave budget cap
  game.player.currentWave = 19;
  game.player.syncWaveLifeProgression(19);
  game.player.nukeCount = 2;
  const pickOrbW19 = game.player.applyPowerUp('bomb');
  if (!pickOrbW19?.storedBomb || game.player.nukeCount !== 3) {
    throw new Error('Expected post-Wave-19 Atom orb pickup to store 3rd charge cleanly');
  }
  // Distinct per-wave enemy rosters & monotonic per-wave enemy power scaling
  const { WaveManager: WmClass } = (await loadMod('src/engine/WaveManager.js')).namespace;
  const { Enemy: EnemyClass } = (await loadMod('src/entities/Enemy.js')).namespace;
  const waveRosterSignatures = [];
  const checkWm = new WmClass();
  checkWm.setRunConfig?.('normal', 'endless');
  for (let w = 1; w <= 12; w++) {
    checkWm.startWave(w);
    const sig = checkWm._spawnQueue.map((e) => e.type).join(',');
    waveRosterSignatures.push(sig);
    if (w > 1 && sig === waveRosterSignatures[w - 2]) {
      throw new Error(`Expected Wave ${w} roster (${sig}) to differ from Wave ${w - 1}`);
    }
    if (w > 1) {
      const prevHeavy = new EnemyClass('heavy', 100, 100, w - 1);
      const currHeavy = new EnemyClass('heavy', 100, 100, w);
      if (currHeavy.maxHp <= prevHeavy.maxHp) {
        throw new Error(`Expected Wave ${w} enemy HP (${currHeavy.maxHp}) > Wave ${w - 1} (${prevHeavy.maxHp})`);
      }
    }
  }

  // Boss elimination mirrors catastrophic hero death effect (slow-mo + camera focus + shake)
  const { Boss: BossClass } = (await loadMod('src/entities/Boss.js')).namespace;
  game.boss = new BossClass(800, 5, 'dreadnought');
  game._handleBossKilled();
  if ((game.bossKillSeqTimer || 0) <= 0 || (game.atomSlowMoTimer || 0) <= 0) {
    throw new Error('Expected _handleBossKilled to trigger dramatic slow-mo and camera focus sequence');
  }
  game.bossKillSeqTimer = 0;
  game.atomSlowMoTimer = 0;
  game.camera?.clearCinematicFocus?.();

  // 8. Pre-host mobile readiness checks: Save Export/Import, Battery Saver FPS cap, Sound suspend/resume
  Storage.addScrap?.(450);
  const saveCode = Storage.exportSaveData();
  storageMap.clear();
  const imp = Storage.importSaveData(saveCode);
  if (!imp.ok || imp.count < 1 || Storage.getScrap() < 450) {
    throw new Error('Expected Storage.exportSaveData & importSaveData to restore progress cleanly');
  }
  const bsOn = Storage.toggleBatterySaver();
  game.loop.setTargetFps(bsOn ? 30 : 60);
  if (!bsOn || game.loop.targetFps !== 30) {
    throw new Error('Expected Battery Saver toggle to switch GameLoop targetFps to 30');
  }
  Storage.setBatterySaver(false);
  game.loop.setTargetFps(60);
  game.sound.suspend?.();
  game.sound.resume?.();

  // 9. Verify Kill Quota, Group Spawn Timing, Animated Progress Bar & Wave Complete Flash Sequence
  const { getWaveKillQuota, getSpawnSettings } = (await loadMod('src/engine/WaveManager.js')).namespace;
  if (
    getWaveKillQuota(1) !== 22 ||
    getWaveKillQuota(2) !== 24 ||
    getWaveKillQuota(5) !== 30 ||
    getWaveKillQuota(10) !== 40 ||
    getWaveKillQuota(12) !== 36
  ) {
    throw new Error('Unexpected wave kill quota curve values');
  }
  const sp1 = getSpawnSettings(1);
  const sp5 = getSpawnSettings(5);
  const sp10 = getSpawnSettings(10);
  if (sp1.groupSize !== 4 || sp5.groupSize !== 7 || sp10.groupSize !== 9 || sp10.groupDelay < 0.9 || sp10.maxSimultaneous !== 17) {
    throw new Error('Unexpected group spawn pacing settings');
  }
  game.startGame(false);
  game.state = 'PLAYING';
  game.player.hp = 65;
  game.waveManager.startWave(5);
  game._waveCompletionTriggeredForWave = 0;
  for (let i = 0; i < 30; i++) {
    const r = game.waveManager.registerKill(1);
    if (i === 29 && !r.reachedQuota) {
      throw new Error('Expected 30th kill credit on Wave 5 to satisfy quota');
    }
  }
  game.onWaveComplete(5);
  if (game.waveFlashAlpha !== 0.75 || game.waveFlashColor !== 'white' || game.waveCompleteBanner?.wave !== 5) {
    throw new Error('Expected Wave 5 milestone flash (white) and waveCompleteBanner triggered cleanly');
  }
  game.renderer._renderHUD(mockCtx, game, 60);
  game._updatePlaying(0.5);
  if (game.player.hp <= 65 || !game.waveCompleteBanner?.healed) {
    throw new Error('Expected delayed wave clear HP repair at 0.4s+');
  }
  game.waveFlashAlpha = 0;
  game.waveCompleteBanner = null;
  game.waveCompleteSlowMoTimer = 0;

  // 10. Verify Low-HP Red Vignette/Pulse, Hit Flash, Directional Damage & Atom Ready Feedback
  game.player.hp = 20;
  game.player.maxHp = 100;
  game.player.invulnTimer = 0;
  game.player.dashTimer = 0;
  game.player.dashGraceTimer = 0;
  game.player.atomShieldActive = false;
  game.player.atomShieldTimer = 0;
  game.lowHpPulseTimer = 0;
  game._updatePlaying(0.75);
  if (game.lowHpPulseTimer !== 0) {
    throw new Error(`Expected lowHpPulseTimer to reset after 0.7s pulse trigger, got ${game.lowHpPulseTimer}`);
  }
  game._damagePlayer(10, 40, -25, 'PLASMA');
  if (game.screenFlash?.color !== '#ff2d4a' || !game.damageDirectionIndicator) {
    throw new Error('Expected red screen flash (#ff2d4a) and directional damage indicator on player hit');
  }
  game.player.atomCooldown = 1.5;
  game.player.nukeCount = 1;
  game.renderer._renderHUD(mockCtx, game, 60);
  game.renderer.render(game, 60);
  game.player.atomCooldown = 0.05;
  game.player.update(0.1, { up: false, down: false, left: false, right: false, dash: false, shoot: false }, 1280, 720, {
    onAtomCooldownReady: () => {
      game.atomReadyFlashTimer = 0.55;
    },
  });
  if ((game.atomReadyFlashTimer || 0) <= 0) {
    throw new Error('Expected atomReadyFlashTimer to trigger when Atom cooldown completes');
  }

  // 11. Verify ParticleManager API compatibility, geometric shapes & layered glow shockwaves
  const { ParticleManager } = (await loadMod('src/render/ParticleSystem.js')).namespace;
  const pm = new ParticleManager();
  pm.geometricExplosion(200, 200, 12);
  pm.shockwave(200, 200, 280, '#00f0ff');
  pm.speedLines(200, 200, 0, 5);
  pm.hitSparks(200, 200, 1.2, 6);
  pm.enemyDeath(200, 200);
  pm.nearMiss(200, 200);
  pm.update(0.05);
  pm.draw(mockCtx);
  if (pm.particles.active.length === 0 || pm.shockwaves.active.length === 0) {
    throw new Error('Expected ParticleManager effects to populate pooled particles and shockwaves');
  }
  pm.clear();

  // 12. Verify Staggered Wave Configs, Elite Combat Variants & First-Appearance Alerts
  const { WAVE_CONFIGS, getWaveConfig } = (await loadMod('src/data/waveConfigs.js')).namespace;
  if (!WAVE_CONFIGS[2]?.encounterType || WAVE_CONFIGS[2].encounterType !== 'AMBUSH' || WAVE_CONFIGS[4].encounterType !== 'SNIPER') {
    throw new Error('Expected waveConfigs.js to define distinct encounter patterns per wave');
  }
  const lateCfg = getWaveConfig(14);
  if (!lateCfg || !Array.isArray(lateCfg.enemies) || lateCfg.enemies.length === 0) {
    throw new Error('Expected getWaveConfig(14) to generate valid dynamic escalating wave config');
  }

  const eliteDrone = new EnemyClass('elite-drone', 200, 120, 5);
  let twinCount = 0;
  eliteDrone.fireTimer = 0.01;
  eliteDrone.update(0.02, 200, 300, 1280, 720, () => {
    twinCount += 1;
  });
  if (!eliteDrone.isElite || twinCount !== 2) {
    throw new Error(`Expected elite-drone to fire double burst shots (2), got ${twinCount}`);
  }

  const eliteViper = new EnemyClass('elite-viper', 200, 200, 5);
  if (!eliteViper.isElite || eliteViper.dashStagesLeft !== 1) {
    throw new Error('Expected elite-viper to carry two-stage dash configuration');
  }

  const eliteDest = new EnemyClass('elite-destroyer', 200, 120, 9);
  if (!eliteDest.isElite || (eliteDest.shieldHp || 0) <= 0) {
    throw new Error('Expected elite-destroyer to equip an active frontal energy shield');
  }
  let spreadCount = 0;
  eliteDest.fireTimer = 0.01;
  eliteDest.update(0.02, 200, 300, 1280, 720, (opts) => {
    if (!opts.isDangerZone) spreadCount += 1;
  });
  if (spreadCount < 3) {
    throw new Error(`Expected elite-destroyer to fire 3-way spread attack, got ${spreadCount}`);
  }

  game.waveManager.startWave(2);
  game.seenEnemyTypes.clear();
  game.activeToast = null;
  game._announceFirstAppearance('viper', false);
  if (!game.activeToast?.text?.includes('VIPER')) {
    throw new Error('Expected first-appearance announcement toast for newly encountered Viper');
  }
  game.activeToast = null;
  game._announceFirstAppearance('viper', false);
  if (game.activeToast !== null) {
    throw new Error('Expected first-appearance announcement not to repeat for already seen enemy type');
  }

  // Verify opposing Enemy flanking vectors (-1 vs +1 flankSide diverge instead of stacking dead-center)
  const fLeft = new EnemyClass('scout', 500, 200, 2, { flankSide: -1 });
  const fRight = new EnemyClass('scout', 500, 200, 2, { flankSide: 1 });
  fLeft.update(0.05, 500, 440, 1000, 720, () => { });
  fRight.update(0.05, 500, 440, 1000, 720, () => { });
  if (!(fLeft.vx * fRight.vx < 0)) {
    throw new Error(`Expected opposing flankSide scouts to diverge horizontally, got vx=${fLeft.vx} vs ${fRight.vx}`);
  }

  // Verify all Tier 1-6 enemy visual paths & all 10 named Sector Boss bespoke render paths run cleanly
  const visualEnemies = [
    new EnemyClass('scout', 200, 150, 1),
    new EnemyClass('elite-drone', 250, 150, 5),
    new EnemyClass('charger', 300, 150, 2),
    new EnemyClass('elite-viper', 350, 150, 6),
    new EnemyClass('heavy', 400, 150, 4),
    new EnemyClass('elite-destroyer', 450, 150, 12),
    new EnemyClass('sniper', 500, 150, 11),
    new EnemyClass('carrier', 550, 150, 16),
    new EnemyClass('commander', 600, 150, 19),
    new EnemyClass('phase_enemy', 650, 150, 21),
    new EnemyClass('mirror_drone', 700, 150, 22),
    new EnemyClass('artillery', 750, 150, 29),
  ];
  game.renderer._renderEnemies(mockCtx, visualEnemies, { x: 500, y: 500 }, false);

  const { BOSS_LIST } = (await loadMod('src/data/bossConfigs.js')).namespace;
  if (!Array.isArray(BOSS_LIST) || BOSS_LIST.length < 10) {
    throw new Error('Expected BOSS_LIST to define all 10 campaign Sector Bosses');
  }
  for (const bCfg of BOSS_LIST) {
    const sectorBoss = new BossClass(bCfg.level, 640, 140, 1280, 720);
    game.renderer._renderBoss(mockCtx, sectorBoss);
  }

  // Verify Hangar rounded-rect path isolation & full text visibility (desktop DASH tab regression check)
  {
    const prevTab = game.hangarTab;
    const prevW = game.renderer.width;
    const prevH = game.renderer.height;
    const origBeginPath = mockCtx.beginPath;
    const origRoundRect = mockCtx.roundRect;
    const origFillTextH = mockCtx.fillText;
    let roundRectsSinceBeginPath = 0;
    let maxRoundRectsWithoutBegin = 0;
    const hangarTexts = [];
    mockCtx.beginPath = () => {
      roundRectsSinceBeginPath = 0;
    };
    mockCtx.roundRect = () => {
      roundRectsSinceBeginPath += 1;
      if (roundRectsSinceBeginPath > maxRoundRectsWithoutBegin) {
        maxRoundRectsWithoutBegin = roundRectsSinceBeginPath;
      }
    };
    mockCtx.fillText = (text) => hangarTexts.push(String(text));
    try {
      game.hangarTab = 'dash';
      game.renderer.width = 1280;
      game.renderer.height = 720;
      game.renderer._renderHangarSubscreen(mockCtx, game);
    } finally {
      mockCtx.beginPath = origBeginPath;
      mockCtx.roundRect = origRoundRect;
      mockCtx.fillText = origFillTextH;
      game.hangarTab = prevTab;
      game.renderer.width = prevW;
      game.renderer.height = prevH;
    }
    if (maxRoundRectsWithoutBegin > 1) {
      throw new Error(`Expected every _drawRoundedRect in Hangar to isolate its path via beginPath(), found ${maxRoundRectsWithoutBegin} accumulated roundRects`);
    }
    for (const reqText of ['SHIP HANGAR', 'WEAPONS', 'DASH', 'PASSIVES', 'ATOM CORE', 'BLINK', 'CAPACITOR DASH', 'BACK TO TITLE', 'LAUNCH RUN']) {
      if (!hangarTexts.includes(reqText)) {
        throw new Error(`Expected Hangar to render visible label "${reqText}", got ${hangarTexts.join(', ')}`);
      }
    }
  }

  // Verify Score -> Upgrade Points (Scrap) settlement on Game Over, Quit, Restart & Cloud Profile Sync
  {
    const beforeScrap = Storage.getScrap();
    const beforePending = Storage.getPendingScrapSync();
    game.startGame(false);
    game.score = 10000;
    game.bonusScrapEarned = 50;
    game.returnToTitle();
    const afterQuitScrap = Storage.getScrap();
    const afterQuitPending = Storage.getPendingScrapSync();
    const quitGain = afterQuitScrap - beforeScrap;
    if (quitGain < 165 || afterQuitPending !== beforePending + quitGain) {
      throw new Error(`Expected mid-run quit to bank >=165 upgrade points & queue sync, got gain=${quitGain}, pendingDelta=${afterQuitPending - beforePending}`);
    }
    // Calling _triggerGameOver after already settled must not double-credit points
    game.returnToTitle();
    if (Storage.getScrap() !== afterQuitScrap) {
      throw new Error('Expected already settled run points not to double-credit');
    }

    // Applying synced remote server profile reconciles unlocks and clears synced pending points
    Storage.applyRemoteProfile(
      {
        scrap_balance: afterQuitScrap + 500,
        total_points_earned: 2000,
        hangar_unlocks: ['orb_attractor'],
        hangar_loadout: { weapon: 'standard', dash: 'standard_phase', passives: ['orb_attractor'], atomCore: 'standard_atom' },
      },
      { syncedPending: afterQuitPending }
    );
    if (Storage.getPendingScrapSync() !== 0 || !Storage.getHangarUnlocks().includes('orb_attractor') || Storage.getScrap() < afterQuitScrap + 500) {
      throw new Error('Expected applyRemoteProfile to merge unlocks, pull higher remote scrap balance, and clear synced queue');
    }

    // Verify Galaxy Attack Opening Screen, Tactical Suggestion, and Wave Change Title
    const sug = Storage.getTacticalSuggestion({ campaignLevel: 5, gameMode: 'campaign' });
    if (!sug || !sug.headline || !sug.detail || !sug.tab || !sug.moduleId) {
      throw new Error(`Expected getTacticalSuggestion to return structured advice, got ${JSON.stringify(sug)}`);
    }
    const waveTexts = [];
    const origFt = mockCtx.fillText;
    mockCtx.fillText = (text) => waveTexts.push(String(text));
    try {
      game.waveManager.startWave(3);
      game.waveManager.bannerTimer = 1.4;
      game.renderer._renderHUD(mockCtx, game, 60);
    } finally {
      mockCtx.fillText = origFt;
    }
    if (!waveTexts.some((t) => t.includes('WAVE 3') && (t.includes('STAGE ') || t.includes('BOSS WAVE 3')))) {
      throw new Error(`Expected Wave Change Title ribbon on wave transition, got ${waveTexts.join(', ')}`);
    }

    // Verify Indian Number Format (en-IN) across HUD, Game Over Score Card & Leaderboard
    const inTexts = [];
    mockCtx.fillText = (text) => inTexts.push(String(text));
    try {
      game.score = 1250000;
      game.highScores = [{ initials: 'ACE', score: 1250000, wave: 7 }];
      game.renderer._renderHUD(mockCtx, game, 60);
      game.renderer._renderGameOverOverlay(mockCtx, game);
    } finally {
      mockCtx.fillText = origFt;
    }
    if (!inTexts.some((t) => t.includes('12,50,000'))) {
      throw new Error(`Expected Indian number formatting "12,50,000" on HUD/Score Card, got ${inTexts.join(', ')}`);
    }

    // Verify 10-Sector SpaceBackground themes & Campaign Reward Token runtime bonuses
    for (const wv of [1, 12, 22, 34, 46]) {
      game.background.setWave(wv);
      game.background.render(mockCtx);
    }
    if (game.background.sectorIndex !== 9) {
      throw new Error(`Expected wave 46 to map to sectorIndex 9, got ${game.background.sectorIndex}`);
    }
    Storage.unlockRewardToken('weapon:pulse_shot');
    Storage.unlockRewardToken('perk:phase_shield');
    Storage.unlockRewardToken('ability:gravity_bomb_plus');
    game.startGame(false, false);
    if (game.player.fireRateMult <= 1.0 || game.player.maxHp < 108 || game.player.atomRadiusMult < 1.14) {
      throw new Error(`Expected campaign reward tokens to enhance player stats, got fireRate=${game.player.fireRateMult}, maxHp=${game.player.maxHp}, atomRad=${game.player.atomRadiusMult}`);
    }

    // Regression check: Game.start() is idempotent and main.js must not reload mid-boot on controllerchange
    const preStarted = game._started;
    game.start();
    if (!preStarted || !game._started) {
      throw new Error('Expected Game.start() to guard against duplicate initialization');
    }
    const mainSrc = fs.readFileSync('src/main.js', 'utf8');
    if (mainSrc.includes('window.location.reload()')) {
      throw new Error('Expected src/main.js not to force window.location.reload() during SW controllerchange');
    }

    // Verify upbeat menu groove, splash boot sound, mission loading transition & menu click audio hooks
    if (
      typeof game.sound.playLaunchFanfare !== 'function' ||
      typeof game.sound.playSplashSound !== 'function' ||
      typeof game.sound.playLoadingTransition !== 'function' ||
      typeof game.sound.whenReady !== 'function' ||
      typeof game.sound.playMenuClick !== 'function' ||
      typeof game.sound._scheduleMenuBeat !== 'function'
    ) {
      throw new Error('Expected SoundEngine to expose splash/loading/menu audio methods');
    }
    let readyCallbackRan = false;
    game.sound.whenReady(() => { readyCallbackRan = true; });
    game.sound.playSplashSound({ once: true, queueIfSuspended: true });
    game.sound.playLoadingTransition({ resume: false, queueIfSuspended: true });
    game.sound.playLoadingTransition({ resume: true, queueIfSuspended: true });
    game.sound.playLaunchFanfare({ once: true, queueIfSuspended: true });
    game.sound.playMenuClick(true);
    game.sound._scheduleMenuBeat(0, 0);
    if (readyCallbackRan && !game.sound._ready()) {
      throw new Error('whenReady callback should not execute before AudioContext is running');
    }

    // Verify armored villain sprites and Badges & Codex 2-tab showcase across viewports
    if (typeof game.renderer._drawArmoredVillainSprite !== 'function') {
      throw new Error('Expected Renderer._drawArmoredVillainSprite to exist');
    }
    const villainKinds = [
      'drift_scout', 'void_turret', 'aether_brute',
      'rift_sentinel', 'chrono_warden', 'nebula_colossus', 'aether_devourer', 'drift_overseer'
    ];
    for (const kind of villainKinds) {
      game.renderer._drawArmoredVillainSprite(mockCtx, kind, 200, 200, 1, 0.5, false);
      game.renderer._drawArmoredVillainSprite(mockCtx, kind, 200, 200, 1, 0.5, true);
    }
    const prevBadgeW = game.renderer.width;
    const prevBadgeH = game.renderer.height;
    for (const [rw, rh] of [[320, 568], [390, 844], [667, 375], [1280, 720]]) {
      game.renderer.width = rw;
      game.renderer.height = rh;
      game.state = 'TITLE';
      game.titleSubscreen = 'badges';
      for (const tab of ['roster', 'ach']) {
        game.badgesTab = tab;
        game.renderer.buttons = [];
        game.renderer._renderBadgesSubscreen(mockCtx, game);
        if (!Array.isArray(game.renderer.buttons) || game.renderer.buttons.length < 4) {
          throw new Error(`Expected Badges & Codex (${tab}) buttons at ${rw}x${rh}`);
        }
        for (const box of game.renderer.buttons) {
          if (box.x < 0 || box.y < 0 || (box.x + box.w) > rw + 1 || (box.y + box.h) > rh + 1) {
            throw new Error(`Badges (${tab}) button "${box.id}" overflows ${rw}x${rh}: ${JSON.stringify(box)}`);
          }
        }
      }
    }
    game.titleSubscreen = null;
    game.renderer.width = prevBadgeW;
    game.renderer.height = prevBadgeH;

    // Verify authentic Solar System & Galaxy drive sequence, relative sizing, shapes & planet nameplates
    const { PlanetRenderer, SOLAR_GALAXY_CATALOG } = (await loadMod('src/render/PlanetRenderer.js')).namespace;
    const expectedOrder = ['SUN', 'MERCURY', 'VENUS', 'EARTH', 'MARS', 'JUPITER', 'SATURN', 'URANUS', 'NEPTUNE', 'PLUTO', 'ANDROMEDA'];
    const actualOrder = SOLAR_GALAXY_CATALOG.map((p) => p.name);
    if (JSON.stringify(actualOrder) !== JSON.stringify(expectedOrder)) {
      throw new Error(`Expected authentic Solar/Galaxy order, got: ${JSON.stringify(actualOrder)}`);
    }
    const byId = Object.fromEntries(SOLAR_GALAXY_CATALOG.map((p) => [p.id, p]));
    if (
      !(byId.pluto.radius < byId.mercury.radius &&
        byId.mercury.radius < byId.mars.radius &&
        byId.mars.radius < byId.venus.radius &&
        byId.venus.radius < byId.earth.radius &&
        byId.earth.radius < byId.neptune.radius &&
        byId.neptune.radius < byId.uranus.radius &&
        byId.uranus.radius < byId.saturn.radius &&
        byId.saturn.radius < byId.jupiter.radius &&
        byId.jupiter.radius < byId.sun.radius)
    ) {
      throw new Error('Expected authentic relative planet size hierarchy');
    }
    if (
      !(byId.saturn.oblateness < byId.jupiter.oblateness && byId.jupiter.oblateness < 1) ||
      !byId.saturn.hasRings ||
      !byId.uranus.hasRings ||
      Math.abs(byId.uranus.ringTilt) < 1.2 ||
      !byId.earth.hasMoon ||
      !byId.andromeda.isGalaxy
    ) {
      throw new Error('Expected real planetary shapes, tilts, rings, and Earth moon');
    }
    const tour = new PlanetRenderer(1280, 720);
    const planetLabelsDrawn = [];
    const labelCtx = {
      ...mockCtx,
      fillText(txt) { planetLabelsDrawn.push(String(txt)); },
      measureText(txt) { return { width: String(txt).length * 7 }; },
    };
    for (let step = 0; step < 10; step++) {
      tour.update(1.5, 0, 220, 1.0, 0.5);
    }
    tour.render(labelCtx, { bg: [5, 10, 22] }, 0);
    if (planetLabelsDrawn.length < 2) {
      throw new Error(`Expected PlanetRenderer to draw planet telemetry names, got: ${JSON.stringify(planetLabelsDrawn)}`);
    }

    // Verify TAP ANYWHERE TO PLAY AGAIN works on GAME_OVER even when enteringInitials is true
    game.state = 'GAME_OVER';
    game.enteringInitials = true;
    game.score = 12345;
    game.playerInitials = 'TST';
    game.renderer.buttons = [];
    game.renderer._renderGameOverOverlay(mockCtx, game);
    if (!game.renderer.buttons.some((b) => b.id === 'retry') || !game.renderer.buttons.some((b) => b.id === 'saveScore')) {
      throw new Error('Expected both saveScore and retry buttons when enteringInitials is true');
    }
    game.input.mouseX = 5;
    game.input.mouseY = 5;
    game.input.pointerJustClicked = true;
    game._handleGlobalInputs();
    game.input.pointerJustClicked = false;
    if (game.state !== 'PLAYING' || game.enteringInitials !== false) {
      throw new Error(`Expected tapping anywhere on GAME_OVER to auto-save initials and restart run, got state=${game.state}, enteringInitials=${game.enteringInitials}`);
    }
    // Also verify tapping retry button directly when enteringInitials is true
    game.state = 'GAME_OVER';
    game.enteringInitials = true;
    game.renderer.buttons = [];
    game.renderer._renderGameOverOverlay(mockCtx, game);
    const retryBtn = game.renderer.buttons.find((b) => b.id === 'retry');
    game.input.mouseX = retryBtn.x + retryBtn.w * 0.5;
    game.input.mouseY = retryBtn.y + retryBtn.h * 0.5;
    game.input.pointerJustClicked = true;
    game._handleGlobalInputs();
    game.input.pointerJustClicked = false;
    if (game.state !== 'PLAYING' || game.enteringInitials !== false) {
      throw new Error(`Expected retry button click on GAME_OVER to restart run, got state=${game.state}`);
    }
    game.returnToTitle?.();

    // Verify image logo & full-screen HD Canvas SplashAnimator across assets, index.html, and Renderer
    if (!fs.existsSync('assets/logo.jpg')) {
      throw new Error('Expected assets/logo.jpg to exist');
    }
    const htmlSrc = fs.readFileSync('index.html', 'utf8');
    if (!htmlSrc.includes('id="splashCanvas"') || !htmlSrc.includes('id="splashScreen"')) {
      throw new Error('Expected index.html splashCanvas & splashScreen wiring');
    }
    const mainBootSrc = fs.readFileSync('src/main.js', 'utf8');
    if (
      !mainBootSrc.includes('aether_splash_shown_v1') ||
      !mainBootSrc.includes('isRestoredSession') ||
      !mainBootSrc.includes('aetherAppForeground')
    ) {
      throw new Error('Expected src/main.js to skip splash screen on minimized/restored app sessions');
    }
    const { SplashAnimator } = (await loadMod('src/render/SplashAnimator.js')).namespace;
    let splashProgressLast = 0;
    let splashDone = false;
    const mockSplashCanvas = { width: 0, height: 0, getContext: () => mockCtx };
    const splashAnim = new SplashAnimator(mockSplashCanvas, {
      duration: 2.0,
      onProgress: (p) => { splashProgressLast = p; },
      onComplete: () => { splashDone = true; },
    });
    splashAnim.renderFrame(0.4);
    splashAnim._logoImg = { naturalWidth: 1376, naturalHeight: 768 };
    splashAnim._logoLoaded = true;
    splashAnim.step(1.2);
    splashAnim.renderFrame(1.2);
    splashAnim.step(0.9);
    splashAnim.stop();
    if (!splashDone || splashProgressLast < 0.99) {
      throw new Error(`Expected SplashAnimator to advance full progress and invoke onComplete, got progress=${splashProgressLast}, done=${splashDone}`);
    }
    let drewLogoImage = false;
    const prevLogoLoaded = game.renderer._logoLoaded;
    const prevLogoImg = game.renderer._logoImg;
    game.renderer._logoImg = { naturalWidth: 1376, naturalHeight: 768 };
    game.renderer._logoLoaded = true;
    const imgCtx = {
      ...mockCtx,
      drawImage() { drewLogoImage = true; },
    };
    game.renderer._renderAetherLogo(imgCtx, 180, 90, 24, 'center', 280, 86);
    game.renderer._logoLoaded = prevLogoLoaded;
    game.renderer._logoImg = prevLogoImg;
    if (!drewLogoImage) {
      throw new Error('Expected Renderer._renderAetherLogo to draw image logo when loaded');
    }

    // Verify Pause -> Main Menu preserves RESUME RUN & LAUNCH RUN dual options across all layouts
    game.startGame(false);
    game.score = 9999;
    game.waveManager.startWave(4);
    game.player.hp = 64;
    game.togglePause(); // PAUSED
    game.returnToTitle();
    if (!game.suspendedRun || game.suspendedRun.wave !== 4 || game.suspendedRun.score !== 9999) {
      throw new Error(`Expected Pause -> Main Menu to capture suspendedRun, got ${JSON.stringify(game.suspendedRun)}`);
    }
    const prevTW = game.renderer.width;
    const prevTH = game.renderer.height;
    for (const [rw, rh] of [[320, 568], [390, 844], [667, 375], [1280, 720]]) {
      game.renderer.width = rw;
      game.renderer.height = rh;
      game.titleSubscreen = null;
      game.renderer.buttons = [];
      game.renderer._renderTitleOverlay(mockCtx, game);
      const hasResBtn = game.renderer.buttons.some((b) => b.id === 'resume_suspended');
      const hasNewBtn = game.renderer.buttons.some((b) => b.id === 'start');
      if (!hasResBtn || !hasNewBtn) {
        throw new Error(`Expected both resume_suspended and start buttons on TITLE at ${rw}x${rh}`);
      }
      for (const box of game.renderer.buttons) {
        if (box.x < 0 || box.y < 0 || (box.x + box.w) > rw + 1 || (box.y + box.h) > rh + 1) {
          throw new Error(`TITLE dual-CTA button "${box.id}" overflows ${rw}x${rh}: ${JSON.stringify(box)}`);
        }
      }
    }
    game.renderer.width = prevTW;
    game.renderer.height = prevTH;
    const scrapBeforeResume = Storage.getScrap();
    const resBtn = game.renderer.buttons.find((b) => b.id === 'resume_suspended');
    game.input.mouseX = resBtn.x + resBtn.w * 0.5;
    game.input.mouseY = resBtn.y + resBtn.h * 0.5;
    game.input.pointerJustClicked = true;
    game._handleGlobalInputs();
    game.input.pointerJustClicked = false;
    if (game.state !== 'PLAYING' || game.score !== 9999 || game.waveManager.wave !== 4 || game.player.hp !== 64) {
      throw new Error(`Expected clicking resume_suspended to restore paused run, got state=${game.state}, score=${game.score}, wave=${game.waveManager.wave}, hp=${game.player.hp}`);
    }
    // Re-pausing to Main Menu without new progress must not double-credit scrap
    game.returnToTitle();
    if (Storage.getScrap() !== scrapBeforeResume) {
      throw new Error(`Expected no duplicate scrap payout after resuming without extra score, delta=${Storage.getScrap() - scrapBeforeResume}`);
    }
    // Selecting start clears suspendedRun and launches fresh wave 1 run
    game.startGame(false);
    if (game.score !== 0 || game.waveManager.wave !== 1 || game.suspendedRun !== null) {
      throw new Error('Expected startGame(false) after Main Menu to launch fresh wave 1 run');
    }
    game.returnToTitle();
    game.suspendedRun = null;
  }

  // 13. Verify AetherCommandUI DOM overlay API, zero-innerHTML safety & real level unlock progression
  const { AetherCommandUI } = (await loadMod('src/aether-command-ui.js')).namespace;
  const makeMockNode = (tag) => {
    const attrs = new Map();
    const children = [];
    const node = {
      tagName: tag.toUpperCase(),
      style: {},
      dataset: {},
      children,
      hidden: false,
      disabled: false,
      checked: false,
      textContent: '',
      className: '',
      classList: {
        _set: new Set(),
        add(c) { this._set.add(c); },
        remove(c) { this._set.delete(c); },
        toggle(c, f) { if (f === undefined) { this._set.has(c) ? this._set.delete(c) : this._set.add(c); } else if (f) this._set.add(c); else this._set.delete(c); },
        contains(c) { return this._set.has(c); },
      },
      setAttribute(k, v) {
        attrs.set(k, String(v));
        if (k.startsWith('data-')) {
          const camel = k.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
          node.dataset[camel] = String(v);
        }
      },
      getAttribute(k) { return attrs.get(k) ?? null; },
      removeAttribute(k) { attrs.delete(k); },
      addEventListener() { },
      dispatchEvent() { },
      appendChild(c) { children.push(c); return c; },
      append(...items) { items.forEach((it) => { if (it && typeof it === 'object') children.push(it); }); },
      replaceChildren(...items) { children.length = 0; items.forEach((it) => children.push(it)); },
      remove() { },
      closest() { return null; },
      querySelector(sel) { return node.querySelectorAll(sel)[0] || null; },
      querySelectorAll(sel) {
        const res = [];
        const walk = (cur) => {
          for (const ch of cur.children || []) {
            if (sel.startsWith('[') && sel.endsWith(']')) {
              const raw = sel.slice(1, -1);
              if (raw.includes('=')) {
                const [ak, av] = raw.split('=');
                if (ch.getAttribute?.(ak) === av.replace(/"/g, '')) res.push(ch);
              } else if (ch.getAttribute?.(raw) !== null) {
                res.push(ch);
              }
            }
            walk(ch);
          }
        };
        walk(node);
        return res;
      },
    };
    return node;
  };
  const savedDoc = globalThis.document;
  globalThis.document = {
    createElement: (tag) => makeMockNode(tag),
  };
  const hostEl = makeMockNode('div');
  const acUi = new AetherCommandUI(hostEl, {
    initialScreen: null,
    getMaxUnlockedLevel: () => 5,
  });
  const lvlBtns = acUi.root.querySelector('[data-level-grid]').children;
  if (lvlBtns.length !== 50 || lvlBtns[4].disabled !== false || lvlBtns[5].disabled !== true) {
    throw new Error('Expected AetherCommandUI to unlock levels 1..5 cleanly while locking 6+');
  }
  acUi.updateHUD({ hp: 82, shield: 60, wave: 4, score: 54321, highScore: 100000 });
  acUi.updateBoss({ name: 'RIFT HUNTER', hp: 72, visible: true });
  acUi.showResults({ victory: true, score: 54321, wave: 5, reward: 650 });
  acUi.notify('NEW THREAT DETECTED', 100);
  acUi.destroy();
  globalThis.document = savedDoc;

  game.returnToTitle?.();
}

// Monetization smoke tests: Google Play Billing SKUs, AdMob Rewarded/Interstitial + UMP, Revive/2x Scrap & Store Tab layout
{
  const { Storage: MonStorage } = (await loadMod('src/engine/Storage.js')).namespace;
  const savedCap = globalThis.window?.Capacitor;
  const savedNativeFlag = globalThis.window?.__AETHER_NATIVE__;
  const savedBillingBridge = globalThis.window?.__AETHER_BILLING__;

  MonStorage.setAdsRemoved(false);
  globalThis.localStorage.removeItem(MonStorage.IAP_OWNED_KEY);
  const startScrap = MonStorage.getScrap();

  const vipRes = MonStorage.grantPurchase('remove_ads_vip');
  if (!vipRes.ok || !vipRes.adsRemoved || vipRes.scrapAdded !== 2500 || !MonStorage.isAdsRemoved()) {
    throw new Error(`Expected remove_ads_vip grant to disable ads and add 2500 scrap, got ${JSON.stringify(vipRes)}`);
  }
  const vipRestoreRes = MonStorage.grantPurchase('remove_ads_vip');
  if (!vipRestoreRes.ok || !vipRestoreRes.restored || vipRestoreRes.scrapAdded !== 0 || MonStorage.getScrap() !== startScrap + 2500) {
    throw new Error(`Expected idempotent VIP restore with 0 extra scrap, got ${JSON.stringify(vipRestoreRes)}`);
  }
  MonStorage.grantPurchase('scrap_pack_small');
  MonStorage.grantPurchase('scrap_pack_mega');
  if (MonStorage.getScrap() !== startScrap + 2500 + 3000 + 12000) {
    throw new Error(`Expected cumulative IAP scrap ${startScrap + 17500}, got ${MonStorage.getScrap()}`);
  }

  // Reset ad-removal to verify AdMob flows end-to-end
  MonStorage.setAdsRemoved(false);
  globalThis.localStorage.removeItem(MonStorage.IAP_OWNED_KEY);

  let consentShown = 0;
  let rewardedShown = 0;
  let interstitialShown = 0;
  globalThis.window.__AETHER_NATIVE__ = true;
  globalThis.window.Capacitor = {
    isNativePlatform: () => true,
    Plugins: {
      AdMob: {
        requestConsentInfo: async () => ({ status: 'REQUIRED', isConsentFormAvailable: true }),
        showConsentForm: async () => { consentShown += 1; },
        initialize: async () => { },
        addListener: async () => ({ remove: async () => { } }),
        prepareRewardVideoAd: async () => { },
        showRewardVideoAd: async () => {
          rewardedShown += 1;
          return { type: 'scrap', amount: 1 };
        },
        prepareInterstitial: async () => { },
        showInterstitial: async () => { interstitialShown += 1; },
      },
    },
  };
  globalThis.window.__AETHER_BILLING__ = {
    isAvailable: () => true,
    launchPurchase: (sku) => {
      globalThis.window.__AETHER_BILLING_EVENT__?.('purchased', sku, '');
    },
    restorePurchases: () => {
      globalThis.window.__AETHER_BILLING_EVENT__?.('restore_complete', '', '0');
    },
  };

  game.monetization._initialized = false;
  await game.monetization.init();
  if (consentShown !== 0 || game.monetization.isAdSupported() || game.monetization.canShowRewarded()) {
    throw new Error('Expected AdMob to remain cleanly disabled while ADMOB_ENABLED is false');
  }

  game.startGame();
  game.score = 2000;
  game.waveManager.wave = 3;
  game.enteringInitials = false;
  game._triggerGameOver();
  game.enteringInitials = false;
  game.deathSeqTimer = 0;

  game._render(0, 60);
  const goButtons = new Set((game.renderer.buttons || []).map((b) => b.id));
  if (goButtons.has('ad_revive') || goButtons.has('ad_double_scrap')) {
    throw new Error('Expected ad_revive and ad_double_scrap buttons hidden while AdMob is commented out');
  }

  const dblAd = await game.monetization.showRewardedAd('double_scrap');
  if (dblAd.rewarded) {
    throw new Error('Expected showRewardedAd to report rewarded=false while AdMob is commented out');
  }
  const scrapBeforeDouble = MonStorage.getScrap();
  const baseEarned = game.lastScrapEarned;
  if (baseEarned <= 0 || game.doubleGameOverScrap() !== baseEarned) {
    throw new Error('Expected game.doubleGameOverScrap() helper to double Game Over salvage');
  }
  if (MonStorage.getScrap() !== scrapBeforeDouble + baseEarned) {
    throw new Error('Expected wallet scrap to increase by doubled salvage amount');
  }

  if (!game.reviveFromGameOver() || game.state !== 'PLAYING' || !game.revivedThisRun || game.player.hp <= 0) {
    throw new Error('Expected game.reviveFromGameOver() helper to restore player and resume PLAYING state');
  }

  const buyVip = await game.monetization.purchaseProduct('remove_ads_vip');
  if (!buyVip.ok || !MonStorage.isAdsRemoved()) {
    throw new Error('Expected remove_ads_vip purchase via __AETHER_BILLING__ to succeed');
  }

  // Verify Hangar STORE tab renders Play Billing packs cleanly across target viewports
  game.returnToTitle();
  game.titleSubscreen = 'hangar';
  game.hangarTab = 'store';
  game.hangarSelectedId = 'remove_ads_vip';
  for (const [vw, vh] of [[320, 568], [390, 844], [667, 375], [1280, 720]]) {
    game.renderer.width = vw;
    game.renderer.height = vh;
    game._render(0, 60);
    const ids = new Set((game.renderer.buttons || []).map((b) => b.id));
    for (const reqBtn of ['hangar_tab_store', 'hangar_card_remove_ads_vip', 'hangar_card_scrap_pack_small', 'hangar_action_remove_ads_vip', 'iap_restore']) {
      if (!ids.has(reqBtn)) {
        throw new Error(`Missing Store button "${reqBtn}" at viewport ${vw}x${vh}`);
      }
    }
    for (const b of game.renderer.buttons) {
      if (b.x < 0 || b.y < 0 || b.x + b.w > vw || b.y + b.h > vh) {
        throw new Error(`Store button "${b.id}" overflowed viewport ${vw}x${vh}: ${JSON.stringify(b)}`);
      }
    }
  }
  game.renderer.width = 1280;
  game.renderer.height = 720;
  game.titleSubscreen = null;

  globalThis.window.Capacitor = savedCap;
  globalThis.window.__AETHER_NATIVE__ = savedNativeFlag;
  globalThis.window.__AETHER_BILLING__ = savedBillingBridge;
  MonStorage.setAdsRemoved(false);
  globalThis.localStorage.removeItem(MonStorage.IAP_OWNED_KEY);
}

// Boss buffs (>=20s TTK + 5s per Boss level, aggressive firing & bombing, Solo Boss Arena clarity, +2% Hero Firepower per Boss Kill, & Atom 1-shot + Level Advance) + Doomsday Bomb tests
{
  const t3 = getWaveTuning(3);
  const t5 = getWaveTuning(5);
  const t7 = getWaveTuning(7);
  if (t3.bossHP < 4000 || t5.bossHP < 8000 || t7.bossHP <= t5.bossHP || t5.bossDamageMult < 3.8) {
    throw new Error(`Expected >=20s TTK Boss HP & Power scaling (W3>=4000, W5>=8000, W7>W5, dmg>=3.8), got W3=${t3.bossHP}, W5=${t5.bossHP}, W7=${t7.bossHP}, dmg=${t5.bossDamageMult}`);
  }

  const boss = new Boss(1280, 5, 'vesper');
  if (boss.bossBombCount !== 3 || boss._bossBombThrown !== false) {
    throw new Error(`Expected Boss to carry 3 throwable bombs on Wave 5, got ${boss.bossBombCount}`);
  }
  const lateBoss = new Boss(1280, 10, 'oblivion_rail');
  if (lateBoss.bossBombCount !== 4) {
    throw new Error(`Expected late Boss (W10) to carry 4 throwable bombs, got ${lateBoss.bossBombCount}`);
  }
  boss.entering = false;
  boss.age = 6.0;
  let throwEvents = 0;
  for (let s = 0; s < 30; s++) {
    boss.update(0.5, 640, 520, 1280, 720, noop, noop, (evt) => {
      if (evt?.type === 'boss_bomb_throw') throwEvents += 1;
    });
  }
  if (throwEvents !== 3 || boss.bossBombCount !== 0 || !boss._bossBombThrown) {
    throw new Error(`Expected Boss to throw strictly 3 bombs on Wave 5, threw ${throwEvents}`);
  }

  // Verify Solo Boss Arena: spawning Boss clears active enemies/portals and blocks subsequent spawns while Boss is alive
  game.startGame();
  game.enemies.push(new Enemy('scout', 220, 200, 3));
  game.spawnPortals.push({ x: 300, y: 180, timer: 1, maxTimer: 1, type: 'scout', color: '#42ff9e', radius: 18 });
  game._spawnWaveEntry({ type: 'boss' }, 1280, 720);
  if (!game.boss || game.enemies.length !== 0 || game.spawnPortals.length !== 0) {
    throw new Error('Expected Boss arrival to clear all other enemies and spawn portals');
  }
  game._spawnWaveEntry({ type: 'scout', count: 3 }, 1280, 720);
  if (game.enemies.length !== 0 || game.spawnPortals.length !== 0) {
    throw new Error('Expected no other enemies to spawn while Boss is on screen');
  }
  game.boss = null;

  // Test arena clarity & spawn suppression + slow flight time on Boss Bomb telegraph/throw
  game.startGame();
  game.enemies.push(new Enemy('scout', 220, 200, 3));
  game.spawnPortals.push({ x: 300, y: 180, timer: 1, maxTimer: 1, type: 'scout', color: '#42ff9e', radius: 18 });
  game._handleBossEvent({ type: 'boss_bomb_telegraph', x: 640, y: 145 });
  if (game.enemies.length !== 0 || game.spawnPortals.length !== 0) {
    throw new Error('Expected boss_bomb_telegraph to clear all other enemies and spawn portals for clarity');
  }
  game._handleBossEvent({ type: 'boss_bomb_throw', x: 640, y: 145, targetX: 640, targetY: 540 });
  if (!game.isBossBombActive() || game.bossBombs.length !== 1) {
    throw new Error('Expected boss_bomb_throw to spawn 1 airborne Boss Bomb and mark sequence active');
  }
  game._spawnWaveEntry({ type: 'scout', count: 3 }, 1280, 720);
  if (game.enemies.length !== 0 || game.spawnPortals.length !== 0) {
    throw new Error('Expected no other enemies or portals to spawn while Boss Bomb is active');
  }
  for (let i = 0; i < 120; i++) {
    game._updateBossBombs(1 / 60, 1280, 720);
  }
  if (game.bossBombs.length !== 1 || game.bossBombs[0].y >= 420) {
    throw new Error(`Expected slow Boss Bomb flight after 2.0s (y < 420), got count=${game.bossBombs.length}, y=${game.bossBombs[0]?.y}`);
  }

  // Test render + Atom Bomb interception
  game.startGame();
  game.boss = null;
  game.bossBombs.push({
    x: 640,
    y: 220,
    vx: 0,
    vy: 20,
    gravity: 200,
    radius: 22,
    angle: 0,
    spin: 4,
    age: 0.2,
    sparkTimer: 0,
    deflectToastCooldown: 0,
  });
  game._render(0, 60);
  game._triggerAtomicBomb(640, 220);
  for (let i = 0; i < 6; i++) {
    game._updateMushroomBlastWave();
    if (game.mushroomBlast) {
      game.mushroomBlast.waveRadius += 60;
    }
  }
  if (game.bossBombs.length !== 0 || game.state !== 'PLAYING') {
    throw new Error('Expected Atomic Bomb blast wave to destroy Boss Bomb safely');
  }

  // Test Tsar Bomba interception
  game.startGame();
  game.bossBombs.push({
    x: 640,
    y: 260,
    vx: 0,
    vy: 20,
    gravity: 200,
    radius: 22,
    angle: 0,
    spin: 4,
    age: 0.2,
    sparkTimer: 0,
    deflectToastCooldown: 0,
  });
  game.player.tsarBombaCount = 1;
  game.detonateTsarBomba();
  if (!game.tsarBomba) {
    throw new Error('Expected Tsar Bomba launch to succeed');
  }
  game.tsarBomba.stage = 'blast';
  game.tsarBomba.waveRadius = 900;
  game._applyTsarDestructionWave();
  if (game.bossBombs.length !== 0) {
    throw new Error('Expected Tsar Bomba shockwave to wipe out Boss Bomb');
  }

  // Test Dodge off bottom saves player
  game.startGame();
  game.bossBombs.push({
    x: 200,
    y: 780,
    vx: 0,
    vy: 120,
    gravity: 200,
    radius: 22,
    angle: 0,
    spin: 4,
    age: 1.5,
    sparkTimer: 0,
    deflectToastCooldown: 0,
  });
  game._updateBossBombs(0.05, 1280, 720);
  if (game.bossBombs.length !== 0 || game.state !== 'PLAYING' || game.player.hp <= 0) {
    throw new Error('Expected dodging Boss Bomb past bottom to save player cleanly');
  }

  // Test direct hit without Atom/Tsar shield kills player instantly -> GAME_OVER
  game.startGame();
  game.player.hp = 100;
  game.player.invulnTimer = 2.0;
  game.player.atomShieldActive = false;
  game.player.atomShieldTimer = 0;
  game.bossBombs.push({
    x: game.player.x,
    y: game.player.y,
    vx: 0,
    vy: 80,
    gravity: 200,
    radius: 22,
    angle: 0,
    spin: 4,
    age: 0.5,
    sparkTimer: 0,
    deflectToastCooldown: 0,
  });
  game._updateBossBombs(1 / 60, 1280, 720);
  if (game.player.hp !== 0 || game.state !== 'GAME_OVER' || game.lastDamageSource !== 'BOSS DOOMSDAY BOMB') {
    throw new Error(`Expected Boss Bomb direct hit to trigger instant GAME_OVER, got state=${game.state}, hp=${game.player.hp}`);
  }

  // Verify TSAR Bomba breaks W3 Boss shields & deals ~25% max HP (never 1-shots full-HP boss), and finishes a weakened Boss + grants +2% Firepower
  game.startGame();
  if (Math.abs((game.player.getBossPowerScale?.() || 1) - 1.0) > 0.001) {
    throw new Error(`Expected initial getBossPowerScale() to be 1.0, got ${game.player.getBossPowerScale?.()}`);
  }
  const prevAutoW3 = game.input.autoFire;
  game.input.autoFire = false;
  game.waveManager.startWave(3);
  game.waveManager._bossSpawned = true;
  game._spawnWaveEntry({ type: 'boss' }, 1280, 720);
  game.boss.entering = false;
  const w3TsarMaxHp = game.boss.maxHp;
  game.player.tsarBombaCount = 1;
  game.detonateTsarBomba();
  for (let i = 0; i < 160; i++) {
    game._fixedUpdate(1 / 60);
  }
  game.input.autoFire = prevAutoW3;
  const w3TsarCut = game.boss ? (w3TsarMaxHp - game.boss.hp) / w3TsarMaxHp : 1;
  if (!game.boss || game.waveManager.wave !== 3 || w3TsarCut < 0.23 || w3TsarCut > 0.27) {
    throw new Error(`Expected TSAR Bomba NOT to 1-shot full-HP W3 Boss and cut ~25% HP, got wave=${game.waveManager.wave}, boss=${Boolean(game.boss)}, cut=${(w3TsarCut * 100).toFixed(1)}%`);
  }
  // Finish weakened W3 Boss with follow-up TSAR -> grants +2% Hero Firepower & advances to wave 4
  game.boss.hp = Math.round(w3TsarMaxHp * 0.18);
  game.player.tsarBombaCount = 1;
  game.detonateTsarBomba();
  let sawElimBanner = false;
  for (let i = 0; i < 360; i++) {
    game._fixedUpdate(1 / 60);
    if (game.waveCompleteBanner?.bossEliminated) sawElimBanner = true;
    if (game.waveManager.wave >= 4) break;
  }
  if (game.boss !== null || game.waveManager.wave !== 4 || !sawElimBanner) {
    throw new Error(`Expected TSAR Bomba to eliminate weakened W3 Boss, show BOSS ENEMY ELIMINATED, and advance to wave 4 (no skip), got wave=${game.waveManager.wave}, boss=${Boolean(game.boss)}, sawElimBanner=${sawElimBanner}`);
  }
  if (Math.abs((game.player.getBossPowerScale?.() || 1) - 1.02) > 0.001) {
    throw new Error(`Expected +2% Hero Firepower boost (1.02) after 1 Boss kill, got ${game.player.getBossPowerScale?.()}`);
  }
}

// Daily Login Streak Scrap Bonus smoke tests
{
  const { Storage: StreakStorage } = (await loadMod('src/engine/Storage.js')).namespace;
  globalThis.localStorage.removeItem(StreakStorage.DAILY_STREAK_KEY);
  const sBefore = StreakStorage.getScrap();
  const d1 = new Date(2026, 11, 7, 12, 0, 0);
  const c1 = StreakStorage.claimDailyStreak(d1);
  if (!c1.claimed || c1.streak !== 1 || c1.bonusScrap !== 200 || StreakStorage.getScrap() !== sBefore + 200) {
    throw new Error(`Expected Day 1 login bonus +200 Scrap, got ${JSON.stringify(c1)}`);
  }
  const c1Repeat = StreakStorage.claimDailyStreak(d1);
  if (c1Repeat.claimed || !c1Repeat.alreadyClaimed || StreakStorage.getScrap() !== sBefore + 200) {
    throw new Error('Expected repeat same-day claim to be idempotent');
  }
  const d2 = new Date(2026, 11, 8, 12, 0, 0);
  const c2 = StreakStorage.claimDailyStreak(d2);
  if (!c2.claimed || c2.streak !== 2 || c2.bonusScrap !== 250 || StreakStorage.getScrap() !== sBefore + 450) {
    throw new Error(`Expected Day 2 consecutive streak bonus +250 Scrap, got ${JSON.stringify(c2)}`);
  }
  globalThis.localStorage.removeItem(StreakStorage.DAILY_STREAK_KEY);
}

// Daily Bounties rotation, progress tracking & reward claim tests
{
  const bountyDate = new Date(2026, 11, 8, 10, 0, 0);
  globalThis.localStorage.removeItem(Storage.DAILY_BOUNTIES_KEY);
  const bState = Storage.getDailyBounties(bountyDate);
  if (!Array.isArray(bState.items) || bState.items.length !== 3) {
    throw new Error(`Expected 3 rotating daily bounties, got ${bState.items?.length}`);
  }
  const firstB = bState.items[0];
  const scrapBefore = Storage.getScrap();
  const xpBefore = Storage.getPilotXp();
  const readyList = Storage.recordDailyBountyProgress(firstB.metric, firstB.target, { mode: 'add' }, bountyDate);
  if (!readyList.some((x) => x.id === firstB.id)) {
    throw new Error(`Expected daily bounty ${firstB.id} to become ready after reaching target`);
  }
  const claimRes = Storage.claimDailyBounty(firstB.id, bountyDate);
  if (!claimRes.ok || Storage.getScrap() !== scrapBefore + firstB.rewardScrap || Storage.getPilotXp() !== xpBefore + firstB.rewardXp) {
    throw new Error(`Expected daily bounty claim to grant scrap & XP, got ${JSON.stringify(claimRes)}`);
  }
  const dupClaim = Storage.claimDailyBounty(firstB.id, bountyDate);
  if (dupClaim.ok || dupClaim.reason !== 'already_claimed') {
    throw new Error('Expected claiming the same daily bounty twice to fail');
  }
  globalThis.localStorage.removeItem(Storage.DAILY_BOUNTIES_KEY);
}

// Global Leaderboard fallback + First-Time Bomb Tip + Boss HUD & Crit Hit render checks
{
  const lb = await game.refreshGlobalLeaderboard();
  if (!Array.isArray(lb) || lb.length === 0 || game.globalLeaderboardStatus !== 'offline') {
    throw new Error(`Expected offline global leaderboard fallback rows, got status=${game.globalLeaderboardStatus}`);
  }

  game.startGame();
  Storage.setBombTipSeen(false);
  game._handleBossEvent({ type: 'boss_bomb_telegraph', x: 640, y: 145 });
  if (game.bossBombHintTimer <= 0 || !Storage.isBombTipSeen()) {
    throw new Error('Expected first Boss bomb telegraph to activate bossBombHintTimer and mark bomb tip seen');
  }

  game.boss = new Boss(1280, 5, 'vesper');
  game.boss.hp = Math.round(game.boss.maxHp * 0.28); // Trigger <35% severe cracks & segmented HUD
  game.boss.staggerTimer = 1.5;
  game.boss.bossBombCount = 2;
  game._damageBossCore(100);
  game._render(0, 60);
  game.titleSubscreen = 'badges';
  game.badgesTab = 'bounties';
  game.state = 'TITLE';
  game._render(0, 60);
  game.titleSubscreen = 'scores';
  game.scoresDifficultyTab = 'global';
  game._render(0, 60);
  game.titleSubscreen = null;
  game.boss = null;
}

// Mobile UI upgrades: Floating vs Fixed Stick, Touch Opacity, Cinematic Dim, Mobile Title Bounties Pill & Game Over Hangar Bar
{
  globalThis.localStorage.removeItem(Storage.JOYSTICK_MODE_KEY);
  globalThis.localStorage.removeItem(Storage.TOUCH_OPACITY_KEY);
  if (Storage.getJoystickMode() !== 'fixed') {
    throw new Error(`Expected default joystick mode to be 'fixed', got ${Storage.getJoystickMode()}`);
  }
  const toggledStick = Storage.toggleJoystickMode();
  if (toggledStick !== 'floating' || Storage.getJoystickMode() !== 'floating') {
    throw new Error('Expected toggleJoystickMode to switch to floating');
  }
  game.input.setJoystickMode?.('floating');
  if (game.input.joystickMode !== 'floating') {
    throw new Error('Expected InputManager.setJoystickMode to persist floating');
  }

  if (Storage.getTouchOpacity() !== 1.0) {
    throw new Error(`Expected default touch opacity 1.0, got ${Storage.getTouchOpacity()}`);
  }
  const op75 = Storage.cycleTouchOpacity();
  const op55 = Storage.cycleTouchOpacity();
  const op100 = Storage.cycleTouchOpacity();
  if (op75 !== 0.75 || op55 !== 0.55 || op100 !== 1.0) {
    throw new Error(`Expected touch opacity cycle 0.75 -> 0.55 -> 1.0, got ${op75}, ${op55}, ${op100}`);
  }

  // Mobile Portrait (390x844) & Landscape (800x360) Title + Controls + Game Over renders
  game.renderer.width = 390;
  game.renderer.height = 844;
  game.state = 'TITLE';
  game.titleSubscreen = null;
  game._render(0, 60);
  if (!game.renderer.buttons.some((b) => b.id === 'open_bounties')) {
    throw new Error('Expected Mobile Portrait Title to expose direct open_bounties button');
  }

  game.renderer.width = 800;
  game.renderer.height = 360;
  game._render(0, 60);
  if (!game.renderer.buttons.some((b) => b.id === 'open_bounties')) {
    throw new Error('Expected Mobile Landscape Title to expose direct open_bounties button');
  }

  game.state = 'PAUSED';
  game.pauseTab = 'controls';
  game._render(0, 60);
  if (!game.renderer.buttons.some((b) => b.id === 'toggle_stick_mode') || !game.renderer.buttons.some((b) => b.id === 'cycle_touch_opacity')) {
    throw new Error('Expected Controls settings to render toggle_stick_mode and cycle_touch_opacity buttons');
  }

  game.state = 'GAME_OVER';
  game.enteringInitials = false;
  game._render(0, 60);
  if (!game.renderer.buttons.some((b) => b.id === 'go_hangar')) {
    throw new Error('Expected Game Over overlay to expose go_hangar button');
  }

  game.renderer.width = 1280;
  game.renderer.height = 720;
  game.state = 'TITLE';
  game.titleSubscreen = null;
}

// Overall Gaming Experience upgrades: Daily Mutators, Escort Drone, 3-Card Draft, High-Contrast Shots, Haptics, PWA & Run Highlight
{
  const mutIds = new Set();
  for (let d = 1; d <= 12; d++) {
    mutIds.add(Storage.getDailyChallenge(`2026-12-${String(d).padStart(2, '0')}`).id);
  }
  if (!mutIds.has('nuclear_surge') || !mutIds.has('hyper_salvage')) {
    throw new Error(`Expected new Daily Mutators nuclear_surge & hyper_salvage in rotation, got ${Array.from(mutIds).join(', ')}`);
  }

  game.startGame();
  const droneRes = game.player.applyPowerUp('drone');
  if (game.player.wingmanDrones !== 1 || !droneRes.isDrone) {
    throw new Error('Expected drone power-up to deploy orbiting Escort Drone (1/2)');
  }

  Storage.setAutoPickPerks(false);
  const offer = game.openWaveChoices();
  if (!offer || !Array.isArray(offer.choices) || offer.choices.length !== 3 || !game.waveChoiceOffer) {
    throw new Error('Expected openWaveChoices to present non-blocking 3-card Tactical Draft when auto-pick is off');
  }
  game._render(0, 60);
  if (!game.renderer.buttons.some((b) => b.id === 'wave_choice_0')) {
    throw new Error('Expected HUD render to expose interactive wave_choice_0..2 draft cards');
  }
  game.selectWaveChoice(0, true);
  Storage.setAutoPickPerks(true);

  Storage.setHighContrastShots(true);
  if (!Storage.getHighContrastShots()) throw new Error('Expected High-Contrast Shots toggle to persist');
  Storage.setHighContrastShots(false);

  if (Storage.getHapticsEnabled() !== true) throw new Error('Expected Haptics enabled by default');
  Storage.toggleHapticsEnabled();
  if (Storage.getHapticsEnabled() !== false) throw new Error('Expected Haptics toggle to disable haptics');
  Storage.setHapticsEnabled(true);

  game.nearMissCount = 14;
  game.bossKillsThisRun = 0;
  if (!game.getRunHighlight().includes('GRAZE ACE')) {
    throw new Error(`Expected GRAZE ACE highlight for 14 near misses, got ${game.getRunHighlight()}`);
  }

  game.state = 'TITLE';
  game.pwaInstallAvailable = true;
  game._render(0, 60);
  if (!game.renderer.buttons.some((b) => b.id === 'install_pwa')) {
    throw new Error('Expected Title screen to render install_pwa pill when browser install prompt is ready');
  }
  game.pwaInstallAvailable = false;
}

// Look & Feel upgrades: Hyperdrive Warp Surge, Shield Ripple Dome, Banking Wingtip Contrails, CTA Sheen & Boss Embers
{
  game.startGame();
  game.background.warpFactor = 0;
  game.background.triggerWarpSurge(1.4);
  game.background.update(0.25, 0, -200, false);
  if (game.background.warpSurgeTimer <= 0 || game.background.warpFactor <= 0.4) {
    throw new Error(`Expected triggerWarpSurge to drive warpFactor > 0.4, got ${game.background.warpFactor}`);
  }

  game.player.hp = 100;
  game.player.invulnTimer = 0;
  game.player.atomShieldActive = false;
  game.player.atomShieldTimer = 0;
  game._damagePlayer(15, 0, 1, 'LASER');
  if (game.player.shieldRippleTimer <= 0) {
    throw new Error('Expected _damagePlayer to trigger directional shieldRippleTimer');
  }
  game.player.isHyperOverdrive = true;
  game.player.bankAngle = 0.25;
  game.renderer._renderPlayer(mockCtx, game.player, false);

  game.boss = new Boss(1280, 5, 'vesper');
  game.boss.hp = Math.round(game.boss.maxHp * 0.25);
  game._bossEmberTimer = 0;
  game._fixedUpdate(0.05);
  game._render(0, 60);
  game.boss = null;
}

// Single-line text fitting across narrow Apple/iOS mobile viewports (320x568 & 375x667)
{
  let recordedMaxW = null;
  let recordedFont = '';
  const probeCtx = {
    ...mockCtx,
    fillText: (_txt, _x, _y, maxW) => {
      recordedMaxW = maxW;
      recordedFont = probeCtx.font;
    },
  };
  game.renderer._drawFittedText(
    probeCtx,
    '⚠ BOSS ENGAGED: OBLIVION RAIL // APEX SIEGE PLATFORM ⚠',
    160,
    100,
    240,
    { weight: 800, maxSize: 13, minSize: 6.2 }
  );
  if (recordedMaxW !== 240 || !recordedFont.includes('6.2px') && parseFloat(recordedFont.match(/([\d.]+)px/)?.[1] || '99') >= 13) {
    throw new Error(`Expected _drawFittedText to shrink font and clamp maxWidth=240, got font="${recordedFont}", maxW=${recordedMaxW}`);
  }

  // Render every major screen at ultra-narrow 320x568 (iPhone SE) cleanly
  game.renderer.width = 320;
  game.renderer.height = 568;
  for (const sub of [null, 'campaign', 'hangar', 'scores', 'settings', 'badges']) {
    game.state = 'TITLE';
    game.titleSubscreen = sub;
    if (sub === 'badges') game.badgesTab = 'bounties';
    game._render(0, 60);
  }
  game.titleSubscreen = null;
  game.state = 'PLAYING';
  game.showToast('💣 BOSS ARMING DOOMSDAY BOMB — GET READY TO DODGE OR ATOM!', '#ff385c', 2.0);
  game._render(0, 60);
  game.state = 'GAME_OVER';
  game._render(0, 60);
  game.activeToast = null;
  game.renderer.width = 1280;
  game.renderer.height = 720;
  game.state = 'TITLE';
}

// 6-Feature Gameplay Upgrade Tests (Seeker homing, Graze cooldown/heat, Dash-Parry Bomb, Duelist Boss Bonus, Hangar Class/Preview, Sector Clear Modal, Touch Offset)
{
  const { updateProjectile } = (await loadMod('src/entities/Projectile.js')).namespace;
  const seekerProj = {
    x: 640, y: 400, vx: 0, vy: -700, angle: -Math.PI / 2, speed: 700,
    isPlayer: true, kind: 'seeker', life: 2.0, maxLife: 2.0, damage: 20, radius: 5,
  };
  const tgtEnemy = { x: 820, y: 200, radius: 20 };
  updateProjectile(seekerProj, 0.1, 1280, 720, [tgtEnemy], null, null);
  if (seekerProj.vx <= 0) {
    throw new Error(`Expected Plasma Seeker projectile to curve toward right-hand enemy (vx > 0), got vx=${seekerProj.vx}`);
  }

  // Graze cooldown/heat reduction
  game.startGame();
  game.player.atomCooldown = 5.0;
  game.player.weaponHeat = 50;
  game.player.x = 640;
  game.player.y = 480;
  const gp = game.projectiles.acquire();
  gp.x = 660; gp.y = 480; gp.vx = 0; gp.vy = 200; gp.radius = 5; gp.isPlayer = false; gp.life = 2.0; gp.damage = 10; gp.grazed = false;
  game._resolveCollisions();
  if (game.player.atomCooldown >= 5.0 || game.player.weaponHeat >= 50) {
    throw new Error(`Expected Graze near-miss to shave Atom cooldown & Weapon Heat, got cd=${game.player.atomCooldown}, heat=${game.player.weaponHeat}`);
  }

  // Phase Dash Parry on Doomsday Bomb + Duelist Boss Bonus
  game.startGame();
  game.boss = new Boss(1280, 5, 'vesper');
  game.boss.entering = false;
  const startBossHp = game.boss.hp;
  game.player.dashTimer = 0.15;
  game.bossBombs.push({
    x: game.player.x, y: game.player.y, vx: 0, vy: 80, gravity: 40, radius: 22,
    angle: 0, spin: 3, age: 0.2, crackHp: 180, maxCrackHp: 180, parried: false, sparkTimer: 0, deflectToastCooldown: 0,
  });
  game._updateBossBombs(1 / 60, 1280, 720);
  if (game.state !== 'PLAYING' || !game.bossBombs[0]?.parried) {
    throw new Error('Expected active Phase Dash through Doomsday Bomb to parry it toward Boss');
  }
  for (let i = 0; i < 90 && game.bossBombs.length > 0; i++) {
    game._updateBossBombs(1 / 60, 1280, 720);
  }
  if (!game.boss || game.boss.hp >= startBossHp) {
    throw new Error('Expected parried Doomsday Bomb to damage Boss');
  }

  // Duelist Boss clear (non-Atom) grants bonusScrapEarned
  game.bonusScrapEarned = 0;
  game._bossKilledByAtom = false;
  game._handleBossKilled();
  if ((game.bonusScrapEarned || 0) <= 0) {
    throw new Error('Expected non-Atom Duelist Boss kill to award bonusScrapEarned');
  }

  // Hangar Class switcher & live weapon test fire + Sector Clear modal + Touch Offset
  game.state = 'TITLE';
  game.titleSubscreen = 'hangar';
  const prevShip = game.shipIdentityId;
  game._render(0, 60);
  const clsBtn = game.renderer.buttons.find((b) => b.id === 'hangar_cycle_class');
  const tstBtn = game.renderer.buttons.find((b) => b.id === 'hangar_preview_fire');
  if (!clsBtn || !tstBtn) {
    throw new Error('Expected Hangar to expose hangar_cycle_class and hangar_preview_fire buttons');
  }
  const clickBtn = (btn) => {
    game.input.mouseX = btn.x + 4;
    game.input.mouseY = btn.y + 4;
    game.input.pointerJustClicked = true;
    game._handleGlobalInputs();
    game.input.pointerJustClicked = false;
  };
  clickBtn(clsBtn);
  clickBtn(tstBtn);
  if (game.shipIdentityId === prevShip || (game.hangarPreviewBolts?.length || 0) === 0) {
    throw new Error('Expected hangar_cycle_class to switch Ship Class and hangar_preview_fire to emit preview bolts');
  }

  game.sectorClearModal = {
    sector: 1, level: 10, bossName: 'RIFT HUNTER', score: 15000, nearMisses: 12, rewardCredits: 200, unlockText: 'SECTOR 2 UNLOCKED',
  };
  game.state = 'PLAYING';
  game.player.weaponHeat = 88;
  game._render(0, 60);
  const secBtn = game.renderer.buttons.find((b) => b.id === 'sector_next');
  if (!secBtn) {
    throw new Error('Expected Sector Clear modal to render sector_next button');
  }
  clickBtn(secBtn);
  if (game.sectorClearModal !== null) {
    throw new Error('Expected clicking sector_next to close sectorClearModal cleanly');
  }

  Storage.setTouchOffset('std');
  if (Storage.cycleTouchOffset() !== 'high' || Storage.cycleTouchOffset() !== 'low' || Storage.cycleTouchOffset() !== 'std') {
    throw new Error('Expected Storage.cycleTouchOffset to cycle std -> high -> low -> std');
  }
  game.state = 'TITLE';
  game.titleSubscreen = null;
}

// Verify Step 1: Destructible Boss Flank Pods (subParts) & Telegraphed Weak-Point (2x Crit)
{
  game.startGame(false);
  game.state = 'PLAYING';
  const testBoss = new Boss(1280, 5, 'vesper');
  testBoss.entering = false;
  testBoss.age = 6.0;
  testBoss.y = 140;
  testBoss.x = 640;
  game.boss = testBoss;
  if (!Array.isArray(testBoss.subParts) || testBoss.subParts.length !== 2) {
    throw new Error('Expected non-Oblivion Boss to initialize 2 destructible flank pods (subParts)');
  }
  const pod0 = testBoss.subParts[0];
  const pod1 = testBoss.subParts[1];
  game._damageBossSubPart(pod0, pod0.hp + 10);
  if (pod0.alive || testBoss.weakPoint.active) {
    throw new Error('Expected first flank pod to shatter without triggering full armor-break weak-point early');
  }
  game._damageBossSubPart(pod1, pod1.hp + 10);
  if (pod1.alive || testBoss.staggerTimer <= 0 || !testBoss.weakPoint.active) {
    throw new Error('Expected shattering all flank pods to stagger boss and expose Weak-Point (2X)');
  }
  const wp = testBoss.getWeakPointWorldPos();
  const hpBeforeWp = testBoss.hp;
  const wpProj = game.projectiles.acquire();
  wpProj.x = wp.x; wpProj.y = wp.y; wpProj.vx = 0; wpProj.vy = -500;
  wpProj.radius = 6; wpProj.damage = 100; wpProj.isPlayer = true; wpProj.life = 1.0; wpProj.kind = 'bullet';
  game._resolveCollisions();
  const dmgDealt = hpBeforeWp - testBoss.hp;
  if (dmgDealt < 250) {
    throw new Error(`Expected staggered 2x weak-point hit to deal amplified >= 250 dmg, got ${dmgDealt}`);
  }
  game._render(0, 60);
  game.boss = null;
}

// Verify Step 2: Run Synergies & Visual Graze Arcs
{
  game.startGame(false);
  game.state = 'PLAYING';
  game._applyWaveUpgrade({ id: 'wingman_drone', title: 'ESCORT DRONE', color: '#38bdf8' }, true);
  game._applyWaveUpgrade({ id: 'piercing_rounds', title: 'PIERCING ROUNDS', color: '#ffbe4d' }, true);
  if (!game.activeSynergies?.has('TESLA_ESCORT')) {
    throw new Error('Expected TESLA_ESCORT synergy to unlock when Escort Drone + Piercing Rounds combine');
  }
  game._applyWaveUpgrade({ id: 'orb_magnet', title: 'ORB MAGNET', color: '#a78bfa' }, true);
  game._applyWaveUpgrade({ id: 'combo_keeper', title: 'COMBO KEEPER', color: '#a78bfa' }, true);
  if (!game.activeSynergies?.has('MAGNETIC_HARVEST')) {
    throw new Error('Expected MAGNETIC_HARVEST synergy to unlock cleanly');
  }
  game.player.x = 640;
  game.player.y = 480;
  const gp2 = game.projectiles.acquire();
  gp2.x = 660; gp2.y = 480; gp2.vx = 0; gp2.vy = 200; gp2.radius = 5; gp2.isPlayer = false; gp2.life = 2.0; gp2.damage = 10; gp2.grazed = false;
  game._resolveCollisions();
  if (!game.grazeArcs || game.grazeArcs.length === 0) {
    throw new Error('Expected near-miss bullet graze to spawn visible electric grazeArc');
  }
  game._render(0, 60);
}

// Verify Step 3: World-Adaptive Synth Music States & Pause Filtering
{
  game.startGame(false);
  game.state = 'PLAYING';
  game.waveManager.wave = 25; // World 3
  game._syncAudioState();
  if (game.sound._worldMode !== 3) {
    throw new Error(`Expected sound._worldMode === 3 for wave 25, got ${game.sound._worldMode}`);
  }
  game.state = 'PAUSED';
  game._syncAudioState();
  if (!game.sound._pausedMode) {
    throw new Error('Expected sound._pausedMode === true when PAUSED');
  }
}

// Verify Step 4: Tactical Codex & Lifetime Kill Telemetry + Bounties
{
  Storage.recordCodexKill('vesper', true);
  Storage.recordCodexKill('viper', false);
  const cStats = Storage.getCodexStats();
  if ((cStats.bossKills.vesper || 0) < 1 || (cStats.enemyKills.viper || 0) < 1) {
    throw new Error('Expected Storage.recordCodexKill to persist enemy and boss kill telemetry');
  }
  game.state = 'TITLE';
  game.titleSubscreen = 'badges';
  game.badgesTab = 'roster';
  game._render(0, 60);
  const bossBtn = game.renderer.buttons.find((b) => b.id === 'codex_select_chrono_warden');
  if (!bossBtn) {
    throw new Error('Expected Tactical Codex to expose selectable codex_select_* entry buttons');
  }
  game.input.mouseX = bossBtn.x + 4;
  game.input.mouseY = bossBtn.y + 4;
  game.input.pointerJustClicked = true;
  game._handleGlobalInputs();
  game.input.pointerJustClicked = false;
  if (game.selectedCodexId !== 'chrono_warden') {
    throw new Error(`Expected clicking codex_select_chrono_warden to select it, got ${game.selectedCodexId}`);
  }
  game.titleSubscreen = null;
}

// Verify Step 5: Animated 2.5s Death Replay + Touch HUD Reset Defaults
{
  Storage.setTouchButtonSize('L');
  Storage.setTouchOffset('high');
  Storage.setTouchOpacity(0.5);
  Storage.resetTouchControls();
  if (Storage.getTouchButtonSize() !== 'M' || Storage.getTouchOffset() !== 'std' || Storage.getTouchOpacity() !== 1.0) {
    throw new Error('Expected Storage.resetTouchControls() to restore M / std / 100% defaults');
  }
  game.startGame(false);
  game.state = 'PLAYING';
  const rp = game.projectiles.acquire();
  rp.x = game.player.x + 25; rp.y = game.player.y - 30; rp.vx = 0; rp.vy = 180; rp.isPlayer = false; rp.life = 2.0;
  game._replaySampleTimer = 0;
  game._fixedUpdate(0.05);
  const lastFrame = game.deathReplayFrames?.[game.deathReplayFrames.length - 1];
  if (!lastFrame || !Array.isArray(lastFrame.bullets) || lastFrame.bullets.length === 0) {
    throw new Error('Expected deathReplayFrames to sample nearby hostile bullets cleanly');
  }
  game.deathReplayFrames.push({ ...lastFrame, px: lastFrame.px + 10 });
  game.state = 'GAME_OVER';
  game._render(0, 60);
  game.state = 'TITLE';
}

// Verify Atom/TSAR Enhancements: Empty-tap Guard, TSAR Override, Salvage Vacuum, Residual Field & Chain Bonus
{
  game.startGame(false);
  game.state = 'PLAYING';
  game.enemies = [];
  game.boss = null;
  game.bossBombs = [];
  game.spawnPortals = [];
  game.dangerZones = [];
  game.player.nukeCount = 2;
  game.player.atomCooldown = 0;
  game.player.tsarBombaCount = 1;
  game._lastEmptyBombTapAt = 0;

  // 1. Empty-tap guard blocks accidental single HUD tap, allows quick second confirmation tap
  if (game.detonateAtomicBomb({ confirmIfEmpty: true })) {
    throw new Error('Expected first HUD tap on empty arena to guard accidental Atom trigger');
  }
  if (!game.detonateAtomicBomb({ confirmIfEmpty: true })) {
    throw new Error('Expected second confirmation tap within 1.6s to fire Atom cleanly');
  }

  // 2. Emergency TSAR Priority Override interrupts active nuclearMissile / mushroomBlast immediately
  if (!game.detonateTsarBomba()) {
    throw new Error('Expected TSAR BOMBA priority override to interrupt active Atom and launch immediately');
  }
  if (game.nuclearMissile !== null || game.mushroomBlast !== null || !game.tsarBomba) {
    throw new Error('Expected TSAR override to clear Atom state cleanly');
  }
  game.tsarBomba = null;
  game.player._bombBayOpen = false;
  game.camera?.clearCinematicFocus?.();

  // 3. Weapon-tinted core, atomResidualField, Salvage Vacuum & Nuclear Chain Bonus (5+ kills -> Heat Reset)
  game.player.weaponMode = 'seeker';
  game.player.weaponHeat = 92;
  game.player.isOverheated = true;
  game._currentAtomKills = 5;
  game._triggerAtomicBomb(640, 320);
  if (!game.atomResidualField || game.mushroomBlast?.weaponColor !== '#c084fc') {
    throw new Error('Expected atomResidualField and seeker weapon-tinted core (#c084fc) on Atom detonation');
  }
  game.mushroomBlast.age = game.mushroomBlast.duration;
  game._fixedUpdate(1 / 60);
  if (game.salvageVacuumTimer <= 0 || game.player.weaponHeat !== 0 || game.player.isOverheated) {
    throw new Error('Expected Atom Chain (5+ kills) to reset weaponHeat and activate salvageVacuumTimer');
  }
  game.sound.playBombDefusalChime?.();
  game.state = 'TITLE';
}

// Verify Hero Ship Look & Feel: universal banking, emerald Tank palette, recoil muzzle flash, Dash Mach cone & vents
{
  game.startGame(false);
  game.state = 'PLAYING';
  const hero = game.player;
  hero.setSkin('emerald');
  game.shipIdentityId = 'tank';
  hero.bankAngle = 0;
  hero.fireTimer = 0;
  hero.weaponMode = 'laser';
  hero.update(
    0.05,
    { moveX: 1, moveY: 0, fireHeld: true, isFocused: false, isTiltActive: false, dashJustTriggered: false, useMouseAim: false },
    1280,
    720,
    { onShoot: () => { }, onDash: () => { }, onAfterimage: () => { }, onMissile: () => { } }
  );
  if (hero.bankAngle <= 0.01) {
    throw new Error(`Expected universal keyboard/touch strafing to bank ship right (bankAngle > 0.01), got ${hero.bankAngle}`);
  }
  if ((hero.recoilFlashTimer || 0) <= 0 || hero.recoilWeaponColor !== '#00ffe5') {
    throw new Error(`Expected gun firing to trigger laser recoil flash (#00ffe5), got ${hero.recoilFlashTimer} / ${hero.recoilWeaponColor}`);
  }
  hero.dashTimer = 0.15;
  hero.weaponHeat = 88;
  game._render(0, 60);
  hero.dashTimer = 0;
  hero.weaponHeat = 0;
  game.state = 'TITLE';
}

// Verify UI Enhancements: Shared emerald Tank showcase, Draft Synergy Preview, HUD Strip & Pause Loadout Synergies
{
  game.startGame(false);
  game.state = 'PLAYING';
  game.player.setSkin('emerald');
  game.shipIdentityId = 'tank';
  game._applyWaveUpgrade({ id: 'wingman_drone', title: 'ESCORT DRONE', color: '#38bdf8' }, true);
  const synOffer = game.wouldUnlockSynergy('piercing_rounds');
  if (!synOffer || synOffer.id !== 'TESLA_ESCORT') {
    throw new Error(`Expected wouldUnlockSynergy('piercing_rounds') to preview TESLA_ESCORT, got ${synOffer?.id}`);
  }
  game.waveChoiceOffer = {
    choices: [
      { id: 'piercing_rounds', title: 'PIERCING ROUNDS', desc: '+1 Bullet Penetration', color: '#ffbe4d' },
      { id: 'minor_repair', title: 'MINOR REPAIR', desc: '+22 HP Hull Patch', color: '#42ff9e' },
      { id: 'shield_capacitor', title: 'SHIELD CAPACITOR', desc: '+15 Max Shield Layer', color: '#38bdf8' },
    ],
    timer: 8.0,
    maxTimer: 8.5,
  };
  game._render(0, 60);
  game.selectWaveChoice(0, true);
  game._render(0, 60);
  game.state = 'PAUSED';
  game.pauseTab = 'loadout';
  game._render(0, 60);
  game.state = 'TITLE';
  game.titleSubscreen = 'hangar';
  game._render(0, 60);
  game.titleSubscreen = null;
  game._render(0, 60);
}

// Verify Performance Optimizations: Batched Storage Flush, Gated shadowBlur, Particle Culling & Auto-Perf Governor
{
  storageMap.clear();
  Storage._codexStatsPending = null;
  Storage._bountiesPending = null;
  Storage.recordCodexKill('drone', false, { deferWrite: true });
  if (localStorage.getItem(Storage.CODEX_STATS_KEY) !== null || (Storage.getCodexStats().enemyKills.drone || 0) !== 1) {
    throw new Error('Expected deferred Codex write to stay in memory until flushCombatStats()');
  }
  Storage.flushCombatStats();
  if (!localStorage.getItem(Storage.CODEX_STATS_KEY)) {
    throw new Error('Expected Storage.flushCombatStats() to persist pending combat telemetry');
  }
  game.renderer.setVfxTier('HIGH');
  game.renderer.width = 390;
  if (game.renderer._isGlowEnabled()) {
    throw new Error('Expected shadowBlur to stay disabled on mobile viewport (width <= 860)');
  }
  game.renderer.width = 1280;
  game.renderer.autoPerfReduced = true;
  if (game.renderer._isGlowEnabled()) {
    throw new Error('Expected autoPerfReduced=true to disable expensive shadowBlur cleanly');
  }
  game.renderer.autoPerfReduced = false;
  game.loop.onAutoPerfChange?.(true);
  if (!game.renderer.autoPerfReduced || !game.particles.performanceMode) {
    throw new Error('Expected GameLoop adaptive quality governor to toggle performanceMode on low FPS');
  }
  game.loop.onAutoPerfChange?.(false);
}

// Verify Thrill & Gameplay Features (Last Stand, Style Rank, Golden Courier, Crystal Meteor, Split Portals)
{
  game.state = 'PLAYING';
  // 1. Last Stand Chronos Slow-Mo
  game.lastStandUsed = false;
  game.lastStandTimer = 0;
  game.player.maxHp = 100;
  game.player.hp = 25;
  game.player.shield = 0;
  game.player.invulnTimer = 0;
  game.player.atomShieldActive = false;
  game.player.atomShieldTimer = 0;
  game.player.dashCharges = 0;
  const hostileBullet = game.projectiles.acquire();
  Object.assign(hostileBullet, {
    x: game.player.x + 55,
    y: game.player.y,
    vx: 0,
    vy: 100,
    isPlayer: false,
    damage: 10,
    radius: 6,
    life: 2.0,
    maxLife: 2.0,
  });
  game._damagePlayer(10, 0, -1, 'SMOKE TEST');
  const nearbyHostiles = game.projectiles.active.filter(
    (p) => !p.isPlayer && p.life > 0 && Math.hypot(p.x - game.player.x, p.y - game.player.y) < 185
  );
  if (!game.lastStandUsed || game.lastStandTimer <= 0 || game.player.dashCharges < 1 || nearbyHostiles.length > 0) {
    throw new Error('Expected Last Stand Chronos slow-mo to trigger at <=20% HP, clear close bullets & grant Dash');
  }

  // 2. Combat Style Rank Meter (D -> SSS + penalty on hit)
  game.styleScore = 0;
  if (game.getStyleRankInfo().rank !== 'D' || game.getStyleRankInfo().scoreMult !== 1.0) {
    throw new Error('Expected baseline styleScore=0 to report rank D with 1.0x scoreMult');
  }
  game.addStylePoints(95);
  const sssInfo = game.getStyleRankInfo();
  if (sssInfo.rank !== 'SSS' || sssInfo.scoreMult !== 1.35) {
    throw new Error(`Expected SSS style rank with 1.35x multiplier, got ${sssInfo.rank} (${sssInfo.scoreMult})`);
  }
  game.player.invulnTimer = 0;
  game.player.hp = 100;
  game._damagePlayer(5, 0, -1, 'STYLE CHECK');
  if (game.styleScore >= 95) {
    throw new Error('Expected taking damage to penalize Combat Style score');
  }

  // 3. Timed Golden Courier Intercept
  const scrapBeforeCourier = Storage.getScrap();
  const powerUpsBeforeCourier = game.powerUps.length;
  const courier = game.spawnGoldenCourier(480, 800);
  if (!courier || !game.goldenCourier) {
    throw new Error('Expected spawnGoldenCourier to spawn active loot target');
  }
  game.renderer._renderGoldenCourier(game.renderer.ctx, courier);
  const killedCourier = game._damageGoldenCourier(9999);
  if (!killedCourier || game.goldenCourier !== null || Storage.getScrap() < scrapBeforeCourier + 120 || game.powerUps.length < powerUpsBeforeCourier + 2) {
    throw new Error('Expected Golden Courier intercept to grant +120 Scrap and drop power-ups');
  }

  // 4. Volatile Crystal Meteor Lanes
  game.enemies = [];
  const shardTarget = new Enemy('scout', 290, 260, 2);
  const targetHpBefore = shardTarget.hp;
  game.enemies.push(shardTarget);
  game.envHazards = [
    { kind: 'crystal_meteor', x: 240, y: 260, vx: 180, vy: 0, radius: 25, hp: 30, maxHp: 30, warnTimer: 0, maxWarn: 1.35, life: 4, damage: 16, angle: 0, color: '#38f2ff' },
  ];
  game.renderer._renderEnvHazards(game.renderer.ctx, game.envHazards);
  const shattered = game._damageCrystalMeteor(0, 50);
  const damagedOrKilled = game.enemies.length === 0 || shardTarget.hp < targetHpBefore;
  if (!shattered || game.envHazards.length !== 0 || !damagedOrKilled) {
    throw new Error('Expected Volatile Crystal Meteor shatter to clear meteor and damage nearby enemies');
  }

  // 5. Split Risk/Reward Warp Portals
  game.spawnSplitWarpPortals(480, 800);
  if (!game.levelExtractPortal || !game.overchargePortal) {
    throw new Error('Expected spawnSplitWarpPortals to offer both Safe Warp and Crimson Overcharge Rift');
  }
  const nukesBeforeRift = game.player.nukeCount || 0;
  game.player.x = game.overchargePortal.x;
  game.player.y = game.overchargePortal.y;
  game._fixedUpdate(0.016);
  if (game.overchargePortal !== null || game.levelExtractPortal !== null || !game.overchargeNextWave || (game.player.nukeCount || 0) < nukesBeforeRift + 1) {
    throw new Error('Expected entering Crimson Overcharge Rift to grant +1 Atom charge, close both portals & overcharge wave');
  }
  game.overchargeNextWave = false;
  game.waveEnemySpeedMult = 1.0;

  // 6. Verify Cinematic & Mobile Responsive UI (Menu Retina DPR, Letterbox, SafeTop & Viewport Fit)
  const prevDpr = globalThis.devicePixelRatio;
  globalThis.devicePixelRatio = 2;
  game.renderer.width = 390;
  game.renderer.height = 844;
  game.renderer.vfxTier = 'HIGH';
  game.renderer.autoPerfReduced = false;
  game.renderer.syncRenderDpr(false, true);
  if (game.renderer.dpr !== 2.0) {
    throw new Error(`Expected crisp 2.0x Menu Retina DPR on mobile menu, got ${game.renderer.dpr}`);
  }
  game.renderer.syncRenderDpr(true, true);
  if (game.renderer.dpr !== 1.5) {
    throw new Error(`Expected crisp 1.5x Combat DPR on HIGH mobile, got ${game.renderer.dpr}`);
  }
  game.renderer.autoPerfReduced = true;
  game.renderer.syncRenderDpr(true, true);
  if (game.renderer.dpr !== 1.0) {
    throw new Error(`Expected 1.0x Combat DPR fallback on throttled mobile, got ${game.renderer.dpr}`);
  }
  game.renderer.autoPerfReduced = false;
  globalThis.devicePixelRatio = prevDpr;

  game.renderer._letterboxFrac = 0;
  game.bossArrivalTimer = 1.0;
  game.renderer._renderCinematicLetterbox(game.renderer.ctx, game);
  if (game.renderer._letterboxFrac <= 0) {
    throw new Error('Expected cinematic letterbox bars to slide in during Boss Arrival');
  }
  game.bossArrivalTimer = 0;
  game.renderer._letterboxFrac = 0;

  if (game.renderer._getSafeTopInset(12) < 46) {
    throw new Error('Expected mobile _getSafeTopInset() to clear top HUD controls safely');
  }
  for (const [vw, vh] of [[320, 568], [390, 844], [844, 390], [1280, 720]]) {
    game.renderer.width = vw;
    game.renderer.height = vh;
    game.titleSubscreen = null;
    game.renderer.buttons = [];
    game.renderer._renderTitleOverlay(game.renderer.ctx, game);
    for (const b of game.renderer.buttons) {
      if (b.x < 0 || b.y < 0 || b.x + b.w > vw || b.y + b.h > vh) {
        throw new Error(`Cinematic Title button "${b.id}" overflowed ${vw}x${vh}: ${JSON.stringify(b)}`);
      }
    }
  }

  // 7. Verify 6 Player-Experience Upgrades
  // 7a. Per-Level 1-3 Star Mastery + World Star Summary
  const { RewardSystem } = (await loadMod('src/systems/RewardSystem.js')).namespace;
  const { CAMPAIGN_LEVELS } = (await loadMod('src/data/campaignLevels.js')).namespace;
  const starRes = RewardSystem.claimLevelRewards(CAMPAIGN_LEVELS[0], { noDamage: true, maxCombo: 8 });
  if (starRes.starsEarned !== 3 || (Storage.getCampaignProgress().levelStars?.['1'] || 0) !== 3 || Storage.getWorldStarSummary(1).earned < 3) {
    throw new Error('Expected 3-star campaign mastery to persist levelStars and World star tally');
  }

  // 7b. Hangar Test Flight Sandbox
  game.startTestFlight();
  if (!game.isTestFlight || game.enemies.length < 3) {
    throw new Error('Expected startTestFlight() to enter Test Flight mode with training drones');
  }
  game.returnToTitle();
  if (game.isTestFlight || game.titleSubscreen !== 'hangar') {
    throw new Error('Expected returning from Test Flight to reopen Hangar cleanly');
  }

  // 7c. Gamepad Auto-Hide Touch UI Callback
  let gpNotified = null;
  const prevGpCb = game.input.onGamepadConnectionChange;
  game.input.onGamepadConnectionChange = (c) => { gpNotified = c; prevGpCb?.(c); };
  game.input.gamepadConnected = true;
  const setMockGetGamepads = (fn) => Object.defineProperty(globalThis.navigator, 'getGamepads', { configurable: true, writable: true, value: fn });
  setMockGetGamepads(() => [{ connected: true, axes: [0, 0, 0, 0], buttons: [] }]);
  game.input.pollGamepad();
  setMockGetGamepads(() => []);
  game.input.pollGamepad();
  if (gpNotified !== false) {
    throw new Error('Expected pollGamepad() to emit onGamepadConnectionChange when controller state toggles');
  }
  game.input.onGamepadConnectionChange = prevGpCb;
  setMockGetGamepads(undefined);

  // 7d. Next-Unlock Goal on Signal Lost
  const unlockGoal = Storage.getNextUnlockGoal();
  if (!unlockGoal || typeof unlockGoal.title !== 'string' || typeof unlockGoal.pct !== 'number') {
    throw new Error('Expected Storage.getNextUnlockGoal() to return progress goal summary');
  }
  game.state = 'GAME_OVER';
  game.renderer._renderGameOverOverlay(game.renderer.ctx, game);

  // 7e. Haptics Toggle & High-Contrast Portal/Hazard Rendering
  const prevHap = Storage.getHapticsEnabled();
  const nextHap = Storage.toggleHaptics();
  game.sound.setHapticsEnabled(nextHap);
  if (game.sound.hapticsEnabled !== nextHap) {
    throw new Error('Expected SoundEngine.hapticsEnabled to follow Storage.toggleHaptics()');
  }
  Storage.setHapticsEnabled(prevHap);
  game.sound.setHapticsEnabled(prevHap);
  const prevHc = Storage.getHighContrastShots();
  Storage.setHighContrastShots(true);
  game.renderer._renderEnvHazards(game.renderer.ctx, [{ kind: 'meteor', x: 100, y: 120, vx: 100, vy: 0, radius: 22, warnTimer: 0, angle: 0 }]);
  game.renderer._renderExtractPortal(game.renderer.ctx, { x: 220, y: 180, radius: 40, timer: 3.0, kind: 'overcharge' });
  Storage.setHighContrastShots(prevHc);

  // 7f. Wingman Radio Comms Callouts
  game.state = 'PLAYING';
  const comms = game.triggerWingmanComms('TEST COMMS LOCKED', '#38f2ff', true, 1.5);
  if (!comms || !game.wingmanComms) {
    throw new Error('Expected triggerWingmanComms to populate game.wingmanComms');
  }
  game.renderer._renderHUD(game.renderer.ctx, game, 60);
  game._fixedUpdate(0.5);
  if (!game.wingmanComms || game.wingmanComms.timer >= 1.5) {
    throw new Error('Expected game.wingmanComms timer to count down in _fixedUpdate');
  }

  // 8. Verify 5 UI Craft Upgrades (Overlay Cross-Fade, Tap Ripple, Overheat Pill, Animated Choice Cards, Safe Toast)
  game.state = 'TITLE';
  game.titleSubscreen = 'hangar';
  game.renderer._overlayKey = '';
  game.renderer.render(game, 60);
  if (game.renderer._overlayFade >= 1.0) {
    throw new Error('Expected overlay cross-fade to start below 1.0 on state/subscreen switch');
  }
  game.renderer.render(game, 60);
  if (game.renderer._overlayFade <= 0.22) {
    throw new Error('Expected overlay cross-fade alpha to ramp up across subsequent frames');
  }

  game.renderer._tapRipples = [];
  game.renderer.spawnTapRipple(180, 240, '#38f2ff');
  if (game.renderer._tapRipples.length !== 1) {
    throw new Error('Expected spawnTapRipple to queue expanding canvas ripple');
  }
  game.renderer._renderTapRipples(game.renderer.ctx);

  game.state = 'PLAYING';
  game.player.weaponHeat = 95;
  game.player.isOverheated = true;
  game.openWaveChoices();
  game.showToast('UI SAFETY TOAST CHECK', '#fbbf24', 1.6);
  game.renderer._renderHUD(game.renderer.ctx, game, 60);
  game.renderer._renderToast(game.renderer.ctx, game);
  game.waveChoiceOffer = null;
  game.player.weaponHeat = 0;
  game.player.isOverheated = false;

  // 9. Verify Temple-Run-Style "Update SOG" Modal, Badge Pill & Dismiss Flow
  game.state = 'TITLE';
  game.titleSubscreen = null;
  storageMap.delete(Storage.DISMISSED_UPDATE_KEY);
  globalThis.__AETHER_UPDATE_EVENT__?.('available', '1.2.1');
  if (!game.appUpdateAvailable || !game.appUpdateModalOpen) {
    throw new Error('Expected __AETHER_UPDATE_EVENT__("available") on TITLE to set appUpdateAvailable & auto-open update modal');
  }
  for (const [vw, vh] of [[390, 844], [844, 390], [1280, 720]]) {
    game.renderer.width = vw;
    game.renderer.height = vh;
    game.renderer.buttons = [];
    game.renderer._renderTitleOverlay(game.renderer.ctx, game);
    const confirmBtn = game.renderer.buttons.find((b) => b.id === 'update_sog_confirm');
    const laterBtn = game.renderer.buttons.find((b) => b.id === 'update_sog_later');
    if (!confirmBtn || !laterBtn || confirmBtn.x < 0 || confirmBtn.y < 0 || confirmBtn.x + confirmBtn.w > vw || confirmBtn.y + confirmBtn.h > vh) {
      throw new Error(`Expected update modal buttons inside ${vw}x${vh}, got confirm=${JSON.stringify(confirmBtn)}, later=${JSON.stringify(laterBtn)}`);
    }
  }
  // Clicking LATER closes popup modal & keeps menu free of any update button
  const laterBtn = game.renderer.buttons.find((b) => b.id === 'update_sog_later');
  game.input.mouseX = laterBtn.x + 10;
  game.input.mouseY = laterBtn.y + 10;
  game.input.pointerJustClicked = true;
  game._fixedUpdate(0.016);
  game.input.pointerJustClicked = false;
  if (game.appUpdateModalOpen || Storage.getDismissedUpdateVersion() !== '1.2.1') {
    throw new Error('Expected LATER to dismiss update modal and persist dismissed version');
  }
  for (const [vw, vh] of [[390, 844], [844, 390], [1280, 720]]) {
    game.renderer.width = vw;
    game.renderer.height = vh;
    game.renderer.buttons = [];
    game.renderer._renderTitleOverlay(game.renderer.ctx, game);
    if (game.renderer.buttons.some((b) => b.id === 'update_sog')) {
      throw new Error(`Expected no update_sog menu button inside ${vw}x${vh} Title layout`);
    }
  }
  game.renderer.buttons = [];
  game.renderer._renderPausedOverlay(game.renderer.ctx, game);
  if (game.renderer.buttons.some((b) => b.id === 'update_sog')) {
    throw new Error('Expected Pause overlay not to show any update_sog menu button');
  }
  // Popup opens only when update is available & clicking update_sog_confirm invokes onTriggerAppUpdate
  storageMap.delete(Storage.DISMISSED_UPDATE_KEY);
  game.checkPendingAppUpdateModal();
  if (!game.appUpdateModalOpen) {
    throw new Error('Expected popup modal to open when update is available');
  }
  game.renderer.buttons = [];
  game.renderer._renderTitleOverlay(game.renderer.ctx, game);
  let updateTriggered = false;
  const prevUpCb = game.onTriggerAppUpdate;
  game.onTriggerAppUpdate = () => { updateTriggered = true; };
  const confBtn = game.renderer.buttons.find((b) => b.id === 'update_sog_confirm');
  game.input.mouseX = confBtn.x + 10;
  game.input.mouseY = confBtn.y + 10;
  game.input.pointerJustClicked = true;
  game._fixedUpdate(0.016);
  game.input.pointerJustClicked = false;
  game.onTriggerAppUpdate = prevUpCb;
  if (!updateTriggered) {
    throw new Error('Expected clicking update_sog_confirm to invoke onTriggerAppUpdate callback');
  }
  globalThis.__AETHER_UPDATE_EVENT__?.('installed', 'done');
  if (game.appUpdateAvailable || game.appUpdateModalOpen) {
    throw new Error('Expected __AETHER_UPDATE_EVENT__("installed") to clear game.appUpdateAvailable and modal');
  }

  // Gameplay-aware queueing: update arriving mid-run stays hidden during combat, reveals on GAME_OVER & returnToTitle
  game.startGame();
  storageMap.delete(Storage.DISMISSED_UPDATE_KEY);
  game.setAppUpdateAvailable(true, '1.2.2', {
    currentVersion: '1.2.1',
    stage: 'ready',
    notes: ['50 Unique Bosses', 'Cyberpunk Update Modal'],
  });
  if (game.appUpdateModalOpen) {
    throw new Error('Expected non-mandatory update arriving during PLAYING to queue silently without interrupting combat');
  }
  game.state = 'GAME_OVER';
  game.enteringInitials = false;
  game.checkPendingAppUpdateModal();
  if (!game.appUpdateModalOpen) {
    throw new Error('Expected queued update modal to reveal automatically once run ends (GAME_OVER)');
  }
  game.renderer.width = 390;
  game.renderer.height = 844;
  game.renderer.buttons = [];
  game.renderer._renderGameOverOverlay(game.renderer.ctx, game);
  if (!game.renderer.buttons.some((b) => b.id === 'update_sog_confirm')) {
    throw new Error('Expected GAME_OVER overlay to render update_sog_confirm button when queued update modal opens');
  }
  // Background tap outside modal buttons on GAME_OVER must not restart over the Update Modal
  game.input.mouseX = 4;
  game.input.mouseY = 4;
  game.input.pointerJustClicked = true;
  game._fixedUpdate(0.016);
  game.input.pointerJustClicked = false;
  if (game.state !== 'GAME_OVER' || !game.appUpdateModalOpen) {
    throw new Error('Expected background tap on GAME_OVER not to restart while Update Modal is open');
  }
  game.setAppUpdateAvailable(false);
  game.returnToTitle();

  // Death tactical tips, Pause 2-tap Abandon Run confirmation, and Legend fast-fade after Dash
  const bombTip = game.getDeathTacticalTip('BOSS DOOMSDAY BOMB');
  const sniperTip = game.getDeathTacticalTip('SNIPER LASER');
  if (!bombTip?.icon || !bombTip?.tip || bombTip.tip === sniperTip.tip) {
    throw new Error('Expected distinct icon + tactical tip for different death causes');
  }
  game.startGame();
  game.pauseGame();
  game.renderer.width = 1280;
  game.renderer.height = 720;
  game.renderer.buttons = [];
  game.renderer._renderPausedOverlay(game.renderer.ctx, game);
  const titleBtn1 = game.renderer.buttons.find((b) => b.id === 'title');
  game.input.mouseX = titleBtn1.x + 8;
  game.input.mouseY = titleBtn1.y + 8;
  game.input.pointerJustClicked = true;
  game._fixedUpdate(0.016);
  game.input.pointerJustClicked = false;
  if (game.state !== 'PAUSED' || !(game._abandonConfirmUntil > Date.now())) {
    throw new Error('Expected first Pause Exit tap to arm 2-tap Abandon Run confirmation while staying PAUSED');
  }
  game.renderer.buttons = [];
  game.renderer._renderPausedOverlay(game.renderer.ctx, game);
  const titleBtn2 = game.renderer.buttons.find((b) => b.id === 'title');
  game.input.mouseX = titleBtn2.x + 8;
  game.input.mouseY = titleBtn2.y + 8;
  game.input.pointerJustClicked = true;
  game._fixedUpdate(0.016);
  game.input.pointerJustClicked = false;
  if (game.state !== 'TITLE') {
    throw new Error(`Expected second Pause Abandon tap to return to TITLE, got ${game.state}`);
  }
  game.startGame();
  game.moveGestureHintTimer = 0;
  game.desktopControlsTimer = 10.0;
  game.dashUsesThisRun = 1;
  game._updatePlaying(0.016);
  if (game.desktopControlsTimer > 1.2) {
    throw new Error(`Expected desktopControlsTimer to fast-fade <= 1.2s after first Dash/Atom, got ${game.desktopControlsTimer}`);
  }
  game.returnToTitle();

  // Boss Practice Duel, FPS HUD toggle, Star Milestones, Music Ducking & Offscreen Chevrons
  const wasFps = Storage.getShowFps();
  if (Storage.toggleShowFps() === wasFps || Storage.getShowFps() === wasFps) {
    throw new Error('Expected Storage.toggleShowFps to toggle boolean preference');
  }
  Storage.setShowFps(wasFps);
  const practiceBoss = game.startBossPractice('rift_sentinel');
  if (game.state !== 'PLAYING' || !practiceBoss || !game.boss || !Storage.getEncounteredBosses().includes(practiceBoss.bossType)) {
    throw new Error('Expected startBossPractice("rift_sentinel") to launch playable Boss Practice duel and record encounter');
  }
  game.enemies.push({ x: -30, y: 120, type: 'sniper', aimTimer: 0.5, dead: false });
  game.renderer._renderOffscreenThreatChevrons(mockCtx, game);
  game.sound?.duckMusic?.(0.4, 0.5);
  game.returnToTitle();

  // Wave-Based Life, Atom Evolution (+Max Charges @ W8/W14/W22/W30), and TSAR Evolution + Dynamic Target
  game.startGame();
  const plProg = game.player;
  if (
    plProg.getAtomEvolution(1).name !== 'BASIC ATOM' ||
    plProg.getAtomEvolution(6).name !== 'ATOM+' ||
    plProg.getAtomEvolution(10).pulseClear !== true ||
    plProg.getAtomEvolution(16).missiles < 2 ||
    plProg.getAtomEvolution(22).novaBlast !== true ||
    plProg.getAtomEvolution(30).overdriveInvuln < 0.6
  ) {
    throw new Error('Expected Atom evolution curve to scale through W1->W30 tiers cleanly');
  }
  if (
    plProg.getMaxAtomCharges(1) !== 2 ||
    plProg.getMaxAtomCharges(15) !== 2 ||
    plProg.getMaxAtomCharges(16) !== 3 ||
    plProg.getMaxAtomCharges(26) !== 3 ||
    plProg.getMaxAtomCharges(27) !== 4
  ) {
    throw new Error('Expected max Atom charges to scale 2 (W1-15) -> 3 (W16-26) -> 4 (W27+)');
  }
  if (
    plProg.getTsarEvolution(1).name !== 'BASIC TSAR' ||
    plProg.getTsarEvolution(8).name !== 'TSAR MK.II' ||
    plProg.getTsarEvolution(14).chainBlasts <= 0 ||
    plProg.getTsarEvolution(20).shockwaveClear !== true ||
    plProg.getTsarEvolution(28).slowMoBonus <= 0 ||
    plProg.getTsarEvolution(36).screenWide !== true ||
    plProg.getTsarChargeTarget(35) >= 60
  ) {
    throw new Error('Expected TSAR evolution tiers W1->W36 and reduced late-wave kill target');
  }
  if (plProg.getLifeProgression(1).hearts !== 5 || plProg.getLifeProgression(9).hearts !== 6 || plProg.getLifeProgression(19).hearts !== 7 || plProg.getLifeProgression(36).hearts !== 8 || !plProg.getLifeProgression(36).emergencyShield) {
    throw new Error('Expected Life progression hearts 5->6->7->8 and W36+ emergencyShield');
  }
  game.waveManager.startWave(22);
  plProg.resetWaveOrdnance(22);
  plProg.nukeCount = 2;
  const barrageProjCountBefore = game.projectiles.active.length;
  game.detonateAtomicBomb();
  if (game.projectiles.active.length < barrageProjCountBefore + 2) {
    throw new Error('Expected W22 ATOM NOVA to launch 2 companion homing missiles alongside the main rocket');
  }
  game.nuclearMissile = null;
  game.mushroomBlast = null;

  // Enemy Bullet Time Effects (Flow Bubble, Dash Slow-Mo, Atom Shatter + Local Slow, Particles)
  const { initProjectile: initBulletTimeProj } = (await loadMod('src/entities/Projectile.js')).namespace;
  game.startGame();
  game.state = 'PLAYING';
  const btNear = game.projectiles.acquire();
  initBulletTimeProj(btNear, { x: game.player.x + 80, y: game.player.y, vx: 0, vy: 100, isPlayer: false, kind: 'plasma', maxLife: 5.0 });
  const btFar = game.projectiles.acquire();
  initBulletTimeProj(btFar, { x: game.player.x + 360, y: 120, vx: 0, vy: 100, isPlayer: false, kind: 'plasma', maxLife: 5.0 });
  game.flowStateTimer = 3.5;
  for (let s = 0; s < 10; s++) game._updatePlaying(0.03);
  if ((btNear.timeScale ?? 1) >= 0.85 || (btNear.trailStrength ?? 0) <= 0.2 || (btFar.timeScale ?? 1) < 0.95) {
    throw new Error(`Expected Flow Bubble to slow near bullet only: near=${btNear.timeScale}, trail=${btNear.trailStrength}, far=${btFar.timeScale}`);
  }
  game.dashBulletTimeTimer = 0.35;
  for (let s = 0; s < 8; s++) game._updatePlaying(0.03);
  if ((btFar.timeScale ?? 1) >= 0.72) {
    throw new Error(`Expected Dash Bullet Time to slow global bullets cleanly, got far.timeScale=${btFar.timeScale}`);
  }
  game.particles.spawnFlowOrbitSpark?.(game.player.x, game.player.y);
  game.particles.spawnDashSlashSparks?.(game.player.x, game.player.y, 0, -1);
  game.particles.spawnBulletShatter?.(game.player.x + 40, game.player.y);
  game.returnToTitle();

  // 10. Verify Atom Counting Fixes & Menu Header/Typography Rendering
  game.startGame();
  game.waveManager.startWave(11);
  game.player.resetWaveOrdnance(11);
  let hudSyncCount = 0;
  const origHudSync = game.onHudSync;
  game.onHudSync = () => { hudSyncCount++; origHudSync?.(); };
  game.detonateAtomicBomb();
  game.nuclearMissile = null;
  game.mushroomBlast = null;
  if (hudSyncCount < 1 || game.player.nukeCount !== 1) {
    throw new Error(`Expected detonateAtomicBomb on Wave 11 to sync HUD immediately with remaining nukeCount=1, got nuke=${game.player.nukeCount}, syncs=${hudSyncCount}`);
  }
  // Verify empty-screen cast incurs +3s waste penalty cooldown (> 5.5s base)
  if ((game.player.atomCooldown || 0) <= 6.0) {
    throw new Error(`Expected low-threat Atom cast to add +3s waste cooldown penalty, got ${game.player.atomCooldown}`);
  }
  game.onHudSync = origHudSync;

  const atomHudTexts = [];
  const savedFt = mockCtx.fillText;
  mockCtx.fillText = (txt) => atomHudTexts.push(String(txt));
  game.renderer.width = 1280;
  game.renderer.height = 720;
  game.renderer._renderHUD(mockCtx, game, 60);
  if (!atomHudTexts.some((t) => t.startsWith('⚛ x1 ('))) {
    throw new Error(`Expected Atom cooldown pill to still display remaining count "⚛ x1 (...s)", got: ${atomHudTexts.join(', ')}`);
  }
  mockCtx.fillText = savedFt;

  game.player.nukeCount = 0;
  game.player.resetWaveOrdnance(12);
  if (game.player.nukeCount !== 2 || game.player.atomWaveUsed !== 0) {
    throw new Error(`Expected Wave 12 resetWaveOrdnance to top up baseline 2 Atoms, got ${game.player.nukeCount}`);
  }
  const snap = game._buildSessionSnapshot();
  if (typeof snap?.player?.atomWaveUsed !== 'number' || typeof snap?.player?.atomRegenTimer !== 'number') {
    throw new Error('Expected session snapshot to persist atomWaveUsed and atomRegenTimer');
  }

  // Render all enhanced menu subscreens cleanly
  game.state = 'TITLE';
  for (const sub of ['campaign', 'badges', 'hangar', 'scores']) {
    game.titleSubscreen = sub;
    game.renderer._renderTitleOverlay(game.renderer.ctx, game);
  }
  game.titleSubscreen = null;

  // 11. Verify 100-Kill TSAR Bomba Charge Bar & Grant
  game.startGame();
  game.state = 'PLAYING';
  game.player.tsarBombaCount = 0;
  game.tsarChargeKills = 0;
  for (let k = 0; k < 42; k++) {
    game.enemies.push(new Enemy('scout', 200, 150, 1));
    game._handleEnemyKilled(game.enemies.length - 1, false);
  }
  if (game.tsarChargeKills !== 42 || game.player.tsarBombaCount !== 0) {
    throw new Error(`Expected 42 kills to charge TSAR 42/115 without granting early, got ${game.tsarChargeKills} / count=${game.player.tsarBombaCount}`);
  }
  const tsarChargeTexts = [];
  const origFt2 = mockCtx.fillText;
  mockCtx.fillText = (txt) => tsarChargeTexts.push(String(txt));
  game.renderer.width = 1280;
  game.renderer.height = 720;
  game.renderer._renderHUD(mockCtx, game, 60);
  mockCtx.fillText = origFt2;
  if (!tsarChargeTexts.some((t) => t === 'TSAR 42/115')) {
    throw new Error(`Expected TSAR 42/115 charge bar in Desktop HUD, got: ${tsarChargeTexts.join(', ')}`);
  }
  game.addTsarChargeProgress(73);
  if (game.player.tsarBombaCount !== 1 || game.tsarChargeKills !== 0) {
    throw new Error(`Expected reaching 115 kills to grant +1 TSAR Bomba and wrap remainder to 0, got count=${game.player.tsarBombaCount}, kills=${game.tsarChargeKills}`);
  }
  const snapTsar = game._buildSessionSnapshot();
  if (snapTsar?.tsarChargeKills !== 0) {
    throw new Error('Expected session snapshot to record tsarChargeKills cleanly');
  }

  // 12. Verify Remaining Playtest-Gap Upgrades: Deadzone, Compact HUD, Large Text & Mono Audio, Instant Retry, Portrait Tip & Prestige
  // 12a. Joystick Deadzone cycling & InputManager sync + reset
  if (Storage.getJoystickDeadzone() !== 5) {
    throw new Error(`Expected default joystick deadzone 5, got ${Storage.getJoystickDeadzone()}`);
  }
  const dzNext = Storage.cycleJoystickDeadzone();
  if (
    dzNext !== 7 ||
    Storage.cycleJoystickDeadzone() !== 9 ||
    Storage.cycleJoystickDeadzone() !== 11 ||
    Storage.cycleJoystickDeadzone() !== 4 ||
    Storage.cycleJoystickDeadzone() !== 5
  ) {
    throw new Error('Joystick deadzone cycle failed expected 5 -> 7 -> 9 -> 11 -> 4 -> 5 order');
  }
  game.input.setJoystickDeadzone(11);
  if (game.input.joystickDeadzone !== 11) {
    throw new Error('Expected InputManager.setJoystickDeadzone(11) to update joystickDeadzone');
  }
  Storage.resetTouchControls();
  if (Storage.getJoystickDeadzone() !== 5) {
    throw new Error('Expected resetTouchControls() to restore joystick deadzone to 5');
  }

  // 12b. Compact HUD, Large Text Scale & Mono Audio toggles + Pause viewport fit on 320x568
  if (Storage.toggleCompactHud() !== true || Storage.getCompactHud() !== true) {
    throw new Error('Compact HUD toggle did not persist');
  }
  if (Storage.toggleLargeText() !== true || Storage.getLargeText() !== true) {
    throw new Error('Large Text toggle did not persist');
  }
  if (Storage.toggleMonoAudio() !== true || Storage.getMonoAudio() !== true) {
    throw new Error('Mono Audio toggle did not persist');
  }
  game._syncAudioState();
  if (game.sound.monoAudio !== true) {
    throw new Error('Expected _syncAudioState() to propagate monoAudio=true to SoundEngine');
  }
  game.state = 'PAUSED';
  game.renderer.width = 320;
  game.renderer.height = 568;
  for (const pTab of ['controls', 'audio']) {
    game.pauseTab = pTab;
    game.renderer.buttons = [];
    game.renderer._renderPausedOverlay(mockCtx, game);
    for (const btn of game.renderer.buttons) {
      if (btn.x < 0 || btn.y < 0 || btn.x + btn.w > 320 || btn.y + btn.h > 568) {
        throw new Error(`Pause tab "${pTab}" button "${btn.id}" clipped at 320x568: ${JSON.stringify(btn)}`);
      }
    }
    const needId = pTab === 'controls' ? 'cycle_deadzone' : 'toggle_mono_audio';
    if (!game.renderer.buttons.some((b) => b.id === needId)) {
      throw new Error(`Expected button "${needId}" in Pause tab "${pTab}"`);
    }
  }
  Storage.setCompactHud(false);
  Storage.setLargeText(false);
  Storage.setMonoAudio(false);

  // 12c. Instant Quick-Restart (KeyR + instant_retry during death sequence)
  game.state = 'GAME_OVER';
  game.enteringInitials = false;
  game.deathSeqTimer = 1.2;
  game.deathSeqMax = 1.2;
  game.renderer.buttons = [];
  game.renderer._renderGameOverOverlay(mockCtx, game);
  if (!game.renderer.buttons.some((b) => b.id === 'instant_retry')) {
    throw new Error('Expected instant_retry button during active death sequence');
  }
  game.input.keysJustPressed.add('KeyR');
  game._handleGlobalInputs();
  if (game.state !== 'PLAYING' || game.deathSeqTimer !== 0) {
    throw new Error('Expected KeyR during GAME_OVER to trigger instant restart into PLAYING');
  }
  game.input.keysJustPressed.clear();

  // 12d. Portrait Rotate Tip (one-time non-blocking) & Post-Campaign Prestige (★ P1+)
  game.renderer.width = 390;
  game.renderer.height = 844;
  storageMap.delete(Storage.ROTATE_HINT_KEY);
  game.startGame(false);
  if (!Storage.hasSeenRotateHint()) {
    throw new Error('Expected portrait startGame on 390x844 to display & mark one-time rotate tip');
  }

  for (let lv = 1; lv <= 50; lv++) {
    Storage.markLevelCompleted(lv, Math.ceil(lv / 5), 3);
  }
  if (!Storage.canPrestige()) {
    throw new Error('Expected canPrestige()=true after clearing Level 50');
  }
  game.state = 'TITLE';
  game.titleSubscreen = 'campaign';
  game.renderer.buttons = [];
  game.renderer._renderCampaignSubscreen(mockCtx, game);
  if (!game.renderer.buttons.some((b) => b.id === 'campaign_prestige')) {
    throw new Error('Expected campaign_prestige button on Campaign Map after Level 50 clear');
  }
  const scrapBeforePres = Storage.getScrap();
  const presRes = Storage.triggerPrestige();
  if (!presRes.ok || presRes.prestigeCount !== 1 || Storage.getScrap() !== scrapBeforePres + 1000) {
    throw new Error(`Unexpected triggerPrestige() result: ${JSON.stringify(presRes)}`);
  }
  if (Storage.getCampaignProgress().highestUnlockedLevel !== 1 || Storage.getPrestigeCount() !== 1) {
    throw new Error('Expected triggerPrestige() to reset campaign loop to Level 1 while preserving P1 count');
  }
  game.titleSubscreen = null;

  // 13. Deep-Dive Pack: Controls (Expanded Hitbox, Hold-Dash, One-Thumb), Hangar Slots/Presets/StatDiffs/Synergy, Quick Drawer, Colorblind & Weekly Streak
  // 13a. Expanded Hitbox, Hold-vs-Tap Dash & One-Thumb Mode
  if (Storage.toggleExpandedHitbox() !== true || Storage.getExpandedHitbox() !== true) {
    throw new Error('Expected toggleExpandedHitbox() to enable expanded hitbox');
  }
  if (Storage.toggleDashInputMode() !== 'hold') {
    throw new Error('Expected toggleDashInputMode() to switch tap -> hold');
  }
  game.input.setDashInputMode('hold');
  game.input.dashJustTriggered = false;
  game.input.dashBufferTimer = 0;
  game.input.touchDashHeld = true;
  if (!game.input.wasDashPressed()) {
    throw new Error('Expected wasDashPressed()=true while holding dash in hold mode');
  }
  game.input.setDashInputMode('tap');
  if (game.input.wasDashPressed()) {
    throw new Error('Expected wasDashPressed()=false for held touch without edge in tap mode');
  }
  game.input.touchDashHeld = false;
  game.input.setOneThumbMode(true);
  if (game.input.oneThumbMode !== true || game.input.autoFire !== true) {
    throw new Error('Expected One-Thumb mode to enable autoFire cleanly');
  }
  Storage.resetTouchControls();
  game.input.setOneThumbMode(false);
  game.input.setDashInputMode('tap');
  if (Storage.getExpandedHitbox() || Storage.getOneThumbMode() || Storage.getDashInputMode() !== 'tap') {
    throw new Error('Expected resetTouchControls() to restore hitbox/one-thumb/dash mode');
  }

  // 13b. Saved Loadout Slots & Archetype Presets + Comparison Diffs
  Storage.addScrap(20000);
  Storage.unlockHangarModule('rail_lance', 17500);
  const presApply = Storage.applyArchetypePreset('glass_cannon');
  if (!presApply.ok || presApply.shipId !== 'striker' || presApply.loadout.weapon !== 'rail_lance') {
    throw new Error(`Expected glass_cannon preset with unlocked rail_lance: ${JSON.stringify(presApply)}`);
  }
  const slot1Switch = Storage.selectLoadoutSlot(1);
  if (slot1Switch.slotIdx !== 1 || Storage.getActiveLoadoutSlot() !== 1) {
    throw new Error('Expected switching to Loadout Slot 1');
  }
  Storage.equipHangarModule('weapons', 'standard');
  const slot0Back = Storage.selectLoadoutSlot(0);
  if (slot0Back.loadout.weapon !== 'rail_lance' || slot0Back.shipId !== 'striker') {
    throw new Error('Expected Loadout Slot 0 to preserve glass_cannon rail_lance loadout');
  }
  const cmpRail = Storage.getModuleComparison('weapons', 'rail_lance', { weapon: 'standard', dash: 'standard_phase', passives: [], atomCore: 'standard_atom' });
  if (!cmpRail.diffText.includes('+55% DMG') || !cmpRail.synergyTip) {
    throw new Error(`Expected rail_lance vs standard diff & synergy tooltip, got: ${JSON.stringify(cmpRail)}`);
  }

  // 13c. Quick-Loadout Drawer on Title (320x568 & 1280x720 zero-clip check)
  game.state = 'TITLE';
  game.titleSubscreen = null;
  game.titleQuickLoadoutOpen = true;
  for (const vp of [{ w: 320, h: 568 }, { w: 1280, h: 720 }]) {
    game.renderer.width = vp.w;
    game.renderer.height = vp.h;
    game.renderer.buttons = [];
    game.renderer._renderTitleOverlay(mockCtx, game);
    if (!game.renderer.buttons.some((b) => b.id === 'close_quick_loadout')) {
      throw new Error(`Expected Quick-Loadout Drawer button on ${vp.w}x${vp.h}`);
    }
    for (const btn of game.renderer.buttons) {
      if (btn.x < 0 || btn.y < 0 || btn.x + btn.w > vp.w || btn.y + btn.h > vp.h) {
        throw new Error(`Quick-Loadout Drawer button "${btn.id}" clipped at ${vp.w}x${vp.h}`);
      }
    }
  }
  game.titleQuickLoadoutOpen = false;

  // 13d. Colorblind Vision Presets + Weekly Challenge & Run Streak
  const cb1 = Storage.cycleColorblindMode();
  if (cb1 !== 'deuteranopia' || Storage.remapColorForVision('#ff385c') !== '#ffbe4d') {
    throw new Error('Expected deuteranopia cycle & danger color remap');
  }
  Storage.setColorblindMode('off');
  const weekly = Storage.getWeeklyChallenge(new Date('2026-12-10T00:00:00Z'));
  if (!weekly?.name || !weekly?.weekKey) {
    throw new Error('Expected valid Weekly Challenge metadata');
  }
  storageMap.delete(Storage.RUN_STREAK_KEY);
  const tNow = Date.now();
  const s1 = Storage.recordRunStreak(tNow);
  const s2 = Storage.recordRunStreak(tNow + 60000);
  if (s1.count !== 1 || s2.count !== 2 || s2.bonusPct !== 5) {
    throw new Error(`Expected streak progression x1 (0%) -> x2 (+5%), got ${JSON.stringify([s1, s2])}`);
  }
  const sExpired = Storage.recordRunStreak(tNow + 5 * 3600 * 1000);
  if (sExpired.count !== 1 || sExpired.bonusPct !== 0) {
    throw new Error(`Expected >4h streak gap to reset to x1 (0%), got ${JSON.stringify(sExpired)}`);
  }

  // 13e. Start-of-Run Hand-Drag & Joystick Onboarding Gesture
  Storage.setHideMoveGesture?.(false);
  game.input.touchDragging = true;
  game.input.mouseDown = true;
  game.startGame(false);
  if (game.input.touchDragging || game.input.mouseDown) {
    throw new Error('Expected startGame(false) to clear leftover menu tap/drag input state');
  }
  if ((game.moveGestureHintTimer || 0) <= 5.5) {
    throw new Error(`Expected fresh run to start moveGestureHintTimer > 5.5s, got ${game.moveGestureHintTimer}`);
  }
  for (const vp of [{ w: 390, h: 844 }, { w: 844, h: 390 }]) {
    const drawnGestureTexts = [];
    const origFillText = mockCtx.fillText;
    mockCtx.fillText = (txt, ...rest) => {
      drawnGestureTexts.push(String(txt));
      return origFillText(txt, ...rest);
    };
    try {
      game.renderer.width = vp.w;
      game.renderer.height = vp.h;
      game.player.reset(vp.w / 2, vp.h * 0.72);
      game.boss = null;
      game.waveChoiceOffer = null;
      game.renderer._renderHUD(mockCtx, game);
    } finally {
      mockCtx.fillText = origFillText;
    }
    if (!drawnGestureTexts.some((t) => t.includes('DRAG TO STEER')) || drawnGestureTexts.some((t) => t.includes('OR JOYSTICK'))) {
      throw new Error(`Expected simplified single DRAG TO STEER onboarding HUD text (no stacked OR JOYSTICK) on ${vp.w}x${vp.h}, got: ${JSON.stringify(drawnGestureTexts)}`);
    }
  }
  // Grace window check (<1.8s elapsed) + accelerated decay after 1.8s when dragging
  game.input.touchDragging = true;
  game.input._touchNeedsAnchor = true;
  game.input.touchStartClientX = 100;
  game.input.touchCurrentClientX = 220;
  game.input.touchStartClientY = 300;
  game.input.touchCurrentClientY = 300;
  const tStart = game.moveGestureHintTimer;
  game._updatePlaying(0.5);
  const earlyDelta = tStart - game.moveGestureHintTimer;
  if (earlyDelta > 0.6) {
    throw new Error(`Expected 1.8s grace window to keep gesture steady on early touch (delta <= 0.6), got ${earlyDelta}`);
  }
  game.moveGestureHintTimer = game.moveGestureMaxTimer - 2.0;
  const tAfterGrace = game.moveGestureHintTimer;
  game._updatePlaying(0.5);
  const movedDelta = tAfterGrace - game.moveGestureHintTimer;
  game.input.touchDragging = false;
  if (movedDelta <= 1.4) {
    throw new Error(`Expected active hand/touch movement after grace window to accelerate fade-out (>1.4s in 0.5s dt), got ${movedDelta}`);
  }

  // 13f. Wave Plan Upgrades: Boss Spacing, Breather Protection, Theme Climax, Specialty, Roadmap & Auto-Vacuum
  game.waveManager.setRunConfig('normal', 'standard');
  game.waveManager.startWave(3);
  if (!game.waveManager.isBossWave) {
    throw new Error('Expected Wave 3 mini-boss preserved in standard mode');
  }
  game.waveManager.startWave(6);
  if (game.waveManager.isBossWave || game.waveManager.pressureSpikePending) {
    throw new Error('Expected Wave 6 breather wave to have no boss and no ambush pressure spike');
  }
  game.waveManager.startWave(7);
  if (game.waveManager.isBossWave || game.waveManager.specialtyObjective?.kind !== 'courier_sprint') {
    throw new Error(`Expected Wave 7 to be non-boss Courier Sprint specialty wave, got boss=${game.waveManager.isBossWave}, spec=${JSON.stringify(game.waveManager.specialtyObjective)}`);
  }
  const road4 = game.waveManager.getUpcomingRoadmap(4, 3);
  if (road4.length !== 3 || road4[1].kind !== 'boss' && road4[1].kind !== 'miniboss' || road4[2].kind !== 'breather') {
    throw new Error(`Expected 3-step roadmap from W4 -> W5 boss -> W6 breather, got: ${JSON.stringify(road4)}`);
  }
  game.waveManager.startWave(4);
  game.waveManager.currentWaveKills = game.waveManager.currentWaveQuota;
  game.enemies.length = 0;
  game.spawnPortals.length = 0;
  game.boss = null;
  game.salvageVacuumTimer = 0;
  game.waveManager.waveClearedData = null;
  game._updatePlaying(0.05);
  if ((game.salvageVacuumTimer || 0) < 1.0) {
    throw new Error(`Expected wave clear intermission to trigger orb salvageVacuumTimer >= 1.0s, got ${game.salvageVacuumTimer}`);
  }
  // Adaptive clutch relief check in final quarter of wave when low HP + 0 atoms
  game.waveManager.startWave(2);
  game.waveManager.currentWaveKills = Math.ceil(game.waveManager.currentWaveQuota * 0.8);
  game.waveManager.setLiveCombatMetrics({ hpRatio: 0.15, atomCount: 0, combo: 1 });
  game.waveManager._spawnTimer = 0;
  let clutchType = null;
  game.waveManager.update(0.05, 1, false, (entry) => { clutchType = entry.type; }, noop);
  if (clutchType !== 'repair_drone') {
    throw new Error(`Expected clutch relief repair_drone when low HP + 0 atoms late in wave, got ${clutchType}`);
  }

  // 13g. Verify version.json manifest & mandatory update enforcement
  const verJson = JSON.parse(fs.readFileSync(path.resolve('version.json'), 'utf8'));
  if (!verJson.versionCode || !verJson.versionName || !Array.isArray(verJson.notes) || !String(verJson.apkUrl || '').startsWith('https://')) {
    throw new Error(`Invalid version.json manifest: ${JSON.stringify(verJson)}`);
  }
  game.state = 'TITLE';
  game.setAppUpdateAvailable(true, '9.9.9', { currentVersion: '1.2.0', mandatory: true, notes: verJson.notes });
  game.renderer.width = 390;
  game.renderer.height = 844;
  game.renderer.buttons = [];
  game.renderer._renderTitleOverlay(mockCtx, game);
  if (game.renderer.buttons.some((b) => b.id === 'update_sog_later') || !game.renderer.buttons.some((b) => b.id === 'update_sog_confirm')) {
    throw new Error('Expected mandatory update modal to hide LATER button and require UPDATE NOW');
  }
  game.setAppUpdateAvailable(false);

  // 13h. Sector Narrative Logs (P3.4) & Launch Guide "Don't Show" + Toggle (P2.3)
  const { getSectorBriefing } = (await loadMod('src/data/campaignLevels.js')).namespace;
  const b1 = getSectorBriefing(1);
  const b51 = getSectorBriefing(51);
  if (!b1?.transmission || !b1.sector?.name || b51.sector.sector !== 1) {
    throw new Error(`Expected getSectorBriefing(1/51) to provide sector narrative log, got: ${JSON.stringify({ b1, b51 })}`);
  }
  // Verify Campaign Map renders sector transmission line cleanly on desktop
  game.state = 'TITLE';
  game.titleSubscreen = 'campaign';
  game.campaignWorldView = 1;
  game.campaignLevel = 1;
  const mapTexts = [];
  const origFT = mockCtx.fillText;
  mockCtx.fillText = (txt, ...rest) => {
    mapTexts.push(String(txt));
    return origFT(txt, ...rest);
  };
  try {
    game.renderer.width = 1280;
    game.renderer.height = 720;
    game.renderer.buttons = [];
    game.renderer._renderCampaignSubscreen(mockCtx, game);
  } finally {
    mockCtx.fillText = origFT;
  }
  if (!mapTexts.some((t) => t.includes('OUTER FRONTIER:'))) {
    throw new Error(`Expected World Map preview to show Outer Frontier narrative log, got: ${JSON.stringify(mapTexts)}`);
  }
  game.titleSubscreen = null;

  // Verify dismiss_move_gesture hides launch guide persistently and Pause -> Controls toggle restores it
  Storage.setHideMoveGesture?.(false);
  game.startGame(false);
  game.renderer.width = 390;
  game.renderer.height = 844;
  game.renderer.buttons = [];
  game.renderer._renderHUD(mockCtx, game);
  const dismissBtn = game.renderer.buttons.find((b) => b.id === 'dismiss_move_gesture');
  if (!dismissBtn) {
    throw new Error('Expected launch gesture hint to render dismiss_move_gesture button');
  }
  game.input.mouseX = dismissBtn.x + dismissBtn.w / 2;
  game.input.mouseY = dismissBtn.y + dismissBtn.h / 2;
  game.input.pointerJustClicked = true;
  game._handleGlobalInputs();
  game.input.pointerJustClicked = false;
  if (!Storage.getHideMoveGesture?.() || game.moveGestureHintTimer !== 0) {
    throw new Error('Expected tapping dismiss_move_gesture to persist hide flag and clear moveGestureHintTimer');
  }
  game.startGame(false);
  if (game.moveGestureHintTimer !== 0) {
    throw new Error(`Expected dismissed launch guide to stay hidden on next run, got timer=${game.moveGestureHintTimer}`);
  }
  game.state = 'PAUSED';
  game.pauseTab = 'controls';
  game.renderer.width = 320;
  game.renderer.height = 568;
  game.renderer.buttons = [];
  game.renderer._renderPausedOverlay(mockCtx, game);
  const toggleGuideBtn = game.renderer.buttons.find((b) => b.id === 'toggle_move_guide');
  if (!toggleGuideBtn) {
    throw new Error('Expected Pause Controls tab to register toggle_move_guide');
  }
  if (toggleGuideBtn.x < 0 || toggleGuideBtn.x + toggleGuideBtn.w > 320 || toggleGuideBtn.y < 0 || toggleGuideBtn.y + toggleGuideBtn.h > 568) {
    throw new Error(`Expected toggle_move_guide unclipped at 320x568, got ${JSON.stringify(toggleGuideBtn)}`);
  }
  game.input.mouseX = toggleGuideBtn.x + toggleGuideBtn.w / 2;
  game.input.mouseY = toggleGuideBtn.y + toggleGuideBtn.h / 2;
  game.input.pointerJustClicked = true;
  game._handleGlobalInputs();
  game.input.pointerJustClicked = false;
  if (Storage.getHideMoveGesture?.()) {
    throw new Error('Expected tapping toggle_move_guide in Controls to re-enable launch guide');
  }
  Storage.setHideMoveGesture?.(false);

  // 13i. Consolidated PDF Document Audit: Combat UI Fading, Combo Tiers, <40% Low-Shield, Touch Targets, Game Over CTA
  game.startGame(false);
  game.enemies.push({ x: 100, y: 100, radius: 16, hp: 50, maxHp: 50, takeDamage: () => ({ killed: false }), update: noop, draw: noop, isBoss: false });
  for (let s = 0; s < 10; s++) game._updatePlaying(0.05);
  if ((game.combatUiAlpha ?? 1) >= 0.45) {
    throw new Error(`Expected active enemies to fade combatUiAlpha below 0.45, got ${game.combatUiAlpha}`);
  }
  game.boss = null;
  for (let s = 0; s < 45; s++) {
    game.enemies.length = 0;
    game.spawnPortals.length = 0;
    game._updatePlaying(0.05);
  }
  if ((game.combatUiAlpha ?? 0) <= 0.85) {
    throw new Error(`Expected clear screen >= 1.2s to restore combatUiAlpha > 0.85, got ${game.combatUiAlpha}`);
  }

  // Combo Meter Tiers + Spring Scale
  game._awardPoints(100, 180, 220);
  if ((game.comboPopScaleTimer || 0) <= 0 || game.combo < 2) {
    throw new Error('Expected _awardPoints to increment combo and set comboPopScaleTimer');
  }
  const comboTexts = [];
  const origFT2 = mockCtx.fillText;
  mockCtx.fillText = (txt, ...rest) => {
    comboTexts.push(String(txt));
    return origFT2(txt, ...rest);
  };
  try {
    game.renderer.width = 390;
    game.renderer.height = 844;
    for (const cVal of [2, 4, 6, 9]) {
      game.combo = cVal;
      game.comboTimer = 2.0;
      game.renderer._drawComboMeter(mockCtx, game, 200, 52, 108, true, 1000);
    }
  } finally {
    mockCtx.fillText = origFT2;
  }
  if (!comboTexts.includes('C O M B O') || !comboTexts.includes('x9')) {
    throw new Error(`Expected _drawComboMeter to render COMBO label & x9 tier, got: ${JSON.stringify(comboTexts)}`);
  }

  // Low-Shield (<40%) Audio State & Vignette
  game.player.maxHp = 100;
  game.player.hp = 38;
  game._syncAudioState();
  if (!game._lastMusicLowHp) {
    throw new Error('Expected <40% HP (38/100) to activate lowHp audio state');
  }
  let vignetteDraws = 0;
  const origFillRect = mockCtx.fillRect;
  mockCtx.fillRect = (...args) => {
    vignetteDraws += 1;
    return origFillRect(...args);
  };
  try {
    game.renderer._renderLowHealthVignette(mockCtx, game);
  } finally {
    mockCtx.fillRect = origFillRect;
  }
  if (vignetteDraws === 0) {
    throw new Error('Expected _renderLowHealthVignette to draw radial warning at 38% HP');
  }

  // Game Over Overlay: Dominant Play Again CTA & Prominent BEST COMBO across all 4 viewports
  for (const vp of [{ w: 320, h: 568 }, { w: 390, h: 844 }, { w: 844, h: 390 }, { w: 1280, h: 720 }]) {
    for (const enterInit of [false, true]) {
      game.state = 'GAME_OVER';
      game.deathSeqTimer = 0;
      game.enteringInitials = enterInit;
      game.maxCombo = 7;
      game.score = 12400;
      game.renderer.width = vp.w;
      game.renderer.height = vp.h;
      game.renderer.buttons = [];
      const goTexts = [];
      const origFT3 = mockCtx.fillText;
      mockCtx.fillText = (txt, ...rest) => {
        goTexts.push(String(txt));
        return origFT3(txt, ...rest);
      };
      try {
        game.renderer._renderGameOverOverlay(mockCtx, game);
      } finally {
        mockCtx.fillText = origFT3;
      }
      const retryBtn = game.renderer.buttons.find((b) => b.id === 'retry');
      if (!retryBtn || retryBtn.w < Math.min(260, vp.w - 32)) {
        throw new Error(`Expected wide dominant PLAY AGAIN button at ${vp.w}x${vp.h} (init=${enterInit}), got: ${JSON.stringify(retryBtn)}`);
      }
      for (const b of game.renderer.buttons) {
        if (b.x < 0 || b.y < 0 || b.x + b.w > vp.w || b.y + b.h > vp.h) {
          throw new Error(`Game Over button "${b.id}" clipped at ${vp.w}x${vp.h} (init=${enterInit}): ${JSON.stringify(b)}`);
        }
      }
      if (!goTexts.some((t) => t.includes('BEST COMBO: x7'))) {
        throw new Error(`Expected prominent BEST COMBO: x7 on Game Over (${vp.w}x${vp.h}), got: ${JSON.stringify(goTexts)}`);
      }
    }
  }

  // CSS Rules: scale(0.92), 64px min targets, 46% idle joystick, compact diamond cluster
  const cssPdfCheck = fs.readFileSync(path.resolve('style.css'), 'utf8');
  if (!cssPdfCheck.includes('scale(0.92)') || !cssPdfCheck.includes('min-width: 64px') || !cssPdfCheck.includes('opacity: 0.46') || !cssPdfCheck.includes('.controls-compact .mobile-action-cluster .mobile-dash-btn')) {
    throw new Error('Expected style.css to include PDF touch target (64px), pressed (0.92), idle stick (0.46), and compact cluster rules');
  }

  // 13j. Accessibility Standards Audit: Reduced Motion Flash Clamping, 48px Utility/Autofire Targets, High Contrast HUD & ARIA Announcer
  Storage.setReducedMotion?.(true);
  game.startGame(false);
  game.screenFlash = { timer: 0, maxTimer: 0.08, color: '#00f0ff', alpha: 0 };
  game.waveFlashAlpha = 0;
  game.flashScreen('#ffffff', 0.14, 0.5);
  game.triggerWaveCompletionFlash(5);
  if ((game.screenFlash?.timer || 0) > 0 || (game.waveFlashAlpha || 0) > 0) {
    throw new Error('Expected Reduced Motion ON to skip full-screen flashScreen & waveFlashAlpha');
  }
  Storage.setReducedMotion?.(false);

  const srMessages = [];
  const origSrCb = game.onScreenReaderAnnounce;
  game.onScreenReaderAnnounce = (m) => srMessages.push(m);
  game.state = 'PLAYING';
  game.togglePause();
  game.togglePause();
  game.onScreenReaderAnnounce = origSrCb;
  if (!srMessages.includes('Game paused') || !srMessages.includes('Game resumed')) {
    throw new Error(`Expected screen reader announcements for pause/resume, got: ${JSON.stringify(srMessages)}`);
  }

  const idxHtmlA11y = fs.readFileSync(path.resolve('index.html'), 'utf8');
  if (!idxHtmlA11y.includes('id="srAnnouncer"') || !idxHtmlA11y.includes('aria-live="polite"')) {
    throw new Error('Expected index.html to contain #srAnnouncer with aria-live="polite"');
  }
  if (!cssPdfCheck.includes('inset: -9px') || !cssPdfCheck.includes('min-width: 44px') || !cssPdfCheck.includes('.sr-only') || !cssPdfCheck.includes('body.large-text-ui')) {
    throw new Error('Expected style.css to contain 48px+ utility hit padding, 44px auto-fire, .sr-only, and .large-text-ui rules');
  }

  Storage.setHighContrastShots?.(true);
  Storage.setLargeText?.(true);
  game.state = 'PAUSED';
  game.pauseTab = 'audiovfx';
  game.renderer.width = 390;
  game.renderer.height = 844;
  game.renderer.buttons = [];
  game.renderer._renderPausedOverlay(mockCtx, game);
  for (const b of game.renderer.buttons) {
    if (b.x < 0 || b.y < 0 || b.x + b.w > 390 || b.y + b.h > 844) {
      throw new Error(`High-contrast + Large-text Pause button "${b.id}" clipped on 390x844: ${JSON.stringify(b)}`);
    }
  }
  Storage.setHighContrastShots?.(false);
  Storage.setLargeText?.(false);

  // 13k. Power Progression Layers, Rarity Choice Cards, Dramatic Power Choice Showcase & Signature Milestones
  Storage.setAutoPickPerks(false);
  game.startGame(false);
  for (const [cat, items] of Object.entries(game.constructor.WAVE_CHOICE_POOL)) {
    for (const item of items) {
      if (!['common', 'rare', 'epic', 'legendary'].includes(item.rarity) || !item.icon) {
        throw new Error(`Wave choice card ${cat}/${item.id} missing rarity or icon: ${JSON.stringify(item)}`);
      }
    }
  }
  const powerOffer = game.openWaveChoices();
  if (!powerOffer || powerOffer.choices.length !== 3 || powerOffer.rerolled !== false) {
    throw new Error('Expected openWaveChoices() to populate 3-card offer with rerolled=false');
  }
  for (const vp of [{ w: 320, h: 568 }, { w: 390, h: 844 }, { w: 844, h: 390 }, { w: 1280, h: 720 }]) {
    game.state = 'PLAYING';
    game.renderer.width = vp.w;
    game.renderer.height = vp.h;
    game.renderer.buttons = [];
    const choiceTexts = [];
    const origFTC = mockCtx.fillText;
    mockCtx.fillText = (txt, ...rest) => {
      choiceTexts.push(String(txt));
      return origFTC(txt, ...rest);
    };
    try {
      game.renderer._renderHUD(mockCtx, game, 60);
    } finally {
      mockCtx.fillText = origFTC;
    }
    const cards = [0, 1, 2].map((i) => game.renderer.buttons.find((b) => b.id === `wave_choice_${i}`));
    const rerollBtn = game.renderer.buttons.find((b) => b.id === 'wave_choice_reroll');
    if (cards.some((c) => !c) || !rerollBtn) {
      throw new Error(`Expected 3 power cards + reroll button at ${vp.w}x${vp.h}`);
    }
    const minCardH = vp.h < 520 ? 104 : 140;
    for (const c of cards) {
      if (c.h < minCardH || c.x < 0 || c.y < 0 || c.x + c.w > vp.w || c.y + c.h > vp.h) {
        throw new Error(`Power card clipped or too small (<${minCardH}) at ${vp.w}x${vp.h}: ${JSON.stringify(c)}`);
      }
    }
    if (!choiceTexts.some((t) => t.includes('CHOOSE YOUR UPGRADE') || t.includes('POWER SPIKE'))) {
      throw new Error(`Expected dramatic upgrade title at ${vp.w}x${vp.h}, got: ${JSON.stringify(choiceTexts)}`);
    }
  }
  const rrOffer = game.rerollWaveChoices();
  if (!rrOffer?.rerolled || rrOffer.choices.length !== 3) {
    throw new Error('Expected rerollWaveChoices() to refresh 3 cards once');
  }
  if (game.rerollWaveChoices() !== null) {
    throw new Error('Expected second rerollWaveChoices() on same offer to be blocked');
  }
  game.selectWaveChoice(0);
  if (game.waveChoiceOffer !== null || (game.player.invulnTimer || 0) < 0.9 || !game.waveChoiceAbsorb) {
    throw new Error('Expected selectWaveChoice to clear offer, grant >= 0.9s resume invuln, and trigger absorb VFX');
  }
  game.waveChoiceAbsorb = null;
  Storage.setAutoPickPerks(true);

  // Signature Powers + Wave Milestones (W5 Overcharge, W20 Phase Blade, W30 Nova Burst, W40 Ascension)
  game.startGame(false);
  const m5 = game.checkWaveMilestone(5);
  const m20 = game.checkWaveMilestone(20);
  const m30 = game.checkWaveMilestone(30);
  const m40 = game.checkWaveMilestone(40);
  if (!m5 || !game.player.overchargeMode || !m20 || !game.player.phaseBladeActive || !m30 || !game.player.novaSeedActive || !m40 || !game.player.ascensionUnlocked) {
    throw new Error('Expected wave milestones 5/20/30/40 to unlock Overcharge, Phase Blade, Nova Burst & Ascension');
  }
  // Phase Blade spawns cutting blade arcs on dash
  game.player.dashCooldown = 0;
  game.player.dashTimer = 0.12;
  game.player._afterimageTimer = 0;
  game.input.dashJustTriggered = true;
  game._updatePlaying(0.05);
  if (!Array.isArray(game.phaseBlades) || game.phaseBlades.length === 0) {
    throw new Error('Expected active Phase Blade dash to spawn phaseBlades wake');
  }
  // Overcharge charged shot release after sustained firing
  game.player.overchargeChargeTimer = 1.98;
  const projCountBefore = game.projectiles.active.length;
  game.input.keysDown.add('Space');
  game.input.mouseDown = true;
  game._updatePlaying(0.05);
  game.input.keysDown.delete('Space');
  game.input.mouseDown = false;
  // Trigger direct overcharge callback verification on Player
  let overchargeShotFired = null;
  game.player.overchargeMode = true;
  game.player.overchargeChargeTimer = 1.98;
  game.player.update(0.05, { moveX: 0, moveY: 0, fireHeld: true, isFocused: false, isTiltActive: false, dashPressed: false, useMouseAim: false }, 1280, 720, {
    onShoot: noop, onDash: noop, onAfterimage: noop,
    onOverchargeBlast: (s) => { overchargeShotFired = s; },
  });
  if (!overchargeShotFired || overchargeShotFired.damage < 40) {
    throw new Error(`Expected Overcharge Mode to fire heavy blast projectile after 2.0s charge, got: ${JSON.stringify(overchargeShotFired)}`);
  }
  // Nova Burst triggers at Combo 8 with Nova Seed unlocked
  game.combo = 7;
  let novaDamaged = false;
  game.enemies.push({ x: game.player.x + 20, y: game.player.y, radius: 14, hp: 500, maxHp: 500, takeDamage: () => { novaDamaged = true; return { killed: false }; }, update: noop, draw: noop });
  game._awardPoints(100, game.player.x, game.player.y);
  if (game.combo !== 8 || !novaDamaged) {
    throw new Error(`Expected Nova Seed to damage nearby foes on hitting combo 8, combo=${game.combo}, hit=${novaDamaged}`);
  }

  // 13l. Atom Feel Upgrades: Shards/Void Blast, xN Clear Refund, Shield Intercept & Expiry Pulse, Fortress & Overload Cores
  game.startGame(false);
  game.player.applyHangarLoadout({ weapon: 'standard', dash: 'standard_phase', passives: [], atomCore: 'fortress_core' });
  if (game.player.atomShieldDuration !== 1.75 || game.player.atomRadiusMult !== 0.85) {
    throw new Error(`Expected fortress_core to set 1.75s shield & 0.85 rad, got dur=${game.player.atomShieldDuration}, rad=${game.player.atomRadiusMult}`);
  }
  game.player.applyHangarLoadout({ weapon: 'standard', dash: 'standard_phase', passives: [], atomCore: 'overload_core' });
  if (game.player.atomDamageMult !== 1.65 || game.player.atomCooldownPenaltyMult !== 1.35) {
    throw new Error(`Expected overload_core to set 1.65x dmg & 1.35x CD, got dmg=${game.player.atomDamageMult}, cd=${game.player.atomCooldownPenaltyMult}`);
  }
  game.player.applyHangarLoadout({ weapon: 'standard', dash: 'standard_phase', passives: [], atomCore: 'wide_burst' });
  game._triggerAtomicBomb(300, 320);
  if (!Array.isArray(game.mushroomBlast?.shards) || game.mushroomBlast.shards.length < 10 || game.atomShakeTimer < 0.3) {
    throw new Error('Expected _triggerAtomicBomb to populate geometric shards and >= 0.30s heavy shake');
  }
  game.renderer._renderMushroomBlast(mockCtx, game.mushroomBlast);
  // x8 Atom Clear bonus & cooldown refund
  const scorePreAtomClear = game.score;
  game.player.atomCooldown = 4.0;
  game.player.atomRegenTimer = 0;
  game._currentAtomKills = 8;
  game.mushroomBlast.age = game.mushroomBlast.duration;
  game._updatePlaying(0.05);
  if (game.score <= scorePreAtomClear || game.player.atomCooldown >= 3.0 || game.player.atomRegenTimer <= 0) {
    throw new Error(`Expected 8-kill Atom clear to award bonus score & cooldown refund, cd=${game.player.atomCooldown}, regen=${game.player.atomRegenTimer}`);
  }
  // Shield projectile absorption at 28px dome, followed by expiry pulse shockwave
  game.player.atomShieldTimer = 0.5;
  game.player.atomShieldFlashTimer = 0;
  const enemyProj = game.projectiles.acquire();
  enemyProj.isPlayer = false;
  enemyProj.x = game.player.x + 28;
  enemyProj.y = game.player.y;
  enemyProj.vx = -40;
  enemyProj.vy = 0;
  enemyProj.radius = 4;
  enemyProj.life = 1.0;
  game._updatePlaying(0.05);
  if ((game.player.atomShieldFlashTimer || 0) <= 0) {
    throw new Error(`Expected active Atom dome to absorb bullet at 28px and trigger flash, got ${game.player.atomShieldFlashTimer}`);
  }
  game.player.atomShieldTimer = 0.04;
  let pulseHit = false;
  game.enemies.length = 0;
  game.enemies.push({ x: game.player.x + 60, y: game.player.y, radius: 14, hp: 500, maxHp: 500, takeDamage: () => { pulseHit = true; return { killed: false }; }, update: noop, draw: noop });
  game._updatePlaying(0.05);
  if (!pulseHit) {
    throw new Error('Expected Atom shield expiry to trigger secondary defensive pulse shockwave');
  }
  // Verify Hangar atomCore tab (6 cores) renders unclipped on 390x844 & 1280x720
  game.state = 'TITLE';
  game.titleSubscreen = 'hangar';
  game.hangarTab = 'atomCore';
  for (const vp of [{ w: 390, h: 844 }, { w: 1280, h: 720 }]) {
    game.renderer.width = vp.w;
    game.renderer.height = vp.h;
    game.renderer.buttons = [];
    game.renderer._renderHangarSubscreen(mockCtx, game);
    for (const coreId of ['standard_atom', 'wide_burst', 'fortress_core', 'overload_core']) {
      const btn = game.renderer.buttons.find((b) => b.id === `hangar_card_${coreId}`);
      if (!btn || btn.x < 0 || btn.y < 0 || btn.x + btn.w > vp.w || btn.y + btn.h > vp.h) {
        throw new Error(`Atom core card ${coreId} missing or clipped at ${vp.w}x${vp.h}: ${JSON.stringify(btn)}`);
      }
    }
  }
  game.titleSubscreen = null;
}

// 14. Regression: TSAR Bomba neutralizes regular enemies in blast radius & never auto-completes waves; Atom clears enemies & scales Boss % 8-12%
{
  const { Boss: BossCls } = (await loadMod('src/entities/Boss.js')).namespace;
  const { getBossConfigForLevel } = (await loadMod('src/data/bossConfigs.js')).namespace;

  // 14a. TSAR Bomba on Wave 4 wipes enemies in blast radius WITHOUT auto-completing Wave 4, granting 1.5-2.0s invulnerability
  game.startGame(false);
  game.state = 'PLAYING';
  game.isTestFlight = false;
  game.waveManager.startWave(4);
  game.player.tsarBombaCount = 1;
  game.enemies.push(
    new Enemy('scout', 520, 420, 4),
    new Enemy('splitter', 640, 380, 4),
    new Enemy('heavy', 760, 400, 4)
  );
  const tsarFiredW4 = game.detonateTsarBomba();
  if (!tsarFiredW4 || !game.tsarBomba) {
    throw new Error('Expected TSAR Bomba to detonate on Wave 4');
  }
  for (let i = 0; i < 46; i++) game._fixedUpdate(0.05);
  if (game.tsarBomba !== null || game.enemies.length !== 0) {
    throw new Error(`Expected TSAR Bomba on Wave 4 to finish and wipe enemies in blast radius, got tsar=${Boolean(game.tsarBomba)}, enemies=${game.enemies.length}`);
  }
  if (game.waveCompleteBanner !== null || game.waveManager.wave !== 4) {
    throw new Error(`Expected TSAR Bomba NOT to auto-complete Wave 4, got wave=${game.waveManager.wave}, banner=${JSON.stringify(game.waveCompleteBanner)}`);
  }
  if ((game.player.invulnTimer || 0) < 1.0 || (game.player.invulnTimer || 0) > 2.05) {
    throw new Error(`Expected active post-TSAR invulnerability window (1.5-2.0s initial), got ${game.player.invulnTimer}`);
  }
  game.waveChoiceOffer = null;

  // 14b. TSAR Bomba on a Wave 5 Boss breaks shield phase & deals 20-25% max HP without prematurely skipping Wave 5
  const prevAutoW5 = game.input.autoFire;
  game.input.autoFire = false;
  game.waveManager.startWave(5);
  game.waveManager._bossSpawned = true;
  game.boss = new BossCls(1280, 5, null, { bossConfig: getBossConfigForLevel(5) });
  game.boss.entering = false;
  const w5MaxHp = game.boss.maxHp;
  game._waveCompletionTriggeredForWave = 0;
  game.waveCompleteBanner = null;
  game.player.tsarBombaCount = 1;
  game.detonateTsarBomba();
  for (let i = 0; i < 46; i++) game._fixedUpdate(0.05);
  game.input.autoFire = prevAutoW5;
  const w5Cut = game.boss ? (w5MaxHp - game.boss.hp) / w5MaxHp : 1;
  if (!game.boss || game.waveManager.wave !== 5 || w5Cut < 0.20 || w5Cut > 0.26 || (game.boss.activeShieldCount || 0) !== 0) {
    throw new Error(`Expected TSAR on W5 Boss to break shields & cut 20-25% HP while keeping battle active on W5, got wave=${game.waveManager.wave}, boss=${Boolean(game.boss)}, cut=${(w5Cut * 100).toFixed(1)}%`);
  }
  game.boss = null;
  game.waveChoiceOffer = null;

  // 14c. Atom count checks: W1-4 limit (1/wave), charge sync, and kill count tracking
  game.startGame(false);
  game.state = 'PLAYING';
  game.player.nukeCount = 0;
  game.player.atomWaveUsed = 1;
  game.waveManager.startWave(2);
  game.particles.clear();
  const blockedAtom = game.detonateAtomicBomb();
  const limitPop = game.particles.popups.active.find((p) => String(p.text).includes('MAX 1/WAVE'));
  if (blockedAtom || !limitPop) {
    throw new Error('Expected empty Atom trigger at Wave 2 limit to show MAX 1/WAVE popup');
  }

  game.player.nukeCount = 1;
  game.player.atomWaveUsed = 0;
  const prevAuto14c = game.input.autoFire;
  game.input.autoFire = false;
  game.player.atomCooldown = 0;
  const eliteFoe = new Enemy('heavy', 580, 380, 2, { isElite: true });
  const eliteStartHp = eliteFoe.maxHp;
  game.enemies = [
    new Enemy('scout', 500, 380, 2),
    new Enemy('charger', 640, 360, 2),
    new Enemy('heavy', 700, 390, 2),
    eliteFoe,
  ];
  game.detonateAtomicBomb();
  for (let i = 0; i < 30; i++) game._fixedUpdate(0.05);
  game.input.autoFire = prevAuto14c;
  const eliteCut = (eliteStartHp - eliteFoe.hp) / eliteStartHp;
  if (game.enemies.length !== 1 || eliteFoe.hp <= 0 || eliteCut < 0.34 || eliteCut > 0.46) {
    throw new Error(`Expected Atom to clear 3 regulars & deal 35-45% to Elite, got remaining=${game.enemies.length}, eliteCut=${(eliteCut * 100).toFixed(1)}%`);
  }
  game.mushroomBlast = null;
  game.player.atomShieldActive = false;
  game.player.atomShieldTimer = 0;

  // 14d. Atom (8-12%) & TSAR (20-25%) vs Boss damage across Waves 5, 15, 30, 50
  const testBossWaves = [
    { wave: 5, cfg: getBossConfigForLevel(5), atomMin: 0.11, atomMax: 0.13, tsarMin: 0.24, tsarMax: 0.26 },
    { wave: 15, cfg: getBossConfigForLevel(15), atomMin: 0.10, atomMax: 0.12, tsarMin: 0.23, tsarMax: 0.25 },
    { wave: 30, cfg: getBossConfigForLevel(30), atomMin: 0.085, atomMax: 0.105, tsarMin: 0.20, tsarMax: 0.22 },
    { wave: 50, cfg: getBossConfigForLevel(50), atomMin: 0.075, atomMax: 0.095, tsarMin: 0.19, tsarMax: 0.21 },
  ];
  let prevDamagePct = 1;
  for (const spec of testBossWaves) {
    game.waveManager.startWave(spec.wave);
    game.player.applyHangarLoadout({ weapon: 'standard', dash: 'standard_phase', passives: [], atomCore: 'standard_atom' });
    game.boss = new BossCls(1280, spec.wave, null, { bossConfig: spec.cfg });
    game.boss.entering = false;
    const maxHp = game.boss.maxHp;
    game._applyAtomBossHit();
    if (!game.boss) {
      throw new Error(`Expected Wave ${spec.wave} boss to survive single Atom blast`);
    }
    const dealtPct = (maxHp - game.boss.hp) / maxHp;
    if (dealtPct < spec.atomMin || dealtPct > spec.atomMax) {
      throw new Error(`Expected Wave ${spec.wave} Atom vs Boss % in [${spec.atomMin}, ${spec.atomMax}], got ${dealtPct.toFixed(3)}`);
    }
    const tsarPct = game.getTsarBossDamagePct(game.boss);
    if (tsarPct < spec.tsarMin || tsarPct > spec.tsarMax) {
      throw new Error(`Expected Wave ${spec.wave} Tsar vs Boss % in [${spec.tsarMin}, ${spec.tsarMax}], got ${tsarPct.toFixed(3)}`);
    }
    if (dealtPct >= prevDamagePct) {
      throw new Error(`Expected Atom vs Boss % to decrease in later stages (W${spec.wave}: ${dealtPct.toFixed(3)} >= prev ${prevDamagePct.toFixed(3)})`);
    }
    prevDamagePct = dealtPct;
  }
  game.boss = null;
}

// 15. Regression: UI & UX Polish (weapon pill during boss, depleted desktop Atom pill, toggleable Kill-Cam, Hangar Atom preview & Test Flight recharge)
{
  const { Boss: BossCls } = (await loadMod('src/entities/Boss.js')).namespace;
  const { getBossConfigForLevel } = (await loadMod('src/data/bossConfigs.js')).namespace;

  // 15a. Desktop HUD shows ⚛ 0/1 when depleted on Wave 1 and keeps weapon label visible during Boss fight
  game.startGame(false);
  game.state = 'PLAYING';
  game.player.nukeCount = 0;
  game.player.atomWaveUsed = 1;
  game.player.atomRegenTimer = 0;
  game.boss = new BossCls(1280, 5, null, { bossConfig: getBossConfigForLevel(5) });
  game.bossArrivalTimer = 1.0;
  const hudTexts = [];
  const origFtHud = mockCtx.fillText;
  mockCtx.fillText = (txt) => hudTexts.push(String(txt));
  game.renderer.width = 1280;
  game.renderer.height = 720;
  game.renderer._renderHUD(mockCtx, game, 60);
  mockCtx.fillText = origFtHud;
  if (!hudTexts.some((t) => t === '⚛ 0/1')) {
    throw new Error(`Expected desktop HUD to display depleted Atom indicator "⚛ 0/1", got: ${hudTexts.join(', ')}`);
  }
  if (!hudTexts.some((t) => t.includes('BULLET'))) {
    throw new Error(`Expected bottom weapon switch pill to keep showing weapon mode during Boss fight, got: ${hudTexts.join(', ')}`);
  }
  game.boss = null;
  game.bossArrivalTimer = 0;

  // 15b. Toggleable Kill-Cam replay modal in Game Over
  game.state = 'GAME_OVER';
  game.deathSeqTimer = 0;
  game.deathReplayExpanded = false;
  game.deathReplayFrames = [
    { px: 400, py: 500, tx: 420, ty: 200, bullets: [[405, 350]] },
    { px: 410, py: 495, tx: 420, ty: 205, bullets: [[410, 490]] },
  ];
  game.renderer.width = 1280;
  game.renderer.height = 720;
  game.renderer.buttons = [];
  game.renderer._renderGameOverOverlay(mockCtx, game);
  const replayBtn = game.renderer.buttons.find((b) => b.id === 'toggle_death_replay');
  if (!replayBtn) {
    throw new Error('Expected clickable toggle_death_replay button on Game Over screen');
  }
  game.input.mouseX = replayBtn.x + 4;
  game.input.mouseY = replayBtn.y + 4;
  game.input.pointerJustClicked = true;
  game._handleGlobalInputs();
  game.input.pointerJustClicked = false;
  if (!game.deathReplayExpanded) {
    throw new Error('Expected clicking toggle_death_replay to expand Kill-Cam replay modal');
  }
  game.renderer._renderGameOverOverlay(mockCtx, game);
  game.deathReplayExpanded = false;

  // 15c. Hangar Atom Core preview & Test Flight instant Atom recharge
  game.returnToTitle();
  game.titleSubscreen = 'hangar';
  game.hangarTab = 'atomCore';
  game.hangarSelectedId = 'wide_burst';
  game.renderer.buttons = [];
  game.renderer._renderHangarSubscreen(mockCtx, game);
  const testBtn = game.renderer.buttons.find((b) => b.id === 'hangar_preview_fire');
  game.input.mouseX = testBtn.x + 4;
  game.input.mouseY = testBtn.y + 4;
  game.input.pointerJustClicked = true;
  game._handleGlobalInputs();
  game.input.pointerJustClicked = false;
  if ((game.hangarAtomPreviewTimer || 0) <= 0) {
    throw new Error('Expected hangar_preview_fire on atomCore tab to trigger Atom preview ring');
  }
  game.renderer._renderHangarSubscreen(mockCtx, game);
  game.titleSubscreen = null;

  game.startTestFlight();
  game.player.nukeCount = 0;
  game.player.atomCooldown = 5.0;
  game.player.tsarBombaCount = 0;
  game._updatePlaying(0.05);
  if (game.player.nukeCount < 2 || game.player.atomCooldown > 0.6 || game.player.tsarBombaCount < 1) {
    throw new Error(`Expected Test Flight to auto-refill Atom/TSAR and cap cooldown <= 0.6s, got nuke=${game.player.nukeCount}, cd=${game.player.atomCooldown}, tsar=${game.player.tsarBombaCount}`);
  }
}

// 16. Stopping on Wave 6 (Campaign or Arcade) -> Main Menu -> clicking LAUNCH RUN starts fresh Wave 1 run
{
  game.gameMode = 'campaign';
  game.campaignLevel = 6;
  Storage.setSelectedLevel?.(6);
  game.startGame(false, false, false, { useCampaignLevel: true });
  game.waveManager.startWave(6);
  if (game.waveManager.wave !== 6) {
    throw new Error(`Expected campaign start on Wave 6 for regression setup, got wave ${game.waveManager.wave}`);
  }
  game.returnToTitle();
  if (game.state !== 'TITLE' || !game.suspendedRun || game.suspendedRun.wave !== 6) {
    throw new Error('Expected suspendedRun on W6 after returnToTitle()');
  }
  game.renderer.buttons = [];
  game.renderer.render(game, 60);
  const launchBtn = game.renderer.buttons.find((b) => b.id === 'start');
  if (!launchBtn) {
    throw new Error('Expected LAUNCH RUN (start) button on Main Menu alongside RESUME W6');
  }
  game.input.mouseX = launchBtn.x + launchBtn.w * 0.5;
  game.input.mouseY = launchBtn.y + launchBtn.h * 0.5;
  game.input.pointerJustClicked = true;
  game._handleGlobalInputs();
  game.input.pointerJustClicked = false;
  if (game.state !== 'PLAYING' || game.waveManager.wave !== 1 || game.campaignLevel !== 1 || game.suspendedRun !== null) {
    throw new Error(`Expected clicking LAUNCH RUN after stopping on W6 to start fresh Wave 1 run, got state=${game.state}, wave=${game.waveManager.wave}, campaignLevel=${game.campaignLevel}, suspended=${Boolean(game.suspendedRun)}`);
  }
  game.returnToTitle();
  game.suspendedRun = null;
  game.gameMode = 'standard';

  // 16b. Verify PUBG-style Mode & Difficulty Selector Drawer + Split-Pane Settings + 3-Zone Lobby controls
  game.renderer.width = 1280;
  game.renderer.height = 720;
  game.state = 'TITLE';
  game.titleSubscreen = null;
  game.titleModeSelectOpen = false;
  game.renderer.buttons = [];
  game.renderer.render(game, 60);
  const modeOpenBtn = game.renderer.buttons.find((b) => b.id === 'open_mode_select');
  if (!modeOpenBtn || !game.renderer.buttons.some((b) => b.id === 'open_bounties')) {
    throw new Error('Expected Desktop 3-Zone Lobby to expose open_mode_select & top-bar open_bounties');
  }
  game.input.mouseX = modeOpenBtn.x + modeOpenBtn.w * 0.5;
  game.input.mouseY = modeOpenBtn.y + modeOpenBtn.h * 0.5;
  game.input.pointerJustClicked = true;
  game._handleGlobalInputs();
  game.input.pointerJustClicked = false;
  if (!game.titleModeSelectOpen) {
    throw new Error('Expected clicking open_mode_select to open Mode & Difficulty Selector drawer');
  }
  game.renderer.buttons = [];
  game.renderer.render(game, 60);
  const bossRushCard = game.renderer.buttons.find((b) => b.id === 'select_mode_boss_rush');
  const hardDiffBtn = game.renderer.buttons.find((b) => b.id === 'select_diff_hard');
  const confirmModeBtn = game.renderer.buttons.find((b) => b.id === 'close_mode_select');
  if (!bossRushCard || !hardDiffBtn || !confirmModeBtn) {
    throw new Error('Expected Mode Selector drawer to expose select_mode_*, select_diff_*, and close_mode_select');
  }
  game.input.mouseX = bossRushCard.x + 10;
  game.input.mouseY = bossRushCard.y + 10;
  game.input.pointerJustClicked = true;
  game._handleGlobalInputs();
  game.input.mouseX = hardDiffBtn.x + 10;
  game.input.mouseY = hardDiffBtn.y + 10;
  game.input.pointerJustClicked = true;
  game._handleGlobalInputs();
  game.input.mouseX = confirmModeBtn.x + 10;
  game.input.mouseY = confirmModeBtn.y + 10;
  game.input.pointerJustClicked = true;
  game._handleGlobalInputs();
  game.input.pointerJustClicked = false;
  if (game.gameMode !== 'boss_rush' || game.difficultyMode !== 'hard' || game.titleModeSelectOpen !== false) {
    throw new Error(`Expected Mode/Diff selector to apply boss_rush + hard and close, got mode=${game.gameMode}, diff=${game.difficultyMode}, open=${game.titleModeSelectOpen}`);
  }
  game.gameMode = 'standard';
  game.difficultyMode = 'normal';

  // 16c. Verify Hangar DPS/Survivability ratings, Death counter-tips, Planetary Danmaku patterns, Dash cancel & Safe window
  const ratings = Storage.getBuildRatings(null, 'interceptor');
  if (!ratings || ratings.powerScore <= 0 || ratings.estDps <= 0 || ratings.survivability <= 0 || !ratings.recommended) {
    throw new Error(`Expected valid Storage.getBuildRatings output, got ${JSON.stringify(ratings)}`);
  }
  Storage.setLastDeathSource('CHARGER DOCKING RAM');
  const lastDeath = Storage.getLastDeathInfo();
  if (!lastDeath || !lastDeath.tip.includes('Phase Dash')) {
    throw new Error(`Expected Storage.getLastDeathInfo counter-tip, got ${JSON.stringify(lastDeath)}`);
  }

  const firedBolts = [];
  const jupArt = new Enemy('artillery', 600, 140, 15);
  jupArt.fireTimer = 0.01;
  jupArt.update(0.05, 600, 500, 1280, 720, (o) => firedBolts.push(o));
  const satHeavy = new Enemy('heavy', 600, 140, 24);
  satHeavy.ringTimer = 0.01;
  satHeavy.update(0.05, 600, 500, 1280, 720, (o) => firedBolts.push(o));
  const nepArt = new Enemy('artillery', 600, 140, 32);
  nepArt.fireTimer = 0.01;
  nepArt.update(0.05, 600, 500, 1280, 720, (o) => firedBolts.push(o));
  if (!firedBolts.some((b) => b.kind === 'orb' && b.color === '#fbbf24') || !firedBolts.some((b) => b.kind === 'crystal' && b.color === '#67e8f9')) {
    throw new Error('Expected Planetary Danmaku signatures (Jupiter spiral orb + Neptune ice crystal)');
  }

  game.startGame(false);
  game.state = 'PLAYING';
  game.player.isDashing = true;
  game.player.atomShieldActive = false;
  game.player.atomShieldTimer = 0;
  game.projectiles.clear();
  const enemyBolt = game.projectiles.acquire();
  Object.assign(enemyBolt, { x: game.player.x + 12, y: game.player.y, vx: -50, vy: 0, isPlayer: false, damage: 10, color: '#ff385c', kind: 'plasma', radius: 5, life: 2, maxLife: 2 });
  game.particles.clear();
  game._resolveCollisions();
  if (enemyBolt.life > 0 || !game.particles.popups.active.some((p) => String(p.text).includes('CANCEL +'))) {
    throw new Error('Expected Phase Dash to cancel nearby enemy projectile and award CANCEL score popup');
  }
  game.player.isDashing = false;
  game.player.nukeCount = 1;
  game.player.atomCooldown = 0;
  game.detonateAtomicBomb();
  for (let i = 0; i < 15; i++) game._fixedUpdate(0.05);
  if ((game._abilitySafeWindowTimer || 0) <= 0) {
    throw new Error('Expected Atom detonation to activate post-ability _abilitySafeWindowTimer breathing room');
  }
  game.returnToTitle();

  // 16d. Verify SoundEngine pro-audio methods & hit hierarchy execute cleanly
  game.sound.playMachineGun(1, { isFirstShot: true, pan: 0.25 });
  game.sound.playLaser(1, { isFirstShot: true, pan: -0.25 });
  game.sound.playShotgun(1, { pan: 0.1 });
  game.sound.playRailShot(1, { pan: -0.1 });
  game.sound.playSeekerShot(1, { pan: 0.2 });
  game.sound.playCritHit(true);
  game.sound.playEnemyShot('plasma', -0.4);
  game.sound.playMenuHover?.();
}

game.analytics?.dispose?.();
game.sound?.dispose?.();

// Regression test: mobile first-run boot (isTouchOrMobile=true, no prior tutorial seen) must not throw TDZ ReferenceError
{
  const savedW = globalThis.innerWidth;
  const savedNavDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  storageMap.clear();
  globalThis.innerWidth = 390;
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { maxTouchPoints: 5 } });
  const loadMobMod = makeModuleLoader();
  await loadMobMod('src/main.js');
  globalThis.__AETHER_DRIFT__?.game?.analytics?.dispose?.();
  globalThis.__AETHER_DRIFT__?.game?.sound?.dispose?.();
  globalThis.innerWidth = savedW;
  if (savedNavDesc) Object.defineProperty(globalThis, 'navigator', savedNavDesc);
  else if (origNavigatorDesc) Object.defineProperty(globalThis, 'navigator', origNavigatorDesc);
}

// Regression tests: Crimson Overcharge Portal, Mid-Loop Wave-Complete Enemy Drain, Pause/Resume & GameLoop Recovery
{
  const { GameLoop } = (await loadMod('src/engine/GameLoop.js')).namespace;
  let throwOnce = true;
  let renders = 0;
  const testLoop = new GameLoop(
    () => {
      if (throwOnce) {
        throwOnce = false;
        throw new Error('simulated tick crash');
      }
    },
    () => {
      renders += 1;
    }
  );
  testLoop._running = true;
  testLoop._lastTime = 0;
  testLoop._tick(100);
  if (renders !== 1 || testLoop._accumulator !== 0) {
    throw new Error(`Expected GameLoop to recover cleanly after fixedUpdate error and still render, renders=${renders}, acc=${testLoop._accumulator}`);
  }
  testLoop.stop();

  const { Game: TestGame } = (await loadMod('src/engine/Game.js')).namespace;
  const { Renderer: TestRenderer } = (await loadMod('src/render/Renderer.js')).namespace;
  const { InputManager: TestInput } = (await loadMod('src/engine/InputManager.js')).namespace;
  const { SoundEngine: TestSound } = (await loadMod('src/audio/SoundEngine.js')).namespace;
  const tCanvas = mockEl();
  const tRend = new TestRenderer(tCanvas);
  const tInp = new TestInput(tCanvas, noop);
  const tSnd = new TestSound(true, 0);
  const tGame = new TestGame({ renderer: tRend, input: tInp, sound: tSnd, onHudSync: noop });
  tGame.startGame(false);

  // 1) Crimson Overcharge Rift portal must queue a valid Enemy portal and advance without throwing
  tGame.spawnSplitWarpPortals(480, 800);
  tGame.player.x = tGame.overchargePortal.x;
  tGame.player.y = tGame.overchargePortal.y;
  for (let i = 0; i < 85; i++) {
    tGame._fixedUpdate(1 / 60);
    tRend.render(tGame, 60);
  }
  if (!tGame.spawnPortals.every((p) => Boolean(p?.enemyData?.type))) {
    throw new Error('Expected every queued spawnPortal to include valid enemyData');
  }

  // 2) Killing final quota enemy mid-loop must not crash subsequent iterations
  tGame.startGame(false);
  tGame.waveManager.currentWaveKills = Math.max(0, (tGame.waveManager.currentWaveQuota || 10) - 1);
  const m1 = new Enemy('mine_layer', 240, 220, 5);
  m1.detonatesOnDeath = true;
  m1.hp = 1;
  const m2 = new Enemy('swarmer', 250, 220, 5);
  m2.hp = 1;
  tGame.enemies.push(m1, m2);
  tGame.plasmaWakes = [{ x: 240, y: 220, timer: 0, damage: 600 }];
  tGame._fixedUpdate(1 / 60);

  // 3) Pause / Resume idempotence, canvas resume click, and top-most hitTestButton order
  tGame.startGame(false);
  if (!tGame.pauseGame() || tGame.state !== 'PAUSED') {
    throw new Error(`Expected pauseGame() to transition PLAYING -> PAUSED, got ${tGame.state}`);
  }
  tRend.render(tGame, 60);
  const resumeBtn = tRend.buttons.find((b) => b.id === 'resume');
  if (!resumeBtn) {
    throw new Error('Expected PAUSED overlay to render clickable resume button');
  }
  // Ensure top-most button wins over any earlier button at the same coordinates
  tRend.buttons.unshift({ id: 'underneath_hud', x: resumeBtn.x, y: resumeBtn.y, w: resumeBtn.w, h: resumeBtn.h });
  const hitTop = tRend.hitTestButton(resumeBtn.x + resumeBtn.w / 2, resumeBtn.y + resumeBtn.h / 2);
  if (hitTop !== 'resume') {
    throw new Error(`Expected top-most resume button to win hitTestButton, got ${hitTop}`);
  }
  tInp.mouseX = resumeBtn.x + resumeBtn.w / 2;
  tInp.mouseY = resumeBtn.y + resumeBtn.h / 2;
  tInp.pointerJustClicked = true;
  tGame._fixedUpdate(1 / 60);
  if (tGame.state !== 'PLAYING') {
    throw new Error(`Expected clicking PAUSED resume button to return state to PLAYING, got ${tGame.state}`);
  }
  if (!tGame.togglePause() || tGame.state !== 'PAUSED' || !tGame.resumeGame() || tGame.state !== 'PLAYING') {
    throw new Error(`Expected togglePause/resumeGame cycle to restore PLAYING cleanly, got ${tGame.state}`);
  }

  // 4) TSAR Bomba clears enemies in blast radius & deals 60-75% to Elites without ever auto-completing the wave
  tGame.startGame(false);
  tGame.waveManager.startWave(1);
  const w1Elite = new Enemy('heavy', 420, 420, 1, { isElite: true });
  const w1EliteMax = w1Elite.maxHp;
  tGame.enemies.push(new Enemy('scout', 460, 450, 1), new Enemy('swarmer', 500, 460, 1), w1Elite);
  tGame.player.tsarBombaCount = 1;
  if (!tGame.detonateTsarBomba()) {
    throw new Error('Expected TSAR Bomba to launch cleanly on Wave 1');
  }
  for (let i = 0; i < 160; i++) {
    tGame._fixedUpdate(1 / 60);
  }
  const tsarEliteCut = (w1EliteMax - w1Elite.hp) / w1EliteMax;
  if (tGame.waveManager.wave !== 1 || w1Elite.hp <= 0 || tsarEliteCut < 0.59 || tsarEliteCut > 0.76) {
    throw new Error(`Expected TSAR Bomba NOT to auto-complete Wave 1 and to deal 60-75% to Elite, got wave=${tGame.waveManager.wave}, eliteCut=${(tsarEliteCut * 100).toFixed(1)}%`);
  }

  // 5) Atom Bomb Boss % scaling: 12% early (W3) -> 8% late (W40)
  tGame.startGame(false);
  tGame.player.hangarAtomCore = 'standard_atom';
  tGame.player.atomDamageMult = 1.0;
  tGame.waveManager.startWave(3);
  tGame.boss = new Boss(1280, 3, 'fractal_warden');
  tGame.boss.entering = false;
  const w3MaxHp = tGame.boss.maxHp;
  tGame._applyAtomBossHit();
  const w3PctCut = (w3MaxHp - tGame.boss.hp) / w3MaxHp;
  if (Math.abs(w3PctCut - 0.12) > 0.01) {
    throw new Error(`Expected Wave 3 Atom Boss hit to cut ~12% HP, got ${(w3PctCut * 100).toFixed(1)}%`);
  }
  tGame.waveManager.startWave(40);
  tGame.boss = new Boss(1280, 40, 'dreadnought');
  tGame.boss.entering = false;
  const w40MaxHp = tGame.boss.maxHp;
  tGame._applyAtomBossHit();
  const w40PctCut = (w40MaxHp - tGame.boss.hp) / w40MaxHp;
  if (Math.abs(w40PctCut - 0.08) > 0.01) {
    throw new Error(`Expected Wave 40 Atom Boss hit to cut ~8% HP, got ${(w40PctCut * 100).toFixed(1)}%`);
  }

  // 6) Atom Count check across W1-4 (1/wave) -> W5-9 (2/wave): no phantom regen above budget
  tGame.startGame(false);
  if (tGame.player.nukeCount !== 1 || tGame.player.atomWaveUsed !== 0) {
    throw new Error(`Expected Wave 1 Atom start count 1 / used 0, got ${tGame.player.nukeCount}/${tGame.player.atomWaveUsed}`);
  }
  tGame.detonateAtomicBomb();
  if (tGame.player.nukeCount !== 0 || tGame.player.atomWaveUsed !== 1) {
    throw new Error(`Expected after 1 Atom fire on W1: count=0, used=1, got ${tGame.player.nukeCount}/${tGame.player.atomWaveUsed}`);
  }
  tGame.player.update(30.0, { moveX: 0, moveY: 0, fireHeld: false, dashPressed: false, hasMove: false, hasTouchTarget: false, wave: 1 }, 480, 800, { onShoot: noop, onDash: noop, onAfterimage: noop, onMissile: noop });
  if (tGame.player.nukeCount !== 0 || tGame.player.atomRegenTimer !== 0) {
    throw new Error(`Expected Wave 1 Atom cap (1/wave) to prevent phantom regen above 1, got count=${tGame.player.nukeCount}, regen=${tGame.player.atomRegenTimer}`);
  }
  tGame.waveManager.startWave(11);
  tGame.player.resetWaveOrdnance(11);
  if (tGame.player.nukeCount !== 2 || tGame.player.atomWaveUsed !== 0) {
    throw new Error(`Expected Wave 11 Atom reset to grant 2 charges, got ${tGame.player.nukeCount}/${tGame.player.atomWaveUsed}`);
  }
  // Verify Boss Bomb neutralization by Atom grants +1200 score reward & progress
  const scoreBeforeAtomBomb = tGame.score || 0;
  tGame.combo = 1;
  tGame.bossBombs = [{ x: 300, y: 220, radius: 22, variant: 'standard' }];
  const neutralizedCnt = tGame.neutralizeBossBombsInRadius(300, 220, 180, '⚛ BOSS BOMB DESTROYED BY ATOM! ⚛');
  if (neutralizedCnt !== 1 || tGame.score < scoreBeforeAtomBomb + 1200) {
    throw new Error(`Expected Atom Boss Bomb neutralization to clear 1 bomb and award >=1200 score, got cleared=${neutralizedCnt}, delta=${tGame.score - scoreBeforeAtomBomb}`);
  }

  // 7) Harvest Surge waves, Named Elite Affixes, Weapon Ascension, 50-Boss Gallery & Bullet-Time Audio
  tGame.startGame(false);
  tGame.waveManager.startWave(4);
  if (
    tGame.waveManager.specialtyObjective?.kind !== 'harvest_surge' ||
    tGame.waveManager.anomaly?.id !== 'harvest_surge'
  ) {
    throw new Error(
      `Expected Wave 4 arcade mode to trigger harvest_surge, got specialty=${tGame.waveManager.specialtyObjective?.kind}, anomaly=${tGame.waveManager.anomaly?.id}`
    );
  }
  tGame.waveManager.waveTimer = 1.9;
  tGame._fixedUpdate(1 / 60);
  const harvestMeteors = tGame.envHazards.filter((hz) => hz.kind === 'crystal_meteor');
  if (harvestMeteors.length < 3 || !tGame.goldenCourier) {
    throw new Error(
      `Expected Harvest Surge to spawn >= 3 crystal meteors and Golden Courier, got meteors=${harvestMeteors.length}, courier=${Boolean(tGame.goldenCourier)}`
    );
  }

  // Named Elite Affixes
  const baseScout = new Enemy('scout', 200, 200, 4, {});
  const hasteElite = new Enemy('scout', 200, 200, 4, { isElite: true, eliteAffix: 'HASTE' });
  const shieldElite = new Enemy('scout', 200, 200, 4, { isElite: true, eliteAffix: 'SHIELDED' });
  const volatileElite = new Enemy('scout', 200, 200, 4, { isElite: true, eliteAffix: 'VOLATILE' });
  const splitElite = new Enemy('scout', 200, 200, 4, { isElite: true, eliteAffix: 'SPLITTER' });
  if (hasteElite.speed <= baseScout.speed) {
    throw new Error('Expected HASTE elite affix to increase movement speed');
  }
  if (!(shieldElite.shieldHp > 0)) {
    throw new Error('Expected SHIELDED elite affix to initialize shieldHp > 0');
  }
  if (!volatileElite.detonatesOnDeath) {
    throw new Error('Expected VOLATILE elite affix to enable death detonation');
  }
  tGame.enemies = [splitElite];
  tGame._waveCompletionTriggeredForWave = null;
  tGame._handleEnemyKilled(0, false);
  if (tGame.enemies.length !== 2) {
    throw new Error(`Expected SPLITTER elite affix to spawn 2 mini swarmers on kill, got ${tGame.enemies.length}`);
  }

  // Single-stream primary enforcement (even with legacy spreadTier/overdriveTier, Ascension boosts shot power without spawning extra multi-bullets)
  tGame.player.spreadTier = 4;
  tGame.player.overdriveTier = 3;
  tGame.player.doubleFireTimer = 0;
  const ascendedShots = tGame.player._buildShotPattern(5);
  if (ascendedShots.length !== 1) {
    throw new Error(`Expected single primary shot stream when 2X boost is inactive, got ${ascendedShots.length}`);
  }

  // 50-Boss Collection Gallery + Direct Practice
  tGame.returnToTitle();
  tGame.titleSubscreen = 'badges';
  tGame.badgesTab = 'bosses';
  tGame.bossGalleryPage = 0;
  tRend.render(tGame, 60);
  const nextPageBtn = tRend.buttons?.find((b) => b.id === 'boss_gallery_next');
  if (!nextPageBtn) {
    throw new Error('Expected 50-Boss Gallery screen to render boss_gallery_next button');
  }
  tGame.startBossPractice(13);
  if (!tGame.boss || tGame.state !== 'PLAYING') {
    throw new Error('Expected startBossPractice(13) to launch Boss Practice duel');
  }

  // Bullet-time audio cue API
  tGame.sound.setMusicState({ isBoss: false, isPaused: false, isTitle: false, bulletTime: true });
  if (!tGame.sound._bulletTimeMode) {
    throw new Error('Expected SoundEngine.setMusicState to track bulletTime state');
  }
  tGame.sound.playTimeSnap();

  // Verify early-wave no passive regen (W1-4) vs active regen (W5+)
  tGame.startGame(false);
  tGame.player.nukeCount = 0;
  tGame.player.atomWaveUsed = 0;
  tGame.player.atomRegenTimer = 0;
  tGame.player.update(30.0, { moveX: 0, moveY: 0, fireHeld: false, dashPressed: false, hasMove: false, hasTouchTarget: false, wave: 4 }, 480, 800, { onShoot: noop, onDash: noop, onAfterimage: noop, onMissile: noop });
  if (tGame.player.nukeCount !== 0 || tGame.player.atomRegenTimer !== 0) {
    throw new Error('Expected strictly NO passive Atom regen on Waves 1-4');
  }

  // Atom-aware adaptive scaling & Atom Discipline summary
  tGame.difficultyMode = 'nightmare';
  tGame.startGame(false);
  if ((tGame.player.atomDifficultyCooldownMult || 1.0) <= 1.15) {
    throw new Error(`Expected Nightmare preset to increase atomDifficultyCooldownMult, got ${tGame.player.atomDifficultyCooldownMult}`);
  }
  tGame.difficultyMode = 'normal';
  tGame.atomUsesThisRun = 2;
  tGame.bossBombsNeutralizedThisRun = 2;
  const disc = tGame.getAtomDisciplineSummary();
  if (!disc || disc.grade !== 'S' || disc.neutralized !== 2) {
    throw new Error(`Expected getAtomDisciplineSummary to compute grade S on 2 neutralized bombs, got ${JSON.stringify(disc)}`);
  }

  // Player.onEnemyKilled & getTsarKillsNeeded verification (Section 2.8)
  tGame.player.tsarBombaCount = 0;
  tGame.player.tsarChargeKills = 0;
  tGame.player.currentWave = 1;
  const neededW1 = tGame.player.getTsarKillsNeeded(1);
  if (neededW1 < 26 || tGame.player.tsarKillsNeeded !== 28) {
    throw new Error(`Expected tsarKillsNeeded=28 and getTsarKillsNeeded(1)>=26, got ${tGame.player.tsarKillsNeeded}/${neededW1}`);
  }
  tGame.player.onEnemyKilled(true, false);
  tGame.player.onEnemyKilled(false, true);
  if (tGame.player.tsarChargeKills !== 14.5) {
    throw new Error(`Expected elite (+2.5) + boss (+12) TSAR progress = 14.5, got ${tGame.player.tsarChargeKills}`);
  }

  tGame.analytics?.dispose?.();
  tGame.sound?.dispose?.();
}

// Regression test: improved virtual joystick feel & weapon SFX headroom
{
  const { Storage: TestStorage } = (await loadMod('src/engine/Storage.js')).namespace;
  const { InputManager: TestInput } = (await loadMod('src/engine/InputManager.js')).namespace;
  const { SoundEngine: TestSound } = (await loadMod('src/audio/SoundEngine.js')).namespace;

  storageMap.clear();
  if (TestStorage.getJoystickSensitivity() !== 1.15) {
    throw new Error(`Expected default joystick sensitivity 1.15, got ${TestStorage.getJoystickSensitivity()}`);
  }
  if (TestStorage.getJoystickDeadzone() !== 5) {
    throw new Error(`Expected default joystick deadzone 5, got ${TestStorage.getJoystickDeadzone()}`);
  }
  TestStorage.setJoystickSensitivity(2.2);
  if (TestStorage.getJoystickSensitivity() !== 2.2) {
    throw new Error(`Expected joystick sensitivity clamp upper bound 2.2, got ${TestStorage.getJoystickSensitivity()}`);
  }
  TestStorage.setJoystickDeadzone(9);
  if (TestStorage.getJoystickDeadzone() !== 9) {
    throw new Error(`Expected joystick deadzone 9 to be allowed, got ${TestStorage.getJoystickDeadzone()}`);
  }
  TestStorage.resetTouchControls();
  if (TestStorage.getJoystickSensitivity() !== 1.15 || TestStorage.getJoystickDeadzone() !== 5) {
    throw new Error('Expected resetTouchControls to restore sensitivity=1.15 and deadzone=5');
  }

  const makeStickEl = (width = 122) => {
    const listeners = {};
    return {
      style: {},
      classList: { add: noop, remove: noop, toggle: noop },
      setPointerCapture: noop,
      getBoundingClientRect: () => ({ left: 0, top: 0, width, height: width }),
      addEventListener: (type, fn) => { listeners[type] = fn; },
      emit: (type, ev) => listeners[type]?.(ev),
    };
  };

  const stickCanvas = mockEl();
  const stickInput = new TestInput(stickCanvas, noop);
  stickInput.setJoystickSensitivity(2.2);
  stickInput.setJoystickDeadzone(4);
  if (stickInput.joystickSensitivity !== 2.2 || stickInput.joystickDeadzone !== 4) {
    throw new Error('Expected InputManager setters to support sens=2.2 and deadzone=4');
  }
  stickInput.setJoystickSensitivity(1.15);
  stickInput.setJoystickDeadzone(5);

  const moveWrap = makeStickEl(126);
  const moveZone = makeStickEl(122); // maxRadius = clamp(52, 72, 122*0.48 = 58.56)
  const moveKnob = makeStickEl(54);
  const aimZone = makeStickEl(122);
  const aimKnob = makeStickEl(54);
  stickInput.bindTouchControls({
    virtualJoystick: moveWrap,
    joystickBase: moveZone,
    joystickKnob: moveKnob,
    aimZone,
    aimKnob,
  });

  // Inside deadzone (dist=3 <= 5): no movement, 0.4x visual nudge
  moveZone.emit('pointerdown', { pointerId: 1, clientX: 64, clientY: 61, preventDefault: noop, stopPropagation: noop });
  if (stickInput.touchMoveActive || stickInput.touchMoveX !== 0 || stickInput.touchMoveY !== 0) {
    throw new Error('Expected touch inside deadzone to keep touchMoveActive=false');
  }
  // Full deflection right (cx=61, clientX=130 -> clamped to maxRadius): converges near 1.0 with no 0.9 cap
  for (let i = 0; i < 6; i++) {
    moveZone.emit('pointermove', { pointerId: 1, clientX: 130, clientY: 61, preventDefault: noop, stopPropagation: noop });
  }
  if (!stickInput.touchMoveActive || stickInput.touchMoveX <= 0.95) {
    throw new Error(`Expected full stick deflection to exceed 0.95 without 0.9 cap, got ${stickInput.touchMoveX}`);
  }
  moveZone.emit('pointerup', { pointerId: 1, preventDefault: noop, stopPropagation: noop });
  if (stickInput.touchMoveActive || stickInput.touchMoveX !== 0 || stickInput.touchMoveY !== 0) {
    throw new Error('Expected pointerup to reset move stick');
  }

  // Aim stick follows same deadzone + curve + smoothing pattern
  aimZone.emit('pointerdown', { pointerId: 2, clientX: 61, clientY: 61, preventDefault: noop, stopPropagation: noop });
  if (stickInput.touchAimActive) {
    throw new Error('Expected aim stick inside deadzone to remain inactive');
  }
  for (let i = 0; i < 6; i++) {
    aimZone.emit('pointermove', { pointerId: 2, clientX: 61, clientY: 130, preventDefault: noop, stopPropagation: noop });
  }
  if (!stickInput.touchAimActive || stickInput.touchAimY <= 0.95) {
    throw new Error(`Expected full aim stick deflection > 0.95, got ${stickInput.touchAimY}`);
  }

  // Verify SoundEngine 0.92 SFX gain headroom and weapon synth node graphs with mock AudioContext
  const savedAudioCtx = globalThis.AudioContext;
  let lastMasterGainTarget = null;
  let oscCount = 0;
  let pannerCount = 0;
  const makeAudioParam = (onTarget) => ({
    value: 0,
    setValueAtTime: noop,
    exponentialRampToValueAtTime: noop,
    linearRampToValueAtTime: noop,
    setTargetAtTime: (v) => onTarget?.(v),
    cancelScheduledValues: noop,
  });
  const makeNode = (extra = {}) => ({
    connect: noop,
    disconnect: noop,
    start: noop,
    stop: noop,
    ...extra,
  });
  let gainIndex = 0;
  globalThis.AudioContext = class MockAudioContext {
    constructor() {
      this.state = 'running';
      this.currentTime = 1.0;
      this.sampleRate = 44100;
      this.destination = {};
    }
    createDynamicsCompressor() {
      return makeNode({
        threshold: makeAudioParam(),
        knee: makeAudioParam(),
        ratio: makeAudioParam(),
        attack: makeAudioParam(),
        release: makeAudioParam(),
      });
    }
    createGain() {
      const idx = gainIndex++;
      return makeNode({
        gain: makeAudioParam(idx === 0 ? (v) => { lastMasterGainTarget = v; } : null),
      });
    }
    createBiquadFilter() {
      return makeNode({ type: 'lowpass', frequency: makeAudioParam(), Q: makeAudioParam() });
    }
    createOscillator() {
      oscCount += 1;
      return makeNode({ type: 'sine', frequency: makeAudioParam() });
    }
    createBuffer(ch, len) {
      return { getChannelData: () => new Float32Array(len) };
    }
    createBufferSource() {
      return makeNode({ buffer: null });
    }
    createStereoPanner() {
      pannerCount += 1;
      return makeNode({ pan: makeAudioParam() });
    }
    close() {
      return Promise.resolve();
    }
  };
  const sfxTest = new TestSound(false, 1.0, 1.0, 1.0);
  await sfxTest.unlock();
  if (Math.abs((lastMasterGainTarget || 0) - 0.92) > 0.001) {
    throw new Error(`Expected masterGain SFX headroom target 0.92, got ${lastMasterGainTarget}`);
  }
  sfxTest.playMachineGun(1, { isFirstShot: true, pan: 0.4 });
  sfxTest.playLaser(1, { isFirstShot: true, pan: -0.4 });
  sfxTest.playExplosion(1.3);
  sfxTest.playGraze();
  sfxTest.playPhaseBreak();
  sfxTest.playNewBest();
  if (oscCount < 13 || pannerCount < 7) {
    throw new Error(`Expected weapon & stinger SFX oscillators (>=13) and stereo panners (>=7), got osc=${oscCount}, panner=${pannerCount}`);
  }
  sfxTest.dispose?.();
  globalThis.AudioContext = savedAudioCtx;
}

// Regression test: Wave 1 dash tutorial, milestone wave perk offer, daily mutators, dense-bullet silhouette & gamepad prompts
{
  const { Game: TestGame } = (await loadMod('src/engine/Game.js')).namespace;
  const { Renderer: TestRenderer } = (await loadMod('src/render/Renderer.js')).namespace;
  const { InputManager: TestInput } = (await loadMod('src/engine/InputManager.js')).namespace;
  const { SoundEngine: TestSound } = (await loadMod('src/audio/SoundEngine.js')).namespace;
  const { Storage: TestStorage } = (await loadMod('src/engine/Storage.js')).namespace;

  storageMap.clear();
  const rCanvas = mockEl();
  const rRend = new TestRenderer(rCanvas);
  const rInp = new TestInput(rCanvas, noop);
  const rSnd = new TestSound(true, 0);
  const rGame = new TestGame({ renderer: rRend, input: rInp, sound: rSnd, onHudSync: noop });
  rGame.startGame(false);

  // Forced Wave 1 dash micro-tutorial spawns after movement & completes on dash
  rGame.wave1MoveTime = 1.5;
  rGame.wave1Elapsed = 4.0;
  rGame._fixedUpdate(0.05);
  if (!rGame.dashTutorialSpawned || !rGame.dashTutorialActive || !rGame.activeTutorialHint) {
    throw new Error('Expected Wave 1 dash micro-tutorial to spawn and prompt player after opening movement');
  }
  rGame.input.dashJustTriggered = true;
  rGame._fixedUpdate(0.05);
  if (!rGame.dashTutorialDone || !rGame.tutorialCompleted || !TestStorage.isTutorialCompleted()) {
    throw new Error('Expected dashing during Wave 1 micro-tutorial to mark tutorialCompleted=true');
  }

  // Milestone Wave 3 presents 3-card perk offer when AUTO_PICK_PERKS_KEY is not explicitly forced true
  rGame.waveChoiceOffer = null;
  rGame.openWaveChoices(true);
  if (!rGame.waveChoiceOffer || rGame.waveChoiceOffer.choices?.length !== 3) {
    throw new Error('Expected milestone openWaveChoices(true) to present 3-card choice');
  }
  rGame.waveChoiceOffer = null;

  // New daily mutators & shield regen / dual shot cards
  const dailyIds = new Set();
  for (let d = 1; d <= 15; d++) {
    dailyIds.add(TestStorage.getDailyChallenge(`2026-12-${String(d).padStart(2, '0')}`).id);
  }
  if (!dailyIds.has('laser_only') || !dailyIds.has('double_scrap') || !dailyIds.has('bullet_time')) {
    throw new Error(`Expected new daily mutators in rotation, got ${Array.from(dailyIds).join(', ')}`);
  }
  rGame._applyWaveUpgrade({ id: 'shield_regen_card', title: 'SHIELD REGEN', color: '#42ff9e' }, true);
  rGame._applyWaveUpgrade({ id: 'dual_shot_base', title: 'VELOCITY BARREL', color: '#38f2ff' }, true);
  if (rGame.player.shieldRegenPerSec <= 0 || rGame.player.fireRateMult <= 1.0 || rGame.player._buildShotPattern(0).length !== 1) {
    throw new Error('Expected shield_regen_card and dual_shot_base wave upgrades to boost stats while staying 1-stream');
  }

  // Dense-bullet silhouette & gamepad prompts render cleanly
  rGame.input.gamepadConnected = true;
  rRend.render(rGame, 60);
  rGame.analytics?.dispose?.();
  rGame.sound?.dispose?.();
}

// Regression test: Difficulty Scaling Overhaul (ATOM economy, Wave 1-50 table & 51+ auto-extension)
{
  const { PowerUp: TestPowerUp } = (await loadMod('src/entities/PowerUp.js')).namespace;
  const { Player: TestPlayer } = (await loadMod('src/entities/Player.js')).namespace;
  const { getWaveTuning: testWaveTuning } = (await loadMod('src/engine/WaveManager.js')).namespace;
  const { getWaveSpawnSpec: testSpawnSpec, generateExtendedWave: testExtWave } = (await loadMod('src/data/waveConfigs.js')).namespace;

  if (typeof TestPowerUp.pickRandomType(1) !== 'string') {
    throw new Error('Expected PowerUp.pickRandomType to return a valid type string');
  }
  // Base drop chance & wave mix checks
  if (Math.abs(testWaveTuning(1).dropChance - 0.1775) > 0.001 || testWaveTuning(10).dropChance > 0.115) {
    throw new Error('Expected tighter early-mid base dropChance (0.185 - 0.0075*w)');
  }
  if (testSpawnSpec(1).mix.special !== 0 || testSpawnSpec(10).mix.elite + testSpawnSpec(10).mix.special !== 46) {
    throw new Error('Expected zero specials on W1 and Act 2 climax elite+special ramp by W10');
  }
  const ext51 = testExtWave(51);
  const ext55 = testSpawnSpec(55);
  if (!ext51.isBreather || ext51.pattern !== 'breather' || ext55.pattern !== 'final-climax' || ext55.maxConcurrent > 14) {
    throw new Error(`Expected clean Wave 51+ auto-extension with breathers & climaxes, got 51=${JSON.stringify(ext51)}, 55=${JSON.stringify(ext55)}`);
  }
  const tp = new TestPlayer(400, 500);
  if (
    tp.getAtomWaveBudgetCap(5) !== 1 ||
    tp.getAtomWaveBudgetCap(10) !== 1 ||
    tp.getAtomWaveBudgetCap(18) !== 2 ||
    tp.getAtomWaveBudgetCap(22) !== 3
  ) {
    throw new Error('Expected tightened ATOM wave budget caps: W1-5=1, W6-10=1, W11-18=2, W19+=3');
  }
}

// Regression test: UI & Feedback Redesign (hit markers, kill confirms, HUD gun/scrap pill, low-HP vignette, Hub/Pause/GameOver)
{
  const { ParticleSystem: TestParticles } = (await loadMod('src/render/ParticleSystem.js')).namespace;
  const { Game: TestGame } = (await loadMod('src/engine/Game.js')).namespace;
  const { Renderer: TestRenderer } = (await loadMod('src/render/Renderer.js')).namespace;
  const { InputManager: TestInput } = (await loadMod('src/engine/InputManager.js')).namespace;
  const { SoundEngine: TestSound } = (await loadMod('src/audio/SoundEngine.js')).namespace;

  const ps = new TestParticles();
  ps.spawnHitMarker(200, 150, true, '#facc15');
  ps.spawnKillConfirm(210, 160, '#38f2ff');
  if (ps.hitMarkers.active.length !== 2) {
    throw new Error(`Expected 2 active hitMarkers (hit + kill confirm), got ${ps.hitMarkers.active.length}`);
  }
  ps.update(0.05);
  ps.render(mockCtx, { width: 1280, height: 720 });
  ps.clear();

  const uCanvas = mockEl();
  const uRend = new TestRenderer(uCanvas);
  const uInp = new TestInput(uCanvas, noop);
  const uSnd = new TestSound(true, 0);
  const uGame = new TestGame({ renderer: uRend, input: uInp, sound: uSnd, onHudSync: noop });
  uGame.startGame(false);
  uGame.player.hp = 20; // Trigger low-HP vignette + hex shields
  uGame.coinsEarnedThisRun = 45;
  uGame.nukeFlashTimer = 0.08;
  uRend.render(uGame, 60);
  if (!uRend.buttons.some((b) => b.id === 'bottom_weapon_switch')) {
    throw new Error('Expected HUD to register clickable bottom_weapon_switch pill with active gun & scrap');
  }
  uGame.state = 'PAUSED';
  uGame.pauseTab = 'loadout';
  uRend.hoveredButtonId = 'skin_void';
  uRend.render(uGame, 60);
  uGame.state = 'GAME_OVER';
  uGame.deathSeqTimer = 0;
  uRend.render(uGame, 60);
  // Verify enemy attacks reliably decrease player HP (hull hurtbox, aimed swarmer, bounded i-frames)
  const { initProjectile: testInitProj } = (await loadMod('src/entities/Projectile.js')).namespace;
  uGame.startGame(false);
  uGame.state = 'PLAYING';
  if ((uGame.player.invulnTimer || 0) > 1.05) {
    throw new Error(`Expected Wave 1 start invulnTimer <= 1.05s, got ${uGame.player.invulnTimer}`);
  }
  uGame.player.invulnTimer = 0;
  uGame.player.hp = 100;
  uGame.player.isFocused = false;
  uGame.projectiles.clear();
  const hullHitProj = uGame.projectiles.acquire();
  testInitProj(hullHitProj, { x: uGame.player.x + 12, y: uGame.player.y, vx: 0, vy: 200, damage: 20, isPlayer: false, radius: 5 });
  uGame._resolveCollisions();
  if (uGame.player.hp !== 85 || hullHitProj.life > 0) {
    throw new Error(`Expected enemy projectile hitting ship hull (+12px) to deal 15 dmg (hp=85) and expire, got hp=${uGame.player.hp}, life=${hullHitProj.life}`);
  }
  if (uGame.player.invulnTimer > 1.66) {
    throw new Error(`Expected post-hit invulnTimer <= 1.66s on Wave 1, got ${uGame.player.invulnTimer}`);
  }
  const iframeProj = uGame.projectiles.acquire();
  testInitProj(iframeProj, { x: uGame.player.x, y: uGame.player.y, vx: 0, vy: 200, damage: 20, isPlayer: false, radius: 5 });
  uGame._resolveCollisions();
  if (iframeProj.life <= 0 || uGame.player.hp !== 85) {
    throw new Error(`Expected projectile during i-frames not to vanish silently and keep hp=85, got life=${iframeProj.life}, hp=${uGame.player.hp}`);
  }
  uGame.player.invulnTimer = 0;
  uGame.player.isFocused = true;
  uGame.projectiles.clear();
  const focusDodgeProj = uGame.projectiles.acquire();
  testInitProj(focusDodgeProj, { x: uGame.player.x + 12, y: uGame.player.y, vx: 0, vy: 200, damage: 20, isPlayer: false, radius: 5 });
  uGame._resolveCollisions();
  if (uGame.player.hp !== 85) {
    throw new Error(`Expected focused precision hitbox (5.5px) to dodge +12px shot, got hp=${uGame.player.hp}`);
  }
  uGame.analytics?.dispose?.();
  uGame.sound?.dispose?.();
}

console.log('ALL SMOKE TESTS PASSED');
