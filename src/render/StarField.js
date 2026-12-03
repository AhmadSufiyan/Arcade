/**
 * Seeded PRNG (Mulberry32) for deterministic, repeatable starfields across devices.
 */
export function createSeededRng(seed = 1337) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Four-layer animated parallax starfield with seeded procedural placement,
 * subtle twinkling, forward warp elongation, and occasional shooting stars.
 */
export class StarField {
  constructor(width, height, seed = 4096) {
    this.width = Math.max(1, width || 1280);
    this.height = Math.max(1, height || 720);
    this.seed = seed;
    this.performanceMode = false;
    this.stars = [];
    this.shootingStars = [];
    this.shootingStarTimer = 3.2;
    this._glowSprite = null;

    // Four distinct parallax depth layers: [far backdrop, mid-far, near bright, close streaks]
    this.layerConfigs = [
      { count: 84, speedMult: 0.08, driftY: 24, sizeMin: 0.85, sizeMax: 1.45, alpha: 0.40, stretchMult: 0.30, colors: ['#c7d2fe', '#93c5fd', '#fde68a'] },
      { count: 52, speedMult: 0.24, driftY: 56, sizeMin: 1.25, sizeMax: 2.05, alpha: 0.68, stretchMult: 0.78, colors: ['#93c5fd', '#e0f2fe', '#ffffff'] },
      { count: 32, speedMult: 0.54, driftY: 112, sizeMin: 1.70, sizeMax: 2.65, alpha: 0.88, stretchMult: 1.55, colors: ['#67e8f9', '#38f2ff', '#ffffff'] },
      { count: 18, speedMult: 1.05, driftY: 188, sizeMin: 2.15, sizeMax: 3.30, alpha: 0.96, stretchMult: 2.55, colors: ['#e0f7ff', '#38f2ff', '#ffbe4d'] },
    ];

    this._initGlowSprite();
    this._rebuildStars();
  }

  _initGlowSprite() {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') return;
    try {
      const c = document.createElement('canvas');
      c.width = 24;
      c.height = 24;
      const gctx = c.getContext?.('2d');
      if (!gctx || typeof gctx.createRadialGradient !== 'function') return;
      const g = gctx.createRadialGradient(12, 12, 0, 12, 12, 12);
      g.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
      g.addColorStop(0.3, 'rgba(165, 243, 252, 0.42)');
      g.addColorStop(1, 'rgba(56, 242, 255, 0)');
      gctx.fillStyle = g;
      gctx.fillRect(0, 0, 24, 24);
      this._glowSprite = c;
    } catch (_) {
      this._glowSprite = null;
    }
  }

  _rebuildStars() {
    this.stars.length = 0;
    const isMobile = this.width < 640;
    const densityScale = this.performanceMode ? 0.55 : isMobile ? 0.72 : 1.0;
    const rand = createSeededRng(this.seed + Math.round(this.width) * 17);

    for (let l = 0; l < this.layerConfigs.length; l++) {
      const cfg = this.layerConfigs[l];
      const count = Math.max(8, Math.round(cfg.count * densityScale));
      for (let i = 0; i < count; i++) {
        const size = cfg.sizeMin + rand() * (cfg.sizeMax - cfg.sizeMin);
        this.stars.push({
          x: rand() * this.width,
          y: rand() * this.height,
          layer: l,
          size,
          speedMult: cfg.speedMult,
          driftY: cfg.driftY * (0.85 + rand() * 0.35),
          stretchMult: cfg.stretchMult,
          alpha: cfg.alpha * (0.55 + rand() * 0.45),
          twinklePhase: rand() * Math.PI * 2,
          twinkleSpeed: 1.8 + rand() * 2.4,
          color: cfg.colors[Math.floor(rand() * cfg.colors.length)],
          hasFlare: l >= 2 && rand() < 0.22,
        });
      }
    }
  }

  setPerformanceMode(enabled) {
    const next = Boolean(enabled);
    if (this.performanceMode !== next) {
      this.performanceMode = next;
      this._rebuildStars();
    }
  }

  resize(width, height) {
    if (width <= 0 || height <= 0) return;
    this.width = width;
    this.height = height;
    this._rebuildStars();
  }

  update(dt, velX, velY, flightSpeed = 1.0, warpFactor = 0) {
    const w = this.width;
    const h = this.height;

    for (let i = 0; i < this.stars.length; i++) {
      const s = this.stars[i];
      s.x += velX * s.speedMult * dt;
      s.y += (s.driftY * flightSpeed + velY * s.speedMult) * 0.68 * dt;
      s.twinklePhase += dt * (s.twinkleSpeed + flightSpeed * 0.9 + warpFactor * 2.0);

      if (s.x < 0) s.x += w;
      else if (s.x >= w) s.x -= w;

      if (s.y < -12) s.y = h + 12;
      else if (s.y > h + 12) {
        s.y = -12;
        s.x = Math.random() * w;
      }
    }

    if (!this.performanceMode) {
      this.shootingStarTimer -= dt;
      if (this.shootingStarTimer <= 0 && this.shootingStars.length < 2) {
        this.shootingStarTimer = 3.2 + Math.random() * 4.8;
        const fromLeft = Math.random() < 0.5;
        this.shootingStars.push({
          x: fromLeft ? -24 : w + 24,
          y: Math.random() * h * 0.52,
          vx: (fromLeft ? 1 : -1) * (540 + Math.random() * 340),
          vy: 240 + Math.random() * 220 * flightSpeed,
          life: 0,
          maxLife: 0.7 + Math.random() * 0.35,
          length: 55 + Math.random() * 55,
        });
      }
      for (let i = this.shootingStars.length - 1; i >= 0; i--) {
        const ss = this.shootingStars[i];
        ss.life += dt;
        ss.x += ss.vx * dt;
        ss.y += ss.vy * dt;
        if (ss.life >= ss.maxLife) {
          this.shootingStars.splice(i, 1);
        }
      }
    }
  }

  render(ctx, velX, velY, flightSpeed = 1.0, warpFactor = 0, bossDarken = 0) {
    ctx.save();
    ctx.lineCap = 'round';
    const speedMag = Math.hypot(velX, velY);
    const blueShift = flightSpeed >= 1.4 || warpFactor > 0.25;
    const stretchIntensity =
      Math.max(0, (speedMag - 95) / 420) +
      warpFactor * 1.1 +
      Math.max(0, (flightSpeed - 1.0) * 0.5);
    const dimFactor = 1 - bossDarken * 0.22;

    for (let i = 0; i < this.stars.length; i++) {
      const s = this.stars[i];
      const twinkle = 0.72 + 0.28 * Math.sin(s.twinklePhase);
      const alpha = Math.min(1, s.alpha * twinkle * dimFactor);
      ctx.globalAlpha = alpha;

      const streakScale = stretchIntensity * s.stretchMult * 0.055;
      const tailX = s.x - velX * s.speedMult * streakScale;
      const tailY = s.y - (s.driftY * flightSpeed + velY * s.speedMult) * streakScale;
      const streakLength = Math.hypot(s.x - tailX, s.y - tailY);

      if (streakLength > 2.0) {
        ctx.strokeStyle = blueShift && s.layer >= 2 ? '#e0f7ff' : s.color;
        ctx.lineWidth = s.size * 0.88;
        ctx.beginPath();
        ctx.moveTo(tailX, tailY);
        ctx.lineTo(s.x, s.y);
        ctx.stroke();
      } else {
        if (!this.performanceMode && s.hasFlare && this._glowSprite) {
          const glowSize = s.size * 5.2;
          ctx.drawImage(this._glowSprite, s.x - glowSize * 0.5, s.y - glowSize * 0.5, glowSize, glowSize);
        }
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.size * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (!this.performanceMode && this.shootingStars.length > 0) {
      for (let i = 0; i < this.shootingStars.length; i++) {
        const ss = this.shootingStars[i];
        const lifeRatio = Math.max(0, 1 - ss.life / ss.maxLife);
        const mag = Math.max(1, Math.hypot(ss.vx, ss.vy));
        const nx = ss.vx / mag;
        const ny = ss.vy / mag;
        ctx.globalAlpha = lifeRatio * 0.85;
        ctx.strokeStyle = '#e0f7ff';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(ss.x, ss.y);
        ctx.lineTo(ss.x - nx * ss.length, ss.y - ny * ss.length);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}
