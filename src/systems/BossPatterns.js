/**
 * Modular Danmaku Attack Pattern Library & Signature Power Dispatcher
 * powering all 50 unique Boss configurations cleanly.
 */

export const BossPatterns = {
  aimed(boss, playerX, playerY, count = 3, speed = 260, spread = 0.16, onFire, colorOverride = null) {
    if (!onFire) return;
    const baseAngle = Math.atan2(playerY - boss.y, playerX - boss.x);
    const col = colorOverride || boss.accentColor || '#ff385c';
    const half = (count - 1) / 2;
    for (let i = 0; i < count; i++) {
      const angle = baseAngle + (i - half) * spread;
      onFire({
        x: boss.x + Math.cos(angle) * (boss.radius || 38),
        y: boss.y + Math.sin(angle) * (boss.radius || 38),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        isPlayer: false,
        damage: 11 * (boss.decaScale || 1),
        color: col,
        kind: 'plasma',
        radius: 5.5,
        maxLife: 4.0,
        sourceName: boss.name,
      });
    }
  },

  ring(boss, count = 12, speed = 210, offsetAngle = 0, onFire, colorOverride = null, gapModulo = 0) {
    if (!onFire) return;
    const col = colorOverride || boss.accentColor || '#ffbe4d';
    const rOff = (boss.radius || 36) * 0.7;
    for (let i = 0; i < count; i++) {
      if (gapModulo > 0 && i % gapModulo < 2) continue;
      const angle = offsetAngle + (i / count) * Math.PI * 2;
      onFire({
        x: boss.x + Math.cos(angle) * rOff,
        y: boss.y + Math.sin(angle) * rOff,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        isPlayer: false,
        damage: 10 * (boss.decaScale || 1),
        color: col,
        kind: 'orb',
        radius: 5.5,
        maxLife: 4.2,
        sourceName: boss.name,
      });
    }
  },

  spiral(boss, arms = 3, bulletsPerArm = 3, speed = 215, rotation = 0, onFire, colorOverride = null) {
    if (!onFire) return;
    const col = colorOverride || boss.accentColor || '#c084fc';
    for (let a = 0; a < arms; a++) {
      for (let i = 0; i < bulletsPerArm; i++) {
        const angle = rotation + (a / arms) * Math.PI * 2 + i * 0.24;
        const bSpd = speed * (0.9 + i * 0.12);
        onFire({
          x: boss.x + Math.cos(angle) * 26,
          y: boss.y + Math.sin(angle) * 26,
          vx: Math.cos(angle) * bSpd,
          vy: Math.sin(angle) * bSpd,
          isPlayer: false,
          damage: 10 * (boss.decaScale || 1),
          color: col,
          kind: 'plasma',
          radius: 5.0,
          maxLife: 4.4,
          sourceName: boss.name,
        });
      }
    }
  },

  flower(boss, petals = 5, speed = 205, rotation = 0, onFire, colorOverride = null) {
    if (!onFire) return;
    const col = colorOverride || boss.accentColor || '#ff88ff';
    for (let p = 0; p < petals; p++) {
      const base = rotation + (p * Math.PI * 2) / petals;
      for (const offset of [-0.14, 0, 0.14]) {
        const ang = base + offset;
        const modSpd = offset === 0 ? speed * 1.18 : speed * 0.92;
        onFire({
          x: boss.x + Math.cos(ang) * 24,
          y: boss.y + Math.sin(ang) * 24,
          vx: Math.cos(ang) * modSpd,
          vy: Math.sin(ang) * modSpd,
          isPlayer: false,
          damage: 10 * (boss.decaScale || 1),
          color: col,
          kind: 'crystal',
          radius: 5.2,
          maxLife: 4.5,
          sourceName: boss.name,
        });
      }
    }
  },

  homing(boss, playerX, playerY, count = 3, speed = 225, onFire, colorOverride = null) {
    if (!onFire) return;
    const base = Math.atan2(playerY - boss.y, playerX - boss.x);
    const col = colorOverride || '#ff6600';
    const half = (count - 1) / 2;
    for (let i = 0; i < count; i++) {
      const ang = base + (i - half) * 0.45;
      onFire({
        x: boss.x + Math.cos(ang) * 28,
        y: boss.y + Math.sin(ang) * 28,
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed,
        isPlayer: false,
        damage: 12 * (boss.decaScale || 1),
        color: col,
        kind: 'homing_enemy',
        homingDelay: 0.25,
        homingWindow: 1.1,
        homingTurnRate: 2.2,
        radius: 6.0,
        maxLife: 4.0,
        sourceName: boss.name,
      });
    }
  },

  closingWalls(boss, width, speed = 165, onFire, colorOverride = null) {
    if (!onFire) return;
    const col = colorOverride || boss.accentColor || '#a855f7';
    const w = Math.max(320, width || 640);
    for (let k = 0; k < 4; k++) {
      const yPos = 90 + k * 75;
      onFire({
        x: 24,
        y: yPos,
        vx: speed,
        vy: 38,
        isPlayer: false,
        damage: 11 * (boss.decaScale || 1),
        color: col,
        kind: 'orb',
        radius: 5.5,
        maxLife: 4.2,
        sourceName: boss.name,
      });
      onFire({
        x: w - 24,
        y: yPos,
        vx: -speed,
        vy: 38,
        isPlayer: false,
        damage: 11 * (boss.decaScale || 1),
        color: col,
        kind: 'orb',
        radius: 5.5,
        maxLife: 4.2,
        sourceName: boss.name,
      });
    }
  },

  safeLaneBarrage(boss, width, speed = 205, onFire, colorOverride = null) {
    if (!onFire) return;
    const col = colorOverride || boss.accentColor || '#38f2ff';
    const w = Math.max(320, width || 640);
    const cols = 8;
    const safeGap = (Math.floor((boss.age || 0) * 1.3) % Math.max(2, cols - 2)) + 1;
    const yStart = Math.max(60, boss.y + 24);
    for (let c = 0; c < cols; c++) {
      if (c === safeGap || c === safeGap + 1) continue;
      const bx = 36 + (c / (cols - 1)) * (w - 72);
      onFire({
        x: bx,
        y: yStart,
        vx: 0,
        vy: speed,
        isPlayer: false,
        damage: 11 * (boss.decaScale || 1),
        color: col,
        kind: 'crystal',
        radius: 5.4,
        maxLife: 4.0,
        sourceName: boss.name,
      });
    }
  },

  predictAdaptiveTarget(history = [], fallbackX = 0, fallbackY = 0) {
    if (!Array.isArray(history) || history.length < 2) {
      return { x: fallbackX, y: fallbackY };
    }
    const prev = history[Math.max(0, history.length - 5)];
    const last = history[history.length - 1];
    const dtSpan = Math.max(0.05, (last.t || 0) - (prev.t || 0));
    const vx = (last.x - prev.x) / dtSpan;
    const vy = (last.y - prev.y) / dtSpan;
    return {
      x: last.x + Math.max(-180, Math.min(180, vx * 0.36)),
      y: last.y + Math.max(-140, Math.min(140, vy * 0.36)),
    };
  },

  /**
   * Executes signature powers listed in a 50-Boss config cleanly within existing Boss ticks.
   */
  dispatchBossPowers(boss, playerX, playerY, width, height, onFire, onSummon, onEvent) {
    const cfg = boss.bossConfig;
    if (!cfg || !Array.isArray(cfg.powers) || cfg.powers.length === 0) return;

    const scaleDensity = cfg.scale?.density || 1.1;
    const speedScale = cfg.scale?.speed || 1.08;
    const phaseBoost = 1 + Math.max(0, (boss.phase || 1) - 1) * 0.14;
    const idx = (boss._catalogPowerIndex || 0) % cfg.powers.length;
    boss._catalogPowerIndex = idx + 1;
    let power = cfg.powers[idx];

    // Galaxy Sovereign / Chaos Architect remix earlier signatures dynamically
    if (power === 'commandPreviousMechanics' || power === 'seededComplexPatterns') {
      const remixPool = ['dualRotatingRings', 'cascadingBulletFlowers', 'closingWalls', 'homingBarrage', 'spiralBullets', 'safeLaneSweep'];
      power = remixPool[(boss._catalogPowerIndex + (boss.phase || 1)) % remixPool.length];
    }

    const col = cfg.color || boss.accentColor || '#38f2ff';
    const spd = Math.round(215 * speedScale * Math.min(1.35, phaseBoost));

    if (power === 'aimedVolley' || power === 'aimedShots' || power === 'coreAimedFire' || power === 'piercingLances' || power === 'heavyPlasma') {
      const cnt = Math.min(7, Math.round(3 * scaleDensity + (boss.phase >= 3 ? 2 : 0)));
      BossPatterns.aimed(boss, playerX, playerY, cnt, Math.round(spd * 1.18), 0.14, onFire, col);
    } else if (power === 'expandingRing' || power === 'expandingPulses' || power === 'dualRotatingRings' || power === 'rotatingStormRings' || power === 'controllableRings' || power === 'recoilWaves') {
      const cnt = Math.min(20, Math.round((10 + (boss.phase || 1) * 2) * scaleDensity));
      const gap = power === 'controllableRings' || power === 'expandingPulses' ? 6 : 0;
      BossPatterns.ring(boss, cnt, spd, boss.age * 1.3, onFire, col, gap);
      if (power === 'dualRotatingRings') {
        BossPatterns.ring(boss, Math.max(8, cnt - 4), Math.round(spd * 0.8), -boss.age * 1.3, onFire, '#ffffff', 0);
      }
    } else if (power === 'homingBarrage' || power === 'spreadMissiles') {
      BossPatterns.homing(boss, playerX, playerY, Math.min(5, 2 + (boss.phase || 1)), spd, onFire, col);
    } else if (power === 'pullField' || power === 'pullShred' || power === 'gravityWell') {
      onEvent?.({ type: 'boss_gravity_well', x: playerX, y: playerY });
      onEvent?.({ type: 'boss_gravity_pull', x: boss.x, y: boss.y, strength: 130 + (boss.phase || 1) * 35 });
      BossPatterns.spiral(boss, 3, 2, spd, boss.age * 1.5, onFire, col);
    } else if (power === 'spiralBullets' || power === 'acceleratingSpirals' || power === 'inwardSpirals' || power === 'recursivePatterns' || power === 'accretionDisc') {
      BossPatterns.spiral(boss, Math.min(5, 2 + (boss.phase || 1)), 3, spd, boss.age * 1.8, onFire, col);
    } else if (power === 'cascadingBulletFlowers' || power === 'queenPatterns' || power === 'eclipsePatterns') {
      BossPatterns.flower(boss, Math.min(7, 3 + (boss.phase || 1)), spd, boss.age * 0.9, onFire, col);
    } else if (power === 'closingWalls' || power === 'horizontalWaves' || power === 'edgePressure' || power === 'nullWaves') {
      BossPatterns.closingWalls(boss, width, Math.round(spd * 0.78), onFire, col);
      if ((boss.phase || 1) >= 2) {
        onEvent?.({ type: 'boss_lane_sweep', color: col });
      }
    } else if (power === 'safeLaneSweep' || power === 'sweepBeams' || power === 'sweepingLaser') {
      BossPatterns.safeLaneBarrage(boss, width, Math.round(spd * 0.92), onFire, col);
      onEvent?.({ type: 'boss_lane_sweep', color: col });
    } else if (power === 'minionSpawn' || power === 'continuousDroneSpawn' || power === 'phantomEscorts') {
      onSummon?.({ type: (boss.tier || 1) >= 3 ? 'mirror_drone' : 'swarmer', count: Math.min(3, 1 + Math.floor((boss.phase || 1) / 2)) });
    } else if (power === 'delayedNovas' || power === 'warningRings' || power === 'snareFields' || power === 'overheat' || power === 'explosiveVents') {
      onEvent?.({ type: 'boss_thermal_zone', x: playerX, y: playerY });
    } else if (power === 'fullyAdaptive' || power === 'learnsPlayerHabits' || power === 'adaptivePatterns') {
      const pred = BossPatterns.predictAdaptiveTarget(boss._playerHistory, playerX, playerY);
      BossPatterns.aimed(boss, pred.x, pred.y, Math.min(7, 3 + (boss.phase || 1)), Math.round(spd * 1.25), 0.13, onFire, col);
      BossPatterns.ring(boss, 14, Math.round(spd * 0.9), boss.age, onFire, '#ffffff', 5);
    } else {
      BossPatterns.aimed(boss, playerX, playerY, 3, spd, 0.18, onFire, col);
    }
  },
};
