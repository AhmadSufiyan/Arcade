import { createVmLoader, installTestBrowserGlobals } from './_vm-loader.mjs';

installTestBrowserGlobals();
const loadMod = createVmLoader();

const { DifficultyDirector } = (await loadMod('src/engine/DifficultyDirector.js')).namespace;
const { ThreatBudget } = (await loadMod('src/engine/ThreatBudget.js')).namespace;
const { WaveManager } = (await loadMod('src/engine/WaveManager.js')).namespace;
const { SpawnDirector } = (await loadMod('src/systems/SpawnDirector.js')).namespace;

// 1. Adaptive bounds for low, average, and strong performance profiles
const lowPerf = DifficultyDirector.computeAdaptiveBounds({ recentDeaths: 2, hpRatio: 0.2, comboPeak: 2 }, 'campaign');
const avgPerf = DifficultyDirector.computeAdaptiveBounds({ recentDeaths: 0, hpRatio: 0.65, comboPeak: 4, damageTakenThisWave: 20 }, 'campaign');
const highPerf = DifficultyDirector.computeAdaptiveBounds({ recentDeaths: 0, hpRatio: 0.9, comboPeak: 14, damageTakenThisWave: 0 }, 'campaign');

for (const res of [lowPerf, avgPerf, highPerf]) {
  if (
    res.spawnBudgetMult < 0.75 || res.spawnBudgetMult > 1.35 ||
    res.eliteBonus < 0 || res.eliteBonus > 0.25 ||
    res.enemySpeedMult < 0.90 || res.enemySpeedMult > 1.15 ||
    res.projSpeedMult < 0.90 || res.projSpeedMult > 1.15 ||
    res.recoveryMult < 0.90 || res.recoveryMult > 1.25
  ) {
    throw new Error(`Adaptive director exceeded hard bounds: ${JSON.stringify(res)}`);
  }
}

if (!(lowPerf.spawnBudgetMult < highPerf.spawnBudgetMult && lowPerf.recoveryMult >= highPerf.recoveryMult)) {
  throw new Error('Expected struggling profile to receive lower pressure and higher recovery than strong profile');
}

// 2. Daily Challenge & Frozen transition must disable adaptive shifts
const dailyEval = DifficultyDirector.computeAdaptiveBounds({ recentDeaths: 0, hpRatio: 1.0, comboPeak: 16 }, 'daily');
const frozenEval = DifficultyDirector.computeAdaptiveBounds({ recentDeaths: 3, hpRatio: 0.1 }, 'campaign', true);
if (dailyEval.adaptiveEnabled || dailyEval.spawnBudgetMult !== 1.0 || frozenEval.adaptiveEnabled) {
  throw new Error('Expected Daily Challenge and frozen transitions to lock adaptive scaling to 1.0');
}

// 3. ThreatBudget trimming strictly respects max budget
const trimmed = ThreatBudget.trimQueueToBudget(
  [
    { type: 'juggernaut', count: 3 },
    { type: 'juggernaut', count: 3 },
    { type: 'juggernaut', count: 3 },
  ],
  16,
  { juggernaut: 4.8 }
);
if (trimmed.length !== 1) {
  throw new Error(`Expected ThreatBudget to trim queue within budget, kept ${trimmed.length}`);
}

// 4. Wave 1-20 Spawn Table, Difficulty Hooks & Sawtooth Breather Pacing
const wm = new WaveManager();
wm.setRunConfig('normal', 'campaign');
wm.startWave(1);
const p1 = wm.getLiveSpawnPacing(1, 2.0, 1.0);
wm.startWave(5);
const p5 = wm.getLiveSpawnPacing(5, 2.0, 1.0);
wm.startWave(6);
const p6 = wm.getLiveSpawnPacing(6, 2.0, 1.0);
wm.startWave(18);
const p18 = wm.getLiveSpawnPacing(18, 2.0, 1.0);
wm.startWave(46);
const p46 = wm.getLiveSpawnPacing(46, 2.0, 1.0);
const p46Breather = wm.getLiveSpawnPacing(46, 12.0, 1.0);
if (p1.maxConcurrent !== 4 || p1.spawnInterval !== 1.65) {
  throw new Error(`Expected Wave 1 table maxConcurrent=4 & interval=1.65s, got ${JSON.stringify(p1)}`);
}
if (p5.maxConcurrent !== 6 || p5.spawnInterval !== 1.25) {
  throw new Error(`Expected Wave 5 table maxConcurrent=6 & interval=1.25s, got ${JSON.stringify(p5)}`);
}
if (p6.maxConcurrent !== 5 || !p6.isBreatherWave || p6.spawnInterval !== 1.40) {
  throw new Error(`Expected Wave 6 breather maxConcurrent=5 & interval=1.40s, got ${JSON.stringify(p6)}`);
}
if (p18.maxConcurrent !== 8 || p18.spawnInterval !== 0.90) {
  throw new Error(`Expected Wave 18 table maxConcurrent=8 & interval=0.90s, got ${JSON.stringify(p18)}`);
}
if (p46.maxConcurrent > 8 || p46.isBreatherWave !== true) {
  throw new Error(`Expected Endgame Lv46 breather wave capped <=8, got ${JSON.stringify(p46)}`);
}
if (p46Breather.inBreatherWindow !== true || p46Breather.maxConcurrent >= p46.maxConcurrent) {
  throw new Error(`Expected Sawtooth breather window at 12s to lower maxConcurrent cleanly: ${JSON.stringify(p46Breather)}`);
}
wm.setRunConfig('hard', 'campaign');
wm.startWave(10);
const p10Hard = wm.getLiveSpawnPacing(10, 2.0, 1.0);
wm.setRunConfig('easy', 'campaign');
wm.startWave(10);
const p10Easy = wm.getLiveSpawnPacing(10, 2.0, 1.0);
if (p10Hard.maxConcurrent !== 8 || p10Hard.spawnInterval !== 0.95 || p10Easy.maxConcurrent !== 6 || p10Easy.spawnInterval !== 1.2) {
  throw new Error(`Expected Hard (+1 / -0.1s) and Easy (-1 / +0.15s) hooks on W10, got hard=${JSON.stringify(p10Hard)}, easy=${JSON.stringify(p10Easy)}`);
}
const eval50 = DifficultyDirector.evaluateWave(50, 'nightmare', 'campaign');
if (eval50.maxEnemies > 10 || eval50.enemySpeed > 1.55) {
  throw new Error(`Expected Nightmare Lv50 hard cap maxEnemies<=10 & controlled speed<=1.55, got ${JSON.stringify(eval50)}`);
}

// 5. Complete Wave 1-50 Sawtooth Breather + Endless+ Extrapolation + Upper-Lane Spawn Safety Check
wm.setRunConfig('normal', 'campaign');
for (const bWave of [6, 11, 16, 21, 26, 31, 36, 41, 46]) {
  wm.startWave(bWave);
  const pb = wm.getLiveSpawnPacing(bWave, 2.0, 1.0);
  if (!pb.isBreatherWave) {
    throw new Error(`Expected Wave ${bWave} to be flagged as a Sawtooth breather wave`);
  }
}
wm.startWave(50);
const p50 = wm.getLiveSpawnPacing(50, 2.0, 1.0);
wm.startWave(65);
const p65 = wm.getLiveSpawnPacing(65, 2.0, 1.0);
if (p50.maxConcurrent !== 11 || p50.spawnInterval !== 0.74 || p65.maxConcurrent > 14 || p65.spawnInterval < 0.5) {
  throw new Error(`Expected Wave 50 & Endless 65 clean relay caps, got p50=${JSON.stringify(p50)}, p65=${JSON.stringify(p65)}`);
}
for (let s = 0; s < 30; s++) {
  const pos = SpawnDirector.pickSafeEdgePos(800, 600, 400, 440, false, 165);
  if (pos.y > 600 * 0.48) {
    throw new Error(`Expected SpawnDirector to only pick upper front/side lanes (no bottom spawns), got y=${pos.y}`);
  }
}

// 6. Atom-aware Adaptive Difficulty + Preset Atom Scaling + Fixed Daily/Boss Rush lock
const spamPerf = DifficultyDirector.computeAdaptiveBounds(
  {
    recentDeaths: 0,
    hpRatio: 0.92,
    comboPeak: 12,
    damageTakenThisWave: 0,
    wave: 4,
    atomsUsedThisWave: 3,
    bossBombsNeutralized: 0,
    bossBombsMissed: 0,
  },
  'campaign'
);
if (spamPerf.atomCooldownMult <= 1.0 || spamPerf.atomChargeBias !== -1 || spamPerf.bossBombPressure <= 1.0) {
  throw new Error(`Expected high-combo Atom spam profile to raise cooldown & apply charge bias: ${JSON.stringify(spamPerf)}`);
}
const missedBombPerf = DifficultyDirector.computeAdaptiveBounds(
  {
    recentDeaths: 1,
    hpRatio: 0.4,
    comboPeak: 3,
    damageTakenThisWave: 50,
    wave: 6,
    atomsUsedThisWave: 1,
    bossBombsNeutralized: 0,
    bossBombsMissed: 2,
  },
  'campaign'
);
if (missedBombPerf.atomCooldownMult >= 1.0 || missedBombPerf.atomChargeBias !== 0) {
  throw new Error(`Expected missed-bombs struggling profile to ease Atom cooldown without charge penalty: ${JSON.stringify(missedBombPerf)}`);
}
const easyEval = DifficultyDirector.evaluateWave(5, 'easy', 'standard');
const hardEval = DifficultyDirector.evaluateWave(5, 'hard', 'standard');
const nightEval = DifficultyDirector.evaluateWave(5, 'nightmare', 'standard');
if (!(easyEval.atomCooldownMult < hardEval.atomCooldownMult && hardEval.atomCooldownMult < nightEval.atomCooldownMult)) {
  throw new Error(`Expected Atom cooldown mult to scale Easy < Hard < Nightmare, got ${easyEval.atomCooldownMult}, ${hardEval.atomCooldownMult}, ${nightEval.atomCooldownMult}`);
}
const rushEval = DifficultyDirector.computeAdaptiveBounds({ comboPeak: 15, atomsUsedThisWave: 4 }, 'boss_rush');
if (rushEval.adaptiveEnabled || rushEval.atomCooldownMult !== 1.0 || rushEval.atomChargeBias !== 0) {
  throw new Error('Expected Boss Rush to lock Atom adaptive multipliers to neutral');
}

console.log('TEST PASSED: difficulty-director');
