/**
 * Multi-phase Apex Dreadnought Boss (spawns every 5th wave).
 * Features 3 progressive threat phases, rotating clock-hand & cross energy beams,
 * telegraphed dash rushes, bullet walls with safe gaps, expanding shock rings,
 * escort summons, and final low-HP Overload countdown.
 */
export class Boss {
  constructor(width, wave) {
    const tier = Math.max(1, Math.floor(wave / 5));
    this.wave = wave;
    this.tier = tier;

    // Every 10 waves (Wave 10, 20, 30...), the Boss is 5 TIMES more powerful than before!
    const decaTier = Math.floor(wave / 10);
    const decaPowerMultiplier = Math.pow(5, decaTier);
    this.decaTier = decaTier;
    this.decaPowerMultiplier = decaPowerMultiplier;

    this.x = width / 2;
    this.y = -90;
    this.targetX = width / 2;
    this.targetY = 145;
    this.vx = 0;
    this.vy = 0;
    this.radius = Math.min(76, 50 + decaTier * 8);

    const bossNames = [
      'AEGIS DREADNOUGHT',
      'APEX VOID SOVEREIGN',
      'CHRONO BEHEMOTH',
      'APEX DRIFT COLOSSUS',
    ];
    let baseName = bossNames[Math.min(bossNames.length - 1, tier - 1)] || `OVERLORD TIER ${tier}`;
    if (decaTier > 0) {
      baseName += ` [TITAN ${decaPowerMultiplier}X POWER]`;
    }
    this.name = baseName;

    const bossColors = ['#ff385c', '#ffaa22', '#ff22ff', '#00ffe5'];
    this.accentColor = bossColors[(tier - 1) % bossColors.length];

    // Multi-phase HP breakdown:
    // Phase 1 ~40% (100% -> 60%), Phase 2 ~35% (60% -> 25%), Phase 3 ~25% (25% -> 0%)
    const baseHp = wave >= 10 ? 1250 : 500 + (tier - 1) * 250;
    this.maxHp = Math.round(baseHp * decaPowerMultiplier);
    this.hp = this.maxHp;
    this.score = Math.round(1000 * decaPowerMultiplier);
    this.hitFlash = 0;
    this.age = 0;

    this.phase = 1; // 1: Arrival & Clock Beams | 2: Aggression & Cross Lasers & Walls | 3: Desperation & Overload
    this.entering = true;

    this.spiralAngle = 0;
    this.spiralTimer = 0;
    this.burstTimer = 1.6;
    this.wallTimer = 3.6;
    this.summonTimer = 5.0;
    this.hoverPhase = 0;

    // Laser energy beams
    this.clockBeamAngle = 0;
    this.crossBeamAngle = 0;
    this.activeBeams = [];

    // Boss charge rush states: 'idle' | 'telegraph' | 'dash' | 'recover'
    this.chargeState = 'idle';
    this.chargeTimer = 0;
    this.chargeCooldown = 5.2;
    this.chargeAngle = 0;
    this.chargeStartX = 0;
    this.chargeStartY = 0;
    this.chargeTargetX = 0;
    this.chargeTargetY = 0;

    // Phase 3 Expanding Energy Ring
    this.expandingRing = null;
    this.ringCooldown = 4.2;

    // Phase 3 Final Overload
    this.isOverloading = false;
    this.overloadTimer = 6.0;

    // Orbiting shield nodes (Phase 1)
    const nodeCount = Math.min(8, 3 + tier + decaTier);
    const nodeHp = Math.round((70 + (tier - 1) * 35) * decaPowerMultiplier);
    this.shieldOrbitRadius = Math.min(125, 92 + decaTier * 10);
    this.shieldOrbitAngle = 0;
    this.shieldNodes = [];
    for (let i = 0; i < nodeCount; i++) {
      this.shieldNodes.push({
        index: i,
        hp: nodeHp,
        maxHp: nodeHp,
        radius: Math.min(18, 14 + decaTier * 2),
        hitFlash: 0,
        alive: true,
        x: this.x,
        y: this.y,
      });
    }
  }

  get activeShieldCount() {
    let count = 0;
    for (const n of this.shieldNodes) {
      if (n.alive) count += 1;
    }
    return count;
  }

  /**
   * Damage a shield node; returns true if node just shattered.
   */
  damageNode(node, amount) {
    if (!node.alive) return false;
    node.hp -= amount;
    node.hitFlash = 0.08;
    if (node.hp <= 0) {
      node.alive = false;
      return true;
    }
    return false;
  }

  /**
   * Damage boss core.
   * Returns { killed, phaseChanged, newPhase }.
   */
  damageCore(amount) {
    const mitigation = this.activeShieldCount > 0 ? 0.5 : 1.0;
    this.hp -= amount * mitigation;
    this.hitFlash = 0.07;

    let phaseChanged = false;
    const oldPhase = this.phase;
    if (this.hp <= this.maxHp * 0.25) {
      this.phase = 3;
    } else if (this.hp <= this.maxHp * 0.6 || this.activeShieldCount === 0) {
      this.phase = 2;
    }

    if (this.phase !== oldPhase) {
      phaseChanged = true;
    }

    if (this.phase === 3 && this.hp <= this.maxHp * 0.1 && !this.isOverloading) {
      this.isOverloading = true;
      this.overloadTimer = 6.0;
    }

    return {
      killed: this.hp <= 0,
      phaseChanged,
      newPhase: this.phase,
    };
  }

  /**
   * @param {number} dt
   * @param {number} playerX
   * @param {number} playerY
   * @param {number} width
   * @param {number} height
   * @param {(projOpts: object) => void} onFire
   * @param {(summonOpts: object) => void} [onSummon]
   */
  update(dt, playerX, playerY, width, height, onFire, onSummon) {
    this.age += dt;
    if (this.hitFlash > 0) this.hitFlash = Math.max(0, this.hitFlash - dt);

    for (const node of this.shieldNodes) {
      if (node.hitFlash > 0) node.hitFlash = Math.max(0, node.hitFlash - dt);
    }

    // 1. Entrance & standard movement integration
    if (this.entering) {
      const targetY = Math.min(160, height * 0.25);
      this.y += (targetY - this.y) * Math.min(1, dt * 1.6);
      if (Math.abs(targetY - this.y) < 4) {
        this.entering = false;
      }
    } else if (this.chargeState === 'idle') {
      const spdFactor = this.phase === 3 ? 1.4 : this.phase === 2 ? 1.15 : 0.72;
      this.hoverPhase += dt * spdFactor;
      const roamX = Math.max(120, width * 0.26);
      const goalX = width / 2 + Math.sin(this.hoverPhase) * roamX;
      const goalY = Math.min(185, height * 0.26) + Math.sin(this.hoverPhase * 2) * 36;
      this.vx = (goalX - this.x) * 2.5;
      this.vy = (goalY - this.y) * 2.5;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
    } else if (this.chargeState === 'telegraph') {
      this.chargeTimer -= dt;
      this.vx = 0;
      this.vy = 0;
      // Lock target angle during first half, freeze aim in final 0.35s
      if (this.chargeTimer > 0.35) {
        this.chargeAngle = Math.atan2(playerY - this.y, playerX - this.x);
        this.chargeTargetX = playerX;
        this.chargeTargetY = playerY;
      }
      if (this.chargeTimer <= 0) {
        this.chargeState = 'dash';
        this.chargeTimer = 0.45;
        const dashSpd = 680;
        this.vx = Math.cos(this.chargeAngle) * dashSpd;
        this.vy = Math.sin(this.chargeAngle) * dashSpd;
      }
    } else if (this.chargeState === 'dash') {
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.chargeTimer -= dt;
      if (
        this.chargeTimer <= 0 ||
        this.x < 40 ||
        this.x > width - 40 ||
        this.y < 40 ||
        this.y > height - 40
      ) {
        this.x = Math.max(40, Math.min(width - 40, this.x));
        this.y = Math.max(40, Math.min(height - 40, this.y));
        this.chargeState = 'recover';
        this.chargeTimer = 0.55;
        this.vx *= 0.1;
        this.vy *= 0.1;
      }
    } else if (this.chargeState === 'recover') {
      this.chargeTimer -= dt;
      this.vx *= Math.exp(-6 * dt);
      this.vy *= Math.exp(-6 * dt);
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      if (this.chargeTimer <= 0) {
        this.chargeState = 'idle';
        this.chargeCooldown = this.phase === 3 ? 3.4 : 5.2;
      }
    }

    // 2. Orbit shield nodes (Phase 1)
    if (this.phase === 1 && this.activeShieldCount > 0) {
      this.shieldOrbitAngle += 1.35 * dt;
      for (let i = 0; i < this.shieldNodes.length; i++) {
        const node = this.shieldNodes[i];
        if (!node.alive) continue;
        const a = this.shieldOrbitAngle + (i * Math.PI) / 2;
        node.x = this.x + Math.cos(a) * this.shieldOrbitRadius;
        node.y = this.y + Math.sin(a) * this.shieldOrbitRadius;
      }
    }

    // Hold attack barrages during the 5.5s entrance slow-motion window
    if (this.entering || this.age < 5.5) return;

    // 3. Update Rotating Energy Beams
    this.activeBeams.length = 0;
    const beamLen = Math.max(width, height) * 0.72;

    if (this.phase === 1) {
      // Phase 1: Two slow clock-hand rotating beams
      this.clockBeamAngle += 0.52 * dt;
      for (const offset of [0, Math.PI]) {
        const a = this.clockBeamAngle + offset;
        this.activeBeams.push({
          startX: this.x,
          startY: this.y,
          endX: this.x + Math.cos(a) * beamLen,
          endY: this.y + Math.sin(a) * beamLen,
          width: 8,
          color: '#38f2ff',
        });
      }
    } else if (this.phase === 2) {
      // Phase 2: Four thick rotating cross lasers (+ or x shape)
      this.crossBeamAngle += 0.82 * dt;
      for (let i = 0; i < 4; i++) {
        const a = this.crossBeamAngle + (i * Math.PI) / 2;
        this.activeBeams.push({
          startX: this.x,
          startY: this.y,
          endX: this.x + Math.cos(a) * beamLen,
          endY: this.y + Math.sin(a) * beamLen,
          width: 11,
          color: '#ff3df2',
        });
      }
    }

    // 4. Update Phase 3 Expanding Energy Ring
    if (this.expandingRing) {
      this.expandingRing.radius += 280 * dt;
      if (this.expandingRing.radius >= this.expandingRing.maxRadius) {
        this.expandingRing = null;
      }
    }

    // 5. Update Phase 3 Overload Countdown
    if (this.isOverloading) {
      this.overloadTimer -= dt;
      if (this.overloadTimer <= 0) {
        this.overloadTimer = 4.0;
        // Unleash massive radial shockwave ring of 24 droplet bullets
        for (let i = 0; i < 24; i++) {
          const a = (i * Math.PI * 2) / 24;
          onFire({
            x: this.x + Math.cos(a) * this.radius,
            y: this.y + Math.sin(a) * this.radius,
            vx: Math.cos(a) * 340,
            vy: Math.sin(a) * 340,
            isPlayer: false,
            damage: 28,
            color: '#ffffff',
            kind: 'droplet',
            radius: 8.0,
            maxLife: 4.5,
          });
        }
      }
    }

    // 6. Charge Rush Trigger (Phase 2 & Phase 3)
    if (this.phase >= 2 && this.chargeState === 'idle') {
      this.chargeCooldown -= dt;
      if (this.chargeCooldown <= 0) {
        this.chargeState = 'telegraph';
        this.chargeTimer = 0.9;
        this.chargeStartX = this.x;
        this.chargeStartY = this.y;
        this.chargeAngle = Math.atan2(playerY - this.y, playerX - this.x);
        this.chargeTargetX = playerX;
        this.chargeTargetY = playerY;
      }
    }

    // 7. Summoning Escorts
    if (this.chargeState === 'idle') {
      this.summonTimer -= dt;
      if (this.summonTimer <= 0) {
        this.summonTimer = this.phase === 3 ? 5.5 : 7.0;
        if (this.phase === 1 && onSummon) {
          // Phase 1: Side chargers or swarmers
          onSummon({ type: 'charger', count: 2, formation: 'pincer' });
        } else if (this.phase === 2 && onSummon) {
          // Phase 2: Elite summon
          onSummon({ type: 'splitter', count: 1, isElite: true, eliteTitle: 'ELITE SPLITTER' });
        } else if (this.phase === 3 && onSummon) {
          // Phase 3: Elite Storm (2 elites)
          onSummon({ type: 'charger', count: 1, isElite: true, eliteTitle: 'APEX SENTINEL' });
        }
      }
    }

    // 8. Bullet Hell Attack Cycles
    const speedBoost = Math.min(1.4, 1 + (this.decaPowerMultiplier - 1) * 0.08);
    const bulletSpeed = Math.min(380, (215 + this.tier * 22) * speedBoost);
    const dropletDmg = Math.round(18 * Math.min(3.5, 1 + (this.decaPowerMultiplier - 1) * 0.35));

    if (this.phase === 1) {
      // Phase 1: Aimed Fan Shot (5-7 slow white drop bullets)
      this.burstTimer -= dt;
      this.spiralTimer -= dt;
      if (this.burstTimer <= 0 || this.spiralTimer <= 0) {
        this.burstTimer = 1.8;
        this.spiralTimer = 1.8;
        const aimAngle = Math.atan2(playerY - this.y, playerX - this.x);
        const fanCount = 6;
        for (let k = -2; k <= 3; k++) {
          const a = aimAngle + k * 0.16;
          onFire({
            x: this.x + Math.cos(a) * (this.radius + 8),
            y: this.y + Math.sin(a) * (this.radius + 8),
            vx: Math.cos(a) * (bulletSpeed * 0.95),
            vy: Math.sin(a) * (bulletSpeed * 0.95),
            isPlayer: false,
            damage: dropletDmg,
            color: '#ffffff',
            kind: 'droplet',
            radius: 6.5,
            maxLife: 4.2,
          });
        }
      }
    } else if (this.phase === 2) {
      // Phase 2: Rapid Fan + Bullet Wall with 2 safe gaps
      this.burstTimer -= dt;
      if (this.burstTimer <= 0) {
        this.burstTimer = 1.35;
        const aimAngle = Math.atan2(playerY - this.y, playerX - this.x);
        for (let k = -4; k <= 4; k++) {
          const a = aimAngle + k * 0.12;
          onFire({
            x: this.x + Math.cos(a) * (this.radius + 8),
            y: this.y + Math.sin(a) * (this.radius + 8),
            vx: Math.cos(a) * (bulletSpeed * 1.15),
            vy: Math.sin(a) * (bulletSpeed * 1.15),
            isPlayer: false,
            damage: dropletDmg,
            color: '#ffffff',
            kind: 'droplet',
            radius: 6.5,
            maxLife: 4.0,
          });
        }
      }

      this.wallTimer -= dt;
      if (this.wallTimer <= 0) {
        this.wallTimer = 4.0;
        // Bullet Wall: horizontal line of 12 bullets with 2 safe gaps
        const cols = 12;
        const gap1 = 2 + Math.floor(Math.random() * 3);
        const gap2 = 7 + Math.floor(Math.random() * 3);
        const step = width / cols;
        for (let c = 0; c < cols; c++) {
          if (c === gap1 || c === gap2) continue; // Safe gap!
          const bx = c * step + step / 2;
          onFire({
            x: bx,
            y: Math.max(30, this.y + 40),
            vx: 0,
            vy: bulletSpeed * 0.9,
            isPlayer: false,
            damage: dropletDmg,
            color: '#ffffff',
            kind: 'droplet',
            radius: 6.5,
            maxLife: 4.5,
          });
        }
      }
    } else {
      // Phase 3: Continuous Spiral Barrage + Expanding Energy Ring
      this.spiralTimer -= dt;
      if (this.spiralTimer <= 0) {
        this.spiralTimer = 0.11;
        this.spiralAngle += 0.28;
        const arms = Math.min(8, 5 + this.decaTier);
        for (let i = 0; i < arms; i++) {
          const a1 = this.spiralAngle + (i * Math.PI * 2) / arms;
          const a2 = -this.spiralAngle + (i * Math.PI * 2) / arms;
          onFire({
            x: this.x + Math.cos(a1) * this.radius,
            y: this.y + Math.sin(a1) * this.radius,
            vx: Math.cos(a1) * bulletSpeed,
            vy: Math.sin(a1) * bulletSpeed,
            isPlayer: false,
            damage: dropletDmg,
            color: '#ffffff',
            kind: 'droplet',
            radius: 6.5,
            maxLife: 4.5,
          });
          if (i % 2 === 0) {
            onFire({
              x: this.x + Math.cos(a2) * this.radius,
              y: this.y + Math.sin(a2) * this.radius,
              vx: Math.cos(a2) * (bulletSpeed * 0.88),
              vy: Math.sin(a2) * (bulletSpeed * 0.88),
              isPlayer: false,
              damage: dropletDmg,
              color: '#ffffff',
              kind: 'droplet',
              radius: 5.5,
              maxLife: 4.8,
            });
          }
        }
      }

      this.ringCooldown -= dt;
      if (this.ringCooldown <= 0) {
        this.ringCooldown = 4.5;
        this.expandingRing = {
          x: this.x,
          y: this.y,
          radius: 20,
          maxRadius: Math.max(width, height) * 0.88,
          active: true,
        };
      }
    }
  }
}
