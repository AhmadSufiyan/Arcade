import { DifficultyDirector } from './DifficultyDirector.js';
import { LevelManager } from './LevelManager.js';
import { ModeManager } from './ModeManager.js';
import { ThreatBudget } from './ThreatBudget.js';
import { buildDirectorWaveQueue, ENEMY_THREAT_COSTS } from '../systems/EnemyPatterns.js';

/**
 * Pure difficulty curve helper based on wave number and player performance.
 * @param {number} wave
 * @param {number} [comboPeak]
 * @param {number} [scoreThisWave]
 * @returns {number}
 */
export function getWaveDifficulty(wave, comboPeak = 0, scoreThisWave = 0) {
  const w = Math.max(1, Number(wave) || 1);
  const effW = w <= 16 ? w : 16 + Math.sqrt(w - 16) * 1.8;
  const d = 1 + 0.12 * Math.pow(effW - 1, 1.15);
  const p = 1 + Math.min(0.35, (comboPeak || 0) / 50 + (scoreThisWave || 0) / 25000);
  return d * p;
}

/**
 * Compute full wave tuning suite (difficulty, spawn rate, max enemies, elite chance,
 * HP/DMG/speed/proj scaling, pattern complexity, drop scarcity, and repair formula).
 * @param {number} wave
 * @param {number} [comboPeak]
 * @param {number} [scoreThisWave]
 * @param {number|null} [overrideDifficulty]
 */
export function getWaveTuning(wave, comboPeak = 0, scoreThisWave = 0, overrideDifficulty = null) {
  const w = Math.max(1, Number(wave) || 1);
  const effW = w <= 16 ? w : 16 + Math.sqrt(w - 16) * 1.8;
  const d = 1 + 0.12 * Math.pow(effW - 1, 1.15);
  const p = 1 + Math.min(0.35, (comboPeak || 0) / 50 + (scoreThisWave || 0) / 25000);
  const D = overrideDifficulty !== null && overrideDifficulty > 0 ? overrideDifficulty : d * p;

  const spawnRate = Math.min(3.5, 0.7 + 0.22 * Math.pow(effW, 0.92) + 0.12 * (effW > 5 ? effW - 5 : 0));
  const maxEnemies = Math.min(30, Math.floor(6 + 2.8 * Math.pow(effW, 0.85) + (w >= 8 ? 4 : 0)));
  const eliteChance = Math.min(0.4, 0.04 + 0.025 * Math.min(w, 18));

  const enemyHP = 18 * Math.pow(D, 1.1);
  const enemyDMG = Math.min(26, 8 * Math.pow(D, 0.55));
  const speedMult = Math.min(2.15, 1.0 + 0.07 * Math.pow(effW, 0.85));
  const projSpeed = Math.min(6.2, 2.8 + 0.16 * effW);
  const projSpeedScale = projSpeed / 2.8;

  const projectilesPerAttack = Math.min(6, Math.floor(1 + 0.48 * Math.pow(effW, 0.72)));
  const complexPatternChance = Math.min(0.65, 0.08 + 0.04 * Math.min(w, 16));
  const homingStrength = Math.min(0.75, 0.15 + 0.035 * Math.min(w, 18));

  const dropChance = Math.max(0.11, 0.22 - 0.008 * w);
  const hpOrbWeight = Math.max(0.24, 0.45 - 0.014 * w);
  const multiplierOrbWeight = Math.max(0.15, 0.35 - 0.015 * w);

  const baseRepair = 18;
  const repairAmount = Math.floor(baseRepair * (1.1 - 0.04 * Math.min(w, 12)));

  const isMiniBossWave = w % 3 === 0 && w >= 3 && w % 10 !== 0;
  const bossHP = Math.round(420 * Math.pow(D, 1.18) * (isMiniBossWave ? 0.65 : 1.0));
  const bossDamageMult = Math.min(2.15, 1.12 + 0.04 * effW);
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
  }

  getWaveProgress(activeEnemyCount = 0, boss = null) {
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
      const isMiniBoss = !isBossRush && !isEndless && waveNumber % 3 === 0 && waveNumber >= 3;
      this.isBossWave = isBossRush
        ? true
        : isEndless
          ? waveNumber % 4 === 0
          : isMiniBoss || waveNumber % 10 === 5 || waveNumber % 10 === 7 || waveNumber % 10 === 0;
    }
    this.bannerTimer = this.isBossWave ? 2.6 : 1.8;
    this.intermissionTimer = 0;
    this.waveClearedData = null;
    this._spawnQueue = [];
    this.directorEval = DifficultyDirector.evaluateWave(
      waveNumber,
      this.difficultyMode || 'normal',
      this.gameMode || 'standard',
      perfStats
    );
    this.stage = this.directorEval.stage;
    const preset = this.directorEval.preset;
    const baseTuning = getWaveTuning(
      waveNumber,
      perfStats.comboPeak ?? perfStats.combo ?? 0,
      perfStats.scoreThisWave ?? 0
    );
    this.tuning = {
      ...baseTuning,
      spawnRate: Math.min(3.8, baseTuning.spawnRate * preset.spawnRateMult),
      spawnInterval: 1 / Math.min(3.8, baseTuning.spawnRate * preset.spawnRateMult),
      maxEnemies: Math.max(baseTuning.maxEnemies, this.directorEval.maxEnemies),
      eliteChance: Math.min(0.45, baseTuning.eliteChance + preset.eliteBonus),
      enemyHP: baseTuning.enemyHP * preset.hpMult,
      speedMult: baseTuning.speedMult * preset.speedMult,
      projSpeedScale: baseTuning.projSpeedScale * preset.projSpeedMult,
      dropChance: Math.max(0.07, baseTuning.dropChance * this.directorEval.dropMult),
      repairAmount: Math.round(baseTuning.repairAmount * this.directorEval.recoveryMult),
      difficultyMode: this.difficultyMode,
      gameMode: this.gameMode,
      threatBudget: this.directorEval.threatBudget,
      stageName: this.stage.name,
    };
    this._spawnTimer = waveNumber === 1 ? 0.32 : Math.min(0.45, this.tuning.spawnInterval * 0.45);
    this._bossSpawned = false;
    this.pressureSpikePending = waveNumber >= 2 && !this.isBossWave;
    this.pressureSpikeAlert = 0;
    this.waveTimer = 0;
    this._waveMaxBatches = 0;
    this.rerolledWave = false;

    // Expose Final Difficulty D as densityScale (supports both d*p curve & bonus escalation)
    this.densityScale = Math.round(this.tuning.D * 100) / 100;

    // Sector Anomalies (Waves 4+, non-boss encounters)
    this.anomaly = null;
    this.anomalyAlertTimer = 0;
    if (waveNumber >= 4 && !this.isBossWave) {
      const anomalyRoll = waveNumber % 3;
      if (anomalyRoll === 1) {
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

    // Campaign 50-level authored progression (strictly bounded by ThreatBudget)
    if (this._preBuiltCampaignQueue) {
      this._spawnQueue = ThreatBudget.trimQueueToBudget(
        this._preBuiltCampaignQueue,
        this.directorEval.threatBudget,
        ENEMY_THREAT_COSTS
      );
      return;
    }

    // Boss / Mini-Boss Wave: Mini-boss every 3 waves (W3, W6, W9...), Apex bosses on W5, W7, W10+
    // Every consecutive boss wave deploys a distinct escort squadron and stronger tier scaling
    if (this.isBossWave) {
      this._spawnQueue.push({ type: 'boss', delay: 0.9 });
      if (waveNumber === 3) {
        this._spawnQueue.push({ type: 'mirror_drone', count: 2, delay: 3.4 });
        this._spawnQueue.push({ type: 'orbiter', count: 2, formation: 'circle', delay: 4.2 });
      } else if (waveNumber === 5) {
        this._spawnQueue.push({ type: 'phase_enemy', count: 2, delay: 3.3 });
        this._spawnQueue.push({ type: 'charger', count: 2, formation: 'pincer', delay: 4.0 });
      } else if (waveNumber === 6) {
        this._spawnQueue.push({ type: 'commander', count: 1, delay: 3.2 });
        this._spawnQueue.push({ type: 'burner', count: 2, delay: 3.8 });
        this._spawnQueue.push({ type: 'artillery', count: 1, delay: 4.3 });
      } else if (waveNumber === 7) {
        this._spawnQueue.push({ type: 'repair_drone', count: 2, delay: 3.1 });
        this._spawnQueue.push({ type: 'sniper', count: 2, delay: 3.8 });
        this._spawnQueue.push({ type: 'heavy', count: 1, delay: 4.4 });
      } else if (waveNumber === 9) {
        this._spawnQueue.push({ type: 'commander', count: 1, delay: 3.0 });
        this._spawnQueue.push({ type: 'artillery', count: 1, delay: 3.5 });
        this._spawnQueue.push({ type: 'splitter', count: 2, delay: 4.0 });
        this._spawnQueue.push({ type: 'burner', count: 2, delay: 4.4 });
      } else if (waveNumber === 10) {
        this._spawnQueue.push({ type: 'heavy', isElite: true, eliteTitle: 'ROYAL GUARD', count: 1, delay: 3.0 });
        this._spawnQueue.push({ type: 'repair_drone', count: 2, delay: 3.4 });
        this._spawnQueue.push({ type: 'phase_enemy', count: 2, delay: 3.9 });
        this._spawnQueue.push({ type: 'charger', count: 2, formation: 'pincer', delay: 4.3 });
      } else {
        // Later boss waves (W12+): rotate distinct escort themes per wave number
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
          this._spawnQueue.push({ type: 'heavy', isElite: true, eliteTitle: 'APEX WARDEN', count: 1, delay: 3.2 });
          this._spawnQueue.push({ type: 'burner', count: 3, delay: 3.6 });
          this._spawnQueue.push({ type: 'splitter', count: 2, delay: 4.2 });
        } else {
          this._spawnQueue.push({ type: 'bomber', count: 3, delay: 3.1 });
          this._spawnQueue.push({ type: 'mine_layer', count: 2, delay: 3.7 });
          this._spawnQueue.push({ type: 'charger', count: 3, formation: 'pincer', delay: 4.1 });
        }
      }
      return;
    }

    // Wave 1 (Steep Mixed Opening: fast swarmers + frontal shielded units + scouts + slow heavy tracking gunship)
    if (waveNumber === 1) {
      this._spawnQueue.push({ type: 'swarmer', count: 4, formation: 'v-shape', delay: 0.32, topOnly: true });
      this._spawnQueue.push({ type: 'shielded', count: 1, delay: 0.7 });
      this._spawnQueue.push({ type: 'scout', count: 4, formation: 'wall', delay: 0.65, topOnly: true });
      this._spawnQueue.push({ type: 'heavy', count: 1, delay: 0.95 });
      this._spawnQueue.push({ type: 'swarmer', count: 4, formation: 'wall', delay: 0.75 });
      this._spawnQueue.push({ type: 'shielded', count: 1, delay: 0.85 });
      if (this.densityScale >= 1.1) {
        this._spawnQueue.push({ type: 'charger', count: 1, delay: 0.8 });
      }
      return;
    }

    // Wave 2 (Dive-Bomber & Pincer Blitz: Chargers, Orbiters, Bombers, Mine Layers)
    if (waveNumber === 2) {
      this._spawnQueue.push({ type: 'charger', count: 2, formation: 'pincer', delay: 0.6 });
      this._spawnQueue.push({ type: 'orbiter', count: 3, formation: 'circle', delay: 0.8 });
      this._spawnQueue.push({ type: 'bomber', count: 2, delay: 0.85 });
      this._spawnQueue.push({ type: 'mine_layer', count: 1, delay: 0.95 });
      this._spawnQueue.push({ type: 'charger', count: 2, formation: 'v-shape', delay: 0.85 });
      if (this.densityScale >= 1.12) {
        this._spawnQueue.push({ type: 'sniper', count: 1, delay: 0.95 });
      }
      return;
    }

    // Wave 3 fallback (Mirage & Elite Interceptor Wing)
    if (waveNumber === 3) {
      this._spawnQueue.push({ type: 'charger', isElite: true, eliteTitle: 'ELITE CHARGER', count: 1, delay: 0.85 });
      this._spawnQueue.push({ type: 'mirror_drone', count: 3, delay: 0.85 });
      this._spawnQueue.push({ type: 'orbiter', count: 3, formation: 'circle', delay: 0.95 });
      this._spawnQueue.push({ type: 'bomber', count: 2, delay: 0.9 });
      return;
    }

    // Wave 4 (Long-Range Railgun, Splitters, Mine Fields & Artillery Corridor)
    if (waveNumber === 4) {
      this._spawnQueue.push({ type: 'asteroid', count: 1, delay: 0.45 });
      this._spawnQueue.push({ type: 'sniper', count: 2, delay: 0.85 });
      this._spawnQueue.push({ type: 'splitter', count: 3, delay: 0.9 });
      this._spawnQueue.push({ type: 'artillery', count: 2, delay: 1.0 });
      this._spawnQueue.push({ type: 'mine_layer', count: 2, delay: 0.95 });
      this._spawnQueue.push({ type: 'carrier', count: 2, delay: 0.95 });
      return;
    }

    // Wave 5 fallback (Phase Infiltrators & Flame Burners)
    if (waveNumber === 5) {
      this._spawnQueue.push({ type: 'phase_enemy', count: 3, delay: 0.8 });
      this._spawnQueue.push({ type: 'burner', count: 2, delay: 0.9 });
      this._spawnQueue.push({ type: 'commander', count: 1, delay: 1.0 });
      this._spawnQueue.push({ type: 'sniper', count: 2, delay: 0.95 });
      this._spawnQueue.push({ type: 'heavy', count: 1, delay: 1.1 });
      return;
    }

    // Wave 6 fallback (Artillery & Thermal Siege Wing)
    if (waveNumber === 6) {
      this._spawnQueue.push({ type: 'commander', count: 1, delay: 1.0 });
      this._spawnQueue.push({ type: 'artillery', count: 2, delay: 1.15 });
      this._spawnQueue.push({ type: 'burner', count: 3, delay: 1.05 });
      this._spawnQueue.push({ type: 'mirror_drone', count: 3, delay: 1.05 });
      this._spawnQueue.push({ type: 'splitter', count: 2, delay: 1.1 });
      this._spawnQueue.push({ type: 'heavy', count: 1, delay: 1.25 });
      return;
    }

    // Wave 7 fallback (Regenerating Heavy Phalanx & Repair Drones)
    if (waveNumber === 7) {
      this._spawnQueue.push({ type: 'shielded', isElite: true, eliteTitle: 'AEGIS COMMODORE', count: 1, delay: 1.3 });
      this._spawnQueue.push({ type: 'repair_drone', count: 2, delay: 0.95 });
      this._spawnQueue.push({ type: 'heavy', count: 2, delay: 1.25 });
      this._spawnQueue.push({ type: 'sniper', count: 2, delay: 1.15 });
      this._spawnQueue.push({ type: 'phase_enemy', count: 2, delay: 1.1 });
      this._spawnQueue.push({ type: 'bomber', count: 2, delay: 1.0 });
      return;
    }

    // Wave 8 (Spectral Asteroid Storm: Phase Stalkers, Mirror Drones, Carriers & Burners)
    if (waveNumber === 8) {
      this._spawnQueue.push({ type: 'asteroid', count: 2, delay: 0.5 });
      this._spawnQueue.push({ type: 'phase_enemy', isElite: true, eliteTitle: 'PHANTOM VANGUARD', count: 1, delay: 1.0 });
      this._spawnQueue.push({ type: 'mirror_drone', count: 3, delay: 0.95 });
      this._spawnQueue.push({ type: 'burner', count: 3, delay: 1.05 });
      this._spawnQueue.push({ type: 'carrier', count: 2, delay: 1.0 });
      this._spawnQueue.push({ type: 'phase_enemy', count: 2, delay: 1.0 });
      this._spawnQueue.push({ type: 'artillery', count: 2, delay: 1.2 });
      this._spawnQueue.push({ type: 'charger', count: 3, formation: 'pincer', delay: 1.05 });
      return;
    }

    // Wave 9 fallback (Nightmare Command Armada)
    if (waveNumber === 9) {
      this._spawnQueue.push({ type: 'heavy', isElite: true, eliteTitle: 'DREAD CRADLE', count: 1, delay: 1.4 });
      this._spawnQueue.push({ type: 'commander', count: 2, delay: 1.1 });
      this._spawnQueue.push({ type: 'repair_drone', count: 2, delay: 1.0 });
      this._spawnQueue.push({ type: 'artillery', count: 2, delay: 1.2 });
      this._spawnQueue.push({ type: 'burner', count: 2, delay: 1.1 });
      this._spawnQueue.push({ type: 'splitter', count: 3, delay: 1.05 });
      return;
    }

    // Boss Rush & Director-Managed Stages 4-5 (Waves 11+, or Survival Wave 5+)
    if (this.gameMode === 'boss_rush') {
      this._spawnQueue = buildDirectorWaveQueue(waveNumber, this.directorEval);
      return;
    }

    // Tier 5 / Stage 4-5: Wave 11+ Deep Space Nightmare managed by Threat Director + EnemyPatterns
    if (waveNumber >= 11 || ((this.gameMode === 'survival' || this.gameMode === 'endless') && waveNumber >= 5)) {
      this._spawnQueue = ThreatBudget.trimQueueToBudget(
        buildDirectorWaveQueue(waveNumber, this.directorEval),
        this.directorEval.threatBudget,
        ENEMY_THREAT_COSTS
      );
      return;
    }
    const effBudgetW = waveNumber <= 16 ? waveNumber : 16 + Math.sqrt(waveNumber - 16) * 1.8;
    const budget = Math.min(58, 16 + Math.round(effBudgetW * 1.65));
    let remaining = budget;

    // Tactical cover asteroids
    if (Math.random() < 0.7) {
      this._spawnQueue.push({ type: 'asteroid', count: 1, delay: 0.8 });
    }

    // Every 3 non-boss waves (e.g. 11, 14), spawn an Elite Dread Cruiser
    if (waveNumber % 3 === 2) {
      this._spawnQueue.push({
        type: 'heavy',
        isElite: true,
        eliteTitle: 'DREAD CRADLE',
        count: 1,
        delay: 1.7,
      });
      remaining -= 5;
    }

    while (remaining > 0) {
      const roll = Math.random();
      if (remaining >= 4 && roll < 0.18) {
        // Shielded Vanguard Cruiser
        this._spawnQueue.push({ type: 'shielded', count: 1, delay: 1.3 });
        remaining -= 4;
      } else if (remaining >= 4 && roll < 0.32) {
        // Armored Heavy Cruiser
        this._spawnQueue.push({ type: 'heavy', count: 1, delay: 1.35 });
        remaining -= 4;
      } else if (remaining >= 3 && roll < 0.44) {
        // Artillery Node (Bullet Hell Turret)
        this._spawnQueue.push({ type: 'artillery', count: 1, delay: 1.3 });
        remaining -= 3;
      } else if (remaining >= 2 && roll < 0.54) {
        // Volatile Carrier Mine
        this._spawnQueue.push({ type: 'carrier', count: 1, delay: 1.1 });
        remaining -= 2;
      } else if (remaining >= 3 && roll < 0.65) {
        // Long-range Sniper Marksman
        this._spawnQueue.push({ type: 'sniper', count: 1, delay: 1.25 });
        remaining -= 3;
      } else if (remaining >= 3 && roll < 0.74) {
        // Charger Pincer Rush
        this._spawnQueue.push({ type: 'charger', count: 2, formation: 'pincer', delay: 1.3 });
        remaining -= 3;
      } else if (remaining >= 3 && roll < 0.82) {
        // Orbiters or Splitters
        if (Math.random() < 0.5) {
          this._spawnQueue.push({ type: 'orbiter', count: 3, formation: 'circle', delay: 1.4 });
        } else {
          this._spawnQueue.push({ type: 'splitter', count: 2, delay: 1.2 });
        }
        remaining -= 3;
      } else {
        // Swarmer Formation Cluster (V-Shape or Wall with revenge bursts)
        const form = Math.random() < 0.6 ? 'v-shape' : 'wall';
        const groupSize = Math.min(remaining, 3 + Math.floor(Math.random() * 3));
        this._spawnQueue.push({ type: 'swarmer', count: groupSize, formation: form, delay: 1.0 });
        remaining -= groupSize;
      }
    }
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
    const isBoss = (targetWave % 3 === 0 && targetWave >= 3) || targetWave % 10 === 5 || targetWave % 10 === 7 || targetWave % 10 === 0;
    if (isBoss) {
      if (targetWave % 10 === 3) return 'WARNING: MINI-BOSS // FRACTAL WARDEN DETECTED';
      if (targetWave % 10 === 5) return 'WARNING: APEX BOSS // VESPER THE PHASE WEAVER';
      if (targetWave % 10 === 7) return 'WARNING: APEX HIVE // HELIX THE SWARM CORE';
      if (targetWave % 10 === 0) {
        const mult = Math.pow(5, Math.floor(targetWave / 10));
        return `WARNING: OBLIVION RAIL // APEX SIEGE PLATFORM (${mult}X POWER)`;
      }
      if (targetWave % 3 === 0) return `WARNING: SECTOR MINI-BOSS // WAVE ${targetWave} GUARDIAN`;
      return 'WARNING: APEX DREADNOUGHT DETECTED';
    }
    const titles = {
      1: 'ORBITAL BREACH — MIXED VANGUARD',
      2: 'SECTOR PATROL — HEAVY INTERCEPT',
      4: 'PINCER SIEGE & MORTAR GRID',
      6: 'ARMORED INCURSION — SHIELDED VANGUARDS',
      8: 'ASTEROID BELT HAZARD — DENSE ROCK',
      9: 'NIGHTMARE SQUADRON — MAXIMUM BREACH',
    };
    return titles[targetWave] || `SECTOR HAZARD LEVEL ${targetWave}`;
  }

  /**
   * Short label for HUD top-center readout.
   */
  getWaveShortLabel() {
    if (this.isBossWave) {
      if (this.wave % 10 === 5) return 'PHASE WEAVER';
      if (this.wave % 10 === 7) return 'SWARM CORE';
      if (this.wave % 10 === 0) return 'APEX SIEGE';
      if (this.wave % 3 === 0) return 'MINI-BOSS';
      return 'BOSS FIGHT';
    }
    const labels = {
      1: 'BREACH',
      2: 'INTERCEPT',
      4: 'SIEGE',
      6: 'SHIELDED',
      8: 'ASTEROIDS',
      9: 'NIGHTMARE',
    };
    return labels[this.wave] || 'HAZARD';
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

  /**
   * Advance wave spawning logic.
   * @param {number} dt
   * @param {number} activeEnemyCount
   * @param {boolean} activeBossAlive
   * @param {(entry: {type: string, count?: number, formation?: string, isElite?: boolean, eliteTitle?: string}) => void} onSpawn
   * @param {(nextWave: number, healBonus?: number) => void} onWaveCleared
   */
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
    this.waveTimer += dt;

    // Mid-Wave Sudden Pressure Spike (Ambush burst when queue is thinning and player feels safe)
    if (
      this.pressureSpikePending &&
      this.waveTimer >= 8.5 &&
      this._spawnQueue.length <= 3 &&
      activeEnemyCount <= 4 &&
      !this.isBossWave
    ) {
      this.pressureSpikePending = false;
      this.pressureSpikeAlert = 2.4;
      const spikeAmbush = [
        { type: 'swarmer', count: 4, formation: 'v-shape', delay: 0.5 },
        { type: 'charger', count: 2, formation: 'pincer', delay: 0.7 },
      ];
      this._spawnQueue.unshift(...spikeAmbush);
      this._spawnTimer = 0.3;
    }

    if (this._spawnQueue.length > 0) {
      // Wait for boss entrance before spawning escorts
      if (this.isBossWave && !this._bossSpawned) {
        this._spawnTimer -= dt;
        if (this._spawnTimer <= 0) {
          const bossEntry = this._spawnQueue.shift();
          this._bossSpawned = true;
          this._spawnTimer = 3.5;
          onSpawn(bossEntry);
        }
        return;
      }

      if (this.isBossWave && !activeBossAlive) {
        // Boss defeated -> clear remaining escort queue
        this._spawnQueue.length = 0;
        return;
      }

      this._spawnTimer -= dt;
      if (this._spawnTimer <= 0) {
        const maxOnScreen = this.tuning?.maxEnemies || 12;
        if (activeEnemyCount < maxOnScreen) {
          const entry = this._spawnQueue.shift();
          const eliteChance = this.tuning?.eliteChance || 0.068;
          const enriched = !entry.isElite && entry.type !== 'boss' && entry.type !== 'asteroid' && Math.random() < eliteChance
            ? { ...entry, isElite: true, eliteTitle: 'ELITE VANGUARD' }
            : entry;
          onSpawn(enriched);
          const intervalBase = this.tuning?.spawnInterval || 1.0;
          const countFactor = Math.max(1, (entry.count || 1) * 0.45);
          this._spawnTimer = Math.max(0.28, intervalBase * countFactor);
        } else {
          this._spawnTimer = 0.25;
        }
      }
      return;
    }

    // Queue empty: check if arena cleared
    if (activeEnemyCount === 0 && !activeBossAlive) {
      if (this.intermissionTimer <= 0) {
        // Zero free automatic post-wave repair (players must choose repair or earn drops)
        const healBonus = 0;

        this.intermissionTimer = 1.1;
        const nextWave = this.wave + 1;
        this.waveClearedData = {
          wave: this.wave,
          nextWave,
          nextSubtitle: this.getWaveSubtitle(nextWave),
          healBonus,
          timer: 1.1,
          maxTimer: 1.1,
        };
      } else {
        this.intermissionTimer -= dt;
        if (this.waveClearedData) {
          this.waveClearedData.timer = this.intermissionTimer;
        }
        if (this.intermissionTimer <= 0) {
          const bonus = this.waveClearedData?.healBonus ?? 0;
          this.waveClearedData = null;
          onWaveCleared(this.wave + 1, bonus);
        }
      }
    }
  }
}
