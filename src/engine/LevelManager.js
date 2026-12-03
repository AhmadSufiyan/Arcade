import { CAMPAIGN_LEVELS, SECTORS, validateCampaignLevels } from '../data/campaignLevels.js';
import { getBossConfigById } from '../data/bossConfigs.js';

/**
 * Manages the 50 authored Campaign levels across 10 sectors,
 * validating schema integrity and providing level spawn/hazard specs.
 */
export class LevelManager {
  constructor() {
    validateCampaignLevels(CAMPAIGN_LEVELS);
    this.levels = CAMPAIGN_LEVELS;
    this.sectors = SECTORS;
    this.currentLevelId = 1;
  }

  getLevel(levelId = 1) {
    const clamped = Math.max(1, Math.min(50, Math.floor(Number(levelId) || 1)));
    return this.levels[clamped - 1];
  }

  setCurrentLevel(levelId, highestUnlocked = 50) {
    const maxAllowed = Math.max(1, Math.min(50, highestUnlocked));
    const next = Math.max(1, Math.min(maxAllowed, Math.floor(Number(levelId) || 1)));
    this.currentLevelId = next;
    return this.getLevel(next);
  }

  getSectorForLevel(levelId = 1) {
    const lvl = this.getLevel(levelId);
    return this.sectors.find((s) => s.sector === lvl.sector) || this.sectors[0];
  }

  /**
   * Build spawn queue entries for an authored Campaign level (including boss on 5th levels).
   */
  buildLevelSpawnQueue(levelId = this.currentLevelId) {
    const lvl = this.getLevel(levelId);
    const queue = [];

    if (lvl.boss) {
      queue.push({ type: 'boss', bossId: lvl.boss, levelId: lvl.id, delay: 0.9 });
    }

    for (const subWave of lvl.waves) {
      for (const spec of subWave.enemies) {
        const count = spec.count || 1;
        const formation = count >= 4 ? (spec.type === 'swarm_drone' ? 'v-shape' : 'wall') : count >= 2 && spec.type === 'viper' ? 'pincer' : undefined;
        queue.push({
          type: spec.type,
          count,
          formation,
          isElite: Boolean(spec.isElite),
          eliteTitle: spec.isElite ? `${spec.type.toUpperCase()} ELITE` : undefined,
          delay: lvl.boss ? 4.2 : Math.max(0.55, 1.1 - lvl.id * 0.008),
        });
      }
    }

    for (const hz of lvl.hazards || []) {
      if (hz === 'asteroid') {
        queue.unshift({ type: 'asteroid', count: 1, delay: 0.5 });
      }
    }

    return {
      level: lvl,
      bossConfig: lvl.boss ? getBossConfigById(lvl.boss) : null,
      queue,
      hazards: lvl.hazards || [],
    };
  }
}
