import { createVmLoader, installTestBrowserGlobals } from './_vm-loader.mjs';

const map = installTestBrowserGlobals();
const loadMod = createVmLoader();

const { Storage } = (await loadMod('src/engine/Storage.js')).namespace;
const { LevelManager } = (await loadMod('src/engine/LevelManager.js')).namespace;

map.clear();
const initProg = Storage.getCampaignProgress();
if (initProg.highestUnlockedLevel !== 1 || initProg.completedLevels.length !== 0) {
  throw new Error('Expected campaign to start with only Level 1 unlocked');
}

const lm = new LevelManager();
lm.setCurrentLevel(5, initProg.highestUnlockedLevel);
if (lm.currentLevelId !== 1) {
  throw new Error('Expected setCurrentLevel to clamp locked levels above highestUnlockedLevel');
}

const after1 = Storage.markLevelCompleted(1, 1);
if (after1.highestUnlockedLevel !== 2 || !after1.completedLevels.includes(1)) {
  throw new Error('Expected clearing Level 1 to unlock Level 2');
}

const after5 = Storage.markLevelCompleted(5, 1);
if (!after5.completedSectors.includes(1) || !after5.newlyCompletedSector || after5.highestUnlockedLevel !== 6) {
  throw new Error('Expected clearing Boss Level 5 to mark Sector 1 complete and unlock Level 6');
}

console.log('TEST PASSED: campaign-progression');
