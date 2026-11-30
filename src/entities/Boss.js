/**
 * Multi-Phase Boss Suite for Aether Drift:
 * 1. Fractal Warden (Wave 3 Mini-Boss): Crystalline Sentry with 2 orbiting protective shards, shotgun rage, and self-destruct nova.
 * 2. Vesper – The Phase Weaver (Wave 5 Boss): Teleporting glass-cannon sniper, telegraphed piercing beams, phase-shift cloaking, echo clones, and slowing phase trails.
 * 3. Helix – The Swarm Core (Wave 7 Boss): Biomechanical hive core with rotating segmented shields, dronelet swarms, pulse rings, and homing plasma orb.
 * 4. Oblivion Rail – The Siege Platform (Wave 10 Boss): Massive rectangular artillery dreadnought with sweeping giant beams, mortar barrage, destructible side turrets, and exposed emergency reactor.
 * 5. Aegis Dreadnought: Scaling behemoth with rotating clock/cross beams, bullet walls, and overload bursts.
 */

export class Boss {
  constructor(width, wave, overrideType = null) {
    this.wave = wave;
    const tier = Math.max(1, Math.floor(wave / 5));
    this.tier = tier;

    // Every 10 waves (Wave 10, 20, 30...), the Boss is 5 TIMES more powerful than before!
    const decaTier = Math.floor(wave / 10);
    const decaPowerMultiplier = Math.pow(5, decaTier);
    this.decaTier = decaTier;
    this.decaPowerMultiplier = decaPowerMultiplier;

    // Determine Boss Archetype
    if (overrideType) {
      this.bossType = overrideType;
    } else if (wave % 10 === 3) {
      this.bossType = 'fractal_warden';
    } else if (wave % 10 === 5) {
      this.bossType = 'vesper';
    } else if (wave % 10 === 7) {
      this.bossType = 'helix';
    } else if (wave % 10 === 0) {
      this.bossType = 'oblivion_rail';
    } else {
      this.bossType = 'dreadnought';
    }

    this.x = width / 2;
    this.y = -90;
    this.targetX = width / 2;
    this.targetY = 145;
    this.vx = 0;
    this.vy = 0;
    this.hitFlash = 0;
    this.age = 0;
    this.phase = 1;
    this.entering = true;

    // Common arrays and states
    this.shieldNodes = [];
    this.activeBeams = [];
    this.chargeState = 'idle';
    this.chargeTimer = 0;
    this.chargeCooldown = 5.2;
    this.expandingRing = null;
    this.isOverloading = false;
    this.overloadTimer = 6.0;

    // Configure specific Boss Archetype properties
    this._initArchetype(width, decaPowerMultiplier);
  }

  _initArchetype(width, decaMult) {
    if (this.bossType === 'fractal_warden') {
      this.name = 'FRACTAL WARDEN // PRISMATIC GUARDIAN' + (this.decaTier > 0 ? ` [TITAN ${decaMult}X POWER]` : '');
      this.accentColor = '#00ffe5';
      this.radius = 38;
      this.maxHp = Math.round(450 * (this.decaTier > 0 ? decaMult : 1));
      this.hp = this.maxHp;
      this.score = 800 * decaMult;
      this.targetY = 135;

      // Orbiting Crystalline Shards (destructible shields)
      this.shardOrbitAngle = 0;
      this.shardOrbitRadius = 68;
      this.rageTimer = 0;
      this.shotgunTimer = 1.1;
      this.spiralTimer = 0.35;
      this.isSelfDestructing = false;
      this.selfDestructTimer = 1.4;

      const shardHp = Math.round(110 * (this.decaTier > 0 ? decaMult : 1));
      for (let i = 0; i < 2; i++) {
        this.shieldNodes.push({
          index: i,
          hp: shardHp,
          maxHp: shardHp,
          radius: 14,
          hitFlash: 0,
          alive: true,
          x: this.x,
          y: this.y,
        });
      }
    } else if (this.bossType === 'vesper') {
      this.name = 'VESPER // THE PHASE WEAVER' + (this.decaTier > 0 ? ` [TITAN ${decaMult}X POWER]` : '');
      this.accentColor = '#c084fc';
      this.radius = 42;
      this.maxHp = Math.round(800 * (this.decaTier > 0 ? decaMult : 1));
      this.hp = this.maxHp;
      this.score = 1200 * decaMult;
      this.targetY = 125;

      this.isPhased = false;
      this.phaseShiftTimer = 0;
      this.teleportTimer = 3.8;
      this.telegraphTimer = 0;
      this.telegraphBeams = [];
      this.echoClones = [];
      this.phaseMines = [];
      this.slowTrails = [];
      this.dashStrikeTimer = 4.5;
    } else if (this.bossType === 'helix') {
      this.name = 'HELIX // THE SWARM CORE' + (this.decaTier > 0 ? ` [TITAN ${decaMult}X POWER]` : '');
      this.accentColor = '#f59e0b';
      this.radius = 54;
      this.maxHp = Math.round(1350 * (this.decaTier > 0 ? decaMult : 1));
      this.hp = this.maxHp;
      this.score = 1500 * decaMult;
      this.targetY = 145;

      // 3-Segment Rotating Energy Shield with gaps
      this.shieldOrbitRadius = 82;
      this.shieldSegments = [
        { angle: 0, arc: 1.35 },
        { angle: (Math.PI * 2) / 3, arc: 1.35 },
        { angle: (Math.PI * 4) / 3, arc: 1.35 },
      ];
      this.shieldSpinSpeed = 1.6;
      this.shieldBoostTimer = 0;
      this.spawnDroneTimer = 6.5;
      this.spawnBurstTriggered = { p70: false, p40: false };
      this.pulseRingTimer = 5.0;
      this.isChargingOrb = false;
      this.homingOrb = null;
    } else if (this.bossType === 'oblivion_rail') {
      this.name = 'OBLIVION RAIL // APEX SIEGE PLATFORM' + (this.decaTier > 0 ? ` [TITAN ${decaMult}X POWER]` : '');
      this.accentColor = '#ff385c';
      this.radius = 74;
      this.rectW = 180;
      this.rectH = 76;
      this.maxHp = Math.round(2400 * decaMult);
      this.hp = this.maxHp;
      this.score = 2500 * decaMult;
      this.targetY = 125;

      // 2 Destructible Side Turrets
      this.turrets = [
        { index: 0, xOffset: -72, yOffset: 12, hp: 320, maxHp: 320, alive: true, fireTimer: 0.35, hitFlash: 0 },
        { index: 1, xOffset: 72, yOffset: 12, hp: 320, maxHp: 320, alive: true, fireTimer: 0.35, hitFlash: 0 },
      ];

      this.chargeBeam = null;
      this.beamCooldown = 6.5;
      this.mortarTimer = 4.5;
      this.mortarTargets = [];
      this.emergencyProtocol = false;
      this.emergencyTimer = 0;
    } else {
      // Default / Aegis Dreadnought
      this.name = this.decaTier > 0
        ? `APEX DREADNOUGHT [TITAN ${decaMult}X POWER]`
        : 'AEGIS DREADNOUGHT';
      this.accentColor = '#ff385c';
      this.radius = Math.min(76, 50 + this.decaTier * 8);
      const baseHp = this.wave >= 10 ? 1250 : 500 + (this.tier - 1) * 250;
      this.maxHp = Math.round(baseHp * decaMult);
      this.hp = this.maxHp;
      this.score = Math.round(1000 * decaMult);

      this.clockBeamAngle = 0;
      this.crossBeamAngle = 0;
      this.burstTimer = 1.6;
      this.wallTimer = 3.6;
      this.spiralAngle = 0;
      this.spiralTimer = 0;
      this.shieldOrbitRadius = Math.min(125, 92 + this.decaTier * 10);
      this.shieldOrbitAngle = 0;

      const nodeCount = Math.min(8, 3 + this.tier + this.decaTier);
      const nodeHp = Math.round((70 + (this.tier - 1) * 35) * decaMult);
      for (let i = 0; i < nodeCount; i++) {
        this.shieldNodes.push({
          index: i,
          hp: nodeHp,
          maxHp: nodeHp,
          radius: Math.min(18, 14 + this.decaTier * 2),
          hitFlash: 0,
          alive: true,
          x: this.x,
          y: this.y,
        });
      }
    }
  }

  get activeShieldCount() {
    let count = 0;
    for (const n of this.shieldNodes) {
      if (n.alive) count += 1;
    }
    return count;
  }

  damageNode(node, amount) {
    if (!node.alive) return false;
    node.hp -= amount;
    node.hitFlash = 0.08;
    if (node.hp <= 0) {
      node.alive = false;
      // Fractal Warden enters rage mode when a shard shatters!
      if (this.bossType === 'fractal_warden') {
        this.rageTimer = 2.4;
      }
      return true;
    }
    return false;
  }

  damageCore(amount) {
    // Vesper is completely invulnerable while phase-shifted
    if (this.bossType === 'vesper' && this.isPhased) {
      return { killed: false, phaseChanged: false, newPhase: this.phase, deflected: true };
    }

    let effDamage = amount;
    // Oblivion Rail takes +50% critical damage when emergency reactor is exposed
    if (this.bossType === 'oblivion_rail' && this.emergencyProtocol) {
      effDamage = amount * 1.5;
    } else if (this.activeShieldCount > 0) {
      effDamage = amount * 0.5;
    }

    this.hp -= effDamage;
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

    // Trigger archetype-specific phase events
    if (this.bossType === 'fractal_warden' && this.phase === 3 && !this.isSelfDestructing) {
      this.isSelfDestructing = true;
      this.selfDestructTimer = 1.4;
      for (const s of this.shieldNodes) s.alive = false;
    }

    if (this.bossType === 'oblivion_rail' && this.hp <= this.maxHp * 0.4 && !this.emergencyProtocol) {
      this.emergencyProtocol = true;
      this.emergencyTimer = 5.0;
    }

    if (this.bossType === 'dreadnought' && this.phase === 3 && this.hp <= this.maxHp * 0.1 && !this.isOverloading) {
      this.isOverloading = true;
      this.overloadTimer = 6.0;
    }

    return {
      killed: this.hp <= 0,
      phaseChanged,
      newPhase: this.phase,
    };
  }

  update(dt, playerX, playerY, width, height, onFire, onSummon) {
    this.age += dt;
    if (this.hitFlash > 0) this.hitFlash = Math.max(0, this.hitFlash - dt);

    // Entrance animation: float down smoothly to targetY
    if (this.entering) {
      const dy = this.targetY - this.y;
      this.y += dy * Math.min(1, dt * 1.8);
      if (Math.abs(dy) < 3) {
        this.y = this.targetY;
        this.entering = false;
      }
      return;
    }

    // Hold attack barrages during the initial 5.5s entrance slow-motion window
    if (this.age < 5.5) return;

    // Dispatch to specific boss archetype update routine
    if (this.bossType === 'fractal_warden') {
      this._updateFractalWarden(dt, playerX, playerY, width, height, onFire, onSummon);
    } else if (this.bossType === 'vesper') {
      this._updateVesper(dt, playerX, playerY, width, height, onFire, onSummon);
    } else if (this.bossType === 'helix') {
      this._updateHelix(dt, playerX, playerY, width, height, onFire, onSummon);
    } else if (this.bossType === 'oblivion_rail') {
      this._updateOblivionRail(dt, playerX, playerY, width, height, onFire, onSummon);
    } else {
      this._updateDreadnought(dt, playerX, playerY, width, height, onFire, onSummon);
    }
  }

  // =========================================================================
  // 1. FRACTAL WARDEN (Wave 3 Mini-Boss)
  // =========================================================================
  _updateFractalWarden(dt, playerX, playerY, width, height, onFire, onSummon) {
    const isRaging = this.rageTimer > 0;
    if (isRaging) this.rageTimer = Math.max(0, this.rageTimer - dt);

    // Agile weaving movement
    const moveSpeed = isRaging ? 140 : 85;
    this.x = width / 2 + Math.sin(this.age * (isRaging ? 2.4 : 1.4)) * (width * 0.32);
    this.y = this.targetY + Math.cos(this.age * 2.0) * 16;

    // Orbit crystalline shards
    this.shardOrbitAngle += (isRaging ? 3.2 : 1.8) * dt;
    for (let i = 0; i < this.shieldNodes.length; i++) {
      const node = this.shieldNodes[i];
      if (!node.alive) continue;
      const a = this.shardOrbitAngle + (i * Math.PI);
      node.x = this.x + Math.cos(a) * this.shardOrbitRadius;
      node.y = this.y + Math.sin(a) * this.shardOrbitRadius;
    }

    // Phase 3: Self-Destruct Nova charging
    if (this.isSelfDestructing) {
      this.selfDestructTimer -= dt;
      if (this.selfDestructTimer <= 0) {
        this.selfDestructTimer = 999;
        // Unleash radial Nova explosion of 18 high-velocity droplet bullets
        for (let i = 0; i < 18; i++) {
          const a = (i * Math.PI * 2) / 18;
          onFire({
            x: this.x + Math.cos(a) * this.radius,
            y: this.y + Math.sin(a) * this.radius,
            vx: Math.cos(a) * 380,
            vy: Math.sin(a) * 380,
            isPlayer: false,
            damage: 16,
            color: '#00ffe5',
            kind: 'droplet',
            radius: 6.0,
            maxLife: 4.0,
          });
        }
      }
      return;
    }

    // Shotgun spread attacks (triggered on cooldown or shard destruction)
    this.shotgunTimer -= dt;
    if (this.shotgunTimer <= 0 || (isRaging && this.shotgunTimer <= 0.6)) {
      this.shotgunTimer = isRaging ? 0.75 : 1.4;
      const aim = Math.atan2(playerY - this.y, playerX - this.x);
      const count = isRaging ? 5 : 3;
      for (let i = 0; i < count; i++) {
        const a = aim + (i - (count - 1) / 2) * 0.14;
        onFire({
          x: this.x + Math.cos(a) * (this.radius + 6),
          y: this.y + Math.sin(a) * (this.radius + 6),
          vx: Math.cos(a) * 360,
          vy: Math.sin(a) * 360,
          isPlayer: false,
          damage: 10,
          color: '#00ffe5',
          kind: 'droplet',
          radius: 5.5,
          maxLife: 4.2,
        });
      }
    }

    // Phase 2: Rapid spiral bursts
    if (this.phase >= 2) {
      this.spiralTimer -= dt;
      if (this.spiralTimer <= 0) {
        this.spiralTimer = 0.28;
        const a = this.age * 3.5;
        onFire({
          x: this.x + Math.cos(a) * this.radius,
          y: this.y + Math.sin(a) * this.radius,
          vx: Math.cos(a) * 280,
          vy: Math.sin(a) * 280,
          isPlayer: false,
          damage: 8,
          color: '#ffd700',
          kind: 'droplet',
          radius: 4.8,
          maxLife: 3.5,
        });
      }
    }
  }

  // =========================================================================
  // 2. VESPER – THE PHASE WEAVER (Wave 5 Boss)
  // =========================================================================
  _updateVesper(dt, playerX, playerY, width, height, onFire, onSummon) {
    // 1. Phase Shift timer (invulnerable & translucent while shifting)
    if (this.phaseShiftTimer > 0) {
      this.phaseShiftTimer = Math.max(0, this.phaseShiftTimer - dt);
      this.isPhased = this.phaseShiftTimer > 0;
    }

    // 2. Update Echo Clones (Phase 2)
    for (let i = this.echoClones.length - 1; i >= 0; i--) {
      const c = this.echoClones[i];
      c.life -= dt;
      if (c.life <= 0) this.echoClones.splice(i, 1);
    }

    // 3. Update Slow Trails (Phase 3)
    for (let i = this.slowTrails.length - 1; i >= 0; i--) {
      const st = this.slowTrails[i];
      st.life -= dt;
      if (st.life <= 0) this.slowTrails.splice(i, 1);
    }

    // 4. Update Phase Mines
    for (let i = this.phaseMines.length - 1; i >= 0; i--) {
      const m = this.phaseMines[i];
      m.timer -= dt;
      if (m.timer <= 0) {
        // Detonate into 8 radial shards
        for (let k = 0; k < 8; k++) {
          const a = (k * Math.PI * 2) / 8;
          onFire({
            x: m.x,
            y: m.y,
            vx: Math.cos(a) * 240,
            vy: Math.sin(a) * 240,
            isPlayer: false,
            damage: 9,
            color: '#c084fc',
            kind: 'droplet',
            radius: 5.0,
            maxLife: 3.0,
          });
        }
        this.phaseMines.splice(i, 1);
      }
    }

    // 5. Teleport & Cone Laser Cycle
    this.teleportTimer -= dt;
    this.activeBeams.length = 0;

    // Telegraph: Thin aiming laser lines appear 0.6s before firing
    if (this.teleportTimer <= 0.6 && this.teleportTimer > 0) {
      const aim = Math.atan2(playerY - this.y, playerX - this.x);
      const beamLen = Math.max(width, height);
      for (const offset of [-0.14, 0, 0.14]) {
        const a = aim + offset;
        this.activeBeams.push({
          startX: this.x,
          startY: this.y,
          endX: this.x + Math.cos(a) * beamLen,
          endY: this.y + Math.sin(a) * beamLen,
          width: 2.2,
          color: '#38f2ff',
        });
      }

      // Echo clones mirror telegraph in Phase 2
      if (this.phase >= 2) {
        for (const c of this.echoClones) {
          const cAim = Math.atan2(playerY - c.y, playerX - c.x);
          this.activeBeams.push({
            startX: c.x,
            startY: c.y,
            endX: c.x + Math.cos(cAim) * beamLen,
            endY: c.y + Math.sin(cAim) * beamLen,
            width: 1.6,
            color: 'rgba(192, 132, 252, 0.6)',
          });
        }
      }
    }

    // Execute volley and initiate Phase Shift teleport
    if (this.teleportTimer <= 0) {
      this.teleportTimer = this.phase === 3 ? 2.5 : 3.6;
      const aim = Math.atan2(playerY - this.y, playerX - this.x);

      // Fire 3 piercing beams
      for (const offset of [-0.14, 0, 0.14]) {
        const a = aim + offset;
        onFire({
          x: this.x + Math.cos(a) * (this.radius + 6),
          y: this.y + Math.sin(a) * (this.radius + 6),
          vx: Math.cos(a) * 650,
          vy: Math.sin(a) * 650,
          isPlayer: false,
          damage: 16,
          color: '#00ffe5',
          kind: 'droplet',
          radius: 6.5,
          maxLife: 3.5,
        });
      }

      // Phase-shift teleport
      const oldX = this.x;
      const oldY = this.y;
      this.isPhased = true;
      this.phaseShiftTimer = 0.8;
      this.x = 120 + Math.random() * (width - 240);
      this.y = 80 + Math.random() * 110;

      // Phase 2: Spawn Echo Clones and drop mine
      if (this.phase >= 2) {
        this.echoClones = [
          { x: Math.max(60, this.x - 70), y: this.y + 15, life: 1.8 },
          { x: Math.min(width - 60, this.x + 70), y: this.y + 15, life: 1.8 },
        ];
        if (Math.random() < 0.6) {
          this.phaseMines.push({ x: oldX, y: oldY, timer: 2.0 });
        }
      }

      // Phase 3: High-speed Dash Strike toward player leaving slow trail
      if (this.phase === 3) {
        const dashAngle = Math.atan2(playerY - this.y, playerX - this.x);
        const dashEndX = this.x + Math.cos(dashAngle) * 220;
        const dashEndY = this.y + Math.sin(dashAngle) * 220;
        this.slowTrails.push({
          x1: this.x,
          y1: this.y,
          x2: dashEndX,
          y2: dashEndY,
          life: 3.2,
        });
        this.x = Math.max(60, Math.min(width - 60, dashEndX));
        this.y = Math.max(60, Math.min(height - 120, dashEndY));
      }
    }
  }

  // =========================================================================
  // 3. HELIX – THE SWARM CORE (Wave 7 Boss)
  // =========================================================================
  _updateHelix(dt, playerX, playerY, width, height, onFire, onSummon) {
    // Gentle drift across center
    this.x = width / 2 + Math.sin(this.age * 0.9) * (width * 0.28);
    this.y = this.targetY + Math.cos(this.age * 1.4) * 12;

    // Spin segmented shields (spins faster if boosted)
    if (this.shieldBoostTimer > 0) {
      this.shieldBoostTimer -= dt;
      this.shieldSpinSpeed = 3.6;
    } else {
      this.shieldSpinSpeed = 1.6;
    }
    for (const seg of this.shieldSegments) {
      seg.angle += this.shieldSpinSpeed * dt;
    }

    // 1. Dronelet Swarm Spawns
    this.spawnDroneTimer -= dt;
    if (this.spawnDroneTimer <= 0) {
      this.spawnDroneTimer = 7.5;
      const droneCount = this.phase === 3 ? 6 : 4;
      for (let i = 0; i < droneCount; i++) {
        onSummon({
          type: 'swarmer',
          count: 1,
          opts: { isChild: true, phase: (i * Math.PI * 2) / droneCount },
        });
      }
    }

    // Spawn Bursts at 70% and 40% HP
    const hpRatio = this.hp / this.maxHp;
    if (hpRatio <= 0.7 && !this.spawnBurstTriggered.p70) {
      this.spawnBurstTriggered.p70 = true;
      for (let i = 0; i < 6; i++) {
        onSummon({ type: 'swarmer', count: 1, opts: { isChild: true } });
      }
    }
    if (hpRatio <= 0.4 && !this.spawnBurstTriggered.p40) {
      this.spawnBurstTriggered.p40 = true;
      for (let i = 0; i < 8; i++) {
        onSummon({ type: 'swarmer', count: 1, opts: { isChild: true } });
      }
      onSummon({ type: 'charger', count: 1 });
    }

    // 2. Pulse Ring Attack
    this.pulseRingTimer -= dt;
    if (this.pulseRingTimer <= 0) {
      this.pulseRingTimer = 5.2;
      this.expandingRing = {
        x: this.x,
        y: this.y,
        radius: 15,
        maxRadius: Math.max(width, height) * 0.85,
        active: true,
      };
    }

    if (this.expandingRing) {
      this.expandingRing.radius += 260 * dt;
      if (this.expandingRing.radius >= this.expandingRing.maxRadius) {
        this.expandingRing = null;
      }
    }

    // 3. Phase 3 Overcharge: Charging Homing Plasma Orb
    if (this.phase === 3 && !this.isChargingOrb && !this.homingOrb) {
      this.isChargingOrb = true;
      this.overloadTimer = 3.0; // 3-second shield lock & charge
    }

    if (this.isChargingOrb) {
      this.overloadTimer -= dt;
      if (this.overloadTimer <= 0) {
        this.isChargingOrb = false;
        // Launch Homing Plasma Orb
        this.homingOrb = {
          x: this.x,
          y: this.y + this.radius,
          vx: 0,
          vy: 160,
          hp: 150,
          radius: 20,
          life: 8.0,
        };
      }
    }

    // Update active homing orb
    if (this.homingOrb) {
      const o = this.homingOrb;
      o.life -= dt;
      const aim = Math.atan2(playerY - o.y, playerX - o.x);
      o.vx = o.vx * 0.95 + Math.cos(aim) * 160 * 0.05;
      o.vy = o.vy * 0.95 + Math.sin(aim) * 160 * 0.05;
      o.x += o.vx * dt;
      o.y += o.vy * dt;
      if (o.life <= 0 || o.hp <= 0) {
        this.homingOrb = null;
      }
    }
  }

  // =========================================================================
  // 4. OBLIVION RAIL – THE SIEGE PLATFORM (Wave 10 Boss)
  // =========================================================================
  _updateOblivionRail(dt, playerX, playerY, width, height, onFire, onSummon) {
    // Heavy slow horizontal drift
    this.x = width / 2 + Math.sin(this.age * 0.6) * (width * 0.32);
    this.y = this.targetY;

    // 1. Update 2 Side Turrets
    for (const t of this.turrets) {
      if (!t.alive) continue;
      if (t.hitFlash > 0) t.hitFlash = Math.max(0, t.hitFlash - dt);
      t.fireTimer -= dt;
      if (t.fireTimer <= 0) {
        t.fireTimer = this.phase === 3 ? 0.22 : 0.34;
        const tx = this.x + t.xOffset;
        const ty = this.y + t.yOffset;
        onFire({
          x: tx,
          y: ty,
          vx: 0,
          vy: 380,
          isPlayer: false,
          damage: 8,
          color: '#ff385c',
          kind: 'droplet',
          radius: 5.5,
          maxLife: 4.2,
        });
      }
    }

    // 2. Mortar Barrage: Arcing plasma shells with landing crosshairs
    this.mortarTimer -= dt;
    if (this.mortarTimer <= 0) {
      this.mortarTimer = 4.6;
      for (let i = 0; i < 4; i++) {
        this.mortarTargets.push({
          x: playerX + (Math.random() - 0.5) * 160,
          y: playerY + (Math.random() - 0.5) * 160,
          timer: 1.2,
          radius: 36,
        });
      }
    }

    // Update mortar targets & detonate
    for (let i = this.mortarTargets.length - 1; i >= 0; i--) {
      const mt = this.mortarTargets[i];
      mt.timer -= dt;
      if (mt.timer <= 0) {
        // Impact explosion!
        for (let k = 0; k < 6; k++) {
          const a = (k * Math.PI * 2) / 6;
          onFire({
            x: mt.x,
            y: mt.y,
            vx: Math.cos(a) * 190,
            vy: Math.sin(a) * 190,
            isPlayer: false,
            damage: 12,
            color: '#ff9f1c',
            kind: 'droplet',
            radius: 6.0,
            maxLife: 2.2,
          });
        }
        this.mortarTargets.splice(i, 1);
      }
    }

    // 3. Sweeping Charge Beam
    this.activeBeams.length = 0;
    this.beamCooldown -= dt;
    if (!this.chargeBeam && this.beamCooldown <= 0) {
      this.chargeBeam = {
        state: 'charging',
        timer: 2.0,
        x: this.x,
        targetX: playerX,
        sweepDir: playerX > this.x ? 1 : -1,
        width: 42,
      };
    }

    if (this.chargeBeam) {
      const b = this.chargeBeam;
      b.timer -= dt;
      if (b.state === 'charging') {
        // Glowing warning ray telegraph
        this.activeBeams.push({
          startX: b.targetX,
          startY: this.y + 30,
          endX: b.targetX,
          endY: height,
          width: 2.5,
          color: '#ff385c',
        });
        if (b.timer <= 0) {
          b.state = 'firing';
          b.timer = 2.4;
          b.x = b.targetX;
        }
      } else if (b.state === 'firing') {
        // Sweeping deadly beam
        b.x += b.sweepDir * 120 * dt;
        this.activeBeams.push({
          startX: b.x,
          startY: this.y + 30,
          endX: b.x,
          endY: height,
          width: b.width,
          color: '#ff385c',
        });
        if (b.timer <= 0) {
          this.chargeBeam = null;
          this.beamCooldown = 6.5;
        }
      }
    }

    // 4. Emergency Protocol (<40% HP): Continuous barrage & reactor open
    if (this.emergencyProtocol) {
      this.emergencyTimer -= dt;
    }
  }

  // =========================================================================
  // 5. AEGIS DREADNOUGHT (Standard Scaling Titan)
  // =========================================================================
  _updateDreadnought(dt, playerX, playerY, width, height, onFire, onSummon) {
    const dropletDmg = 12 * this.decaPowerMultiplier;
    const bulletSpeed = 230 + this.tier * 22;

    this.hoverPhase += dt * 1.35;
    this.x = width / 2 + Math.sin(this.hoverPhase * 0.75) * (width * 0.32);
    this.y = this.targetY + Math.cos(this.hoverPhase * 1.5) * 16;

    // Orbit shield nodes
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

    // Rotating Energy Beams
    this.activeBeams.length = 0;
    const beamLen = Math.max(width, height) * 0.72;
    if (this.phase === 1) {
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
    } else if (this.phase >= 2) {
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

    // Attacks per phase
    if (this.phase === 1) {
      this.burstTimer -= dt;
      if (this.burstTimer <= 0) {
        this.burstTimer = 1.6;
        for (let k = -2; k <= 2; k++) {
          const a = Math.PI / 2 + k * 0.16;
          onFire({
            x: this.x + Math.cos(a) * this.radius,
            y: this.y + Math.sin(a) * this.radius,
            vx: Math.cos(a) * bulletSpeed,
            vy: Math.sin(a) * bulletSpeed,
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
    } else {
      // Phase 3: Spiral Barrage + Expanding Energy Ring
      this.spiralTimer -= dt;
      if (this.spiralTimer <= 0) {
        this.spiralTimer = 0.11;
        this.spiralAngle += 0.28;
        const arms = Math.min(8, 5 + this.decaTier);
        for (let i = 0; i < arms; i++) {
          const a1 = this.spiralAngle + (i * Math.PI * 2) / arms;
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
        }
      }
    }
  }
}
