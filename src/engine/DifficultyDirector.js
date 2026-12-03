/**
 * Dynamic Threat & Difficulty Director
 * Models the 5-stage progressive arcade escalation alongside selectable
 * difficulty presets (normal | hard | nightmare) and game modes (standard | survival | boss_rush).
 */
export const DIFFICULTY_PRESETS = {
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
  },
};

export const GAME_MODES = {
  standard: { id: 'standard', label: 'ARCADE', desc: 'Progressive Stages & Bosses' },
  survival: { id: 'survival', label: 'SURVIVAL', desc: 'Continuous Threat Escalation' },
  boss_rush: { id: 'boss_rush', label: 'BOSS RUSH', desc: 'Back-to-Back Boss Gauntlet' },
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
   * Compute balanced wave multipliers + threat budget without letting spawnRate and projSpeed spiral together.
   */
  static evaluateWave(wave = 1, difficultyId = 'normal', modeId = 'standard', perfStats = {}) {
    const w = Math.max(1, Math.floor(wave || 1));
    const stage = DifficultyDirector.getStageForWave(w);
    const preset = DifficultyDirector.getPreset(difficultyId);
    const mode = DifficultyDirector.getMode(modeId);

    // Smooth performance adjustment based on combo & wave HP ratio
    const comboPeak = perfStats.comboPeak ?? perfStats.combo ?? 1;
    const hpRatio = typeof perfStats.hpRatio === 'number' ? perfStats.hpRatio : 1;
    const skillFactor = 1 + Math.min(0.22, Math.max(0, comboPeak - 3) * 0.018) - (hpRatio < 0.35 ? 0.10 : 0);

    const spawnRate = Math.min(2.15, (1.0 + Math.min(18, w - 1) * 0.055) * preset.spawnRateMult * (mode.id === 'survival' ? 1.15 : 1.0));
    const enemyHealth = Math.min(2.35, (1.0 + Math.min(22, w - 1) * 0.045) * preset.hpMult);
    const enemySpeed = Math.min(1.68, (1.0 + Math.min(18, w - 1) * 0.032) * preset.speedMult);
    const projectileSpeed = Math.min(1.52, (1.0 + Math.min(20, w - 1) * 0.022) * preset.projSpeedMult);
    const eliteChance = Math.min(0.38, Math.max(0, (w - 4) * 0.025) + preset.eliteBonus);

    const threatBudget = Math.round(
      (stage.threatBudgetBase + w * 2.5) * preset.hpMult * Math.max(0.85, Math.min(1.25, skillFactor))
    );
    const maxEnemies = Math.min(
      32,
      Math.floor((7 + stage.stage * 3 + Math.min(10, w * 0.6)) * (mode.id === 'survival' ? 1.15 : 1.0))
    );

    return {
      wave: w,
      stage,
      preset,
      mode,
      spawnRate,
      enemyHealth,
      enemySpeed,
      projectileSpeed,
      eliteChance,
      threatBudget,
      maxEnemies,
      dropMult: preset.dropBonus * (mode.id === 'boss_rush' ? 0.72 : 1.0) * (stage.stage >= 5 ? 0.82 : 1.0),
      recoveryMult: mode.id === 'boss_rush' ? 0.65 : stage.stage >= 5 ? 0.75 : 1.0,
      scoreMult: preset.scoreMult,
    };
  }
}
