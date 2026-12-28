/**
 * Player interceptor: 8-way inertial flight, upgradable rapid-fire laser,
 * and invulnerable Phase Dash with afterimage trail.
 */
export class Player {
  static DASH_DURATION = 0.20;
  static DASH_GRACE = 0.05; // 0.05s grace window following dash
  static DASH_BASE_COOLDOWN = 2.8;
  static DASH_COOLDOWN = 2.8;
  static DASH_MAX_CHARGES = 3;
  static DASH_REGEN_TIME = 4.5;
  static DASH_SPEED = 940;
  static HIT_INVULN_DURATION = 1.65; // Balanced post-hit stability buffer
  static ATOM_BASE_COOLDOWN = 24;
  static ATOM_MAX_CHARGES = 2;
  static ATOM_MIN_COOLDOWN = 18;
  static TSAR_BASE_CHARGES = 1;
  static MULTI_FIRE_DURATION = 30;
  static MULTI_FIRE_REBUY_COST = 400;

  constructor(x, y, skin = 'cyan') {
    this.skin = skin;
    this.reset(x, y);
  }

  reset(x, y) {
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.recoilVx = 0;
    this.recoilVy = 0;
    this.angle = -Math.PI / 2;
    this.radius = 14;
    this.hitboxRadius = 5.5; // Precision core hitbox for true bullet hell dodging
    this.grazeRadius = 22; // Graze boundary for near-miss rewards

    this.skin = this.skin || 'cyan';
    this.setSkin(this.skin);
    this.hp = this.maxHp;
    this.storedHp = 0; // Held reserve life when HP is at 100% capacity
    this.lastRedeemedHp = 0;
    this.atomShieldActive = false;
    this.atomShieldTimer = 0;

    this.fireTimer = 0;
    this.spreadTier = 0; // 0..4 (1 to 5 laser streams)
    this.overdriveTier = 0; // 0..4 (fire rate & velocity stacks)
    this.powerMultiplier = 1.0; // +25% fire power on every bonus
    this.bossKillPowerStacks = 0; // +2% hero bullets & ship firepower per Boss eliminated
    this.currentWave = 1; // Tracks active wave for relative firepower & armor scaling
    this.doubleFireTimer = 0; // Timed 2x bullets bonus (30s fixed window)
    this._multiFireWasActive = false;
    this._multiFireWarnLastSec = 0;
    this.missileTimer = 0; // Timed homing missiles bonus
    this.missileCooldown = 0;
    this.microMissileTimer = 3.2; // Passive homing micro-darts pod
    this.laserTimer = 0; // Timed piercing mega laser beam bonus
    this.laserActive = false;
    this.weaponMode = 'bullet'; // 'bullet' (Kinetic Vulcan) | 'laser' (Arc Rail Beam) | 'shotgun' (Plasma Flak)
    this.nukeCount = 0; // Stored atomic bombs inventory
    this.isHyperOverdrive = false;

    this.perks = [];
    this.wingmanDrones = 0; // 0..2 autonomous escort drones
    this.droneTimer = 0.8;
    this.droneOrbitAngle = 0;
    this.nanoRepairTimer = 0;
    this.overchargeTimer = 0;
    this.dashSurgeTimer = 0;
    this._dashSurgeNotified = false;
    this.magnetBoostTimer = 0;
    this.speedBoostTimer = 0;
    this.shieldRippleTimer = 0;
    this.shieldRippleAngle = -Math.PI / 2;
    this.empTriggered = false;

    // Dash Charges & Cooldown Scaling
    this.dashTimer = 0;
    this.dashGraceTimer = 0;
    this.dashRecoveryTimer = 0;
    this.dashCooldown = 0;
    this.dashCharges = Player.DASH_MAX_CHARGES;
    this.dashMaxCharges = Player.DASH_MAX_CHARGES;
    this.dashRegenTimer = 0;
    this.dashJustRecharged = false;
    this.dashDirX = 0;
    this.dashDirY = -1;
    this._afterimageTimer = 0;

    // Atom (Clear) Charges & Cooldown Scaling (starts at 1 for W1-4 tension, evolves W8/W14/W22/W30)
    this.nukeCount = 1;
    this.atomMaxCharges = Player.ATOM_MAX_CHARGES;
    this.atomCooldown = 0;
    this.atomRegenTimer = 0;
    this.atomWaveUsed = 0;

    // Life & Armor Evolution runtime timers
    this._waveRegenTimer = 0;
    this._emergencyShieldUsedWave = 0;
    this._lastHpMult = 1.0;

    // Tsar Bomba superweapon (1 charge at start, earned through combat kills & rare milestones)
    this.tsarBombaCount = Player.TSAR_BASE_CHARGES;
    this.tsarChargeKills = 0;
    this.tsarKillsNeeded = 28;
    this.tsarWaveGranted = 0;

    // Weapon Heat / Overheat System
    this.weaponHeat = 0;
    this.isOverheated = false;
    this.heatBuildupMult = 1.0;

    // Hangar & Between-Wave Upgrade Modifiers
    this.hangarWeapon = 'standard';
    this.hangarDash = 'standard_phase';
    this.hangarPassives = [];
    this.hangarAtomCore = 'standard_atom';
    this.extraDashCharge = 0;
    this.dashCooldownFactor = 1.0;
    this.dashRangeMult = 1.0;
    this.atomCooldownReduction = 0;
    this.atomRadiusMult = 1.0;
    this.atomDamageMult = 1.0;
    this.atomShieldDuration = 1.6;
    this.atomCooldownPenaltyMult = 1.0;
    this.atomDifficultyCooldownMult = 1.0;
    this.atomShieldFlashTimer = 0;
    this.atomChainReaction = false;
    this.atomPullEnemies = false;
    this.overclockCoreRisk = false;
    this.fireRateMult = 1.0;
    this.extraPierce = 0;
    this.shieldRegenPerSec = 0;
    this._perkRegenTimer = 0;
    this.forceLaserOnly = false;
    this.collisionDamageMult = 1.0;
    this.lifeStabilityMult = 0.75; // 25% combat hull damage stabilization
    this.comboDecayMult = 1.0;
    this.scannerBoost = false;
    this.emergencyRepairUsed = false;
    this.weaponOverclockWaves = 0;
    this.weaponOverclockBonus = 0;
    this.phaseBladeActive = false;
    this.dashEmpActive = false;
    this.overchargeMode = false;
    this.overchargeChargeTimer = 0;
    this.novaSeedActive = false;
    this.ascensionUnlocked = false;
    this.dashExtraGrace = 0;
    this.extraSpreadShots = 0;
    this.shieldLeechAmount = 0;

    this.atomShieldActive = false; // Impenetrable energy shield protecting player from Atom detonation
    this.atomShieldTimer = 0;

    this.invulnTimer = 0;
    this.hitFlashTimer = 0;
    this.hitFlashColor = '#ffffff';
    this.recoilFlashTimer = 0;
    this.recoilWeaponColor = '#ffbe4d';
    this.thrustIntensity = 0;

    this.moveAngle = -Math.PI / 2;
    this.aimAngle = -Math.PI / 2;
    this.bankAngle = 0; // Aerodynamic roll angle for stable sensor flight
    this.isAiming = false;
    this.isMoving = false;
    this.isFocused = false;
    this.isAtEdge = false;
    this.moveX = 0;
    this.moveY = 0;
  }

  heal(amount) {
    if (amount <= 0) return { healed: 0, excess: 0 };
    const room = Math.max(0, this.maxHp - this.hp);
    const applied = Math.min(room, amount);
    this.hp += applied;
    // Hard HP cap at 100%: never hold overflow as reserve health
    this.storedHp = 0;
    const excess = Math.max(0, amount - applied);
    return { healed: applied, excess };
  }

  redeemStoredHp() {
    this.storedHp = 0;
    return 0;
  }

  setSkin(skinName) {
    this.skin = skinName || 'cyan';
    if (this.skin === 'crimson') {
      // Titan Chassis: Heavy armor plating (+15 Max Shield HP, 10% kinetic damage reduction)
      this.maxHp = 115;
      this.dashCooldownMax = Player.DASH_COOLDOWN;
      this.scoreMultiplier = 1.0;
      this.magnetMultiplier = 1.0;
    } else if (this.skin === 'void') {
      // Phantom Chassis: Stealth phase thrusters (+20% dash distance & 15% faster cooldown)
      this.maxHp = 100;
      this.dashCooldownMax = 1.45;
      this.scoreMultiplier = 1.0;
      this.magnetMultiplier = 1.0;
    } else if (this.skin === 'gold') {
      // Apex Gold Chassis: High-roller (+15% score multiplier & +25% magnet pull radius)
      this.maxHp = 100;
      this.dashCooldownMax = Player.DASH_COOLDOWN;
      this.scoreMultiplier = 1.15;
      this.magnetMultiplier = 1.25;
    } else {
      // Drifter (Cyan): Standard balanced interceptor
      this.maxHp = 100;
      this.dashCooldownMax = Player.DASH_COOLDOWN;
      this.scoreMultiplier = 1.0;
      this.magnetMultiplier = 1.0;
    }
    this.hp = Math.min(this.hp, this.maxHp);
  }

  hasPerk(id) {
    return Array.isArray(this.perks) && this.perks.includes(id);
  }

  /**
   * Reset per-wave ordnance allowances when entering a wave.
   * Waves 1-10 grant strictly 2 Atom Bombs per wave (no mid-wave excess).
   * @param {number} wave
   */
  static ATOM_EVOLUTIONS = [
    { minWave: 1, tier: 1, name: 'BASIC ATOM', short: 'ATOM', missiles: 1, shieldBonus: 0.00, radiusMult: 1.00, eliteDmgPct: 0.35, pulseClear: false, novaBlast: false, overdriveInvuln: 0, desc: 'Tactical emergency blast + 1.25s shield — save for Boss Bombs' },
    { minWave: 6, tier: 2, name: 'ATOM+', short: 'ATOM+', missiles: 1, shieldBonus: 0.18, radiusMult: 1.06, eliteDmgPct: 0.37, pulseClear: false, novaBlast: false, overdriveInvuln: 0, desc: 'Longer 1.43s defensive shield' },
    { minWave: 10, tier: 3, name: 'ATOM PULSE', short: 'PULSE', missiles: 2, shieldBonus: 0.28, radiusMult: 1.12, eliteDmgPct: 0.39, pulseClear: true, novaBlast: false, overdriveInvuln: 0, desc: 'Shield + projectile-clearing pulse' },
    { minWave: 16, tier: 4, name: 'ATOM BARRAGE', short: 'BARRAGE', missiles: 3, shieldBonus: 0.36, radiusMult: 1.18, eliteDmgPct: 0.41, pulseClear: true, novaBlast: false, overdriveInvuln: 0, desc: 'Multiple tactical missiles + shield' },
    { minWave: 22, tier: 5, name: 'ATOM NOVA', short: 'NOVA', missiles: 3, shieldBonus: 0.46, radiusMult: 1.26, eliteDmgPct: 0.43, pulseClear: true, novaBlast: true, overdriveInvuln: 0, desc: 'Defensive shockwave on launch' },
    { minWave: 30, tier: 6, name: 'ATOM OVERDRIVE', short: 'OVERDRIVE', missiles: 3, shieldBonus: 0.55, radiusMult: 1.34, eliteDmgPct: 0.45, pulseClear: true, novaBlast: true, overdriveInvuln: 0.65, desc: 'Max 1.8s shield + short invulnerability burst' },
  ];

  static TSAR_EVOLUTIONS = [
    { minWave: 1, tier: 1, name: 'BASIC TSAR', short: 'TSAR', radiusMult: 0.72, dmgMult: 1.0, eliteDmgPct: 0.60, invulnDur: 1.50, chainBlasts: 0, shockwaveClear: false, slowMoBonus: 0, screenWide: false, desc: 'Strong focused ultimate explosion' },
    { minWave: 8, tier: 2, name: 'TSAR MK.II', short: 'MK.II', radiusMult: 0.88, dmgMult: 1.15, eliteDmgPct: 0.63, invulnDur: 1.60, chainBlasts: 0, shockwaveClear: false, slowMoBonus: 0, screenWide: false, desc: 'Increased blast radius' },
    { minWave: 14, tier: 3, name: 'TSAR CHAIN', short: 'CHAIN', radiusMult: 0.94, dmgMult: 1.25, eliteDmgPct: 0.66, invulnDur: 1.70, chainBlasts: 3, shockwaveClear: false, slowMoBonus: 0, screenWide: false, desc: '3 secondary chain explosions' },
    { minWave: 20, tier: 4, name: 'TSAR SHOCKWAVE', short: 'SHOCK', radiusMult: 1.02, dmgMult: 1.35, eliteDmgPct: 0.69, invulnDur: 1.80, chainBlasts: 3, shockwaveClear: true, slowMoBonus: 0.10, screenWide: false, desc: 'Wide projectile clearing shockwave' },
    { minWave: 28, tier: 5, name: 'TSAR DOMINATOR', short: 'DOMINATOR', radiusMult: 1.10, dmgMult: 1.48, eliteDmgPct: 0.72, invulnDur: 1.90, chainBlasts: 3, shockwaveClear: true, slowMoBonus: 0.32, slowMoBonusActive: true, screenWide: false, desc: 'Extended tactical slow motion' },
    { minWave: 36, tier: 6, name: 'TSAR APOCALYPSE', short: 'APOC', radiusMult: 1.22, dmgMult: 1.65, eliteDmgPct: 0.75, invulnDur: 2.00, chainBlasts: 4, shockwaveClear: true, slowMoBonus: 0.42, screenWide: true, desc: 'Massive area devastation + heavy elite/boss strike' },
  ];

  getAtomEvolution(wave = this.currentWave || 1) {
    const w = Math.max(1, Number(wave) || 1);
    let evo = Player.ATOM_EVOLUTIONS[0];
    for (const e of Player.ATOM_EVOLUTIONS) {
      if (w >= e.minWave) evo = e;
    }
    return evo;
  }

  getWaveAtomBudget(wave = this.currentWave || 1) {
    return this.getAtomWaveBudgetCap(wave);
  }

  getAtomWaveBudgetCap(wave = this.currentWave || 1) {
    const w = Math.max(1, Number(wave) || 1);
    if (w <= 5)  return 1;
    if (w <= 10) return 1;
    if (w <= 18) return 2;
    return 3;
  }

  getMaxAtomCharges(wave = this.currentWave || 1) {
    const w = Math.max(1, Number(wave) || 1);
    if (w <= 15) return 2;  // Waves 1-15: 2
    if (w <= 26) return 3;  // Waves 16-26: 3
    return 4;               // Waves 27+: 4
  }

  getMaxTsarCharges(wave = this.currentWave || 1) {
    const w = Math.max(1, Number(wave) || 1);
    if (w <= 7)  return 1;  // Waves 1-7: 1
    if (w <= 19) return 2;  // Waves 8-19: 2
    if (w <= 30) return 3;  // Waves 20-30: 3
    return 4;               // Waves 31+: 4
  }

  getTsarEvolution(wave = this.currentWave || 1) {
    const w = Math.max(1, Number(wave) || 1);
    let evo = Player.TSAR_EVOLUTIONS[0];
    for (const e of Player.TSAR_EVOLUTIONS) {
      if (w >= e.minWave) evo = e;
    }
    return evo;
  }

  getTsarWaveGrantCap(wave = this.currentWave || 1) {
    const w = Math.max(1, Number(wave) || 1);
    return w <= 10 ? 1 : 2;
  }

  getTsarKillsNeeded(wave = this.currentWave || 1) {
    return this.getTsarChargeTarget(wave);
  }

  addTsarChargeProgress(progress = 1, wave = this.currentWave || 1, opts = {}) {
    // Prevent farming TSAR charges from harmless or repeatedly spawned boss adds/splitter fragments
    if (opts?.isBossSummon || opts?.isChild) {
      return { granted: 0, target: this.getTsarChargeTarget(wave), progress: this.tsarChargeKills || 0 };
    }
    const w = Math.max(1, Number(wave) || 1);
    const target = this.getTsarChargeTarget(w);
    const maxTsar = this.getMaxTsarCharges(w);
    const waveCap = this.getTsarWaveGrantCap(w);
    const delta = Math.max(0, Number(progress) || 0);
    if ((this.tsarBombaCount || 0) >= maxTsar || (this.tsarWaveGranted || 0) >= waveCap) {
      this.tsarChargeKills = Math.min(target - 1, (this.tsarChargeKills || 0) + delta);
      return { granted: 0, target, progress: this.tsarChargeKills };
    }
    this.tsarChargeKills = (this.tsarChargeKills || 0) + delta;
    let granted = 0;
    while (
      this.tsarChargeKills >= target &&
      (this.tsarBombaCount || 0) < maxTsar &&
      (this.tsarWaveGranted || 0) < waveCap
    ) {
      this.tsarChargeKills -= target;
      this.tsarBombaCount = Math.min(maxTsar, (this.tsarBombaCount || 0) + 1);
      this.tsarWaveGranted = (this.tsarWaveGranted || 0) + 1;
      granted += 1;
    }
    if ((this.tsarBombaCount || 0) >= maxTsar || (this.tsarWaveGranted || 0) >= waveCap) {
      this.tsarChargeKills = Math.min(target - 1, this.tsarChargeKills);
    }
    return { granted, target, progress: this.tsarChargeKills };
  }

  onEnemyKilled(isElite = false, isBoss = false, opts = {}) {
    let progress = 1;
    if (isElite) progress = 2.5;
    if (isBoss) progress = 12;
    const res = this.addTsarChargeProgress(progress, this.currentWave || 1, opts);
    return res.granted > 0;
  }

  getTsarChargeTarget(wave = this.currentWave || 1) {
    const w = Math.max(1, Number(wave) || 1);
    if (w <= 5) return 115;
    return Math.max(54, 115 - Math.floor((w - 3) / 3) * 6);
  }

  getLifeProgression(wave = this.currentWave || 1) {
    const w = Math.max(1, Number(wave) || 1);
    if (w >= 36) return { hearts: 8, hpMult: 1.6, dmgRes: 0.22, regenInterval: 4.0, dashShield: true, emergencyShield: true, armorLevel: 4 };
    if (w >= 25) return { hearts: w >= 30 ? 8 : 7, hpMult: w >= 30 ? 1.6 : 1.4, dmgRes: 0.18, regenInterval: 5.5, dashShield: true, emergencyShield: false, armorLevel: 3 };
    if (w >= 19) return { hearts: 7, hpMult: 1.4, dmgRes: 0.15, regenInterval: 7.5, dashShield: true, emergencyShield: false, armorLevel: 2 };
    if (w >= 13) return { hearts: 6, hpMult: 1.2, dmgRes: 0.12, regenInterval: 8.5, dashShield: true, emergencyShield: false, armorLevel: 2 };
    if (w >= 9) return { hearts: 6, hpMult: 1.2, dmgRes: 0.10, regenInterval: 12.0, dashShield: false, emergencyShield: false, armorLevel: 1 };
    if (w >= 5) return { hearts: 5, hpMult: 1.0, dmgRes: 0.10, regenInterval: 0, dashShield: false, emergencyShield: false, armorLevel: 1 };
    return { hearts: 5, hpMult: 1.0, dmgRes: 0, regenInterval: 0, dashShield: false, emergencyShield: false, armorLevel: 0 };
  }

  syncWaveLifeProgression(wave = 1) {
    const prog = this.getLifeProgression(wave);
    this.atomMaxCharges = this.getMaxAtomCharges(wave);
    this.heartCount = prog.hearts;
    this.armorLevel = prog.armorLevel;
    this.lastHullReinforceGain = 0;
    const prevMult = this._lastHpMult || 1.0;
    if (prog.hpMult > prevMult && this.maxHp > 0) {
      const baseMax = this.maxHp / prevMult;
      const nextMax = Math.round(baseMax * prog.hpMult);
      const gain = Math.max(0, nextMax - this.maxHp);
      this.maxHp = nextMax;
      this.hp = Math.min(this.maxHp, (this.hp || 0) + gain);
      this._lastHpMult = prog.hpMult;
      this.lastHullReinforceGain = gain;
    }
    return prog;
  }

  resetWaveOrdnance(wave = 1, opts = {}) {
    const w = Math.max(1, Number(wave) || 1);
    this.currentWave = w;
    this.atomWaveUsed = 0;
    this.tsarWaveGranted = 0;
    this.atomCooldown = 0;
    this.atomRegenTimer = 0;
    this._emergencyShieldUsedWave = 0;
    if (typeof opts?.atomCooldownMult === 'number' && Number.isFinite(opts.atomCooldownMult)) {
      this.atomDifficultyCooldownMult = Math.max(0.75, Math.min(1.5, opts.atomCooldownMult));
    }
    this.syncWaveLifeProgression(w);
    this.tsarMaxCharges = this.getMaxTsarCharges(w);
    if (typeof this.tsarBombaCount === 'number') {
      this.tsarBombaCount = Math.min(this.tsarMaxCharges, this.tsarBombaCount);
    }
    const baseline = w <= 10 ? 1 : Math.min(this.atomMaxCharges, w >= 18 ? 3 : 2);
    if (w <= 5) {
      this.nukeCount = Math.min(1, Math.max(1, this.nukeCount || 0));
    } else if (w <= 15) {
      this.nukeCount = Math.min(2, Math.max(baseline, this.nukeCount || 0));
    } else {
      // Waves 16+: preserve surplus bombs up to evolving atomMaxCharges and guarantee baseline charges
      this.nukeCount = Math.min(this.atomMaxCharges, Math.max(baseline, this.nukeCount || 0));
    }
    if (w >= 5 && (opts?.atomChargeBias || 0) < 0 && this.nukeCount > 1) {
      this.nukeCount = Math.max(1, this.nukeCount + opts.atomChargeBias);
    }
    // Gentle between-wave hull buffer heal (Wave 2+ stability) so Wave 2 pressure doesn't starve the pilot
    if (w >= 2 && this.hp > 0 && this.hp < this.maxHp) {
      this.hp = Math.min(this.maxHp, this.hp + 12);
    }
  }

  addPerk(id) {
    if (!Array.isArray(this.perks)) this.perks = [];
    if (!this.perks.includes(id)) {
      this.perks.push(id);
    }
  }

  get isInvulnerable() {
    return (
      this.dashTimer > 0 ||
      this.dashGraceTimer > 0 ||
      this.invulnTimer > 0 ||
      this.atomShieldActive ||
      this.atomShieldTimer > 0
    );
  }

  get isDashing() {
    return Boolean(this._isDashingOverride || this.dashTimer > 0 || this.dashGraceTimer > 0);
  }

  set isDashing(val) {
    this._isDashingOverride = Boolean(val);
    if (!val) {
      this.dashTimer = 0;
      this.dashGraceTimer = 0;
    }
  }

  /**
   * Activate impenetrable atomic barrier protecting ship from nuclear detonation.
   * @param {number} [duration]
   */
  activateAtomShield(duration = null) {
    const dur = duration ?? this.atomShieldDuration ?? 1.25;
    this.atomShieldActive = true;
    this.atomShieldTimer = Math.max(this.atomShieldTimer, dur);
  }

  onAtomFired({ useful = true, bossBomb = false, allowPenalty = true } = {}) {
    this.nukeCount = Math.max(0, (this.nukeCount || 0) - 1);
    this.atomWaveUsed = (this.atomWaveUsed || 0) + 1;
    const baseCd = Math.max(4.5, 6.5 * (1 - Math.min(0.6, this.atomCooldownReduction || 0)));
    const wasted = !useful && !bossBomb;
    const wastePenalty = wasted && allowPenalty ? 6.0 : 0;
    if (wastePenalty > 0) {
      this.atomRegenTimer = 0; // Reset active recharge progress on penalized wasted ATOM cast
    }
    this.atomCooldown = Math.max(this.atomCooldown || 0, baseCd + wastePenalty);
    return { wasted, penalized: wastePenalty > 0, atomCooldown: this.atomCooldown, wastePenalty };
  }

  getDashCooldown(wave = 1) {
    const base = Player.DASH_BASE_COOLDOWN * (1 + 0.04 * Math.min(wave, 15));
    const skinFactor = this.skin === 'void' ? 0.85 : 1.0;
    return Math.max(0.9, base * (this.dashCooldownFactor || 1.0) * skinFactor);
  }

  getMaxDashCharges(wave = 1) {
    let charges = Player.DASH_MAX_CHARGES + (this.extraDashCharge || 0);
    if (wave >= 10) charges = Math.max(2, charges - 1);
    return charges;
  }

  getAtomCooldown(wave = 1) {
    const w = Math.max(1, Number(wave) || 1);
    let cd = Player.ATOM_BASE_COOLDOWN + Math.min(6, Math.max(0, w - 1) * 0.25); // 24s -> 30s
    cd *= (1 - Math.min(0.45, this.atomCooldownReduction || 0));
    cd *= (this.atomCooldownPenaltyMult || 1.0) * (this.atomDifficultyCooldownMult || 1.0);
    return Math.max(Player.ATOM_MIN_COOLDOWN, cd);
  }

  getAtomRadius(wave = 1) {
    return Math.round((140 + 8 * wave) * (this.atomRadiusMult || 1.0));
  }

  getAtomDamage(wave = 1) {
    return Math.round(85 * Math.pow(1 + 0.07 * wave, 1.1) * (this.atomDamageMult || 1.0));
  }

  applyHangarLoadout(loadout = {}) {
    this.hangarWeapon = loadout.weapon || 'standard';
    this.hangarDash = loadout.dash || 'standard_phase';
    this.hangarPassives = Array.isArray(loadout.passives) ? loadout.passives.slice(0, 2) : [];
    this.hangarAtomCore = loadout.atomCore || 'standard_atom';

    // Reset module baselines before applying
    this.extraDashCharge = 0;
    this.dashCooldownFactor = 1.0;
    this.dashRangeMult = 1.0;
    this.fireRateMult = 1.0;
    this.extraPierce = 0;
    this.shieldRegenPerSec = 0;
    this._perkRegenTimer = 0;
    this.forceLaserOnly = false;
    this.heatBuildupMult = 1.0;
    this.atomRadiusMult = 1.0;
    this.atomDamageMult = 1.0;
    this.atomShieldDuration = 1.6;
    this.atomCooldownPenaltyMult = 1.0;
    this.atomChainReaction = false;
    this.atomPullEnemies = false;

    if (this.hangarWeapon === 'heavy_cannon') {
      this.powerMultiplier = Math.max(this.powerMultiplier, 1.4);
      this.fireRateMult = 0.8;
    } else if (this.hangarWeapon === 'twin_linked') {
      this.spreadTier = Math.max(1, this.spreadTier);
      this.powerMultiplier = Math.max(0.88, this.powerMultiplier * 0.88);
    } else if (this.hangarWeapon === 'spread_shot') {
      this.spreadTier = Math.max(2, this.spreadTier);
    } else if (this.hangarWeapon === 'rail_lance') {
      this.powerMultiplier = Math.max(this.powerMultiplier, 1.55);
      this.fireRateMult = 0.72;
      this.extraPierce += 2;
    }

    if (this.hangarDash === 'blink') {
      this.dashRangeMult = 1.35;
      this.dashCooldownFactor *= 1.2;
    } else if (this.hangarDash === 'capacitor_dash') {
      this.extraDashCharge += 1;
      this.dashCooldownFactor *= 1.1;
    }

    this.dashCharges = this.getMaxDashCharges(1);
    this.dashMaxCharges = this.dashCharges;

    if (this.hangarPassives.includes('orb_attractor')) {
      this.magnetMultiplier = (this.magnetMultiplier || 1.0) * 1.45;
    }
    if (this.hangarPassives.includes('combo_stabilizer')) {
      this.comboDecayMult = 0.65;
    }
    if (this.hangarPassives.includes('threat_scanner')) {
      this.scannerBoost = true;
    }
    if (this.hangarPassives.includes('heat_sink')) {
      this.heatBuildupMult *= 0.7;
    }

    if (this.hangarAtomCore === 'wide_burst') {
      this.atomRadiusMult = 1.25;
      this.atomDamageMult = 0.92;
      this.atomShieldDuration = 1.6;
    } else if (this.hangarAtomCore === 'fortress_core') {
      this.atomRadiusMult = 0.85;
      this.atomDamageMult = 0.90;
      this.atomShieldDuration = 1.75;
    } else if (this.hangarAtomCore === 'focused_singularity') {
      this.atomRadiusMult = 0.75;
      this.atomDamageMult = 1.55;
      this.atomPullEnemies = true;
    } else if (this.hangarAtomCore === 'chain_reaction') {
      this.atomChainReaction = true;
    } else if (this.hangarAtomCore === 'overload_core') {
      this.atomDamageMult = 1.65;
      this.atomCooldownPenaltyMult = 1.35;
    }
  }

  get dashReadyRatio() {
    if (this.dashCooldown <= 0 && (this.dashCharges ?? 1) > 0) return 1;
    if (this.dashCooldown > 0) {
      return Math.max(0, 1 - this.dashCooldown / Math.max(0.5, this.dashCooldownMax || Player.DASH_BASE_COOLDOWN));
    }
    return Math.max(0, Math.min(1, (this.dashRegenTimer || 0) / Player.DASH_REGEN_TIME));
  }

  /**
   * Refund 50% dash cooldown upon near-miss grazing or EMP phase shifts.
   * @param {number} [factor]
   */
  refundDashCooldown(factor = 0.5) {
    if (this.dashCooldown > 0) {
      const reduction = (this.dashCooldownMax || Player.DASH_COOLDOWN) * factor;
      this.dashCooldown = Math.max(0, this.dashCooldown - reduction);
    }
  }

  triggerPerfectDodge() {
    this.dashGraceTimer = Math.max(this.dashGraceTimer || 0, 0.48);
    this.refundDashCooldown(0.65);
  }

  /**
   * @param {number} dt
   * @param {{moveX:number, moveY:number, fireHeld:boolean, dashPressed:boolean, useMouseAim:boolean, mouseX:number, mouseY:number}} input
   * @param {number} width
   * @param {number} height
   * @param {{onShoot:(shots:Array<object>)=>void, onDash:()=>void, onAfterimage:(p:Player)=>void}} callbacks
   */
  update(dt, input, width, height, callbacks) {
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    if (this.hitFlashTimer > 0) this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
    if (this.dashGraceTimer > 0) this.dashGraceTimer = Math.max(0, this.dashGraceTimer - dt);
    if (this.atomShieldFlashTimer > 0) this.atomShieldFlashTimer = Math.max(0, this.atomShieldFlashTimer - dt);
    if (this.atomShieldTimer > 0) {
      this.atomShieldTimer = Math.max(0, this.atomShieldTimer - dt);
      if (this.atomShieldTimer <= 0) {
        this.atomShieldActive = false;
        callbacks.onAtomShieldExpire?.(this);
      }
    }

    // Smart Micro-Missiles Pod: fires homing darts every 3.2s to clean up wave stragglers
    if (input.hasStragglers) {
      this.microMissileTimer -= dt;
      if (this.microMissileTimer <= 0) {
        this.microMissileTimer = 3.2;
        callbacks.onMicroMissiles?.(this._buildMicroMissiles());
      }
    } else {
      this.microMissileTimer = 3.2;
    }

    // Roguelite Perk: Nano-Repair tick (+1 Shield HP every 4 seconds)
    if (this.hasPerk('nano_repair')) {
      this.nanoRepairTimer += dt;
      if (this.nanoRepairTimer >= 4.0) {
        this.nanoRepairTimer = 0;
        if (this.hp < this.maxHp) {
          this.hp = Math.min(this.maxHp, this.hp + 1);
        }
      }
    }
    if (this.overchargeTimer > 0) {
      this.overchargeTimer = Math.max(0, this.overchargeTimer - dt);
    }
    if ((this.dashSurgeTimer || 0) > 0) {
      this.dashSurgeTimer = Math.max(0, this.dashSurgeTimer - dt);
    }
    if ((this.magnetBoostTimer || 0) > 0) {
      this.magnetBoostTimer = Math.max(0, this.magnetBoostTimer - dt);
    }
    if ((this.speedBoostTimer || 0) > 0) {
      this.speedBoostTimer = Math.max(0, this.speedBoostTimer - dt);
    }
    if ((this.shieldRippleTimer || 0) > 0) {
      this.shieldRippleTimer = Math.max(0, this.shieldRippleTimer - dt);
    }
    const curWave = Math.max(1, input.wave || 1);
    this.currentWave = curWave;
    const lifeProg = this.syncWaveLifeProgression(curWave);
    this.dashMaxCharges = this.getMaxDashCharges(curWave);
    if (this.dashCharges > this.dashMaxCharges) this.dashCharges = this.dashMaxCharges;

    // Wave-based passive HP regeneration (W9+: 1 HP every 12s -> stronger in later waves)
    if (lifeProg.regenInterval > 0 && this.hp > 0 && this.hp < this.maxHp) {
      this._waveRegenTimer = (this._waveRegenTimer || 0) + dt;
      if (this._waveRegenTimer >= lifeProg.regenInterval) {
        this._waveRegenTimer -= lifeProg.regenInterval;
        this.hp = Math.min(this.maxHp, this.hp + Math.max(1, Math.round((this.maxHp || 100) * 0.02)));
      }
    } else {
      this._waveRegenTimer = 0;
    }

    if (this.shieldRegenPerSec > 0 && this.hp > 0 && this.hp < this.maxHp) {
      this._perkRegenTimer = (this._perkRegenTimer || 0) + dt;
      const interval = 1 / Math.max(0.25, this.shieldRegenPerSec);
      while (this._perkRegenTimer >= interval && this.hp < this.maxHp) {
        this._perkRegenTimer -= interval;
        this.hp = Math.min(this.maxHp, this.hp + 1);
      }
    } else {
      this._perkRegenTimer = 0;
    }
    this.storedHp = 0;
    if (this.hp > this.maxHp) this.hp = this.maxHp;

    if (this.forceLaserOnly) {
      this.weaponMode = 'laser';
      this.laserTimer = Math.max(this.laserTimer || 0, 0.25);
    }

    if (this.dashRecoveryTimer > 0) this.dashRecoveryTimer = Math.max(0, this.dashRecoveryTimer - dt);
    // Desperation mode: if HP <= 30, dash cooldown recovers 25% faster for urgent survival evasion
    const dashDt = this.hp <= 30 ? dt * 1.25 : dt;
    const prevDashCd = this.dashCooldown;
    if (this.dashCooldown > 0) {
      this.dashCooldown = Math.max(0, this.dashCooldown - dashDt);
      if (this.dashCooldown === 0 && prevDashCd > 0) {
        this.dashJustRecharged = true;
        callbacks.onDashRecharged?.();
      }
    }
    // Regenerate dash charges over DASH_REGEN_TIME (4.5s)
    if (this.dashCharges < this.dashMaxCharges) {
      this.dashRegenTimer = (this.dashRegenTimer || 0) + dashDt;
      if (this.dashRegenTimer >= Player.DASH_REGEN_TIME) {
        this.dashRegenTimer -= Player.DASH_REGEN_TIME;
        this.dashCharges = Math.min(this.dashMaxCharges, this.dashCharges + 1);
        callbacks.onDashRecharged?.();
      }
    } else {
      this.dashRegenTimer = 0;
    }

    // Atom cooldown & slow charge regeneration up to ATOM_MAX_CHARGES (2)
    // Through Wave 10, strictly cap total Atom bombs available per wave (used + held) at 2
    const prevAtomCd = this.atomCooldown || 0;
    if (this.atomCooldown > 0) {
      this.atomCooldown = Math.max(0, this.atomCooldown - dt);
      if (this.atomCooldown === 0 && prevAtomCd > 0) {
        callbacks.onAtomCooldownReady?.();
      }
    }
    const waveBudgetCap = this.getAtomWaveBudgetCap(curWave);
    const waveAtomBudgetOk = (this.atomWaveUsed || 0) + (this.nukeCount || 0) < waveBudgetCap;
    const maxAtomCap = this.atomMaxCharges || this.getMaxAtomCharges(curWave);
    // Strict early-game: no passive regen until Wave 5
    const canRegen = curWave >= 5 && waveAtomBudgetOk && (this.nukeCount || 0) < maxAtomCap;
    if (canRegen) {
      const atomCycle = this.getAtomCooldown(curWave);
      const comboRateMult = curWave >= 8 && (input.combo || 1) >= 8 ? 1.20 : 1.0;
      this.atomRegenTimer = (this.atomRegenTimer || 0) + dt * comboRateMult;
      if (this.atomRegenTimer >= atomCycle) {
        this.atomRegenTimer -= atomCycle;
        this.nukeCount = Math.min(maxAtomCap, (this.nukeCount || 0) + 1);
        this.atomCooldown = 0;
        callbacks.onAtomRecharged?.();
      }
    } else {
      this.atomRegenTimer = 0;
    }

    // Weapon heat cooling
    const coolRate = input.fireHeld ? 16 : 36;
    if (this.weaponHeat > 0) {
      this.weaponHeat = Math.max(0, this.weaponHeat - coolRate * dt);
      if (this.isOverheated && this.weaponHeat <= 35) {
        this.isOverheated = false;
      }
    }
    if (this.fireTimer > 0) this.fireTimer = Math.max(0, this.fireTimer - dt);
    if (this.recoilFlashTimer > 0) this.recoilFlashTimer = Math.max(0, this.recoilFlashTimer - dt);
    if (this.doubleFireTimer > 0) {
      this.doubleFireTimer = Math.max(0, this.doubleFireTimer - dt);
      if (this.doubleFireTimer > 0 && this.doubleFireTimer <= 5.0) {
        const wholeSec = Math.ceil(this.doubleFireTimer);
        if (wholeSec !== this._multiFireWarnLastSec) {
          this._multiFireWarnLastSec = wholeSec;
          callbacks.onMultiFireWarnTick?.(wholeSec);
        }
      }
      if (this._multiFireWasActive && this.doubleFireTimer <= 0) {
        this._multiFireWasActive = false;
        this._multiFireWarnLastSec = 0;
        callbacks.onMultiFireExpire?.();
      }
    } else if (this._multiFireWasActive) {
      this._multiFireWasActive = false;
      this._multiFireWarnLastSec = 0;
      callbacks.onMultiFireExpire?.();
    }
    if (this.missileTimer > 0) {
      this.missileTimer = Math.max(0, this.missileTimer - dt);
    }
    if (this.missileCooldown > 0) {
      this.missileCooldown = Math.max(0, this.missileCooldown - dt);
    }
    if (this.laserTimer > 0) {
      this.laserTimer = Math.max(0, this.laserTimer - dt);
    }

    // Power balancing: permanent power capped at 2.0x; temporary overdrive spikes decay slowly (0.04/s)
    if (this.powerMultiplier > 2.0) {
      this.powerMultiplier = Math.max(2.0, this.powerMultiplier - 0.04 * dt);
    }

    // Precision Focus Mode (40% speed reduction for bullet hell micro-weaving) + Speed Boost & Ship Identity
    this.isFocused = Boolean(input.isFocused);
    const activeSpeedMult = (this.speedBoostTimer > 0 ? 1.28 : 1.0) * (this.speedMultiplier || 1.0);
    const focusSpeedMult = (this.isFocused ? 0.60 : 1.0) * activeSpeedMult;

    const { moveX, moveY } = input;
    const hasMove = Math.hypot(moveX, moveY) > 0.05;
    this.moveX = moveX;
    this.moveY = moveY;
    this.isMoving = hasMove;
    if (hasMove) {
      this.moveAngle = Math.atan2(moveY, moveX);
    }

    // 1. Movement integration (Touch Drag, Tilt Motion, or Keyboard/Joystick)
    if (this.dashTimer > 0) {
      this.dashTimer = Math.max(0, this.dashTimer - dt);
      if (this.dashTimer === 0) {
        this.dashRecoveryTimer = 0.14;
      }
      const dSpd = Player.DASH_SPEED * (this.dashRangeMult || 1.0) * (this.skin === 'void' ? 1.15 : 1.0);
      this.vx = this.dashDirX * dSpd;
      this.vy = this.dashDirY * dSpd;
      this.thrustIntensity = 1.4;

      this._afterimageTimer -= dt;
      if (this._afterimageTimer <= 0) {
        this._afterimageTimer = 0.028;
        callbacks.onAfterimage(this);
        if (this.phaseBladeActive) {
          callbacks.onPhaseBlade?.(this);
        }
      }
    } else if (hasMove) {
      // Slight post-dash recovery damping for physical ship weight
      const recoveryMult = this.dashRecoveryTimer > 0 ? 0.72 : 1.0;
      const moveSpeed = 380 * focusSpeedMult * recoveryMult;
      this.vx = moveX * moveSpeed;
      this.vy = moveY * moveSpeed;
      this.thrustIntensity = 1.0;
      this.isMoving = true;
      this.moveAngle = Math.atan2(this.vy, this.vx);
    } else if (input.isTiltActive) {
      // Motion tilt steering
      const tiltSens = input.tiltSensitivity || 1.5;
      const maxTiltSpeed = 380 * focusSpeedMult * Math.min(1.25, 0.8 + tiltSens * 0.18);
      const targetSpeedX = moveX * maxTiltSpeed;
      const targetSpeedY = moveY * maxTiltSpeed;

      const agility = 20 + tiltSens * 8;
      const blend = 1 - Math.exp(-agility * dt);
      this.vx += (targetSpeedX - this.vx) * blend;
      this.vy += (targetSpeedY - this.vy) * blend;

      const speed = Math.hypot(this.vx, this.vy);
      if (speed > 8) {
        this.thrustIntensity = Math.min(1, speed / maxTiltSpeed);
        this.isMoving = true;
        this.moveAngle = Math.atan2(this.vy, this.vx);
      } else {
        this.vx = 0;
        this.vy = 0;
        this.thrustIntensity = 0;
        this.isMoving = false;
      }
    } else if (input.hasTouchTarget) {
      const dx = input.touchTargetX - this.x;
      const dy = input.touchTargetY - this.y;
      const dist = Math.hypot(dx, dy);

      if (dist > 0.8) {
        const maxFollowSpeed = 920 * focusSpeedMult;
        const speed = Math.min(dist / Math.max(0.016, dt), maxFollowSpeed);
        this.vx = (dx / dist) * speed;
        this.vy = (dy / dist) * speed;
        this.thrustIntensity = Math.min(1, speed / 360);
        this.isMoving = true;
        this.moveAngle = Math.atan2(dy, dx);
      } else {
        this.vx = 0;
        this.vy = 0;
        this.thrustIntensity = 0;
        this.isMoving = false;
      }
    } else {
      this.vx = 0;
      this.vy = 0;
      this.thrustIntensity = 0;
      this.isMoving = false;
    }

    // Universal aerodynamic banking along craft starboard/port roll axis across all input modes
    {
      const starboardX = Math.cos(this.angle + Math.PI / 2);
      const starboardY = Math.sin(this.angle + Math.PI / 2);
      const lateralVel = starboardX * this.vx + starboardY * this.vy;
      const maxBank = this.dashTimer > 0 ? 0.42 : 0.36;
      const targetBank =
        Math.hypot(this.vx, this.vy) > 6
          ? Math.max(-maxBank, Math.min(maxBank, (lateralVel / 380) * 0.34))
          : 0;
      this.bankAngle += (targetBank - this.bankAngle) * Math.min(1, dt * (targetBank === 0 ? 9 : 13));
    }

    // Apply weapon recoil kicks
    const recoilDecay = Math.max(0, 1 - dt * 10);
    this.recoilVx *= recoilDecay;
    this.recoilVy *= recoilDecay;
    this.vx += this.recoilVx;
    this.vy += this.recoilVy;

    // 2. Facing & Aiming: Free 360° heading, fluid U-turns, and rock-steady AIM relative to enemy during sensor flight
    if (input.hasAim && input.aimAngle !== null && input.aimAngle !== undefined) {
      this.isAiming = true;
      this.aimAngle = input.aimAngle;
      this.angle = lerpAngle(this.angle, input.aimAngle, Math.min(1, dt * 26));
    } else if (input.useMouseAim) {
      this.isAiming = true;
      const targetAngle = Math.atan2(input.mouseY - this.y, input.mouseX - this.x);
      this.aimAngle = targetAngle;
      this.angle = lerpAngle(this.angle, targetAngle, Math.min(1, dt * 26));
    } else if (input.isTiltActive) {
      const enemyAngle =
        input.targetEnemyAngle !== null && input.targetEnemyAngle !== undefined
          ? input.targetEnemyAngle
          : -Math.PI / 2;

      if (input.moveY > 0.68) {
        this.isAiming = false;
        this.aimAngle = this.moveAngle;
        this.angle = lerpAngle(this.angle, this.moveAngle, Math.min(1, dt * 14));
      } else {
        this.isAiming = true;
        this.aimAngle = enemyAngle;
        this.angle = lerpAngle(this.angle, enemyAngle, Math.min(1, dt * 20));
      }
    } else if (this.isMoving && Math.hypot(this.vx, this.vy) > 18) {
      this.isAiming = false;
      let trackAngle = this.moveAngle;
      if (input.targetEnemyAngle !== null && input.targetEnemyAngle !== undefined) {
        const diff = Math.atan2(Math.sin(input.targetEnemyAngle - trackAngle), Math.cos(input.targetEnemyAngle - trackAngle));
        if (Math.abs(diff) <= 0.48) {
          trackAngle += Math.max(-0.24, Math.min(0.24, diff));
        }
      }
      this.aimAngle = trackAngle;
      this.angle = lerpAngle(this.angle, trackAngle, Math.min(1, dt * 15));
    } else if (hasMove) {
      this.isAiming = false;
      this.aimAngle = this.moveAngle;
      this.angle = lerpAngle(this.angle, this.moveAngle, Math.min(1, dt * 14));
    }

    // 3. Trigger Phase Dash (Charge-based + Wave-scaled cooldown)
    if (input.dashPressed && this.dashCooldown <= 0 && this.dashTimer <= 0 && (this.dashCharges ?? 0) > 0) {
      this.dashCharges = Math.max(0, (this.dashCharges || 1) - 1);
      this.dashTimer = Player.DASH_DURATION;
      this.dashGraceTimer = Player.DASH_GRACE + (this.dashExtraGrace || 0);
      const cd = this.getDashCooldown(curWave);
      this.dashCooldownMax = cd;
      this.dashCooldown = cd;
      this._afterimageTimer = 0;
      this._dashSurgeNotified = false;

      if (Math.hypot(this.vx - this.recoilVx, this.vy - this.recoilVy) > 20) {
        const len = Math.hypot(this.vx - this.recoilVx, this.vy - this.recoilVy);
        this.dashDirX = (this.vx - this.recoilVx) / len;
        this.dashDirY = (this.vy - this.recoilVy) / len;
      } else if (hasMove) {
        const len = Math.hypot(moveX, moveY);
        this.dashDirX = moveX / len;
        this.dashDirY = moveY / len;
      } else if (this.isAiming && input.hasAim && input.aimAngle !== null && input.aimAngle !== undefined) {
        this.dashDirX = Math.cos(input.aimAngle);
        this.dashDirY = Math.sin(input.aimAngle);
      } else {
        this.dashDirX = Math.cos(this.angle);
        this.dashDirY = Math.sin(this.angle);
      }
      const dashSpd = this.skin === 'void' ? Player.DASH_SPEED * 1.2 : Player.DASH_SPEED;
      this.vx = this.dashDirX * dashSpd;
      this.vy = this.dashDirY * dashSpd;

      // Roguelite Perks & Wave Armor Shield on Dash
      if (this.hasPerk('overcharge')) {
        this.overchargeTimer = 4.0;
      }
      if (this.hasPerk('dash_emp') || this.dashEmpActive) {
        this.empTriggered = true;
      }
      if (this.getLifeProgression(curWave).dashShield) {
        this.activateAtomShield(0.32);
      }

      callbacks.onDash();
    }

    // 4. Position integration
    this.x += this.vx * dt;
    this.y += this.vy * dt;

    // Arena boundary clamp with soft velocity zeroing & safe footer clearance margin
    const margin = 22;
    const bottomMargin = Math.max(margin, Number(input.bottomMargin) || 0);
    let hitEdge = false;
    if (this.x < margin) {
      this.x = margin;
      if (this.vx < 0) this.vx = 0;
      hitEdge = true;
    } else if (this.x > width - margin) {
      this.x = width - margin;
      if (this.vx > 0) this.vx = 0;
      hitEdge = true;
    }
    if (this.y < margin) {
      this.y = margin;
      if (this.vy < 0) this.vy = 0;
      hitEdge = true;
    } else if (this.y > height - bottomMargin) {
      this.y = height - bottomMargin;
      if (this.vy > 0) this.vy = 0;
      hitEdge = true;
    }
    this.isAtEdge = hitEdge;

    // Autonomous Wingman Escort Drones (unlocked via between-wave choices)
    if ((this.wingmanDrones || 0) > 0) {
      this.droneOrbitAngle = (this.droneOrbitAngle || 0) + dt * 2.4;
      this.droneTimer = (this.droneTimer || 0) - dt;
      if (this.droneTimer <= 0) {
        this.droneTimer = 0.95;
        callbacks.onDroneShoot?.(this.wingmanDrones, this.droneOrbitAngle);
      }
    }

    // Primary weapon firing with weapon-specific recoil kick + Weapon Heat buildup
    if (input.fireHeld && this.fireTimer <= 0) {
      let fireInterval = (0.195 / (this.fireRateMult || 1.0)) * Math.pow(0.87, this.overdriveTier);
      if (this.isHyperOverdrive) fireInterval *= 0.72; // Hyper Overdrive fire-rate surge
      if (this.overchargeTimer > 0) fireInterval *= 0.75; // Roguelite Overcharge boost
      if ((this.dashSurgeTimer || 0) > 0) fireInterval *= 0.82; // Phase Surge (+22% ROF) after bullet cancel
      if (this.isOverheated) fireInterval *= 1.75; // Venting throttle when overheated
      this.fireTimer = fireInterval;

      const activeGun = this.laserTimer > 0 ? 'rail' : (this.weaponMode === 'shotgun' || this.weaponMode === 'flak' ? 'flak' : this.weaponMode === 'laser' || this.weaponMode === 'rail' ? 'rail' : 'vulcan');
      const baseHeat = activeGun === 'rail' ? 6.5 : activeGun === 'flak' ? 6.0 : 4.2;
      const spreadHeat = (this.spreadTier || 0) * 0.35;
      this.weaponHeat = Math.min(100, (this.weaponHeat || 0) + (baseHeat + spreadHeat) * (this.heatBuildupMult || 1.0));
      if (this.weaponHeat >= 100) {
        this.isOverheated = true;
      }

      if (activeGun === 'flak') {
        this.recoilVx -= Math.cos(this.angle) * 75;
        this.recoilVy -= Math.sin(this.angle) * 75;
      } else if (activeGun === 'rail') {
        this.recoilVx -= Math.cos(this.angle) * 45;
        this.recoilVy -= Math.sin(this.angle) * 45;
      }
      this.recoilFlashTimer = activeGun === 'flak' ? 0.085 : 0.065;
      this.recoilWeaponColor =
        activeGun === 'rail'
          ? '#00ffe5'
          : activeGun === 'flak'
            ? '#ff8822'
            : this.weaponMode === 'seeker'
              ? '#a855f7'
              : '#ffbe4d';

      callbacks.onShoot(this._buildShotPattern(input.combo || 0));
    }

    // Overcharge Charged Shot Mode (Wave 5 Milestone or Rare card): hold fire to charge a heavy blast
    if (this.overchargeMode) {
      if (input.fireHeld) {
        this.overchargeChargeTimer = (this.overchargeChargeTimer || 0) + dt;
        if (this.overchargeChargeTimer >= 2.0) {
          this.overchargeChargeTimer = 0;
          callbacks.onOverchargeBlast?.(this._buildOverchargeShot());
        }
      } else if ((this.overchargeChargeTimer || 0) >= 0.7) {
        this.overchargeChargeTimer = 0;
        callbacks.onOverchargeBlast?.(this._buildOverchargeShot());
      } else {
        this.overchargeChargeTimer = Math.max(0, (this.overchargeChargeTimer || 0) - dt * 2);
      }
    }

    // Homing missiles salvo while missile bonus is active
    if (input.fireHeld && this.missileTimer > 0 && this.missileCooldown <= 0) {
      this.missileCooldown = 0.36;
      callbacks.onMissile?.(this._buildMissileSalvo());
    }

    // Continuous piercing laser beam while laser bonus is active
    this.laserActive = Boolean(input.fireHeld && this.laserTimer > 0);
  }

  toggleWeapon() {
    const modes = ['bullet', 'laser', 'shotgun', 'seeker'];
    let cur = this.weaponMode;
    if (cur === 'vulcan') cur = 'bullet';
    if (cur === 'rail') cur = 'laser';
    if (cur === 'flak') cur = 'shotgun';
    const curIdx = modes.indexOf(cur);
    this.weaponMode = modes[(curIdx + 1) % modes.length];
    return this.weaponMode;
  }

  get weaponModeLabel() {
    if (this.laserTimer > 0) return 'MEGA LASER';
    if (this.weaponMode === 'flak' || this.weaponMode === 'shotgun') return 'PLASMA FLAK';
    if (this.weaponMode === 'rail' || this.weaponMode === 'laser') return 'ARC RAIL BEAM';
    if (this.weaponMode === 'seeker') return 'PLASMA SEEKER';
    return 'KINETIC VULCAN';
  }

  getWavePowerScale() {
    // Tapered wave scaling so late sectors stay challenging while meeting W28 baseline firepower
    const wOff = Math.max(0, (this.currentWave || 1) - 1);
    return 1 + Math.min(18, wOff) * 0.045 + Math.max(0, wOff - 18) * 0.020;
  }

  getBossPowerScale() {
    // +2% Hero Bullets & Ship Firepower per Boss eliminated by user
    return 1 + (this.bossKillPowerStacks || 0) * 0.02;
  }

  applyBossKillFirepowerBoost() {
    this.bossKillPowerStacks = (this.bossKillPowerStacks || 0) + 1;
    return this.getBossPowerScale();
  }

  _buildMicroMissiles() {
    const missileSpeed = Math.round(480 * 1.2);
    const damage = Math.round(22 * this.powerMultiplier * this.getWavePowerScale() * this.getBossPowerScale());
    const missiles = [];
    for (const side of [-1, 1]) {
      const launchAngle = this.angle + side * 0.52;
      const wingX = -Math.sin(this.angle) * side * 13;
      const wingY = Math.cos(this.angle) * side * 13;
      missiles.push({
        x: this.x + wingX,
        y: this.y + wingY,
        vx: Math.cos(launchAngle) * missileSpeed,
        vy: Math.sin(launchAngle) * missileSpeed,
        angle: launchAngle,
        speed: missileSpeed,
        damage,
        isMicro: true,
      });
    }
    return missiles;
  }

  _buildOverchargeShot() {
    const speed = 1040;
    const damage = Math.round(58 * this.powerMultiplier * this.getWavePowerScale() * this.getBossPowerScale());
    const a = this.angle;
    return {
      x: this.x + Math.cos(a) * 18,
      y: this.y + Math.sin(a) * 18,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed,
      angle: a,
      speed,
      damage,
      radius: 10,
      pierce: 3,
      kind: 'laser',
      color: '#ffd700',
    };
  }

  _buildShotPattern(combo = 0) {
    let mode = this.laserTimer > 0 ? 'laser' : this.weaponMode;
    if (mode === 'vulcan') mode = 'bullet';
    if (mode === 'rail') mode = 'laser';
    if (mode === 'flak') mode = 'shotgun';

    const isRail = mode === 'laser';
    const isFlak = mode === 'shotgun';
    const isSeeker = mode === 'seeker';
    const kind = isRail ? 'laser' : isFlak ? 'shotgun' : isSeeker ? 'seeker' : 'bullet';

    let baseCount = 1 + this.spreadTier + (this.extraSpreadShots || 0); // 1..7
    if (combo >= 20) {
      baseCount += 2;
    } else if (combo >= 10) {
      baseCount += 1;
    }

    const isDouble = this.doubleFireTimer > 0;
    const bulletCount = Math.min(5, isDouble ? baseCount * 2 : baseCount);

    // Bullet speeds increased by +20% (from 0.9x baseline -> 1.08x) for crisp arcade responsiveness
    let boltSpeed = Math.round((820 + this.overdriveTier * 70) * 1.08);
    let baseDamage = 11 + Math.floor(this.overdriveTier * 2.2);
    let spreadStep = 0.085;

    if (isRail) {
      boltSpeed = Math.round((890 + this.overdriveTier * 80) * 1.08);
      baseDamage = 15 + Math.floor(this.overdriveTier * 2.5);
      spreadStep = 0.064;
    } else if (isFlak) {
      boltSpeed = Math.round((740 + this.overdriveTier * 60) * 1.08);
      baseDamage = 17 + Math.floor(this.overdriveTier * 2.8);
      spreadStep = 0.145; // Tighter conical scatter for higher hit rate
    } else if (isSeeker) {
      boltSpeed = Math.round((680 + this.overdriveTier * 60) * 1.08);
      baseDamage = 13 + Math.floor(this.overdriveTier * 2.4);
      spreadStep = 0.105;
    }

    const isAscended = (this.spreadTier || 0) >= 4 && (this.overdriveTier || 0) >= 3;
    const damage = Math.round(baseDamage * this.powerMultiplier * this.getWavePowerScale() * this.getBossPowerScale() * (isAscended ? 1.08 : 1.0));
    // Multi-stream spread concentration falloff: wide fans clear crowds without multiplying raw DPS 5x
    const multiScale = bulletCount <= 1 ? 1.0 : bulletCount === 2 ? 0.84 : bulletCount === 3 ? 0.76 : bulletCount === 4 ? 0.72 : 0.60;
    const fanDamage = Math.max(1, Math.round(damage * multiScale));
    const noseOffset = 18;
    const shots = [];

    // Twin parallel bolts when exactly 2 bullets (vulcan/rail); spread fan for others
    if (bulletCount === 2 && !isFlak) {
      for (const side of [-6, 6]) {
        const perpX = -Math.sin(this.angle) * side;
        const perpY = Math.cos(this.angle) * side;
        shots.push({
          x: this.x + Math.cos(this.angle) * noseOffset + perpX,
          y: this.y + Math.sin(this.angle) * noseOffset + perpY,
          vx: Math.cos(this.angle) * boltSpeed,
          vy: Math.sin(this.angle) * boltSpeed,
          angle: this.angle,
          damage: fanDamage,
          kind,
          isLaser: isRail,
        });
      }
    } else {
      for (let i = 0; i < bulletCount; i++) {
        const offsetIndex = i - (bulletCount - 1) / 2;
        const shotAngle = this.angle + offsetIndex * spreadStep;
        const perpX = -Math.sin(this.angle) * offsetIndex * 5;
        const perpY = Math.cos(this.angle) * offsetIndex * 5;
        shots.push({
          x: this.x + Math.cos(this.angle) * noseOffset + perpX,
          y: this.y + Math.sin(this.angle) * noseOffset + perpY,
          vx: Math.cos(shotAngle) * boltSpeed,
          vy: Math.sin(shotAngle) * boltSpeed,
          angle: shotAngle,
          damage: fanDamage,
          kind,
          isLaser: isRail,
        });
      }
    }

    // Roguelite Perk: Split Shot adds angled side-pellets
    if (this.hasPerk('split_shot')) {
      const splitDmg = Math.max(4, Math.round(damage * 0.38));
      for (const offset of [-0.28, 0.28]) {
        const splitAngle = this.angle + offset;
        shots.push({
          x: this.x + Math.cos(this.angle) * noseOffset,
          y: this.y + Math.sin(this.angle) * noseOffset,
          vx: Math.cos(splitAngle) * (boltSpeed * 0.95),
          vy: Math.sin(splitAngle) * (boltSpeed * 0.95),
          angle: splitAngle,
          damage: splitDmg,
          kind: 'bullet',
          isLaser: false,
        });
      }
    }

    // Weapon Ascension Overclock (spreadTier >= 4 && overdriveTier >= 3): adds helical cyan-gold prism lance
    if (isAscended) {
      const prismSpeed = Math.round(boltSpeed * 1.16);
      shots.push({
        x: this.x + Math.cos(this.angle) * (noseOffset + 4),
        y: this.y + Math.sin(this.angle) * (noseOffset + 4),
        vx: Math.cos(this.angle) * prismSpeed,
        vy: Math.sin(this.angle) * prismSpeed,
        angle: this.angle,
        damage: Math.round(damage * 0.85),
        kind: isRail ? 'laser' : kind,
        isLaser: isRail,
        isAscended: true,
        color: '#7df9ff',
      });
    }

    // Apply Piercing Core, Piercing Rounds, Rail Lance, Ascension & Crit Matrix traits
    const hasPierce = this.hasPerk('piercing_core');
    const totalPierce = (hasPierce ? 1 : 0) + (this.extraPierce || 0) + (isAscended ? 1 : 0);
    const hasCrit = this.hasPerk('crit_matrix');
    for (const s of shots) {
      if (isAscended) {
        s.isAscended = true;
        if (!s.color) s.color = '#7df9ff';
      }
      if (totalPierce > 0 && !s.isLaser) {
        s.pierce = totalPierce;
      }
      if (hasCrit && Math.random() < 0.18) {
        s.damage = Math.round(s.damage * 2.5);
        s.isCrit = true;
      }
    }

    return shots;
  }

  _buildMissileSalvo() {
    const missileSpeed = Math.round(520 * 1.2);
    const damage = Math.round(34 * this.powerMultiplier * this.getWavePowerScale() * this.getBossPowerScale());
    const missiles = [];
    for (const side of [-1, 1]) {
      const launchAngle = this.angle + side * 0.42;
      const wingX = -Math.sin(this.angle) * side * 12;
      const wingY = Math.cos(this.angle) * side * 12;
      missiles.push({
        x: this.x + wingX,
        y: this.y + wingY,
        vx: Math.cos(launchAngle) * missileSpeed,
        vy: Math.sin(launchAngle) * missileSpeed,
        angle: launchAngle,
        speed: missileSpeed,
        damage,
      });
    }
    return missiles;
  }

  /**
   * Apply damage to player if not invulnerable. Returns true if damage was taken.
   * @param {number} amount
   */
  takeDamage(amount) {
    if (this.isInvulnerable) return false;
    let effDamage = amount;
    if (this.skin === 'crimson') {
      effDamage = Math.max(1, Math.round(amount * 0.9)); // Titan 10% kinetic damage reduction
    }
    if ((this.collisionDamageMult || 1.0) !== 1.0 && arguments[1] === true) {
      effDamage = Math.max(1, Math.round(effDamage * this.collisionDamageMult));
    }
    // Wave Armor Damage Resistance (W5+: +10% up to +22%) + Late-Wave Armor Scaling
    const lifeProg = this.getLifeProgression(this.currentWave || 1);
    if (lifeProg.dmgRes > 0) {
      effDamage = Math.max(1, Math.round(effDamage * (1 - lifeProg.dmgRes)));
    }
    if ((this.currentWave || 1) > 12) {
      const waveArmor = 1 / (1 + ((this.currentWave || 1) - 12) * 0.035);
      effDamage = Math.max(1, Math.round(effDamage * waveArmor));
    }
    this.hp = Math.max(0, this.hp - effDamage);
    this.invulnTimer = Player.HIT_INVULN_DURATION;
    this.hitFlashTimer = 0.18;

    // Late-game W36+ Emergency Shield when HP drops below 20% (once per wave)
    if (
      this.hp > 0 &&
      this.hp < this.maxHp * 0.20 &&
      lifeProg.emergencyShield &&
      this._emergencyShieldUsedWave !== (this.currentWave || 1)
    ) {
      this._emergencyShieldUsedWave = this.currentWave || 1;
      this.activateAtomShield(1.8);
      this.lastWaveEmergencyShield = true;
    } else {
      this.lastWaveEmergencyShield = false;
    }

    // Emergency Repair Hangar Passive (once per run: auto +30 HP when <= 15% HP)
    if (
      this.hp > 0 &&
      this.hp <= this.maxHp * 0.15 &&
      !this.emergencyRepairUsed &&
      Array.isArray(this.hangarPassives) &&
      this.hangarPassives.includes('emergency_repair')
    ) {
      this.emergencyRepairUsed = true;
      this.hp = Math.min(this.maxHp, this.hp + 30);
      this.lastEmergencyHeal = 30;
    } else {
      this.lastEmergencyHeal = 0;
    }

    // Automatically redeem held life when HP drops below 100% capacity
    let redeemed = 0;
    if ((this.storedHp || 0) > 0 && this.hp < this.maxHp) {
      redeemed = this.redeemStoredHp();
    }
    this.lastRedeemedHp = redeemed;
    return true;
  }

  /**
   * Apply stackable power-up (+25% fire power on every bonus).
   * @param {'spread'|'overdrive'|'shield'|'health'|'double'|'missile'|'laser'|'bomb'} type
   * @returns {{label: string, bonusScore: number, triggerBomb?: boolean}}
   */
  applyPowerUp(type, currentWave = null) {
    const isEarlyCurve = typeof currentWave === 'number' && currentWave > 0 && currentWave <= 4;
    const pwrGain = isEarlyCurve ? 0.15 : 0.25;
    const pwrCap = isEarlyCurve ? (currentWave <= 2 ? 2.0 : 2.35) : 2.75;
    this.powerMultiplier = Math.min(pwrCap, Math.round((this.powerMultiplier + pwrGain) * 100) / 100);
    const pwrTag = `+${Math.round(pwrGain * 100)}% PWR`;

    if (type === 'spread') {
      if (this.spreadTier < 4) {
        this.spreadTier += 1;
        return { label: `SPREAD LV.${this.spreadTier + 1} (${pwrTag})`, bonusScore: 100 };
      }
      return { label: `SPREAD MAX (${pwrTag})`, bonusScore: 300 };
    }
    if (type === 'overdrive') {
      if (this.overdriveTier < 4) {
        this.overdriveTier += 1;
        return { label: `OVERDRIVE LV.${this.overdriveTier + 1} (${pwrTag})`, bonusScore: 100 };
      }
      return { label: `OVERDRIVE MAX (${pwrTag})`, bonusScore: 300 };
    }
    if (type === 'shield') {
      const r = this.heal(38);
      if (r.excess > 0) {
        return {
          label: 'SHIELD FULL +⬡ BONUS',
          bonusScore: 100,
          creditsBonus: Math.max(5, Math.round(r.excess * 0.25)),
          isFullHealBonus: true,
        };
      }
      return { label: `SHIELD +${Math.round(r.healed)} (${pwrTag})`, bonusScore: 75 };
    }
    if (type === 'health') {
      const healAmount = Math.round(this.maxHp * 0.5);
      const r = this.heal(healAmount);
      if (r.excess > 0) {
        return {
          label: 'LIFE FULL +⬡ BONUS',
          bonusScore: 150,
          creditsBonus: Math.max(5, Math.round(r.excess * 0.3)),
          isFullHealBonus: true,
        };
      }
      return { label: `LIFE +${Math.round((100 * r.healed) / Math.max(1, this.maxHp))}% (${pwrTag})`, bonusScore: 150 };
    }
    if (type === 'double') {
      // Fixed 30s multi-fire window: never stacks past 30s
      this.doubleFireTimer = Player.MULTI_FIRE_DURATION;
      this._multiFireWasActive = true;
      this._multiFireWarnLastSec = 0;
      return { label: `2X BULLETS · ${Player.MULTI_FIRE_DURATION}s`, bonusScore: 150 };
    }
    if (type === 'missile') {
      this.missileTimer = Math.min(16, this.missileTimer + 8.0);
      return { label: `MISSILES (${pwrTag})`, bonusScore: 180 };
    }
    if (type === 'laser') {
      this.laserTimer = Math.min(12, this.laserTimer + 6.0);
      return { label: `MEGA LASER (${pwrTag})`, bonusScore: 180 };
    }
    if (type === 'bomb') {
      const waveNum = Math.max(1, Number(this.currentWave) || 1);
      const cap = this.getMaxAtomCharges(waveNum);
      const budgetCap = this.getAtomWaveBudgetCap(waveNum);
      if ((this.atomWaveUsed || 0) + (this.nukeCount || 0) >= budgetCap) {
        return {
          label: `⚛ MAX ${budgetCap}/WAVE (+350 PTS)`,
          bonusScore: 350,
          creditsBonus: 20,
          triggerBomb: false,
          storedBomb: false,
        };
      }
      if ((this.nukeCount || 0) >= cap) {
        return {
          label: `⚛ ATOM FULL (${cap}/${cap} +350 PTS)`,
          bonusScore: 350,
          creditsBonus: 20,
          triggerBomb: false,
          storedBomb: false,
        };
      }
      this.nukeCount = Math.min(cap, (this.nukeCount || 0) + 1);
      this.atomCooldown = Math.min(this.atomCooldown || 0, 1.0);
      return {
        label: `⚛ ATOM BOMB STORED (x${this.nukeCount})`,
        bonusScore: 350,
        triggerBomb: false,
        storedBomb: true,
      };
    }
    if (type === 'coin') {
      return {
        label: '+15 CREDITS',
        bonusScore: 100,
        creditsBonus: 15,
        isCoin: true,
      };
    }
    if (type === 'magnet') {
      this.magnetBoostTimer = Math.max(this.magnetBoostTimer || 0, 10.0);
      return {
        label: 'ORB MAGNET (10s)',
        bonusScore: 150,
        isMagnet: true,
      };
    }
    if (type === 'speed') {
      this.speedBoostTimer = Math.max(this.speedBoostTimer || 0, 8.0);
      return {
        label: 'SPEED BOOST (8s)',
        bonusScore: 150,
        isSpeed: true,
      };
    }
    if (type === 'drone') {
      if ((this.wingmanDrones || 0) < 2) {
        this.wingmanDrones = (this.wingmanDrones || 0) + 1;
        return {
          label: `🛸 ESCORT DRONE (${this.wingmanDrones}/2)`,
          bonusScore: 250,
          isDrone: true,
        };
      }
      this.overchargeTimer = Math.max(this.overchargeTimer || 0, 5.0);
      return {
        label: '🛸 DRONE OVERCHARGE (+500 PTS)',
        bonusScore: 500,
        isDrone: true,
      };
    }
    if (type === 'bait_core') {
      this.powerMultiplier = Math.min(2.75, Math.round((this.powerMultiplier + 0.25) * 100) / 100);
      if (this.overdriveTier < 4) this.overdriveTier += 1;
      return {
        label: `⚠ RISK CORE (+50% PWR // AMBUSH!)`,
        bonusScore: 600,
        isRiskBait: true,
      };
    }
    return { label: `POWER UP (${pwrTag})`, bonusScore: 100 };
  }
}

function lerpAngle(current, target, t) {
  if (!Number.isFinite(current) || !Number.isFinite(target)) return Number.isFinite(target) ? target : -Math.PI / 2;
  const diff = Math.atan2(Math.sin(target - current), Math.cos(target - current));
  return current + diff * t;
}
