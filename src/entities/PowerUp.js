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

  static pickRandomType(wave = 1, opts = null) {
    const w = Math.max(1, Number(wave) || 1);
    const tuning = getWaveTuning(w);
    const hpW = tuning.hpOrbWeight;           // Math.max(0.24, 0.45 - 0.014 * w)
    const multW = tuning.multiplierOrbWeight; // Math.max(0.15, 0.35 - 0.015 * w)
    const roll = Math.random();
    const baseBombChance = w <= 4 ? 0.008
      : w <= 8 ? 0.015
      : w <= 14 ? 0.022
      : w <= 22 ? 0.028
      : 0.035;
    let bombChance = baseBombChance;
    if (opts && typeof opts === 'object') {
      // Only elites / specials / bosses drop ATOM bombs (2x weight for elites/specials, 0 for regular fodder)
      bombChance = (opts.isElite || opts.isSpecial || opts.allowBomb)
        ? Math.min(0.06, baseBombChance * (opts.isElite ? 2.0 : 1.5))
        : 0;
    }
    if (roll < bombChance) return 'bomb';
    if (roll < 0.12) return 'drone';
    if (roll < 0.18) return 'magnet';
    if (roll < 0.24) return 'speed';
    if (roll < 0.30) return 'bait_core';
    // Scale HP & Multiplier orb shares dynamically as wave rises
    const rem = Math.random() * (hpW + multW + 0.55);
    if (rem < hpW) {
      return Math.random() < 0.68 ? 'shield' : 'health';
    }
    if (rem < hpW + multW) {
      return Math.random() < 0.5 ? 'overdrive' : 'spread';
    }
    return Math.random() < 0.5 ? 'missile' : 'laser';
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
  update(dt, playerX, playerY, magnetMult = 1.0) {
    this.life -= dt;
    this.pulse += dt * 4.5;

    // Gentle drift damping
    this.vx *= Math.exp(-2.2 * dt);
    this.vy *= Math.exp(-2.2 * dt);

    // Magnetic attraction when player approaches (Apex Gold chassis extends reach)
    const dx = playerX - this.x;
    const dy = playerY - this.y;
    const dist = Math.hypot(dx, dy);
    const magnetRadius = 150 * (magnetMult || 1.0);
    if (dist < magnetRadius && dist > 0.01) {
      const pull = (1 - dist / magnetRadius) * 420;
      this.vx += (dx / dist) * pull * dt;
      this.vy += (dy / dist) * pull * dt;
    }

    this.x += this.vx * dt;
    this.y += this.vy * dt;
    return this.life > 0;
  }
}
