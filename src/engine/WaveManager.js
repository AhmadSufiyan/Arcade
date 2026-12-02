/**
 * Coordinates wave escalation, enemy spawn budgets, formation clusters,
 * and every-5th-wave Dreadnought Boss encounters.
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
    this.rerolledWave = false;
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
    this.isBossWave = (waveNumber % 10 === 3 || waveNumber % 10 === 5 || waveNumber % 10 === 7 || waveNumber % 10 === 0);
    this.bannerTimer = this.isBossWave ? 2.6 : 1.8;
    this.intermissionTimer = 0;
    this.waveClearedData = null;
    this._spawnQueue = [];
    this._spawnTimer = waveNumber === 1 ? 0.32 : 0.4;
    this._bossSpawned = false;
    this.pressureSpikePending = waveNumber >= 2 && !this.isBossWave;
    this.pressureSpikeAlert = 0;
    this.waveTimer = 0;
    this._waveMaxBatches = 0;
    this.rerolledWave = false;

    // Performance-driven dynamic density scaling (prevents passive early farming)
    const combo = Math.max(1, perfStats.combo || 1);
    const hpRatio = perfStats.hpRatio ?? 0.7;
    const bonusCombo = Math.min(0.28, (combo - 1) * 0.035);
    const bonusHealthy = hpRatio >= 0.8 ? 0.1 : 0;
    this.densityScale = Math.round((1 + bonusCombo + bonusHealthy) * 100) / 100;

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

    // Boss / Mini-Boss Wave: Custom encounters per archetype
    if (this.isBossWave) {
      this._spawnQueue.push({ type: 'boss', delay: 0.9 });
      if (waveNumber % 10 === 3) {
        // Wave 3: Fractal Warden Mini-Boss + aggressive swarmer flankers
        this._spawnQueue.push({ type: 'swarmer', count: 3, formation: 'v-shape', delay: 4.5 });
      } else if (waveNumber % 10 === 5) {
        // Wave 5: Vesper The Phase Weaver with swarmer flank
        this._spawnQueue.push({ type: 'swarmer', count: 4, formation: 'v-shape', delay: 4.0 });
      } else if (waveNumber % 10 === 7) {
        // Wave 7: Helix The Swarm Core
        this._spawnQueue.push({ type: 'swarmer', count: 5, formation: 'circle', delay: 3.6 });
      } else if (waveNumber % 10 === 0) {
        // Wave 10: Oblivion Rail The Siege Platform (heavy escorts)
        this._spawnQueue.push({ type: 'shielded', count: 1, delay: 3.5 });
        this._spawnQueue.push({ type: 'charger', count: 2, formation: 'pincer', delay: 4.5 });
      }
      return;
    }

    // Wave 1 (Steep Mixed Opening: fast swarmers + frontal shielded units + slow heavy tracking gunship)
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

    // Wave 2 (Tighter Mixed Strike: Swarmers, Shielded Vanguards, Chargers, Orbiters & Heavy Tank)
    if (waveNumber === 2) {
      this._spawnQueue.push({ type: 'shielded', count: 2, delay: 0.65 });
      this._spawnQueue.push({ type: 'swarmer', count: 5, formation: 'v-shape', delay: 0.7 });
      this._spawnQueue.push({ type: 'charger', count: 2, formation: 'pincer', delay: 0.9 });
      this._spawnQueue.push({ type: 'heavy', count: 1, delay: 1.05 });
      this._spawnQueue.push({ type: 'orbiter', count: 2, delay: 0.9 });
      this._spawnQueue.push({ type: 'swarmer', count: 4, formation: 'wall', delay: 0.75 });
      if (this.densityScale >= 1.12) {
        this._spawnQueue.push({ type: 'sniper', count: 1, delay: 0.95 });
      }
      return;
    }

    // Wave 3 fallback (non-boss if rerolled)
    if (waveNumber === 3) {
      this._spawnQueue.push({ type: 'charger', isElite: true, eliteTitle: 'ELITE CHARGER', count: 1, delay: 0.95 });
      this._spawnQueue.push({ type: 'swarmer', count: 5, formation: 'v-shape', delay: 0.85 });
      this._spawnQueue.push({ type: 'shielded', count: 2, delay: 0.9 });
      this._spawnQueue.push({ type: 'orbiter', count: 2, delay: 1.0 });
      this._spawnQueue.push({ type: 'heavy', count: 1, delay: 1.1 });
      return;
    }

    // Wave 4 (Denser Sniper + Artillery + Shielded + Pincer Ambush)
    if (waveNumber === 4) {
      this._spawnQueue.push({ type: 'asteroid', count: 1, delay: 0.5 });
      this._spawnQueue.push({ type: 'artillery', count: 1, delay: 0.9 });
      this._spawnQueue.push({ type: 'shielded', count: 2, delay: 0.9 });
      this._spawnQueue.push({ type: 'sniper', count: 2, delay: 1.05 });
      this._spawnQueue.push({ type: 'charger', count: 2, formation: 'pincer', delay: 1.1 });
      this._spawnQueue.push({ type: 'orbiter', count: 3, formation: 'circle', delay: 1.15 });
      this._spawnQueue.push({ type: 'splitter', count: 2, delay: 1.05 });
      this._spawnQueue.push({ type: 'heavy', count: 1, delay: 1.1 });
      this._spawnQueue.push({ type: 'swarmer', count: 5, formation: 'v-shape', delay: 0.85 });
      if (this.densityScale >= 1.12) {
        this._spawnQueue.push({ type: 'carrier', count: 1, delay: 0.85 });
      }
      return;
    }

    // Wave 6 (Tier 3: 30% Swarmers, 15% Chargers, 15% Shielded, 15% Snipers, 15% Orbiters, 10% Heavies/Artillery - 20 ships)
    if (waveNumber === 6) {
      this._spawnQueue.push({ type: 'artillery', count: 1, delay: 1.2 });
      this._spawnQueue.push({ type: 'shielded', count: 1, delay: 1.1 });
      this._spawnQueue.push({ type: 'heavy', count: 1, delay: 1.4 });
      this._spawnQueue.push({ type: 'swarmer', count: 6, formation: 'wall', delay: 1.0 });
      this._spawnQueue.push({ type: 'charger', count: 2, formation: 'pincer', delay: 1.3 });
      this._spawnQueue.push({ type: 'sniper', count: 2, delay: 1.2 });
      this._spawnQueue.push({ type: 'orbiter', count: 3, formation: 'circle', delay: 1.3 });
      this._spawnQueue.push({ type: 'shielded', count: 2, delay: 1.2 });
      this._spawnQueue.push({ type: 'charger', count: 1, delay: 1.1 });
      this._spawnQueue.push({ type: 'heavy', count: 1, delay: 1.4 });
      this._spawnQueue.push({ type: 'sniper', count: 1, delay: 1.2 });
      return;
    }

    // Wave 7 (Tier 3: Elite Shielded Vanguard + 30% Swarmers, 15% Chargers, 15% Shielded, 15% Snipers, 15% Orbiters, 10% Splitters/Heavies)
    if (waveNumber === 7) {
      this._spawnQueue.push({ type: 'shielded', isElite: true, eliteTitle: 'AEGIS COMMODORE', count: 1, delay: 1.6 });
      this._spawnQueue.push({ type: 'swarmer', count: 6, formation: 'v-shape', delay: 1.0 });
      this._spawnQueue.push({ type: 'charger', count: 2, formation: 'pincer', delay: 1.3 });
      this._spawnQueue.push({ type: 'orbiter', count: 3, formation: 'circle', delay: 1.3 });
      this._spawnQueue.push({ type: 'sniper', count: 2, delay: 1.3 });
      this._spawnQueue.push({ type: 'shielded', count: 2, delay: 1.2 });
      this._spawnQueue.push({ type: 'charger', count: 1, delay: 1.1 });
      this._spawnQueue.push({ type: 'heavy', count: 1, delay: 1.4 });
      this._spawnQueue.push({ type: 'sniper', count: 1, delay: 1.2 });
      this._spawnQueue.push({ type: 'splitter', count: 1, delay: 1.1 });
      return;
    }

    // Wave 8 (Tier 3: Asteroid Belt Hazard - dense rock cover + Tier 3 armored composition)
    if (waveNumber === 8) {
      this._spawnQueue.push({ type: 'asteroid', count: 1, delay: 0.6 });
      this._spawnQueue.push({ type: 'heavy', count: 1, delay: 1.3 });
      this._spawnQueue.push({ type: 'swarmer', count: 6, formation: 'wall', delay: 1.0 });
      this._spawnQueue.push({ type: 'shielded', count: 3, delay: 1.2 });
      this._spawnQueue.push({ type: 'asteroid', count: 1, delay: 0.8 });
      this._spawnQueue.push({ type: 'charger', count: 3, formation: 'pincer', delay: 1.2 });
      this._spawnQueue.push({ type: 'sniper', count: 3, delay: 1.3 });
      this._spawnQueue.push({ type: 'orbiter', count: 3, formation: 'circle', delay: 1.3 });
      this._spawnQueue.push({ type: 'heavy', count: 1, delay: 1.4 });
      return;
    }

    // Wave 9 (Tier 4: Nightmare Squadron - 25% Swarmers, 20% Shielded, 15% Heavies, 15% Chargers, 15% Snipers, 10% Splitters - 20 ships)
    if (waveNumber === 9) {
      this._spawnQueue.push({ type: 'heavy', isElite: true, eliteTitle: 'DREAD CRADLE', count: 1, delay: 1.6 });
      this._spawnQueue.push({ type: 'shielded', count: 4, delay: 1.2 });
      this._spawnQueue.push({ type: 'swarmer', count: 5, formation: 'v-shape', delay: 0.95 });
      this._spawnQueue.push({ type: 'heavy', count: 2, delay: 1.35 });
      this._spawnQueue.push({ type: 'charger', count: 3, formation: 'pincer', delay: 1.2 });
      this._spawnQueue.push({ type: 'sniper', count: 3, delay: 1.25 });
      this._spawnQueue.push({ type: 'splitter', count: 2, delay: 1.1 });
      return;
    }

    // Tier 5: Wave 11+ Deep Space Nightmare
    // Exact composition shares: 25% Swarmers, 20% Shielded, 18% Heavies, 15% Snipers, 12% Chargers, 10% Orbiters/Splitters
    const budget = 16 + Math.round(waveNumber * 1.8);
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
    const isBoss = (targetWave % 10 === 3 || targetWave % 10 === 5 || targetWave % 10 === 7 || targetWave % 10 === 0);
    if (isBoss) {
      if (targetWave % 10 === 3) return 'WARNING: MINI-BOSS // FRACTAL WARDEN DETECTED';
      if (targetWave % 10 === 5) return 'WARNING: APEX BOSS // VESPER THE PHASE WEAVER';
      if (targetWave % 10 === 7) return 'WARNING: APEX HIVE // HELIX THE SWARM CORE';
      if (targetWave % 10 === 0) {
        const mult = Math.pow(5, Math.floor(targetWave / 10));
        return `WARNING: OBLIVION RAIL // APEX SIEGE PLATFORM (${mult}X POWER)`;
      }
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
      if (this.wave % 10 === 3) return 'MINI-BOSS';
      if (this.wave % 10 === 5) return 'PHASE WEAVER';
      if (this.wave % 10 === 7) return 'SWARM CORE';
      if (this.wave % 10 === 0) return 'APEX SIEGE';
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
        const entry = this._spawnQueue.shift();
        onSpawn(entry);
        const speedScale = Math.max(0.42, (1 - this.wave * 0.03) / (this.densityScale || 1));
        this._spawnTimer = (entry.delay || 1.0) * speedScale;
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
