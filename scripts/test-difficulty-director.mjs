import { createVmLoader, installTestBrowserGlobals } from './_vm-loader.mjs';

installTestBrowserGlobals();
const loadMod = createVmLoader();

const { DifficultyDirector } = (await loadMod('src/engine/DifficultyDirector.js')).namespace;
const { ThreatBudget } = (await loadMod('src/engine/ThreatBudget.js')).namespace;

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

console.log('TEST PASSED: difficulty-director');
