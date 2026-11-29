/**
 * Multi-phase Geometric Dreadnought Boss (spawns every 5th wave).
 * Features 4 destructible orbiting shield nodes and bullet-hell spiral phases.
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
    this.radius = Math.min(72, 48 + decaTier * 8);

    const bossNames = ['AEGIS DREADNOUGHT', 'VOID CARRIER', 'CHRONO BEHEMOTH'];
    let baseName = bossNames[Math.min(bossNames.length - 1, tier - 1)] || `OVERLORD TIER ${tier}`;
    if (decaTier > 0) {
      baseName += ` [TITAN ${decaPowerMultiplier}X POWER]`;
    }
    this.name = baseName;

    const bossColors = ['#ff385c', '#ffaa22', '#ff22ff', '#00ffe5'];
    this.accentColor = bossColors[(tier - 1) % bossColors.length];

    // Base HP scales with tier, plus massive 5x power multiplier every 10 waves!
    this.maxHp = Math.round((500 + (tier - 1) * 250) * decaPowerMultiplier);
    this.hp = this.maxHp;
    this.score = Math.round(1000 * decaPowerMultiplier);
    this.hitFlash = 0;
    this.age = 0;

    this.phase = 1; // 1: Shielded radial + aimed fans | 2: Exposed bullet-hell spirals
    this.entering = true;

    this.spiralAngle = 0;
    this.spiralTimer = 0;
    this.burstTimer = 1.6;
    this.hoverPhase = 0;

    // Destructible orbiting shield nodes (scales with tier and deca multiplier)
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
   * Damage boss core (mitigated by shield nodes if alive, vulnerable once stripped).
   * Returns { killed, phaseChanged }.
   */
  damageCore(amount) {
    const mitigation = this.activeShieldCount > 0 ? 0.5 : 1.0;
    this.hp -= amount * mitigation;
    this.hitFlash = 0.07;

    let phaseChanged = false;
    if (
      this.phase === 1 &&
      (this.hp <= this.maxHp * 0.5 || this.activeShieldCount === 0)
    ) {
      this.phase = 2;
      phaseChanged = true;
    }

    return {
      killed: this.hp <= 0,
      phaseChanged,
    };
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

    for (const node of this.shieldNodes) {
      if (node.hitFlash > 0) node.hitFlash = Math.max(0, node.hitFlash - dt);
    }

    // Entrance & horizontal figure-eight patrolling
    if (this.entering) {
      const targetY = Math.min(160, height * 0.25);
      this.y += (targetY - this.y) * Math.min(1, dt * 1.6);
      if (Math.abs(targetY - this.y) < 4) {
        this.entering = false;
      }
    } else {
      this.hoverPhase += dt * (this.phase === 2 ? 1.15 : 0.72);
      const roamX = Math.max(120, width * 0.24);
      const goalX = width / 2 + Math.sin(this.hoverPhase) * roamX;
      const goalY =
        Math.min(185, height * 0.26) + Math.sin(this.hoverPhase * 2) * 36;
      this.vx = (goalX - this.x) * 2.5;
      this.vy = (goalY - this.y) * 2.5;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
    }

    // Orbit shield nodes
    const orbitSpeed = this.phase === 2 ? 2.2 : 1.35;
    this.shieldOrbitAngle += orbitSpeed * dt;
    for (let i = 0; i < this.shieldNodes.length; i++) {
      const node = this.shieldNodes[i];
      if (!node.alive) continue;
      const a = this.shieldOrbitAngle + (i * Math.PI) / 2;
      node.x = this.x + Math.cos(a) * this.shieldOrbitRadius;
      node.y = this.y + Math.sin(a) * this.shieldOrbitRadius;
    }

    // Hold attack barrages during the 5.5s entrance slow-motion window
    // so the player has a full 5-6 seconds of uninterrupted focus fire to shoot the boss!
    if (this.entering || this.age < 5.5) return;

    // Attack patterns with decaPowerMultiplier scaling
    const speedBoost = Math.min(1.4, 1 + (this.decaPowerMultiplier - 1) * 0.08);
    const bulletSpeed = Math.min(380, (215 + this.tier * 22) * speedBoost);
    const spiralDmg = Math.round(16 * Math.min(3.5, 1 + (this.decaPowerMultiplier - 1) * 0.35));
    const plasmaDmg = Math.round(20 * Math.min(3.5, 1 + (this.decaPowerMultiplier - 1) * 0.35));

    if (this.phase === 1) {
      // Rotating spiral stream + periodic aimed fan: throws radiant white drop bullets
      this.spiralTimer -= dt;
      if (this.spiralTimer <= 0) {
        this.spiralTimer = Math.max(0.09, (0.23 - this.tier * 0.015) / Math.min(1.8, 1 + (this.decaPowerMultiplier - 1) * 0.18));
        this.spiralAngle += 0.34;
        const arms = Math.min(6, 4 + this.decaTier);
        for (let i = 0; i < arms; i++) {
          const a = this.spiralAngle + (i * Math.PI * 2) / arms;
          onFire({
            x: this.x + Math.cos(a) * (this.radius + 6),
            y: this.y + Math.sin(a) * (this.radius + 6),
            vx: Math.cos(a) * bulletSpeed,
            vy: Math.sin(a) * bulletSpeed,
            isPlayer: false,
            damage: spiralDmg,
            color: '#ffffff',
            kind: 'droplet',
            radius: Math.min(8.5, 6.0 + this.decaTier * 0.6),
            maxLife: 4.5,
          });
        }
      }

      this.burstTimer -= dt;
      if (this.burstTimer <= 0) {
        this.burstTimer = Math.max(1.1, 1.9 / Math.min(1.6, 1 + (this.decaPowerMultiplier - 1) * 0.15));
        const aimAngle = Math.atan2(playerY - this.y, playerX - this.x);
        const fanSpread = this.decaTier > 0 ? 2 : 1;
        for (let k = -fanSpread; k <= fanSpread; k++) {
          const a = aimAngle + k * 0.18;
          onFire({
            x: this.x + Math.cos(a) * (this.radius + 8),
            y: this.y + Math.sin(a) * (this.radius + 8),
            vx: Math.cos(a) * (bulletSpeed * 1.25),
            vy: Math.sin(a) * (bulletSpeed * 1.25),
            isPlayer: false,
            damage: plasmaDmg,
            color: '#ffffff',
            kind: 'droplet',
            radius: Math.min(9.5, 7.0 + this.decaTier * 0.6),
            maxLife: 4.0,
          });
        }
      }
    } else {
      // Phase 2: Dual counter-rotating bullet-hell spirals + radial ring shock bursts of white drop bullets
      this.spiralTimer -= dt;
      if (this.spiralTimer <= 0) {
        this.spiralTimer = Math.max(0.08, (0.15 - this.tier * 0.01) / Math.min(1.8, 1 + (this.decaPowerMultiplier - 1) * 0.18));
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
            damage: spiralDmg,
            color: '#ffffff',
            kind: 'droplet',
            radius: Math.min(8.5, 6.0 + this.decaTier * 0.6),
            maxLife: 4.5,
          });
          if (i % 2 === 0) {
            onFire({
              x: this.x + Math.cos(a2) * this.radius,
              y: this.y + Math.sin(a2) * this.radius,
              vx: Math.cos(a2) * (bulletSpeed * 0.88),
              vy: Math.sin(a2) * (bulletSpeed * 0.88),
              isPlayer: false,
              damage: spiralDmg,
              color: '#ffffff',
              kind: 'droplet',
              radius: 5.5,
              maxLife: 4.8,
            });
          }
        }
      }

      this.burstTimer -= dt;
      if (this.burstTimer <= 0) {
        this.burstTimer = 2.4;
        const ringCount = 12;
        for (let i = 0; i < ringCount; i++) {
          const a = (i * Math.PI * 2) / ringCount + this.age;
          onFire({
            x: this.x + Math.cos(a) * (this.radius + 6),
            y: this.y + Math.sin(a) * (this.radius + 6),
            vx: Math.cos(a) * (bulletSpeed * 1.1),
            vy: Math.sin(a) * (bulletSpeed * 1.1),
            isPlayer: false,
            damage: 18,
            color: '#ffffff',
            kind: 'droplet',
            radius: 6.5,
            maxLife: 4.2,
          });
        }
      }
    }
  }
}
