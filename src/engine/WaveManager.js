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

    this._spawnQueue = [];
    this._spawnTimer = 0;
    this._bossSpawned = false;
  }

  reset() {
    this.wave = 1;
    this.isBossWave = false;
    this.bannerTimer = 0;
    this.intermissionTimer = 0;
    this._spawnQueue = [];
    this._spawnTimer = 0;
    this._bossSpawned = false;
  }

  startWave(waveNumber) {
    this.wave = waveNumber;
    this.isBossWave = waveNumber % 5 === 0;
    this.bannerTimer = this.isBossWave ? 2.8 : 2.0;
    this.intermissionTimer = 0;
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

    // Wave 2: Patrol Incursion - Easy Scouts + basic Swarmer pairs
    if (waveNumber === 2) {
      this._spawnQueue.push({ type: 'scout', count: 2, delay: 1.1, topOnly: true });
      this._spawnQueue.push({ type: 'swarmer', count: 2, delay: 1.3 });
      this._spawnQueue.push({ type: 'scout', count: 2, delay: 1.2 });
      this._spawnQueue.push({ type: 'swarmer', count: 3, delay: 1.4 });
      return;
    }

    // Wave 3: Tactical Squadron - Introduction of Chargers
    if (waveNumber === 3) {
      this._spawnQueue.push({ type: 'swarmer', count: 2, delay: 1.1 });
      this._spawnQueue.push({ type: 'charger', count: 1, delay: 1.3 });
      this._spawnQueue.push({ type: 'scout', count: 2, delay: 1.0 });
      this._spawnQueue.push({ type: 'swarmer', count: 3, delay: 1.2 });
      this._spawnQueue.push({ type: 'charger', count: 1, delay: 1.4 });
      return;
    }

    // Wave 4: Plasma Squadron - Introduction of Orbiters (shooting plasma bullets)
    if (waveNumber === 4) {
      this._spawnQueue.push({ type: 'swarmer', count: 3, delay: 1.0 });
      this._spawnQueue.push({ type: 'orbiter', count: 1, delay: 1.3 });
      this._spawnQueue.push({ type: 'charger', count: 1, delay: 1.2 });
      this._spawnQueue.push({ type: 'swarmer', count: 3, delay: 1.1 });
      this._spawnQueue.push({ type: 'orbiter', count: 1, delay: 1.3 });
      this._spawnQueue.push({ type: 'charger', count: 1, delay: 1.2 });
      return;
    }

    // Wave 6+: Escalated Combat with Armored Heavy Cruisers & multi-flank squadrons
    const budget = 16 + (waveNumber - 5) * 4;
    let remaining = budget;

    while (remaining > 0) {
      const roll = Math.random();
      if (waveNumber >= 6 && remaining >= 4 && roll < 0.28) {
        // Armored Heavy Cruiser
        this._spawnQueue.push({ type: 'heavy', count: 1, delay: 1.4 });
        remaining -= 4;
      } else if (remaining >= 3 && roll < 0.52) {
        // Plasma Orbiter
        this._spawnQueue.push({ type: 'orbiter', count: 1, delay: 1.0 });
        remaining -= 3;
      } else if (remaining >= 2 && roll < 0.78) {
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
   */
  getWaveSubtitle() {
    if (this.isBossWave) {
      if (this.wave % 10 === 0) {
        const mult = Math.pow(5, Math.floor(this.wave / 10));
        return `WARNING: TITAN CLASS BOSS ENCOUNTER (${mult}X POWER)`;
      }
      const tier = Math.max(1, Math.floor(this.wave / 5));
      const names = ['AEGIS DREADNOUGHT', 'VOID CARRIER', 'CHRONO BEHEMOTH'];
      const name = names[Math.min(names.length - 1, tier - 1)] || `OVERLORD TIER ${tier}`;
      return `WARNING: ${name} DETECTED`;
    }
    const titles = {
      1: 'TRAINING RECON — EASY TARGETS',
      2: 'SECTOR PATROL — LIGHT SWARM',
      3: 'TACTICAL THREAT — CHARGERS DETECTED',
      4: 'HIGH ALERT — PLASMA SQUADRON',
      6: 'ARMORED INCURSION — HEAVY CRUISERS',
      7: 'ADVANCED COMBAT — HOSTILE FLANK',
      8: 'COMBAT OVERDRIVE — MAXIMUM ESCALATION',
      9: 'NIGHTMARE SQUADRON — SECTOR BREACH',
    };
    return titles[this.wave] || `SECTOR HAZARD LEVEL ${this.wave}`;
  }

  /**
   * Short label for HUD top-center readout.
   */
  getWaveShortLabel() {
    if (this.isBossWave) return 'BOSS FIGHT';
    const labels = {
      1: 'EASY RECON',
      2: 'PATROL',
      3: 'CHARGERS',
      4: 'PLASMA',
      6: 'HEAVY ARMOR',
      7: 'FLANKING',
      8: 'OVERDRIVE',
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
   * @param {(nextWave: number) => void} onWaveCleared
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
        this.intermissionTimer = 1.35;
      } else {
        this.intermissionTimer -= dt;
        if (this.intermissionTimer <= 0) {
          onWaveCleared(this.wave + 1);
        }
      }
    }
  }
}
