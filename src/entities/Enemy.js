/**
 * Enemy archetypes:
 * 1. Scout: Easy introductory target (slow, gentle glide, 1-shot pop, no shooting)
 * 2. Swarmer: Fast sine-wave formation drone
 * 3. Charger: Locks onto player, telegraphs laser sight, then dashes
 * 4. Orbiter: Circles player at medium distance and fires aimed plasma bolts
 * 5. Heavy: Armored cruiser with dual plasma cannons (Wave 6+)
 */
export class Enemy {
  /**
   * @param {'scout'|'swarmer'|'charger'|'orbiter'|'heavy'} type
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

    if (type === 'scout') {
      // Easy Introductory Target: low HP, gentle predictable drift, no shooting
      this.radius = 13;
      this.maxHp = Math.round(9 + wave * 1.4); // 10-12 HP (1-shot pop from 14-dmg player bullet)
      this.hp = this.maxHp;
      this.score = 100;
      this.color = '#42ff9e';
      this.speed = Math.min(160, 95 + wave * 8); // Gentle slow approach
    } else if (type === 'swarmer') {
      this.radius = 13;
      this.maxHp = Math.round(14 + wave * 2.2);
      this.hp = this.maxHp;
      this.score = 200;
      this.color = '#ff4fd8';
      this.speed = Math.min(275, 140 + wave * 14);
      this.wavePhase = opts.phase ?? Math.random() * Math.PI * 2;
      this.waveFreq = Math.min(5.4, 3.8 + wave * 0.25);
      this.waveAmp = Math.min(115, 50 + wave * 10);
    } else if (type === 'charger') {
      this.radius = 17;
      this.maxHp = Math.round(42 + wave * 4.5);
      this.hp = this.maxHp;
      this.score = 400;
      this.color = '#ff385c';
      this.speed = Math.min(230, 135 + wave * 11);
      this.state = 'approach'; // 'approach' | 'telegraph' | 'dash' | 'recover'
      this.stateTimer = 0.7 + Math.random() * 0.6;
      this.chargeAngle = 0;
      this.telegraphDuration = Math.max(0.62, 0.95 - Math.max(0, wave - 3) * 0.04);
    } else if (type === 'heavy') {
      // Advanced Armored Cruiser: heavy armor, slow, fires dual spread plasma bursts
      this.radius = 23;
      this.maxHp = Math.round(85 + wave * 12);
      this.hp = this.maxHp;
      this.score = 800;
      this.color = '#c084fc';
      this.speed = Math.min(145, 90 + wave * 5);
      this.fireCooldown = Math.max(1.8, 2.6 - wave * 0.05);
      this.fireTimer = 1.2 + Math.random() * 0.8;
      this.boltSpeed = Math.min(340, 240 + wave * 8);
    } else {
      // orbiter
      this.radius = 16;
      this.maxHp = Math.round(36 + wave * 4.0);
      this.hp = this.maxHp;
      this.score = 600;
      this.color = '#ffb838';
      this.speed = Math.min(225, 140 + wave * 10);
      this.orbitRadius = 215 + Math.random() * 55;
      this.orbitDir = Math.random() < 0.5 ? 1 : -1;
      this.fireCooldown = Math.max(0.95, 2.1 - wave * 0.07);
      this.fireTimer = 1.0 + Math.random() * 0.7;
      this.boltSpeed = Math.min(390, 240 + wave * 10);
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

    if (this.type === 'scout') {
      // Easy Introductory Target: steady, smooth, gentle drift towards player without abrupt turns
      const osc = Math.sin(this.age * 2.4) * 18;
      const perpX = -dirY;
      const perpY = dirX;
      this.vx = dirX * this.speed + perpX * osc;
      this.vy = dirY * this.speed + perpY * osc;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.angle = Math.atan2(this.vy, this.vx);
      return;
    }

    if (this.type === 'heavy') {
      // Armored Cruiser: heavy steady advance, fires dual aimed plasma cannons
      this.vx = dirX * this.speed;
      this.vy = dirY * this.speed;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.angle = Math.atan2(dy, dx);

      this.fireTimer -= dt;
      if (this.fireTimer <= 0) {
        this.fireTimer = this.fireCooldown;
        for (const side of [-14, 14]) {
          const perpX = -dirY * side;
          const perpY = dirX * side;
          onFire({
            x: this.x + dirX * (this.radius + 4) + perpX,
            y: this.y + dirY * (this.radius + 4) + perpY,
            vx: dirX * this.boltSpeed,
            vy: dirY * this.boltSpeed,
            isPlayer: false,
            damage: 22,
            color: '#c084fc',
            kind: 'plasma',
            radius: 6,
            maxLife: 3.5,
          });
        }
      }
      return;
    }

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
