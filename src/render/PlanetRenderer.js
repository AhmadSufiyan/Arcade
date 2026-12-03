import { createSeededRng } from './StarField.js';

/**
 * Procedural deep-space planets with offscreen sprite caching for surface bands/craters,
 * directional lighting terminator shadow, atmospheric rim glow, and optional tilted rings.
 */
export class PlanetRenderer {
  constructor(width, height, seed = 9182) {
    this.width = Math.max(1, width || 1280);
    this.height = Math.max(1, height || 720);
    this.seed = seed;
    this.performanceMode = false;
    this.planets = [];
    this.spawnTimer = 6.0;
    this._spriteCache = new Map();
    this._canCache =
      typeof document !== 'undefined' && typeof document.createElement === 'function';

    this._initInitialPlanets();
  }

  _pickPalette(index) {
    const palettes = [
      { core: [42, 74, 128], band: [96, 165, 250], rim: [56, 242, 255], shadow: [6, 10, 22], kind: 'gas' },
      { core: [110, 48, 92], band: [217, 70, 239], rim: [244, 114, 182], shadow: [12, 6, 18], kind: 'crater' },
      { core: [120, 66, 36], band: [245, 158, 11], rim: [253, 224, 71], shadow: [16, 10, 8], kind: 'gas' },
      { core: [28, 86, 82], band: [45, 212, 191], rim: [103, 232, 249], shadow: [4, 14, 18], kind: 'crater' },
    ];
    return palettes[index % palettes.length];
  }

  _rgb(c, a = 1) {
    return `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a})`;
  }

  _getPlanetSprite(planet) {
    if (!this._canCache) return null;
    const key = `${planet.variant}_${Math.round(planet.radius)}`;
    if (this._spriteCache.has(key)) return this._spriteCache.get(key);

    const r = Math.max(24, Math.round(planet.radius));
    const pad = 16;
    const size = (r + pad) * 2;
    const off = document.createElement('canvas');
    off.width = size;
    off.height = size;
    const octx = off.getContext?.('2d');
    if (!octx || typeof octx.createRadialGradient !== 'function') return null;

    const pal = this._pickPalette(planet.variant);
    const cx = size * 0.5;
    const cy = size * 0.5;
    const rand = createSeededRng(this.seed + planet.variant * 97 + r);

    // Soft outer atmospheric halo
    const aura = octx.createRadialGradient(cx, cy, r * 0.72, cx, cy, r + pad);
    aura.addColorStop(0, this._rgb(pal.rim, 0.24));
    aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
    octx.fillStyle = aura;
    octx.beginPath();
    octx.arc(cx, cy, r + pad, 0, Math.PI * 2);
    octx.fill();

    // Clipped sphere body + surface texture (cloud bands or craters)
    octx.save();
    octx.beginPath();
    octx.arc(cx, cy, r, 0, Math.PI * 2);
    octx.clip();

    const baseGrad = octx.createRadialGradient(cx - r * 0.35, cy - r * 0.32, r * 0.1, cx, cy, r * 1.12);
    baseGrad.addColorStop(0, this._rgb(pal.band, 0.92));
    baseGrad.addColorStop(0.55, this._rgb(pal.core, 0.95));
    baseGrad.addColorStop(1, this._rgb(pal.shadow, 0.98));
    octx.fillStyle = baseGrad;
    octx.fillRect(cx - r, cy - r, r * 2, r * 2);

    if (pal.kind === 'gas') {
      for (let b = 0; b < 7; b++) {
        const by = cy - r + (b / 6.5) * r * 2;
        const bh = r * (0.1 + rand() * 0.14);
        octx.fillStyle = b % 2 === 0 ? this._rgb(pal.band, 0.16) : this._rgb(pal.shadow, 0.18);
        octx.fillRect(cx - r, by, r * 2, bh);
      }
    } else {
      for (let c = 0; c < 8; c++) {
        const ang = rand() * Math.PI * 2;
        const dist = rand() * r * 0.72;
        const cr = r * (0.07 + rand() * 0.14);
        const px = cx + Math.cos(ang) * dist;
        const py = cy + Math.sin(ang) * dist;
        octx.fillStyle = this._rgb(pal.shadow, 0.28);
        octx.beginPath();
        octx.arc(px, py, cr, 0, Math.PI * 2);
        octx.fill();
        octx.strokeStyle = this._rgb(pal.rim, 0.14);
        octx.lineWidth = 1;
        octx.stroke();
      }
    }

    // Terminator directional shadow crescent (lower-right dark side)
    const term = octx.createRadialGradient(cx - r * 0.42, cy - r * 0.42, r * 0.35, cx + r * 0.25, cy + r * 0.25, r * 1.3);
    term.addColorStop(0, 'rgba(0, 0, 0, 0)');
    term.addColorStop(0.65, 'rgba(4, 7, 15, 0.35)');
    term.addColorStop(1, 'rgba(2, 4, 10, 0.88)');
    octx.fillStyle = term;
    octx.fillRect(cx - r, cy - r, r * 2, r * 2);
    octx.restore();

    // Sunlit atmospheric limb crescent
    octx.strokeStyle = this._rgb(pal.rim, 0.38);
    octx.lineWidth = 1.6;
    octx.beginPath();
    octx.arc(cx, cy, r, Math.PI * 0.85, Math.PI * 1.68);
    octx.stroke();

    if (this._spriteCache.size > 16) this._spriteCache.clear();
    this._spriteCache.set(key, off);
    return off;
  }

  _initInitialPlanets() {
    this.planets = [
      {
        type: 'planet',
        x: this.width * 0.18,
        y: this.height * 0.28,
        radius: 54,
        speedMult: 0.045,
        rotation: 0.14,
        rotSpeed: 0,
        hasRings: true,
        ringTilt: -0.32,
        variant: 0,
      },
    ];
  }

  _createPlanet(aboveScreen = true) {
    const rand = createSeededRng(this.seed + Math.round(performance.now?.() || Date.now()) + this.planets.length * 31);
    const radius = 38 + rand() * 58;
    const variant = Math.floor(rand() * 4);
    return {
      type: 'planet',
      x: (0.12 + rand() * 0.76) * this.width,
      y: aboveScreen ? -radius * 2.1 : rand() * this.height * 0.65,
      radius,
      speedMult: 0.04 + (radius / 100) * 0.06,
      rotation: rand() * 0.35 - 0.17,
      rotSpeed: 0,
      hasRings: rand() < 0.62,
      ringTilt: -0.36 + rand() * 0.72,
      variant,
    };
  }

  setPerformanceMode(enabled) {
    this.performanceMode = Boolean(enabled);
  }

  resize(width, height) {
    if (width <= 0 || height <= 0) return;
    const sx = width / Math.max(1, this.width);
    const sy = height / Math.max(1, this.height);
    this.width = width;
    this.height = height;
    for (const p of this.planets) {
      p.x *= sx;
      p.y *= sy;
    }
  }

  update(dt, velX, velY, flightSpeed = 1.0) {
    if (this.performanceMode) return;
    this.spawnTimer -= dt;
    if (this.planets.length < 1 || (this.spawnTimer <= 0 && this.planets.length < 2)) {
      this.planets.push(this._createPlanet(true));
      this.spawnTimer = 9.0 + Math.random() * 7.0;
    }

    const margin = 240;
    for (let i = this.planets.length - 1; i >= 0; i--) {
      const p = this.planets[i];
      p.x += velX * p.speedMult * dt;
      p.y += Math.max(18 * flightSpeed, velY * p.speedMult * flightSpeed) * dt;
      if (p.x < -margin || p.x > this.width + margin || p.y > this.height + margin) {
        this.planets.splice(i, 1);
      }
    }
  }

  render(ctx, theme, bossDarken = 0) {
    if (this.performanceMode || this.planets.length === 0) return;
    ctx.save();
    ctx.globalAlpha = Math.max(0.55, 1 - bossDarken * 0.25);

    for (let i = 0; i < this.planets.length; i++) {
      const p = this.planets[i];
      const pal = this._pickPalette(p.variant || 0);
      const rimCol = this._rgb(pal.rim, 0.26);

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation || 0);

      // Back half of planetary ring system
      if (p.hasRings && typeof ctx.ellipse === 'function') {
        ctx.save();
        ctx.rotate(p.ringTilt || 0);
        ctx.strokeStyle = rimCol;
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.ellipse(0, 0, p.radius * 2.1, p.radius * 0.46, 0, Math.PI, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      const sprite = this._getPlanetSprite(p);
      if (sprite) {
        ctx.drawImage(sprite, -sprite.width * 0.5, -sprite.height * 0.5);
      } else {
        ctx.fillStyle = this._rgb(theme.bg, 0.95);
        ctx.strokeStyle = rimCol;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Front half of ring system passing in front of sphere
      if (p.hasRings && typeof ctx.ellipse === 'function') {
        ctx.save();
        ctx.rotate(p.ringTilt || 0);
        ctx.strokeStyle = rimCol;
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.ellipse(0, 0, p.radius * 2.1, p.radius * 0.46, 0, 0, Math.PI);
        ctx.stroke();
        ctx.restore();
      }

      ctx.restore();
    }

    ctx.restore();
  }
}
