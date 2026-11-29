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
    this.bannerTimer = this.isBossWave ? 2.6 : 1.8;
    this.intermissionTimer = 0;
    this._spawnQueue = [];
    this._spawnTimer = 0.55;
    this._bossSpawned = false;

    if (this.isBossWave) {
      this._spawnQueue.push({ type: 'boss', delay: 0.9 });
      // Light escort swarmers during boss fight
      const escortCount = Math.min(8, 2 + Math.floor(waveNumber / 5) * 2);
      for (let i = 0; i < escortCount; i++) {
        this._spawnQueue.push({ type: 'swarmer', count: 2, delay: 4.5 });
      }
      return;
    }

    const budget = 7 + Math.floor(waveNumber * 3.2);
    let remaining = budget;

    while (remaining > 0) {
      const roll = Math.random();
      if (waveNumber >= 3 && remaining >= 3 && roll < 0.28) {
        this._spawnQueue.push({ type: 'orbiter', count: 1, delay: 1.05 });
        remaining -= 3;
      } else if (waveNumber >= 2 && remaining >= 2 && roll < 0.56) {
        this._spawnQueue.push({ type: 'charger', count: 1, delay: 0.9 });
        remaining -= 2;
      } else {
        const groupSize = Math.min(remaining, 3 + Math.floor(Math.random() * 3));
        this._spawnQueue.push({ type: 'swarmer', count: groupSize, delay: 1.15 });
        remaining -= groupSize;
      }
    }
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
