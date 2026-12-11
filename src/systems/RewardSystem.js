import { ACHIEVEMENTS } from '../data/rewardConfigs.js';
import { Storage } from '../engine/Storage.js';

/**
 * Coordinates hybrid rewards: one-time first-clear credits & unlocks,
 * smaller replay rewards, performance achievements, and codex updates.
 */
export class RewardSystem {
  /**
   * Claim completion rewards for a Campaign level without ever duplicating first-clear bonuses.
   */
  static claimLevelRewards(levelConfig, stats = {}) {
    if (!levelConfig || typeof levelConfig.id !== 'number') {
      return { credits: 0, isFirstClear: false, newlyUnlocked: [], completedSector: false, unlockedAchievements: [] };
    }

    const progress = Storage.getCampaignProgress();
    const levelId = levelConfig.id;
    const isFirstClear = !progress.completedLevels.includes(levelId);

    const baseCredits = isFirstClear
      ? levelConfig.rewards?.firstClearCredits || 100
      : levelConfig.rewards?.replayCredits || Math.round((levelConfig.rewards?.firstClearCredits || 100) * 0.35);

    const noDamageBonus = stats.noDamage ? Math.round(baseCredits * 0.25) : 0;
    const starsEarned = stats.noDamage ? 3 : (stats.maxCombo || 1) >= 6 ? 2 : 1;
    let totalCredits = baseCredits + noDamageBonus;

    Storage.addScrap?.(totalCredits);

    const newlyUnlocked = [];
    if (isFirstClear && Array.isArray(levelConfig.rewards?.unlocks)) {
      for (const token of levelConfig.rewards.unlocks) {
        if (Storage.unlockRewardToken(token)) {
          newlyUnlocked.push(token);
        }
      }
    }

    const updated = Storage.markLevelCompleted(levelId, levelConfig.sector, starsEarned);

    const worldNum = Math.ceil(levelId / 10);
    const starSummary = Storage.getWorldStarSummary?.(worldNum);
    if (starSummary) {
      if (starSummary.earned >= 15 && Storage.unlockRewardToken(`world_${worldNum}_15stars`)) {
        Storage.addScrap?.(250);
        totalCredits += 250;
        newlyUnlocked.push(`WORLD ${worldNum}: 15★ BONUS`);
      }
      if (starSummary.earned >= 30 && Storage.unlockRewardToken(`world_${worldNum}_30stars`)) {
        Storage.addScrap?.(600);
        totalCredits += 600;
        newlyUnlocked.push(`WORLD ${worldNum}: 30★ MASTER`);
      }
    }

    // Performance & milestone achievements
    const unlockedAchievements = [];
    const tryUnlockAch = (id) => {
      const def = ACHIEVEMENTS.find((a) => a.id === id);
      if (def && Storage.unlockAchievement(id)) {
        Storage.addScrap?.(def.credits || 0);
        unlockedAchievements.push(def);
      }
    };

    if (levelId >= 1) tryUnlockAch('first_clear');
    if (levelId >= 5) tryUnlockAch('frontier_boss');
    if (stats.noDamage) tryUnlockAch('no_damage_level');
    if ((stats.maxCombo || 1) >= 12) tryUnlockAch('combo_12');
    if (levelId >= 25) tryUnlockAch('sector_5_clear');
    if (levelId >= 50) tryUnlockAch('campaign_complete');

    return {
      credits: totalCredits,
      starsEarned,
      isFirstClear,
      newlyUnlocked,
      completedSector: Boolean(updated.newlyCompletedSector),
      unlockedAchievements,
      highestUnlockedLevel: updated.highestUnlockedLevel,
    };
  }
}
