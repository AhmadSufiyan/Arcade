/**
 * Environmental particles, distant invasion silhouettes, subtle light rays,
 * vignette, Phase Dash streaks, and Boss atmospheric darkening & rim lighting.
 */
export class EnvironmentEffects {
  constructor(width, height) {
    this.width = Math.max(1, width || 1280);
    this.height = Math.max(1, height || 720);
    this.performanceMode = false;

    this.bossActive = false;
    this.bossFactor = 0; // Smooth 0..1 darkening/lighting blend
    this.bossAccent = [255, 56, 92];
    this.dashTimer = 0;
    this.lightPhase = 0;
    this.sectorIndex = 0;
    this.waveTintRgb = [56, 242, 255];
    this.waveTintTimer = 0;
    this.waveTintMaxTimer = 5.0;
    this.waveTintPeakAlpha = 0.065;
    this.weatherKind = 'calm';
    this._lightningPulse = 0;

    this.dustClouds = [];
    this.dust = [];
    this.speedLines = [];
    this.invasionShips = [];
    // Reusable low-resolution volumetric dust textures avoid rebuilding radial gradients every frame.
    this._dustStampCache = new Map();
    this.warpRings = [
      { progress: 0.12, offsetX: 0 },
      { progress: 0.48, offsetX: -0.06 },
      { progress: 0.84, offsetX: 0.05 },
    ];

    this._initParticles();
  }

  _initParticles() {
    const isMobile = this.width < 640;
    const cloudCount = isMobile ? 4 : 6;
    const dustCount = isMobile ? 22 : 28;

    this.dustClouds = Array.from({ length: cloudCount }, (_, i) => ({
      x: Math.random() * this.width,
      y: Math.random() * this.height,
      radius: 90 + Math.random() * 140,
      parallax: 0.42 + (i % 3) * 0.11,
      driftY: 115 + (i % 3) * 40,
      alpha: 0.05 + (i % 2) * 0.03,
    }));

    this.dust = Array.from({ length: dustCount }, () => ({
      x: Math.random() * this.width,
      y: Math.random() * this.height,
      size: 1.6 + Math.random() * 3.0,
      driftY: 170 + Math.random() * 135,
      alpha: 0.18 + Math.random() * 0.36,
      wobble: Math.random() * Math.PI * 2,
    }));

    this.invasionShips = Array.from({ length: 5 }, (_, i) => ({
      x: this.width * (0.12 + i * 0.19),
      y: this.height * (0.16 + ((i * 23) % 7) * 0.1),
      vx: (i % 2 === 0 ? 1 : -1) * (10 + i * 3),
      vy: 4 + (i % 3) * 2.5,
      scale: 0.55 + (i % 3) * 0.22,
      kind: i % 3,
      phase: i * 1.4,
    }));
  }

  setPerformanceMode(enabled) {
    this.performanceMode = Boolean(enabled);
  }

  setSector(sectorIdx = 0) {
    this.sectorIndex = Math.max(0, Math.min(9, Math.floor(sectorIdx || 0)));
  }

  setWaveIdentity(identity = null) {
    if (!identity) return;
    const hex = String(identity.accentColor || '#38f2ff');
    if (hex.startsWith('#') && hex.length === 7) {
      this.waveTintRgb = [
        parseInt(hex.slice(1, 3), 16) || 56,
        parseInt(hex.slice(3, 5), 16) || 242,
        parseInt(hex.slice(5, 7), 16) || 255,
      ];
    }
    this.weatherKind = String(identity.weather || 'calm');
    this.waveTintPeakAlpha = identity.isBreather ? 0.045 : 0.072;
    this.waveTintMaxTimer = 5.2;
    this.waveTintTimer = this.waveTintMaxTimer;
    this._lightningPulse = this.weatherKind === 'distant_lightning' ? 0.6 : 0;
  }

  setBossMode(active, accentColor = null) {
    this.bossActive = Boolean(active);
    if (accentColor && typeof accentColor === 'string' && accentColor.startsWith('#') && accentColor.length === 7) {
      this.bossAccent = [
        parseInt(accentColor.slice(1, 3), 16) || 255,
        parseInt(accentColor.slice(3, 5), 16) || 56,
        parseInt(accentColor.slice(5, 7), 16) || 92,
      ];
    } else if (!active) {
      this.bossAccent = [255, 56, 92];
    }
  }

  triggerDash(duration = 0.25) {
    this.dashTimer = Math.max(this.dashTimer, duration);
    for (let i = 0; i < 6; i++) {
      this.spawnSpeedLine(true);
    }
  }

  spawnSpeedLine(_force = false) {
    // Disabled full-screen streak lines to keep combat sightlines clean
  }

  resize(width, height) {
    if (width <= 0 || height <= 0) return;
    const sx = width / Math.max(1, this.width);
    const sy = height / Math.max(1, this.height);
    this.width = width;
    this.height = height;
    for (const d of this.dust) {
      d.x *= sx;
      d.y *= sy;
    }
    for (const dc of this.dustClouds) {
      dc.x *= sx;
      dc.y *= sy;
    }
    for (const s of this.invasionShips) {
      s.x *= sx;
      s.y *= sy;
    }
  }

  update(dt, velX, velY, flightSpeed = 1.0, warpFactor = 0, isBoosting = false) {
    this.lightPhase += dt * 0.45;
    const bossTarget = this.bossActive ? 1 : 0;
    this.bossFactor += (bossTarget - this.bossFactor) * Math.min(1, dt * 1.8);
    if (this.waveTintTimer > 0) {
      this.waveTintTimer = Math.max(0, this.waveTintTimer - dt);
    }
    if (this._lightningPulse > 0) {
      this._lightningPulse = Math.max(0, this._lightningPulse - dt * 2.2);
    } else if (this.weatherKind === 'distant_lightning' && Math.random() < dt * 0.25) {
      this._lightningPulse = 0.55 + Math.random() * 0.35;
    }

    if (this.dashTimer > 0) {
      this.dashTimer = Math.max(0, this.dashTimer - dt);
    }

    if (this.performanceMode) return;

    for (const dc of this.dustClouds) {
      dc.x += velX * dc.parallax * 0.28 * dt;
      dc.y += (dc.driftY * flightSpeed + velY * dc.parallax * 0.35) * dt;
      if (dc.x < -dc.radius) dc.x = this.width + dc.radius;
      else if (dc.x > this.width + dc.radius) dc.x = -dc.radius;
      if (dc.y > this.height + dc.radius) {
        dc.y = -dc.radius;
        dc.x = Math.random() * this.width;
      }
    }

    for (const d of this.dust) {
      d.y += d.driftY * flightSpeed * dt;
      d.x += Math.sin(d.wobble) * 10 * dt;
      d.wobble += dt * 1.6;
      if (d.y > this.height + 20) {
        d.y = -20;
        d.x = Math.random() * this.width;
      }
    }

    this.speedLines.length = 0;

    for (const s of this.invasionShips) {
      s.phase += dt * 2.2;
      s.x += (s.vx + velX * 0.03) * dt;
      s.y += (Math.max(10, s.vy) + Math.max(0, velY) * 0.06) * dt;
      if (s.x < -70) s.x = this.width + 70;
      else if (s.x > this.width + 70) s.x = -70;
      if (s.y < -70) s.y = this.height + 70;
      else if (s.y > this.height + 70) s.y = -70;
    }

    // Advance perspective orbital Aether Warp Rings down the flight corridor
    for (let i = 0; i < this.warpRings.length; i++) {
      const r = this.warpRings[i];
      r.progress += dt * (0.14 * flightSpeed + warpFactor * 0.28);
      if (r.progress >= 1.18) {
        r.progress -= 1.18;
        r.offsetX = (Math.random() - 0.5) * 0.14;
      }
    }
  }

  renderPreStars(ctx, theme) {
    if (this.performanceMode) return;

    // Subtle sci-fi tactical radar grid across deep space arena (intensifies during Boss encounters)
    ctx.save();
    const gridStep = this.width < 640 ? 48 : 56;
    const bossGridBoost = this.bossFactor > 0.05 ? this.bossFactor * 0.045 : 0;
    ctx.strokeStyle = this.bossFactor > 0.2
      ? `rgba(${this.bossAccent[0]}, ${this.bossAccent[1]}, ${this.bossAccent[2]}, ${(0.035 + bossGridBoost).toFixed(3)})`
      : 'rgba(56, 242, 255, 0.038)';
    ctx.lineWidth = this.bossFactor > 0.2 ? 1.25 : 1;
    ctx.beginPath();
    for (let gx = gridStep * 0.5; gx < this.width; gx += gridStep) {
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, this.height);
    }
    for (let gy = gridStep * 0.5; gy < this.height; gy += gridStep) {
      ctx.moveTo(0, gy);
      ctx.lineTo(this.width, gy);
    }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(56, 242, 255, 0.075)';
    ctx.beginPath();
    for (let gx = gridStep * 0.5; gx < this.width; gx += gridStep * 2) {
      for (let gy = gridStep * 0.5; gy < this.height; gy += gridStep * 2) {
        ctx.moveTo(gx - 3, gy);
        ctx.lineTo(gx + 3, gy);
        ctx.moveTo(gx, gy - 3);
        ctx.lineTo(gx, gy + 3);
      }
    }
    ctx.stroke();
    ctx.restore();

    // 0. Perspective Aether Warp Gate Rings (recessed glowing arches down flight corridor)
    if (typeof ctx.ellipse === 'function') {
      ctx.save();
      const vCol = theme.vignette || [67, 234, 255];
      const sCol = theme.nebulaSecondary || [168, 85, 247];
      for (let i = 0; i < this.warpRings.length; i++) {
        const ring = this.warpRings[i];
        const p = Math.max(0.02, ring.progress);
        const depthScale = Math.pow(p, 1.35);
        const cx = this.width * (0.5 + ring.offsetX * (1 - p * 0.5));
        const cy = this.height * (0.18 + p * 0.72);
        const rx = Math.max(24, this.width * 0.44 * depthScale);
        const ry = Math.max(8, rx * 0.26);
        const alpha = Math.sin(Math.min(1, p) * Math.PI) * 0.14 * (1 - this.bossFactor * 0.35);
        if (alpha <= 0.01) continue;

        ctx.strokeStyle = `rgba(${Math.round(vCol[0])}, ${Math.round(vCol[1])}, ${Math.round(vCol[2])}, ${alpha})`;
        ctx.lineWidth = 1.4 + depthScale * 2.2;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, Math.PI * 0.92, Math.PI * 2.08);
        ctx.stroke();

        ctx.strokeStyle = `rgba(${Math.round(sCol[0])}, ${Math.round(sCol[1])}, ${Math.round(sCol[2])}, ${alpha * 0.6})`;
        ctx.lineWidth = 1.0;
        ctx.setLineDash([10, 12]);
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx * 1.06, ry * 1.06, 0, Math.PI, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      // Sector-specific architectural cosmic silhouettes (Void Spires / Chrono Expanse / Aether Core)
      const worldIdx = Math.floor((this.sectorIndex || 0) / 2);
      if (worldIdx === 1) {
        // Void Spires crystalline obelisk silhouettes along horizon flanks
        ctx.fillStyle = `rgba(${Math.round(vCol[0])}, ${Math.round(vCol[1])}, ${Math.round(vCol[2])}, 0.08)`;
        for (const sx of [0.08, 0.16, 0.84, 0.92]) {
          const bx = this.width * sx;
          ctx.beginPath();
          ctx.moveTo(bx - 16, this.height);
          ctx.lineTo(bx, this.height * 0.56);
          ctx.lineTo(bx + 16, this.height);
          ctx.closePath();
          ctx.fill();
        }
      } else if (worldIdx === 3) {
        // Chrono Expanse subtle concentric clockwork orbit arc
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.11)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(this.width * 0.5, this.height * 0.48, Math.min(this.width, this.height) * 0.36, 0, Math.PI * 2);
        ctx.stroke();
      } else if (worldIdx >= 4) {
        // Aether Core cosmic conduit convergence beams
        ctx.strokeStyle = 'rgba(192, 132, 252, 0.10)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(0, this.height * 0.2);
        ctx.lineTo(this.width * 0.5, this.height * 0.45);
        ctx.lineTo(this.width, this.height * 0.2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Subtle Tactical Blueprint Grid so ships & bright projectiles pop cleanly
    if (!this.performanceMode && typeof ctx.moveTo === 'function') {
      const gridAlpha = Math.max(0.012, 0.026 * (1 - this.bossFactor * 0.55));
      const step = this.width < 640 ? 48 : 58;
      const offY = (this.lightPhase * 32) % step;
      ctx.save();
      ctx.strokeStyle = `rgba(34, 211, 238, ${gridAlpha.toFixed(3)})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let gx = step; gx < this.width; gx += step) {
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, this.height);
      }
      for (let gy = offY; gy < this.height; gy += step) {
        ctx.moveTo(0, gy);
        ctx.lineTo(this.width, gy);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Distant alien fleet silhouettes passing silently in the deep backdrop
    ctx.save();
    for (let i = 0; i < this.invasionShips.length; i++) {
      const s = this.invasionShips[i];
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.scale(s.scale, s.scale);
      ctx.globalAlpha = 0.14 * (1 - this.bossFactor * 0.45);
      ctx.fillStyle = '#090e1c';
      ctx.strokeStyle = 'rgba(139, 92, 246, 0.22)';
      ctx.lineWidth = 1.2;

      ctx.beginPath();
      if (s.kind === 0) {
        ctx.moveTo(0, 14);
        ctx.lineTo(-22, -6);
        ctx.lineTo(-8, -14);
        ctx.lineTo(0, -6);
        ctx.lineTo(8, -14);
        ctx.lineTo(22, -6);
      } else if (s.kind === 1) {
        ctx.ellipse(0, 0, 20, 7, 0, 0, Math.PI * 2);
      } else {
        ctx.moveTo(0, 16);
        ctx.lineTo(-14, -10);
        ctx.lineTo(0, -16);
        ctx.lineTo(14, -10);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      const thrAlpha = 0.25 + 0.15 * Math.sin(s.phase);
      ctx.fillStyle = `rgba(244, 63, 94, ${thrAlpha})`;
      ctx.beginPath();
      ctx.arc(0, -8, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    // Subtle volumetric atmospheric light shafts
    if (typeof ctx.createLinearGradient === 'function') {
      ctx.save();
      const rayPulse = 0.032 + 0.014 * Math.sin(this.lightPhase);
      const rayCol = this.bossFactor > 0.2 ? this.bossAccent : theme.nebulaPrimary;
      const g = ctx.createLinearGradient(0, 0, this.width * 0.65, this.height * 0.85);
      g.addColorStop(0, `rgba(${Math.round(rayCol[0])}, ${Math.round(rayCol[1])}, ${Math.round(rayCol[2])}, ${rayPulse * (1 + this.bossFactor * 0.65)})`);
      g.addColorStop(0.55, `rgba(${Math.round(rayCol[0])}, ${Math.round(rayCol[1])}, ${Math.round(rayCol[2])}, ${rayPulse * 0.25})`);
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(this.width * 0.52, 0);
      ctx.lineTo(this.width, this.height * 0.78);
      ctx.lineTo(this.width * 0.22, this.height);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Soft volumetric dust clouds. Cache a small radial stamp per quantized sector tint;
    // drawImage is substantially cheaper than allocating 4-6 gradients on every frame.
    if (this.dustClouds.length > 0) {
      const c = theme.nebulaPrimary || [67, 211, 238];
      const rgb = c.map((v) => Math.max(0, Math.min(255, Math.round(v / 24) * 24)));
      const stampKey = rgb.join(',');
      let stamp = this._dustStampCache.get(stampKey);
      if (!stamp && typeof document !== 'undefined' && typeof document.createElement === 'function') {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = 128;
          canvas.height = 128;
          const stampCtx = canvas.getContext?.('2d');
          if (stampCtx && typeof stampCtx.createRadialGradient === 'function') {
            const gradient = stampCtx.createRadialGradient(64, 64, 0, 64, 64, 64);
            gradient.addColorStop(0, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.08)`);
            gradient.addColorStop(0.58, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.03)`);
            gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
            stampCtx.fillStyle = gradient;
            stampCtx.fillRect(0, 0, 128, 128);
            stamp = canvas;
            if (this._dustStampCache.size >= 8) this._dustStampCache.clear();
            this._dustStampCache.set(stampKey, stamp);
          }
        } catch (_) {
          stamp = null;
        }
      }

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < this.dustClouds.length; i++) {
        const dc = this.dustClouds[i];
        const diameter = dc.radius * 2;
        ctx.globalAlpha = Math.min(1, dc.alpha / 0.08);
        if (stamp && typeof ctx.drawImage === 'function') {
          ctx.drawImage(stamp, dc.x - dc.radius, dc.y - dc.radius, diameter, diameter);
        } else if (typeof ctx.createRadialGradient === 'function') {
          const dGrad = ctx.createRadialGradient(dc.x, dc.y, 0, dc.x, dc.y, dc.radius);
          dGrad.addColorStop(0, `rgba(${Math.round(c[0])}, ${Math.round(c[1])}, ${Math.round(c[2])}, ${dc.alpha})`);
          dGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.globalAlpha = 1;
          ctx.fillStyle = dGrad;
          ctx.beginPath();
          ctx.arc(dc.x, dc.y, dc.radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }
  }

  renderPostStars(ctx, theme) {
    ctx.save();
    // Foreground space debris / cosmic dust specks
    if (!this.performanceMode && this.dust.length > 0) {
      ctx.fillStyle = '#a5f3fc';
      for (let i = 0; i < this.dust.length; i++) {
        const d = this.dust[i];
        ctx.globalAlpha = d.alpha;
        ctx.fillRect(d.x, d.y, d.size, d.size * 2.1);
      }
    }

    // Phase Dash / Boost velocity streaks & shimmer distortion
    if (!this.performanceMode && this.speedLines.length > 0) {
      ctx.strokeStyle = this.dashTimer > 0 ? '#67e8f9' : '#bae6fd';
      ctx.lineWidth = this.dashTimer > 0 ? 1.85 : 1.25;
      for (let i = 0; i < this.speedLines.length; i++) {
        const sl = this.speedLines[i];
        ctx.globalAlpha = this.dashTimer > 0 ? Math.min(0.85, sl.alpha * 1.8) : sl.alpha;
        ctx.beginPath();
        ctx.moveTo(sl.x, sl.y);
        ctx.lineTo(sl.x, sl.y - sl.length);
        ctx.stroke();
      }
    }
    ctx.restore();

    // Boss background effect: luminous pulsing combat aura & perimeter surge from Boss Arrival until Boss Killed
    if (this.bossFactor > 0.02) {
      ctx.save();
      const rimPulse = 0.72 + 0.28 * Math.sin(this.lightPhase * 3.4);
      const bc = this.bossAccent;
      ctx.fillStyle = `rgba(${bc[0]}, ${bc[1]}, ${bc[2]}, ${(0.075 * this.bossFactor * rimPulse).toFixed(3)})`;
      ctx.fillRect(0, 0, this.width, this.height);

      if (typeof ctx.createRadialGradient === 'function') {
        const bVig = ctx.createRadialGradient(
          this.width * 0.5,
          this.height * 0.5,
          Math.min(this.width, this.height) * 0.20,
          this.width * 0.5,
          this.height * 0.5,
          Math.max(this.width, this.height) * 0.80
        );
        bVig.addColorStop(0, 'rgba(0, 0, 0, 0)');
        bVig.addColorStop(0.65, `rgba(${bc[0]}, ${bc[1]}, ${bc[2]}, ${(0.14 * this.bossFactor * rimPulse).toFixed(3)})`);
        bVig.addColorStop(1, `rgba(${bc[0]}, ${bc[1]}, ${bc[2]}, ${(0.28 * this.bossFactor * rimPulse).toFixed(3)})`);
        ctx.fillStyle = bVig;
        ctx.fillRect(0, 0, this.width, this.height);
      }
      ctx.restore();
    } else if (typeof ctx.createRadialGradient === 'function') {
      // Symmetrical atmospheric vignette preserving full upper & lower half brightness
      const v = theme.vignette;
      const vigGrad = ctx.createRadialGradient(
        this.width * 0.5,
        this.height * 0.5,
        Math.min(this.width, this.height) * 0.30,
        this.width * 0.5,
        this.height * 0.5,
        Math.max(this.width, this.height) * 0.85
      );
      vigGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
      vigGrad.addColorStop(0.75, `rgba(${Math.round(v[0])}, ${Math.round(v[1])}, ${Math.round(v[2])}, 0.06)`);
      vigGrad.addColorStop(1, 'rgba(2, 6, 16, 0.26)');
      ctx.fillStyle = vigGrad;
      ctx.fillRect(0, 0, this.width, this.height);
    }

    // Per-wave 4-6s Sky Micro-Tint + lightweight encounter Weather Layer (safe on mobile)
    if (this.waveTintTimer > 0 && !this.performanceMode) {
      const fade = Math.sin(Math.min(1, this.waveTintTimer / Math.max(0.1, this.waveTintMaxTimer)) * Math.PI);
      const tAlpha = this.waveTintPeakAlpha * fade;
      if (tAlpha > 0.004) {
        ctx.save();
        ctx.fillStyle = `rgba(${this.waveTintRgb[0]}, ${this.waveTintRgb[1]}, ${this.waveTintRgb[2]}, ${tAlpha.toFixed(3)})`;
        ctx.fillRect(0, 0, this.width, this.height);
        ctx.restore();
      }
    }
    if (!this.performanceMode && this.weatherKind && this.weatherKind !== 'calm') {
      ctx.save();
      if (this.weatherKind === 'distant_lightning' && this._lightningPulse > 0.05) {
        ctx.strokeStyle = `rgba(${this.waveTintRgb[0]}, ${this.waveTintRgb[1]}, ${this.waveTintRgb[2]}, ${(0.18 * this._lightningPulse).toFixed(3)})`;
        ctx.lineWidth = 1.6;
        const bx = this.width * 0.78;
        ctx.beginPath();
        ctx.moveTo(bx, 0);
        ctx.lineTo(bx - 18, this.height * 0.16);
        ctx.lineTo(bx + 12, this.height * 0.28);
        ctx.lineTo(bx - 14, this.height * 0.44);
        ctx.stroke();
      } else if (this.weatherKind === 'solar_flares' && typeof ctx.createLinearGradient === 'function') {
        const sg = ctx.createLinearGradient(0, 0, this.width, this.height * 0.45);
        sg.addColorStop(0, 'rgba(251, 146, 60, 0.055)');
        sg.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = sg;
        ctx.fillRect(0, 0, this.width, this.height * 0.45);
      } else if (this.weatherKind === 'phase_fog') {
        const pulse = 0.025 + 0.015 * Math.sin(this.lightPhase * 2.1);
        ctx.fillStyle = `rgba(139, 92, 246, ${pulse.toFixed(3)})`;
        ctx.fillRect(0, this.height * 0.55, this.width, this.height * 0.45);
      }
      ctx.restore();
    }
  }
}
