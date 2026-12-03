import { createVmLoader, installTestBrowserGlobals } from './_vm-loader.mjs';

const map = installTestBrowserGlobals();
const loadMod = createVmLoader();

const { Storage } = (await loadMod('src/engine/Storage.js')).namespace;

map.clear();
// Seed legacy v1 save keys before migration
localStorage.setItem('aether_drift_highscores_v1', JSON.stringify([{ initials: 'OLD', score: 19400, wave: 8 }]));
localStorage.setItem('aether_drift_career_v1', JSON.stringify({ totalRuns: 4, totalKills: 120, highestWave: 12, bossesDefeated: 2 }));
localStorage.setItem('aether_drift_hangar_unlocks_v1', JSON.stringify(['standard', 'rapid_vulcan']));

const migrated = Storage.migrateSaveData();
if (migrated.highestUnlockedLevel !== 12 || migrated.bestEndlessScore !== 19400 || !migrated.rewardUnlocks.includes('legacy:rapid_vulcan')) {
  throw new Error(`Expected legacy saves to migrate non-destructively, got ${JSON.stringify(migrated)}`);
}

// Legacy data must remain untouched
if (Storage.getHighScores('normal')[0].score !== 19400 || Storage.getCareerStats().highestWave !== 12) {
  throw new Error('Expected legacy save data to remain preserved after migration');
}

console.log('TEST PASSED: save-migration');
