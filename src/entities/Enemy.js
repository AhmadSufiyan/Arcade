/**
 * Enemy archetypes:
 * 1. Swarmer: fast sine-wave formation drone
 * 2. Charger: locks onto player, telegraphs laser sight for 0.8s, then dashes
 * 3. Orbiter: circles player at medium distance and fires aimed plasma bolts
 */
export class Enemy {
  /**
   * @param {'swarmer'|'charger'|'orbiter'} type
   * @param {number} x
   * @param {number} y
   * @param {number} wave
   * @param {object} [opts]
   */
  constructor(type, x, y, wave, opts = {}) {
    this.type = type;
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.angle = 0;
    this.hitFlash = 0;
    this.age = 0;

    const waveScale = 1 + (wave - 1) * 0.08;

    if (type === 'swarmer') {
      this.radius = 13;
      this.maxHp = Math.round(18 + wave * 2.2);
      this.hp = this.maxHp;
      this.score = 100;
      this.color = '#ff4fd8';
      this.speed = Math.min(275, 175 * waveScale);
      this.wavePhase = opts.phase ?? Math.random() * Math.PI * 2;
      this.waveFreq = 5.4;
      this.waveAmp = 115;
    } else if (type === 'charger') {
      this.radius = 17;
      this.maxHp = Math.round(46 + wave * 5);
      this.hp = this.maxHp;
      this.score = 220;
      this.color = '#ff385c';
      this.speed = Math.min(220, 145 * waveScale);
      this.state = 'approach'; // 'approach' | 'telegraph' | 'dash' | 'recover'
      this.stateTimer = 0.6 + Math.random() * 0.6;
      this.chargeAngle = 0;
      this.telegraphDuration = 0.8;
    } else {
      // orbiter
      this.radius = 16;
      this.maxHp = Math.round(40 + wave * 4.5);
      this.hp = this.maxHp;
      this.score = 200;
      this.color = '#ffb838';
      this.speed = Math.min(230, 155 * waveScale);
      this.orbitRadius = 215 + Math.random() * 55;
      this.orbitDir = Math.random() < 0.5 ? 1 : -1;
      this.fireCooldown = Math.max(0.95, 1.65 - wave * 0.04);
      this.fireTimer = 0.8 + Math.random() * 0.7;
      this.boltSpeed = Math.min(390, 260 + wave * 10);
    }
  }

  takeDamage(amount) {
    this.hp -= amount;
    this.hitFlash = 0.09;
    return this.hp <= 0;
  }

  /**
   * @param {number} dt
   * @param {number} playerX
   * @param {number} playerY
   * @param {number} width
   * @param {number} height
   * @param {(projOpts: object) => void} onFire
   */
  update(dt, playerX, playerY, width, height, onFire) {
    this.age += dt;
    if (this.hitFlash > 0) this.hitFlash = Math.max(0, this.hitFlash - dt);

    const dx = playerX - this.x;
    const dy = playerY - this.y;
    const dist = Math.max(0.001, Math.hypot(dx, dy));
    const dirX = dx / dist;
    const dirY = dy / dist;

    if (this.type === 'swarmer') {
      this.wavePhase += this.waveFreq * dt;
      const perpX = -dirY;
      const perpY = dirX;
      const osc = Math.cos(this.wavePhase) * this.waveAmp;
      this.vx = dirX * this.speed + perpX * osc;
      this.vy = dirY * this.speed + perpY * osc;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.angle = Math.atan2(this.vy, this.vx);
      return;
    }

    if (this.type === 'charger') {
      if (this.state === 'approach') {
        this.vx = dirX * this.speed;
        this.vy = dirY * this.speed;
        this.x += this.vx * dt;
        this.y += this.vy * dt;
        this.angle = Math.atan2(dy, dx);
        this.stateTimer -= dt;
        const insideArena =
          this.x > 35 &&
          this.x < width - 35 &&
          this.y > 35 &&
          this.y < height - 35;
        if (this.stateTimer <= 0 && insideArena && dist < 520) {
          this.state = 'telegraph';
          this.stateTimer = this.telegraphDuration; // Exact 0.8s telegraph lock
          this.chargeAngle = Math.atan2(dy, dx);
          this.angle = this.chargeAngle;
          this.vx = 0;
          this.vy = 0;
        }
      } else if (this.state === 'telegraph') {
        this.stateTimer -= dt;
        // Lock angle onto player during first half of telegraph, freeze aim for final 0.35s so dodge is fair
        if (this.stateTimer > 0.35) {
          this.chargeAngle = Math.atan2(dy, dx);
          this.angle = this.chargeAngle;
        }
        if (this.stateTimer <= 0) {
          this.state = 'dash';
          this.stateTimer = 0.52;
          const dashSpeed = 790;
          this.vx = Math.cos(this.chargeAngle) * dashSpeed;
          this.vy = Math.sin(this.chargeAngle) * dashSpeed;
        }
      } else if (this.state === 'dash') {
        this.x += this.vx * dt;
        this.y += this.vy * dt;
        this.stateTimer -= dt;
        // Bounce or end dash cleanly near screen border
        if (
          this.stateTimer <= 0 ||
          this.x < 18 ||
          this.x > width - 18 ||
          this.y < 18 ||
          this.y > height - 18
        ) {
          this.x = Math.max(18, Math.min(width - 18, this.x));
          this.y = Math.max(18, Math.min(height - 18, this.y));
          this.state = 'recover';
          this.stateTimer = 0.55;
          this.vx *= 0.15;
          this.vy *= 0.15;
        }
      } else {
        // recover
        this.vx *= Math.exp(-5 * dt);
        this.vy *= Math.exp(-5 * dt);
        this.x += this.vx * dt;
        this.y += this.vy * dt;
        this.stateTimer -= dt;
        if (this.stateTimer <= 0) {
          this.state = 'approach';
          this.stateTimer = 1.0 + Math.random() * 0.5;
        }
      }
      return;
    }

    // Orbiter: maintains medium standoff ring & fires aimed plasma bolts
    const radialError = dist - this.orbitRadius;
    const radialSpeed = Math.max(-this.speed, Math.min(this.speed, radialError * 1.8));
    const tangX = -dirY * this.orbitDir;
    const tangY = dirX * this.orbitDir;

    this.vx = dirX * radialSpeed + tangX * this.speed;
    this.vy = dirY * radialSpeed + tangY * this.speed;
    this.x += this.vx * dt;
    this.y += this.vy * dt;

    // Keep orbiter gently within playable arena
    const pad = 26;
    this.x = Math.max(pad, Math.min(width - pad, this.x));
    this.y = Math.max(pad, Math.min(height - pad, this.y));
    this.angle = Math.atan2(dy, dx);

    this.fireTimer -= dt;
    if (this.fireTimer <= 0) {
      this.fireTimer = this.fireCooldown;
      onFire({
        x: this.x + dirX * (this.radius + 4),
        y: this.y + dirY * (this.radius + 4),
        vx: dirX * this.boltSpeed,
        vy: dirY * this.boltSpeed,
        isPlayer: false,
        damage: 18,
        color: '#ffb838',
        kind: 'plasma',
        radius: 5.5,
        maxLife: 3.0,
      });
    }
  }
}
