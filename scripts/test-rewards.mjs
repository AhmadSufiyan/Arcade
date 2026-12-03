import { createVmLoader, installTestBrowserGlobals } from './_vm-loader.mjs';

const map = installTestBrowserGlobals();
const loadMod = createVmLoader();

const { RewardSystem } = (await loadMod('src/systems/RewardSystem.js')).namespace;
const { CAMPAIGN_LEVELS } = (await loadMod('src/data/campaignLevels.js')).namespace;
const { SHIP_IDENTITIES } = (await loadMod('src/data/rewardConfigs.js')).namespace;
const { Storage } = (await loadMod('src/engine/Storage.js')).namespace;

map.clear();
const lvl5 = CAMPAIGN_LEVELS[4]; // Boss level 5 with Pulse Shot unlock & 300 first-clear credits

const firstClaim = RewardSystem.claimLevelRewards(lvl5, { noDamage: false, maxCombo: 6 });
if (!firstClaim.isFirstClear || firstClaim.credits !== 300 || !firstClaim.newlyUnlocked.includes('weapon:pulse_shot')) {
  throw new Error(`Expected first clear of L5 to grant 300 credits and Pulse Shot unlock, got ${JSON.stringify(firstClaim)}`);
}

const scrapAfterFirst = Storage.getScrap();
const replayClaim = RewardSystem.claimLevelRewards(lvl5, { noDamage: false, maxCombo: 6 });
if (replayClaim.isFirstClear || replayClaim.credits >= firstClaim.credits || replayClaim.newlyUnlocked.length !== 0) {
  throw new Error('Expected replay claim of L5 not to duplicate first-clear reward or unlocks');
}
if (Storage.getScrap() !== scrapAfterFirst + replayClaim.credits) {
  throw new Error('Expected replay claim credits to add once accurately');
}

// Verify all 4 distinct Ship Identities exist with valid trade-offs
for (const id of ['interceptor', 'striker', 'phantom', 'tank']) {
  const s = SHIP_IDENTITIES[id];
  if (!s || typeof s.hpMult !== 'number' || typeof s.dmgMult !== 'number' || typeof s.dashCdMult !== 'number') {
    throw new Error(`Ship identity "${id}" incomplete`);
  }
}

console.log('TEST PASSED: rewards & ship identities');
