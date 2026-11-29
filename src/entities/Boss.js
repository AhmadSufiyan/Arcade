/**
 * Multi-phase Geometric Dreadnought Boss (spawns every 5th wave).
 * Features 4 destructible orbiting shield nodes and bullet-hell spiral phases.
 */
export class Boss {
  constructor(width, wave) {
    const tier = Math.max(1, Math.floor(wave / 5));
    this.wave = wave;
    this.tier = tier;
    this.x = width / 2;
    this.y = -90;
    this.targetX = width / 2;
    this.targetY = 145;
    this.vx = 0;
    this.vy = 0;
    this.radius = 48;

    const bossNames = ['AEGIS DREADNOUGHT', 'VOID CARRIER', 'CHRONO BEHEMOTH'];
    this.name = bossNames[Math.min(bossNames.length - 1, tier - 1)] || `OVERLORD TIER ${tier}`;

    const bossColors = ['#ff385c', '#ffaa22', '#ff22ff'];
    this.accentColor = bossColors[(tier - 1) % bossColors.length];

    this.maxHp = 650 + (tier - 1) * 380;
    this.hp = this.maxHp;
    this.score = 2500 * tier;
    this.hitFlash = 0;
    this.age = 0;

    this.phase = 1; // 1: Shielded radial + aimed fans | 2: Exposed bullet-hell spirals
    this.entering = true;

    this.spiralAngle = 0;
    this.spiralTimer = 0;
    this.burstTimer = 1.6;
    this.hoverPhase = 0;

    // Destructible orbiting shield nodes (scales with boss tier: 4, 5, 6)
    const nodeCount = Math.min(6, 3 + tier);
    const nodeHp = 100 + (tier - 1) * 50;
    this.shieldOrbitRadius = 86;
    this.shieldOrbitAngle = 0;
    this.shieldNodes = [];
    for (let i = 0; i < nodeCount; i++) {
      this.shieldNodes.push({
        index: i,
        hp: nodeHp,
        maxHp: nodeHp,
        radius: 14,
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
   * Damage boss core (reduced to 30% while shield nodes remain).
   * Returns { killed, phaseChanged }.
   */
  damageCore(amount) {
    const mitigation = this.activeShieldCount > 0 ? 0.3 : 1.0;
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
      this.y += (targetY - this.y) * Math.min(1, dt * 3.2);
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

    if (this.entering) return;

    // Attack patterns
    const bulletSpeed = Math.min(340, 215 + this.tier * 22);

    if (this.phase === 1) {
      // Rotating 6-way spiral stream + periodic aimed 3-way fan
      this.spiralTimer -= dt;
      if (this.spiralTimer <= 0) {
        this.spiralTimer = Math.max(0.14, 0.23 - this.tier * 0.015);
        this.spiralAngle += 0.34;
        const arms = 4;
        for (let i = 0; i < arms; i++) {
          const a = this.spiralAngle + (i * Math.PI * 2) / arms;
          onFire({
            x: this.x + Math.cos(a) * (this.radius + 6),
            y: this.y + Math.sin(a) * (this.radius + 6),
            vx: Math.cos(a) * bulletSpeed,
            vy: Math.sin(a) * bulletSpeed,
            isPlayer: false,
            damage: 16,
            color: '#ff3df2',
            kind: 'spiral',
            radius: 5.5,
            maxLife: 4.5,
          });
        }
      }

      this.burstTimer -= dt;
      if (this.burstTimer <= 0) {
        this.burstTimer = 1.9;
        const aimAngle = Math.atan2(playerY - this.y, playerX - this.x);
        for (let k = -1; k <= 1; k++) {
          const a = aimAngle + k * 0.18;
          onFire({
            x: this.x + Math.cos(a) * (this.radius + 8),
            y: this.y + Math.sin(a) * (this.radius + 8),
            vx: Math.cos(a) * (bulletSpeed * 1.25),
            vy: Math.sin(a) * (bulletSpeed * 1.25),
            isPlayer: false,
            damage: 20,
            color: '#ffb838',
            kind: 'plasma',
            radius: 6.5,
            maxLife: 4.0,
          });
        }
      }
    } else {
      // Phase 2: Dual counter-rotating bullet-hell spirals + radial ring shock bursts
      this.spiralTimer -= dt;
      if (this.spiralTimer <= 0) {
        this.spiralTimer = Math.max(0.1, 0.15 - this.tier * 0.01);
        this.spiralAngle += 0.28;
        const arms = 5;
        for (let i = 0; i < arms; i++) {
          const a1 = this.spiralAngle + (i * Math.PI * 2) / arms;
          const a2 = -this.spiralAngle + (i * Math.PI * 2) / arms;
          onFire({
            x: this.x + Math.cos(a1) * this.radius,
            y: this.y + Math.sin(a1) * this.radius,
            vx: Math.cos(a1) * bulletSpeed,
            vy: Math.sin(a1) * bulletSpeed,
            isPlayer: false,
            damage: 16,
            color: '#ff385c',
            kind: 'spiral',
            radius: 5.5,
            maxLife: 4.5,
          });
          if (i % 2 === 0) {
            onFire({
              x: this.x + Math.cos(a2) * this.radius,
              y: this.y + Math.sin(a2) * this.radius,
              vx: Math.cos(a2) * (bulletSpeed * 0.88),
              vy: Math.sin(a2) * (bulletSpeed * 0.88),
              isPlayer: false,
              damage: 15,
              color: '#ff3df2',
              kind: 'spiral',
              radius: 5,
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
            color: '#ffb838',
            kind: 'plasma',
            radius: 6,
            maxLife: 4.2,
          });
        }
      }
    }
  }
}
