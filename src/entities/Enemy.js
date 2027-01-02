import { getWaveTuning } from '../engine/WaveManager.js';
import { WarpEmergence } from '../engine/AetherImmersion.js';

export const ELITE_AFFIXES = ['SHIELDED', 'VOLATILE', 'SPLITTER', 'HASTE'];
export const ELITE_AFFIX_COLORS = {
  SHIELDED: '#38f2ff',
  VOLATILE: '#fb923c',
  SPLITTER: '#c084fc',
  HASTE: '#42ff9e',
};

/**
 * Enemy archetypes:
 * 1. Scout: Agile flanker with light aimed plasma shots
 * 2. Swarmer: Fast sine-wave formation drone
 * 3. Charger: Locks onto player, telegraphs laser sight, then dashes
 * 4. Orbiter: Circles player at medium distance and fires aimed/spiral plasma bolts
 * 5. Heavy: Armored cruiser with tracking shots, danger zones & support rings
 * 6. Splitter: Crystalline twin-pod ship that splits into 2 mini-swarmers on death
 * 7. Sniper: Long-range marksman that telegraphs with laser line before firing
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
    const variantPresets = {
      'elite-drone': { base: 'scout', title: 'ELITE DRONE' },
      elite_drone: { base: 'scout', title: 'ELITE DRONE' },
      'elite-viper': { base: 'charger', title: 'ELITE VIPER' },
      elite_viper: { base: 'charger', title: 'ELITE VIPER' },
      'elite-destroyer': { base: 'heavy', title: 'ELITE DESTROYER' },
      elite_destroyer: { base: 'heavy', title: 'ELITE DESTROYER' },
    };
    const presetVariant = variantPresets[type] || null;
    if (presetVariant) {
      opts = { ...opts, isElite: true, eliteTitle: opts.eliteTitle || presetVariant.title };
      type = presetVariant.base;
    }

    const aliasMap = {
      drone: 'scout',
      viper: 'charger',
      juggernaut: 'heavy',
      destroyer: 'heavy',
      phantom: 'sniper',
      swarm: 'swarmer',
      swarm_drone: 'swarmer',
      nemesis: 'artillery',
      shield_carrier: 'shielded',
      mirror_phantom: 'mirror_drone',
      phase_rider: 'phase_enemy',
    };
    const origRole = type;
    type = aliasMap[type] || type;
    this.roleName = presetVariant ? (origRole) : origRole;
    this.type = type;
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.angle = 0;
    this.hitFlash = 0;
    this.hitFlashColor = '#ffffff';
    this.hitstopTimer = 0;
    this._hitstopLockout = 0;
    this._wasShielded = false;
    this.age = 0;
    this.preFireWarn = false;
    this.opts = opts;
    this.flankSide = opts.flankSide === -1 ? -1 : opts.flankSide === 1 ? 1 : (Math.random() < 0.5 ? 1 : -1);
    this.warp = new WarpEmergence(0.45);

    const tuning = opts.tuning || getWaveTuning(wave, opts.comboPeak || 0, opts.scoreThisWave || 0, opts.difficulty ?? null);
    this.tuning = tuning;
    const baseHP = tuning.enemyHP;   // 18 * D^1.1
    const baseDMG = tuning.enemyDMG; // 8 * D^0.9
    const spdMult = tuning.speedMult; // 1.0 + 0.07 * w^0.9
    const projMult = tuning.projSpeedScale; // (2.8 + 0.18 * w) / 2.8
    this.projectilesPerAttack = tuning.projectilesPerAttack;
    this.complexPatternChance = tuning.complexPatternChance;
    this.homingStrength = tuning.homingStrength;
    this.homingTurnRate = 1.2 + tuning.homingStrength * 2.8;

    if (type === 'scout') {
      this.radius = 13;
      this.maxHp = Math.round(baseHP * 0.78);
      this.hp = this.maxHp;
      this.score = 20;
      this.contactDamage = Math.round(baseDMG * 1.1);
      this.boltDamage = Math.round(baseDMG * 0.9);
      this.color = '#42ff9e';
      this.speed = Math.min(220, Math.round(114 * spdMult));
      this.fireTimer = 1.6 + Math.random() * 1.0;
      this.boltSpeed = Math.min(340, Math.round(165 * projMult));
    } else if (type === 'swarmer') {
      this.radius = opts.isChild ? 10 : 13;
      this.maxHp = opts.isChild ? Math.round(baseHP * 0.45) : Math.round(baseHP * 0.68);
      this.hp = this.maxHp;
      this.score = opts.isChild ? 50 : 80;
      this.contactDamage = Math.round(baseDMG * (opts.isChild ? 0.85 : 1.05));
      this.boltDamage = Math.round(baseDMG * 0.9);
      this.color = opts.isChild ? '#ec4899' : '#ff4fd8';
      this.speed = Math.min(310, Math.round(145 * spdMult));
      this.wavePhase = opts.phase ?? Math.random() * Math.PI * 2;
      this.waveFreq = Math.min(5.2, 3.8 + wave * 0.2);
      this.waveAmp = Math.min(110, 50 + wave * 8);
      this.fireTimer = 1.2 + Math.random() * 0.8;
      this.boltSpeed = Math.min(340, Math.round(180 * projMult));
    } else if (type === 'charger') {
      this.radius = 17;
      this.maxHp = Math.round(baseHP * 1.25);
      this.hp = this.maxHp;
      this.score = 150;
      this.contactDamage = Math.round(baseDMG * 2.0);
      this.color = '#ff385c';
      this.speed = Math.min(275, Math.round(135 * spdMult));
      this.state = 'approach';
      this.stateTimer = 0.7 + Math.random() * 0.6;
      this.chargeAngle = 0;
      this.telegraphDuration = 0.8;
      this.chargeCount = 0;
    } else if (type === 'heavy') {
      this.radius = 23;
      this.maxHp = Math.round(baseHP * 2.0);
      this.hp = this.maxHp;
      this.score = 400;
      this.contactDamage = Math.round(baseDMG * 1.6);
      this.boltDamage = Math.round(baseDMG * 1.75);
      this.color = '#c084fc';
      this.speed = Math.min(175, Math.round(86 * spdMult));
      this.fireCooldown = Math.max(1.45, 2.4 - wave * 0.06);
      this.fireTimer = 1.1 + Math.random() * 0.5;
      this.ringTimer = 3.4;
      this.boltSpeed = Math.min(390, Math.round(205 * projMult));
    } else if (type === 'splitter') {
      this.radius = 18;
      this.maxHp = Math.round(baseHP * 1.35);
      this.hp = this.maxHp;
      this.score = 120;
      this.contactDamage = Math.round(baseDMG * 1.35);
      this.boltDamage = Math.round(baseDMG * 1.05);
      this.color = '#a855f7';
      this.speed = Math.min(220, Math.round(112 * spdMult));
      this.splitCount = 2;
      this.fireTimer = 1.4 + Math.random() * 0.8;
      this.boltSpeed = Math.min(340, Math.round(175 * projMult));
    } else if (type === 'sniper') {
      this.radius = 19;
      this.maxHp = Math.round(baseHP * 1.55);
      this.hp = this.maxHp;
      this.score = 300;
      this.contactDamage = Math.round(baseDMG * 1.5);
      this.boltDamage = Math.round(baseDMG * 2.1);
      this.color = '#ef4444';
      this.speed = Math.min(165, Math.round(82 * spdMult));
      this.preferredDist = 340 + Math.random() * 70;
      this.state = 'approach';
      this.stateTimer = 1.0 + Math.random() * 0.6;
      this.telegraphDuration = 1.0;
      this.aimAngle = 0;
      this.boltSpeed = Math.min(920, Math.round(680 * projMult));
    } else if (type === 'asteroid') {
      this.radius = opts.radius || (24 + Math.round(Math.random() * 8));
      this.maxHp = Math.round(45 + baseHP * 0.9);
      this.hp = this.maxHp;
      this.score = 40;
      this.contactDamage = Math.round(baseDMG * 1.7);
      this.color = '#94a3b8';
      this.speed = 35 + Math.random() * 30;
      this.rotSpeed = (Math.random() - 0.5) * 1.5;
      const moveAngle = Math.random() * Math.PI * 2;
      this.vx = Math.cos(moveAngle) * this.speed;
      this.vy = Math.sin(moveAngle) * this.speed;
      this.facets = [];
      const numFacets = 8;
      for (let i = 0; i < numFacets; i++) {
        const a = (i / numFacets) * Math.PI * 2;
        const r = this.radius * (0.75 + Math.random() * 0.45);
        this.facets.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
      }
    } else if (type === 'shielded') {
      this.radius = 21;
      this.maxHp = Math.round(baseHP * 1.45);
      this.hp = this.maxHp;
      this.shieldHp = Math.round(baseHP * 1.65);
      this.shieldMaxHp = this.shieldHp;
      this.score = 360;
      this.contactDamage = Math.round(baseDMG * 1.5);
      this.boltDamage = Math.round(baseDMG * 1.45);
      this.color = '#38bdf8';
      this.speed = Math.min(185, Math.round(92 * spdMult));
      this.fireCooldown = Math.max(1.5, 2.4 - wave * 0.05);
      this.fireTimer = 1.0 + Math.random() * 0.6;
      this.boltSpeed = Math.min(390, Math.round(205 * projMult));
    } else if (type === 'artillery') {
      this.radius = 22;
      this.maxHp = Math.round(baseHP * 1.55);
      this.hp = this.maxHp;
      this.score = 320;
      this.contactDamage = Math.round(baseDMG * 1.5);
      this.boltDamage = Math.round(baseDMG * 1.3);
      this.color = '#38bdf8';
      this.speed = Math.min(160, Math.round(78 * spdMult));
      this.preferredDist = 280;
      this.fireTimer = 1.5 + Math.random() * 0.7;
      this.fireCooldown = Math.max(1.9, 3.1 - wave * 0.08);
      this.boltSpeed = Math.min(330, Math.round(165 * projMult));
      this.ringRot = 0;
    } else if (type === 'carrier' || type === 'mine' || type === 'mine_layer') {
      this.radius = type === 'mine_layer' ? 20 : 18;
      this.maxHp = Math.round(baseHP * (type === 'mine_layer' ? 1.3 : 1.15));
      this.hp = this.maxHp;
      this.score = type === 'mine_layer' ? 250 : 200;
      this.contactDamage = Math.round(baseDMG * 2.1);
      this.color = '#f59e0b';
      this.speed = Math.min(155, Math.round(68 * spdMult));
      this.detonatesOnDeath = type === 'carrier' || type === 'mine' || origRole === 'mine';
      this.explosionRadius = 160;
      this.explosionDamage = Math.round(baseHP * 2.0);
      this.pulsePhase = Math.random() * Math.PI * 2;
      this.actionTimer = 2.6 + Math.random() * 0.8;
    } else if (type === 'bomber') {
      this.radius = 20;
      this.maxHp = Math.round(baseHP * 1.4);
      this.hp = this.maxHp;
      this.score = 280;
      this.contactDamage = Math.round(baseDMG * 1.5);
      this.boltDamage = Math.round(baseDMG * 1.6);
      this.color = '#fb7185';
      this.speed = Math.min(190, Math.round(98 * spdMult));
      this.fireTimer = 2.2 + Math.random() * 0.6;
      this.fireCooldown = Math.max(2.1, 3.2 - wave * 0.05);
    } else if (type === 'commander') {
      this.radius = 21;
      this.maxHp = Math.round(baseHP * 1.75);
      this.hp = this.maxHp;
      this.score = 380;
      this.contactDamage = Math.round(baseDMG * 1.4);
      this.boltDamage = Math.round(baseDMG * 1.25);
      this.color = '#fde047';
      this.speed = Math.min(165, Math.round(85 * spdMult));
      this.buffRadius = 175;
      this.fireTimer = 1.6 + Math.random() * 0.5;
      this.fireCooldown = 2.1;
      this.boltSpeed = Math.min(360, Math.round(185 * projMult));
    } else if (type === 'phase_enemy') {
      this.radius = 17;
      this.maxHp = Math.round(baseHP * 1.35);
      this.hp = this.maxHp;
      this.score = 310;
      this.contactDamage = Math.round(baseDMG * 1.4);
      this.boltDamage = Math.round(baseDMG * 1.25);
      this.color = '#a78bfa';
      this.speed = Math.min(240, Math.round(118 * spdMult));
      this.isPhased = false;
      this.phaseCycleTimer = 2.2;
      this.fireTimer = 1.3;
      this.boltSpeed = Math.min(370, Math.round(195 * projMult));
    } else if (type === 'mirror_drone') {
      this.radius = 15;
      this.maxHp = Math.round(baseHP * 1.15);
      this.hp = this.maxHp;
      this.score = 260;
      this.contactDamage = Math.round(baseDMG * 1.2);
      this.boltDamage = Math.round(baseDMG * 1.0);
      this.color = '#67e8f9';
      this.speed = Math.min(245, Math.round(125 * spdMult));
      this.decoyOffsets = [{ dx: -36, dy: 14 }, { dx: 36, dy: 14 }];
      this.fireTimer = 1.5;
      this.boltSpeed = Math.min(350, Math.round(185 * projMult));
    } else if (type === 'repair_drone') {
      this.radius = 15;
      this.maxHp = Math.round(baseHP * 1.15);
      this.hp = this.maxHp;
      this.score = 250;
      this.contactDamage = Math.round(baseDMG * 1.1);
      this.color = '#34d399';
      this.speed = Math.min(200, Math.round(104 * spdMult));
      this.actionTimer = 1.4;
      this.healRadius = 190;
    } else if (type === 'burner') {
      this.radius = 18;
      this.maxHp = Math.round(baseHP * 1.3);
      this.hp = this.maxHp;
      this.score = 290;
      this.contactDamage = Math.round(baseDMG * 1.6);
      this.boltDamage = Math.round(baseDMG * 1.35);
      this.color = '#fb923c';
      this.speed = Math.min(220, Math.round(115 * spdMult));
      this.actionTimer = 1.9;
    } else if (type === 'pulse_beacon') {
      this.radius = 19;
      this.maxHp = Math.round(baseHP * 1.45);
      this.hp = this.maxHp;
      this.score = 310;
      this.contactDamage = Math.round(baseDMG * 1.4);
      this.boltDamage = Math.round(baseDMG * 1.2);
      this.color = '#22d3ee';
      this.speed = Math.min(115, Math.round(58 * spdMult));
      this.fireCooldown = 2.4;
      this.fireTimer = 1.6 + Math.random() * 0.5;
      this.boltSpeed = Math.min(310, Math.round(158 * projMult));
      this.ringRot = 0;
    } else if (type === 'gravity_anchor') {
      this.radius = 21;
      this.maxHp = Math.round(baseHP * 1.65);
      this.hp = this.maxHp;
      this.score = 360;
      this.contactDamage = Math.round(baseDMG * 1.55);
      this.boltDamage = Math.round(baseDMG * 1.3);
      this.color = '#a855f7';
      this.speed = Math.min(125, Math.round(64 * spdMult));
      this.gravityPullRadius = 220;
      this.gravityPullForce = 34;
      this.fireCooldown = 2.8;
      this.fireTimer = 1.8 + Math.random() * 0.5;
      this.boltSpeed = Math.min(260, Math.round(142 * projMult));
    } else if (type === 'rail_battery') {
      this.radius = 20;
      this.maxHp = Math.round(baseHP * 1.5);
      this.hp = this.maxHp;
      this.score = 350;
      this.contactDamage = Math.round(baseDMG * 1.55);
      this.boltDamage = Math.round(baseDMG * 1.85);
      this.color = '#f43f5e';
      this.speed = Math.min(140, Math.round(70 * spdMult));
      this.preferredDist = 310;
      this.state = 'approach';
      this.stateTimer = 1.1 + Math.random() * 0.4;
      this.telegraphDuration = 0.85;
      this.aimAngle = 0;
      this.railShotStep = 0;
      this.boltSpeed = Math.min(820, Math.round(620 * projMult));
    } else if (type === 'swarm_queen') {
      this.radius = 22;
      this.maxHp = Math.round(baseHP * 1.75);
      this.hp = this.maxHp;
      this.score = 410;
      this.contactDamage = Math.round(baseDMG * 1.5);
      this.boltDamage = Math.round(baseDMG * 1.25);
      this.color = '#ec4899';
      this.speed = Math.min(145, Math.round(74 * spdMult));
      this.actionTimer = 3.2;
      this.fireCooldown = 2.5;
      this.fireTimer = 1.8 + Math.random() * 0.5;
      this.boltSpeed = Math.min(310, Math.round(162 * projMult));
      this.ringRot = 0;
    } else if (type === 'fractal_mite') {
      this.radius = 12;
      this.maxHp = Math.round(baseHP * 0.65);
      this.hp = this.maxHp;
      this.score = 135;
      this.contactDamage = Math.round(baseDMG * 1.15);
      this.boltDamage = Math.round(baseDMG * 0.95);
      this.color = '#34d399';
      this.speed = Math.min(285, Math.round(152 * spdMult));
      this.detonatesMicroArcs = 3;
      this.boltSpeed = Math.min(310, Math.round(165 * projMult));
    } else if (type === 'solar_flare') {
      this.radius = 18;
      this.maxHp = Math.round(baseHP * 1.45);
      this.hp = this.maxHp;
      this.score = 340;
      this.contactDamage = Math.round(baseDMG * 1.55);
      this.boltDamage = Math.round(baseDMG * 1.35);
      this.color = '#fb923c';
      this.speed = Math.min(235, Math.round(122 * spdMult));
      this.actionTimer = 1.55;
      this.fireCooldown = 2.3;
      this.fireTimer = 1.6;
      this.boltSpeed = Math.min(330, Math.round(175 * projMult));
    } else if (type === 'aegis_pair') {
      this.radius = 19;
      this.maxHp = Math.round(baseHP * 1.5);
      this.hp = this.maxHp;
      this.shieldHp = Math.round(baseHP * 0.95);
      this.shieldMaxHp = this.shieldHp;
      this.score = 365;
      this.contactDamage = Math.round(baseDMG * 1.45);
      this.boltDamage = Math.round(baseDMG * 1.3);
      this.color = '#60a5fa';
      this.speed = Math.min(185, Math.round(92 * spdMult));
      this.fireCooldown = 2.1;
      this.fireTimer = 1.4 + Math.random() * 0.5;
      this.boltSpeed = Math.min(350, Math.round(190 * projMult));
    } else {
      // Orbiters
      this.radius = 16;
      this.maxHp = Math.round(baseHP * 1.0);
      this.hp = this.maxHp;
      this.score = 300;
      this.contactDamage = Math.round(baseDMG * 1.25);
      this.boltDamage = Math.round(baseDMG * 1.0);
      this.color = '#ffb838';
      this.speed = Math.min(250, Math.round(135 * spdMult));
      this.orbitRadius = 215 + Math.random() * 55;
      this.orbitDir = Math.random() < 0.5 ? 1 : -1;
      this.fireCooldown = Math.max(1.1, 2.1 - wave * 0.07);
      this.fireTimer = 1.0 + Math.random() * 0.7;
      this.ringTimer = 3.0;
      this.boltSpeed = Math.min(340, Math.round(178 * projMult));
    }

    // Per-wave evolution tier: every new wave visibly ranks up and hits harder
    const safeWave = Math.max(1, Number(wave) || 1);
    const waveAccentPalette = [
      '#38f2ff', '#4ade80', '#facc15', '#fb923c', '#f472b6',
      '#a855f7', '#22d3ee', '#ef4444', '#fde047', '#ffffff',
    ];
    this.wave = safeWave;
    this.waveTier = safeWave;
    this.waveAccent = waveAccentPalette[(safeWave - 1) % waveAccentPalette.length];
    if (safeWave > 1 && type !== 'asteroid') {
      const hpStep = 1 + Math.min(0.45, (safeWave - 1) * 0.025);
      const spdStep = 1 + Math.min(0.18, (safeWave - 1) * 0.012);
      const cdStep = 1 - Math.min(0.22, (safeWave - 1) * 0.014);
      this.maxHp = Math.max(this.maxHp + 1, Math.round(this.maxHp * hpStep));
      this.hp = this.maxHp;
      this.speed = Math.round(this.speed * spdStep);
      this.contactDamage = Math.round((this.contactDamage || 10) * (1 + Math.min(0.32, (safeWave - 1) * 0.02)));
      if (this.boltDamage) {
        this.boltDamage = Math.round(this.boltDamage * (1 + Math.min(0.32, (safeWave - 1) * 0.02)));
      }
      if (this.fireCooldown) {
        this.fireCooldown = Math.max(0.72, this.fireCooldown * cdStep);
      }
    }

    // Elite Modifier: 2.25x HP, +25% damage, 2x score, + combat role/attack upgrades
    this.isElite = Boolean(opts.isElite);
    if (this.isElite) {
      this.maxHp = Math.round(this.maxHp * 2.25);
      this.hp = this.maxHp;
      this.contactDamage = Math.min(48, Math.round((this.contactDamage || 15) * 1.25));
      if (this.boltDamage) this.boltDamage = Math.min(34, Math.round(this.boltDamage * 1.25));
      this.score = Math.round(this.score * 2.0);
      this.radius = Math.round(this.radius * 1.35);
      this.speed = Math.round(this.speed * 1.15);
      this.eliteTitle = opts.eliteTitle || 'ELITE VANGUARD';
      const defaultAffix = (() => {
        const seed = (wave || 1) + Math.round(Math.abs(x || 0) + Math.abs(y || 0)) + (this.type ? this.type.charCodeAt(0) : 0);
        let picked = ELITE_AFFIXES[Math.abs(seed) % ELITE_AFFIXES.length];
        if (this.type === 'splitter' && picked === 'SPLITTER') picked = 'VOLATILE';
        return picked;
      })();
      this.eliteAffix = opts.eliteAffix && ELITE_AFFIXES.includes(opts.eliteAffix) ? opts.eliteAffix : defaultAffix;
      if (this.type === 'heavy' || this.eliteAffix === 'SHIELDED') {
        this.shieldMaxHp = Math.max(this.shieldMaxHp || 0, Math.round(this.maxHp * 0.45));
        this.shieldHp = this.shieldMaxHp;
      }
      if (this.type === 'charger') {
        this.dashStagesLeft = 1;
      }
      if (this.eliteAffix === 'HASTE') {
        this.speed = Math.round(this.speed * 1.18);
      } else if (this.eliteAffix === 'VOLATILE') {
        this.detonatesOnDeath = true;
        this.explosionRadius = Math.max(this.explosionRadius || 0, 145);
        this.explosionDamage = Math.max(this.explosionDamage || 0, 52);
      }
    }
  }

  takeDamage(amount, hitAngle = null) {
    if (this.type === 'phase_enemy' && this.isPhased) {
      return { killed: false, shieldDeflected: true, shieldBroke: false };
    }
    // If shielded (or SHIELDED Elite affix) and energy barrier is active, check if hit is in frontal arc
    if ((this.type === 'shielded' || (this.type === 'heavy' && this.isElite) || (this.isElite && this.eliteAffix === 'SHIELDED')) && this.shieldHp > 0 && hitAngle !== null && Number.isFinite(hitAngle) && Number.isFinite(this.angle)) {
      const angleDiff = Math.abs(Math.atan2(Math.sin(hitAngle - this.angle), Math.cos(hitAngle - this.angle)));
      // Frontal shield covers ~150 degrees (0.82 rad from nose)
      if (angleDiff > Math.PI * 0.45) {
        // Frontal hit: energy barrier absorbs damage
        this._wasShielded = true;
        this.shieldHp -= amount;
        this.hitFlash = 0.08;
        this.hitFlashColor = this.shieldHp <= 0 ? '#ffffff' : '#00d4ff';
        return { killed: false, shieldDeflected: true, shieldBroke: this.shieldHp <= 0 };
      }
    }

    this.hp -= amount;
    this.hitFlash = 0.09;
    this.hitFlashColor = '#ff6b4a';
    return { killed: this.hp <= 0, shieldDeflected: false, shieldBroke: false };
  }

  /**
   * Initializes adaptive behavior FSM state & live difficultyParams overrides cleanly once.
   */
  _ensureBehaviorInit() {
    if (this._fsmInitialized) return;
    this._fsmInitialized = true;

    const dp = this.opts?.difficultyParams || null;
    this.difficultyParams = dp;
    if (dp && !this._diffParamsApplied) {
      this._diffParamsApplied = true;
      if (dp.hpMult && dp.hpMult !== 1) {
        const scaledHp = Math.max(1, Math.round(this.hp * (0.7 + 0.3 * dp.hpMult)));
        this.hp = scaledHp;
        this.maxHp = Math.max(this.maxHp || scaledHp, scaledHp);
      }
      if (dp.speedMult) {
        this.speed = this.speed * dp.speedMult;
      }
      if (dp.projectileSpeed && this.boltSpeed) {
        this.boltSpeed = Math.round((this.boltSpeed + dp.projectileSpeed * 0.2) * 0.9);
      }
      if (dp.attackCooldownMult && this.fireCooldown) {
        this.fireCooldown = Math.max(0.55, this.fireCooldown * dp.attackCooldownMult);
      }
    }

    const defaultBehavior =
      this.type === 'scout'
        ? 'strafe_and_dive'
        : this.type === 'swarmer'
          ? 'cloud_encircle'
          : (this.type === 'heavy' || this.type === 'shielded' || this.type === 'orbiter' || this.type === 'sniper' || this.type === 'artillery')
            ? 'keep_distance'
            : null;
    this.behavior = this.opts?.behavior || this.behavior || defaultBehavior;
    this.attack = this.opts?.attack || this.attack || 'single';
    this.params = { ...(this.opts?.params || {}), ...(this.params || {}) };
    if (this.params.speedScale && this.params.speedScale !== 1 && !this._cardSpeedApplied) {
      this._cardSpeedApplied = true;
      this.speed *= this.params.speedScale;
    }

    this.isTelegraphing = Boolean(this.isTelegraphing);
    this.telegraphType = this.telegraphType || null;
    this.telegraphTimer = this.telegraphTimer || 0;
    this.telegraphDuration = this.telegraphDuration || (dp?.telegraphTime || 0.36);
    this.glowColor = this.glowColor || null;
    this.scalePulse = this.scalePulse || 1;

    if (!this.state) {
      if (this.behavior === 'strafe_and_dive') {
        this.state = 'enter';
        this.stateTimer = 0.55;
        this._strafeDir = this.flankSide || (Math.random() < 0.5 ? -1 : 1);
      } else if (this.behavior === 'cloud_encircle') {
        this.state = 'drift';
        this.stateTimer = 0.95;
      } else if (this.behavior === 'keep_distance') {
        this.state = 'approach';
        this.stateTimer = 1.1;
      }
    }
  }

  /**
   * Explicit state transition helper for readable enemy FSMs.
   * @param {string} newState
   * @param {number} [duration]
   */
  changeState(newState, duration = 0) {
    this.state = newState;
    this.stateTimer = Math.max(0, Number(duration) || 0);
    if (!String(newState).includes('telegraph')) {
      this.isTelegraphing = false;
      this.telegraphTimer = 0;
      this.telegraphType = null;
      this.glowColor = null;
      this.scalePulse = 1;
    }
  }

  /**
   * Shared multi-purpose enemy telegraph helper ('dive' | 'burst' | 'beam' | 'ring').
   */
  startTelegraph(type = 'dive', duration = 0.36, onTelegraph = null) {
    const dur = Math.max(0.16, Number(duration) || 0.36);
    this.isTelegraphing = true;
    this.telegraphType = type;
    this.telegraphDuration = dur;
    this.telegraphTimer = dur;
    this.glowColor =
      type === 'beam'
        ? '#ef4444'
        : type === 'ring'
          ? '#38bdf8'
          : type === 'burst'
            ? '#fbbf24'
            : '#ff385c';
    this.scalePulse = 1.18;
    onTelegraph?.(this);
  }

  /**
   * @param {number} dt
   * @param {number} playerX
   * @param {number} playerY
   * @param {number} width
   * @param {number} height
   * @param {(projOpts: object) => void} onFire
   * @param {(enemy: Enemy) => void} [onTelegraph]
   */
  /**
   * Apply per-entity hitstop capped at 120ms with brief anti-lockout cooldown so
   * continuous rapid fire cannot indefinitely freeze an enemy.
   */
  applyHitstop(durationSec = 0.05) {
    if ((this._hitstopLockout || 0) > 0) return;
    const clamped = Math.max(0, Math.min(0.12, Number(durationSec) || 0));
    this.hitstopTimer = Math.min(0.12, Math.max(this.hitstopTimer || 0, clamped));
  }

  update(dt, playerX, playerY, width, height, onFire, onTelegraph) {
    this._ensureBehaviorInit();
    if ((this.cryoTimer || 0) > 0) {
      this.cryoTimer = Math.max(0, this.cryoTimer - dt);
      dt *= 0.42;
    }
    this.age += dt;
    this.warp?.update(dt);
    if (this.hitFlash > 0) this.hitFlash = Math.max(0, this.hitFlash - dt);
    if ((this._hitstopLockout || 0) > 0) {
      this._hitstopLockout = Math.max(0, this._hitstopLockout - dt);
    }
    if ((this.hitstopTimer || 0) > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      if (this.hitstopTimer === 0) {
        this._hitstopLockout = 0.16;
      }
      return;
    }
    if (this.telegraphTimer > 0) {
      this.telegraphTimer = Math.max(0, this.telegraphTimer - dt);
      const prog = this.telegraphDuration > 0 ? 1 - this.telegraphTimer / this.telegraphDuration : 1;
      this.scalePulse = 1 + 0.22 * prog;
      if (this.telegraphTimer <= 0 && !String(this.state || '').includes('telegraph')) {
        this.isTelegraphing = false;
        this.telegraphType = null;
        this.glowColor = null;
        this.scalePulse = 1;
      }
    }

    // Record delayed player position snapshot (~0.5s memory trail) for Wave 8+ memory danmaku patterns
    this._memSampleTimer = (this._memSampleTimer || 0) - dt;
    if (this._memSampleTimer <= 0) {
      this._memSampleTimer = 0.25;
      this._memPos = this._memPrevPos || { x: playerX, y: playerY };
      this._memPrevPos = { x: playerX, y: playerY };
    }

    const dx = playerX - this.x;
    const dy = playerY - this.y;
    const dist = Math.max(0.001, Math.hypot(dx, dy));
    const dirX = dx / dist;
    const dirY = dy / dist;

    if (this.opts?.passiveBonus) {
      // Zero-risk Challenging Stage ribbon sweep: graceful figure-8 flight, never fires.
      const dirSign = this.opts.dirSign || 1;
      const spd = (this.speed || 155) * 1.15;
      this.vx = dirSign * spd;
      const baseY = this.opts.baseY ?? Math.min(height * 0.34, 180);
      const phase = this.opts.ribbonPhase || 0;
      const nextY = baseY + Math.sin(this.age * 3.1 + phase) * 44;
      this.vy = (nextY - this.y) / Math.max(0.016, dt);
      this.x += this.vx * dt;
      this.y = nextY;
      if (this.x < 28) this.opts.dirSign = 1;
      else if (this.x > width - 28) this.opts.dirSign = -1;
      this.angle = Math.atan2(this.vy, this.vx);
      this.preFireWarn = false;
      return;
    }

    if (this.type === 'scout') {
      const dp = this.difficultyParams;
      const strafeDur = dp?.strafeDuration ?? 1.85;
      const teleDur = dp?.telegraphTime ?? 0.36;
      const diveSpd = dp?.diveSpeed ?? (this.isElite ? 310 : 255);
      const cdMult = dp?.attackCooldownMult ?? 1.0;
      const pad = 24;

      if (this.state === 'enter') {
        this.vx = dirX * this.speed * 0.45 + (this._strafeDir || 1) * this.speed * 0.4;
        this.vy = Math.max(70, this.speed * 0.85);
        this.x += this.vx * dt;
        this.y += this.vy * dt;
        this.stateTimer -= dt;
        if (this.y >= Math.min(height * 0.28, 120) || this.stateTimer <= 0) {
          this.changeState('strafe', strafeDur);
        }
      } else if (this.state === 'strafe') {
        const horizSpd = (this._strafeDir || 1) * this.speed * 1.12;
        const bob = Math.sin(this.age * (this.isElite ? 5.2 : 3.8)) * 42;
        this.vx = horizSpd;
        this.vy = (playerY > this.y + 180 ? 28 : -16) + bob;
        this.x += this.vx * dt;
        this.y += this.vy * dt;
        if (this.x < pad) {
          this.x = pad;
          this._strafeDir = 1;
        } else if (this.x > width - pad) {
          this.x = width - pad;
          this._strafeDir = -1;
        }
        this.y = Math.max(pad, Math.min(height * 0.62, this.y));
        this.stateTimer -= dt;
        if (this.stateTimer <= 0 && dist < 480) {
          this.changeState('telegraph_dive', teleDur);
          this.diveTargetAngle = Math.atan2(dy, dx);
          this.vx = 0;
          this.vy = 0;
          this.startTelegraph('dive', teleDur, onTelegraph);
        }
      } else if (this.state === 'telegraph_dive') {
        this.stateTimer -= dt;
        if (this.stateTimer > teleDur * 0.35) {
          this.diveTargetAngle = Math.atan2(dy, dx);
        }
        this.vx = 0;
        this.vy = 0;
        if (this.stateTimer <= 0) {
          this.changeState('dive', 0.72);
          const diveAng = this.diveTargetAngle ?? Math.atan2(dy, dx);
          this.vx = Math.cos(diveAng) * diveSpd;
          this.vy = Math.sin(diveAng) * diveSpd;
        }
      } else {
        // dive
        this.x += this.vx * dt;
        this.y += this.vy * dt;
        this.stateTimer -= dt;
        if (this.stateTimer <= 0 || this.y > height - 48 || this.y < 24 || this.x < 24 || this.x > width - 24) {
          this.x = Math.max(pad, Math.min(width - pad, this.x));
          this.y = Math.max(pad, Math.min(height - 54, this.y));
          this._strafeDir = -(this._strafeDir || 1);
          this.changeState('strafe', strafeDur);
        }
      }
      this.angle = Math.hypot(this.vx, this.vy) > 5 ? Math.atan2(this.vy, this.vx) : Math.atan2(dy, dx);

      this.fireTimer -= dt;
      const eWaveScout = this.wave || this.waveTier || this.opts?.wave || 1;
      if (this.isElite || eWaveScout <= 3) {
        const warnDur = eWaveScout <= 2 ? 0.60 : 0.48;
        const nowWarn = dist < 440 && this.fireTimer > 0 && this.fireTimer <= warnDur;
        if (nowWarn && !this.preFireWarn) this.startTelegraph('burst', warnDur, onTelegraph);
        this.preFireWarn = nowWarn;
      }
      if (this.fireTimer <= 0 && dist < 440) {
        this.preFireWarn = false;
        this.fireTimer = (this.isElite ? 1.65 + Math.random() * 0.55 : 2.1 + Math.random() * 0.9) * cdMult;
        const aimA = Math.atan2(dy, dx);
        const crossOffset = !this.isElite && this.wave >= 3 && Math.random() < 0.45 ? (this.flankSide || 1) * 0.14 : 0;
        const offsets = this.isElite ? [-0.13, 0.13] : [crossOffset];
        for (const off of offsets) {
          const sa = aimA + off;
          onFire({
            x: this.x + Math.cos(sa) * (this.radius + 4),
            y: this.y + Math.sin(sa) * (this.radius + 4),
            vx: Math.cos(sa) * (this.boltSpeed || dp?.projectileSpeed || 175),
            vy: Math.sin(sa) * (this.boltSpeed || dp?.projectileSpeed || 175),
            isPlayer: false,
            damage: this.isElite ? 11 : 8,
            color: this.isElite ? '#4ade80' : '#42ff9e',
            kind: 'plasma',
            radius: this.isElite ? 5.0 : 4.5,
            maxLife: 2.8,
          });
        }
      }
      return;
    }

    if (this.type === 'artillery') {
      this.ringRot = (this.ringRot || 0) + dt * 2.1;
      const targetDist = this.preferredDist || 280;
      const distError = dist - targetDist;
      const moveSpd = distError > 25 ? this.speed : distError < -25 ? -this.speed * 0.5 : 0;
      this.vx = dirX * moveSpd;
      this.vy = dirY * moveSpd;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.angle = Math.atan2(dy, dx);

      const pad = 26;
      this.x = Math.max(pad, Math.min(width - pad, this.x));
      this.y = Math.max(pad, Math.min(height - pad, this.y));

      this.fireTimer -= dt;
      this.preFireWarn = this.fireTimer > 0 && this.fireTimer <= 0.55;
      if (this.fireTimer <= 0) {
        this.preFireWarn = false;
        this.fireTimer = this.fireCooldown || 2.5;
        this._cycleCount = (this._cycleCount || 0) + 1;
        // Planetary Danmaku Patterns: Jupiter Storm Spirals (W11-20), Neptune Ice Lattice (W31+)
        const eWave = this.waveTier || this.opts?.wave || 1;
        const spokes = Math.max(6, Math.min(14, 5 + (this.projectilesPerAttack || 1)));
        const baseRot = this.ringRot;
        const spokeSpd = this.boltSpeed || 170;
        if (eWave >= 31) {
          // Neptune Ice Crystal Lattice: 8-way diamond lattice with staggered inner/outer waves
          for (let s = 0; s < 8; s++) {
            const ang = baseRot + (s / 8) * Math.PI * 2;
            const iceSpd = s % 2 === 0 ? spokeSpd * 1.18 : spokeSpd * 0.78;
            onFire({
              x: this.x + Math.cos(ang) * (this.radius + 4),
              y: this.y + Math.sin(ang) * (this.radius + 4),
              vx: Math.cos(ang) * iceSpd,
              vy: Math.sin(ang) * iceSpd,
              isPlayer: false,
              damage: this.boltDamage || 15,
              color: '#67e8f9',
              kind: 'crystal',
              radius: 5.2,
              maxLife: 4.2,
            });
          }
        } else if (eWave >= 11 && eWave <= 20) {
          // Jupiter Storm 2-Arm Spiral: counter-alternating twin-spiral burst
          const spinSign = this._cycleCount % 2 === 0 ? 1 : -1;
          for (let arm = 0; arm < 2; arm++) {
            for (let k = 0; k < 3; k++) {
              const ang = baseRot * spinSign + arm * Math.PI + k * 0.28 * spinSign;
              const armSpd = spokeSpd * (0.86 + k * 0.14);
              onFire({
                x: this.x + Math.cos(ang) * (this.radius + 4),
                y: this.y + Math.sin(ang) * (this.radius + 4),
                vx: Math.cos(ang) * armSpd,
                vy: Math.sin(ang) * armSpd,
                isPlayer: false,
                damage: this.boltDamage || 14,
                color: '#fbbf24',
                kind: 'orb',
                radius: 5.5,
                maxLife: 4.0,
              });
            }
          }
        } else {
          for (let s = 0; s < spokes; s++) {
            const spokeAngle = baseRot + (s / spokes) * Math.PI * 2;
            onFire({
              x: this.x + Math.cos(spokeAngle) * (this.radius + 4),
              y: this.y + Math.sin(spokeAngle) * (this.radius + 4),
              vx: Math.cos(spokeAngle) * spokeSpd,
              vy: Math.sin(spokeAngle) * spokeSpd,
              isPlayer: false,
              damage: this.boltDamage || 14,
              color: '#38bdf8',
              kind: 'orb',
              radius: 5.5,
              maxLife: 4.0,
            });
          }
        }
        if (this._cycleCount % 2 === 1 || Math.random() < (this.complexPatternChance || 0.13)) {
          onFire({
            isDangerZone: true,
            x: playerX,
            y: playerY,
            radius: 56,
            delay: 1.15,
            damage: Math.round((this.boltDamage || 16) * 1.35),
            color: '#ff5277',
          });
        }
      }
      return;
    }

    if (this.type === 'carrier' || this.type === 'mine' || this.type === 'mine_layer') {
      this.pulsePhase = (this.pulsePhase || 0) + dt * 4;
      this.vx = dirX * this.speed;
      this.vy = dirY * this.speed;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.angle = Math.atan2(dy, dx);

      this.actionTimer = (this.actionTimer ?? 2.5) - dt;
      if (this.actionTimer <= 0) {
        if (this.type === 'mine_layer') {
          this.actionTimer = 3.1;
          onFire({
            isDangerZone: true,
            x: this.x,
            y: this.y,
            radius: 48,
            delay: 1.5,
            damage: 20,
            color: '#f59e0b',
          });
        } else if (this.type === 'carrier' && !this.detonatesOnDeath) {
          this.actionTimer = 4.5;
          onFire({ isSummonDrone: true, x: this.x, y: this.y + 18 });
        } else {
          this.actionTimer = 9.0;
        }
      }
      return;
    }

    if (this.type === 'bomber') {
      const targetDist = 220;
      const spd = dist > targetDist ? this.speed : 0;
      this.vx = dirX * spd + Math.cos(this.age * 2.2) * 35;
      this.vy = dirY * spd;
      this.x = Math.max(24, Math.min(width - 24, this.x + this.vx * dt));
      this.y = Math.max(24, Math.min(height - 24, this.y + this.vy * dt));
      this.angle = Math.atan2(dy, dx);
      this.fireTimer -= dt;
      this.preFireWarn = this.fireTimer > 0 && this.fireTimer <= 0.55;
      if (this.fireTimer <= 0) {
        this.preFireWarn = false;
        this.fireTimer = this.fireCooldown || 2.8;
        onFire({
          isDangerZone: true,
          x: playerX,
          y: playerY,
          radius: 58,
          delay: 1.15,
          damage: this.boltDamage || 20,
          color: '#fb7185',
        });
      }
      return;
    }

    if (this.type === 'commander') {
      const targetDist = 250;
      const spd = dist > targetDist ? this.speed : dist < 170 ? -this.speed * 0.5 : 0;
      this.vx = dirX * spd;
      this.vy = dirY * spd;
      this.x = Math.max(24, Math.min(width - 24, this.x + this.vx * dt));
      this.y = Math.max(24, Math.min(height - 24, this.y + this.vy * dt));
      this.angle = Math.atan2(dy, dx);
      this.fireTimer -= dt;
      this.preFireWarn = this.fireTimer > 0 && this.fireTimer <= 0.55;
      if (this.fireTimer <= 0) {
        this.preFireWarn = false;
        this.fireTimer = this.fireCooldown || 2.1;
        const aimA = Math.atan2(dy, dx);
        const fan = this.wave >= 4 ? [-0.22, 0, 0.22] : [0];
        for (const off of fan) {
          const sa = aimA + off;
          onFire({
            x: this.x + Math.cos(sa) * (this.radius + 4),
            y: this.y + Math.sin(sa) * (this.radius + 4),
            vx: Math.cos(sa) * (this.boltSpeed || 185),
            vy: Math.sin(sa) * (this.boltSpeed || 185),
            isPlayer: false,
            damage: this.boltDamage || 14,
            color: '#fde047',
            kind: 'plasma',
            radius: 5.5,
            maxLife: 3.0,
          });
        }
      }
      return;
    }

    if (this.type === 'phase_enemy') {
      this.phaseCycleTimer -= dt;
      if (this.phaseCycleTimer <= 0) {
        this.isPhased = !this.isPhased;
        this.phaseCycleTimer = this.isPhased ? 1.35 : 2.25;
      }
      this.vx = dirX * this.speed + Math.sin(this.age * 3.0) * 40;
      this.vy = dirY * this.speed;
      this.x = Math.max(24, Math.min(width - 24, this.x + this.vx * dt));
      this.y = Math.max(24, Math.min(height - 24, this.y + this.vy * dt));
      this.angle = Math.atan2(dy, dx);
      if (!this.isPhased) {
        this.fireTimer -= dt;
        this.preFireWarn = this.fireTimer > 0 && this.fireTimer <= 0.55;
        if (this.fireTimer <= 0) {
          this.preFireWarn = false;
          this.fireTimer = 1.7;
          onFire({
            x: this.x + dirX * (this.radius + 4),
            y: this.y + dirY * (this.radius + 4),
            vx: dirX * (this.boltSpeed || 195),
            vy: dirY * (this.boltSpeed || 195),
            isPlayer: false,
            damage: this.boltDamage || 13,
            color: '#a78bfa',
            kind: 'plasma',
            radius: 5.0,
            maxLife: 3.0,
          });
        }
      }
      return;
    }

    if (this.type === 'mirror_drone') {
      const weave = Math.cos(this.age * 3.4) * 55;
      this.vx = dirX * this.speed + (-dirY) * weave;
      this.vy = dirY * this.speed + dirX * weave;
      this.x = Math.max(24, Math.min(width - 24, this.x + this.vx * dt));
      this.y = Math.max(24, Math.min(height - 24, this.y + this.vy * dt));
      this.angle = Math.atan2(dy, dx);
      this.fireTimer -= dt;
      this.preFireWarn = this.fireTimer > 0 && this.fireTimer <= 0.55;
      if (this.fireTimer <= 0) {
        this.preFireWarn = false;
        this.fireTimer = 1.9;
        for (const offset of [-0.18, 0, 0.18]) {
          const a = this.angle + offset;
          onFire({
            x: this.x + Math.cos(a) * (this.radius + 4),
            y: this.y + Math.sin(a) * (this.radius + 4),
            vx: Math.cos(a) * (this.boltSpeed || 185),
            vy: Math.sin(a) * (this.boltSpeed || 185),
            isPlayer: false,
            damage: offset === 0 ? (this.boltDamage || 11) : 7,
            color: offset === 0 ? '#67e8f9' : 'rgba(103, 232, 249, 0.55)',
            kind: 'plasma',
            radius: 4.5,
            maxLife: 2.8,
          });
        }
      }
      return;
    }

    if (this.type === 'repair_drone') {
      const targetDist = 260;
      const spd = dist > targetDist ? this.speed * 0.7 : -this.speed * 0.5;
      this.vx = dirX * spd + Math.sin(this.age * 2.5) * 45;
      this.vy = dirY * spd;
      this.x = Math.max(24, Math.min(width - 24, this.x + this.vx * dt));
      this.y = Math.max(24, Math.min(height - 24, this.y + this.vy * dt));
      this.angle = Math.atan2(dy, dx);
      this.actionTimer -= dt;
      if (this.actionTimer <= 0) {
        this.actionTimer = 2.0;
        onFire({ isRepairPulse: true, x: this.x, y: this.y, radius: this.healRadius || 190, amount: 18 });
      }
      return;
    }

    if (this.type === 'burner') {
      const tangX = -dirY;
      const tangY = dirX;
      this.vx = dirX * this.speed * 0.8 + tangX * 45;
      this.vy = dirY * this.speed * 0.8 + tangY * 45;
      this.x = Math.max(24, Math.min(width - 24, this.x + this.vx * dt));
      this.y = Math.max(24, Math.min(height - 24, this.y + this.vy * dt));
      this.angle = Math.atan2(this.vy, this.vx);
      this.actionTimer -= dt;
      if (this.actionTimer <= 0) {
        this.actionTimer = 2.1;
        onFire({
          isDangerZone: true,
          x: this.x,
          y: this.y,
          radius: 42,
          delay: 1.3,
          damage: this.boltDamage || 16,
          color: '#fb923c',
        });
      }
      return;
    }

    if (this.type === 'pulse_beacon') {
      this.ringRot = (this.ringRot || 0) + dt * 1.2;
      const targetY = Math.min(height * 0.34, 175);
      const errY = targetY - this.y;
      this.vx = Math.sin(this.age * 1.6) * 28;
      this.vy = Math.abs(errY) > 12 ? Math.sign(errY) * this.speed : 0;
      this.x = Math.max(30, Math.min(width - 30, this.x + this.vx * dt));
      this.y = Math.max(36, Math.min(height * 0.52, this.y + this.vy * dt));
      this.angle = this.ringRot;
      this.fireTimer -= dt;
      const nowWarn = this.fireTimer > 0 && this.fireTimer <= 0.65;
      if (nowWarn && !this.preFireWarn) this.startTelegraph('ring', 0.65, onTelegraph);
      this.preFireWarn = nowWarn;
      if (this.fireTimer <= 0) {
        this.preFireWarn = false;
        this.fireTimer = this.fireCooldown || 2.4;
        this._cycleCount = (this._cycleCount || 0) + 1;
        const spokes = 8;
        const offsetHalf = (this._cycleCount % 2) * (Math.PI / spokes);
        const spd = this.boltSpeed || 158;
        for (let s = 0; s < spokes; s++) {
          const ang = this.ringRot + offsetHalf + (s / spokes) * Math.PI * 2;
          onFire({
            x: this.x + Math.cos(ang) * (this.radius + 4),
            y: this.y + Math.sin(ang) * (this.radius + 4),
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            isPlayer: false,
            damage: this.boltDamage || 12,
            color: '#22d3ee',
            kind: 'orb',
            radius: 5.2,
            maxLife: 3.8,
          });
        }
      }
      return;
    }

    if (this.type === 'gravity_anchor') {
      const targetDist = 250;
      const moveSpd = dist > targetDist ? this.speed * 0.72 : -this.speed * 0.35;
      this.vx = dirX * moveSpd + Math.cos(this.age * 1.4) * 26;
      this.vy = dirY * moveSpd;
      this.x = Math.max(32, Math.min(width - 32, this.x + this.vx * dt));
      this.y = Math.max(42, Math.min(height * 0.56, this.y + this.vy * dt));
      this.angle = Math.atan2(dy, dx);
      this.fireTimer -= dt;
      const nowWarn = this.fireTimer > 0 && this.fireTimer <= 0.6;
      if (nowWarn && !this.preFireWarn) this.startTelegraph('burst', 0.6, onTelegraph);
      this.preFireWarn = nowWarn;
      if (this.fireTimer <= 0) {
        this.preFireWarn = false;
        this.fireTimer = this.fireCooldown || 2.8;
        const baseA = Math.atan2(dy, dx);
        const spd = this.boltSpeed || 142;
        for (const spread of [-0.36, 0, 0.36]) {
          const sa = baseA + spread;
          onFire({
            x: this.x + Math.cos(sa) * (this.radius + 5),
            y: this.y + Math.sin(sa) * (this.radius + 5),
            vx: Math.cos(sa) * spd,
            vy: Math.sin(sa) * spd,
            isPlayer: false,
            damage: this.boltDamage || 14,
            color: '#c084fc',
            kind: 'homing_enemy',
            homingDelay: 0.12,
            homingWindow: 1.2,
            homingTurnRate: 1.65,
            radius: 6.0,
            maxLife: 4.0,
          });
        }
      }
      return;
    }

    if (this.type === 'rail_battery') {
      const targetDist = this.preferredDist || 310;
      const distError = dist - targetDist;
      if (this.state === 'approach' || this.state === 'cooldown') {
        const moveSpd = distError > 24 ? this.speed : distError < -24 ? -this.speed * 0.6 : 0;
        this.vx = dirX * moveSpd;
        this.vy = dirY * moveSpd;
        this.x = Math.max(30, Math.min(width - 30, this.x + this.vx * dt));
        this.y = Math.max(40, Math.min(height * 0.58, this.y + this.vy * dt));
        this.angle = Math.atan2(dy, dx);
        this.stateTimer -= dt;
        if (this.state === 'approach' && this.stateTimer <= 0 && this.y > 42) {
          this.state = 'telegraph';
          this.stateTimer = this.telegraphDuration || 0.85;
          this.aimAngle = Math.atan2(dy, dx);
          this.vx = 0;
          this.vy = 0;
          onTelegraph?.(this);
        } else if (this.state === 'cooldown' && this.stateTimer <= 0) {
          this.state = 'approach';
          this.stateTimer = 1.15;
        }
      } else if (this.state === 'telegraph') {
        this.stateTimer -= dt;
        if (this.stateTimer > 0.36) {
          this.aimAngle = Math.atan2(dy, dx);
        }
        this.angle = this.aimAngle;
        this.vx = 0;
        this.vy = 0;
        if (this.stateTimer <= 0) {
          this.railShotStep = ((this.railShotStep || 0) + 1) % 3;
          const stepOffset = (this.railShotStep - 1) * 0.26; // ~15 deg rotation step
          for (const fanOff of [-0.14, 0, 0.14]) {
            const ra = this.aimAngle + stepOffset + fanOff;
            onFire({
              x: this.x + Math.cos(ra) * (this.radius + 6),
              y: this.y + Math.sin(ra) * (this.radius + 6),
              vx: Math.cos(ra) * (this.boltSpeed || 620),
              vy: Math.sin(ra) * (this.boltSpeed || 620),
              isPlayer: false,
              damage: this.boltDamage || 22,
              color: '#f43f5e',
              kind: 'rail',
              radius: 5.5,
              maxLife: 2.8,
            });
          }
          this.state = 'cooldown';
          this.stateTimer = 1.75;
        }
      }
      return;
    }

    if (this.type === 'swarm_queen') {
      this.ringRot = (this.ringRot || 0) + dt * 1.4;
      const targetY = Math.min(height * 0.28, 150);
      this.vx = Math.cos(this.age * 1.2) * this.speed * 0.85;
      this.vy = (targetY - this.y) * 1.4;
      this.x = Math.max(36, Math.min(width - 36, this.x + this.vx * dt));
      this.y = Math.max(42, Math.min(height * 0.48, this.y + this.vy * dt));
      this.angle = Math.atan2(dy, dx);
      this.actionTimer -= dt;
      if (this.actionTimer <= 0) {
        this.actionTimer = 4.0;
        onFire({ isSummonDrone: true, x: this.x - 16, y: this.y + 16 });
        onFire({ isSummonDrone: true, x: this.x + 16, y: this.y + 16 });
      }
      this.fireTimer -= dt;
      const nowWarn = this.fireTimer > 0 && this.fireTimer <= 0.55;
      if (nowWarn && !this.preFireWarn) this.startTelegraph('burst', 0.55, onTelegraph);
      this.preFireWarn = nowWarn;
      if (this.fireTimer <= 0) {
        this.preFireWarn = false;
        this.fireTimer = this.fireCooldown || 2.5;
        const petals = 8;
        const spd = this.boltSpeed || 162;
        for (let k = 0; k < petals; k++) {
          const pa = this.ringRot + (k / petals) * Math.PI * 2;
          onFire({
            x: this.x + Math.cos(pa) * (this.radius + 4),
            y: this.y + Math.sin(pa) * (this.radius + 4),
            vx: Math.cos(pa) * spd,
            vy: Math.sin(pa) * spd,
            isPlayer: false,
            damage: this.boltDamage || 13,
            color: '#f472b6',
            kind: 'plasma',
            radius: 5.0,
            waveAmp: 44,
            waveFreq: 3.4,
            wavePhase: k * 0.4,
            maxLife: 3.6,
          });
        }
      }
      return;
    }

    if (this.type === 'fractal_mite') {
      const weave = Math.sin(this.age * 5.2 + (this.flankSide || 1)) * 68;
      this.vx = dirX * this.speed + (-dirY) * weave;
      this.vy = dirY * this.speed + dirX * weave;
      this.x = Math.max(18, Math.min(width - 18, this.x + this.vx * dt));
      this.y = Math.max(24, Math.min(height - 36, this.y + this.vy * dt));
      this.angle = Math.atan2(this.vy, this.vx);
      return;
    }

    if (this.type === 'solar_flare') {
      const tangX = -dirY * (this.flankSide || 1);
      const tangY = dirX * (this.flankSide || 1);
      this.vx = dirX * this.speed * 0.72 + tangX * 56;
      this.vy = dirY * this.speed * 0.72 + tangY * 56;
      this.x = Math.max(26, Math.min(width - 26, this.x + this.vx * dt));
      this.y = Math.max(36, Math.min(height * 0.72, this.y + this.vy * dt));
      this.angle = Math.atan2(this.vy, this.vx);
      this.actionTimer -= dt;
      if (this.actionTimer <= 0) {
        this.actionTimer = 1.85;
        onFire({
          isDangerZone: true,
          x: this.x,
          y: this.y,
          radius: 44,
          delay: 1.25,
          damage: this.boltDamage || 16,
          color: '#fb923c',
        });
      }
      this.fireTimer -= dt;
      if (this.fireTimer <= 0) {
        this.fireTimer = this.fireCooldown || 2.3;
        const aimA = Math.atan2(dy, dx);
        for (const off of [-0.14, 0.14]) {
          const sa = aimA + off;
          onFire({
            x: this.x + Math.cos(sa) * (this.radius + 4),
            y: this.y + Math.sin(sa) * (this.radius + 4),
            vx: Math.cos(sa) * (this.boltSpeed || 175),
            vy: Math.sin(sa) * (this.boltSpeed || 175),
            isPlayer: false,
            damage: this.boltDamage || 14,
            color: '#fb923c',
            kind: 'plasma',
            radius: 5.0,
            maxLife: 3.0,
          });
        }
      }
      return;
    }

    if (this.type === 'aegis_pair') {
      const targetDist = 235;
      const moveSpd = dist > targetDist ? this.speed * 0.85 : -this.speed * 0.45;
      const strafe = Math.sin(this.age * 2.1) * 52 * (this.flankSide || 1);
      this.vx = dirX * moveSpd + (-dirY) * strafe;
      this.vy = dirY * moveSpd + dirX * strafe;
      this.x = Math.max(28, Math.min(width - 28, this.x + this.vx * dt));
      this.y = Math.max(40, Math.min(height * 0.62, this.y + this.vy * dt));
      this.angle = Math.atan2(dy, dx);
      this.fireTimer -= dt;
      const nowWarn = this.fireTimer > 0 && this.fireTimer <= 0.55;
      if (nowWarn && !this.preFireWarn) this.startTelegraph('burst', 0.55, onTelegraph);
      this.preFireWarn = nowWarn;
      if (this.fireTimer <= 0) {
        this.preFireWarn = false;
        this.fireTimer = this.fireCooldown || 2.1;
        const aimA = Math.atan2(dy, dx);
        for (const off of [-0.22, 0.22]) {
          const sa = aimA + off;
          onFire({
            x: this.x + Math.cos(sa) * (this.radius + 4),
            y: this.y + Math.sin(sa) * (this.radius + 4),
            vx: Math.cos(sa) * (this.boltSpeed || 190),
            vy: Math.sin(sa) * (this.boltSpeed || 190),
            isPlayer: false,
            damage: this.boltDamage || 14,
            color: '#60a5fa',
            kind: 'plasma',
            radius: 5.2,
            maxLife: 3.1,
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

      this.fireTimer -= dt;
      const eWaveSplit = this.wave || this.waveTier || this.opts?.wave || 1;
      if (this.isElite || eWaveSplit <= 3) {
        const nowWarn = this.fireTimer > 0 && this.fireTimer <= (eWaveSplit <= 2 ? 0.60 : 0.55);
        if (nowWarn && !this.preFireWarn) onTelegraph?.(this);
        this.preFireWarn = nowWarn;
      }
      if (this.fireTimer <= 0) {
        this.preFireWarn = false;
        this.fireTimer = 1.5 + Math.random() * 0.6;
        onFire({
          x: this.x + dirX * (this.radius + 4),
          y: this.y + dirY * (this.radius + 4),
          vx: dirX * 175,
          vy: dirY * 175,
          isPlayer: false,
          damage: this.boltDamage || 10,
          color: '#a855f7',
          kind: 'plasma',
          radius: 5.0,
          maxLife: 3.4,
        });
      }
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
          onTelegraph?.(this);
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
            kind: 'rail',
            radius: 6,
            maxLife: 3.2,
          });
          // Wave 8+ / Elite Memory-Echo Shot: targets where player stood ~0.5s prior
          const sniperWave = this.waveTier || this.opts?.wave || 1;
          if ((sniperWave >= 8 || this.isElite) && this._memPos) {
            const memAngle = Math.atan2(this._memPos.y - this.y, this._memPos.x - this.x);
            onFire({
              x: this.x + Math.cos(memAngle) * (this.radius + 6),
              y: this.y + Math.sin(memAngle) * (this.radius + 6),
              vx: Math.cos(memAngle) * 320,
              vy: Math.sin(memAngle) * 320,
              isPlayer: false,
              damage: 18,
              color: '#ffbe4d',
              kind: 'plasma',
              radius: 5.5,
              maxLife: 3.4,
            });
          }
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
      const dp = this.difficultyParams;
      const tightness = dp?.encircleTightness ?? 1.0;
      const rushChance = dp?.rushChance ?? 0.2;
      const cdMult = dp?.attackCooldownMult ?? 1.0;

      this.wavePhase += this.waveFreq * dt;
      const perpX = -dirY;
      const perpY = dirX;
      const osc = Math.cos(this.wavePhase) * this.waveAmp;

      if (this.state === 'drift') {
        this.vx = dirX * this.speed + perpX * osc;
        this.vy = dirY * this.speed + perpY * osc;
        this.x += this.vx * dt;
        this.y += this.vy * dt;
        this.stateTimer -= dt;
        if (dist <= 235 / tightness || this.stateTimer <= 0) {
          this.changeState('encircle', 1.4 + Math.random() * 0.8);
        }
      } else if (this.state === 'encircle') {
        const orbitDir = this.flankSide || (this.phase > 1.5 ? 1 : -1);
        const targetRing = 185 / tightness;
        const radialErr = Math.max(-1, Math.min(1, (dist - targetRing) / 90));
        this.vx = dirX * this.speed * 0.65 * radialErr + perpX * orbitDir * this.speed * 1.05 + perpX * (osc * 0.35);
        this.vy = dirY * this.speed * 0.65 * radialErr + perpY * orbitDir * this.speed * 1.05 + perpY * (osc * 0.35);
        this.x += this.vx * dt;
        this.y += this.vy * dt;
        this.stateTimer -= dt;
        if (this.stateTimer <= 0) {
          if (Math.random() < rushChance) {
            this.changeState('rush', 0.65);
            this.rushAngle = Math.atan2(dy, dx);
            this.startTelegraph('burst', 0.28, onTelegraph);
          } else {
            this.changeState('drift', 0.85);
          }
        }
      } else {
        // rush
        const ra = this.rushAngle ?? Math.atan2(dy, dx);
        const rushSpd = this.speed * 1.75;
        this.vx = Math.cos(ra) * rushSpd;
        this.vy = Math.sin(ra) * rushSpd;
        this.x += this.vx * dt;
        this.y += this.vy * dt;
        this.stateTimer -= dt;
        if (this.stateTimer <= 0 || dist < 44) {
          this.changeState('encircle', 1.25);
        }
      }
      this.x = Math.max(18, Math.min(width - 18, this.x));
      this.y = Math.max(18, Math.min(height - 18, this.y));
      this.angle = Math.atan2(this.vy, this.vx);

      // Light forward stream on wave >= 3
      if ((this.wave || this.waveTier || this.opts?.wave || 1) >= 3 || this.isElite) {
        this.fireTimer -= dt;
        if (this.fireTimer <= 0) {
          this.fireTimer = (1.6 + Math.random() * 0.8) * cdMult;
          const bSpd = dp?.projectileSpeed || 190;
          const aimA = Math.atan2(dy, dx);
          onFire({
            x: this.x + Math.cos(aimA) * (this.radius + 4),
            y: this.y + Math.sin(aimA) * (this.radius + 4),
            vx: Math.cos(aimA) * bSpd,
            vy: Math.sin(aimA) * bSpd,
            isPlayer: false,
            damage: 8,
            color: this.color,
            kind: 'plasma',
            radius: 4.5,
            maxLife: 3.0,
          });
        }
      }
      return;
    }

    if (this.type === 'charger') {
      if (this.state === 'approach') {
        const flankArc = dist > 160 && dist < 390 ? this.flankSide * (this.isElite ? 0.56 : 0.42) * this.speed : 0;
        const weave = this.isElite ? Math.sin(this.age * 4.8) * 72 : 0;
        this.vx = dirX * this.speed + (-dirY) * (weave + flankArc);
        this.vy = dirY * this.speed + dirX * (weave + flankArc);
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
          this.dashStagesLeft = this.isElite ? 1 : 0;
          this.chargeAngle = Math.atan2(dy, dx);
          this.angle = this.chargeAngle;
          this.vx = 0;
          this.vy = 0;
          onTelegraph?.(this);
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
          const dashSpeed = this.isElite ? 860 : 790;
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
          if (this.isElite && (this.dashStagesLeft || 0) > 0) {
            this.dashStagesLeft -= 1;
            this.state = 'telegraph';
            this.stateTimer = 0.38;
            this.chargeAngle = Math.atan2(dy, dx);
            this.angle = this.chargeAngle;
            this.vx = 0;
            this.vy = 0;
            onTelegraph?.(this);
          } else {
            this.state = 'recover';
            this.stateTimer = 0.55;
            this.vx *= 0.15;
            this.vy *= 0.15;
          }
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
      this.preFireWarn = this.fireTimer > 0 && this.fireTimer <= 0.55;
      if (this.fireTimer <= 0) {
        this.preFireWarn = false;
        this.fireTimer = this.fireCooldown;
        this._salvoCount = (this._salvoCount || 0) + 1;
        const perpX = -dirY;
        const perpY = dirX;
        // Twin barrel delayed-homing tracking salvo + Elite Destroyer 3-way spread barrage
        const useHoming = Math.random() < (this.complexPatternChance || 0.2) + 0.35;
        const baseAim = Math.atan2(dy, dx);
        if (this.isElite) {
          for (const spOff of [-0.24, 0, 0.24]) {
            const sa = baseAim + spOff;
            onFire({
              x: this.x + Math.cos(sa) * 22,
              y: this.y + Math.sin(sa) * 22,
              vx: Math.cos(sa) * (this.boltSpeed * 1.05),
              vy: Math.sin(sa) * (this.boltSpeed * 1.05),
              isPlayer: false,
              damage: this.boltDamage || 22,
              color: '#d8b4fe',
              kind: spOff === 0 && useHoming ? 'homing_enemy' : 'plasma',
              homingDelay: 0.35,
              homingWindow: 1.0,
              homingTurnRate: this.homingTurnRate || 2.1,
              radius: 6.4,
              maxLife: 3.4,
              splitAfter: spOff === 0 && this.wave >= 4 ? 0.72 : 0,
            });
          }
        } else {
          for (const offset of [-14, 14]) {
            onFire({
              x: this.x + dirX * 18 + perpX * offset,
              y: this.y + dirY * 18 + perpY * offset,
              vx: dirX * this.boltSpeed,
              vy: dirY * this.boltSpeed,
              isPlayer: false,
              damage: this.boltDamage || 20,
              color: '#c084fc',
              kind: useHoming ? 'homing_enemy' : 'plasma',
              homingDelay: 0.35,
              homingWindow: 1.0,
              homingTurnRate: this.homingTurnRate || 2.1,
              radius: 6.0,
              maxLife: 3.2,
            });
          }
        }
        if (this._salvoCount % 2 === 0) {
          onFire({
            isDangerZone: true,
            x: playerX,
            y: playerY,
            radius: 50,
            delay: 1.25,
            damage: Math.round((this.boltDamage || 18) * 1.2),
            color: '#f59e0b',
          });
        }
      }

      // Heavy Cruiser Support Ring / Saturn Ring Barrier (W21+ adds 3-slot safe-lane corridor)
      this.ringTimer -= dt;
      if (this.ringTimer <= 0) {
        this.ringTimer = 3.6;
        const hWave = this.waveTier || this.opts?.wave || 1;
        const isSaturnBarrier = hWave >= 21 && hWave <= 30;
        const count = isSaturnBarrier ? 12 : 10;
        const safeGapBase = Math.floor((Math.atan2(dy, dx) / (Math.PI * 2)) * count);
        for (let i = 0; i < count; i++) {
          if (isSaturnBarrier && ((i - safeGapBase + count) % count) <= 2) continue;
          const a = (i * Math.PI * 2) / count;
          onFire({
            x: this.x + Math.cos(a) * (this.radius + 6),
            y: this.y + Math.sin(a) * (this.radius + 6),
            vx: Math.cos(a) * 175,
            vy: Math.sin(a) * 175,
            isPlayer: false,
            damage: 15,
            color: isSaturnBarrier ? '#fbbf24' : '#c084fc',
            kind: 'plasma',
            radius: 5.5,
            maxLife: 3.2,
          });
        }
      }
      return;
    }

    if (this.type === 'shielded') {
      // Shielded Vanguard (keep_distance FSM): maintains standoff band + strafes laterally to cover escorts
      const dp = this.difficultyParams;
      const minRange = 175;
      const maxRange = 250;
      let moveSpd = 0;
      if (dist > maxRange) moveSpd = this.speed;
      else if (dist < minRange) moveSpd = -this.speed * 0.55;
      const strafe = Math.sin(this.age * 1.9 + (this.phase || 0)) * (this.speed * 0.45);
      this.vx = dirX * moveSpd + (-dirY) * strafe;
      this.vy = dirY * moveSpd + dirX * strafe;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.angle = Math.atan2(dy, dx);

      const pad = 26;
      this.x = Math.max(pad, Math.min(width - pad, this.x));
      this.y = Math.max(pad, Math.min(height - pad, this.y));

      this.fireTimer -= dt;
      const nowWarn = this.fireTimer > 0 && this.fireTimer <= 0.5;
      if (nowWarn && !this.preFireWarn) this.startTelegraph('burst', 0.5, onTelegraph);
      this.preFireWarn = nowWarn;
      if (this.fireTimer <= 0) {
        this.preFireWarn = false;
        this.fireTimer = (this.fireCooldown || 2.1) * (dp?.attackCooldownMult ?? 1.0);
        const burst = Math.min(3, Math.max(1, dp?.burstCount || 1));
        const baseA = Math.atan2(dy, dx);
        for (let b = 0; b < burst; b++) {
          const sa = baseA + (b - (burst - 1) / 2) * 0.16;
          onFire({
            x: this.x + Math.cos(sa) * (this.radius + 6),
            y: this.y + Math.sin(sa) * (this.radius + 6),
            vx: Math.cos(sa) * this.boltSpeed,
            vy: Math.sin(sa) * this.boltSpeed,
            isPlayer: false,
            damage: this.boltDamage || 18,
            color: '#38bdf8',
            kind: 'plasma',
            radius: 5.5,
            maxLife: 3.0,
          });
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
    const eWaveOrb = this.wave || this.waveTier || this.opts?.wave || 1;
    if (this.isElite || eWaveOrb <= 3) {
      const nowWarn = this.fireTimer > 0 && this.fireTimer <= (eWaveOrb <= 2 ? 0.60 : 0.55);
      if (nowWarn && !this.preFireWarn) onTelegraph?.(this);
      this.preFireWarn = nowWarn;
    }
    if (this.fireTimer <= 0) {
      this.preFireWarn = false;
      this.fireTimer = this.fireCooldown;
      onFire({
        x: this.x + dirX * (this.radius + 4),
        y: this.y + dirY * (this.radius + 4),
        vx: dirX * this.boltSpeed,
        vy: dirY * this.boltSpeed,
        isPlayer: false,
        damage: this.boltDamage || 9,
        color: '#ffb838',
        kind: 'plasma',
        radius: 5.5,
        maxLife: 3.0,
      });
    }

    // Orbiter Expanding Ring pattern (8 slow bullets expanding outward)
    this.ringTimer -= dt;
    if (this.ringTimer <= 0) {
      this.ringTimer = 3.2 + Math.random() * 0.6;
      const count = 8;
      for (let i = 0; i < count; i++) {
        const a = (i * Math.PI * 2) / count + this.age;
        onFire({
          x: this.x + Math.cos(a) * (this.radius + 4),
          y: this.y + Math.sin(a) * (this.radius + 4),
          vx: Math.cos(a) * (this.boltSpeed * 0.85),
          vy: Math.sin(a) * (this.boltSpeed * 0.85),
          isPlayer: false,
          damage: this.boltDamage || 9,
          color: '#ffb838',
          kind: 'plasma',
          radius: 5.0,
          maxLife: 3.5,
        });
      }
    }
  }
}
