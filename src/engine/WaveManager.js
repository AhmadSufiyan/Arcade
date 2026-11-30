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
  }

  startWave(waveNumber) {
    this.wave = waveNumber;
    this.isBossWave = waveNumber % 5 === 0;
    this.bannerTimer = this.isBossWave ? 2.6 : 1.8;
    this.intermissionTimer = 0;
    this.waveClearedData = null;
    this._spawnQueue = [];
    this._spawnTimer = waveNumber === 1 ? 0.35 : 0.45;
    this._bossSpawned = false;
    this.pressureSpikePending = waveNumber >= 3 && !this.isBossWave;
    this.pressureSpikeAlert = 0;
    this.waveTimer = 0;

    // Boss Wave: Dreadnought encounter with light escort support
    if (this.isBossWave) {
      this._spawnQueue.push({ type: 'boss', delay: 0.9 });
      const escortCount = Math.min(8, 2 + Math.floor(waveNumber / 5) * 2);
      for (let i = 0; i < escortCount; i++) {
        this._spawnQueue.push({ type: 'swarmer', count: 2, delay: 4.5 });
      }
      return;
    }

    // Wave 1: Immediate engagement - brisk scout formations (learn combat without sluggish delays)
    if (waveNumber === 1) {
      this._spawnQueue.push({ type: 'scout', count: 2, delay: 0.35, topOnly: true });
      this._spawnQueue.push({ type: 'scout', count: 3, formation: 'echelon', delay: 0.55, topOnly: true });
      this._spawnQueue.push({ type: 'scout', count: 4, formation: 'wall', delay: 0.65, topOnly: true });
      this._spawnQueue.push({ type: 'scout', count: 3, delay: 0.6, topOnly: true });
      return;
    }

    // Wave 2: Sector Patrol - introduces formation wall, V-shape swarmers & Charger
    if (waveNumber === 2) {
      this._spawnQueue.push({ type: 'scout', count: 4, formation: 'wall', delay: 0.65, topOnly: true });
      this._spawnQueue.push({ type: 'swarmer', count: 3, formation: 'v-shape', delay: 0.85 });
      this._spawnQueue.push({ type: 'charger', count: 1, delay: 1.0 });
      this._spawnQueue.push({ type: 'swarmer', count: 3, delay: 0.9 });
      this._spawnQueue.push({ type: 'scout', count: 2, delay: 0.8 });
      return;
    }

    // Wave 3: Tactical Threat - First Elite Mini-Boss (Elite Charger) & Crystalline Splitters
    if (waveNumber === 3) {
      this._spawnQueue.push({ type: 'charger', isElite: true, eliteTitle: 'ELITE CHARGER', count: 1, delay: 1.1 });
      this._spawnQueue.push({ type: 'splitter', count: 2, delay: 1.2 });
      this._spawnQueue.push({ type: 'swarmer', count: 4, formation: 'v-shape', delay: 1.0 });
      this._spawnQueue.push({ type: 'scout', count: 3, formation: 'wall', delay: 0.9 });
      return;
    }

    // Wave 4: High Alert - Snipers, Asteroid Cover & Pincer Formations
    if (waveNumber === 4) {
      this._spawnQueue.push({ type: 'asteroid', count: 1, delay: 0.6 });
      this._spawnQueue.push({ type: 'sniper', count: 1, delay: 1.4 });
      this._spawnQueue.push({ type: 'charger', count: 2, formation: 'pincer', delay: 1.5 });
      this._spawnQueue.push({ type: 'orbiter', count: 3, formation: 'circle', delay: 1.6 });
      this._spawnQueue.push({ type: 'asteroid', count: 1, delay: 0.8 });
      this._spawnQueue.push({ type: 'sniper', count: 1, delay: 1.4 });
      this._spawnQueue.push({ type: 'swarmer', count: 4, formation: 'v-shape', delay: 1.2 });
      return;
    }

    // Wave 6: Armored Incursion - Shielded Vanguard Debut & Heavy Cruisers
    if (waveNumber === 6) {
      this._spawnQueue.push({ type: 'shielded', count: 1, delay: 1.2 });
      this._spawnQueue.push({ type: 'heavy', count: 1, delay: 1.5 });
      this._spawnQueue.push({ type: 'swarmer', count: 5, formation: 'v-shape', delay: 1.2 });
      this._spawnQueue.push({ type: 'shielded', count: 1, delay: 1.4 });
      this._spawnQueue.push({ type: 'sniper', count: 1, delay: 1.3 });
      this._spawnQueue.push({ type: 'charger', count: 2, formation: 'pincer', delay: 1.4 });
      return;
    }

    // Wave 7: Nebula Ambush - Elite Shielded Vanguard & Circle Formations
    if (waveNumber === 7) {
      this._spawnQueue.push({ type: 'shielded', isElite: true, eliteTitle: 'AEGIS COMMODORE', count: 1, delay: 1.8 });
      this._spawnQueue.push({ type: 'orbiter', count: 4, formation: 'circle', delay: 1.6 });
      this._spawnQueue.push({ type: 'sniper', count: 2, delay: 1.4 });
      this._spawnQueue.push({ type: 'splitter', count: 2, delay: 1.3 });
      this._spawnQueue.push({ type: 'swarmer', count: 6, formation: 'wall', delay: 1.2 });
      return;
    }

    // Wave 8+: Escalated Combat with Armored Heavy Cruisers, Shielded Vanguards, Formations & Asteroids
    const budget = 14 + Math.round(waveNumber * 1.8);
    let remaining = budget;

    // Tactical cover asteroids
    if (Math.random() < 0.7) {
      this._spawnQueue.push({ type: 'asteroid', count: 1, delay: 0.8 });
    }

    // Every 3 waves (e.g. 9, 12), spawn an Elite Dread Cruiser
    if (waveNumber % 3 === 0) {
      this._spawnQueue.push({
        type: 'heavy',
        isElite: true,
        eliteTitle: 'DREAD CRADLE',
        count: 1,
        delay: 1.8,
      });
      remaining -= 5;
    }

    while (remaining > 0) {
      const roll = Math.random();
      if (remaining >= 5 && roll < 0.22) {
        // Shielded Vanguard Cruiser
        this._spawnQueue.push({ type: 'shielded', count: 1, delay: 1.35 });
        remaining -= 4;
      } else if (remaining >= 4 && roll < 0.40) {
        // Armored Heavy Cruiser
        this._spawnQueue.push({ type: 'heavy', count: 1, delay: 1.4 });
        remaining -= 4;
      } else if (remaining >= 4 && roll < 0.58) {
        // Pincer or Circle formation
        const form = Math.random() < 0.5 ? 'pincer' : 'circle';
        const fCount = form === 'pincer' ? 2 : 4;
        const fType = form === 'pincer' ? 'charger' : 'orbiter';
        this._spawnQueue.push({ type: fType, count: fCount, formation: form, delay: 1.5 });
        remaining -= fCount;
      } else if (remaining >= 3 && roll < 0.72) {
        // Long-range Sniper Marksman
        this._spawnQueue.push({ type: 'sniper', count: 1, delay: 1.3 });
        remaining -= 3;
      } else if (remaining >= 3 && roll < 0.85) {
        // Crystalline Splitter
        this._spawnQueue.push({ type: 'splitter', count: 1, delay: 1.2 });
        remaining -= 3;
      } else {
        // Swarmer Formation Cluster (V-Shape or Wall)
        const form = Math.random() < 0.6 ? 'v-shape' : 'wall';
        const groupSize = Math.min(remaining, 3 + Math.floor(Math.random() * 3));
        this._spawnQueue.push({ type: 'swarmer', count: groupSize, formation: form, delay: 1.1 });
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
      2: 'SECTOR PATROL — SQUADRON WALL',
      3: 'TACTICAL THREAT — ELITE CHARGER',
      4: 'SNIPER SIGHTS & PINCER AMBUSH',
      6: 'ARMORED INCURSION — SHIELDED VANGUARDS',
      7: 'NEBULA AMBUSH — AEGIS COMMODORE',
      8: 'ASTEROID BELT HAZARD — DENSE ROCK',
      9: 'NIGHTMARE SQUADRON — MAXIMUM BREACH',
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
      4: 'PINCER',
      6: 'SHIELDED',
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
        const speedScale = Math.max(0.55, 1 - this.wave * 0.025);
        this._spawnTimer = (entry.delay || 1.0) * speedScale;
      }
      return;
    }

    // Queue empty: check if arena cleared
    if (activeEnemyCount === 0 && !activeBossAlive) {
      if (this.intermissionTimer <= 0) {
        // Tapered overshield recovery: generous early on, leaner in deep waves
        let healBonus = 25;
        if (this.wave >= 11) {
          healBonus = 5;
        } else if (this.wave >= 8) {
          healBonus = 10;
        } else if (this.wave >= 5) {
          healBonus = 18;
        }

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
          const bonus = this.waveClearedData?.healBonus ?? 25;
          this.waveClearedData = null;
          onWaveCleared(this.wave + 1, bonus);
        }
      }
    }
  }
}
