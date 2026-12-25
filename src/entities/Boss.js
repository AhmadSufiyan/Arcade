import { getWaveTuning } from '../engine/WaveManager.js';
import { BossPatterns } from '../systems/BossPatterns.js';

/**
 * Multi-Phase Boss Suite for Aether Drift:
 * 1. Fractal Warden (Wave 3+ Mini-Boss): Crystalline Sentry with 2 orbiting protective shards, shotgun rage, and self-destruct nova.
 * 2. Vesper – The Phase Weaver (Wave 5 Boss): Teleporting glass-cannon sniper, telegraphed piercing beams, phase-shift cloaking, echo clones, and slowing phase trails.
 * 3. Helix – The Swarm Core (Wave 7 Boss): Biomechanical hive core with rotating segmented shields, dronelet swarms, pulse rings, and homing plasma orb.
 * 4. Oblivion Rail – The Siege Platform (Wave 10 Boss): Massive rectangular artillery dreadnought with sweeping giant beams, mortar barrage, destructible side turrets, and exposed emergency reactor.
 * 5. Aegis Dreadnought: Scaling behemoth with rotating clock/cross beams, bullet walls, and overload bursts.
 */

export class Boss {
  constructor(width, wave, overrideType = null, opts = {}) {
    this.wave = wave;
    const tier = Math.max(1, Math.floor(wave / 5));
    this.tier = tier;

    const tuning = getWaveTuning(wave, opts.comboPeak || 0, opts.scoreThisWave || 0, opts.difficulty ?? null, opts.isBossRush || false);
    this.tuning = tuning;
    this.isMiniBoss = tuning.isMiniBossWave;
    this.damageMult = tuning.bossDamageMult; // 1.15 + 0.08 * w
    this.maxPhases = tuning.bossPhases;       // 1 + Math.floor((w - 1) / 4)

    // Every 10 waves (Wave 10, 20, 30...), Titan badge scales 5^decaTier; combat power scales smoothly via decaScale
    const decaTier = Math.floor(wave / 10);
    const decaPowerMultiplier = Math.pow(5, decaTier);
    this.decaTier = decaTier;
    this.decaPowerMultiplier = decaPowerMultiplier;
    this.decaScale = 1 + decaTier * 0.28;

    // Determine Boss Archetype (supports named bossConfig for all 10 campaign bosses)
    const cfg = opts.bossConfig || null;
    this.bossConfig = cfg;
    if (cfg && cfg.bossType) {
      this.bossType = cfg.bossType;
    } else if (overrideType) {
      this.bossType = overrideType;
    } else if (wave % 10 === 3) {
      this.bossType = 'fractal_warden';
    } else if (wave % 10 === 5) {
      this.bossType = 'vesper';
    } else if (wave % 10 === 7) {
      this.bossType = 'helix';
    } else if (wave % 10 === 0) {
      this.bossType = 'oblivion_rail';
    } else if (this.isMiniBoss) {
      this.bossType = 'fractal_warden';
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
    this.hitFlashColor = '#ffffff';
    this.hitstopTimer = 0;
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
    this.overloadTimer = 4.5;
    this.staggerTimer = 0;
    this.phaseTransitionTimer = 0;
    this._phase3SummonDone = false;
    this._phase4OverdriveTriggered = false;
    this._bossSignatureTimer = 4.8;
    this._catalogPowerTimer = 2.4;
    this._catalogPowerIndex = 0;
    this._playerHistory = [];
    this._historySampleTimer = 0;
    this.hoverPhase = 0;

    // Signature Fruit-Ninja Doomsday Bombs: aggressive bombing (3 bombs W1-W7, 4 bombs W8+)
    this.bombPressureMult = Math.max(0.85, Math.min(1.30, Number(opts?.bombPressureMult) || 1.0));
    this.bossBombCount = wave >= 8 ? 4 : 3;
    this._bossBombThrown = false;
    this._bossBombTimer = 1.6;
    this._bossBombTelegraph = 0;

    // Shared Boss Hazards (checked in Game.js, drawn in Renderer.js)
    this.residualShards = []; // Fractal Warden nova lingering crystal shards
    this.afterimages = [];    // Vesper fading afterimages
    this.lingeringArcs = [];  // Helix residual pulse ring arcs
    this.plasmaPools = [];    // Oblivion Rail lingering mortar plasma pools
    this.wallTelegraphs = []; // Aegis Dreadnought side bullet-wall telegraphs

    // Configure specific Boss Archetype properties
    this._initArchetype(width, decaPowerMultiplier);
    const defaultThemeMap = {
      fractal_warden: 'crimson_lance',
      vesper: 'echo_mirage',
      helix: 'void_bloom',
      oblivion_rail: 'singularity_frame',
      dreadnought: 'aegis_monolith',
    };
    this.visualTheme = defaultThemeMap[this.bossType] || 'aegis_monolith';
    if (this.bossConfig) {
      this.name = this.bossConfig.name || this.name;
      this.accentColor = this.bossConfig.accentColor || this.accentColor;
      this.visualTheme = this.bossConfig.visualTheme || this.visualTheme;
      this.signatureMechanic = this.bossConfig.signatureMechanic || '';
      if (this.bossConfig.catalog50 && this.bossConfig.phases) {
        this.maxPhases = Math.max(this.maxPhases, this.bossConfig.phases);
      }
      if (this.bossConfig.hpScale && this.bossConfig.hpScale !== 1) {
        this.maxHp = Math.round(this.maxHp * this.bossConfig.hpScale);
        this.hp = this.maxHp;
      }
    }
    this._initSubPartsAndWeakPoint();
  }

  getMaxConcurrentAdds() {
    if (this.bossConfig?.maxAdds) return this.bossConfig.maxAdds;
    if (this.wave <= 10) return 5;
    if (this.wave <= 30) return 7;
    return 9;
  }

  isMajorTelegraphActive() {
    return Boolean(
      (this.focusedBeamTelegraph || 0) > 0 ||
      (this.dashTelegraphTimer || 0) > 0 ||
      (this.ringTelegraphTimer || 0) > 0 ||
      (this.warningSweepTelegraph || 0) > 0 ||
      (this.reactorVentTelegraph || 0) > 0 ||
      (this.shotgunChargeTimer || 0) > 0 ||
      (this._bossBombTelegraph || 0) > 0
    );
  }

  isCoreExposed() {
    return Boolean(
      (this.staggerTimer || 0) > 0 ||
      (this.coreExposedTimer || 0) > 0 ||
      (this.bossType === 'oblivion_rail' && this.emergencyProtocol) ||
      this.weakPoint?.active
    );
  }

  _initSubPartsAndWeakPoint() {
    const podHp = Math.round(Math.max(120, this.maxHp * 0.14));
    const flankX = (this.radius || 38) + 18;
    this.subParts = this.bossType === 'oblivion_rail'
      ? []
      : [
          { index: 0, xOffset: -flankX, yOffset: 10, radius: 15, hp: podHp, maxHp: podHp, alive: true, hitFlash: 0, fireTimer: 1.6 },
          { index: 1, xOffset: flankX, yOffset: 10, radius: 15, hp: podHp, maxHp: podHp, alive: true, hitFlash: 0, fireTimer: 2.5 },
        ];
    this.weakPoint = {
      active: false,
      timer: 0,
      maxDuration: 3.0,
      cooldown: 4.8,
      offsetX: 0,
      offsetY: (this.radius || 38) * 0.45,
      radius: 17,
      slot: 0,
    };
  }

  triggerWeakPoint(duration = 3.0) {
    if (!this.weakPoint) return;
    const r = this.radius || 38;
    const wp = this.weakPoint;
    wp.slot = (wp.slot + 1) % 3;
    if (wp.slot === 0) {
      wp.offsetX = 0;
      wp.offsetY = r * 0.48;
    } else if (wp.slot === 1) {
      wp.offsetX = -r * 0.56;
      wp.offsetY = r * 0.18;
    } else {
      wp.offsetX = r * 0.56;
      wp.offsetY = r * 0.18;
    }
    wp.active = true;
    wp.maxDuration = duration;
    wp.timer = duration;
    wp.cooldown = 5.4;
  }

  getWeakPointWorldPos() {
    const wp = this.weakPoint;
    if (!wp) return null;
    const phased = this.bossType === 'vesper' && this.isPhased;
    return {
      x: this.x + wp.offsetX,
      y: this.y + wp.offsetY,
      radius: wp.radius,
      active: Boolean(wp.active && !phased && !this.entering),
      timer: wp.timer,
      maxDuration: wp.maxDuration,
    };
  }

  damageSubPart(part, amount) {
    if (!part || !part.alive) return { destroyed: false, allSubPartsBroken: false };
    part.hp -= amount;
    part.hitFlash = 0.08;
    if (part.hp <= 0) {
      part.alive = false;
      const allBroken = this.subParts.every((p) => !p.alive);
      if (allBroken) {
        this.staggerTimer = Math.max(this.staggerTimer || 0, 1.0);
        this.triggerWeakPoint(3.2);
      }
      return { destroyed: true, allSubPartsBroken: allBroken };
    }
    return { destroyed: false, allSubPartsBroken: false };
  }

  _updateSubPartsAndWeakPoint(dt, playerX, playerY, onFire) {
    const wp = this.weakPoint;
    if (wp && this.age >= 5.5 && !this.entering) {
      if (wp.active) {
        wp.timer = Math.max(0, wp.timer - dt);
        if (wp.timer <= 0) {
          wp.active = false;
          wp.cooldown = 5.4;
        }
      } else if (this.staggerTimer <= 0) {
        wp.cooldown -= dt;
        if (wp.cooldown <= 0) {
          this.triggerWeakPoint(3.0);
        }
      }
    }
    if (!this.subParts || this.subParts.length === 0) return;
    const canFire = this.age >= 5.5 && !this.entering && this.staggerTimer <= 0 && !(this.bossType === 'vesper' && this.isPhased);
    for (const part of this.subParts) {
      if (part.hitFlash > 0) part.hitFlash = Math.max(0, part.hitFlash - dt);
      if (!part.alive || !canFire) continue;
      part.fireTimer -= dt;
      if (part.fireTimer <= 0) {
        part.fireTimer = this.phase >= 3 ? 2.15 : 2.85;
        const px = this.x + part.xOffset;
        const py = this.y + part.yOffset;
        const aim = Math.atan2(playerY - py, playerX - px);
        for (const offset of [-0.11, 0.11]) {
          this._fireBullet(
            onFire,
            px,
            py,
            aim + offset,
            255,
            8 * this.decaScale,
            '#ff9f1c',
            4.5,
            2.2,
            `${this.name} FLANK POD`
          );
        }
      }
    }
  }

  _initArchetype(width, decaMult) {
    const formulaHp = this.tuning?.bossHP || Math.round(4500 * (1 + Math.max(0, this.wave - 3) * 0.25) * (this.isMiniBoss ? 0.9 : 1.0));
    const lateDecaBoost = this.decaTier > 1 ? 1 + (this.decaTier - 1) * 0.18 : 1;

    if (this.bossType === 'fractal_warden') {
      this.name = (this.isMiniBoss ? `FRACTAL WARDEN [W${this.wave} MINI-BOSS]` : 'FRACTAL WARDEN // PRISMATIC GUARDIAN') + (this.decaTier > 0 ? ` [TITAN ${decaMult}X POWER]` : '');
      this.accentColor = '#00ffe5';
      this.radius = 38;
      this.maxHp = Math.round(formulaHp * lateDecaBoost);
      this.hp = this.maxHp;
      this.score = Math.round((this.isMiniBoss ? 500 : 800) * decaMult);
      this.targetY = 135;

      // Orbiting Crystalline Shards (destructible shields)
      this.shardOrbitAngle = 0;
      this.shardOrbitRadius = 68;
      this.rageTimer = 0;
      this.shotgunTimer = 1.7;
      this.shotgunChargeTimer = 0;
      this.shotgunLockedAim = Math.PI / 2;
      this.shardPulseTimer = 4.0;
      this.spiralTimer = 0.28;
      this.spiralTighten = 0;
      this.focusedBeamCooldown = 4.5;
      this.focusedBeamTelegraph = 0;
      this.focusedBeamActive = 0;
      this.focusedBeamAngle = Math.PI / 2;
      this.isSelfDestructing = false;
      this.selfDestructTimer = 2.2;

      const shardHp = Math.round(Math.max(85, formulaHp * 0.26));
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
      this.maxHp = Math.round(formulaHp * 1.1 * lateDecaBoost);
      this.hp = this.maxHp;
      this.score = 850 * decaMult;
      this.targetY = 125;

      this.isPhased = false;
      this.phaseShiftTimer = 0;
      this.teleportTimer = 3.5;
      this.teleportCount = 0;
      this.telegraphSignaled = false;
      this.echoClones = [];
      this.phaseMines = [];
      this.slowTrails = [];
      this.dashTelegraphTimer = 0;
      this.dashTargetX = width / 2;
      this.dashTargetY = 260;
      this.dashOriginX = this.x;
      this.dashOriginY = this.y;
    } else if (this.bossType === 'helix') {
      this.name = 'HELIX // THE SWARM CORE' + (this.decaTier > 0 ? ` [TITAN ${decaMult}X POWER]` : '');
      this.accentColor = '#f59e0b';
      this.radius = 54;
      this.maxHp = Math.round(formulaHp * 1.25 * lateDecaBoost);
      this.hp = this.maxHp;
      this.score = 900 * decaMult;
      this.targetY = 145;

      // 3-Segment Rotating Energy Shield with gaps
      this.shieldOrbitRadius = 82;
      this.shieldSegments = [
        { angle: 0, arc: 1.32 },
        { angle: (Math.PI * 2) / 3, arc: 1.32 },
        { angle: (Math.PI * 4) / 3, arc: 1.32 },
      ];
      this.shieldSpinSpeed = 1.5;
      this.shieldBoostTimer = 0;
      this.shieldLockTimer = 0;
      this.shieldSpinCycleTimer = 0;
      this.spawnDroneTimer = 7.5;
      this.spawnBurstTriggered = { p70: false, p40: false };
      this.pulseRingTimer = 5.5;
      this.ringTelegraphTimer = 0;
      this.miniOrbTimer = 5.5;
      this.spiralTimer = 0.22;
      this.isChargingOrb = false;
      this.overloadTimer = 2.6;
      this.coreExposedTimer = 0;
      this.homingOrb = null;
    } else if (this.bossType === 'oblivion_rail') {
      this.name = 'OBLIVION RAIL // APEX SIEGE PLATFORM' + (this.decaTier > 0 ? ` [TITAN ${decaMult}X POWER]` : '');
      this.accentColor = '#ff385c';
      this.radius = 74;
      this.rectW = 180;
      this.rectH = 76;
      this.maxHp = Math.round(formulaHp * 1.4 * lateDecaBoost);
      this.hp = this.maxHp;
      this.score = 1000 * decaMult;
      this.targetY = 125;

      // 2 Destructible Side Turrets
      const turretHp = Math.round(Math.max(160, formulaHp * 0.22));
      this.turrets = [
        { index: 0, xOffset: -72, yOffset: 12, hp: turretHp, maxHp: turretHp, alive: true, fireTimer: 0.4, hitFlash: 0 },
        { index: 1, xOffset: 72, yOffset: 12, hp: turretHp, maxHp: turretHp, alive: true, fireTimer: 0.4, hitFlash: 0 },
      ];

      this.chargeBeam = null;
      this.beamCooldown = 5.8;
      this.warningSweepTimer = 4.2;
      this.warningSweepTelegraph = 0;
      this.warningSweepX = width / 2;
      this.mortarTimer = 5.0;
      this.mortarTargets = [];
      this.emergencyProtocol = false;
      this.emergencyTimer = 0;
      this.emergencyCycle = 0;
      this.reactorVentTimer = 3.2;
      this.reactorVentTelegraph = 0;
      this.emergencyBurstDmgAccum = 0;
    } else {
      // Default / Aegis Dreadnought
      this.name = this.decaTier > 0
        ? `APEX DREADNOUGHT [TITAN ${decaMult}X POWER]`
        : 'AEGIS DREADNOUGHT';
      this.accentColor = '#ff385c';
      this.radius = Math.min(76, 50 + this.decaTier * 8);
      this.maxHp = Math.round(formulaHp * lateDecaBoost);
      this.hp = this.maxHp;
      this.score = Math.round(800 * decaMult);

      this.clockBeamAngle = 0;
      this.crossBeamAngle = 0;
      this.burstTimer = 1.6;
      this.wallTimer = 4.5;
      this.ringTimer = 5.2;
      this.ringTelegraphTimer = 0;
      this.spiralAngle = 0;
      this.spiralTimer = 0;
      this.overloadCompleted = false;
      this.shieldOrbitRadius = Math.min(125, 92 + this.decaTier * 10);
      this.shieldOrbitAngle = 0;

      const nodeCount = Math.min(8, 3 + this.tier + this.decaTier);
      const nodeHp = Math.round(Math.max(220, formulaHp * 0.14) * this.decaScale);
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
    this.baseTargetY = this.targetY;
  }

  /**
   * Ensures the boss hovers cleanly below the top cockpit HUD and Boss Threat Bar
   * across desktop, mobile portrait, and compact landscape viewports.
   */
  syncArenaBounds(width, height, hudClearanceY = 0) {
    const baseY = this.baseTargetY ?? this.targetY ?? 135;
    const h = Math.max(240, Number(height) || 720);
    const bossScale = Math.max(0.75, Math.min(1.15, (this.radius || 48) / 48));
    const halfSprite = Math.round(Math.min(104, Math.max(60, 82 * bossScale)));
    const minSafeY = Math.round((Number(hudClearanceY) || 0) + halfSprite + 12);
    const maxSafeY = Math.max(baseY, Math.round(h * (h < 520 ? 0.36 : 0.34)));
    this.targetY = Math.max(baseY, Math.min(maxSafeY, minSafeY));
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
        this.rageTimer = 2.2;
        if (this.phase === 1 && this.activeShieldCount <= 1) {
          this.phase = 2;
          this.phaseTransitionTimer = 0.85;
        } else if (this.activeShieldCount === 0 && this.hp <= this.maxHp * 0.45) {
          this.phase = 3;
          this.phaseTransitionTimer = 0.85;
          if (!this.isSelfDestructing) {
            this.isSelfDestructing = true;
            this.selfDestructTimer = 2.2;
          }
        }
      }
      return true;
    }
    return false;
  }

  getPhaseTitle(phase = this.phase) {
    if (phase >= 4) {
      return '☠ PHASE 4: BERSERK ENRAGE // CRITICAL OVERDRIVE ☠';
    }
    const titles = {
      fractal_warden: {
        2: '⚠ PHASE 2: FRACTURED FOCUS // CRYSTAL SPIRAL ⚠',
        3: '⚠ PHASE 3: CRITICAL COLLAPSE // NOVA CORE ⚠',
      },
      vesper: {
        2: '⚠ PHASE 2: ECHO WEAVER // PHASE CLONES ⚠',
        3: '⚠ PHASE 3: RIFT ASSASSIN // DASH STRIKE ⚠',
      },
      helix: {
        2: '⚠ PHASE 2: SWARM UNLEASHED // HIVE SURGE ⚠',
        3: '⚠ PHASE 3: CORE OVERCHARGE // PLASMA ORB ⚠',
      },
      oblivion_rail: {
        2: '⚠ PHASE 2: FOCUSED BARRAGE // CHARGE BEAM ⚠',
        3: '⚠ PHASE 3: EMERGENCY PROTOCOL // CORE EXPOSED ⚠',
      },
      dreadnought: {
        2: '⚠ PHASE 2: AGGRESSION // CROSS LASERS ⚠',
        3: '⚠ PHASE 3: TITAN OVERLOAD // SPIRAL STORM ⚠',
      },
    };
    return titles[this.bossType]?.[phase] || `⚠ PHASE ${phase} ⚠`;
  }

  getPhaseShortName(phase = this.phase) {
    if (phase >= 4) return 'BERSERK OVERDRIVE';
    const shortNames = {
      fractal_warden: { 1: 'SWEEP AUTHORITY', 2: 'CRYSTAL SPIRAL', 3: 'NOVA CORE' },
      vesper: { 1: 'PHASE ASSAULT', 2: 'ECHO WEAVER', 3: 'RIFT ASSASSIN' },
      helix: { 1: 'HIVE CORE', 2: 'SWARM UNLEASHED', 3: 'CORE OVERCHARGE' },
      oblivion_rail: { 1: 'RAIL SENTRY', 2: 'CHARGE BEAM', 3: 'CORE EXPOSED' },
      dreadnought: { 1: 'TITAN SIEGE', 2: 'CROSS LASERS', 3: 'TITAN OVERLOAD' },
    };
    return shortNames[this.bossType]?.[phase] || `PHASE ${phase}`;
  }

  damageCore(amount) {
    // Vesper is completely invulnerable while phase-shifted
    if (this.bossType === 'vesper' && this.isPhased) {
      return { killed: false, phaseChanged: false, newPhase: this.phase, deflected: true };
    }

    let effDamage = amount;
    if (this.staggerTimer > 0) {
      effDamage = amount * 1.5;
    } else if (this.bossType === 'oblivion_rail' && this.emergencyProtocol) {
      effDamage = amount * 1.5;
    } else if (this.bossType === 'helix' && this.coreExposedTimer > 0) {
      effDamage = amount * 1.45;
    } else if (this.activeShieldCount > 0) {
      effDamage = amount * 0.5;
    }

    this.hp -= effDamage;
    this.hitFlash = 0.07;

    let phaseChanged = false;
    const oldPhase = this.phase;
    const hpRatio = this.hp / Math.max(1, this.maxHp);

    if (this.bossConfig?.catalog50 && (this.bossConfig.phases || 0) > 4) {
      const totalP = this.bossConfig.phases;
      const dynPhase = Math.min(totalP, Math.max(1, 1 + Math.floor((1 - hpRatio) * totalP)));
      this.phase = Math.max(this.phase, dynPhase);
    } else if (hpRatio < 0.148) {
      this.phase = 4;
    } else if (hpRatio <= 0.40) {
      this.phase = 3;
    } else if (hpRatio <= 0.70) {
      this.phase = 2;
    } else if (this.bossType === 'oblivion_rail') {
      const aliveTurrets = this.turrets ? this.turrets.filter((t) => t.alive).length : 0;
      if (aliveTurrets <= 1) this.phase = Math.max(this.phase, 2);
    } else if (this.bossType === 'fractal_warden' && this.activeShieldCount <= 1) {
      this.phase = Math.max(this.phase, 2);
    } else if (this.activeShieldCount === 0 && this.shieldNodes.length > 0) {
      this.phase = Math.max(this.phase, 2);
    }

    if (this.phase !== oldPhase) {
      phaseChanged = true;
      this.phaseTransitionTimer = 1.25;
      this.activeBeams.length = 0;
      if (this.phase >= 2 && this.bossBombCount > 0 && !this._bossBombThrown && this._bossBombTelegraph <= 0) {
        this._bossBombTimer = Math.min(this._bossBombTimer ?? 2.5, 0.5);
      }
    }

    // Trigger archetype-specific phase events
    if (this.bossType === 'fractal_warden' && this.phase >= 3 && !this.isSelfDestructing) {
      this.isSelfDestructing = true;
      this.selfDestructTimer = 2.2;
      for (const s of this.shieldNodes) s.alive = false;
    }

    if (this.bossType === 'oblivion_rail' && this.hp <= this.maxHp * 0.40) {
      if (!this.emergencyProtocol) {
        this.emergencyProtocol = true;
        this.emergencyTimer = 5.0;
      } else if (this.staggerTimer <= 0) {
        this.emergencyBurstDmgAccum += effDamage;
        if (this.emergencyBurstDmgAccum >= this.maxHp * 0.18) {
          this.emergencyBurstDmgAccum = 0;
          this.staggerTimer = 1.2;
        }
      }
    }

    if (this.bossType === 'dreadnought' && this.phase >= 3 && this.hp <= this.maxHp * 0.12 && !this.isOverloading && !this.overloadCompleted) {
      this.isOverloading = true;
      this.overloadTimer = 4.5;
    }

    return {
      killed: this.hp <= 0,
      phaseChanged,
      newPhase: this.phase,
    };
  }

  update(dt, playerX, playerY, width, height, onFire, onSummon, onEvent) {
    this.age += dt;
    if (this.hitFlash > 0) this.hitFlash = Math.max(0, this.hitFlash - dt);
    if ((this.hitstopTimer || 0) > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      return;
    }
    if (this.phaseTransitionTimer > 0) {
      this.phaseTransitionTimer = Math.max(0, this.phaseTransitionTimer - dt);
    }

    // Update shared residual hazards & weak-point/flank-pod timers even during stagger
    this._updateCommonHazards(dt, onFire);
    this._updateSubPartsAndWeakPoint(dt, playerX, playerY, onFire);

    // Sample player trail for adaptive 50-Boss prediction
    this._historySampleTimer += dt;
    if (this._historySampleTimer >= 0.12) {
      this._historySampleTimer = 0;
      this._playerHistory.push({ x: playerX, y: playerY, t: this.age });
      if (this._playerHistory.length > 24) this._playerHistory.shift();
    }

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

    // Stagger vulnerability window or phase transition recovery breather: boss pauses heavy barrages cleanly
    if (this.staggerTimer > 0) {
      this.staggerTimer = Math.max(0, this.staggerTimer - dt);
      this.activeBeams.length = 0;
      return;
    }
    if (this.phaseTransitionTimer > 0) {
      this.activeBeams.length = 0;
      return;
    }

    // Signature Fruit-Ninja Doomsday Bombs (aggressive multi-bomb throws per boss fight)
    if (!this._bossBombThrown && this.bossBombCount > 0) {
      if (this._bossBombTelegraph > 0) {
        this._bossBombTelegraph -= dt;
        this.activeBeams.length = 0;
        if (this._bossBombTelegraph <= 0) {
          this._bossBombTelegraph = 0;
          this.bossBombCount = Math.max(0, (this.bossBombCount || 1) - 1);
          this._bossBombThrown = this.bossBombCount <= 0;
          if (!this._bossBombThrown) {
            this._bossBombTimer = 2.0;
          }
          onEvent?.({
            type: 'boss_bomb_throw',
            x: this.x,
            y: this.y + (this.radius || 38) * 0.45,
            targetX: playerX,
            targetY: playerY,
            bossName: this.name,
            remainingBombs: this.bossBombCount,
          });
        } else {
          // Pause boss bullet/beam attacks during bomb charge so player sees the bomb clearly
          return;
        }
      } else {
        this._bossBombTimer -= dt;
        if (this._bossBombTimer <= 0) {
          const pMult = Math.max(0.85, Math.min(1.30, this.bombPressureMult || 1.0));
          const teleDur = Math.max(0.85, (1.45 - Math.min(0.45, Math.max(0, (this.wave || 1) - 5) * 0.025)) / pMult);
          this._bossBombTelegraph = teleDur;
          this._bossBombTelegraphMax = teleDur;
          this.activeBeams.length = 0;
          onEvent?.({
            type: 'boss_bomb_telegraph',
            x: this.x,
            y: this.y,
          });
          return;
        }
      }
    }

    // Phase 3 minion support reinforcement customized per Sector Boss & Phase 4 Enraged aggression scaling
    if (this.phase >= 3 && !this._phase3SummonDone) {
      this._phase3SummonDone = true;
      const bossId = this.bossConfig?.id || '';
      if (bossId === 'armada_commander') {
        onSummon?.({ type: 'bomber', count: 2, delay: 0.4 });
        onSummon?.({ type: 'charger', count: 2, formation: 'pincer', delay: 0.5 });
      } else if (bossId === 'aether_warden' || bossId === 'aether_prime') {
        onSummon?.({ type: 'elite-viper', count: 2, formation: 'pincer', delay: 0.4 });
      } else if (bossId === 'graveyard_engine') {
        onSummon?.({ type: 'repair_drone', count: 2, delay: 0.4 });
        onSummon?.({ type: 'splitter', count: 2, delay: 0.5 });
      } else if (bossId === 'void_colossus') {
        onSummon?.({ type: 'sniper', count: 2, delay: 0.4 });
      } else {
        onSummon?.({ type: 'swarmer', count: 3, formation: 'v-shape' });
      }
      onEvent?.({ type: 'swarm_warning', label: '⚠ BOSS REINFORCEMENTS INBOUND ⚠' });
    }

    // Named Sector Boss Signature Mechanics & AETHER Prime Phase 4 Final Overdrive
    const sigId = this.bossConfig?.id || '';
    if (sigId && this.phase >= 4 && !this._phase4OverdriveTriggered && sigId === 'aether_prime') {
      this._phase4OverdriveTriggered = true;
      onEvent?.({ type: 'boss_overdrive', x: this.x, y: this.y });
      for (let k = 0; k < 12; k++) {
        const a = (k * Math.PI * 2) / 12;
        this._fireBullet(
          onFire,
          this.x + Math.cos(a) * this.radius,
          this.y + Math.sin(a) * this.radius,
          a,
          290,
          12 * this.decaScale,
          '#ff385c',
          6.0,
          4.0,
          'AETHER OVERDRIVE NOVA'
        );
      }
    }
    if (sigId) {
      this._bossSignatureTimer -= dt;
      if (this._bossSignatureTimer <= 0) {
        if (sigId === 'void_colossus') {
          this._bossSignatureTimer = this.phase >= 3 ? 5.2 : 6.6;
          onEvent?.({ type: 'boss_gravity_well', x: playerX, y: playerY });
        } else if (sigId === 'solar_devourer') {
          this._bossSignatureTimer = this.phase >= 3 ? 3.5 : 4.6;
          onEvent?.({ type: 'boss_thermal_zone', x: playerX, y: playerY });
        } else if (sigId === 'armada_commander') {
          this._bossSignatureTimer = this.phase >= 3 ? 7.2 : 8.8;
          onSummon?.({ type: 'scout', count: 2, formation: 'pincer', delay: 0.3 });
        } else {
          this._bossSignatureTimer = 99;
        }
      }
    }
    if (this.bossConfig?.catalog50 && Array.isArray(this.bossConfig.powers) && this.bossConfig.powers.length > 0) {
      this._catalogPowerTimer -= dt;
      if (this._catalogPowerTimer <= 0) {
        const tierFactor = Math.max(0.55, 1 - (this.phase - 1) * 0.11);
        this._catalogPowerTimer = 2.6 * tierFactor;
        BossPatterns.dispatchBossPowers(this, playerX, playerY, width, height, onFire, onSummon, onEvent);
      }
    }
    const phaseDt = dt * 2.75 * (this.phase >= 4 ? 1.6 : this.phase === 3 ? 1.38 : 1.2);

    // Dispatch to specific boss archetype update routine
    if (this.bossType === 'fractal_warden') {
      this._updateFractalWarden(phaseDt, playerX, playerY, width, height, onFire, onSummon, onEvent);
    } else if (this.bossType === 'vesper') {
      this._updateVesper(phaseDt, playerX, playerY, width, height, onFire, onSummon, onEvent);
    } else if (this.bossType === 'helix') {
      this._updateHelix(phaseDt, playerX, playerY, width, height, onFire, onSummon, onEvent);
    } else if (this.bossType === 'oblivion_rail') {
      this._updateOblivionRail(phaseDt, playerX, playerY, width, height, onFire, onSummon, onEvent);
    } else {
      this._updateDreadnought(phaseDt, playerX, playerY, width, height, onFire, onSummon, onEvent);
    }
  }

  _updateCommonHazards(dt, onFire) {
    // 1. Fractal Warden Nova Residual Crystal Shards
    for (let i = this.residualShards.length - 1; i >= 0; i--) {
      const s = this.residualShards[i];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vx *= 0.96;
      s.vy *= 0.96;
      s.timer -= dt;
      if (s.timer <= 0) {
        for (let k = 0; k < 6; k++) {
          const a = (k * Math.PI * 2) / 6 + 0.25;
          onFire({
            x: s.x,
            y: s.y,
            vx: Math.cos(a) * 230,
            vy: Math.sin(a) * 230,
            isPlayer: false,
            damage: 9 * this.decaScale,
            color: '#ff385c',
            kind: 'droplet',
            radius: 4.8,
            maxLife: 2.4,
            sourceName: 'PRISMATIC SHARD BURST',
          });
        }
        this.residualShards.splice(i, 1);
      }
    }

    // 2. Vesper Fading Afterimages
    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      this.afterimages[i].life -= dt;
      if (this.afterimages[i].life <= 0) this.afterimages.splice(i, 1);
    }

    // 3. Helix Residual Damaging Arcs
    for (let i = this.lingeringArcs.length - 1; i >= 0; i--) {
      this.lingeringArcs[i].life -= dt;
      if (this.lingeringArcs[i].life <= 0) this.lingeringArcs.splice(i, 1);
    }

    // 4. Oblivion Rail Lingering Plasma Pools
    for (let i = this.plasmaPools.length - 1; i >= 0; i--) {
      this.plasmaPools[i].life -= dt;
      if (this.plasmaPools[i].life <= 0) this.plasmaPools.splice(i, 1);
    }

    // 5. Aegis Dreadnought Side Wall Telegraphs
    for (let i = this.wallTelegraphs.length - 1; i >= 0; i--) {
      const wt = this.wallTelegraphs[i];
      wt.timer -= dt;
      if (wt.timer <= 0) {
        for (let row = 0; row < wt.rows; row++) {
          if (row === wt.gapRow) continue;
          const sy = wt.startY + row * wt.stepY;
          onFire({
            x: wt.fromLeft ? 8 : wt.width - 8,
            y: sy,
            vx: wt.fromLeft ? 240 : -240,
            vy: 0,
            isPlayer: false,
            damage: 11 * this.decaScale,
            color: '#ff3df2',
            kind: 'droplet',
            radius: 6.0,
            maxLife: 5.5,
            sourceName: 'TITAN SIDE WALL',
          });
        }
        this.wallTelegraphs.splice(i, 1);
      }
    }
  }

  _fireBullet(onFire, x, y, angle, speed, damage, color, radius = 5.5, maxLife = 4.0, sourceName = null) {
    const scaledSpeed = speed * 1.18;
    onFire({
      x,
      y,
      vx: Math.cos(angle) * scaledSpeed,
      vy: Math.sin(angle) * scaledSpeed,
      isPlayer: false,
      damage,
      color,
      kind: 'droplet',
      radius,
      maxLife,
      sourceName,
    });
  }

  // =========================================================================
  // 1. FRACTAL WARDEN (Wave 3 Mini-Boss)
  // =========================================================================
  _updateFractalWarden(dt, playerX, playerY, width, height, onFire, onSummon, onEvent) {
    const isRaging = this.rageTimer > 0;
    if (isRaging) this.rageTimer = Math.max(0, this.rageTimer - dt);

    this.activeBeams.length = 0;

    // Hold center smoothly during Phase 3 Nova Core charge; weave agilely otherwise
    if (this.isSelfDestructing) {
      this.x += (width / 2 - this.x) * Math.min(1, dt * 2.5);
      this.y += (this.targetY - this.y) * Math.min(1, dt * 2.5);
    } else {
      const waveFreq = isRaging ? 2.2 : this.phase >= 2 ? 1.7 : 1.25;
      this.x = width / 2 + Math.sin(this.age * waveFreq) * (width * 0.30);
      this.y = this.targetY + Math.cos(this.age * 1.9) * 14;
    }

    // Orbit remaining crystalline shards (faster in Phase 2+)
    const orbitSpeed = isRaging ? 3.2 : this.phase >= 2 ? 2.6 : 1.75;
    this.shardOrbitAngle += orbitSpeed * dt;
    for (let i = 0; i < this.shieldNodes.length; i++) {
      const node = this.shieldNodes[i];
      if (!node.alive) continue;
      const a = this.shardOrbitAngle + (i * Math.PI);
      node.x = this.x + Math.cos(a) * this.shardOrbitRadius;
      node.y = this.y + Math.sin(a) * this.shardOrbitRadius;
    }

    // Phase 3: Critical Collapse (2.2s Nova Core charge -> Nova + Residual Shards -> 0.8s Stagger)
    if (this.isSelfDestructing) {
      this.selfDestructTimer -= dt;
      const chargeProg = Math.max(0, Math.min(1, 1 - this.selfDestructTimer / 2.2));

      // Accelerating crystal spiral during charge
      this.spiralTimer -= dt;
      if (this.spiralTimer <= 0) {
        this.spiralTimer = Math.max(0.11, 0.24 - chargeProg * 0.13);
        this.spiralTighten += 0.36 + chargeProg * 0.25;
        this._fireBullet(
          onFire,
          this.x + Math.cos(this.spiralTighten) * this.radius,
          this.y + Math.sin(this.spiralTighten) * this.radius,
          this.spiralTighten,
          255 + chargeProg * 75,
          8 * this.decaScale,
          '#ffd700',
          4.8,
          3.6,
          'PRISMATIC COLLAPSE SPIRAL'
        );
      }

      // Occasional shotgun burst mid-charge
      this.shotgunTimer -= dt;
      if (this.shotgunTimer <= 0) {
        this.shotgunTimer = 1.15;
        const aim = Math.atan2(playerY - this.y, playerX - this.x);
        for (let i = -1; i <= 1; i++) {
          this._fireBullet(
            onFire,
            this.x,
            this.y,
            aim + i * 0.2,
            320,
            9 * this.decaScale,
            '#00ffe5',
            5.2,
            3.8,
            'PRISM SHOTGUN'
          );
        }
      }

      if (this.selfDestructTimer <= 0) {
        // Full radial Nova (20 bullets) + 4 lingering residual crystal shards
        const novaCount = 20;
        for (let i = 0; i < novaCount; i++) {
          const a = (i * Math.PI * 2) / novaCount;
          this._fireBullet(
            onFire,
            this.x + Math.cos(a) * this.radius,
            this.y + Math.sin(a) * this.radius,
            a,
            350,
            15 * this.decaScale,
            '#00ffe5',
            6.0,
            4.0,
            'PRISMATIC NOVA'
          );
        }
        for (let s = 0; s < 4; s++) {
          const sa = (s * Math.PI) / 2 + Math.PI / 4;
          this.residualShards.push({
            x: this.x + Math.cos(sa) * 36,
            y: this.y + Math.sin(sa) * 36,
            vx: Math.cos(sa) * 190,
            vy: Math.sin(sa) * 190,
            timer: 1.0,
            radius: 10,
          });
        }
        onEvent?.({ type: 'boss_nova', x: this.x, y: this.y });
        // Post-nova 0.8s vulnerability stagger window, then reset collapse cycle
        this.staggerTimer = 0.8;
        this.selfDestructTimer = 2.2;
        this.isSelfDestructing = false;
      }
      return;
    }

    // Phase 1+ Telegraphed Prism Shotgun (0.7s charge -> 3-5 spread -> 1.7s cooldown)
    if (this.shotgunChargeTimer > 0) {
      this.shotgunChargeTimer -= dt;
      // Show glowing telegraph spread lines locked onto player aim
      const beamLen = 220;
      const count = isRaging ? 5 : 3;
      const spreadStep = isRaging ? 0.18 : 0.15;
      for (let i = 0; i < count; i++) {
        const a = this.shotgunLockedAim + (i - (count - 1) / 2) * spreadStep;
        this.activeBeams.push({
          startX: this.x,
          startY: this.y,
          endX: this.x + Math.cos(a) * beamLen,
          endY: this.y + Math.sin(a) * beamLen,
          width: 1.8,
          color: 'rgba(0, 255, 229, 0.72)',
          isTelegraph: true,
        });
      }
      if (this.shotgunChargeTimer <= 0) {
        for (let i = 0; i < count; i++) {
          const a = this.shotgunLockedAim + (i - (count - 1) / 2) * spreadStep;
          this._fireBullet(
            onFire,
            this.x + Math.cos(a) * (this.radius + 6),
            this.y + Math.sin(a) * (this.radius + 6),
            a,
            340,
            10 * this.decaScale,
            '#00ffe5',
            5.5,
            4.2,
            'PRISM SHOTGUN'
          );
        }
        this.shotgunTimer = isRaging ? 1.25 : 1.7;
      }
    } else {
      this.shotgunTimer -= dt;
      if (this.shotgunTimer <= 0) {
        this.shotgunChargeTimer = 0.7;
        this.shotgunLockedAim = Math.atan2(playerY - this.y, playerX - this.x);
        onEvent?.({ type: 'telegraph', style: 'charger' });
      }
    }

    // Phase 1+: Occasional Shard Pulse (both shards fire small radial burst outward)
    this.shardPulseTimer -= dt;
    if (this.shardPulseTimer <= 0 && this.activeShieldCount > 0) {
      this.shardPulseTimer = 4.2;
      for (const node of this.shieldNodes) {
        if (!node.alive) continue;
        for (let k = 0; k < 4; k++) {
          const a = this.shardOrbitAngle + (k * Math.PI) / 2;
          this._fireBullet(
            onFire,
            node.x,
            node.y,
            a,
            210,
            8 * this.decaScale,
            '#38f2ff',
            4.5,
            3.2,
            'PRISMATIC SHARD PULSE'
          );
        }
      }
    }

    // Phase 2: Fractured Focus (Slowly tightening Crystal Spiral + Focused Tracking Beam)
    if (this.phase >= 2) {
      this.spiralTimer -= dt;
      if (this.spiralTimer <= 0) {
        this.spiralTimer = 0.24;
        const tightenFactor = 0.28 + 0.22 * ((Math.sin(this.age * 1.4) + 1) * 0.5);
        this.spiralTighten += tightenFactor;
        this._fireBullet(
          onFire,
          this.x + Math.cos(this.spiralTighten) * this.radius,
          this.y + Math.sin(this.spiralTighten) * this.radius,
          this.spiralTighten,
          265,
          8 * this.decaScale,
          '#ffd700',
          4.8,
          3.6,
          'FRACTAL SPIRAL'
        );
      }

      const beamLen = Math.max(width, height);
      if (this.focusedBeamActive > 0) {
        this.focusedBeamActive -= dt;
        // Slowly track toward player so dashing through or strafing works cleanly
        const targetAngle = Math.atan2(playerY - this.y, playerX - this.x);
        const diff = Math.atan2(Math.sin(targetAngle - this.focusedBeamAngle), Math.cos(targetAngle - this.focusedBeamAngle));
        this.focusedBeamAngle += Math.max(-0.55 * dt, Math.min(0.55 * dt, diff));
        this.activeBeams.push({
          startX: this.x,
          startY: this.y,
          endX: this.x + Math.cos(this.focusedBeamAngle) * beamLen,
          endY: this.y + Math.sin(this.focusedBeamAngle) * beamLen,
          width: 7,
          color: '#00ffe5',
        });
      } else if (this.focusedBeamTelegraph > 0) {
        this.focusedBeamTelegraph -= dt;
        this.focusedBeamAngle = Math.atan2(playerY - this.y, playerX - this.x);
        this.activeBeams.push({
          startX: this.x,
          startY: this.y,
          endX: this.x + Math.cos(this.focusedBeamAngle) * beamLen,
          endY: this.y + Math.sin(this.focusedBeamAngle) * beamLen,
          width: 2.2,
          color: '#38f2ff',
          isTelegraph: true,
        });
        if (this.focusedBeamTelegraph <= 0) {
          this.focusedBeamActive = 1.2;
          this.focusedBeamCooldown = 4.6;
          onEvent?.({ type: 'laser_beam' });
        }
      } else {
        this.focusedBeamCooldown -= dt;
        if (this.focusedBeamCooldown <= 0) {
          this.focusedBeamTelegraph = 0.75;
          onEvent?.({ type: 'telegraph', style: 'sniper' });
        }
      }
    }
  }

  // =========================================================================
  // 2. VESPER – THE PHASE WEAVER (Wave 5 Boss)
  // =========================================================================
  _updateVesper(dt, playerX, playerY, width, height, onFire, onSummon, onEvent) {
    // 1. Phase Shift timer (invulnerable & translucent while shifting)
    if (this.phaseShiftTimer > 0) {
      this.phaseShiftTimer = Math.max(0, this.phaseShiftTimer - dt);
      this.isPhased = this.phaseShiftTimer > 0;
    }

    // 2. Update Echo Clones (Phase 2: fire single beam 0.4s after spawn)
    for (let i = this.echoClones.length - 1; i >= 0; i--) {
      const c = this.echoClones[i];
      c.life -= dt;
      c.fireDelay -= dt;
      if (!c.fired && c.fireDelay <= 0) {
        c.fired = true;
        const cAim = Math.atan2(playerY - c.y, playerX - c.x);
        this._fireBullet(
          onFire,
          c.x,
          c.y,
          cAim,
          560,
          10 * this.decaScale,
          '#c084fc',
          5.2,
          3.2,
          'VESPER ECHO BEAM'
        );
      }
      if (c.life <= 0) this.echoClones.splice(i, 1);
    }

    // 3. Update Slow Trails (Phase 3)
    for (let i = this.slowTrails.length - 1; i >= 0; i--) {
      this.slowTrails[i].life -= dt;
      if (this.slowTrails[i].life <= 0) this.slowTrails.splice(i, 1);
    }

    // 4. Update Phase Mines (1.5s fuse -> 8 radial shards)
    for (let i = this.phaseMines.length - 1; i >= 0; i--) {
      const m = this.phaseMines[i];
      m.timer -= dt;
      if (m.timer <= 0) {
        for (let k = 0; k < 8; k++) {
          const a = (k * Math.PI * 2) / 8;
          this._fireBullet(
            onFire,
            m.x,
            m.y,
            a,
            235,
            9 * this.decaScale,
            '#c084fc',
            5.0,
            3.0,
            'PHASE MINE SHARD'
          );
        }
        this.phaseMines.splice(i, 1);
      }
    }

    this.activeBeams.length = 0;

    // 5. Phase 3 Telegraphed Dash Strike (0.55s bright line -> ultra-fast dash + backward shotgun)
    if (this.dashTelegraphTimer > 0) {
      this.dashTelegraphTimer -= dt;
      this.activeBeams.push({
        startX: this.x,
        startY: this.y,
        endX: this.dashTargetX,
        endY: this.dashTargetY,
        width: 3.0,
        color: '#f43f5e',
        isTelegraph: true,
      });
      if (this.dashTelegraphTimer <= 0) {
        const originX = this.x;
        const originY = this.y;
        this.slowTrails.push({
          x1: originX,
          y1: originY,
          x2: this.dashTargetX,
          y2: this.dashTargetY,
          life: 3.2,
        });
        this.x = Math.max(60, Math.min(width - 60, this.dashTargetX));
        this.y = Math.max(60, Math.min(height - 140, this.dashTargetY));

        // Fire wide 5-bullet shotgun cone backward toward origin
        const backAngle = Math.atan2(originY - this.y, originX - this.x);
        for (let k = -2; k <= 2; k++) {
          this._fireBullet(
            onFire,
            this.x,
            this.y,
            backAngle + k * 0.22,
            330,
            11 * this.decaScale,
            '#c084fc',
            5.5,
            3.4,
            'RIFT BACKLASH CONE'
          );
        }
        onEvent?.({ type: 'dash' });
      }
      return;
    }

    // 6. Core Teleport & 3-Beam Volley Loop
    this.teleportTimer -= dt;

    // 0.75s minimum Telegraph: Three thin aiming lines appear
    if (this.teleportTimer <= 0.75 && this.teleportTimer > 0) {
      if (!this.telegraphSignaled) {
        this.telegraphSignaled = true;
        onEvent?.({ type: 'telegraph', style: 'sniper' });
      }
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
          isTelegraph: true,
        });
      }

      // Clone warning lines before they fire
      for (const c of this.echoClones) {
        if (!c.fired) {
          const cAim = Math.atan2(playerY - c.y, playerX - c.x);
          this.activeBeams.push({
            startX: c.x,
            startY: c.y,
            endX: c.x + Math.cos(cAim) * beamLen,
            endY: c.y + Math.sin(cAim) * beamLen,
            width: 1.5,
            color: 'rgba(192, 132, 252, 0.65)',
            isTelegraph: true,
          });
        }
      }
    }

    // Execute volley and initiate Phase Shift teleport
    if (this.teleportTimer <= 0) {
      this.telegraphSignaled = false;
      this.teleportCount += 1;
      this.teleportTimer = this.phase === 3 ? 2.4 : 3.5;
      const aim = Math.atan2(playerY - this.y, playerX - this.x);

      // Fire 3 high-speed piercing beams
      for (const offset of [-0.14, 0, 0.14]) {
        const a = aim + offset;
        this._fireBullet(
          onFire,
          this.x + Math.cos(a) * (this.radius + 6),
          this.y + Math.sin(a) * (this.radius + 6),
          a,
          680,
          15 * this.decaScale,
          '#00ffe5',
          6.5,
          3.5,
          'VESPER SNIPER BEAM'
        );
      }
      onEvent?.({ type: 'laser_beam' });

      const oldX = this.x;
      const oldY = this.y;

      // Phase 1+: Leave fading damaging afterimage at old location
      this.afterimages.push({
        x: oldX,
        y: oldY,
        radius: this.radius * 0.82,
        life: 1.4,
        maxLife: 1.4,
      });

      // Phase-shift teleport (clears old clones so they never stack unfairly)
      this.echoClones.length = 0;
      this.isPhased = true;
      this.phaseShiftTimer = 0.75;
      this.x = 120 + Math.random() * Math.max(80, width - 240);
      this.y = 85 + Math.random() * 110;

      // Phase 2+: Spawn 2 Echo Clones (fire 0.4s later) & 50% chance to drop 1.5s Phase Mine
      if (this.phase >= 2) {
        this.echoClones.push(
          { x: Math.max(60, this.x - 75), y: this.y + 16, life: 2.0, fireDelay: 0.4, fired: false },
          { x: Math.min(width - 60, this.x + 75), y: this.y + 16, life: 2.0, fireDelay: 0.4, fired: false }
        );
        if (Math.random() < 0.5) {
          this.phaseMines.push({ x: oldX, y: oldY, timer: 1.5, maxTimer: 1.5 });
        }
      }

      // Phase 3: Every second teleport triggers a 0.55s telegraphed Dash Strike; alternate cycles drop Rift Burst triangle mines
      if (this.phase === 3) {
        if (this.teleportCount % 2 === 0) {
          const dashAngle = Math.atan2(playerY - this.y, playerX - this.x);
          const dist = Math.min(260, Math.hypot(playerX - this.x, playerY - this.y) * 0.75);
          this.dashTargetX = Math.max(60, Math.min(width - 60, this.x + Math.cos(dashAngle) * dist));
          this.dashTargetY = Math.max(70, Math.min(height - 150, this.y + Math.sin(dashAngle) * dist));
          this.dashTelegraphTimer = 0.75;
          onEvent?.({ type: 'telegraph', style: 'charger' });
        } else {
          // Rift Burst: 3 mines in a triangle around player's last position
          for (let m = 0; m < 3; m++) {
            const ma = (m * Math.PI * 2) / 3 - Math.PI / 2;
            const mx = Math.max(50, Math.min(width - 50, playerX + Math.cos(ma) * 78));
            const my = Math.max(90, Math.min(height - 90, playerY + Math.sin(ma) * 78));
            this.phaseMines.push({ x: mx, y: my, timer: 1.5, maxTimer: 1.5 });
          }
        }
      }
    }
  }

  // =========================================================================
  // 3. HELIX – THE SWARM CORE (Wave 7 Boss)
  // =========================================================================
  _updateHelix(dt, playerX, playerY, width, height, onFire, onSummon, onEvent) {
    // Gentle drift across center
    this.x = width / 2 + Math.sin(this.age * 0.85) * (width * 0.26);
    this.y = this.targetY + Math.cos(this.age * 1.3) * 12;

    if (this.coreExposedTimer > 0) {
      this.coreExposedTimer = Math.max(0, this.coreExposedTimer - dt);
    }

    // Shield Spin vs Phase 3 Lock Cycle (locks for 3.5s at a time for readable damage windows)
    if (this.shieldBoostTimer > 0) {
      this.shieldBoostTimer -= dt;
      this.shieldSpinSpeed = 3.4;
    } else {
      this.shieldSpinSpeed = this.phase >= 2 ? 2.25 : 1.5;
    }

    let shieldsLocked = false;
    if (this.phase === 3) {
      if (this.shieldLockTimer > 0) {
        this.shieldLockTimer -= dt;
        shieldsLocked = true;
      } else {
        this.shieldSpinCycleTimer += dt;
        if (this.shieldSpinCycleTimer >= 1.8) {
          this.shieldSpinCycleTimer = 0;
          this.shieldLockTimer = 3.5;
        }
      }
    }

    if (!shieldsLocked) {
      for (const seg of this.shieldSegments) {
        seg.angle += this.shieldSpinSpeed * dt;
      }
    }

    // 1. Controlled Dronelet Waves (predictable pacing instead of constant spam)
    this.spawnDroneTimer -= dt;
    if (this.spawnDroneTimer <= 0) {
      this.spawnDroneTimer = 8.0;
      const droneCount = this.phase === 3 ? 4 : 3;
      for (let i = 0; i < droneCount; i++) {
        onSummon({
          type: 'swarmer',
          count: 1,
          opts: { isChild: true, phase: (i * Math.PI * 2) / droneCount },
        });
      }
    }

    // Controlled Spawn Bursts at 70% and 40% HP with Swarm Warning audio/visual cue
    const hpRatio = this.hp / this.maxHp;
    if (hpRatio <= 0.70 && !this.spawnBurstTriggered.p70) {
      this.spawnBurstTriggered.p70 = true;
      onEvent?.({ type: 'swarm_warning', label: '⚠ SWARM INCOMING // FLANK ALERT ⚠' });
      for (let i = 0; i < 6; i++) {
        onSummon({ type: 'swarmer', count: 1, opts: { isChild: true } });
      }
    }
    if (hpRatio <= 0.40 && !this.spawnBurstTriggered.p40) {
      this.spawnBurstTriggered.p40 = true;
      onEvent?.({ type: 'swarm_warning', label: '⚠ HIVE BREACH // CHARGER ESCORT ⚠' });
      for (let i = 0; i < 7; i++) {
        onSummon({ type: 'swarmer', count: 1, opts: { isChild: true } });
      }
      onSummon({ type: 'charger', count: 1 });
    }

    // 2. Telegraphed Pulse Ring Attack (0.7s charge telegraph -> expanding ring)
    if (this.ringTelegraphTimer > 0) {
      this.ringTelegraphTimer -= dt;
      if (this.ringTelegraphTimer <= 0) {
        this.expandingRing = {
          x: this.x,
          y: this.y,
          radius: 20,
          maxRadius: Math.max(width, height) * 0.85,
          active: true,
          spawnedArcs: false,
        };
      }
    } else {
      this.pulseRingTimer -= dt;
      if (this.pulseRingTimer <= 0) {
        this.pulseRingTimer = this.phase >= 2 ? 4.4 : 5.5;
        this.ringTelegraphTimer = 0.7;
        onEvent?.({ type: 'telegraph', style: 'charger' });
      }
    }

    if (this.expandingRing) {
      this.expandingRing.radius += 250 * dt;
      // Phase 2+: Pulse ring leaves 2 residual damaging arcs midway across the arena
      if (this.phase >= 2 && !this.expandingRing.spawnedArcs && this.expandingRing.radius >= 210) {
        this.expandingRing.spawnedArcs = true;
        const baseA = Math.atan2(playerY - this.y, playerX - this.x);
        for (const offset of [-0.65, 0.65]) {
          this.lingeringArcs.push({
            x: this.expandingRing.x,
            y: this.expandingRing.y,
            radius: 210,
            angle: baseA + offset,
            arc: 0.75,
            life: 1.8,
            maxLife: 1.8,
          });
        }
      }
      if (this.expandingRing.radius >= this.expandingRing.maxRadius) {
        this.expandingRing = null;
      }
    }

    // Phase 2: Occasional shootable slow homing plasma sphere
    if (this.phase === 2 && !this.homingOrb) {
      this.miniOrbTimer -= dt;
      if (this.miniOrbTimer <= 0) {
        this.miniOrbTimer = 6.2;
        this.homingOrb = {
          x: this.x,
          y: this.y + this.radius,
          vx: 0,
          vy: 115,
          hp: Math.round(85 * this.decaScale),
          maxHp: Math.round(85 * this.decaScale),
          radius: 15,
          life: 6.5,
          pulseTimer: 2.0,
        };
      }
    }

    // 3. Phase 3 Core Overcharge: 2.6s charge (medium spiral) -> Launch Homing Orb -> Core Exposed bonus dmg
    if (this.phase === 3 && !this.isChargingOrb && !this.homingOrb && this.coreExposedTimer <= 0) {
      this.isChargingOrb = true;
      this.overloadTimer = 2.6;
      onEvent?.({ type: 'telegraph', style: 'sniper' });
    }

    if (this.isChargingOrb) {
      this.overloadTimer -= dt;
      this.spiralTimer -= dt;
      if (this.spiralTimer <= 0) {
        this.spiralTimer = 0.24;
        const a = this.age * 3.1;
        this._fireBullet(
          onFire,
          this.x + Math.cos(a) * this.radius,
          this.y + Math.sin(a) * this.radius,
          a,
          230,
          8 * this.decaScale,
          '#f59e0b',
          4.8,
          3.4,
          'HELIX OVERCHARGE SPIRAL'
        );
      }
      if (this.overloadTimer <= 0) {
        this.isChargingOrb = false;
        this.coreExposedTimer = 2.2; // Brief core exposure bonus damage window
        this.homingOrb = {
          x: this.x,
          y: this.y + this.radius,
          vx: 0,
          vy: 135,
          hp: Math.round(130 * this.decaScale),
          maxHp: Math.round(130 * this.decaScale),
          radius: 20,
          life: 8.5,
          pulseTimer: 1.8,
        };
      }
    }

    // Update active Homing Plasma Orb (clear tracking + weaker periodic pulse aura)
    if (this.homingOrb) {
      const o = this.homingOrb;
      o.life -= dt;
      const spd = o.radius >= 18 ? 135 : 115;
      const aim = Math.atan2(playerY - o.y, playerX - o.x);
      o.vx = o.vx * 0.94 + Math.cos(aim) * spd * 0.06;
      o.vy = o.vy * 0.94 + Math.sin(aim) * spd * 0.06;
      o.x += o.vx * dt;
      o.y += o.vy * dt;

      if (o.pulseTimer !== undefined) {
        o.pulseTimer -= dt;
        if (o.pulseTimer <= 0) {
          o.pulseTimer = 1.9;
          for (let k = 0; k < 4; k++) {
            const pa = (k * Math.PI) / 2 + this.age;
            this._fireBullet(
              onFire,
              o.x,
              o.y,
              pa,
              155,
              7 * this.decaScale,
              '#f59e0b',
              4.2,
              1.9,
              'PLASMA ORB PULSE'
            );
          }
        }
      }

      if (o.life <= 0 || o.hp <= 0) {
        this.homingOrb = null;
      }
    }
  }

  // =========================================================================
  // 4. OBLIVION RAIL – THE SIEGE PLATFORM (Wave 10 Boss)
  // =========================================================================
  _updateOblivionRail(dt, playerX, playerY, width, height, onFire, onSummon, onEvent) {
    // Heavy slow horizontal drift
    this.x = width / 2 + Math.sin(this.age * 0.55) * (width * 0.30);
    this.y = this.targetY;

    // 1. Update 2 Destructible Side Turrets (faster when Phase 2 or 3)
    for (const t of this.turrets) {
      if (!t.alive) continue;
      if (t.hitFlash > 0) t.hitFlash = Math.max(0, t.hitFlash - dt);
      t.fireTimer -= dt;
      if (t.fireTimer <= 0) {
        t.fireTimer = this.phase === 3 ? 0.21 : this.phase === 2 ? 0.27 : 0.38;
        const tx = this.x + t.xOffset;
        const ty = this.y + t.yOffset;
        this._fireBullet(
          onFire,
          tx,
          ty,
          Math.PI / 2,
          370,
          8 * this.decaScale,
          '#ff385c',
          5.5,
          4.2,
          'OBLIVION TURRET VOLLEY'
        );
      }
    }

    // 2. Mortar Barrage (clear 1.6s marker -> impact burst -> Phase 2+ lingering plasma pools)
    this.mortarTimer -= dt;
    if (this.mortarTimer <= 0) {
      this.mortarTimer = this.phase === 3 ? 4.2 : 5.0;
      const count = this.phase === 3 ? 5 : this.phase === 2 ? 4 : 3;
      for (let i = 0; i < count; i++) {
        this.mortarTargets.push({
          x: Math.max(50, Math.min(width - 50, playerX + (Math.random() - 0.5) * 180)),
          y: Math.max(120, Math.min(height - 60, playerY + (Math.random() - 0.5) * 160)),
          timer: 1.6,
          maxTimer: 1.6,
          radius: 44,
        });
      }
    }

    for (let i = this.mortarTargets.length - 1; i >= 0; i--) {
      const mt = this.mortarTargets[i];
      mt.timer -= dt;
      if (mt.timer <= 0) {
        for (let k = 0; k < 6; k++) {
          const a = (k * Math.PI * 2) / 6;
          this._fireBullet(
            onFire,
            mt.x,
            mt.y,
            a,
            185,
            11 * this.decaScale,
            '#ff9f1c',
            5.8,
            2.1,
            'OBLIVION MORTAR SHELL'
          );
        }
        if (this.phase >= 2) {
          this.plasmaPools.push({
            x: mt.x,
            y: mt.y,
            radius: 36,
            life: 2.8,
            maxLife: 2.8,
          });
        }
        this.mortarTargets.splice(i, 1);
      }
    }

    // 3. Beams: Phase 1 Warning Sweep -> Phase 2+ Sweeping Charge Beam
    this.activeBeams.length = 0;
    if (this.phase === 1) {
      if (this.warningSweepTelegraph > 0) {
        this.warningSweepTelegraph -= dt;
        this.activeBeams.push({
          startX: this.warningSweepX,
          startY: this.y + 30,
          endX: this.warningSweepX,
          endY: height,
          width: 2.5,
          color: '#ffb838',
          isTelegraph: true,
        });
        if (this.warningSweepTelegraph <= 0) {
          // Brief precision rail blast along warned lane
          this._fireBullet(
            onFire,
            this.warningSweepX,
            this.y + 30,
            Math.PI / 2,
            660,
            14 * this.decaScale,
            '#ff385c',
            9.0,
            2.2,
            'OBLIVION WARNING RAIL'
          );
          this.warningSweepTimer = 4.4;
        }
      } else {
        this.warningSweepTimer -= dt;
        if (this.warningSweepTimer <= 0) {
          this.warningSweepX = playerX;
          this.warningSweepTelegraph = 0.8;
          onEvent?.({ type: 'telegraph', style: 'sniper' });
        }
      }
    } else {
      this.beamCooldown -= dt;
      if (!this.chargeBeam && this.beamCooldown <= 0) {
        this.chargeBeam = {
          state: 'charging',
          timer: this.phase === 3 ? 1.25 : 1.8,
          x: this.x,
          targetX: playerX,
          sweepDir: playerX > this.x ? 1 : -1,
          width: 46,
        };
        onEvent?.({ type: 'telegraph', style: 'sniper' });
      }

      if (this.chargeBeam) {
        const b = this.chargeBeam;
        b.timer -= dt;
        if (b.state === 'charging') {
          this.activeBeams.push({
            startX: b.targetX,
            startY: this.y + 30,
            endX: b.targetX,
            endY: height,
            width: 2.8,
            color: '#ff385c',
            isTelegraph: true,
          });
          if (b.timer <= 0) {
            b.state = 'firing';
            b.timer = this.phase === 3 ? 1.65 : 2.4;
            b.x = b.targetX;
            onEvent?.({ type: 'laser_beam' });
          }
        } else if (b.state === 'firing') {
          const sweepSpd = this.phase === 3 ? 165 : 115;
          b.x += b.sweepDir * sweepSpd * dt;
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
            this.beamCooldown = this.phase === 3 ? 3.4 : 5.8;
          }
        }
      }
    }

    // 4. Phase 3 Emergency Protocol: Reactor Vent radial bursts with 0.6s telegraph
    if (this.emergencyProtocol) {
      this.emergencyTimer -= dt;
      if (this.reactorVentTelegraph > 0) {
        this.reactorVentTelegraph -= dt;
        if (this.reactorVentTelegraph <= 0) {
          for (let k = 0; k < 12; k++) {
            const a = (k * Math.PI * 2) / 12 + (this.emergencyCycle * 0.26);
            this._fireBullet(
              onFire,
              this.x,
              this.y,
              a,
              245,
              10 * this.decaScale,
              '#ff0055',
              5.5,
              3.5,
              'REACTOR CORE VENT'
            );
          }
          this.emergencyCycle += 1;
          this.reactorVentTimer = 3.2;
        }
      } else {
        this.reactorVentTimer -= dt;
        if (this.reactorVentTimer <= 0) {
          this.reactorVentTelegraph = 0.75;
          onEvent?.({ type: 'telegraph', style: 'charger' });
        }
      }
    }
  }

  // =========================================================================
  // 5. AEGIS DREADNOUGHT (Standard Scaling Titan)
  // =========================================================================
  _updateDreadnought(dt, playerX, playerY, width, height, onFire, onSummon, onEvent) {
    const dropletDmg = 12 * this.decaScale;
    const bulletSpeed = 230 + this.tier * 22;

    // Stop moving during Final Overload; hover smoothly otherwise
    if (!this.isOverloading) {
      this.hoverPhase += dt * 1.35;
      this.x = width / 2 + Math.sin(this.hoverPhase * 0.75) * (width * 0.30);
      this.y = this.targetY + Math.cos(this.hoverPhase * 1.5) * 14;
    }

    // Orbit shield nodes
    if (this.phase === 1 && this.activeShieldCount > 0) {
      this.shieldOrbitAngle += 1.35 * dt;
      for (let i = 0; i < this.shieldNodes.length; i++) {
        const node = this.shieldNodes[i];
        if (!node.alive) continue;
        const a = this.shieldOrbitAngle + (i * Math.PI * 2) / this.shieldNodes.length;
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
      this.crossBeamAngle += (this.isOverloading ? 1.05 : 0.80) * dt;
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
          this._fireBullet(
            onFire,
            this.x + Math.cos(a) * this.radius,
            this.y + Math.sin(a) * this.radius,
            a,
            bulletSpeed,
            dropletDmg,
            '#ffffff',
            6.5,
            4.2,
            'AEGIS FAN VOLLEY'
          );
        }
      }
    } else if (this.phase === 2) {
      // Aimed spreads replace downward fans
      this.burstTimer -= dt;
      if (this.burstTimer <= 0) {
        this.burstTimer = 1.4;
        const aimAngle = Math.atan2(playerY - this.y, playerX - this.x);
        for (let k = -3; k <= 3; k++) {
          const a = aimAngle + k * 0.13;
          this._fireBullet(
            onFire,
            this.x + Math.cos(a) * (this.radius + 8),
            this.y + Math.sin(a) * (this.radius + 8),
            a,
            bulletSpeed * 1.15,
            dropletDmg,
            '#ffffff',
            6.5,
            4.0,
            'AEGIS AIMED SPREAD'
          );
        }
      }

      // Occasional bullet walls from the sides with 0.7s edge telegraph
      this.wallTimer -= dt;
      if (this.wallTimer <= 0) {
        this.wallTimer = 4.6;
        const fromLeft = Math.random() < 0.5;
        const rows = 6;
        this.wallTelegraphs.push({
          fromLeft,
          width,
          startY: Math.max(180, height * 0.34),
          stepY: Math.min(72, (height * 0.52) / rows),
          rows,
          gapRow: 1 + Math.floor(Math.random() * (rows - 2)),
          timer: 0.7,
          maxTimer: 0.7,
        });
        onEvent?.({ type: 'telegraph', style: 'charger' });
      }
    } else {
      // Phase 3: Multi-arm Spiral + Telegraphed Expanding Energy Rings + Final Overload
      if (this.isOverloading) {
        this.overloadTimer -= dt;
        if (this.overloadTimer <= 0) {
          this.isOverloading = false;
          this.overloadCompleted = true;
          this.staggerTimer = 1.5; // Post-overload stagger recovery window
          return;
        }
      }

      this.spiralTimer -= dt;
      if (this.spiralTimer <= 0) {
        this.spiralTimer = this.isOverloading ? 0.095 : 0.125;
        this.spiralAngle += 0.28;
        const arms = Math.min(8, (this.isOverloading ? 6 : 5) + this.decaTier);
        for (let i = 0; i < arms; i++) {
          const a1 = this.spiralAngle + (i * Math.PI * 2) / arms;
          this._fireBullet(
            onFire,
            this.x + Math.cos(a1) * this.radius,
            this.y + Math.sin(a1) * this.radius,
            a1,
            bulletSpeed,
            dropletDmg,
            this.isOverloading ? '#ff385c' : '#ffffff',
            6.5,
            4.5,
            'AEGIS SPIRAL STORM'
          );
        }
      }

      // Periodic Expanding Ring (must Phase Dash through!)
      if (this.ringTelegraphTimer > 0) {
        this.ringTelegraphTimer -= dt;
        if (this.ringTelegraphTimer <= 0) {
          this.expandingRing = {
            x: this.x,
            y: this.y,
            radius: 24,
            maxRadius: Math.max(width, height) * 0.85,
            active: true,
          };
          this.ringTimer = this.isOverloading ? 2.8 : 5.2;
        }
      } else if (!this.expandingRing) {
        this.ringTimer -= dt;
        if (this.ringTimer <= 0) {
          this.ringTelegraphTimer = 0.75;
          onEvent?.({ type: 'telegraph', style: 'charger' });
        }
      }

      if (this.expandingRing) {
        this.expandingRing.radius += 270 * dt;
        if (this.expandingRing.radius >= this.expandingRing.maxRadius) {
          this.expandingRing = null;
        }
      }
    }
  }
}
