import { getWaveTuning } from '../engine/WaveManager.js';

/**
 * Stackable power-up pickups dropped by defeated enemies, bosses, and timed bonuses.
 * Types: 'spread' | 'overdrive' | 'shield' | 'health' | 'double' | 'missile' | 'laser' | 'bomb' | 'bait_core'
 */
export class PowerUp {
  static TYPES = ['spread', 'overdrive', 'shield', 'health', 'speed', 'missile', 'laser', 'bomb', 'magnet', 'drone', 'bait_core'];

  static CONFIG = {
    spread: { color: '#38f2ff', short: 'SPR', label: 'SPREAD' },
    overdrive: { color: '#ff3df2', short: 'OVR', label: 'OVERDRIVE' },
    shield: { color: '#42ff9e', short: 'SHD', label: 'SHIELD' },
    health: { color: '#ff4d88', short: 'HP+', label: 'HEALTH +50%' },
    speed: { color: '#38bdf8', short: 'SPD', label: 'SPEED BOOST' },
    double: { color: '#ffe638', short: '2X', label: 'DOUBLE FIRE' },
    missile: { color: '#ff7b29', short: 'MSL', label: 'MISSILES' },
    laser: { color: '#00ffe5', short: 'LSR', label: 'MEGA LASER' },
    bomb: { color: '#ff385c', short: 'NUK', label: 'ATOMIC BOMB' },
    bait_core: { color: '#f97316', short: 'RSK', label: 'RISK CORE (+PWR / AMBUSH)' },
    coin: { color: '#fbbf24', short: '$', label: 'AETHER COIN' },
    magnet: { color: '#a855f7', short: 'MAG', label: 'ORB MAGNET' },
    drone: { color: '#38bdf8', short: 'DRN', label: 'ESCORT DRONE' },
  };

  static pickRandomType(wave = 1, rng = Math.random, allowBomb = true) {
    const rand = typeof rng === 'function' ? rng : Math.random;
    const tuning = getWaveTuning(wave);
    const hpW = tuning.hpOrbWeight;
    const multW = tuning.multiplierOrbWeight;
    const w = Math.max(1, Number(wave) || 1);

    // --- BOMB ECONOMY (tightened) ---
    // Never show/drop 'bomb' when wave budget or inventory limit is already full.
    let bombChance = 0;
    if (allowBomb) {
      if (w <= 4)       bombChance = 0.003;   // 0.3% — strictly scarce early so starting charge counts
      else if (w <= 8)  bombChance = 0.010;   // 1.0%
      else if (w <= 14) bombChance = 0.016;   // 1.6%
      else if (w <= 22) bombChance = 0.022;   // 2.2%
      else              bombChance = 0.028;   // hard cap 2.8%
    }

    const roll = rand();
    if (allowBomb && roll < bombChance) return 'bomb';

    if (roll < 0.11) return 'drone';
    if (roll < 0.17) return 'magnet';
    if (roll < 0.23) return 'speed';
    if (roll < 0.29) return 'bait_core';

    const rem = rand() * (hpW + multW + 0.55);
    if (rem < hpW) {
      return rand() < 0.68 ? 'shield' : 'health';
    }
    if (rem < hpW + multW) {
      return rand() < 0.5 ? 'overdrive' : 'spread';
    }
    return rand() < 0.5 ? 'missile' : 'laser';
  }

  constructor(x, y, type) {
    this.x = x;
    this.y = y;
    this.type = type;
    this.radius = 13;
    this.life = 14;
    this.maxLife = 14;
    this.pulse = Math.random() * Math.PI * 2;
    const angle = Math.random() * Math.PI * 2;
    this.vx = Math.cos(angle) * 32;
    this.vy = Math.sin(angle) * 32;
  }

  /**
   * @param {number} dt
   * @param {number} playerX
   * @param {number} playerY
   * @returns {boolean} false when expired
   */
  update(dt, playerX, playerY, magnetMult = 1.0, width = 0, height = 0) {
    this.life -= dt;
    this.pulse += dt * 4.5;

    // Gentle drift damping
    this.vx *= Math.exp(-2.2 * dt);
    this.vy *= Math.exp(-2.2 * dt);

    // Stronger magnetic attraction + arena edge containment so pickups don't strand near borders
    const dx = playerX - this.x;
    const dy = playerY - this.y;
    const dist = Math.hypot(dx, dy);
    const isCoin = this.type === 'coin';
    const magnetRadius = (isCoin ? 245 : 205) * (magnetMult || 1.0);
    if (dist < magnetRadius && dist > 0.01) {
      const pull = (1 - dist / magnetRadius) * (isCoin ? 680 : 560);
      this.vx += (dx / dist) * pull * dt;
      this.vy += (dy / dist) * pull * dt;
    }

    this.x += this.vx * dt;
    this.y += this.vy * dt;
    if (width > 64 && height > 80) {
      const padX = 24;
      const padY = 44;
      if (this.x < padX) {
        this.x = padX;
        this.vx = Math.abs(this.vx) * 0.5;
      } else if (this.x > width - padX) {
        this.x = width - padX;
        this.vx = -Math.abs(this.vx) * 0.5;
      }
      if (this.y < padY) {
        this.y = padY;
        this.vy = Math.abs(this.vy) * 0.5;
      } else if (this.y > height - padY) {
        this.y = height - padY;
        this.vy = -Math.abs(this.vy) * 0.5;
      }
    }
    return this.life > 0;
  }
}
