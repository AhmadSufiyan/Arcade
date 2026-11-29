/**
 * Multi-layered parallax starfield and procedural nebula dust clouds.
 */
export class Background {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.stars = [];
    this.nebulae = [];
    this._init(width, height);
  }

  _init(width, height) {
    this.stars.length = 0;
    this.nebulae.length = 0;

    // 3 parallax depth layers
    const layerCounts = [65, 42, 24];
    const layerSpeeds = [0.06, 0.14, 0.28];
    const layerSizes = [1.0, 1.5, 2.2];
    const layerColors = ['#7ea8ff', '#b5e8ff', '#38f2ff'];

    for (let layer = 0; layer < 3; layer++) {
      for (let i = 0; i < layerCounts[layer]; i++) {
        this.stars.push({
          x: Math.random() * width,
          y: Math.random() * height,
          size: layerSizes[layer] * (0.75 + Math.random() * 0.55),
          parallax: layerSpeeds[layer],
          driftY: (layer + 1) * 9,
          alpha: 0.28 + Math.random() * 0.65,
          twinklePhase: Math.random() * Math.PI * 2,
          color: layerColors[layer],
        });
      }
    }

    // Soft nebula dust clouds
    const nebulaColors = [
      'rgba(56, 242, 255, 0.045)',
      'rgba(255, 61, 242, 0.04)',
      'rgba(92, 66, 255, 0.05)',
    ];
    for (let i = 0; i < 6; i++) {
      this.nebulae.push({
        x: Math.random() * width,
        y: Math.random() * height,
        radius: 170 + Math.random() * 190,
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
      s.twinklePhase += dt * 2.2;

      if (s.x < -4) s.x += w + 8;
      else if (s.x > w + 4) s.x -= w + 8;
      if (s.y < -4) s.y += h + 8;
      else if (s.y > h + 4) s.y -= h + 8;
    }

    for (const n of this.nebulae) {
      n.x -= camVx * n.parallax * dt;
      n.y += (n.driftY - camVy * n.parallax) * dt;

      if (n.x < -n.radius) n.x = w + n.radius;
      else if (n.x > w + n.radius) n.x = -n.radius;
      if (n.y < -n.radius) n.y = h + n.radius;
      else if (n.y > h + n.radius) n.y = -n.radius;
    }
  }

  render(ctx) {
    // Deep void base
    ctx.fillStyle = '#05060f';
    ctx.fillRect(0, 0, this.width, this.height);

    // Subtle radial nebula clouds
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const n of this.nebulae) {
      const grad = ctx.createRadialGradient(n.x, n.y, 0, n.x, n.y, n.radius);
      grad.addColorStop(0, n.color);
      grad.addColorStop(1, 'rgba(5, 6, 15, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(n.x, n.y, n.radius, 0, Math.PI * 2);
      ctx.fill();
    }

    // Parallax stars
    for (const s of this.stars) {
      const twinkle = 0.7 + 0.3 * Math.sin(s.twinklePhase);
      ctx.globalAlpha = s.alpha * twinkle;
      ctx.fillStyle = s.color;
      ctx.fillRect(s.x, s.y, s.size, s.size);
    }
    ctx.restore();
  }
}
