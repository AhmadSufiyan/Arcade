/**
 * Multi-layered parallax starfield and procedural nebula dust clouds.
 * Includes adaptive performance scaling for mobile and low-spec hardware.
 */
export class Background {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.stars = [];
    this.nebulae = [];
    this.performanceMode = false;
    this._init(width, height);
  }

  setPerformanceMode(enabled) {
    this.performanceMode = !!enabled;
  }

  _init(width, height) {
    this.stars.length = 0;
    this.nebulae.length = 0;

    // 3 parallax depth layers
    const layerCounts = [55, 34, 20];
    const layerSpeeds = [0.06, 0.14, 0.28];
    const layerSizes = [1.0, 1.5, 2.2];
    const layerColors = ['#dbeafe', '#93c5fd', '#58d8ff'];

    for (let layer = 0; layer < 3; layer++) {
      for (let i = 0; i < layerCounts[layer]; i++) {
        const isWarmStar = layer === 0 && i % 9 === 0;
        this.stars.push({
          x: Math.random() * width,
          y: Math.random() * height,
          size: layerSizes[layer] * (0.75 + Math.random() * 0.55),
          parallax: layerSpeeds[layer],
          driftY: (layer + 1) * 9,
          alpha: 0.28 + Math.random() * 0.65,
          twinklePhase: Math.random() * Math.PI * 2,
          color: isWarmStar ? '#fde68a' : layerColors[layer],
          layer,
        });
      }
    }

    // Volumetric deep-space steel-blue & cosmic-indigo nebulae
    const nebulaColors = [
      'rgba(56, 189, 248, 0.065)',
      'rgba(99, 102, 241, 0.06)',
      'rgba(168, 85, 247, 0.05)',
    ];
    for (let i = 0; i < 3; i++) {
      this.nebulae.push({
        x: Math.random() * width,
        y: Math.random() * height,
        radius: 160 + Math.random() * 140,
        parallax: 0.03 + Math.random() * 0.04,
        driftY: 6 + Math.random() * 6,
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

  update(dt, camVx, camVy) {
    const w = this.width;
    const h = this.height;

    for (const s of this.stars) {
      s.x -= camVx * s.parallax * dt;
      s.y += (s.driftY - camVy * s.parallax) * dt;
      if (!this.performanceMode) {
        s.twinklePhase += dt * 2.2;
      }

      if (s.x < -4) s.x += w + 8;
      else if (s.x > w + 4) s.x -= w + 8;
      if (s.y < -4) s.y += h + 8;
      else if (s.y > h + 4) s.y -= h + 8;
    }

    if (!this.performanceMode) {
      for (const n of this.nebulae) {
        n.x -= camVx * n.parallax * dt;
        n.y += (n.driftY - camVy * n.parallax) * dt;

        if (n.x < -n.radius) n.x = w + n.radius;
        else if (n.x > w + n.radius) n.x = -n.radius;
        if (n.y < -n.radius) n.y = h + n.radius;
        else if (n.y > h + n.radius) n.y = -n.radius;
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
    }

    // Parallax stars
    const starsToRender = this.performanceMode ? this.stars.filter(s => s.layer < 2) : this.stars;
    for (const s of starsToRender) {
      const twinkle = this.performanceMode ? 0.85 : 0.7 + 0.3 * Math.sin(s.twinklePhase);
      ctx.globalAlpha = s.alpha * twinkle;
      ctx.fillStyle = s.color;
      ctx.fillRect(s.x, s.y, s.size, s.size);
    }
    ctx.restore();
  }
}
