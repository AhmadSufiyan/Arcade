import { getWaveSpawnSpec } from '../data/waveConfigs.js';

/**
 * Dynamic Threat & Difficulty Director
 * Models the 5-stage progressive arcade escalation alongside selectable
 * difficulty presets (easy | normal | hard | nightmare) and game modes (campaign | standard | survival | boss_rush | daily).
 */
export const DIFFICULTY_PRESETS = {
  cadet: {
    id: 'cadet',
    label: 'CADET',
    accent: '#38f2ff',
    hpMult: 0.72,
    speedMult: 0.86,
    projSpeedMult: 0.82,
    spawnRateMult: 0.78,
    eliteBonus: -0.10,
    dropBonus: 1.32,
    scoreMult: 0.75,
    concurrentOffset: -1,
    intervalOffset: 0.22,
    atomCdPresetMult: 0.78,
    bossBombPressureMult: 0.82,
    bossPatternMult: 0.86,
  },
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
    atomCdPresetMult: 0.85,
    bossBombPressureMult: 0.88,
    bossPatternMult: 0.92,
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
    atomCdPresetMult: 1.0,
    bossBombPressureMult: 1.0,
    bossPatternMult: 1.0,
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
    atomCdPresetMult: 1.18,
    bossBombPressureMult: 1.10,
    bossPatternMult: 1.10,
  },
  nightmare: {
    id: 'nightmare',
    label: 'NIGHTMARE',
    accent: '#ff385c',
    hpMult: 1.28,
    speedMult: 1.18,
    projSpeedMult: 1.16,
    spawnRateMult: 1.22,
    eliteBonus: 0.14,
    dropBonus: 0.72,
    scoreMult: 1.85,
    concurrentOffset: 2,
    intervalOffset: -0.14,
    atomCdPresetMult: 1.28,
    bossBombPressureMult: 1.24,
    bossPatternMult: 1.25,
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
  static computePerformanceScore(stats = {}) {
    const hpRatio = Math.max(0, Math.min(1, typeof stats.hpRatio === 'number' ? stats.hpRatio : 1.0));
    const dmgTaken = Math.max(0, Number(stats.recentDamageTaken) || 0);
    const dashSuccess = Math.max(0, Math.min(1, Number(stats.dashSuccessRate ?? 0.5)));
    const combo = Math.max(1, Number(stats.combo || 1));
    const accuracy = Math.max(0, Math.min(1, Number(stats.accuracy ?? 0.6)));
    const atomEff = Math.max(0, Math.min(1, Number(stats.atomEfficiency ?? 0.8)));

    // Weighted 0..100 performance score (high weight HP/damage, medium dash/combo/atom)
    let pts = 50;
    pts += (hpRatio - 0.55) * 44; // -24 .. +20
    pts -= Math.min(28, dmgTaken * 0.55);
    pts += (dashSuccess - 0.35) * 18;
    pts += Math.min(16, (combo - 1) * 1.4);
    pts += (accuracy - 0.4) * 10;
    pts += (atomEff - 0.5) * 10;
    return Math.max(0, Math.min(100, Math.round(pts)));
  }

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
        atomCooldownMult: 1.0,
        atomChargeBias: 0,
        bossBombPressure: 1.0,
        atomEfficiency: 1.0,
        band: 'FIXED',
      };
    }

    const deaths = Math.max(0, Number(perfStats.recentDeaths) || 0);
    const hpRatio = typeof perfStats.hpRatio === 'number' ? perfStats.hpRatio : 1.0;
    const comboPeak = Math.max(1, Number(perfStats.comboPeak ?? perfStats.combo ?? 1));
    const dmgTaken = Math.max(0, Number(perfStats.damageTakenThisWave) || 0);
    const waveNum = Math.max(1, Number(perfStats.wave) || 1);
    const atomsUsed = Math.max(0, Number(perfStats.atomsUsedThisWave) || 0);
    const bombsCleared = Math.max(0, Number(perfStats.bossBombsNeutralized) || 0);
    const bombsMissed = Math.max(0, Number(perfStats.bossBombsMissed) || 0);
    const atomEfficiency = atomsUsed > 0 ? Math.min(1, bombsCleared / atomsUsed) : 1.0;
    const expectedAtoms = waveNum < 5 ? 1 : waveNum < 10 ? 1.5 : 2;
    const atomOveruse = Boolean(perfStats.atomOveruse ?? (atomsUsed >= 2 && bombsCleared === 0 && atomsUsed > expectedAtoms + 0.25));

    let score = 0; // -2 (struggling) .. +2 (exceptional)
    if (deaths >= 2 || hpRatio < 0.25) score -= 1.5;
    else if (hpRatio < 0.45 || dmgTaken >= 45) score -= 0.75;

    if (comboPeak >= 10 && dmgTaken <= 10 && hpRatio >= 0.75) score += 1.5;
    else if (comboPeak >= 6 && hpRatio >= 0.55) score += 0.75;

    // Atom-aware performance adjustments (reward conservation & bomb counters, counter spam)
    if (atomOveruse || (atomsUsed >= 2 && atomEfficiency < 0.35)) {
      score += 0.45;
    } else if (atomsUsed === 0 && comboPeak >= 7 && hpRatio >= 0.65) {
      score += 0.35;
    }
    if (bombsMissed > 0) {
      score -= 0.45 * bombsMissed;
    }
    if (bombsCleared > 0 && atomEfficiency >= 0.8) {
      score += 0.20;
    }

    const clamp = (v, min, max) => Math.max(min, Math.min(max, Math.round(v * 1000) / 1000));
    const spawnBudgetMult = clamp(1.0 + score * 0.20, 0.75, 1.35);
    const eliteBonus = clamp(Math.max(0, score * 0.12), 0, 0.25);
    const enemySpeedMult = clamp(1.0 + score * 0.08, 0.90, 1.15);
    const projSpeedMult = clamp(1.0 + score * 0.07, 0.90, 1.15);
    const recoveryMult = clamp(1.0 - score * 0.14, 0.90, 1.25);
    const atomCooldownMult = clamp(1.0 + score * 0.12, 0.88, 1.28);
    const atomChargeBias = score >= 1.1 && (atomOveruse || atomsUsed >= 2) ? -1 : 0;
    const bossBombPressure = clamp(1.0 + score * 0.08, 0.85, 1.20);
    const band = score <= -1.2 ? 'EASE' : score < -0.3 ? 'SUPPORT' : score > 1.0 ? 'EXCEPTIONAL' : score > 0.4 ? 'STRONG' : 'TARGET';

    return {
      adaptiveEnabled: true,
      spawnBudgetMult,
      eliteBonus,
      enemySpeedMult,
      projSpeedMult,
      recoveryMult,
      atomCooldownMult,
      atomChargeBias,
      bossBombPressure,
      atomEfficiency: clamp(atomEfficiency, 0, 1),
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
    const adaptive = DifficultyDirector.computeAdaptiveBounds({ ...perfStats, wave: w }, mode.id, Boolean(perfStats.freezeAdaptation));

    const clamp = (v, min, max) => Math.max(min, Math.min(max, Math.round(v * 1000) / 1000));
    const atomCooldownMult = clamp((preset.atomCdPresetMult || 1.0) * adaptive.atomCooldownMult, 0.78, 1.50);
    const bossBombPressure = clamp((preset.bossBombPressureMult || 1.0) * adaptive.bossBombPressure, 0.82, 1.35);

    const lifetimeRuns = Number(perfStats.lifetimeRuns ?? 99);
    const isCadetEarlyWave = w <= 2 && lifetimeRuns < 3;
    const isSector1Intro = w <= 2 && mode.id !== 'daily' && mode.id !== 'boss_rush';
    const shipPowerFactor = Math.max(1.0, Math.min(1.12, Number(perfStats.shipPowerFactor) || 1.0));
    const skillRating = typeof perfStats.skillRating === 'number' ? Math.max(0, Math.min(1000, perfStats.skillRating)) : 500;
    const skillScale = w >= 6 && mode.id !== 'daily' && mode.id !== 'boss_rush'
      ? clamp(1.0 + ((skillRating - 500) / 500) * 0.08, 0.92, 1.08)
      : 1.0;
    const cadetEaseSpawn = isCadetEarlyWave ? 0.84 : isSector1Intro ? 0.90 : 1.0;
    const cadetEaseProj = isCadetEarlyWave ? 0.86 : isSector1Intro ? 0.92 : 1.0;

    const assistProjMult = mode.id === 'daily'
      ? 1.0
      : Math.max(0.65, Math.min(1.15, Number(perfStats.assistPrefs?.enemyProjSpeedMult) || 1.0));
    const isEndless = mode.id === 'survival' || mode.id === 'endless';
    const spawnRate = Math.min(1.65, (0.72 + Math.min(20, w - 1) * 0.032) * preset.spawnRateMult * (isEndless ? 1.08 : 1.0) * cadetEaseSpawn * shipPowerFactor * skillScale);
    const enemyHealth = Math.min(2.35, (1.0 + Math.min(22, w - 1) * 0.045) * preset.hpMult * (w >= 4 ? (1 + (shipPowerFactor - 1) * 0.5) : 1.0));
    const enemySpeed = Math.min(1.52, (1.0 + Math.min(24, w - 1) * 0.018) * preset.speedMult * adaptive.enemySpeedMult);
    const projectileSpeed = Math.min(1.45, (1.0 + Math.min(20, w - 1) * 0.020) * preset.projSpeedMult * adaptive.projSpeedMult * assistProjMult * cadetEaseProj * skillScale);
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
      assistProjMult,
      eliteChance,
      threatBudget,
      maxEnemies,
      atomCooldownMult,
      atomChargeBias: adaptive.atomChargeBias || 0,
      bossBombPressure,
      bossPatternMult: preset.bossPatternMult || 1.0,
      atomEfficiency: adaptive.atomEfficiency ?? 1.0,
      dropMult: preset.dropBonus * adaptive.recoveryMult * (mode.id === 'boss_rush' ? 0.72 : 1.0) * (stage.stage >= 5 ? 0.82 : 1.0),
      recoveryMult: (mode.id === 'boss_rush' ? 0.65 : stage.stage >= 5 ? 0.75 : 1.0) * adaptive.recoveryMult,
      scoreMult: preset.scoreMult,
    };
  }
}

/**
 * Computes live per-parameter scaling from (stage, wave, aggression [-1..+1]).
 * Used by both AdaptiveDirector and Enemy FSM behaviors.
 */
export function getDifficultyParams(stage = 1, wave = 1, aggression = 0) {
  const s = Math.max(1, Number(stage) || 1);
  const w = Math.max(1, Number(wave) || 1);
  const agg = Math.max(-1, Math.min(1, Number(aggression) || 0));
  const prog = Math.min(1, ((s - 1) * 5 + (w - 1)) / 24);

  return {
    speedMult: +Math.max(0.75, Math.min(1.55, 1 + 0.25 * prog + 0.14 * agg)).toFixed(3),
    diveSpeed: +Math.max(180, 240 + 95 * prog + 45 * agg).toFixed(1),
    strafeDuration: +Math.max(0.85, 2.1 - 0.55 * prog - 0.35 * agg).toFixed(3),
    attackCooldownMult: +Math.max(0.58, Math.min(1.35, 1.12 - 0.26 * prog - 0.18 * agg)).toFixed(3),
    burstCount: Math.max(1, Math.round(1 + prog * 2 + Math.max(0, agg))),
    projectileSpeed: +Math.max(165, 210 + 90 * prog + 35 * agg).toFixed(1),
    hpMult: +Math.max(0.75, Math.min(1.85, 1 + 0.45 * prog + 0.18 * agg)).toFixed(3),
    telegraphTime: +Math.max(0.24, 0.44 - 0.10 * prog - 0.06 * agg).toFixed(3),
    rushChance: +Math.max(0.05, Math.min(0.65, 0.14 + 0.22 * prog + 0.15 * agg)).toFixed(3),
    encircleTightness: +Math.max(0.6, Math.min(1.5, 0.85 + 0.30 * prog + 0.20 * agg)).toFixed(3),
  };
}

/**
 * Stateful live performance tracker & encounter-card wave request builder.
 * Continuously samples combat telemetry and nudges difficulty aggression (-1..+1).
 */
export class AdaptiveDirector {
  constructor() {
    this.aggression = 0;
    this.runSeedBase = ((Date.now() >>> 0) ^ 0x9e3779b9) >>> 0;
    this.forcedSeed = null;
    this.lastSeed = null;
    this.lastTargetThreat = 0;
    this.lastWaveRequest = null;
    this.rubberBand = {
      timer: 0,
      lowStreak: 0,
      highStreak: 0,
      lastPerfScore: 60,
      spawnMult: 1.0,
      projMult: 1.0,
      orbBias: 1.0,
      eliteShift: 0,
    };
    this.performance = {
      healthRatio: 1,
      recentDamageTaken: 0,
      killEfficiency: 1,
      dashSuccessRate: 0.5,
      atomEfficiency: 1,
      timeSinceLastHurt: 0,
      waveHistory: [],
    };
  }

  reset(seedBase = null) {
    this.aggression = 0;
    this.runSeedBase = seedBase != null ? (Number(seedBase) >>> 0) : (((Date.now() >>> 0) ^ 0x9e3779b9) >>> 0);
    this.forcedSeed = null;
    this.lastSeed = null;
    this.lastTargetThreat = 0;
    this.lastWaveRequest = null;
    this.rubberBand = {
      timer: 0,
      lowStreak: 0,
      highStreak: 0,
      lastPerfScore: 60,
      spawnMult: 1.0,
      projMult: 1.0,
      orbBias: 1.0,
      eliteShift: 0,
    };
    this.performance = {
      healthRatio: 1,
      recentDamageTaken: 0,
      killEfficiency: 1,
      dashSuccessRate: 0.5,
      atomEfficiency: 1,
      timeSinceLastHurt: 0,
      waveHistory: [],
    };
  }

  update(playerStats = {}, dt = 0.6) {
    const p = this.performance;
    if (playerStats.healthRatio !== undefined) {
      p.healthRatio = Math.max(0, Math.min(1, Number(playerStats.healthRatio) || 0));
    }
    if (playerStats.recentDamageTaken !== undefined) {
      p.recentDamageTaken = Math.max(0, Number(playerStats.recentDamageTaken) || 0);
    }
    if (playerStats.killEfficiency !== undefined) {
      p.killEfficiency = Math.max(0.2, Math.min(2.5, Number(playerStats.killEfficiency) || 1));
    }
    if (playerStats.dashSuccessRate !== undefined) {
      p.dashSuccessRate = Math.max(0, Math.min(1, Number(playerStats.dashSuccessRate) || 0));
    }
    if (playerStats.atomEfficiency !== undefined) {
      p.atomEfficiency = Math.max(0.2, Math.min(1.5, Number(playerStats.atomEfficiency) || 1));
    }
    if (playerStats.timeSinceLastHurt !== undefined) {
      p.timeSinceLastHurt = Math.max(0, Number(playerStats.timeSinceLastHurt) || 0);
    }

    let target = 0;
    target += (p.healthRatio - 0.65) * 1.1;
    target += Math.min(0.45, p.timeSinceLastHurt / 40);
    target += (p.dashSuccessRate - 0.4) * 0.5;
    target += (p.killEfficiency - 1.0) * 0.25;
    target += (p.atomEfficiency - 1.0) * 0.25;
    if (p.healthRatio < 0.4) {
      target -= (0.4 - p.healthRatio) * 2.0;
    }
    target -= Math.min(0.65, p.recentDamageTaken / 45);
    target = Math.max(-1, Math.min(1, target));

    const alpha = Math.max(0.05, Math.min(1, 0.22 * (Math.max(0.1, Number(dt) || 0.6) / 0.6)));
    this.aggression = Math.max(-1, Math.min(1, this.aggression + (target - this.aggression) * alpha));

    // Short-term 15-20s Performance Score rubber-band (Lite + Standard dynamic tiers, capped +-20%)
    const rb = this.rubberBand;
    if (rb && playerStats.modeId !== 'daily' && playerStats.modeId !== 'boss_rush') {
      rb.timer += Math.max(0, Number(dt) || 0);
      if (rb.timer >= 15.0) {
        rb.timer = 0;
        const pScore = DifficultyDirector.computePerformanceScore({
          hpRatio: p.healthRatio,
          recentDamageTaken: p.recentDamageTaken,
          dashSuccessRate: p.dashSuccessRate,
          combo: playerStats.combo || 1,
          accuracy: playerStats.accuracy ?? 0.6,
          atomEfficiency: p.atomEfficiency,
        });
        rb.lastPerfScore = pScore;
        const modeScale = playerStats.modeId === 'standard' ? 0.65 : 1.0;
        if (pScore < 35) {
          rb.lowStreak += 1;
          rb.highStreak = 0;
          if (rb.lowStreak >= 2) {
            rb.spawnMult = Math.max(0.80, +(1.0 - 0.15 * modeScale).toFixed(3));
            rb.projMult = Math.max(0.85, +(1.0 - 0.08 * modeScale).toFixed(3));
            rb.orbBias = Math.min(1.25, +(1.0 + 0.18 * modeScale).toFixed(3));
            rb.eliteShift = -0.05;
          }
        } else if (pScore > 70) {
          rb.highStreak += 1;
          rb.lowStreak = 0;
          if (rb.highStreak >= 2) {
            rb.spawnMult = Math.min(1.20, +(1.0 + 0.12 * modeScale).toFixed(3));
            rb.projMult = Math.min(1.15, +(1.0 + 0.06 * modeScale).toFixed(3));
            rb.orbBias = 1.0;
            rb.eliteShift = 0.04;
          }
        } else {
          rb.lowStreak = 0;
          rb.highStreak = 0;
          rb.spawnMult = +(rb.spawnMult + (1.0 - rb.spawnMult) * 0.5).toFixed(3);
          rb.projMult = +(rb.projMult + (1.0 - rb.projMult) * 0.5).toFixed(3);
          rb.orbBias = 1.0;
          rb.eliteShift = 0;
        }
      }
    }
    return this.aggression;
  }

  makeSeed(stage = 1, waveNumber = 1) {
    if (this.forcedSeed != null) {
      const s = Number(this.forcedSeed) >>> 0;
      this.forcedSeed = null;
      this.lastSeed = s;
      return s;
    }
    const s = Math.max(1, Math.floor(Number(stage) || 1));
    const w = Math.max(1, Math.floor(Number(waveNumber) || 1));
    let hash = (this.runSeedBase ^ Math.imul(s, 0x45d9f3b) ^ Math.imul(w, 0x27d4eb2d)) >>> 0;
    hash ^= hash >>> 15;
    hash = Math.imul(hash, 0x2c1b3c6d) >>> 0;
    hash ^= hash >>> 12;
    this.lastSeed = hash >>> 0;
    return this.lastSeed;
  }

  getWaveRequest(stage = 1, waveNumber = 1, options = {}) {
    const s = Math.max(1, Math.floor(Number(stage) || 1));
    const w = Math.max(1, Math.floor(Number(waveNumber) || 1));
    const p = this.performance;

    let targetThreat = (6 + (s - 1) * 5 + (w - 1) * 2.4) * (1 + 0.22 * this.aggression);
    if (p.healthRatio < 0.35) {
      targetThreat *= 0.75;
    }
    if (p.timeSinceLastHurt > 18) {
      targetThreat *= 1.12;
    }

    const requiredTags = s === 1 && w <= 2 ? ['teaching'] : [];
    const forbiddenTags = w < 5 && !options.isBossWave ? ['boss'] : [];
    const seed = options.seed != null ? (Number(options.seed) >>> 0) : this.makeSeed(s, w);
    this.lastSeed = seed;
    this.lastTargetThreat = +targetThreat.toFixed(2);

    const req = {
      stage: s,
      wave: w,
      waveNumber: w,
      targetThreat: this.lastTargetThreat,
      aggression: +this.aggression.toFixed(3),
      seed,
      requiredTags,
      forbiddenTags,
      allowRecovery: p.healthRatio < 0.45,
      maxSimultaneous: Math.min(11, Math.max(4, Math.round(4 + w * 0.45 + Math.max(0, this.aggression) * 1.5))),
      durationBudget: Math.min(28, 12 + w * 0.8),
      difficultyParams: getDifficultyParams(s, w, this.aggression),
    };
    this.lastWaveRequest = req;
    return req;
  }

  onWaveEnd(summary = {}) {
    this.performance.waveHistory.push({
      wave: summary.wave || 1,
      healthRatio: summary.healthRatio ?? this.performance.healthRatio,
      damageTaken: summary.damageTaken || 0,
      clearTime: summary.clearTime || 0,
      aggression: +this.aggression.toFixed(3),
    });
    if (this.performance.waveHistory.length > 12) {
      this.performance.waveHistory.shift();
    }
    if (typeof summary.healthRatio === 'number') {
      if (summary.healthRatio < 0.3) {
        this.aggression = Math.max(-1, this.aggression - 0.15);
      } else if (summary.healthRatio > 0.82 && (summary.damageTaken || 0) <= 10) {
        this.aggression = Math.min(1, this.aggression + 0.08);
      }
    }
  }
}
