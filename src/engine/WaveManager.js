import { AdaptiveDirector, DifficultyDirector, getDifficultyParams } from './DifficultyDirector.js';
import { Storage } from './Storage.js';
import { LevelManager } from './LevelManager.js';
import { ModeManager } from './ModeManager.js';
import { ThreatBudget } from './ThreatBudget.js';
import { buildDirectorWaveQueue, ENEMY_THREAT_COSTS, generateWave } from '../systems/EnemyPatterns.js';
import { CLIMAX_EVENT_LIBRARY, getWaveConfig, getWaveIdentity, getWaveSpawnSpec } from '../data/waveConfigs.js';

/**
 * Pure difficulty curve helper based on wave number and player performance.
 * @param {number} wave
 * @param {number} [comboPeak]
 * @param {number} [scoreThisWave]
 * @returns {number}
 */
export function getWaveDifficulty(wave, comboPeak = 0, scoreThisWave = 0) {
  const w = Math.max(1, Number(wave) || 1);
  const effW = w <= 14 ? w : 14 + Math.sqrt(w - 14) * 2.05;
  const d = 1 + 0.135 * Math.pow(effW - 1, 1.18);
  const p = 1 + Math.min(0.40, (comboPeak || 0) / 45 + (scoreThisWave || 0) / 22000);
  return d * p;
}

/**
 * Exact per-wave kill quota backed by WAVE_SPAWN_TABLE (W1-20: 28..70, W21+: <=82).
 * @param {number} wave
 * @returns {number}
 */
export function getWaveKillQuota(wave) {
  return getWaveSpawnSpec(wave).quota;
}

/**
 * Group-based wave spawn pacing settings so longer waves stay fair and readable.
 * @param {number} wave
 */
export function getSpawnSettings(wave) {
  const w = Math.max(1, Math.floor(Number(wave) || 1));
  return {
    groupSize: Math.min(4 + Math.floor(w * 0.6), 9),
    groupDelay: w <= 2 ? 1.85 : Math.max(1.8 - w * 0.06, 0.9),
    initialDelay: w <= 2 ? 1.45 : 1.2,
    maxSimultaneous: 8 + Math.floor(w * 0.9),
  };
}

/**
 * Compute full wave tuning suite (difficulty, spawn rate, max enemies, elite chance,
 * HP/DMG/speed/proj scaling, pattern complexity, drop scarcity, and repair formula).
 * @param {number} wave
 * @param {number} [comboPeak]
 * @param {number} [scoreThisWave]
 * @param {number|null} [overrideDifficulty]
 */
export function getWaveTuning(wave, comboPeak = 0, scoreThisWave = 0, overrideDifficulty = null, isBossRush = false) {
  const w = Math.max(1, Number(wave) || 1);
  const effW = w <= 14 ? w : 14 + Math.sqrt(w - 14) * 2.05;
  const d = 1 + 0.135 * Math.pow(effW - 1, 1.18);
  const p = 1 + Math.min(0.40, (comboPeak || 0) / 45 + (scoreThisWave || 0) / 22000);
  const D = overrideDifficulty !== null && overrideDifficulty > 0 ? overrideDifficulty : d * p;

  const spawnRate = Math.min(3.5, 0.7 + 0.22 * Math.pow(effW, 0.92) + 0.12 * (effW > 5 ? effW - 5 : 0));
  const maxEnemies = Math.min(30, Math.floor(6 + 2.8 * Math.pow(effW, 0.85) + (w >= 8 ? 4 : 0)));
  const eliteChance = Math.min(0.45, 0.05 + 0.028 * Math.min(w, 20));

  const armorRamp = w > 6 ? 1 + Math.pow((w - 6) / 14, 1.35) * 1.15 : 1.0;
  const enemyHP = 18 * Math.pow(D, 1.1) * armorRamp;
  const enemyDMG = Math.min(26, 8 * Math.pow(D, 0.55));
  const tableSpec = getWaveSpawnSpec(w);
  const speedMult = w === 1 ? 1.07 : w === 2 ? 1.06 : Math.min(1.45, tableSpec.speed || 1.07);
  const projSpeed = Math.min(5.6, 2.8 + 0.13 * effW);
  const projSpeedScale = projSpeed / 2.8;

  const projectilesPerAttack = Math.min(6, Math.floor(1 + 0.48 * Math.pow(effW, 0.72)));
  const complexPatternChance = Math.min(0.65, 0.08 + 0.04 * Math.min(w, 16));
  const homingStrength = Math.min(0.75, 0.15 + 0.035 * Math.min(w, 18));

  const dropChance = Math.max(0.09, 0.185 - 0.0075 * w);
  const hpOrbWeight = Math.max(0.24, 0.45 - 0.014 * w);
  const multiplierOrbWeight = Math.max(0.15, 0.35 - 0.015 * w);

  const baseRepair = 18;
  const repairAmount = Math.floor(baseRepair * (1.1 - 0.04 * Math.min(w, 12)));

  const isMiniBossWave = w % 3 === 0 && w >= 3 && w % 10 !== 0;
  // Boss / Mini-Boss TTK Scaling: first encounter takes >= 20s of sustained bullet fire, +5s per new Boss level
  const bossTierStep = isBossRush
    ? Math.max(0, w - 1)
    : Math.max(0, Math.floor(Math.max(0, w - 3) / 2));
  const targetBossTtkSec = 20 + bossTierStep * 5;
  const estPlayerDps = (165 + Math.max(0, effW - 1) * 32) * (1 + Math.max(0, w - 1) * 0.05);
  const multiStreamFactor = w >= 6 ? 1 + Math.min(1.8, (w - 5) * 0.045) : 1.0;
  const bossHP = Math.round(estPlayerDps * multiStreamFactor * targetBossTtkSec * (isMiniBossWave ? 0.9 : 1.0));
  const bossDamageMult = Math.min(6.5, (1.35 + 0.06 * effW) * 2.5);
  const bossPhases = Math.min(4, 1 + Math.floor((w - 1) / 4));

  return {
    w,
    d,
    p,
    D,
    spawnRate,
    spawnInterval: 1 / spawnRate,
    maxEnemies,
    eliteChance,
    enemyHP,
    enemyDMG,
    speedMult,
    projSpeed,
    projSpeedScale,
    projectilesPerAttack,
    complexPatternChance,
    homingStrength,
    dropChance,
    hpOrbWeight,
    multiplierOrbWeight,
    repairAmount,
    isMiniBossWave,
    bossHP,
    bossDamageMult,
    bossPhases,
  };
}

/**
 * Coordinates wave escalation, enemy spawn budgets, formation clusters,
 * and every-3rd-wave Mini-Boss / Apex Boss encounters.
 */
export class WaveManager {
  constructor() {
    this.wave = 1;
    this.isBossWave = false;
    this.bannerTimer = 0;
    this.intermissionTimer = 0;
    this.waveClearedData = null;

    this._spawnQueue = [];
    this._spawnTimer = 0;
    this._bossSpawned = false;
    this._deferredBossEntry = null;
    this._wavePool = [];
    this.currentWaveKills = 0;
    this.currentWaveQuota = getWaveKillQuota(1);
    this.spawnSettings = getSpawnSettings(1);
    this.waveConfig = getWaveConfig(1);
    this.waveConfigName = this.waveConfig.name;
    this.encounterPattern = this.waveConfig.encounterType;
    this.announcementText = this.waveConfig.announcement;

    this.pressureSpikePending = false;
    this.pressureSpikeAlert = 0;
    this.waveTimer = 0;
    this.anomaly = null;
    this.anomalyAlertTimer = 0;
    this._waveMaxBatches = 0;
    this.densityScale = 1.0;
    this.difficultyMode = 'normal';
    this.gameMode = 'standard';
    this.levelManager = new LevelManager();
    this.modeManager = new ModeManager();
    this.currentLevelConfig = null;
    this.currentBossConfig = null;
    this.directorEval = DifficultyDirector.evaluateWave(1, 'normal', 'standard');
    this.stage = this.directorEval.stage;
    this.tuning = getWaveTuning(1, 0, 0);
    this.rerolledWave = false;
    this.adaptiveDirector = new AdaptiveDirector();
    this.lastWavePlan = null;
    this.lastWaveSeed = null;
    this.selectedCards = [];
    this.lastDifficultyParams = getDifficultyParams(1, 1, 0);
  }

  updateAdaptiveMetrics(metrics = {}, dt = 0.6) {
    this.adaptiveDirector?.update(metrics, dt);
    this.lastDifficultyParams = getDifficultyParams(
      this.stage?.stage || 1,
      this.wave || 1,
      this.adaptiveDirector?.aggression || 0
    );
    if (this._waveTuningBase) {
      const rb = this.adaptiveDirector?.rubberBand;
      if (rb && this.tuning) {
        this.tuning.spawnInterval = Math.max(0.50, +(this._waveTuningBase.spawnInterval / Math.max(0.75, rb.spawnMult || 1)).toFixed(3));
        this.tuning.projSpeedScale = +(this._waveTuningBase.projSpeedScale * (rb.projMult || 1)).toFixed(3);
        this.tuning.dropChance = Math.min(0.45, +(this._waveTuningBase.dropChance * (rb.orbBias || 1)).toFixed(3));
        this.tuning.eliteChance = Math.max(0, Math.min(0.45, +(this._waveTuningBase.eliteChance + (rb.eliteShift || 0)).toFixed(3)));
      }
    }
    return this.lastDifficultyParams;
  }

  getDifficultyParams() {
    this.lastDifficultyParams = getDifficultyParams(
      this.stage?.stage || 1,
      this.wave || 1,
      this.adaptiveDirector?.aggression || 0
    );
    if (this._waveTuningBase) {
      const rb = this.adaptiveDirector?.rubberBand;
      if (rb && this.tuning) {
        this.tuning.spawnInterval = Math.max(0.50, +(this._waveTuningBase.spawnInterval / Math.max(0.75, rb.spawnMult || 1)).toFixed(3));
        this.tuning.projSpeedScale = +(this._waveTuningBase.projSpeedScale * (rb.projMult || 1)).toFixed(3);
        this.tuning.dropChance = Math.min(0.45, +(this._waveTuningBase.dropChance * (rb.orbBias || 1)).toFixed(3));
        this.tuning.eliteChance = Math.max(0, Math.min(0.45, +(this._waveTuningBase.eliteChance + (rb.eliteShift || 0)).toFixed(3)));
      }
    }
    return this.lastDifficultyParams;
  }

  onWaveCompleted(summary = {}) {
    this.adaptiveDirector?.onWaveEnd(summary);
  }

  replayLastWaveSeed() {
    if (this.lastWaveSeed == null) return null;
    const seed = this.lastWaveSeed;
    this._recentCardIds = Array.isArray(this._prevRecentCardIds) ? [...this._prevRecentCardIds] : [];
    this.adaptiveDirector.forcedSeed = seed;
    this.startWave(this.wave || 1);
    return seed;
  }

  setRunConfig(difficultyMode = 'normal', gameMode = 'standard', dailyDateStr = null) {
    this.difficultyMode = difficultyMode || 'normal';
    this.gameMode = gameMode || 'standard';
    this.modeManager.setMode(this.gameMode, dailyDateStr);
  }

  reset() {
    this.wave = 1;
    this.isBossWave = false;
    this.bannerTimer = 0;
    this.intermissionTimer = 0;
    this.waveClearedData = null;
    this._spawnQueue = [];
    this._spawnTimer = 0;
    this._bossSpawned = false;
    this._deferredBossEntry = null;
    this._wavePool = [];
    this.currentWaveKills = 0;
    this.currentWaveQuota = getWaveKillQuota(1);
    this.spawnSettings = getSpawnSettings(1);
    this.waveConfig = getWaveConfig(1);
    this.waveConfigName = this.waveConfig.name;
    this.encounterPattern = this.waveConfig.encounterType;
    this.announcementText = this.waveConfig.announcement;
    this.pressureSpikePending = false;
    this.pressureSpikeAlert = 0;
    this.waveTimer = 0;
    this.anomaly = null;
    this.anomalyAlertTimer = 0;
    this._waveMaxBatches = 0;
    this.densityScale = 1.0;
    this.directorEval = DifficultyDirector.evaluateWave(1, this.difficultyMode, this.gameMode);
    this.stage = this.directorEval.stage;
    this.tuning = getWaveTuning(1, 0, 0);
    this.rerolledWave = false;
    this.adaptiveDirector?.reset();
    this.lastWavePlan = null;
    this.lastWaveSeed = null;
    this.selectedCards = [];
    this.lastDifficultyParams = getDifficultyParams(1, 1, 0);
  }

  getWaveProgress(activeEnemyCount = 0, boss = null) {
    if (this.currentWaveQuota > 0 && (this.currentWaveKills > 0 || activeEnemyCount > 0)) {
      const killProg = Math.min(1, this.currentWaveKills / this.currentWaveQuota);
      if (this.isBossWave && boss && boss.maxHp > 0) {
        const bossProg = Math.max(0, Math.min(1, 1 - boss.hp / boss.maxHp));
        return Math.max(0.04, Math.min(1, killProg * 0.55 + bossProg * 0.45));
      }
      return Math.max(0.04, killProg);
    }
    if (this.isBossWave && boss && boss.maxHp > 0) {
      return Math.max(0, Math.min(1, 1 - boss.hp / boss.maxHp));
    }
    if (this._spawnQueue.length > this._waveMaxBatches) {
      this._waveMaxBatches = this._spawnQueue.length;
    }
    if (this._waveMaxBatches > 0) {
      const done = Math.max(0, this._waveMaxBatches - this._spawnQueue.length);
      return Math.max(0.04, Math.min(1, done / this._waveMaxBatches));
    }
    return activeEnemyCount === 0 ? 1 : 0.75;
  }

  registerKill(count = 1) {
    const quota = Math.max(1, this.currentWaveQuota || getWaveKillQuota(this.wave));
    this.currentWaveKills = Math.min(quota, (this.currentWaveKills || 0) + Math.max(1, count));
    return {
      kills: this.currentWaveKills,
      quota,
      reachedQuota: this.currentWaveKills >= quota,
    };
  }

  registerBossKill() {
    const quota = Math.max(1, this.currentWaveQuota || getWaveKillQuota(this.wave));
    this.currentWaveKills = quota;
    this._spawnQueue.length = 0;
    this._deferredBossEntry = null;
  }

  /**
   * Immediately satisfy the current wave's kill quota and clear pending spawns
   * so superweapons (e.g., Tsar Bomba) transition cleanly to the next wave.
   */
  completeCurrentWave() {
    const quota = Math.max(1, this.currentWaveQuota || getWaveKillQuota(this.wave));
    this.currentWaveKills = quota;
    this._spawnQueue.length = 0;
    this._deferredBossEntry = null;
    if (this.isBossWave) {
      this._bossSpawned = true;
    }
  }

  startWave(waveNumber, perfStats = {}) {
    this.wave = waveNumber;
    const isCampaign = this.gameMode === 'campaign' && waveNumber <= 50;
    const isBossRush = this.gameMode === 'boss_rush';
    const isEndless = this.gameMode === 'survival' || this.gameMode === 'endless';
    this.currentLevelConfig = null;
    this.currentBossConfig = null;

    if (isCampaign) {
      const built = this.levelManager.buildLevelSpawnQueue(waveNumber);
      this.currentLevelConfig = built.level;
      this.currentBossConfig = built.bossConfig;
      this.isBossWave = Boolean(built.level.boss);
      this._preBuiltCampaignQueue = built.queue;
    } else {
      this._preBuiltCampaignQueue = null;
      const isMiniBoss = !isBossRush && !isEndless && waveNumber === 3;
      this.isBossWave = isBossRush
        ? true
        : isEndless
          ? waveNumber % 5 === 0
          : isMiniBoss || waveNumber % 5 === 0;
    }
    this.bannerTimer = this.isBossWave ? 2.25 : 1.85;
    this.bannerMaxTimer = this.bannerTimer;
    this.intermissionTimer = 0;
    this.waveClearedData = null;
    this._spawnQueue = [];
    if (this.gameMode === 'daily') {
      const dailySeed = Storage.getDailyChallenge?.()?.seed || 1;
      this._dailyRng = Storage.createSeededRng?.((dailySeed ^ (waveNumber * 2654435761)) >>> 0) || null;
    } else {
      this._dailyRng = null;
    }
    const assistPrefs = this.gameMode === 'daily' ? null : Storage.getAssistPrefs?.();
    const lifetimeRuns = Storage.getCareerStats?.()?.totalRuns || 0;
    const skillRating = Storage.getPlayerSkillRating?.() ?? 500;
    this.directorEval = DifficultyDirector.evaluateWave(
      waveNumber,
      this.difficultyMode || 'normal',
      this.gameMode || 'standard',
      { ...perfStats, assistPrefs, lifetimeRuns, skillRating }
    );
    this.stage = this.directorEval.stage;
    const preset = this.directorEval.preset;
    const baseTuning = getWaveTuning(
      waveNumber,
      perfStats.comboPeak ?? perfStats.combo ?? 0,
      perfStats.scoreThisWave ?? 0,
      null,
      isBossRush
    );
    const tableSpec = getWaveSpawnSpec(waveNumber);
    const mixBoost = Math.max(0, preset.eliteBonus || 0);
    const tableEliteChance = Math.max(0, Math.min(0.45, ((tableSpec.mix?.elite || 0) / 100) + mixBoost));
    this.tuning = {
      ...baseTuning,
      spawnRate: Math.round((1 / Math.max(0.55, tableSpec.interval + (preset.intervalOffset || 0))) * 100) / 100,
      spawnInterval: Math.max(0.55, tableSpec.interval + (preset.intervalOffset || 0)),
      maxEnemies: this.directorEval.maxEnemies || tableSpec.maxConcurrent,
      eliteChance: tableEliteChance,
      enemyHP: baseTuning.enemyHP * preset.hpMult,
      speedMult: Math.min(1.62, baseTuning.speedMult * preset.speedMult),
      projSpeedScale: baseTuning.projSpeedScale * preset.projSpeedMult * (this.directorEval.assistProjMult || 1.0),
      dropChance: Math.max(0.07, baseTuning.dropChance * this.directorEval.dropMult),
      repairAmount: Math.round(baseTuning.repairAmount * this.directorEval.recoveryMult),
      difficultyMode: this.difficultyMode,
      gameMode: this.gameMode,
      threatBudget: this.directorEval.threatBudget,
      stageName: this.stage.name,
      spawnSpec: tableSpec,
    };
    this._waveTuningBase = {
      spawnInterval: this.tuning.spawnInterval,
      projSpeedScale: this.tuning.projSpeedScale,
      dropChance: this.tuning.dropChance,
      eliteChance: this.tuning.eliteChance,
    };
    this.waveConfig = getWaveConfig(waveNumber);
    this.waveConfigName = this.waveConfig.name;
    this.encounterPattern = isBossRush ? 'BOSS' : this.waveConfig.encounterType;
    this.isBreatherWave = Boolean(tableSpec.isBreather);
    this.identity = this.waveConfig.identity || getWaveIdentity(waveNumber, this.waveConfig);
    this.climaxEventId = (!this.isBreatherWave && !this.isBossWave) ? (this.identity?.climaxEvent || null) : null;
    this.climaxTriggered = false;
    this.activeClimaxEvent = null;
    this.pendingClimaxEvent = null;
    this.waveRole = this.isBossWave
      ? (waveNumber % 10 === 0 ? 'SECTOR_BOSS' : 'MINI_BOSS')
      : tableSpec.isBreather
        ? 'BREATHER'
        : this.encounterPattern === 'AMBUSH'
          ? 'AMBUSH'
          : this.encounterPattern === 'SNIPER'
            ? 'SNIPER_CORRIDOR'
            : this.encounterPattern === 'ELITE'
              ? 'ELITE_PACK'
              : waveNumber === 1
                ? 'TEACH'
                : 'STANDARD';
    this.announcementText = this.waveConfig.announcement;
    this.spawnSettings = getSpawnSettings(waveNumber);
    this.currentWaveKills = 0;
    this.currentWaveQuota = isBossRush ? 1 : getWaveKillQuota(waveNumber);
    this._deferredBossEntry = null;
    this._spawnTimer = this.isBossWave ? 0.6 : 0.25;
    this._bossSpawned = false;
    this.pressureSpikePending = waveNumber >= 2 && !this.isBossWave && !tableSpec.isBreather;
    this.pressureSpikeAlert = 0;
    this.waveTimer = 0;
    this._waveMaxBatches = 0;
    this.rerolledWave = false;
    this._clutchReliefGranted = false;
    this._hotStreakBonusGranted = false;
    this.liveCombatMetrics = { hpRatio: 1, atomCount: 1, combo: 1 };
    this.specialtyObjective = null;
    if (!this.isBossWave && this.gameMode !== 'campaign') {
      if (waveNumber >= 4 && (tableSpec.isBreather || (waveNumber % 4 === 0 && waveNumber % 8 !== 0))) {
        this.specialtyObjective = { kind: 'harvest_surge', label: 'HARVEST SURGE // CRYSTAL METEORS & COURIER', triggered: false };
      } else if (!tableSpec.isBreather && waveNumber >= 7 && waveNumber % 7 === 0) {
        this.specialtyObjective = { kind: 'courier_sprint', label: 'COURIER SPRINT // BONUS LOOT RUN', triggered: false };
      } else if (!tableSpec.isBreather && waveNumber >= 8 && waveNumber % 8 === 0) {
        this.specialtyObjective = { kind: 'elite_duel', label: 'ELITE DUEL // HIGH BOUNTY SQUAD', triggered: false };
      }
    }

    // Expose Final Difficulty D as densityScale (supports both d*p curve & bonus escalation)
    this.densityScale = Math.round(this.tuning.D * 100) / 100;

    // Sector Anomalies (Waves 4+, non-boss encounters)
    this.anomaly = null;
    this.anomalyAlertTimer = 0;
    this.activeWeather = null;
    this._weatherTriggeredThisWave = false;
    if (this.specialtyObjective?.kind === 'harvest_surge') {
      this.anomaly = {
        id: 'harvest_surge',
        name: 'HARVEST SURGE',
        desc: 'CRYSTAL METEOR SHOWER + GOLD COURIER // BONUS SCRAP & ORBS',
        color: '#42ff9e',
      };
      this.anomalyAlertTimer = 2.6;
    } else if (waveNumber >= 4 && !this.isBossWave) {
      const anomalyRoll = waveNumber % 5 === 0 ? 4 : (waveNumber % 3);
      if (anomalyRoll === 4) {
        const fifthModes = [
          {
            id: 'double_speed',
            name: 'DOUBLE SPEED',
            desc: 'OVERCLOCKED SECTOR // ENEMY THRUSTERS +22%, DROP RATE +25%',
            color: '#f59e0b',
          },
          {
            id: 'gravity_well',
            name: 'GRAVITY WELL',
            desc: 'GRAVITIC SHEAR // PULL FIELDS ACTIVE, SCRAP VALUE +30%',
            color: '#c084fc',
          },
        ];
        this.anomaly = fifthModes[(Math.floor(waveNumber / 5)) % fifthModes.length];
        this.anomalyAlertTimer = 2.6;
      } else if (anomalyRoll === 1) {
        this.anomaly = {
          id: 'solar_flare',
          name: 'SOLAR FLARE',
          desc: 'RADIATION SURGE // ENEMY SPEED +15%, SCORE +25%',
          color: '#f97316',
        };
        this.anomalyAlertTimer = 2.4;
      } else if (anomalyRoll === 2) {
        this.anomaly = {
          id: 'emp_nebula',
          name: 'EMP NEBULA',
          desc: 'IONIZED NEBULA // SHIELD SLOWER, DASH COOLDOWN -20%',
          color: '#a855f7',
        };
        this.anomalyAlertTimer = 2.4;
      } else {
        this.anomaly = {
          id: 'swarm_breach',
          name: 'SWARM BREACH',
          desc: 'SUBSPACE RIFT // HIGH-DENSITY FORMATIONS, POWER ORBS +30%',
          color: '#38f2ff',
        };
        this.anomalyAlertTimer = 2.4;
      }
    }

    // Build hybrid procedural encounter-card wave metadata + live DifficultyParams
    if (!Array.isArray(this._recentCardIds)) this._recentCardIds = [];
    this._prevRecentCardIds = [...this._recentCardIds];
    const adaptiveReq = this.adaptiveDirector.getWaveRequest(
      this.stage?.stage || 1,
      waveNumber,
      {
        isBossWave: this.isBossWave,
        recentCardIds: this._recentCardIds.slice(-10),
        seed: this.gameMode === 'daily' && this._dailyRng ? Math.floor(this._dailyRng() * 0xffffffff) : undefined,
      }
    );
    const cardPlan = generateWave({ ...adaptiveReq, recentCardIds: this._recentCardIds.slice(-10) });
    this.lastWavePlan = cardPlan;
    this.lastWaveSeed = cardPlan.seed;
    this.selectedCards = cardPlan.selectedCards || [];
    for (const sc of this.selectedCards) {
      if (sc?.id) this._recentCardIds.push(sc.id);
    }
    if (this._recentCardIds.length > 14) {
      this._recentCardIds = this._recentCardIds.slice(-14);
    }
    this.lastDifficultyParams = adaptiveReq.difficultyParams;

    // Campaign 50-level authored progression (strictly bounded by ThreatBudget)
    if (this._preBuiltCampaignQueue) {
      this._spawnQueue = ThreatBudget.trimQueueToBudget(
        this._preBuiltCampaignQueue,
        this.directorEval.threatBudget,
        ENEMY_THREAT_COSTS
      );
      return;
    }

    // Data-driven Wave Progression Queue from waveConfigs.js (Waves 1-10 + escalating 11+ cycles)
    const cfg = this.waveConfig || getWaveConfig(waveNumber);

    if (this.gameMode === 'boss_rush') {
      this._spawnQueue = buildDirectorWaveQueue(waveNumber, this.directorEval);
      return;
    }

    if (this.isBossWave) {
      this._spawnQueue.push({ type: 'boss', delay: 0.9 });
      if (waveNumber <= 10 || waveNumber % 2 === 1) {
        for (const entry of cfg.enemies) {
          this._spawnQueue.push({ ...entry });
        }
      } else {
        const variant = waveNumber % 4;
        if (variant === 0) {
          this._spawnQueue.push({ type: 'commander', isElite: true, eliteTitle: 'WARLORD', count: 1, delay: 3.0 });
          this._spawnQueue.push({ type: 'repair_drone', count: 2, delay: 3.6 });
          this._spawnQueue.push({ type: 'artillery', count: 2, delay: 4.1 });
        } else if (variant === 1) {
          this._spawnQueue.push({ type: 'phase_enemy', isElite: true, eliteTitle: 'VOID STALKER', count: 2, delay: 3.1 });
          this._spawnQueue.push({ type: 'sniper', count: 2, delay: 3.7 });
          this._spawnQueue.push({ type: 'mirror_drone', count: 2, delay: 4.2 });
        } else if (variant === 2) {
          this._spawnQueue.push({ type: 'elite-destroyer', count: 1, eliteTitle: 'APEX WARDEN', delay: 3.2 });
          this._spawnQueue.push({ type: 'burner', count: 3, delay: 3.6 });
          this._spawnQueue.push({ type: 'splitter', count: 2, delay: 4.2 });
        } else {
          this._spawnQueue.push({ type: 'bomber', count: 3, delay: 3.1 });
          this._spawnQueue.push({ type: 'mine_layer', count: 2, delay: 3.7 });
          this._spawnQueue.push({ type: 'elite-viper', count: 2, formation: 'pincer', delay: 4.1 });
        }
      }
      return;
    }

    if (waveNumber <= 10 && !(this.gameMode === 'survival' || this.gameMode === 'endless')) {
      for (const entry of cfg.enemies) {
        this._spawnQueue.push({ ...entry, difficultyParams: adaptiveReq.difficultyParams });
      }
      if (waveNumber === 1 && this.densityScale >= 1.1) {
        this._spawnQueue.push({ type: 'charger', count: 1, delay: 0.8, difficultyParams: adaptiveReq.difficultyParams });
      }
      if (waveNumber === 2 && this.densityScale >= 1.12) {
        this._spawnQueue.push({ type: 'sniper', count: 1, delay: 0.95, difficultyParams: adaptiveReq.difficultyParams });
      }
      // Append curated encounter-card reinforcement pattern cleanly behind the wave vanguard
      if (Array.isArray(cardPlan?.spawns) && cardPlan.spawns.length > 0) {
        for (const cSpawn of cardPlan.spawns.slice(0, 3)) {
          this._spawnQueue.push({ ...cSpawn, difficultyParams: adaptiveReq.difficultyParams });
        }
      }
      if (!tableSpec.isBreather && waveNumber >= 5) {
        const freshUnit = waveNumber === 5 ? 'pulse_beacon' : waveNumber === 7 ? 'gravity_anchor' : waveNumber === 10 ? 'rail_battery' : null;
        if (freshUnit) {
          this._spawnQueue.push({ type: freshUnit, count: 1, delay: 1.0, difficultyParams: adaptiveReq.difficultyParams });
        }
      }
      return;
    }

    // Deep Space Nightmare (Waves 11+, or Endless Wave 5+) combining Encounter Cards + Threat Director
    if (waveNumber >= 11 || ((this.gameMode === 'survival' || this.gameMode === 'endless') && waveNumber >= 5)) {
      const directorQueue = buildDirectorWaveQueue(waveNumber, this.directorEval);
      const cardSpawns = Array.isArray(cardPlan?.spawns) ? cardPlan.spawns : [];
      const blended = [];
      const maxLen = Math.max(directorQueue.length, cardSpawns.length);
      for (let i = 0; i < maxLen; i++) {
        if (i < cardSpawns.length) blended.push({ ...cardSpawns[i], difficultyParams: adaptiveReq.difficultyParams });
        if (i < directorQueue.length) blended.push({ ...directorQueue[i], difficultyParams: adaptiveReq.difficultyParams });
      }
      if (!tableSpec.isBreather && waveNumber >= 5 && !blended.some((b) => ['pulse_beacon', 'gravity_anchor', 'rail_battery', 'swarm_queen'].includes(b.type))) {
        const poolTypes = ['pulse_beacon'];
        if (waveNumber >= 7) poolTypes.push('gravity_anchor');
        if (waveNumber >= 10) poolTypes.push('rail_battery');
        if (waveNumber >= 12) poolTypes.push('swarm_queen');
        const pickedFresh = poolTypes[(waveNumber + (this.stage?.stage || 1)) % poolTypes.length];
        blended.splice(Math.min(2, blended.length), 0, {
          type: pickedFresh,
          count: 1,
          delay: 0.95,
          difficultyParams: adaptiveReq.difficultyParams,
        });
      }
      this._spawnQueue = ThreatBudget.trimQueueToBudget(
        blended,
        this.directorEval.threatBudget,
        ENEMY_THREAT_COSTS
      );
      return;
    }

    // Fallback explicit waveConfig population + encounter cards
    for (const entry of cfg.enemies) {
      this._spawnQueue.push({ ...entry, difficultyParams: adaptiveReq.difficultyParams });
    }
    if (Array.isArray(cardPlan?.spawns)) {
      for (const cSpawn of cardPlan.spawns.slice(0, 2)) {
        this._spawnQueue.push({ ...cSpawn, difficultyParams: adaptiveReq.difficultyParams });
      }
    }
  }

  /**
   * Short tactical director insight for Wave Clear / Run Results screens.
   */
  getDirectorTacticalComment(metrics = {}) {
    const aggr = Number(this.adaptiveDirector?.aggression || 0);
    const accuracy = Number(metrics.accuracy ?? 100);
    const wave = Math.max(1, Number(this.wave) || 1);
    if (aggr >= 0.35) {
      return `DIRECTOR: HIGH PRECISION COMBAT — ESCALATING W${wave + 1} PATTERNS`;
    }
    if (aggr <= -0.25) {
      return 'DIRECTOR: BREATHER SUPPLY LANE GRANTED — STABILIZE SHIELD';
    }
    if (accuracy >= 75) {
      return 'DIRECTOR: CLEAN EVASION VECTOR — MIXING FLANK & RING SALVOS';
    }
    return `DIRECTOR: SECTOR ${this.stage?.stage || 1} THREAT CALIBRATED FOR WAVE ${wave + 1}`;
  }

  /**
   * Title subtitle for Wave banners.
   * @param {number} [targetWave]
   */
  getWaveSubtitle(targetWave = this.wave) {
    if (this.gameMode === 'campaign' && targetWave <= 50) {
      const lvl = this.levelManager.getLevel(targetWave);
      if (lvl) {
        return lvl.boss
          ? `SECTOR ${lvl.sector}: ${lvl.sectorName.toUpperCase()} // BOSS: ${lvl.name.toUpperCase()}`
          : `S${lvl.sector}-L${lvl.id}: ${lvl.sectorName.toUpperCase()} — ${lvl.name.toUpperCase()}`;
      }
    }
    const isBoss = targetWave === 3 || targetWave % 5 === 0;
    if (isBoss) {
      if (targetWave === 3) return 'WARNING: MINI-BOSS // FRACTAL WARDEN & HEAVY ASSAULT';
      if (targetWave % 10 === 5) return 'ELITE ASSAULT // VESPER THE PHASE WEAVER';
      if (targetWave % 10 === 0) {
        const mult = Math.pow(5, Math.floor(targetWave / 10));
        return `SECTOR BOSS INCOMING // OBLIVION OVERLORD (${mult}X POWER)`;
      }
      return 'WARNING: APEX DREADNOUGHT DETECTED';
    }
    const spec = getWaveSpawnSpec(targetWave);
    if (spec?.isBreather) {
      return `BREATHER SECTOR // RECOVER & COLLECT ORBS`;
    }
    const wCfg = getWaveConfig(targetWave);
    if (wCfg?.name) {
      return `${wCfg.name} [${wCfg.encounterType}]`;
    }
    return `SECTOR HAZARD LEVEL ${targetWave}`;
  }

  /**
   * Live combat metrics fed from Game._updatePlaying for final-quarter adaptive relief/streak squads.
   */
  setLiveCombatMetrics({ hpRatio = 1, atomCount = 1, combo = 1 } = {}) {
    this.liveCombatMetrics = {
      hpRatio: Math.max(0, Math.min(1, Number(hpRatio) || 0)),
      atomCount: Math.max(0, Number(atomCount) || 0),
      combo: Math.max(1, Number(combo) || 1),
    };
  }

  /**
   * Returns a concise 3-step preview of upcoming waves (NOW -> NEXT -> UPCOMING)
   * so players can time Atom / Tsar Bomba saves ahead of Boss or Breather waves.
   */
  getUpcomingRoadmap(fromWave = this.wave, count = 3) {
    const out = [];
    const startW = Math.max(1, Math.floor(Number(fromWave) || 1));
    const isCamp = this.gameMode === 'campaign';
    const isRush = this.gameMode === 'boss_rush';
    const isEndless = this.gameMode === 'survival' || this.gameMode === 'endless';
    for (let i = 0; i < count; i++) {
      const w = startW + i;
      if (isCamp && w <= 50) {
        const lvl = this.levelManager.getLevel(w);
        const spec = getWaveSpawnSpec(w);
        const isMajor = Boolean(lvl?.boss && w % 10 === 0);
        const isMini = Boolean(lvl?.boss && !isMajor);
        const kind = isMajor ? 'boss' : isMini ? 'miniboss' : spec?.isBreather ? 'breather' : 'normal';
        const tag = isMajor ? 'BOSS' : isMini ? 'MINI-BOSS' : spec?.isBreather ? 'BREATHER' : (lvl?.name || 'ASSAULT').split(' ')[0].toUpperCase();
        const accent = isMajor ? '#ff385c' : isMini ? '#f472d0' : spec?.isBreather ? '#42ff9e' : '#38f2ff';
        out.push({ wave: w, tag, kind, accent });
        continue;
      }
      const isBoss = isRush || (isEndless ? w % 5 === 0 : (w === 3 || w % 5 === 0));
      const spec = getWaveSpawnSpec(w);
      const isMajor = isBoss && w % 10 === 0;
      const isMini = isBoss && !isMajor;
      const isCourier = !isBoss && !spec?.isBreather && w >= 7 && w % 7 === 0;
      const isDuel = !isBoss && !spec?.isBreather && !isCourier && w >= 8 && w % 8 === 0;
      const kind = isMajor ? 'boss' : isMini ? 'miniboss' : spec?.isBreather ? 'breather' : (isCourier || isDuel) ? 'special' : 'normal';
      const wCfg = getWaveConfig(w);
      const tag = isMajor
        ? 'BOSS'
        : isMini
          ? 'MINI-BOSS'
          : spec?.isBreather
            ? 'BREATHER'
            : isCourier
              ? 'COURIER'
              : isDuel
                ? 'ELITE DUEL'
                : (wCfg?.encounterType || 'ASSAULT');
      const accent = isMajor
        ? '#ff385c'
        : isMini
          ? '#f472d0'
          : spec?.isBreather
            ? '#42ff9e'
            : (isCourier || isDuel)
              ? '#fbbf24'
              : '#38f2ff';
      out.push({ wave: w, tag, kind, accent });
    }
    return out;
  }

  _buildThemeClimaxSquad(waveNumber, encounterPattern, climaxEventId = null) {
    if (climaxEventId === 'pincer_surge') {
      return [
        { type: waveNumber >= 7 ? 'elite-viper' : 'charger', count: 2, formation: 'pincer', ambushFlank: true, isElite: waveNumber >= 5, eliteTitle: 'PINCER VIPER', delay: 0.45 },
      ];
    }
    if (climaxEventId === 'elite_drop') {
      return [
        { type: waveNumber >= 8 ? 'elite-destroyer' : 'elite-drone', count: 1, isElite: true, eliteTitle: waveNumber >= 8 ? 'APEX OVERLORD' : 'APEX VANGUARD', delay: 0.5 },
        { type: 'shielded', count: 1, delay: 0.7 },
      ];
    }
    if (climaxEventId === 'mine_pulse') {
      return [
        { type: 'mine_layer', count: 2, delay: 0.45 },
        { type: 'bomber', count: 1, delay: 0.65 },
      ];
    }
    if (climaxEventId === 'phase_rift') {
      return [
        { type: 'phase_enemy', count: 2, isElite: waveNumber >= 6, eliteTitle: 'RIFT STALKER', delay: 0.45 },
        { type: 'sniper', count: 1, delay: 0.7 },
      ];
    }
    if (climaxEventId === 'support_kill') {
      return [
        { type: 'commander', count: 1, isElite: true, eliteTitle: 'FLEET COMMANDER', delay: 0.45 },
        { type: 'repair_drone', count: 2, delay: 0.65 },
      ];
    }
    if (climaxEventId === 'asteroid_storm') {
      return [
        { type: 'asteroid', count: 4, delay: 0.35 },
      ];
    }
    if (climaxEventId === 'power_rain') {
      // Spawns light targets; Game.js drops bonus orbs on climax trigger
      return [
        { type: 'scout', count: 3, formation: 'v-shape', delay: 0.5 },
      ];
    }
    if (encounterPattern === 'SNIPER') {
      return [
        { type: 'shielded', count: 1, delay: 0.45 },
        { type: 'sniper', count: 2, formation: 'pincer', delay: 0.65 },
      ];
    }
    if (encounterPattern === 'ARMORED') {
      return [
        { type: 'carrier', count: 1, delay: 0.5 },
        { type: 'heavy', count: 1, delay: 0.7 },
      ];
    }
    if (encounterPattern === 'SWARM') {
      return [
        { type: 'swarmer', count: 4, formation: 'v-shape', delay: 0.45 },
        { type: 'commander', count: 1, delay: 0.75 },
      ];
    }
    if (encounterPattern === 'ELITE') {
      return [
        { type: 'elite-drone', count: 2, formation: 'pincer', delay: 0.55 },
        { type: 'phase_enemy', count: 1, delay: 0.75 },
      ];
    }
    return [
      { type: 'swarmer', count: 4, formation: 'v-shape', delay: 0.5 },
      { type: 'charger', count: 2, formation: 'pincer', delay: 0.7 },
    ];
  }

  /**
   * Short label for HUD top-center readout.
   */
  getWaveShortLabel() {
    if (this.isBossWave) {
      if (this.wave % 10 === 5) return 'PHASE WEAVER';
      if (this.wave % 10 === 0) return 'SECTOR BOSS';
      if (this.wave === 3) return 'MINI-BOSS';
      return 'BOSS FIGHT';
    }
    if (this.specialtyObjective?.kind === 'courier_sprint') return 'COURIER SPRINT';
    if (this.specialtyObjective?.kind === 'elite_duel') return 'ELITE DUEL';
    const spec = getWaveSpawnSpec(this.wave);
    if (spec?.isBreather) return 'BREATHER';
    return this.waveConfig?.encounterType || 'HAZARD';
  }

  getWaveRoleLabel() {
    return this.waveRole || this.getWaveShortLabel();
  }

  /**
   * Reroll remaining non-boss wave queue into an alternate tactical composition.
   */
  rerollWaveComposition() {
    if (this.isBossWave) return false;
    const altPools = [
      [
        { type: 'swarmer', count: 6, formation: 'v-shape', delay: 0.65 },
        { type: 'orbiter', count: 3, formation: 'circle', delay: 0.9 },
        { type: 'charger', count: 2, formation: 'pincer', delay: 0.95 },
      ],
      [
        { type: 'shielded', count: 2, delay: 0.7 },
        { type: 'sniper', count: 2, delay: 0.95 },
        { type: 'splitter', count: 2, delay: 0.85 },
      ],
      [
        { type: 'artillery', count: 1, delay: 0.8 },
        { type: 'carrier', count: 2, delay: 0.9 },
        { type: 'swarmer', count: 5, formation: 'wall', delay: 0.75 },
      ],
    ];
    const pick = altPools[Math.floor(Math.random() * altPools.length)];
    this._spawnQueue = pick.map((e) => ({ ...e }));
    this._waveMaxBatches = this._spawnQueue.length;
    this._spawnTimer = 0.45;
    this.rerolledWave = true;
    return true;
  }

  _buildWaveFallbackPool() {
    const spec = getWaveSpawnSpec(this.wave);
    const mix = spec.mix || { scout: 50, fast: 30, elite: 15, special: 5 };
    const scoutCount = Math.max(2, Math.round(((mix.scout || 0) / 100) * 6));
    const fastCount = Math.round(((mix.fast || 0) / 100) * 4);
    const eliteCount = Math.round(((mix.elite || 0) / 100) * 3);
    const specialCount = Math.round(((mix.special || 0) / 100) * 2);
    const out = [];
    if (scoutCount > 0) {
      out.push({ type: 'swarmer', count: Math.min(4, scoutCount), formation: spec.pattern === 'v-lanes' ? 'v-shape' : 'wall', delay: 0.3 });
    }
    if (fastCount > 0) {
      out.push({ type: 'charger', count: Math.min(3, fastCount), formation: 'pincer', ambushFlank: spec.pattern?.includes('opposite'), delay: 0.3 });
    }
    if (eliteCount > 0) {
      out.push({ type: this.wave >= 8 ? 'elite-viper' : 'heavy', count: Math.min(2, eliteCount), isElite: this.wave >= 3, delay: 0.35 });
    }
    if (specialCount > 0) {
      const specials = ['shielded', 'sniper', 'bomber', 'repair_drone', 'mirror_drone'];
      out.push({ type: specials[this.wave % specials.length], count: Math.min(2, specialCount), delay: 0.35 });
    }
    if (out.length > 0) return out;
    return [
      { type: 'scout', count: 3, formation: 'wall' },
      { type: 'charger', count: 2, formation: 'pincer' },
    ];
  }

  _replenishWaveQueue() {
    if (!this._wavePool || this._wavePool.length === 0) {
      this._wavePool = this._buildWaveFallbackPool();
    }
    for (const entry of this._wavePool) {
      this._spawnQueue.push({ ...entry });
    }
  }

  /**
   * Compute live formation-burst pacing limits driven by WAVE_SPAWN_TABLE + difficulty hooks + Sawtooth breathing.
   */
  getLiveSpawnPacing(wave = this.wave, waveTimer = this.waveTimer, playerPowerMult = 1.0) {
    const w = Math.max(1, Math.floor(wave || 1));
    const spec = getWaveSpawnSpec(w);
    const preset = this.directorEval?.preset || DifficultyDirector.getPreset(this.difficultyMode || 'normal');
    const isBoss = Boolean(this.isBossWave);
    const isBreatherWave = Boolean(spec.isBreather) && !isBoss;
    const inBreatherWindow = !isBoss && (waveTimer % 15) >= 10;

    const rawCap = Math.max(4, Math.min(14, spec.maxConcurrent + (preset.concurrentOffset || 0)));
    let maxConcurrent = rawCap;
    if (inBreatherWindow) {
      maxConcurrent = Math.max(3, Math.floor(maxConcurrent * 0.6));
    }

    const pScale = Math.max(1.0, Math.min(1.18, Number(playerPowerMult) || 1.0));
    let spawnInterval = Math.max(0.50, (spec.interval + (preset.intervalOffset || 0)) / pScale);
    if (inBreatherWindow) spawnInterval += 0.5;

    const burstCap = w <= 10 ? 3 : 4;
    return {
      maxConcurrent,
      spawnInterval: Math.round(spawnInterval * 100) / 100,
      burstCap,
      inBreatherWindow,
      isBreatherWave,
      pattern: spec.pattern,
    };
  }

  /**
   * Advance wave spawning logic with Kill Quota + groupDelay pacing.
   * @param {number} dt
   * @param {number} activeEnemyCount
   * @param {boolean} activeBossAlive
   * @param {(entry: {type: string, count?: number, formation?: string, isElite?: boolean, eliteTitle?: string}) => void} onSpawn
   * @param {(nextWave: number, healBonus?: number) => void} onWaveCleared
   */
  getWorldAccent(wave = this.wave) {
    const accents = ['#43eaff', '#818cf8', '#c084fc', '#fbbf24', '#ff3df2'];
    const w = Math.max(1, Number(wave) || 1);
    const worldIdx = this.gameMode === 'campaign'
      ? Math.min(4, Math.floor((w - 1) / 10))
      : (Math.floor((w - 1) / 4) % 5);
    return { worldIdx, accent: accents[worldIdx] || accents[0] };
  }

  update(dt, activeEnemyCount, activeBossAlive, onSpawn, onWaveCleared) {
    if (this.bannerTimer > 0) {
      this.bannerTimer = Math.max(0, this.bannerTimer - dt);
    }
    if (this.pressureSpikeAlert > 0) {
      this.pressureSpikeAlert = Math.max(0, this.pressureSpikeAlert - dt);
    }
    if (this.anomalyAlertTimer > 0) {
      this.anomalyAlertTimer = Math.max(0, this.anomalyAlertTimer - dt);
    }
    if (this.activeWeather) {
      this.activeWeather.timer = Math.max(0, (this.activeWeather.timer || 0) - dt);
      if (this.activeWeather.timer <= 0) {
        this.activeWeather = null;
      }
    }
    this.waveTimer += dt;
    if (!this._weatherTriggeredThisWave && !this.isBossWave && this.wave >= 3 && this.wave % 3 === 0 && this.waveTimer >= 5.0 && this.intermissionTimer <= 0) {
      this._weatherTriggeredThisWave = true;
      const weatherPool = [
        { id: 'solar_overcharge', label: 'SOLAR OVERCHARGE', desc: '+20% SHOT POWER (9s)', color: '#fbbf24' },
        { id: 'chrono_drift', label: 'CHRONO DRIFT', desc: 'ENEMY BOLTS -16% SPEED (9s)', color: '#38f2ff' },
        { id: 'ion_magnetism', label: 'ION MAGNETISM', desc: '2X LOOT PULL FIELD (9s)', color: '#42ff9e' },
      ];
      const pick = weatherPool[(Math.floor(this.wave / 3) - 1) % weatherPool.length];
      this.activeWeather = { ...pick, timer: 9.5, maxTimer: 9.5, announced: false };
    }

    // Cache non-boss archetype pool from the wave's initial distinct roster
    if ((!this._wavePool || this._wavePool.length === 0) && this._spawnQueue.length > 0) {
      this._wavePool = this._buildWaveFallbackPool();
    }

    // Active intermission transition takes precedence over spawning
    if (this.intermissionTimer > 0) {
      this.intermissionTimer -= dt;
      if (this.waveClearedData) {
        this.waveClearedData.timer = Math.max(0, this.intermissionTimer);
      }
      if (this.intermissionTimer <= 0) {
        const bonus = this.waveClearedData?.healBonus ?? 0;
        this.waveClearedData = null;
        onWaveCleared(this.wave + 1, bonus);
      }
      return;
    }

    const quotaMet = (this.currentWaveKills || 0) >= (this.currentWaveQuota || 1);
    const waveCompleteReady = this.isBossWave
      ? (this._bossSpawned && !activeBossAlive && (quotaMet || activeEnemyCount === 0))
      : quotaMet;

    if (waveCompleteReady) {
      this._spawnQueue.length = 0;
      if (activeEnemyCount === 0 && !activeBossAlive) {
        const healBonus = 0;
        const interDur = this.isBossWave ? 1.4 : 1.1;
        this.intermissionTimer = interDur;
        const nextWave = this.wave + 1;
        this.waveClearedData = {
          wave: this.wave,
          nextWave,
          nextSubtitle: this.getWaveSubtitle(nextWave),
          healBonus,
          bossEliminated: Boolean(this.isBossWave),
          timer: interDur,
          maxTimer: interDur,
        };
      }
      return;
    }

    if (this.activeClimaxEvent && this.activeClimaxEvent.timer > 0) {
      this.activeClimaxEvent.timer = Math.max(0, this.activeClimaxEvent.timer - dt);
      if (this.activeClimaxEvent.timer === 0) {
        this.activeClimaxEvent = null;
      }
    }

    // Mid-Wave Theme-Matched Climax Burst (skipped on breather & boss waves)
    const quotaProgress = this.currentWaveQuota > 0 ? this.currentWaveKills / this.currentWaveQuota : 0;
    if (
      this.pressureSpikePending &&
      (this.waveTimer >= 8.5 || quotaProgress >= 0.45) &&
      this._spawnQueue.length <= 3 &&
      activeEnemyCount <= 5 &&
      !this.isBossWave &&
      !this.isBreatherWave
    ) {
      this.pressureSpikePending = false;
      this.pressureSpikeAlert = 2.4;
      this.climaxTriggered = true;
      const cDef = this.climaxEventId ? CLIMAX_EVENT_LIBRARY[this.climaxEventId] : null;
      if (cDef) {
        this.activeClimaxEvent = { ...cDef, timer: cDef.duration, maxTimer: cDef.duration };
        this.pendingClimaxEvent = { ...cDef };
      }
      const spikeAmbush = this._buildThemeClimaxSquad(this.wave, this.encounterPattern, this.climaxEventId);
      if (spikeAmbush.length > 0) {
        this._spawnQueue.unshift(...spikeAmbush);
        this._spawnTimer = 0.25;
      }
    }

    // Replenish distinct wave roster while kill quota remains unfinished
    if (this._spawnQueue.length === 0 && !quotaMet) {
      if (this._deferredBossEntry || !this.isBossWave || !this._bossSpawned) {
        this._replenishWaveQueue();
      }
    }

    if (this._spawnQueue.length > 0 || this._deferredBossEntry) {
      // Hold Boss entry until ~45% of wave kill quota (unless Boss Rush), letting players clear escorts first
      if (this.isBossWave && !this._bossSpawned) {
        const queueHeadIsBoss = this._spawnQueue[0]?.type === 'boss';
        if (queueHeadIsBoss && this.gameMode !== 'boss_rush') {
          this._deferredBossEntry = this._spawnQueue.shift();
          if (this._spawnQueue.length === 0) {
            this._replenishWaveQueue();
          }
        }
        const bossThreshold = this.gameMode === 'boss_rush'
          ? 0
          : this.wave === 3
            ? Math.min(6, Math.floor((this.currentWaveQuota || 55) * 0.12))
            : Math.floor((this.currentWaveQuota || 55) * 0.45);
        if (this._deferredBossEntry && this.currentWaveKills >= bossThreshold) {
          this._spawnTimer -= dt;
          if (this._spawnTimer <= 0) {
            const bossEntry = this._deferredBossEntry;
            this._deferredBossEntry = null;
            this._bossSpawned = true;
            this._spawnTimer = this.spawnSettings?.groupDelay || 1.2;
            onSpawn(bossEntry);
            return;
          }
        } else if (queueHeadIsBoss && this.gameMode === 'boss_rush') {
          this._spawnTimer -= dt;
          if (this._spawnTimer <= 0) {
            const bossEntry = this._spawnQueue.shift();
            this._bossSpawned = true;
            this._spawnTimer = 3.5;
            onSpawn(bossEntry);
          }
          return;
        }
      }

      if (this.isBossWave && this._bossSpawned && !activeBossAlive) {
        // Boss defeated -> clear remaining escort queue
        this._spawnQueue.length = 0;
        return;
      }

      if (this.isBossWave && activeBossAlive) {
        // Solo Boss Arena: no other enemies spawn while Boss is on screen
        return;
      }

      // Relay momentum: if arena nearly cleared, bring next cohesive squad in quickly (0.55s) without dead air
      if (activeEnemyCount <= 1 && this._spawnTimer > 0.55) {
        this._spawnTimer = 0.55;
      }
      this._spawnTimer -= dt;
      if (this._spawnTimer <= 0 && this._spawnQueue.length > 0) {
        const settings = this.spawnSettings || getSpawnSettings(this.wave);
        const pacing = this.getLiveSpawnPacing(this.wave, this.waveTimer, this.playerPowerFactor || 1.0);
        const maxOnScreen = pacing.maxConcurrent;
        if (activeEnemyCount < maxOnScreen) {
          let spawnedInGroup = 0;
          const groupCap = Math.min(settings.groupSize, pacing.burstCap);
          const eliteChance = this.tuning?.eliteChance || 0.068;

          // Spawn ONLY 1 cohesive squad per tick so players never face scattered multi-front dumps
          const entry = this._spawnQueue[0];
          if (entry && entry.type !== 'boss') {
            this._spawnQueue.shift();
            const entryCount = Math.max(1, entry.count || 1);
            const allowedNow = Math.min(groupCap, Math.max(1, maxOnScreen - activeEnemyCount));
            let spawnNowEntry = entry;
            if (entryCount > allowedNow && entryCount > 1) {
              spawnNowEntry = { ...entry, count: allowedNow };
              this._spawnQueue.unshift({ ...entry, count: entryCount - allowedNow });
            }
            if ((spawnNowEntry.count || 1) >= 2 && !spawnNowEntry.formation && spawnNowEntry.type !== 'asteroid') {
              const formCycle = ['wall', 'v-shape', 'pincer', 'circle'];
              spawnNowEntry = { ...spawnNowEntry, formation: formCycle[(this.wave + activeEnemyCount) % formCycle.length] };
            }
            const quotaRatio = (this.currentWaveKills || 0) / Math.max(1, this.currentWaveQuota || 1);
            const metrics = this.liveCombatMetrics || { hpRatio: 1, atomCount: 1, combo: 1 };
            let adaptiveEntry = spawnNowEntry;
            if (!this.isBossWave && quotaRatio >= 0.72) {
              if (!this._clutchReliefGranted && metrics.hpRatio <= 0.25 && metrics.atomCount === 0 && spawnNowEntry.type !== 'asteroid') {
                this._clutchReliefGranted = true;
                adaptiveEntry = { type: 'repair_drone', count: 1, delay: 0.55 };
                if (this._spawnQueue.length >= 0) this._spawnQueue.unshift(spawnNowEntry);
              } else if (!this._hotStreakBonusGranted && metrics.hpRatio >= 0.8 && metrics.combo >= 10 && !spawnNowEntry.isElite && spawnNowEntry.type !== 'asteroid') {
                this._hotStreakBonusGranted = true;
                adaptiveEntry = { ...spawnNowEntry, isElite: true, eliteTitle: 'BOUNTY ACE' };
              }
            }
            const enriched = !adaptiveEntry.isElite && adaptiveEntry.type !== 'asteroid' && this.getDailyRandom() < eliteChance
              ? { ...adaptiveEntry, isElite: true, eliteTitle: 'ELITE VANGUARD' }
              : adaptiveEntry;
            onSpawn(enriched);
            spawnedInGroup = Math.max(1, enriched.count || 1);
          }

          this._spawnTimer = pacing.spawnInterval + (spawnedInGroup >= 4 ? 0.65 : 0);
        } else {
          this._spawnTimer = 0.35;
        }
      }
      return;
    }

    // Fallback: queue empty & arena cleared
    if (activeEnemyCount === 0 && !activeBossAlive) {
      const healBonus = 0;
      const interDur = this.isBossWave ? 1.4 : 1.1;
      this.intermissionTimer = interDur;
      const nextWave = this.wave + 1;
      this.waveClearedData = {
        wave: this.wave,
        nextWave,
        nextSubtitle: this.getWaveSubtitle(nextWave),
        healBonus,
        bossEliminated: Boolean(this.isBossWave),
        timer: interDur,
        maxTimer: interDur,
      };
    }
  }

  getDailyRandom() {
    if (this.gameMode === 'daily' && typeof this._dailyRng === 'function') {
      return this._dailyRng();
    }
    return Math.random();
  }
}
