import { createVmLoader, installTestBrowserGlobals } from './_vm-loader.mjs';

installTestBrowserGlobals();
const loadMod = createVmLoader();

const { CAMPAIGN_LEVELS, SECTORS, validateCampaignLevels } = (await loadMod('src/data/campaignLevels.js')).namespace;
const { ENEMY_CONFIGS, ALL_ENEMY_IDS } = (await loadMod('src/data/enemyConfigs.js')).namespace;
const { Enemy } = (await loadMod('src/entities/Enemy.js')).namespace;
const { LevelManager } = (await loadMod('src/engine/LevelManager.js')).namespace;

validateCampaignLevels(CAMPAIGN_LEVELS);
if (SECTORS.length !== 10 || CAMPAIGN_LEVELS.length !== 50) {
  throw new Error('Expected 10 sectors and 50 campaign levels');
}
if (ALL_ENEMY_IDS.length !== 16) {
  throw new Error(`Expected all 16 enemy configs, got ${ALL_ENEMY_IDS.length}`);
}

for (const id of ALL_ENEMY_IDS) {
  const cfg = ENEMY_CONFIGS[id];
  const e = new Enemy(cfg.id, 120, 140, 5);
  if (!e || e.hp <= 0 || e.score <= 0) {
    throw new Error(`Enemy config "${id}" failed instantiation`);
  }
}

const lm = new LevelManager();
for (let i = 1; i <= 50; i++) {
  const built = lm.buildLevelSpawnQueue(i);
  if (built.level.id !== i || !Array.isArray(built.queue) || built.queue.length === 0) {
    throw new Error(`Level ${i} failed spawn queue generation`);
  }
}

console.log('TEST PASSED: level-configs & 16 enemy configs');
