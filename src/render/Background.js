/**
 * Strong forward-flight parallax background
 * Creates the feeling that the ship is flying into the screen
 * and new space is constantly coming from the top.
 */
export class Background {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.stars = [];
    this.dust = [];
    this.nebulae = [];
    this.speedLines = [];
    this.performanceMode = false;

    this.flightSpeed = 1.0;
    this.targetFlightSpeed = 1.0;

    this._init(width, height);
  }

  setPerformanceMode(enabled) {
    this.performanceMode = !!enabled;
  }

  setFlightSpeed(speed, immediate = false) {
    this.targetFlightSpeed = Math.max(0.4, speed);
    if (immediate) this.flightSpeed = this.targetFlightSpeed;
  }

  spawnSpeedLine() {
    // Disabled full-screen streak lines to preserve projectile clarity
  }

  _init(width, height) {
    this.stars.length = 0;
    this.dust.length = 0;
    this.nebulae.length = 0;
    this.speedLines.length = 0;

    // === STARS (4 layers) ===
    const starLayers = [
      { count: 80, parallax: 0.04, drift: 22, size: 1.0, color: '#c7d2fe' }, // far
      { count: 50, parallax: 0.10, drift: 45, size: 1.4, color: '#93c5fd' },
      { count: 30, parallax: 0.20, drift: 85, size: 2.0, color: '#67e8f9' },
      { count: 16, parallax: 0.35, drift: 140, size: 2.8, color: '#e0f2fe' }, // close
    ];

    for (let l = 0; l < starLayers.length; l++) {
      const layer = starLayers[l];
      for (let i = 0; i < layer.count; i++) {
        this.stars.push({
          x: Math.random() * width,
          y: Math.random() * height,
          size: layer.size * (0.7 + Math.random() * 0.6),
          parallax: layer.parallax,
          driftY: layer.drift * (0.8 + Math.random() * 0.4),
          alpha: 0.3 + Math.random() * 0.65,
          twinkle: Math.random() * Math.PI * 2,
          color: layer.color,
          layer: l,
        });
      }
    }

    // === CLOSE DUST / DEBRIS (strong forward speed cue) ===
    for (let i = 0; i < 25; i++) {
      this.dust.push({
        x: Math.random() * width,
        y: Math.random() * height,
        size: 1.5 + Math.random() * 3.5,
        driftY: 160 + Math.random() * 120,
        alpha: 0.15 + Math.random() * 0.35,
        wobble: Math.random() * Math.PI * 2,
      });
    }

    // === NEBULAE ===
    const colors = [
      'rgba(56, 189, 248, 0.08)',
      'rgba(99, 102, 241, 0.07)',
      'rgba(168, 85, 247, 0.06)',
      'rgba(34, 211, 238, 0.05)',
    ];
    for (let i = 0; i < 5; i++) {
      this.nebulae.push({
        x: Math.random() * width,
        y: Math.random() * height,
        radius: 130 + Math.random() * 200,
        parallax: 0.03 + Math.random() * 0.05,
        driftY: 18 + Math.random() * 25,
        color: colors[i % colors.length],
      });
    }
  }

  resize(width, height) {
    if (width <= 0 || height <= 0) return;
    const sx = width / Math.max(1, this.width);
    const sy = height / Math.max(1, this.height);
    this.width = width;
    this.height = height;

    for (const s of this.stars) { s.x *= sx; s.y *= sy; }
    for (const d of this.dust) { d.x *= sx; d.y *= sy; }
    for (const n of this.nebulae) { n.x *= sx; n.y *= sy; }
  }

  update(dt, camVx = 0, camVy = 0) {
    this.flightSpeed += (this.targetFlightSpeed - this.flightSpeed) * Math.min(1, 3.5 * dt);
    const speed = this.flightSpeed;
    const w = this.width;
    const h = this.height;

    // --- Stars (new space enters from TOP) ---
    for (const s of this.stars) {
      s.x -= camVx * s.parallax * dt;
      s.y += (s.driftY * speed - camVy * s.parallax) * dt;
      s.twinkle += dt * (2.0 + speed * 0.8);

      if (s.x < -8) s.x += w + 16;
      else if (s.x > w + 8) s.x -= w + 16;
      if (s.y > h + 10) {
        s.y = -10;
        s.x = Math.random() * w;
      } else if (s.y < -10) {
        s.y = h + 10;
      }
    }

    // --- Fast dust ---
    for (const d of this.dust) {
      d.y += d.driftY * speed * dt;
      d.x += Math.sin(d.wobble) * 8 * dt;
      d.wobble += dt * 1.5;

      if (d.y > h + 20) {
        d.y = -20;
        d.x = Math.random() * w;
      }
    }

    // --- Nebulae ---
    if (!this.performanceMode) {
      for (const n of this.nebulae) {
        n.x -= camVx * n.parallax * dt;
        n.y += (n.driftY * speed - camVy * n.parallax) * dt;

        if (n.x < -n.radius) n.x = w + n.radius;
        else if (n.x > w + n.radius) n.x = -n.radius;
        if (n.y > h + n.radius) {
          n.y = -n.radius;
          n.x = Math.random() * w;
        } else if (n.y < -n.radius) {
          n.y = h + n.radius;
        }
      }

      this.speedLines.length = 0;
    }
  }

  render(ctx) {
    // Deep space background
    if (typeof ctx.createLinearGradient === 'function') {
      const grad = ctx.createLinearGradient(0, 0, 0, this.height);
      grad.addColorStop(0, '#030712');
      grad.addColorStop(0.5, '#0a1628');
      grad.addColorStop(1, '#040b18');
      ctx.fillStyle = grad;
    } else {
      ctx.fillStyle = '#030712';
    }
    ctx.fillRect(0, 0, this.width, this.height);

    ctx.save();

    // Nebulae (pre-baked radial stamps eliminate per-frame radial gradient allocations)
    if (!this.performanceMode && this.nebulae.length > 0) {
      ctx.globalCompositeOperation = 'lighter';
      for (const n of this.nebulae) {
        if (!n._stamp && typeof document !== 'undefined') {
          try {
            const c = document.createElement('canvas');
            c.width = 128;
            c.height = 128;
            const gctx = c.getContext?.('2d');
            if (gctx && typeof gctx.createRadialGradient === 'function') {
              const g = gctx.createRadialGradient(64, 64, 0, 64, 64, 64);
              g.addColorStop(0, n.color);
              g.addColorStop(1, 'rgba(0,0,0,0)');
              gctx.fillStyle = g;
              gctx.fillRect(0, 0, 128, 128);
              n._stamp = c;
            }
          } catch (_) {}
        }
        if (n._stamp && typeof ctx.drawImage === 'function') {
          const r = n.radius;
          ctx.drawImage(n._stamp, n.x - r, n.y - r, r * 2, r * 2);
        } else if (typeof ctx.createRadialGradient === 'function') {
          const g = ctx.createRadialGradient(n.x, n.y, 0, n.x, n.y, n.radius);
          g.addColorStop(0, n.color);
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(n.x, n.y, n.radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalCompositeOperation = 'source-over';
    }

    // Stars
    const starsToDraw = this.performanceMode
      ? this.stars.filter((s) => s.layer < 3)
      : this.stars;

    for (const s of starsToDraw) {
      const twinkle = 0.6 + 0.4 * Math.sin(s.twinkle);
      ctx.globalAlpha = s.alpha * twinkle;
      ctx.fillStyle = s.color;
      ctx.fillRect(s.x, s.y, s.size, s.size);
    }

    // Fast moving dust (strong forward motion cue)
    if (!this.performanceMode) {
      for (const d of this.dust) {
        ctx.globalAlpha = d.alpha;
        ctx.fillStyle = '#a5f3fc';
        ctx.fillRect(d.x, d.y, d.size, d.size * 1.8);
      }

      if (this.speedLines.length > 0) {
        ctx.strokeStyle = '#bae6fd';
        ctx.lineWidth = 1.25;
        for (const sl of this.speedLines) {
          ctx.globalAlpha = sl.alpha;
          ctx.beginPath();
          ctx.moveTo(sl.x, sl.y);
          ctx.lineTo(sl.x, sl.y - sl.length);
          ctx.stroke();
        }
      }
    }

    ctx.restore();
  }
}
