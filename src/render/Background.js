/**
 * Multi-layered parallax starfield with adjustable flight speed,
 * procedural nebula dust clouds, and high-speed velocity streaks.
 */
export class Background {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.stars = [];
    this.nebulae = [];
    this.speedLines = [];
    this.performanceMode = false;

    // Flight speed system
    this.flightSpeed = 1.0;
    this.targetFlightSpeed = 1.0;

    this._init(width, height);
  }

  setPerformanceMode(enabled) {
    this.performanceMode = !!enabled;
  }

  /** Smoothly change how fast the player feels they are flying */
  setFlightSpeed(speed, immediate = false) {
    this.targetFlightSpeed = Math.max(0.3, speed);
    if (immediate) this.flightSpeed = this.targetFlightSpeed;
  }

  spawnSpeedLine() {
    if (this.performanceMode || this.flightSpeed < 1.3 || this.speedLines.length >= 28) return;
    this.speedLines.push({
      x: Math.random() * this.width,
      y: -25,
      length: 20 + Math.random() * 44,
      speed: 380 + Math.random() * 240,
      alpha: 0.14 + Math.random() * 0.24,
    });
  }

  _init(width, height) {
    this.stars.length = 0;
    this.nebulae.length = 0;
    this.speedLines.length = 0;

    // 4 depth layers for richer forward parallax
    const layers = [
      { count: 70, speed: 0.05, drift: 16, size: 1.0, color: '#dbeafe' }, // far
      { count: 45, speed: 0.12, drift: 32, size: 1.4, color: '#93c5fd' },
      { count: 28, speed: 0.22, drift: 54, size: 1.9, color: '#58d8ff' },
      { count: 14, speed: 0.38, drift: 88, size: 2.5, color: '#e0f2fe' }, // close
    ];

    for (let layer = 0; layer < layers.length; layer++) {
      const L = layers[layer];
      for (let i = 0; i < L.count; i++) {
        const isWarmStar = layer === 0 && i % 11 === 0;
        this.stars.push({
          x: Math.random() * width,
          y: Math.random() * height,
          size: L.size * (0.7 + Math.random() * 0.6),
          parallax: L.speed,
          driftY: L.drift * (0.85 + Math.random() * 0.3),
          alpha: 0.25 + Math.random() * 0.7,
          twinklePhase: Math.random() * Math.PI * 2,
          color: isWarmStar ? '#fde68a' : L.color,
          layer,
        });
      }
    }

    // Volumetric deep-space steel-blue & cosmic-indigo nebulae
    const nebulaColors = [
      'rgba(56, 189, 248, 0.07)',
      'rgba(99, 102, 241, 0.06)',
      'rgba(168, 85, 247, 0.05)',
      'rgba(34, 211, 238, 0.045)',
    ];
    for (let i = 0; i < 4; i++) {
      this.nebulae.push({
        x: Math.random() * width,
        y: Math.random() * height,
        radius: 140 + Math.random() * 180,
        parallax: 0.025 + Math.random() * 0.04,
        driftY: 8 + Math.random() * 10,
        color: nebulaColors[i % nebulaColors.length],
      });
    }
  }

  resize(width, height) {
    if (width <= 0 || height <= 0) return;
    const scaleX = width / Math.max(1, this.width);
    const scaleY = height / Math.max(1, this.height);
    this.width = width;
    this.height = height;
    for (const s of this.stars) {
      s.x *= scaleX;
      s.y *= scaleY;
    }
    for (const n of this.nebulae) {
      n.x *= scaleX;
      n.y *= scaleY;
    }
  }

  update(dt, camVx = 0, camVy = 0) {
    this.flightSpeed += (this.targetFlightSpeed - this.flightSpeed) * Math.min(1, 4 * dt);

    const w = this.width;
    const h = this.height;
    const speed = this.flightSpeed;

    for (const s of this.stars) {
      s.x -= camVx * s.parallax * dt;
      s.y += (s.driftY * speed - camVy * s.parallax) * dt;
      if (!this.performanceMode) {
        s.twinklePhase += dt * (1.8 + speed * 0.6);
      }

      if (s.x < -6) s.x += w + 12;
      else if (s.x > w + 6) s.x -= w + 12;
      if (s.y < -6) s.y += h + 12;
      else if (s.y > h + 6) s.y -= h + 12;
    }

    if (!this.performanceMode) {
      for (const n of this.nebulae) {
        n.x -= camVx * n.parallax * dt;
        n.y += (n.driftY * speed - camVy * n.parallax) * dt;

        if (n.x < -n.radius) n.x = w + n.radius;
        else if (n.x > w + n.radius) n.x = -n.radius;
        if (n.y < -n.radius) n.y = h + n.radius;
        else if (n.y > h + n.radius) n.y = -n.radius;
      }

      if (speed >= 1.3 && Math.random() < Math.min(0.6, (speed - 1.2) * dt * 24)) {
        this.spawnSpeedLine();
      }
      for (let i = this.speedLines.length - 1; i >= 0; i--) {
        const sl = this.speedLines[i];
        sl.y += sl.speed * speed * dt;
        if (sl.y - sl.length > h + 20) {
          this.speedLines.splice(i, 1);
        }
      }
    }
  }

  render(ctx) {
    // Deep cosmic steel-navy gradient sky
    if (typeof ctx.createLinearGradient === 'function') {
      const skyGrad = ctx.createLinearGradient(0, 0, 0, this.height);
      skyGrad.addColorStop(0, '#040917');
      skyGrad.addColorStop(0.55, '#08142c');
      skyGrad.addColorStop(1, '#050c1d');
      ctx.fillStyle = skyGrad;
    } else {
      ctx.fillStyle = '#040917';
    }
    ctx.fillRect(0, 0, this.width, this.height);

    ctx.save();

    // Distant planetary limb + soft atmospheric rim glow (matches orbital combat theme)
    if (!this.performanceMode && typeof ctx.createRadialGradient === 'function') {
      const planetR = Math.max(this.width, this.height) * 0.62;
      const px = this.width * 0.86;
      const py = this.height * 1.18;

      const atmoGrad = ctx.createRadialGradient(px, py, planetR * 0.88, px, py, planetR * 1.12);
      atmoGrad.addColorStop(0, 'rgba(10, 22, 48, 0.85)');
      atmoGrad.addColorStop(0.45, 'rgba(56, 189, 248, 0.16)');
      atmoGrad.addColorStop(0.75, 'rgba(129, 140, 248, 0.07)');
      atmoGrad.addColorStop(1, 'rgba(4, 9, 23, 0)');
      ctx.fillStyle = atmoGrad;
      ctx.beginPath();
      ctx.arc(px, py, planetR * 1.12, 0, Math.PI * 2);
      ctx.fill();

      // Thin sunlit crescent horizon highlight
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.24)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py, planetR * 0.96, Math.PI * 1.05, Math.PI * 1.65);
      ctx.stroke();

      // Subtle horizon starlight flare
      const flareX = this.width * 0.78;
      const flareY = this.height * 0.36;
      const flareGrad = ctx.createRadialGradient(flareX, flareY, 0, flareX, flareY, 150);
      flareGrad.addColorStop(0, 'rgba(186, 230, 253, 0.12)');
      flareGrad.addColorStop(0.35, 'rgba(56, 189, 248, 0.04)');
      flareGrad.addColorStop(1, 'rgba(4, 9, 23, 0)');
      ctx.fillStyle = flareGrad;
      ctx.beginPath();
      ctx.arc(flareX, flareY, 150, 0, Math.PI * 2);
      ctx.fill();
    }

    // Skip heavy radial gradient fill operations in Performance Mode
    if (!this.performanceMode && this.nebulae.length > 0) {
      ctx.globalCompositeOperation = 'lighter';
      for (const n of this.nebulae) {
        const grad = ctx.createRadialGradient(n.x, n.y, 0, n.x, n.y, n.radius);
        grad.addColorStop(0, n.color);
        grad.addColorStop(1, 'rgba(4, 9, 23, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
    }

    // Parallax stars (motion blur streaks on close stars at high speed)
    const starsToRender = this.performanceMode ? this.stars.filter((s) => s.layer < 3) : this.stars;
    for (const s of starsToRender) {
      const twinkle = this.performanceMode ? 0.85 : 0.65 + 0.35 * Math.sin(s.twinklePhase);
      ctx.globalAlpha = s.alpha * twinkle;
      ctx.fillStyle = s.color;
      if (s.layer >= 2 && this.flightSpeed > 1.25) {
        const streakH = s.size + (this.flightSpeed - 1.0) * (s.layer === 3 ? 11 : 5);
        ctx.fillRect(s.x, s.y - streakH * 0.5, s.size * 0.9, streakH);
      } else {
        ctx.fillRect(s.x, s.y, s.size, s.size);
      }
    }

    // High-speed translucent speed lines
    if (!this.performanceMode && this.speedLines.length > 0) {
      ctx.strokeStyle = '#bae6fd';
      ctx.lineWidth = 1.2;
      for (const sl of this.speedLines) {
        ctx.globalAlpha = sl.alpha;
        ctx.beginPath();
        ctx.moveTo(sl.x, sl.y);
        ctx.lineTo(sl.x, sl.y - sl.length);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}
