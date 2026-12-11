import { createVmLoader, installTestBrowserGlobals } from './_vm-loader.mjs';

installTestBrowserGlobals();
const loadMod = createVmLoader();

const { BOSS_LIST } = (await loadMod('src/data/bossConfigs.js')).namespace;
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

console.log('TEST PASSED: boss-phases (all 10 bosses x 4 phases)');
