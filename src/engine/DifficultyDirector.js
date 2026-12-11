import { getWaveSpawnSpec } from '../data/waveConfigs.js';

/**
 * Dynamic Threat & Difficulty Director
 * Models the 5-stage progressive arcade escalation alongside selectable
 * difficulty presets (easy | normal | hard | nightmare) and game modes (campaign | standard | survival | boss_rush | daily).
 */
export const DIFFICULTY_PRESETS = {
  easy: {
    id: 'easy',
    label: 'EASY',
    accent: '#42ff9e',
    hpMult: 0.86,
    speedMult: 0.92,
    projSpeedMult: 0.90,
    spawnRateMult: 0.85,
    eliteBonus: -0.06,
    dropBonus: 1.2,
    scoreMult: 0.85,
    concurrentOffset: -1,
    intervalOffset: 0.15,
  },
  normal: {
    id: 'normal',
    label: 'NORMAL',
    accent: '#43eaff',
    hpMult: 1.0,
    speedMult: 1.0,
    projSpeedMult: 1.0,
    spawnRateMult: 1.0,
    eliteBonus: 0.0,
    dropBonus: 1.0,
    scoreMult: 1.0,
    concurrentOffset: 0,
    intervalOffset: 0,
  },
  hard: {
    id: 'hard',
    label: 'HARD',
    accent: '#ffbe4d',
    hpMult: 1.24,
    speedMult: 1.12,
    projSpeedMult: 1.10,
    spawnRateMult: 1.14,
    eliteBonus: 0.08,
    dropBonus: 0.85,
    scoreMult: 1.35,
    concurrentOffset: 1,
    intervalOffset: -0.10,
  },
  nightmare: {
    id: 'nightmare',
    label: 'NIGHTMARE',
    accent: '#ff385c',
    hpMult: 1.52,
    speedMult: 1.22,
    projSpeedMult: 1.18,
    spawnRateMult: 1.26,
    eliteBonus: 0.16,
    dropBonus: 0.68,
    scoreMult: 1.85,
    concurrentOffset: 2,
    intervalOffset: -0.14,
  },
};

export const GAME_MODES = {
  campaign: { id: 'campaign', label: 'CAMPAIGN', desc: '50-Level Sector Progression' },
  standard: { id: 'standard', label: 'ARCADE', desc: 'Progressive Stages & Bosses' },
  endless: { id: 'endless', label: 'ENDLESS', desc: 'Continuous Threat Escalation' },
  survival: { id: 'survival', label: 'SURVIVAL', desc: 'Continuous Threat Escalation' },
  boss_rush: { id: 'boss_rush', label: 'BOSS RUSH', desc: 'Back-to-Back Boss Gauntlet' },
  daily: { id: 'daily', label: 'DAILY', desc: 'Fixed-Seed Challenge' },
};

export const PROGRESSION_STAGES = [
  {
    stage: 1,
    name: 'WARM-UP',
    minWave: 1,
    maxWave: 2,
    intensity: 'EASY',
    color: '#42ff9e',
    threatBudgetBase: 14,
  },
  {
    stage: 2,
    name: 'PRESSURE',
    minWave: 3,
    maxWave: 5,
    intensity: 'NORMAL',
    color: '#43eaff',
    threatBudgetBase: 24,
  },
  {
    stage: 3,
    name: 'DANGER ZONE',
    minWave: 6,
    maxWave: 9,
    intensity: 'HARD',
    color: '#ffbe4d',
    threatBudgetBase: 36,
  },
  {
    stage: 4,
    name: 'SURVIVAL',
    minWave: 10,
    maxWave: 14,
    intensity: 'VERY HARD',
    color: '#f97316',
    threatBudgetBase: 50,
  },
  {
    stage: 5,
    name: 'AETHER NIGHTMARE',
    minWave: 15,
    maxWave: Infinity,
    intensity: 'EXTREME',
    color: '#ff385c',
    threatBudgetBase: 68,
  },
];

export class DifficultyDirector {
  static getStageForWave(wave = 1) {
    const w = Math.max(1, Math.floor(wave || 1));
    for (let i = PROGRESSION_STAGES.length - 1; i >= 0; i--) {
      if (w >= PROGRESSION_STAGES[i].minWave) return PROGRESSION_STAGES[i];
    }
    return PROGRESSION_STAGES[0];
  }

  static getPreset(difficultyId = 'normal') {
    return DIFFICULTY_PRESETS[difficultyId] || DIFFICULTY_PRESETS.normal;
  }

  static getMode(modeId = 'standard') {
    return GAME_MODES[modeId] || GAME_MODES.standard;
  }

  /**
   * Section 8 bounded adaptive difficulty adjustment with freeze on Daily Challenge & Boss Rush.
   */
  static computeAdaptiveBounds(perfStats = {}, modeId = 'campaign', freezeAdaptation = false) {
    if (modeId === 'daily' || modeId === 'boss_rush' || freezeAdaptation) {
      return {
        adaptiveEnabled: false,
        spawnBudgetMult: 1.0,
        eliteBonus: 0.0,
        enemySpeedMult: 1.0,
        projSpeedMult: 1.0,
        recoveryMult: 1.0,
        band: 'FIXED',
      };
    }

    const deaths = Math.max(0, Number(perfStats.recentDeaths) || 0);
    const hpRatio = typeof perfStats.hpRatio === 'number' ? perfStats.hpRatio : 1.0;
    const comboPeak = Math.max(1, Number(perfStats.comboPeak ?? perfStats.combo ?? 1));
    const dmgTaken = Math.max(0, Number(perfStats.damageTakenThisWave) || 0);

    let score = 0; // -2 (struggling) .. +2 (exceptional)
    if (deaths >= 2 || hpRatio < 0.25) score -= 1.5;
    else if (hpRatio < 0.45 || dmgTaken >= 45) score -= 0.75;

    if (comboPeak >= 10 && dmgTaken <= 10 && hpRatio >= 0.75) score += 1.5;
    else if (comboPeak >= 6 && hpRatio >= 0.55) score += 0.75;

    const clamp = (v, min, max) => Math.max(min, Math.min(max, Math.round(v * 1000) / 1000));
    const spawnBudgetMult = clamp(1.0 + score * 0.20, 0.75, 1.35);
    const eliteBonus = clamp(Math.max(0, score * 0.12), 0, 0.25);
    const enemySpeedMult = clamp(1.0 + score * 0.08, 0.90, 1.15);
    const projSpeedMult = clamp(1.0 + score * 0.07, 0.90, 1.15);
    const recoveryMult = clamp(1.0 - score * 0.14, 0.90, 1.25);
    const band = score <= -1.2 ? 'EASE' : score < -0.3 ? 'SUPPORT' : score > 1.0 ? 'EXCEPTIONAL' : score > 0.4 ? 'STRONG' : 'TARGET';

    return {
      adaptiveEnabled: true,
      spawnBudgetMult,
      eliteBonus,
      enemySpeedMult,
      projSpeedMult,
      recoveryMult,
      band,
    };
  }

  /**
   * Compute balanced wave multipliers + threat budget without letting spawnRate and projSpeed spiral together.
   */
  static evaluateWave(wave = 1, difficultyId = 'normal', modeId = 'standard', perfStats = {}) {
    const w = Math.max(1, Math.floor(wave || 1));
    const stage = DifficultyDirector.getStageForWave(w);
    const preset = DifficultyDirector.getPreset(difficultyId);
    const mode = DifficultyDirector.getMode(modeId);
    const adaptive = DifficultyDirector.computeAdaptiveBounds(perfStats, mode.id, Boolean(perfStats.freezeAdaptation));

    const isEndless = mode.id === 'survival' || mode.id === 'endless';
    const spawnRate = Math.min(1.65, (0.72 + Math.min(20, w - 1) * 0.032) * preset.spawnRateMult * (isEndless ? 1.08 : 1.0));
    const enemyHealth = Math.min(2.35, (1.0 + Math.min(22, w - 1) * 0.045) * preset.hpMult);
    const enemySpeed = Math.min(1.52, (1.0 + Math.min(24, w - 1) * 0.018) * preset.speedMult * adaptive.enemySpeedMult);
    const projectileSpeed = Math.min(1.45, (1.0 + Math.min(20, w - 1) * 0.020) * preset.projSpeedMult * adaptive.projSpeedMult);
    const eliteChance = Math.min(0.40, Math.max(0, (w - 4) * 0.024) + preset.eliteBonus + adaptive.eliteBonus);

    const rawBudget = (stage.threatBudgetBase + w * 2.2) * preset.hpMult * adaptive.spawnBudgetMult;
    const threatBudget = Math.max(10, Math.min(110, Math.round(rawBudget)));
    const spec = getWaveSpawnSpec(w);
    const maxEnemies = Math.max(
      4,
      Math.min(10, spec.maxConcurrent + (preset.concurrentOffset || 0) + (isEndless ? 1 : 0))
    );

    return {
      wave: w,
      stage,
      preset,
      mode,
      adaptive,
      spawnRate,
      enemyHealth,
      enemySpeed,
      projectileSpeed,
      eliteChance,
      threatBudget,
      maxEnemies,
      dropMult: preset.dropBonus * adaptive.recoveryMult * (mode.id === 'boss_rush' ? 0.72 : 1.0) * (stage.stage >= 5 ? 0.82 : 1.0),
      recoveryMult: (mode.id === 'boss_rush' ? 0.65 : stage.stage >= 5 ? 0.75 : 1.0) * adaptive.recoveryMult,
      scoreMult: preset.scoreMult,
    };
  }
}
