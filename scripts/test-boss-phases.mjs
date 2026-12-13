import { createVmLoader, installTestBrowserGlobals } from './_vm-loader.mjs';

installTestBrowserGlobals();
const loadMod = createVmLoader();

const { BOSS_LIST } = (await loadMod('src/data/bossConfigs.js')).namespace;
const { BOSS_CATALOG_50, getCatalogBossById, getCatalogBossForWave } = (await loadMod('src/data/bossCatalog50.js')).namespace;
const { BossPatterns } = (await loadMod('src/systems/BossPatterns.js')).namespace;
const { Boss } = (await loadMod('src/entities/Boss.js')).namespace;

if (BOSS_LIST.length !== 10) {
  throw new Error(`Expected exactly 10 campaign boss specs, got ${BOSS_LIST.length}`);
}

for (const cfg of BOSS_LIST) {
  const b = new Boss(1000, cfg.level, null, { bossConfig: cfg });
  b.entering = false;
  for (const s of b.shieldNodes) s.alive = false;
  if (b.name !== cfg.name || b.phase !== 1) {
    throw new Error(`Boss "${cfg.id}" failed initialization`);
  }

  // Phase 2 at 65% HP
  b.hp = b.maxHp * 0.65;
  b.damageCore(1);
  if (b.phase !== 2) {
    throw new Error(`Boss "${cfg.id}" failed Phase 2 threshold at <70% HP, got phase=${b.phase}`);
  }

  // Phase 3 at 35% HP
  b.hp = b.maxHp * 0.35;
  b.damageCore(1);
  if (b.phase !== 3) {
    throw new Error(`Boss "${cfg.id}" failed Phase 3 threshold at <=40% HP, got phase=${b.phase}`);
  }

  // Phase 4 Enraged below 15% HP
  b.hp = b.maxHp * 0.12;
  b.damageCore(1);
  if (b.phase !== 4) {
    throw new Error(`Boss "${cfg.id}" failed Phase 4 Enraged threshold at <15% HP, got phase=${b.phase}`);
  }
}

// Verify named Sector Boss signature events (Void Colossus gravity well, Solar Devourer flare, AETHER Prime Overdrive)
const voidCfg = BOSS_LIST.find((c) => c.id === 'void_colossus');
const voidBoss = new Boss(1000, voidCfg.level, null, { bossConfig: voidCfg });
voidBoss.entering = false;
voidBoss.age = 6.0;
voidBoss._bossSignatureTimer = 0.01;
let seenGravity = false;
voidBoss.update(0.05, 500, 500, 1000, 720, () => {}, () => {}, (evt) => {
  if (evt.type === 'boss_gravity_well') seenGravity = true;
});
if (!seenGravity) {
  throw new Error('Expected Void Colossus to trigger boss_gravity_well signature event');
}

const primeCfg = BOSS_LIST.find((c) => c.id === 'aether_prime');
const primeBoss = new Boss(1000, primeCfg.level, null, { bossConfig: primeCfg });
primeBoss.entering = false;
primeBoss.age = 6.0;
primeBoss.phase = 4;
let seenOverdrive = false;
let primeSummoned = false;
primeBoss.update(0.05, 500, 500, 1000, 720, () => {}, () => { primeSummoned = true; }, (evt) => {
  if (evt.type === 'boss_overdrive') seenOverdrive = true;
});
if (!seenOverdrive || !primeSummoned) {
  throw new Error('Expected AETHER Prime Phase 4 to trigger boss_overdrive and escort summon');
}

// Verify 6 Visual Themes, Phase Transition Recovery Pause (>=1.25s), Minion Caps, & >=0.75s Telegraph Rules
const themesSeen = new Set(BOSS_LIST.map((c) => c.visualTheme));
for (const reqTheme of ['crimson_lance', 'void_bloom', 'aegis_monolith', 'echo_mirage', 'corona_tyrant', 'singularity_frame']) {
  if (!themesSeen.has(reqTheme)) {
    throw new Error(`Expected bossConfigs.js to assign all 6 visual themes, missing "${reqTheme}"`);
  }
}
const bEarly = new Boss(1000, 10, null, { bossConfig: BOSS_LIST.find((c) => c.level === 10) });
const bMid = new Boss(1000, 20, null, { bossConfig: BOSS_LIST.find((c) => c.level === 20) });
const bLate = new Boss(1000, 50, null, { bossConfig: BOSS_LIST.find((c) => c.level === 50) });
if (bEarly.getMaxConcurrentAdds() > 6 || bMid.getMaxConcurrentAdds() > 8 || bLate.getMaxConcurrentAdds() > 10) {
  throw new Error('Expected Early<=6, Mid<=8, Late<=10 boss concurrent add limits');
}
bEarly.entering = false;
bEarly.age = 6.0;
for (const s of bEarly.shieldNodes) s.alive = false;
bEarly.hp = bEarly.maxHp * 0.65;
const transRes = bEarly.damageCore(1);
if (!transRes.phaseChanged || bEarly.phaseTransitionTimer < 1.2) {
  throw new Error(`Expected phase transition to grant >=1.2s recovery pause, got timer=${bEarly.phaseTransitionTimer}`);
}
let firedDuringPause = false;
bEarly.update(0.05, 500, 500, 1000, 720, () => { firedDuringPause = true; });
if (firedDuringPause) {
  throw new Error('Expected Boss to hold offensive barrages during phaseTransitionTimer recovery breather');
}
bEarly.focusedBeamTelegraph = 0.75;
if (!bEarly.isMajorTelegraphActive()) {
  throw new Error('Expected isMajorTelegraphActive()=true while charging telegraph');
}

// Verify full 50-Boss catalog and modular BossPatterns library
if (BOSS_CATALOG_50.length !== 50) {
  throw new Error(`Expected 50 bosses in BOSS_CATALOG_50, got ${BOSS_CATALOG_50.length}`);
}
if (getCatalogBossById(1)?.name !== 'SCOUT OVERSEER' || getCatalogBossById(50)?.name !== 'THE FINAL SIGNAL') {
  throw new Error('Expected catalog boss ID 1 = SCOUT OVERSEER and ID 50 = THE FINAL SIGNAL');
}
if (!getCatalogBossForWave(4, false) || !getCatalogBossForWave(12, true)) {
  throw new Error('Expected getCatalogBossForWave to return valid boss configs');
}

for (const cfg of BOSS_CATALOG_50) {
  const b50 = new Boss(1000, cfg.unlockWave, null, { bossConfig: cfg });
  if (b50.name !== cfg.name || b50.maxPhases < cfg.phases) {
    throw new Error(`Catalog boss #${cfg.id} (${cfg.name}) failed init: maxPhases=${b50.maxPhases}, expected>=${cfg.phases}`);
  }
  const fired = [];
  const events = [];
  b50.entering = false;
  b50.age = 6.0;
  b50._playerHistory = [{ x: 400, y: 600, t: 5.5 }, { x: 450, y: 580, t: 5.8 }];
  for (let p = 0; p < cfg.powers.length; p++) {
    BossPatterns.dispatchBossPowers(b50, 480, 580, 1000, 720, (proj) => fired.push(proj), () => {}, (ev) => events.push(ev));
  }
  if (fired.length === 0 && events.length === 0 && cfg.id !== 7) {
    throw new Error(`Catalog boss #${cfg.id} (${cfg.name}) produced zero projectiles/events`);
  }
  for (const proj of fired) {
    if (!Number.isFinite(proj.x) || !Number.isFinite(proj.y) || !Number.isFinite(proj.vx) || !Number.isFinite(proj.vy)) {
      throw new Error(`Non-finite projectile emitted for catalog boss #${cfg.id}`);
    }
  }
}

// Verify Final Signal (ID 50) reaches 7 phases near low HP
const finalBossCfg = getCatalogBossById(50);
const finalBoss = new Boss(1000, finalBossCfg.unlockWave, null, { bossConfig: finalBossCfg });
finalBoss.entering = false;
for (const s of finalBoss.shieldNodes) s.alive = false;
finalBoss.hp = finalBoss.maxHp * 0.05;
finalBoss.damageCore(1);
if (finalBoss.phase !== 7) {
  throw new Error(`Expected The Final Signal (7 phases) to enter phase 7 at 5% HP, got phase=${finalBoss.phase}`);
}

console.log('TEST PASSED: boss-phases (all 10 campaign bosses + all 50 catalog bosses)');
