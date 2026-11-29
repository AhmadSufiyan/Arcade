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
  }

  startWave(waveNumber) {
    this.wave = waveNumber;
    this.isBossWave = waveNumber % 5 === 0;
    this.bannerTimer = this.isBossWave ? 2.8 : 2.0;
    this.intermissionTimer = 0;
    this.waveClearedData = null;
    this._spawnQueue = [];
    this._spawnTimer = waveNumber === 1 ? 0.8 : 0.55;
    this._bossSpawned = false;

    // Boss Wave: Dreadnought encounter with light escort support
    if (this.isBossWave) {
      this._spawnQueue.push({ type: 'boss', delay: 1.0 });
      const escortCount = Math.min(8, 2 + Math.floor(waveNumber / 5) * 2);
      for (let i = 0; i < escortCount; i++) {
        this._spawnQueue.push({ type: 'swarmer', count: 2, delay: 4.8 });
      }
      return;
    }

    // Wave 1: Gentle introductory training - 100% Easy Scouts with low HP, slow speed, no shooting
    if (waveNumber === 1) {
      this._spawnQueue.push({ type: 'scout', count: 1, delay: 0.9, topOnly: true });
      this._spawnQueue.push({ type: 'scout', count: 1, delay: 1.4, topOnly: true });
      this._spawnQueue.push({ type: 'scout', count: 2, delay: 1.6, topOnly: true });
      this._spawnQueue.push({ type: 'scout', count: 2, delay: 1.6, topOnly: true });
      return;
    }

    // Wave 2: Gentle Sector Patrol - softly paced Scouts & light Swarmers
    if (waveNumber === 2) {
      this._spawnQueue.push({ type: 'scout', count: 2, delay: 1.2, topOnly: true });
      this._spawnQueue.push({ type: 'swarmer', count: 2, delay: 1.5 });
      this._spawnQueue.push({ type: 'scout', count: 2, delay: 1.2 });
      this._spawnQueue.push({ type: 'swarmer', count: 2, delay: 1.5 });
      return;
    }

    // Wave 3: Tactical Threat - Chargers & Crystalline Splitters
    if (waveNumber === 3) {
      this._spawnQueue.push({ type: 'swarmer', count: 2, delay: 1.1 });
      this._spawnQueue.push({ type: 'splitter', count: 1, delay: 1.3 });
      this._spawnQueue.push({ type: 'charger', count: 1, delay: 1.4 });
      this._spawnQueue.push({ type: 'scout', count: 2, delay: 1.0 });
      this._spawnQueue.push({ type: 'splitter', count: 1, delay: 1.3 });
      this._spawnQueue.push({ type: 'charger', count: 1, delay: 1.4 });
      return;
    }

    // Wave 4: High Alert - Snipers, Asteroid Cover & Plasma Orbiters
    if (waveNumber === 4) {
      this._spawnQueue.push({ type: 'asteroid', count: 1, delay: 0.6 });
      this._spawnQueue.push({ type: 'sniper', count: 1, delay: 1.4 });
      this._spawnQueue.push({ type: 'swarmer', count: 2, delay: 1.1 });
      this._spawnQueue.push({ type: 'orbiter', count: 1, delay: 1.3 });
      this._spawnQueue.push({ type: 'asteroid', count: 1, delay: 0.8 });
      this._spawnQueue.push({ type: 'sniper', count: 1, delay: 1.5 });
      this._spawnQueue.push({ type: 'charger', count: 1, delay: 1.3 });
      return;
    }

    // Wave 6+: Escalated Combat with Armored Heavy Cruisers, Snipers, Splitters, and Asteroid hazards
    const budget = 16 + (waveNumber - 5) * 4;
    let remaining = budget;

    // Add 1-2 floating asteroids as tactical battle cover in higher waves
    if (Math.random() < 0.65) {
      this._spawnQueue.push({ type: 'asteroid', count: 1, delay: 0.8 });
    }

    while (remaining > 0) {
      const roll = Math.random();
      if (waveNumber >= 6 && remaining >= 4 && roll < 0.24) {
        // Armored Heavy Cruiser
        this._spawnQueue.push({ type: 'heavy', count: 1, delay: 1.4 });
        remaining -= 4;
      } else if (remaining >= 3 && roll < 0.46) {
        // Long-range Sniper Marksman
        this._spawnQueue.push({ type: 'sniper', count: 1, delay: 1.3 });
        remaining -= 3;
      } else if (remaining >= 3 && roll < 0.66) {
        // Crystalline Splitter
        this._spawnQueue.push({ type: 'splitter', count: 1, delay: 1.2 });
        remaining -= 3;
      } else if (remaining >= 3 && roll < 0.82) {
        // Plasma Orbiter
        this._spawnQueue.push({ type: 'orbiter', count: 1, delay: 1.0 });
        remaining -= 3;
      } else if (remaining >= 2 && roll < 0.92) {
        // Dashing Charger
        this._spawnQueue.push({ type: 'charger', count: 1, delay: 0.85 });
        remaining -= 2;
      } else {
        // Swarmer Formation Cluster
        const groupSize = Math.min(remaining, 3 + Math.floor(Math.random() * 2));
        this._spawnQueue.push({ type: 'swarmer', count: groupSize, delay: 0.95 });
        remaining -= groupSize;
      }
    }
  }

  /**
   * Title subtitle for Wave banners.
   * @param {number} [targetWave]
   */
  getWaveSubtitle(targetWave = this.wave) {
    const isBoss = targetWave % 5 === 0;
    if (isBoss) {
      if (targetWave % 10 === 0) {
        const mult = Math.pow(5, Math.floor(targetWave / 10));
        return `WARNING: TITAN CLASS BOSS ENCOUNTER (${mult}X POWER)`;
      }
      const tier = Math.max(1, Math.floor(targetWave / 5));
      const names = ['AEGIS DREADNOUGHT', 'VOID CARRIER', 'CHRONO BEHEMOTH'];
      const name = names[Math.min(names.length - 1, tier - 1)] || `OVERLORD TIER ${tier}`;
      return `WARNING: ${name} DETECTED`;
    }
    const titles = {
      1: 'TRAINING RECON — EASY TARGETS',
      2: 'SECTOR PATROL — LIGHT SWARM',
      3: 'TACTICAL THREAT — SPLITTERS & CHARGERS',
      4: 'SNIPER SIGHTS & ASTEROID FIELD',
      6: 'ARMORED INCURSION — HEAVY CRUISERS',
      7: 'NEBULA AMBUSH — SNIPERS & FLANKERS',
      8: 'ASTEROID BELT HAZARD — DENSE ROCK',
      9: 'NIGHTMARE SQUADRON — MAXIMUM SECTOR BREACH',
    };
    return titles[targetWave] || `SECTOR HAZARD LEVEL ${targetWave}`;
  }

  /**
   * Short label for HUD top-center readout.
   */
  getWaveShortLabel() {
    if (this.isBossWave) return 'BOSS FIGHT';
    const labels = {
      1: 'EASY RECON',
      2: 'PATROL',
      3: 'TACTICAL',
      4: 'SNIPERS',
      6: 'HEAVY ARMOR',
      7: 'AMBUSH',
      8: 'ASTEROIDS',
      9: 'NIGHTMARE',
    };
    return labels[this.wave] || 'HAZARD';
  }

  /**
   * Advance wave spawning logic.
   * @param {number} dt
   * @param {number} activeEnemyCount
   * @param {boolean} activeBossAlive
   * @param {(entry: {type: string, count?: number}) => void} onSpawn
   * @param {(nextWave: number, healBonus?: number) => void} onWaveCleared
   */
  update(dt, activeEnemyCount, activeBossAlive, onSpawn, onWaveCleared) {
    if (this.bannerTimer > 0) {
      this.bannerTimer = Math.max(0, this.bannerTimer - dt);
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
        const speedScale = Math.max(0.55, 1 - this.wave * 0.025);
        this._spawnTimer = (entry.delay || 1.0) * speedScale;
      }
      return;
    }

    // Queue empty: check if arena cleared
    if (activeEnemyCount === 0 && !activeBossAlive) {
      if (this.intermissionTimer <= 0) {
        // Start 2.4s victory intermission with +25 HP overshield regen
        this.intermissionTimer = 2.4;
        const nextWave = this.wave + 1;
        this.waveClearedData = {
          wave: this.wave,
          nextWave,
          nextSubtitle: this.getWaveSubtitle(nextWave),
          healBonus: 25,
          timer: 2.4,
          maxTimer: 2.4,
        };
      } else {
        this.intermissionTimer -= dt;
        if (this.waveClearedData) {
          this.waveClearedData.timer = this.intermissionTimer;
        }
        if (this.intermissionTimer <= 0) {
          const bonus = this.waveClearedData?.healBonus || 25;
          this.waveClearedData = null;
          onWaveCleared(this.wave + 1, bonus);
        }
      }
    }
  }
}
