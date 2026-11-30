/**
 * Enemy archetypes:
 * 1. Scout: Easy introductory target (slow, gentle glide, 1-shot pop, no shooting)
 * 2. Swarmer: Fast sine-wave formation drone
 * 3. Charger: Locks onto player, telegraphs laser sight, then dashes
 * 4. Orbiter: Circles player at medium distance and fires aimed plasma bolts
 * 5. Heavy: Armored cruiser with dual plasma cannons (Wave 6+)
 * 6. Splitter: Crystalline twin-pod ship that splits into 2 mini-swarmers on death
 * 7. Sniper: Long-range marksman that telegraphs with laser line for 1.2s before firing
 * 8. Asteroid: Drifting destructible cover hazard that absorbs shots
 */
export class Enemy {
  /**
   * @param {'scout'|'swarmer'|'charger'|'orbiter'|'heavy'|'splitter'|'sniper'|'asteroid'} type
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
    this.opts = opts;

    if (type === 'scout') {
      // Easy Introductory Target: low HP, gentle predictable drift, no shooting
      this.radius = 13;
      this.maxHp = Math.round(9 + wave * 1.4); // 10-12 HP (1-shot pop from 14-dmg player bullet)
      this.hp = this.maxHp;
      this.score = 100;
      this.color = '#42ff9e';
      this.speed = Math.min(160, 95 + wave * 8); // Gentle slow approach
    } else if (type === 'swarmer') {
      this.radius = opts.isChild ? 10 : 13;
      this.maxHp = opts.isChild ? Math.round(10 + wave * 1.2) : Math.round(14 + wave * 2.2);
      this.hp = this.maxHp;
      this.score = opts.isChild ? 100 : 200;
      this.color = opts.isChild ? '#ec4899' : '#ff4fd8';
      this.speed = Math.min(285, 145 + wave * 14);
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
    } else if (type === 'splitter') {
      // Splitter: Crystalline twin-core ship that splits into 2 mini-swarmers on death
      this.radius = 18;
      this.maxHp = Math.round(38 + wave * 4.2);
      this.hp = this.maxHp;
      this.score = 500;
      this.color = '#a855f7';
      this.speed = Math.min(190, 115 + wave * 9);
      this.splitCount = 2;
    } else if (type === 'sniper') {
      // Sniper: High-threat marksman that aims glowing red telegraph laser sight for 1.2s
      this.radius = 19;
      this.maxHp = Math.round(48 + wave * 4.8);
      this.hp = this.maxHp;
      this.score = 700;
      this.color = '#ef4444';
      this.speed = Math.min(135, 85 + wave * 6);
      this.preferredDist = 340 + Math.random() * 70;
      this.state = 'approach'; // 'approach' | 'telegraph' | 'cooldown'
      this.stateTimer = 1.2 + Math.random() * 0.8;
      this.telegraphDuration = 1.2;
      this.aimAngle = 0;
    } else if (type === 'asteroid') {
      // Asteroid: Drifting destructible cover hazard that absorbs player & enemy fire
      this.radius = opts.radius || (24 + Math.round(Math.random() * 8));
      this.maxHp = Math.round(55 + wave * 6);
      this.hp = this.maxHp;
      this.score = 150;
      this.color = '#94a3b8';
      this.speed = 35 + Math.random() * 30;
      this.rotSpeed = (Math.random() - 0.5) * 1.5;
      const moveAngle = Math.random() * Math.PI * 2;
      this.vx = Math.cos(moveAngle) * this.speed;
      this.vy = Math.sin(moveAngle) * this.speed;
      // Procedural rock facet vertices
      this.facets = [];
      const numFacets = 8;
      for (let i = 0; i < numFacets; i++) {
        const a = (i / numFacets) * Math.PI * 2;
        const r = this.radius * (0.75 + Math.random() * 0.45);
        this.facets.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
      }
    } else if (type === 'shielded') {
      // Shielded Vanguard: frontal energy arc barrier that absorbs head-on fire
      this.radius = 21;
      this.maxHp = Math.round(55 + wave * 6);
      this.hp = this.maxHp;
      this.shieldHp = Math.round(70 + wave * 8);
      this.shieldMaxHp = this.shieldHp;
      this.score = 750;
      this.color = '#38bdf8';
      this.speed = Math.min(160, 95 + wave * 6);
      this.fireCooldown = Math.max(1.8, 2.6 - wave * 0.05);
      this.fireTimer = 1.0 + Math.random() * 0.6;
      this.boltSpeed = Math.min(320, 220 + wave * 8);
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

    // Elite Modifier: Mini-Boss scale and massive durability
    this.isElite = Boolean(opts.isElite);
    if (this.isElite) {
      this.maxHp = Math.round(this.maxHp * 2.5);
      this.hp = this.maxHp;
      this.score = Math.round(this.score * 3.0);
      this.radius = Math.round(this.radius * 1.35);
      this.speed = Math.round(this.speed * 1.15);
      this.eliteTitle = opts.eliteTitle || 'ELITE VANGUARD';
    }
  }

  takeDamage(amount, hitAngle = null) {
    // If shielded and energy barrier is active, check if hit is in frontal arc
    if (this.type === 'shielded' && this.shieldHp > 0 && hitAngle !== null) {
      let angleDiff = Math.abs(hitAngle - this.angle);
      while (angleDiff > Math.PI) angleDiff = Math.abs(angleDiff - Math.PI * 2);
      // Frontal shield covers ~150 degrees (0.82 rad from nose)
      if (angleDiff > Math.PI * 0.45) {
        // Frontal hit: energy barrier absorbs damage
        this.shieldHp -= amount;
        this.hitFlash = 0.08;
        return { killed: false, shieldDeflected: true, shieldBroke: this.shieldHp <= 0 };
      }
    }

    this.hp -= amount;
    this.hitFlash = 0.09;
    return { killed: this.hp <= 0, shieldDeflected: false, shieldBroke: false };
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

    if (this.type === 'asteroid') {
      // Drifting destructible cover hazard: absorbs player & enemy fire, tumbles slowly
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.angle += this.rotSpeed * dt;

      // Soft bounce off screen bounds so it lingers in arena
      const pad = this.radius;
      if (this.x < pad) {
        this.x = pad;
        this.vx = Math.abs(this.vx);
      } else if (this.x > width - pad) {
        this.x = width - pad;
        this.vx = -Math.abs(this.vx);
      }
      if (this.y < pad) {
        this.y = pad;
        this.vy = Math.abs(this.vy);
      } else if (this.y > height - pad) {
        this.y = height - pad;
        this.vy = -Math.abs(this.vy);
      }
      return;
    }

    if (this.type === 'splitter') {
      // Splitter: crystalline dual-pod, weaves rhythmically towards player
      const perpX = -dirY;
      const perpY = dirX;
      const weave = Math.sin(this.age * 3.2) * 35;
      this.vx = dirX * this.speed + perpX * weave;
      this.vy = dirY * this.speed + perpY * weave;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.angle = Math.atan2(this.vy, this.vx);
      return;
    }

    if (this.type === 'sniper') {
      // Marksman sniper: maintains standoff distance, telegraphs laser sight line, then fires high-velocity rail bolt
      const targetDist = this.preferredDist;
      const distError = dist - targetDist;

      if (this.state === 'approach' || this.state === 'cooldown') {
        const moveSpd = distError > 0 ? this.speed : -this.speed * 0.75;
        this.vx = dirX * moveSpd;
        this.vy = dirY * moveSpd;
        this.x += this.vx * dt;
        this.y += this.vy * dt;
        this.angle = Math.atan2(dy, dx);
        this.stateTimer -= dt;

        const insideArena =
          this.x > 50 && this.x < width - 50 && this.y > 50 && this.y < height - 50;

        if (this.state === 'approach' && this.stateTimer <= 0 && insideArena) {
          this.state = 'telegraph';
          this.stateTimer = this.telegraphDuration;
          this.aimAngle = Math.atan2(dy, dx);
          this.vx = 0;
          this.vy = 0;
        } else if (this.state === 'cooldown' && this.stateTimer <= 0) {
          this.state = 'approach';
          this.stateTimer = 1.0 + Math.random() * 0.5;
        }
      } else if (this.state === 'telegraph') {
        this.stateTimer -= dt;
        // Track player for first 0.8s, lock aim in final 0.4s to give player a fair dodge window
        if (this.stateTimer > 0.4) {
          this.aimAngle = Math.atan2(dy, dx);
        }
        this.angle = this.aimAngle;
        this.vx = 0;
        this.vy = 0;

        if (this.stateTimer <= 0) {
          // Fire piercing high-velocity rail bolt
          onFire({
            x: this.x + Math.cos(this.aimAngle) * (this.radius + 6),
            y: this.y + Math.sin(this.aimAngle) * (this.radius + 6),
            vx: Math.cos(this.aimAngle) * 760,
            vy: Math.sin(this.aimAngle) * 760,
            isPlayer: false,
            damage: 32,
            color: '#ef4444',
            kind: 'plasma',
            radius: 6,
            maxLife: 3.2,
          });
          this.state = 'cooldown';
          this.stateTimer = 1.6 + Math.random() * 0.6;
        }
      }

      const pad = 24;
      this.x = Math.max(pad, Math.min(width - pad, this.x));
      this.y = Math.max(pad, Math.min(height - pad, this.y));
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

    if (this.type === 'heavy') {
      // Armored Heavy Cruiser: steady deliberate advance to medium standoff, fires twin heavy plasma cannons
      const targetDist = 260;
      const distError = dist - targetDist;
      const moveSpd = distError > 20 ? this.speed : distError < -20 ? -this.speed * 0.6 : 0;
      this.vx = dirX * moveSpd;
      this.vy = dirY * moveSpd;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.angle = Math.atan2(dy, dx);

      const pad = 28;
      this.x = Math.max(pad, Math.min(width - pad, this.x));
      this.y = Math.max(pad, Math.min(height - pad, this.y));

      this.fireTimer -= dt;
      if (this.fireTimer <= 0) {
        this.fireTimer = this.fireCooldown;
        const perpX = -dirY;
        const perpY = dirX;
        // Twin barrel salvo
        for (const offset of [-14, 14]) {
          onFire({
            x: this.x + dirX * 18 + perpX * offset,
            y: this.y + dirY * 18 + perpY * offset,
            vx: dirX * this.boltSpeed,
            vy: dirY * this.boltSpeed,
            isPlayer: false,
            damage: 22,
            color: '#c084fc',
            kind: 'plasma',
            radius: 6.0,
            maxLife: 3.2,
          });
        }
      }
      return;
    }

    if (this.type === 'shielded') {
      // Shielded Vanguard: frontal barrier advances firmly toward player, protecting escorts behind it
      const targetDist = 220;
      const distError = dist - targetDist;
      const moveSpd = distError > 15 ? this.speed : distError < -15 ? -this.speed * 0.5 : 0;
      this.vx = dirX * moveSpd;
      this.vy = dirY * moveSpd;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.angle = Math.atan2(dy, dx);

      const pad = 26;
      this.x = Math.max(pad, Math.min(width - pad, this.x));
      this.y = Math.max(pad, Math.min(height - pad, this.y));

      this.fireTimer -= dt;
      if (this.fireTimer <= 0) {
        this.fireTimer = this.fireCooldown;
        onFire({
          x: this.x + dirX * (this.radius + 6),
          y: this.y + dirY * (this.radius + 6),
          vx: dirX * this.boltSpeed,
          vy: dirY * this.boltSpeed,
          isPlayer: false,
          damage: 20,
          color: '#38bdf8',
          kind: 'plasma',
          radius: 5.5,
          maxLife: 3.0,
        });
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
