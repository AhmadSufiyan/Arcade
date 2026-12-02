/**
 * Stackable power-up pickups dropped by defeated enemies, bosses, and timed bonuses.
 * Types: 'spread' | 'overdrive' | 'shield' | 'health' | 'double' | 'missile' | 'laser' | 'bomb'
 */
export class PowerUp {
  static TYPES = ['spread', 'overdrive', 'shield', 'health', 'missile', 'laser', 'bomb', 'bait_core'];

  static CONFIG = {
    spread: { color: '#38f2ff', short: 'SPR', label: 'SPREAD' },
    overdrive: { color: '#ff3df2', short: 'OVR', label: 'OVERDRIVE' },
    shield: { color: '#42ff9e', short: 'SHD', label: 'SHIELD' },
    health: { color: '#ff4d88', short: 'HP+', label: 'HEALTH +50%' },
    double: { color: '#ffe638', short: '2X', label: 'DOUBLE FIRE' },
    missile: { color: '#ff7b29', short: 'MSL', label: 'MISSILES' },
    laser: { color: '#00ffe5', short: 'LSR', label: 'MEGA LASER' },
    bomb: { color: '#ff385c', short: 'NUK', label: 'ATOMIC BOMB' },
    bait_core: { color: '#f97316', short: 'RSK', label: 'RISK CORE (+PWR / AMBUSH)' },
  };

  static pickRandomType() {
    const roll = Math.random();
    if (roll < 0.07) return 'bomb';
    if (roll < 0.23) return 'bait_core';
    if (roll < 0.31) return 'shield';
    if (roll < 0.36) return 'health';
    const offensivePool = ['spread', 'overdrive', 'missile', 'laser'];
    return offensivePool[Math.floor(Math.random() * offensivePool.length)];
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
