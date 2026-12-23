import { createSeededRng } from './StarField.js';

/**
 * Multi-depth rotating deep-space asteroids & streaking atmospheric meteorites.
 */
export class AsteroidField {
  constructor(width, height, seed = 5521) {
    this.width = Math.max(1, width || 1280);
    this.height = Math.max(1, height || 720);
    this.seed = seed;
    this.performanceMode = false;
    this.asteroids = [];
    this.meteorites = [];
    this.spawnTimer = 2.5;
    this.meteoriteTimer = 2.0;

    this._initInitialAsteroids();
  }

  _buildVertices(radius, rand) {
    const pts = 9 + Math.floor(rand() * 5);
    const verts = [];
    for (let i = 0; i < pts; i++) {
      const a = (i / pts) * Math.PI * 2;
      const r = radius * (0.72 + rand() * 0.42);
      verts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
    }
    return verts;
  }

  _initInitialAsteroids() {
    const rand = createSeededRng(this.seed);
    const count = this.width < 640 ? 3 : 5;
    for (let i = 0; i < count; i++) {
      const depth = 0.16 + rand() * 0.36;
      const radius = 10 + depth * 42;
      this.asteroids.push({
        type: 'asteroid',
        x: rand() * this.width,
        y: rand() * this.height,
        radius,
        depth,
        speedMult: depth,
        rotation: rand() * Math.PI * 2,
        rotSpeed: (rand() - 0.5) * (0.18 + depth * 0.55),
        hasCrater: rand() < 0.75,
        craterOffset: { x: (rand() - 0.5) * radius * 0.4, y: (rand() - 0.5) * radius * 0.4, r: radius * 0.24 },
        vertices: this._buildVertices(radius, rand),
      });
    }
  }

  _createAsteroid() {
    const rand = createSeededRng(this.seed + Math.round((performance.now?.() || Date.now()) % 100000));
    const depth = 0.14 + rand() * 0.40;
    const radius = 10 + depth * 44;
    return {
      type: 'asteroid',
      x: rand() * this.width,
      y: -radius * 2.2,
      radius,
      depth,
      speedMult: depth,
      rotation: rand() * Math.PI * 2,
      rotSpeed: (rand() - 0.5) * (0.2 + depth * 0.6),
      hasCrater: rand() < 0.75,
      craterOffset: { x: (rand() - 0.5) * radius * 0.4, y: (rand() - 0.5) * radius * 0.4, r: radius * 0.24 },
      vertices: this._buildVertices(radius, rand),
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
    for (const a of this.asteroids) {
      a.x *= sx;
      a.y *= sy;
    }
  }

  update(dt, velX, velY, flightSpeed = 1.0) {
    if (this.performanceMode) return;
    const maxCount = this.width < 640 ? 4 : 6;
    this.spawnTimer -= dt;
    if (this.asteroids.length < 2 || (this.spawnTimer <= 0 && this.asteroids.length < maxCount)) {
      this.asteroids.push(this._createAsteroid());
      this.spawnTimer = 2.6 + Math.random() * 3.4;
    }

    const margin = 160;
    for (let i = this.asteroids.length - 1; i >= 0; i--) {
      const a = this.asteroids[i];
      a.x += velX * a.speedMult * dt;
      a.y += Math.max(35 * flightSpeed, velY * a.speedMult * flightSpeed) * dt;
      a.rotation += a.rotSpeed * dt;
      if (a.x < -margin || a.x > this.width + margin || a.y > this.height + margin) {
        this.asteroids.splice(i, 1);
      }
    }
    while (this.asteroids.length < 2) {
      this.asteroids.push(this._createAsteroid());
    }

    // Blazing atmospheric meteorites crossing deep space
    this.meteoriteTimer -= dt;
    if (this.meteoriteTimer <= 0 && this.meteorites.length < 3) {
      this.meteoriteTimer = 2.2 + Math.random() * 3.4;
      const fromLeft = Math.random() < 0.55;
      const speed = 220 + Math.random() * 180;
      const angle = fromLeft ? (0.35 + Math.random() * 0.4) : (Math.PI - 0.35 - Math.random() * 0.4);
      this.meteorites.push({
        x: fromLeft ? -40 : this.width + 40,
        y: Math.random() * this.height * 0.65,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        radius: 3.5 + Math.random() * 3.5,
        tailLen: 42 + Math.random() * 44,
        life: 0,
        maxLife: 4.5,
      });
    }
    for (let i = this.meteorites.length - 1; i >= 0; i--) {
      const m = this.meteorites[i];
      m.life += dt;
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.life >= m.maxLife || m.x < -120 || m.x > this.width + 120 || m.y > this.height + 120) {
        this.meteorites.splice(i, 1);
      }
    }
  }

  render(ctx, theme, bossDarken = 0) {
    if (this.performanceMode) return;
    const bg = theme.bg;
    const v = theme.vignette;

    // 1. Tumbling depth-scaled asteroids
    ctx.save();
    for (let i = 0; i < this.asteroids.length; i++) {
      const a = this.asteroids[i];
      const depthShade = 0.6 + a.depth * 0.7;
      const fillCol = `rgb(${Math.round(bg[0] + 12 * depthShade)}, ${Math.round(bg[1] + 15 * depthShade)}, ${Math.round(bg[2] + 24 * depthShade)})`;
      const rimAlpha = Math.max(0.08, (0.14 + a.depth * 0.14) * (1 - bossDarken * 0.25));
      const rimCol = `rgba(${Math.round(v[0])}, ${Math.round(v[1])}, ${Math.round(v[2])}, ${rimAlpha})`;

      ctx.save();
      ctx.translate(a.x, a.y);
      ctx.rotate(a.rotation);
      ctx.fillStyle = fillCol;
      ctx.strokeStyle = rimCol;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      for (let idx = 0; idx < a.vertices.length; idx++) {
        const pt = a.vertices[idx];
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      if (a.hasCrater && a.craterOffset) {
        ctx.fillStyle = 'rgba(2, 5, 12, 0.38)';
        ctx.beginPath();
        ctx.arc(a.craterOffset.x, a.craterOffset.y, a.craterOffset.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 2. Incandescent meteorites
    if (this.meteorites.length > 0 && typeof ctx.createLinearGradient === 'function') {
      for (let i = 0; i < this.meteorites.length; i++) {
        const m = this.meteorites[i];
        const mag = Math.max(1, Math.hypot(m.vx, m.vy));
        const nx = m.vx / mag;
        const ny = m.vy / mag;
        const tailX = m.x - nx * m.tailLen;
        const tailY = m.y - ny * m.tailLen;

        const mGrad = ctx.createLinearGradient(tailX, tailY, m.x, m.y);
        mGrad.addColorStop(0, 'rgba(255, 90, 20, 0)');
        mGrad.addColorStop(0.6, 'rgba(255, 165, 55, 0.45)');
        mGrad.addColorStop(1, 'rgba(255, 250, 230, 0.88)');

        ctx.strokeStyle = mGrad;
        ctx.lineWidth = m.radius * 1.1;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(tailX, tailY);
        ctx.lineTo(m.x, m.y);
        ctx.stroke();

        ctx.fillStyle = '#fffbeb';
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.radius * 0.72, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}
