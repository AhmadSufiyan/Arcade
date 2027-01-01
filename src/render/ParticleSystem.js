import { ObjectPool } from '../engine/ObjectPool.js';

/**
 * Data-driven weapon visual feedback profiles (Spec C1).
 * Preserves color identity even when particle counts are scaled on Low VFX.
 */
export const WEAPON_FEEDBACK_PROFILES = {
  standard: { hitColor: '#38f2ff', hitCount: 5, hitSpeed: 170, hitSize: 1.4, hitstopSec: 0 },
  bullet: { hitColor: '#38f2ff', hitCount: 5, hitSpeed: 170, hitSize: 1.4, hitstopSec: 0 },
  heavy_cannon: { hitColor: '#fb923c', hitCount: 9, hitSpeed: 230, hitSize: 2.1, hitstopSec: 0.055 },
  twin_linked: { hitColor: '#7df9ff', hitCount: 7, hitSpeed: 185, hitSize: 1.5, hitstopSec: 0.02 },
  spread_shot: { hitColor: '#ff8822', hitCount: 8, hitSpeed: 205, hitSize: 1.6, hitstopSec: 0.025 },
  shotgun: { hitColor: '#ff8822', hitCount: 8, hitSpeed: 205, hitSize: 1.6, hitstopSec: 0.025 },
  rail_lance: { hitColor: '#00ffe5', hitCount: 10, hitSpeed: 260, hitSize: 1.9, hitstopSec: 0.06 },
  laser: { hitColor: '#00ffe5', hitCount: 8, hitSpeed: 240, hitSize: 1.8, hitstopSec: 0.04 },
  seeker: { hitColor: '#c084fc', hitCount: 7, hitSpeed: 195, hitSize: 1.7, hitstopSec: 0.025 },
};

/**
 * Object-pooled VFX manager for sparks, shockwave rings, geometric debris,
 * Phase Dash afterimages, and floating damage/score popups.
 */
export class ParticleSystem {
  constructor() {
    this.performanceMode = false;
    this.vfxBudgetScale = 1.0;
    this.viewportW = 1920;
    this.viewportH = 1200;
    this._glowStamps = new Map();
    this.particles = new ObjectPool(
      () => ({
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 2,
        life: 0,
        maxLife: 0.5,
        color: '#38f2ff',
        drag: 3,
        gravity: 0,
        fade: true,
        kind: 'spark', // 'spark' | 'shard' | 'ray' | 'core' | 'circle' | 'triangle' | 'line'
        angle: 0,
        spin: 0,
      }),
      200,
      480
    );

    this.shockwaves = new ObjectPool(
      () => ({
        x: 0,
        y: 0,
        radius: 10,
        maxRadius: 80,
        life: 0,
        maxLife: 0.35,
        color: '#38f2ff',
        lineWidth: 3,
      }),
      20,
      64
    );

    this.afterimages = new ObjectPool(
      () => ({
        x: 0,
        y: 0,
        angle: 0,
        life: 0,
        maxLife: 0.22,
        color: '#38f2ff',
      }),
      24,
      64
    );

    this.popups = new ObjectPool(
      () => ({
        x: 0,
        y: 0,
        vx: 0,
        vy: -38,
        text: '',
        color: '#ffffff',
        life: 0,
        maxLife: 0.85,
        scale: 1,
        popBounce: false,
        critical: false,
        priority: 'low',
        isCombatText: false,
        isCreditTick: false,
        creditTotal: 0,
      }),
      24,
      48
    );
    this.cleanUiMode = false;
    this.juiceLevel = 'minimal';
    this._lastLowPopupAt = 0;
    this._calloutSuppressUntil = 0;

    this.hitMarkers = new ObjectPool(
      () => ({
        x: 0,
        y: 0,
        life: 0,
        maxLife: 0.16,
        size: 6,
        color: '#38f2ff',
        isKill: false,
      }),
      24,
      64
    );
  }

  setPerformanceMode(enabled) {
    this.performanceMode = !!enabled;
  }

  setVfxBudget(scale) {
    const num = Number(scale);
    this.vfxBudgetScale = Number.isFinite(num) ? Math.max(0.2, Math.min(1.0, num)) : 1.0;
  }

  setViewportBounds(w, h) {
    if (Number.isFinite(w) && w > 0) this.viewportW = w;
    if (Number.isFinite(h) && h > 0) this.viewportH = h;
  }

  _getEffectiveScale() {
    const perfFloor = this.performanceMode ? 0.45 : 1.0;
    return Math.max(0.2, Math.min(1.0, this.vfxBudgetScale * perfFloor));
  }

  _scaleCount(count, minCount = 1) {
    const eff = this._getEffectiveScale();
    if (eff >= 0.98) return count;
    return Math.max(minCount, Math.round(count * eff));
  }

  _isInViewport(x, y, margin = 64) {
    return x >= -margin && y >= -margin && x <= this.viewportW + margin && y <= this.viewportH + margin;
  }

  clear() {
    this.particles.clear();
    this.shockwaves.clear();
    this.afterimages.clear();
    this.popups.clear();
    this.hitMarkers.clear();
  }

  spawnHitMarker(x, y, isCrit = false, color = null) {
    const hm = this.hitMarkers.acquire();
    hm.x = x;
    hm.y = y;
    hm.maxLife = isCrit ? 0.20 : 0.14;
    hm.life = hm.maxLife;
    hm.size = isCrit ? 8.5 : 5.5;
    hm.color = color || (isCrit ? '#facc15' : '#38f2ff');
    hm.isKill = false;
  }

  spawnKillConfirm(x, y, color = '#38f2ff') {
    const hm = this.hitMarkers.acquire();
    hm.x = x;
    hm.y = y;
    hm.maxLife = 0.26;
    hm.life = hm.maxLife;
    hm.size = 10;
    hm.color = color || '#38f2ff';
    hm.isKill = true;
  }

  spawnSparks(x, y, color, count = 10, speed = 220, size = 2.4) {
    if (!this._isInViewport(x, y, 72)) return;
    const finalCount = this._scaleCount(count, 2);
    for (let i = 0; i < finalCount; i++) {
      const p = this.particles.acquire();
      const angle = Math.random() * Math.PI * 2;
      const spd = speed * (0.35 + Math.random() * 0.85);
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * spd;
      p.vy = Math.sin(angle) * spd;
      p.size = size * (0.7 + Math.random() * 0.6);
      p.maxLife = 0.22 + Math.random() * 0.28;
      p.life = p.maxLife;
      p.color = color;
      p.drag = 4.2;
      p.kind = 'spark';
      p.angle = angle;
      p.spin = 0;
    }
  }

  /**
   * Flow State continuous orbital sparks (2.5-3.5px, #00E5FF / #FFFFFF).
   */
  spawnFlowOrbitSpark(x, y) {
    const p = this.particles.acquire();
    const orbitAng = Math.random() * Math.PI * 2;
    const rad = 28 + Math.random() * 14;
    const tangSpeed = 18 + Math.random() * 14;
    p.x = x + Math.cos(orbitAng) * rad;
    p.y = y + Math.sin(orbitAng) * rad;
    p.vx = -Math.sin(orbitAng) * tangSpeed;
    p.vy = Math.cos(orbitAng) * tangSpeed;
    p.size = 2.5 + Math.random();
    p.maxLife = 0.45 + Math.random() * 0.25;
    p.life = p.maxLife;
    p.color = Math.random() < 0.35 ? '#ffffff' : '#00E5FF';
    p.drag = 1.6;
    p.kind = 'spark';
    p.angle = orbitAng;
    p.spin = 0;
  }

  /**
   * Phase Dash perpendicular cyan slash burst (14-18 particles, #7DF9FF).
   */
  spawnDashSlashSparks(x, y, dirX = 0, dirY = -1) {
    const count = this._scaleCount(15, 5);
    const perpX = -dirY;
    const perpY = dirX;
    for (let i = 0; i < count; i++) {
      const p = this.particles.acquire();
      const sign = i % 2 === 0 ? 1 : -1;
      const spd = 40 + Math.random() * 45;
      p.x = x + (Math.random() - 0.5) * 16;
      p.y = y + (Math.random() - 0.5) * 16;
      p.vx = perpX * sign * spd + (Math.random() - 0.5) * 20;
      p.vy = perpY * sign * spd + (Math.random() - 0.5) * 20;
      p.size = 4 + Math.random() * 2;
      p.maxLife = 0.30 + Math.random() * 0.15;
      p.life = p.maxLife;
      p.color = '#7DF9FF';
      p.drag = 3.2;
      p.kind = 'spark';
      p.angle = Math.atan2(p.vy, p.vx);
      p.spin = 0;
    }
  }

  /**
   * Atom bullet shatter particles (5-6 cyan/white shards, fast drag).
   */
  spawnBulletShatter(x, y) {
    if (!this._isInViewport(x, y, 48)) return;
    const count = this._scaleCount(6, 2);
    for (let i = 0; i < count; i++) {
      const p = this.particles.acquire();
      const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
      const spd = 70 + Math.random() * 70;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(ang) * spd;
      p.vy = Math.sin(ang) * spd;
      p.size = 3 + Math.random() * 1.5;
      p.maxLife = 0.30 + Math.random() * 0.18;
      p.life = p.maxLife;
      p.color = i % 2 === 0 ? '#00E5FF' : '#ffffff';
      p.drag = 5.2;
      p.kind = 'shard';
      p.angle = ang;
      p.spin = (Math.random() - 0.5) * 6;
    }
  }

  spawnMuzzleFlash(x, y, angle, weaponKind = 'bullet', color = null) {
    if (this._getEffectiveScale() < 0.35) return;
    const baseCount = weaponKind === 'shotgun' ? 5 : weaponKind === 'laser' ? 3 : weaponKind === 'seeker' ? 3 : 3;
    const flashCount = this._scaleCount(baseCount, 1);
    const spreadSpan = weaponKind === 'shotgun' ? 0.95 : weaponKind === 'laser' ? 0.16 : weaponKind === 'seeker' ? 0.65 : 0.42;
    const col = color || (weaponKind === 'laser' ? '#00ffe5' : weaponKind === 'shotgun' ? '#ff9f1c' : weaponKind === 'seeker' ? '#c084fc' : '#ffe650');
    for (let i = 0; i < flashCount; i++) {
      const p = this.particles.acquire();
      const spread = (Math.random() - 0.5) * spreadSpan;
      const spd = (weaponKind === 'laser' ? 230 : 155) + Math.random() * 120;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle + spread) * spd;
      p.vy = Math.sin(angle + spread) * spd;
      p.size = (weaponKind === 'shotgun' ? 3.0 : weaponKind === 'laser' ? 2.1 : 2.5) + Math.random() * 1.4;
      p.maxLife = (weaponKind === 'laser' ? 0.065 : 0.085) + Math.random() * 0.055;
      p.life = p.maxLife;
      p.color = i === 0 ? '#ffffff' : col;
      p.drag = 6.4;
      p.kind = weaponKind === 'laser' ? 'shard' : 'spark';
      p.angle = angle + spread;
      p.spin = weaponKind === 'seeker' ? (Math.random() - 0.5) * 8 : 0;
    }
  }

  /**
   * Enemy muzzle flash — short, aggressive, color-matched to the shot.
   */
  spawnEnemyMuzzle(x, y, angle, color = '#ff9a3d', intensity = 1) {
    if (this._getEffectiveScale() < 0.28 || !this._isInViewport(x, y, 48)) return;
    const count = this._scaleCount(Math.round(4 * intensity), 2);
    for (let i = 0; i < count; i++) {
      const p = this.particles.acquire();
      const spread = (Math.random() - 0.5) * 0.55;
      const spd = 90 + Math.random() * 140 * intensity;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle + spread) * spd;
      p.vy = Math.sin(angle + spread) * spd;
      p.size = 2.2 + Math.random() * 2.4 * intensity;
      p.maxLife = 0.10 + Math.random() * 0.09;
      p.life = p.maxLife;
      p.color = i % 2 === 0 ? color : '#ffffff';
      p.drag = 5.8;
      p.kind = 'spark';
      p.angle = angle;
      p.spin = 0;
    }
    if (intensity >= 0.85) {
      this.spawnShockwave(x, y, color, 18 + 10 * intensity, 1.6);
    }
  }

  /**
   * Boss bullet spawn burst — denser, theatrical, dual-tone shockwave for heavy patterns.
   */
  spawnBossBulletBurst(x, y, angle, color = '#ff4fd8', kind = 'plasma') {
    if (this._getEffectiveScale() < 0.25 || !this._isInViewport(x, y, 64)) return;
    const isHeavy = kind === 'homing_enemy' || kind === 'droplet' || kind === 'spiral';
    const count = this._scaleCount(isHeavy ? 9 : 6, 3);
    for (let i = 0; i < count; i++) {
      const p = this.particles.acquire();
      const spread = (Math.random() - 0.5) * (isHeavy ? 1.1 : 0.7);
      const spd = 70 + Math.random() * (isHeavy ? 180 : 130);
      p.x = x + (Math.random() - 0.5) * 6;
      p.y = y + (Math.random() - 0.5) * 6;
      p.vx = Math.cos(angle + spread) * spd;
      p.vy = Math.sin(angle + spread) * spd;
      p.size = 2.8 + Math.random() * 3.2;
      p.maxLife = 0.18 + Math.random() * 0.16;
      p.life = p.maxLife;
      p.color = i % 3 === 0 ? '#ffffff' : color;
      p.drag = 4.6;
      p.kind = isHeavy ? 'shard' : 'spark';
      p.angle = angle + spread;
      p.spin = (Math.random() - 0.5) * 8;
    }
    this.spawnShockwave(x, y, color, isHeavy ? 42 : 28, isHeavy ? 2.8 : 2.1);
    if (isHeavy && this._getEffectiveScale() > 0.55) {
      this.spawnShockwave(x, y, '#ffffff', 18, 1.4);
    }
  }

  /**
   * Soft charge-up sparks while an enemy is in pre-fire telegraph.
   */
  spawnPreFireCharge(x, y, color = '#ff385c') {
    if (this._getEffectiveScale() < 0.35 || !this._isInViewport(x, y, 40)) return;
    const count = this._scaleCount(3, 1);
    for (let i = 0; i < count; i++) {
      const p = this.particles.acquire();
      const ang = Math.random() * Math.PI * 2;
      const spd = 25 + Math.random() * 45;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(ang) * spd;
      p.vy = Math.sin(ang) * spd;
      p.size = 1.8 + Math.random() * 1.6;
      p.maxLife = 0.22 + Math.random() * 0.12;
      p.life = p.maxLife;
      p.color = color;
      p.drag = 3.2;
      p.kind = 'spark';
      p.angle = ang;
      p.spin = 0;
    }
  }

  /**
   * Nuclear missile orange-yellow rocket engine exhaust flame & smoke trail.
   */
  spawnRocketPlume(x, y) {
    if (this._getEffectiveScale() < 0.32 || !this._isInViewport(x, y, 48)) return;
    const count = this._scaleCount(3, 1);
    for (let i = 0; i < count; i++) {
      const p = this.particles.acquire();
      const spread = (Math.random() - 0.5) * 0.4;
      const spd = 65 + Math.random() * 85;
      const angle = Math.PI / 2 + spread; // downward plume
      p.x = x + (Math.random() - 0.5) * 4;
      p.y = y;
      p.vx = Math.cos(angle) * spd;
      p.vy = Math.sin(angle) * spd;
      p.size = 2.6 + Math.random() * 2.2;
      p.maxLife = 0.26 + Math.random() * 0.22;
      p.life = p.maxLife;
      p.color = Math.random() > 0.45 ? '#ff7700' : '#ffe100'; // Orange & Yellow
      p.drag = 3.4;
      p.kind = 'spark';
      p.angle = angle;
      p.spin = 0;
    }
  }

  spawnExplosion(x, y, color, scale = 1) {
    if (!this._isInViewport(x, y, 120)) return;
    const sparkCount = this._scaleCount(Math.round(14 * scale), 3);
    this.spawnSparks(x, y, color, sparkCount, 260 * Math.sqrt(scale), 2.6);

    // Geometric hull debris shards
    const shardCount = this._scaleCount(Math.round(5 * scale), 2);
    for (let i = 0; i < shardCount; i++) {
      const p = this.particles.acquire();
      const angle = Math.random() * Math.PI * 2;
      const spd = (90 + Math.random() * 190) * Math.sqrt(scale);
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * spd;
      p.vy = Math.sin(angle) * spd;
      p.size = (4 + Math.random() * 4.5) * Math.min(1.5, scale);
      p.maxLife = 0.35 + Math.random() * 0.35;
      p.life = p.maxLife;
      p.color = color;
      p.drag = 2.6;
      p.kind = 'shard';
      p.angle = Math.random() * Math.PI * 2;
      p.spin = (Math.random() - 0.5) * 14;
    }

    // Shockwave ring
    const sw = this.shockwaves.acquire();
    sw.x = x;
    sw.y = y;
    sw.radius = 6 * scale;
    sw.maxRadius = 56 * scale;
    sw.maxLife = 0.28 + Math.min(0.25, scale * 0.08);
    sw.life = sw.maxLife;
    sw.color = color;
    sw.lineWidth = Math.min(5, 2.2 * scale);
  }

  /**
   * Rich multi-layered enemy kill animation: plasma core flash, starburst rays,
   * dual concentric shockwave rings, spinning hull shards, and luminous sparks.
   */
  spawnKillEffect(x, y, color, scale = 1, isElite = false) {
    this.spawnExplosion(x, y, color, scale);

    // 1. Expanding white-hot plasma flash core
    const core = this.particles.acquire();
    core.x = x;
    core.y = y;
    core.vx = 0;
    core.vy = 0;
    core.size = (isElite ? 28 : 18) * scale;
    core.maxLife = isElite ? 0.28 : 0.2;
    core.life = core.maxLife;
    core.color = isElite ? '#fde047' : color;
    core.drag = 0;
    core.kind = 'core';
    core.angle = 0;
    core.spin = 0;

    // 2. Crisp inner white-hot shockwave ring (contrasts with outer colored ring)
    const innerSw = this.shockwaves.acquire();
    innerSw.x = x;
    innerSw.y = y;
    innerSw.radius = 3 * scale;
    innerSw.maxRadius = (isElite ? 68 : 38) * scale;
    innerSw.maxLife = isElite ? 0.34 : 0.22;
    innerSw.life = innerSw.maxLife;
    innerSw.color = '#ffffff';
    innerSw.lineWidth = Math.min(4, 1.8 * scale);

    // 3. Radiating starburst flare rays
    const baseRays = isElite ? 10 : 6;
    const rayCount = this._scaleCount(baseRays, 2);
    const baseAngle = Math.random() * Math.PI * 2;
    for (let i = 0; i < rayCount; i++) {
      const ray = this.particles.acquire();
      const angle = baseAngle + (i / rayCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.18;
      const spd = (190 + Math.random() * 140) * Math.sqrt(scale);
      ray.x = x;
      ray.y = y;
      ray.vx = Math.cos(angle) * spd;
      ray.vy = Math.sin(angle) * spd;
      ray.size = (isElite ? 18 : 12) * Math.min(1.6, scale);
      ray.maxLife = isElite ? 0.34 : 0.24;
      ray.life = ray.maxLife;
      ray.color = i % 2 === 0 ? '#ffffff' : color;
      ray.drag = 5.2;
      ray.kind = 'ray';
      ray.angle = angle;
      ray.spin = 0;
    }
  }

  spawnLayeredExplosion(x, y, color = '#ff6a00', scale = 1.4, isElite = false) {
    this.spawnKillEffect(x, y, color, scale, isElite);
    if (this._getEffectiveScale() >= 0.45) {
      const emberCount = this._scaleCount(isElite ? 10 : 6, 2);
      for (let i = 0; i < emberCount; i++) {
        const p = this.particles.acquire();
        const a = Math.random() * Math.PI * 2;
        const spd = (45 + Math.random() * 90) * Math.sqrt(scale);
        p.x = x;
        p.y = y;
        p.vx = Math.cos(a) * spd;
        p.vy = Math.sin(a) * spd;
        p.size = 2.2 + Math.random() * 2.0;
        p.maxLife = 0.45 + Math.random() * 0.35;
        p.life = p.maxLife;
        p.color = i % 2 === 0 ? '#fde047' : '#fb923c';
        p.drag = 1.8;
        p.kind = 'circle';
        p.angle = a;
        p.spin = 0;
      }
    }
  }

  /**
   * Silhouette-shatter death dissolve: rotating hull shards + residual plasma flash
   * blending unit color with the current sector/world faction accent.
   */
  spawnDeathDissolve(x, y, radius = 18, color = '#38f2ff', factionColor = null) {
    const scale = this._getEffectiveScale();
    if (scale <= 0.25) return;
    if (!this._isInViewport(x, y, 72)) return;

    const shardCount = this._scaleCount(Math.min(14, Math.max(7, Math.round(radius * 0.45))), 3);
    const secCol = factionColor || color;
    for (let i = 0; i < shardCount; i++) {
      const p = this.particles.acquire();
      const angle = (i / shardCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
      const spd = 60 + Math.random() * 145;
      const rOff = Math.random() * Math.max(4, radius * 0.55);
      p.x = x + Math.cos(angle) * rOff;
      p.y = y + Math.sin(angle) * rOff;
      p.vx = Math.cos(angle) * spd;
      p.vy = Math.sin(angle) * spd;
      p.size = (2.8 + Math.random() * 3.4) * Math.min(1.35, scale);
      p.maxLife = 0.36 + Math.random() * 0.32;
      p.life = p.maxLife;
      p.color = i % 3 === 0 ? secCol : (i % 3 === 1 ? color : '#ffffff');
      p.drag = 2.6;
      p.kind = i % 2 === 0 ? 'triangle' : 'line';
      p.angle = angle;
      p.spin = (Math.random() < 0.5 ? -1 : 1) * (4 + Math.random() * 7);
    }

    const core = this.particles.acquire();
    core.x = x;
    core.y = y;
    core.vx = 0;
    core.vy = 0;
    core.size = Math.max(12, radius * 0.85);
    core.maxLife = 0.28;
    core.life = core.maxLife;
    core.color = secCol;
    core.drag = 0;
    core.kind = 'core';
    core.angle = 0;
    core.spin = 0;
  }

  spawnShockwave(x, y, color, maxRadius = 70, lineWidth = 2.5) {
    const sw = this.shockwaves.acquire();
    sw.x = x;
    sw.y = y;
    sw.radius = 8;
    sw.maxRadius = maxRadius;
    sw.maxLife = 0.32;
    sw.life = sw.maxLife;
    sw.color = color;
    sw.lineWidth = lineWidth;
  }

  /**
   * Radial neon geometric shards (triangles & hexagons) for wave-clear feedback.
   */
  spawnGeometricExplosion(x, y, color = '#00f0ff', count = 22) {
    const finalCount = this._scaleCount(count, 6);
    const palette = [color, '#00ff9d', '#ffffff'];
    for (let i = 0; i < finalCount; i++) {
      const p = this.particles.acquire();
      const angle = (Math.PI * 2 * i) / finalCount + (Math.random() - 0.5) * 0.28;
      const spd = 190 + Math.random() * 240;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * spd;
      p.vy = Math.sin(angle) * spd;
      p.size = 4.2 + Math.random() * 3.8;
      p.maxLife = 0.45 + Math.random() * 0.3;
      p.life = p.maxLife;
      p.color = palette[i % palette.length];
      p.drag = 2.8;
      p.gravity = 0;
      p.fade = true;
      p.kind = i % 3 === 0 ? 'circle' : 'triangle';
      p.angle = angle;
      p.spin = (Math.random() - 0.5) * 11;
    }
  }

  /**
   * High-level convenience APIs matching ParticleManager spec.
   */
  geometricExplosion(x, y, count = 20) {
    this.spawnGeometricExplosion(x, y, '#00f0ff', count);
  }

  shockwave(x, y, maxRadius = 320, color = '#00f0ff') {
    const sw = this.shockwaves.acquire();
    sw.x = x;
    sw.y = y;
    sw.radius = 8;
    sw.maxRadius = maxRadius;
    sw.maxLife = 0.55;
    sw.life = sw.maxLife;
    sw.color = color;
    sw.lineWidth = 7.5;
  }

  speedLines(x, y, angle, count = 7) {
    const finalCount = this._scaleCount(count, 2);
    for (let i = 0; i < finalCount; i++) {
      const spread = (Math.random() - 0.5) * 0.9;
      const a = angle + Math.PI + spread;
      const spd = 290 + Math.random() * 280;
      const p = this.particles.acquire();
      p.x = x + (Math.random() - 0.5) * 18;
      p.y = y + (Math.random() - 0.5) * 18;
      p.vx = Math.cos(a) * spd;
      p.vy = Math.sin(a) * spd;
      p.maxLife = 0.2 + Math.random() * 0.18;
      p.life = p.maxLife;
      p.size = 6 + Math.random() * 7;
      p.color = '#00f0ff';
      p.drag = 5.2;
      p.gravity = 0;
      p.fade = true;
      p.kind = 'line';
      p.angle = a;
      p.spin = 0;
    }
  }

  hitSparks(x, y, angle = 0, count = 6) {
    const finalCount = this.performanceMode ? Math.max(2, Math.round(count * 0.5)) : count;
    for (let i = 0; i < finalCount; i++) {
      const spread = (Math.random() - 0.5) * 1.3;
      const a = angle + spread;
      const spd = 130 + Math.random() * 240;
      const p = this.particles.acquire();
      p.x = x;
      p.y = y;
      p.vx = Math.cos(a) * spd;
      p.vy = Math.sin(a) * spd;
      p.maxLife = 0.22 + Math.random() * 0.22;
      p.life = p.maxLife;
      p.size = 2 + Math.random() * 2.2;
      p.color = '#ffffff';
      p.drag = 6.2;
      p.gravity = 0;
      p.fade = true;
      p.kind = 'spark';
      p.angle = a;
      p.spin = 0;
    }
  }

  enemyDeath(x, y) {
    const count = this.performanceMode ? 4 : 8;
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const spd = 100 + Math.random() * 200;
      const p = this.particles.acquire();
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * spd;
      p.vy = Math.sin(angle) * spd;
      p.maxLife = 0.35 + Math.random() * 0.3;
      p.life = p.maxLife;
      p.size = 2.8 + Math.random() * 3;
      p.color = Math.random() > 0.5 ? '#00f0ff' : '#ff2d95';
      p.drag = 4.2;
      p.gravity = 0;
      p.fade = true;
      p.kind = Math.random() > 0.5 ? 'triangle' : 'circle';
      p.angle = angle;
      p.spin = (Math.random() - 0.5) * 10;
    }
  }

  nearMiss(x, y) {
    const count = this.performanceMode ? 3 : 7;
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const spd = 85 + Math.random() * 145;
      const p = this.particles.acquire();
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * spd;
      p.vy = Math.sin(angle) * spd;
      p.maxLife = 0.32 + Math.random() * 0.2;
      p.life = p.maxLife;
      p.size = 2.5;
      p.color = i % 2 === 0 ? '#ffe66d' : '#38f2ff';
      p.drag = 5.2;
      p.gravity = 0;
      p.fade = true;
      p.kind = 'spark';
      p.angle = angle;
      p.spin = 0;
    }
  }

  thruster(x, y, angle, strength = 1) {
    if (this.performanceMode || Math.random() > 0.45) return;
    const a = angle + Math.PI + (Math.random() - 0.5) * 0.5;
    const spd = (90 + Math.random() * 120) * strength;
    const p = this.particles.acquire();
    p.x = x;
    p.y = y;
    p.vx = Math.cos(a) * spd;
    p.vy = Math.sin(a) * spd;
    p.maxLife = 0.15 + Math.random() * 0.15;
    p.life = p.maxLife;
    p.size = 1.6 + Math.random() * 2;
    p.color = '#00f0ff';
    p.drag = 5.5;
    p.gravity = 0;
    p.fade = true;
    p.kind = 'circle';
    p.angle = a;
    p.spin = 0;
  }

  spawnAfterimage(x, y, angle, color = '#38f2ff') {
    if (this.performanceMode && this.afterimages.active.length >= 8) return;
    const a = this.afterimages.acquire();
    a.x = x;
    a.y = y;
    a.angle = angle;
    a.maxLife = 0.24;
    a.life = a.maxLife;
    a.color = color;
  }

  setCleanUiMode(on) {
    this.cleanUiMode = Boolean(on);
  }

  setJuiceLevel(level) {
    if (level === 'full' || level === 'balanced' || level === 'minimal' || level === 'off') {
      this.juiceLevel = level;
    } else {
      this.juiceLevel = 'minimal';
    }
  }

  notifyCalloutActive(durationSec = 0.45) {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this._calloutSuppressUntil = Math.max(this._calloutSuppressUntil || 0, now + Math.max(0.2, durationSec) * 1000);
    for (let i = 0; i < this.popups.active.length; i++) {
      const p = this.popups.active[i];
      if (!p.critical && !p.isCombatText) {
        p.life = Math.min(p.life, 0.22);
      }
    }
  }

  fadeForDraft() {
    this.popups.clear();
    for (const p of this.particles.active) {
      p.life = Math.min(p.life, 0.16);
    }
    for (const sw of this.shockwaves.active) {
      sw.life = Math.min(sw.life, 0.18);
    }
  }

  spawnPopup(x, y, text, color = '#ffffff', scale = 1, opts = {}) {
    const label = String(text || '');
    const isCombatText = Boolean(opts.isCombatText);
    const isCritical =
      opts.priority === 'critical' ||
      opts.priority === 'high' ||
      /CORE EXPOSED|DEFUSED|SAVED BY|PARRY|SHIELD BROKEN|LAST STAND|EMERGENCY REPAIR|LIFE|EXTRA|CADET SHIELD|MAX 1\/WAVE/i.test(label);
    const isMedium =
      !isCritical &&
      (opts.priority === 'medium' ||
        /NEAR MISS|PERFECT DODGE|CANCEL|GRAZE|OVERDRIVE|LASER|MISSILE|HULL|DISCIPLINE|POWER UP|SHIELD UP/i.test(label));
    const isLowPriority =
      !isCritical &&
      !isMedium &&
      (opts.priority === 'low' ||
        !opts.priority ||
        /MEGA WIPE|RANK |POINT BLANK|FORMATION|COMBO FEVER|TSAR DETONATION|^\+\d/i.test(label));
    const priority = isCritical ? 'high' : isMedium ? 'medium' : 'low';

    // Clean UI mode suppresses decorative score/rank banners & minor callouts during combat
    if (this.cleanUiMode && !isCritical) {
      return;
    }

    // Consolidate consecutive non-combat credit/score ticks before throttling so earnings merge cleanly without new popups
    const creditMatch = !isCombatText && !isCritical
      ? label.trim().match(/^\+(\d+)\s*(CR|CREDITS|PTS)?$/i)
      : null;
    if (creditMatch && this.juiceLevel !== 'off' && this.juiceLevel !== 'minimal') {
      const addVal = parseInt(creditMatch[1], 10) || 0;
      const unitRaw = (creditMatch[2] || '').toUpperCase();
      const unitLabel = unitRaw === 'PTS' ? 'PTS' : 'CREDITS';
      for (let i = this.popups.active.length - 1; i >= 0; i--) {
        const existing = this.popups.active[i];
        if (existing.isCreditTick && existing.life > 0.18 && existing.creditUnit === unitLabel) {
          existing.creditTotal = (existing.creditTotal || 0) + addVal;
          existing.text = `+${existing.creditTotal} ${unitLabel}`;
          existing.maxLife = Math.max(existing.maxLife, 0.9);
          existing.life = existing.maxLife;
          existing.scale = Math.min(1.22, Math.max(existing.scale, scale) + 0.04);
          return;
        }
      }
    }

    // 4-Level Juice Intensity filter (full | balanced | minimal | off)
    if (!isCritical && !isCombatText) {
      if (this.juiceLevel === 'off') return;
      if (this.juiceLevel === 'minimal' && isLowPriority) return;
      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (isLowPriority && nowMs < (this._calloutSuppressUntil || 0) && !opts.bypassThrottle) {
        return;
      }
      if (isLowPriority && this.juiceLevel !== 'full' && !opts.bypassThrottle) {
        if (this._lastLowPopupAt > 0 && nowMs - this._lastLowPopupAt < 500) {
          return;
        }
        this._lastLowPopupAt = nowMs;
      }
    }

    // Cap simultaneous non-combat popup characters so narrow screens never visually clog
    if (!isCritical && !isCombatText) {
      const glyphCap = (this.viewportW || 640) <= 560 ? 72 : 120;
      let liveGlyphs = 0;
      for (let i = 0; i < this.popups.active.length; i++) {
        if (!this.popups.active[i].isCombatText) {
          liveGlyphs += (this.popups.active[i].text || '').length;
        }
      }
      if (liveGlyphs + label.length > glyphCap) {
        return;
      }
    }

    // When high-priority event arrives, accelerate fade-out on low-priority banners
    if (isCritical) {
      for (let i = 0; i < this.popups.active.length; i++) {
        const p = this.popups.active[i];
        if (!p.critical && !p.isCombatText) {
          p.life = Math.min(p.life, 0.22);
        }
      }
    }

    // Duration tuned per priority tier (when not explicitly overridden)
    const defaultDur = isCritical ? 1.95 : isMedium ? 1.2 : 0.78;
    let tunedMaxLife = opts.maxLife ?? defaultDur;

    // Spatial feedback strip zoning: keep low-priority banner text in dedicated upper strip
    // away from center ship hitbox & enemy approach lanes (leave combat numbers in-world)
    let spawnX = x;
    let spawnY = y;
    let spawnVy = opts.vy ?? (isLowPriority && !isCombatText ? -14 : -44);
    if (!isCombatText && isLowPriority && !opts.keepY) {
      const vw = this.viewportW || 640;
      const vh = this.viewportH || 640;
      spawnX = Math.max(96, Math.min(vw - 96, vw * 0.5 + (Math.random() - 0.5) * 90));
      spawnY = Math.max(76, Math.min(Math.max(116, vh - 120), 86 + (this.popups.active.length % 2) * 18));
    } else if (!opts.keepY) {
      const vh = this.viewportH || 640;
      spawnY = Math.max(74, Math.min(Math.max(120, vh - 110), spawnY));
    }

    // M2: Vertical anti-stacking stagger & density fade-out so concurrent popups remain legible
    for (let s = 0; s < 3; s++) {
      let clash = false;
      for (let i = 0; i < this.popups.active.length; i++) {
        const existing = this.popups.active[i];
        if (Math.abs(existing.x - spawnX) < 52 && Math.abs(existing.y - spawnY) < 18) {
          clash = true;
          break;
        }
      }
      if (!clash) break;
      spawnY = Math.max(54, spawnY - 18);
    }
    if (this.popups.active.length >= 6 && !isCritical) {
      tunedMaxLife *= 0.72;
    }

    // Enforce strict F5 concurrency cap (<= 2 ship-local / non-combat floats; oldest fades/recycles first)
    const isCompactViewport = (this.viewportW || 640) <= 560;
    const maxNonCombat = 2;
    if (!isCombatText) {
      let liveNonCombat = 0;
      let oldestLowIdx = -1;
      let oldestAnyIdx = -1;
      for (let i = 0; i < this.popups.active.length; i++) {
        const p = this.popups.active[i];
        if (!p.isCombatText) {
          liveNonCombat += 1;
          if (oldestAnyIdx < 0 || p.life < this.popups.active[oldestAnyIdx].life) {
            oldestAnyIdx = i;
          }
          if (!p.critical && (oldestLowIdx < 0 || p.life < this.popups.active[oldestLowIdx].life)) {
            oldestLowIdx = i;
          }
        }
      }
      if (liveNonCombat >= maxNonCombat) {
        const replaceIdx = oldestLowIdx >= 0 ? oldestLowIdx : oldestAnyIdx;
        if (replaceIdx >= 0) {
          const recycled = this.popups.active[replaceIdx];
          recycled.x = spawnX;
          recycled.y = spawnY;
          recycled.vx = opts.vx ?? 0;
          recycled.vy = spawnVy;
          recycled.text = creditMatch ? `+${parseInt(creditMatch[1], 10) || 0} ${creditMatch[2]?.toUpperCase() === 'PTS' ? 'PTS' : 'CREDITS'}` : label;
          recycled.color = color;
          recycled.maxLife = tunedMaxLife;
          recycled.life = tunedMaxLife;
          recycled.scale = scale;
          recycled.popBounce = Boolean(opts.popBounce);
          recycled.critical = isCritical;
          recycled.priority = priority;
          recycled.isCombatText = false;
          recycled.isCreditTick = Boolean(creditMatch);
          recycled.creditUnit = creditMatch ? (creditMatch[2]?.toUpperCase() === 'PTS' ? 'PTS' : 'CREDITS') : '';
          recycled.creditTotal = creditMatch ? (parseInt(creditMatch[1], 10) || 0) : 0;
          return;
        }
      }
    }

    const maxAllowed = isCompactViewport ? 6 : 12;
    if (this.popups.active.length >= maxAllowed) {
      let oldestIdx = -1;
      for (let i = 0; i < this.popups.active.length; i++) {
        if (!this.popups.active[i].critical && (oldestIdx < 0 || this.popups.active[i].life < this.popups.active[oldestIdx].life)) {
          oldestIdx = i;
        }
      }
      if (oldestIdx < 0) oldestIdx = 0;
      const recycled = this.popups.active[oldestIdx];
      recycled.x = spawnX;
      recycled.y = spawnY;
      recycled.vx = opts.vx ?? 0;
      recycled.vy = spawnVy;
      recycled.text = label;
      recycled.color = color;
      recycled.maxLife = tunedMaxLife;
      recycled.life = tunedMaxLife;
      recycled.scale = scale;
      recycled.popBounce = Boolean(opts.popBounce);
      recycled.critical = isCritical;
      recycled.priority = priority;
      recycled.isCombatText = isCombatText;
      recycled.isCreditTick = false;
      recycled.creditTotal = 0;
      return;
    }
    const pop = this.popups.acquire();
    pop.x = spawnX;
    pop.y = spawnY;
    pop.vx = opts.vx ?? 0;
    pop.vy = spawnVy;
    pop.text = creditMatch ? `+${parseInt(creditMatch[1], 10) || 0} ${creditMatch[2]?.toUpperCase() === 'PTS' ? 'PTS' : 'CREDITS'}` : label;
    pop.color = color;
    pop.maxLife = tunedMaxLife;
    pop.life = tunedMaxLife;
    pop.scale = scale;
    pop.popBounce = Boolean(opts.popBounce);
    pop.critical = isCritical;
    pop.priority = priority;
    pop.isCombatText = isCombatText;
    pop.isCreditTick = Boolean(creditMatch);
    pop.creditUnit = creditMatch ? (creditMatch[2]?.toUpperCase() === 'PTS' ? 'PTS' : 'CREDITS') : '';
    pop.creditTotal = creditMatch ? (parseInt(creditMatch[1], 10) || 0) : 0;
  }

  /**
   * Pooled floating combat text supporting damage types and accessibility modes
   * ('full' | 'simple' | 'off').
   */
  spawnCombatText(x, y, text, { kind = 'normal', mode = 'full', scale = 1, numericAmount = null } = {}) {
    if (mode === 'off') return;
    // Anti-stacking Y nudge so rapid numbers on the same target stay readable
    let drawY = y;
    let stackOffset = 0;
    for (const existing of this.popups.active) {
      if (Math.abs(existing.x - x) < 24 && Math.abs(existing.y - drawY) < 13) {
        stackOffset += 13;
        if (stackOffset >= 39) break;
      }
    }
    drawY -= stackOffset;

    if (mode === 'simple') {
      this.spawnPopup(x, drawY, String(text), '#ffffff', 0.92, { maxLife: 0.68, vy: -38, isCombatText: true });
      return;
    }
    // Damage-band scaling (<10 small, 10-49 normal, >=50 large) + 1.4x crit multiplier (Spec A3)
    const bandMult = typeof numericAmount === 'number' && Number.isFinite(numericAmount)
      ? (numericAmount < 10 ? 0.88 : numericAmount >= 50 ? 1.18 : 1.0)
      : 1.0;
    const effScale = scale * bandMult;
    if (kind === 'crit') {
      this.spawnPopup(x, drawY, String(text), '#facc15', Math.max(effScale * 1.15, 1.38), {
        vx: (Math.random() - 0.5) * 20,
        vy: -56,
        maxLife: 0.95,
        popBounce: true,
        isCombatText: true,
      });
    } else if (kind === 'overkill') {
      this.spawnPopup(x, drawY, String(text), '#fb923c', Math.max(effScale * 1.25, 1.52), {
        vx: (Math.random() - 0.5) * 16,
        vy: -60,
        maxLife: 1.0,
        popBounce: true,
        isCombatText: true,
      });
    } else if (kind === 'shield') {
      this.spawnPopup(x, drawY, String(text), '#00d4ff', Math.min(1.12, effScale * 0.95), {
        vx: (Math.random() - 0.5) * 24,
        vy: -36,
        isCombatText: true,
        maxLife: 0.58,
      });
    } else if (kind === 'glance') {
      this.spawnPopup(x, drawY, String(text), '#94a3b8', 0.8, {
        vx: 0,
        vy: -10,
        maxLife: 0.42,
        isCombatText: true,
      });
    } else if (kind === 'heal') {
      this.spawnPopup(x, drawY, String(text), '#42ff9e', effScale, { vy: -34, maxLife: 0.88, isCombatText: true });
    } else {
      this.spawnPopup(x, drawY, String(text), '#f8fafc', effScale, {
        vx: (Math.random() - 0.5) * 28,
        vy: -42,
        maxLife: 0.74,
        isCombatText: true,
      });
    }
  }

  update(dt) {
    this.particles.update((p) => {
      p.life -= dt;
      if (p.life <= 0) return false;
      const damp = Math.exp(-p.drag * dt);
      p.vx *= damp;
      p.vy *= damp;
      if (p.gravity) p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.angle += p.spin * dt;
      return true;
    });

    this.shockwaves.update((sw) => {
      sw.life -= dt;
      if (sw.life <= 0) return false;
      const progress = 1 - sw.life / sw.maxLife;
      sw.radius = sw.maxRadius * (1 - Math.pow(1 - progress, 2.4));
      return true;
    });

    this.afterimages.update((a) => {
      a.life -= dt;
      return a.life > 0;
    });

    this.popups.update((pop) => {
      pop.life -= dt;
      if (pop.life <= 0) return false;
      pop.x += (pop.vx || 0) * dt;
      pop.vx = (pop.vx || 0) * Math.exp(-3.2 * dt);
      pop.y += pop.vy * dt;
      pop.vy *= Math.exp(-1.8 * dt);
      return true;
    });

    this.hitMarkers.update((hm) => {
      hm.life -= dt;
      return hm.life > 0;
    });
  }

  _getGlowStamp(color) {
    if (this._glowStamps.has(color)) return this._glowStamps.get(color);
    if (typeof document === 'undefined' || this._glowStamps.size >= 14) return null;
    try {
      const stamp = document.createElement('canvas');
      stamp.width = 32;
      stamp.height = 32;
      const sctx = stamp.getContext?.('2d');
      if (!sctx || typeof sctx.createRadialGradient !== 'function') return null;
      const g = sctx.createRadialGradient(16, 16, 0, 16, 16, 16);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.45, color || '#38f2ff');
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      sctx.fillStyle = g;
      sctx.fillRect(0, 0, 32, 32);
      this._glowStamps.set(color, stamp);
      return stamp;
    } catch {
      return null;
    }
  }

  render(ctx, viewBounds = null) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const crowdDamp = this.particles.active.length > 75 ? 0.62 : 1.0;
    const vwCull = viewBounds?.width || 0;
    const vhCull = viewBounds?.height || 0;
    const hasBounds = vwCull > 0 && vhCull > 0;

    // Dash afterimages
    for (const a of this.afterimages.active) {
      if (hasBounds && (a.x < -40 || a.x > vwCull + 40 || a.y < -40 || a.y > vhCull + 40)) continue;
      const alpha = (a.life / a.maxLife) * 0.52;
      ctx.save();
      ctx.translate(a.x, a.y);
      ctx.rotate(a.angle);
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = a.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(16, 0);
      ctx.lineTo(-12, -10);
      ctx.lineTo(-7, 0);
      ctx.lineTo(-12, 10);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }

    // Shockwave rings (crisp core ring + soft outer glow halo)
    for (const sw of this.shockwaves.active) {
      if (hasBounds && (sw.x + sw.radius < -40 || sw.x - sw.radius > vwCull + 40 || sw.y + sw.radius < -40 || sw.y - sw.radius > vhCull + 40)) continue;
      const alpha = sw.life / sw.maxLife;
      ctx.save();
      ctx.globalAlpha = alpha * 0.78 * crowdDamp;
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = Math.max(1, sw.lineWidth * alpha);
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.globalAlpha = alpha * 0.24 * crowdDamp;
      ctx.lineWidth = Math.max(1.5, sw.lineWidth * alpha * 2.4);
      ctx.stroke();
      ctx.restore();
    }

    // Sparks, starburst rays, flash cores & debris shards
    for (const p of this.particles.active) {
      if (hasBounds && (p.x < -40 || p.x > vwCull + 40 || p.y < -40 || p.y > vhCull + 40)) continue;
      const ratio = p.life / p.maxLife;
      const alpha = ratio * crowdDamp;
      ctx.globalAlpha = alpha;
      if (p.kind === 'core') {
        const radius = p.size * (0.45 + (1 - ratio) * 0.95);
        const stamp = this._getGlowStamp(p.color);
        if (stamp && typeof ctx.drawImage === 'function') {
          ctx.drawImage(stamp, p.x - radius, p.y - radius, radius * 2, radius * 2);
        } else {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (p.kind === 'ray') {
        const len = p.size * (0.4 + ratio * 0.9);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1.2, 2.6 * ratio);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - Math.cos(p.angle) * len, p.y - Math.sin(p.angle) * len);
        ctx.stroke();
      } else if (p.kind === 'line') {
        const s = p.size * (p.fade !== false ? ratio : 1);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-s, 0);
        ctx.lineTo(s, 0);
        ctx.stroke();
        ctx.restore();
      } else if (p.kind === 'circle') {
        const s = Math.max(0.6, p.size * (p.fade !== false ? ratio : 1));
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, s, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'triangle') {
        const s = Math.max(1, p.size * (p.fade !== false ? ratio : 1));
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(0, -s);
        ctx.lineTo(s * 0.9, s * 0.7);
        ctx.lineTo(-s * 0.9, s * 0.7);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else if (p.kind === 'spark') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.size * 0.9;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.032, p.y - p.vy * 0.032);
        ctx.stroke();
      } else {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(p.size, 0);
        ctx.lineTo(-p.size * 0.7, -p.size * 0.65);
        ctx.lineTo(-p.size * 0.5, p.size * 0.7);
        ctx.closePath();
        ctx.stroke();
        ctx.restore();
      }
    }
    // Hit markers (cyan/gold x-cross) & diamond kill confirms
    for (const hm of this.hitMarkers.active) {
      if (hasBounds && (hm.x < -40 || hm.x > vwCull + 40 || hm.y < -40 || hm.y > vhCull + 40)) continue;
      const ratio = hm.life / Math.max(0.01, hm.maxLife);
      const prog = 1 - ratio;
      ctx.save();
      ctx.globalAlpha = Math.min(1, ratio * 1.35);
      ctx.strokeStyle = hm.color;
      ctx.lineWidth = hm.isKill ? 2.2 : 1.7;
      if (hm.isKill) {
        const d = hm.size * (1 + prog * 1.35);
        ctx.beginPath();
        ctx.moveTo(hm.x, hm.y - d);
        ctx.lineTo(hm.x + d, hm.y);
        ctx.lineTo(hm.x, hm.y + d);
        ctx.lineTo(hm.x - d, hm.y);
        ctx.closePath();
        ctx.stroke();
      } else {
        const s = hm.size * (0.85 + prog * 0.45);
        const gap = 2.2;
        ctx.beginPath();
        ctx.moveTo(hm.x - s, hm.y - s);
        ctx.lineTo(hm.x - gap, hm.y - gap);
        ctx.moveTo(hm.x + s, hm.y - s);
        ctx.lineTo(hm.x + gap, hm.y - gap);
        ctx.moveTo(hm.x - s, hm.y + s);
        ctx.lineTo(hm.x - gap, hm.y + gap);
        ctx.moveTo(hm.x + s, hm.y + s);
        ctx.lineTo(hm.x + gap, hm.y + gap);
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.restore();

    // Floating score / damage popups clamped cleanly away from mobile joystick & action cluster zones
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const vw = viewBounds?.width || 0;
    const vh = viewBounds?.height || 0;
    const topSafe = viewBounds?.topSafePad || 88;
    const botSafe = viewBounds?.bottomSafePad || 180;
    const hudTextScale = Math.max(0.85, Math.min(1.35, Number(viewBounds?.hudTextScale) || 1.0));
    const reducedMotion = Boolean(viewBounds?.reducedMotion);
    const activePopCount = this.popups.active.length;
    const densityDim = activePopCount >= 4 ? 0.72 : 1.0;
    // Cap concurrent non-critical banner popups cleanly (Balanced: 3, Minimal: 2, Full: 6)
    const drawCap = this.juiceLevel === 'full' ? 6 : this.juiceLevel === 'minimal' ? 2 : 3;
    let nonCriticalDrawn = 0;
    const prevLetterSpacing = 'letterSpacing' in ctx ? ctx.letterSpacing : undefined;
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0.4px';
    for (let pi = this.popups.active.length - 1; pi >= 0; pi--) {
      const pop = this.popups.active[pi];
      if (!pop.critical && !pop.isCombatText) {
        if (nonCriticalDrawn >= drawCap) continue;
        nonCriticalDrawn += 1;
      }
      const lifeRatio = Math.max(0, Math.min(1, pop.life / Math.max(0.01, pop.maxLife)));
      const alpha = Math.min(1, lifeRatio * 1.4) * (pop.critical ? 1.0 : densityDim);
      const age = pop.maxLife - pop.life;
      const popIn = !reducedMotion && pop.popBounce && age < 0.14 ? 1 + 0.24 * Math.sin((age / 0.14) * Math.PI) : 1;
      ctx.globalAlpha = alpha;
      let pxSize = Math.round(15.5 * pop.scale * hudTextScale * popIn);
      ctx.font = `800 ${pxSize}px "Bahnschrift", "Segoe UI", system-ui, Consolas, monospace`;
      const maxPopW = vw > 0 ? Math.max(120, vw - 24) : 0;
      let estW = typeof ctx.measureText === 'function'
        ? (ctx.measureText(pop.text || '').width || 0)
        : ((pop.text || '').length * pxSize * 0.56);
      if (maxPopW > 0 && estW > maxPopW) {
        pxSize = Math.max(9.5, Math.floor(pxSize * (maxPopW / estW)));
        ctx.font = `800 ${pxSize}px "Bahnschrift", "Segoe UI", system-ui, Consolas, monospace`;
        estW = typeof ctx.measureText === 'function'
          ? (ctx.measureText(pop.text || '').width || 0)
          : ((pop.text || '').length * pxSize * 0.56);
      }
      let drawX = pop.x;
      let drawY = pop.y;
      if (reducedMotion && age > 0) {
        drawY += Math.max(0, age * Math.abs(pop.vy || 0) * 0.65);
      }
      if (vw > 0 && vh > 0) {
        const halfPopW = Math.min(vw * 0.5 - 12, Math.max(46, Math.ceil(estW * 0.52) + 8));
        drawX = Math.max(12 + halfPopW, Math.min(vw - 12 - halfPopW, drawX));
        const inBottomCorner = drawX < 195 || drawX > vw - 195;
        const maxY = inBottomCorner ? Math.max(topSafe + 40, vh - botSafe) : Math.max(topSafe + 40, vh - 56);
        drawY = Math.max(topSafe, Math.min(maxY, drawY));
      }
      if (typeof ctx.strokeText === 'function') {
        ctx.strokeStyle = 'rgba(2, 6, 18, 0.94)';
        ctx.lineWidth = Math.max(2.8, Math.round(3.4 * pop.scale));
        ctx.lineJoin = 'round';
        ctx.strokeText(pop.text, drawX, drawY);
      } else {
        ctx.fillStyle = 'rgba(2, 6, 18, 0.85)';
        ctx.fillText(pop.text, drawX + 1, drawY + 1.5);
      }
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, drawX, drawY);
    }
    if ('letterSpacing' in ctx && prevLetterSpacing !== undefined) {
      ctx.letterSpacing = prevLetterSpacing;
    }
    ctx.restore();
  }

  draw(ctx, viewBounds = null) {
    this.render(ctx, viewBounds);
  }
}

export { ParticleSystem as ParticleManager };
