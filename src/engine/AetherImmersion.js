/**
 * Aether Drift — Galaxy Immersion, Warp Effects & Procedural Audio Module
 * Consolidated zero-dependency HTML5 Canvas + Web Audio API suite:
 *   1. GalaxyBackground  - 3-layer parallax starfield, dynamic speed-line stretching,
 *                          offscreen procedural nebula with smooth wave RGB color shifts,
 *                          and low-contrast drifting vector planets & asteroids.
 *   2. WarpPortal        - Neon slipspace rift animation with radial sparks & Z-axis emergence.
 *   3. WarpEmergence     - Z-axis scale-up emergence transform for spawning hostiles.
 *   4. GameCamera        - Velocity/aim look-ahead offset, smooth boost FOV zoom-out,
 *                          trauma-based screen shake, and screenToWorld() conversion.
 *   5. ThrusterAudio     - Procedural Web Audio continuous engine hum + boost whoosh
 *                          synced in real time to player velocity.
 */

export class GalaxyBackground {
  constructor(width, height) {
    this.width = Math.max(1, width || 1280);
    this.height = Math.max(1, height || 720);
    this.performanceMode = false;

    // 4 depth layers: [far, mid-far, near stars, ultra-close cosmic streaks]
    this.layerConfigs = [
      { count: 80, speedMult: 0.08, driftY: 22, sizeMin: 0.8, sizeMax: 1.4, alpha: 0.36, stretchMult: 0.25, colors: ['#8ab4f8', '#dbeafe', '#fde68a'] },
      { count: 55, speedMult: 0.24, driftY: 54, sizeMin: 1.2, sizeMax: 2.0, alpha: 0.62, stretchMult: 0.65, colors: ['#93c5fd', '#e0f2fe', '#ffffff'] },
      { count: 32, speedMult: 0.54, driftY: 104, sizeMin: 1.6, sizeMax: 2.5, alpha: 0.84, stretchMult: 1.35, colors: ['#38f2ff', '#ffffff', '#a5f3fc'] },
      { count: 16, speedMult: 0.98, driftY: 175, sizeMin: 2.0, sizeMax: 3.1, alpha: 0.95, stretchMult: 2.2, colors: ['#e0f7ff', '#38f2ff', '#ffbe4d'] },
    ];

    // Wave color palettes (cycles automatically for higher waves)
    this.waveThemes = [
      // Wave 1: Deep Cyber Cyan & Indigo
      {
        bg: [5, 7, 14],
        nebulaPrimary: [0, 180, 216],
        nebulaSecondary: [114, 9, 183],
        vignette: [0, 243, 255],
      },
      // Wave 2: Solar Amber & Deep Violet
      {
        bg: [12, 7, 16],
        nebulaPrimary: [255, 158, 0],
        nebulaSecondary: [131, 56, 236],
        vignette: [255, 190, 11],
      },
      // Wave 3: Crimson Breach & Magenta
      {
        bg: [16, 5, 10],
        nebulaPrimary: [255, 42, 109],
        nebulaSecondary: [157, 2, 8],
        vignette: [255, 42, 109],
      },
      // Wave 4: Emerald Nebula & Teal
      {
        bg: [4, 14, 12],
        nebulaPrimary: [6, 214, 160],
        nebulaSecondary: [17, 138, 178],
        vignette: [6, 214, 160],
      },
    ];

    this.currentTheme = this.#cloneTheme(this.waveThemes[0]);
    this.targetTheme = this.#cloneTheme(this.waveThemes[0]);
    this.colorTransitionSpeed = 1.2;

    this.stars = [];
    this.nebulaX = 0;
    this.nebulaY = 0;

    // Distant celestial landmarks (planets & asteroid silhouettes)
    this.landmarks = [
      {
        type: 'planet',
        x: this.width * 0.18,
        y: this.height * 0.28,
        radius: 56,
        speedMult: 0.04,
        rotation: 0.15,
        rotSpeed: 0,
        hasRings: true,
        ringTilt: -0.32,
        vertices: [],
      },
      {
        type: 'asteroid',
        x: this.width * 0.84,
        y: this.height * 0.72,
        radius: 22,
        speedMult: 0.08,
        rotation: 0.8,
        rotSpeed: 0.25,
        hasRings: false,
        ringTilt: 0,
        vertices: Array.from({ length: 10 }, (_, idx) => {
          const a = (idx / 10) * Math.PI * 2;
          const r = 22 * (0.74 + ((idx * 37) % 10) * 0.035);
          return { x: Math.cos(a) * r, y: Math.sin(a) * r };
        }),
      },
    ];
    this.landmarkSpawnTimer = 4.5;

    // Blazing meteorites & distant alien invasion backdrop fleet
    this.meteorites = [];
    this.meteoriteTimer = 2.4;
    this.invasionShips = Array.from({ length: 5 }, (_, i) => ({
      x: this.width * (0.12 + i * 0.19),
      y: this.height * (0.16 + ((i * 23) % 7) * 0.1),
      vx: (i % 2 === 0 ? 1 : -1) * (10 + i * 3),
      vy: 4 + (i % 3) * 2.5,
      scale: 0.55 + (i % 3) * 0.22,
      kind: i % 3,
      phase: i * 1.4,
    }));

    // Velocity, dynamic flight speed & warp state
    this.velX = 0;
    this.velY = 120;
    this.warpFactor = 0;
    this.flightSpeed = 1.0;
    this.targetFlightSpeed = 1.0;

    // Close fast-passing dust clouds, speed lines & shooting stars for strong forward velocity
    this.dustClouds = Array.from({ length: 6 }, (_, i) => ({
      x: Math.random() * this.width,
      y: Math.random() * this.height,
      radius: 90 + Math.random() * 140,
      parallax: 0.42 + (i % 3) * 0.11,
      driftY: 95 + (i % 3) * 35,
      alpha: 0.045 + (i % 2) * 0.025,
    }));
    this.speedLines = [];
    this.shootingStars = [];
    this.shootingStarTimer = 3.2;

    // Static Black Hole Singularity with circularly rotating accretion outliner
    this.blackHoleTime = 0;
    this.blackHoleArcs = Array.from({ length: 18 }, (_, i) => ({
      angle: (i / 18) * Math.PI * 2 + Math.random() * 0.35,
      span: 0.38 + (i % 4) * 0.16,
      radiusMult: 1.04 + (i % 6) * 0.085,
      speed: (0.42 + (i % 5) * 0.14) * (i % 2 === 0 ? 1 : 0.72),
      width: 1.2 + (i % 3) * 1.1,
      alpha: 0.34 + (i % 4) * 0.14,
      hot: i % 3 === 0,
    }));

    // Offscreen canvases for alpha masks and cached tinted clouds (only in browser Canvas environments)
    this._canUseOffscreen = typeof document !== 'undefined' && typeof document.createElement === 'function';
    if (this._canUseOffscreen) {
      this.primaryMask = this.#createCloudMask([
        { x: 0.25, y: 0.30, r: 0.45, alpha: 0.11 },
        { x: 0.80, y: 0.20, r: 0.35, alpha: 0.08 },
      ]);
      this.secondaryMask = this.#createCloudMask([
        { x: 0.72, y: 0.68, r: 0.50, alpha: 0.12 },
        { x: 0.20, y: 0.80, r: 0.38, alpha: 0.07 },
      ]);

      this.tempTintCanvas = document.createElement('canvas');
      this.tempTintCanvas.width = this.width;
      this.tempTintCanvas.height = this.height;

      this.tintedNebulaCanvas = document.createElement('canvas');
      this.tintedNebulaCanvas.width = this.width;
      this.tintedNebulaCanvas.height = this.height;
      this.#rebuildTintedNebula();
    } else {
      this.primaryMask = null;
      this.secondaryMask = null;
      this.tempTintCanvas = null;
      this.tintedNebulaCanvas = null;
    }

    this.#initStars();
  }

  setPerformanceMode(enabled) {
    this.performanceMode = Boolean(enabled);
  }

  /**
   * Smoothly modulate global flight speed (normal 1.0, boost/overdrive 1.8+, boss/slowmo 0.65).
   */
  setFlightSpeed(speed, immediate = false) {
    this.targetFlightSpeed = Math.max(0.3, speed);
    if (immediate) this.flightSpeed = this.targetFlightSpeed;
  }

  spawnSpeedLine() {
    if (this.performanceMode || this.speedLines.length >= 30) return;
    this.speedLines.push({
      x: Math.random() * this.width,
      y: -30,
      length: 22 + Math.random() * 48,
      speed: 420 + Math.random() * 260,
      alpha: 0.14 + Math.random() * 0.24,
    });
  }

  #cloneTheme(theme) {
    return {
      bg: [...theme.bg],
      nebulaPrimary: [...theme.nebulaPrimary],
      nebulaSecondary: [...theme.nebulaSecondary],
      vignette: [...theme.vignette],
    };
  }

  #lerpColor(curr, target, factor) {
    let changed = false;
    for (let i = 0; i < 3; i++) {
      const diff = target[i] - curr[i];
      if (Math.abs(diff) > 0.15) {
        curr[i] += diff * factor;
        changed = true;
      } else {
        curr[i] = target[i];
      }
    }
    return changed;
  }

  #rgb(arr, alpha = 1) {
    return `rgba(${Math.round(arr[0])}, ${Math.round(arr[1])}, ${Math.round(arr[2])}, ${alpha})`;
  }

  #initStars() {
    this.stars = [];
    for (let layer = 0; layer < this.layerConfigs.length; layer++) {
      const cfg = this.layerConfigs[layer];
      for (let i = 0; i < cfg.count; i++) {
        this.stars.push({
          x: Math.random() * this.width,
          y: Math.random() * this.height,
          size: cfg.sizeMin + Math.random() * (cfg.sizeMax - cfg.sizeMin),
          alpha: cfg.alpha * (0.7 + Math.random() * 0.3),
          speedMult: cfg.speedMult,
          driftY: (cfg.driftY || 30) * (0.85 + Math.random() * 0.3),
          stretchMult: cfg.stretchMult,
          color: cfg.colors[Math.floor(Math.random() * cfg.colors.length)],
          twinklePhase: Math.random() * Math.PI * 2,
          layer,
        });
      }
    }
  }

  #createCloudMask(blobs) {
    if (!this._canUseOffscreen) return null;
    const off = document.createElement('canvas');
    off.width = this.width;
    off.height = this.height;
    const octx = off.getContext?.('2d');
    if (!octx) return null;

    for (const b of blobs) {
      const cx = this.width * b.x;
      const cy = this.height * b.y;
      const radius = this.width * b.r;
      const grad = octx.createRadialGradient(cx, cy, 0, cx, cy, radius);
      grad.addColorStop(0, `rgba(255, 255, 255, ${b.alpha})`);
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      octx.fillStyle = grad;
      octx.beginPath();
      octx.arc(cx, cy, radius, 0, Math.PI * 2);
      octx.fill();
    }
    return off;
  }

  #rebuildTintedNebula() {
    if (!this._canUseOffscreen || !this.tintedNebulaCanvas || !this.tempTintCanvas) return;
    const tctx = this.tintedNebulaCanvas.getContext?.('2d');
    const c = this.tempTintCanvas.getContext?.('2d');
    if (!tctx || !c || !this.primaryMask || !this.secondaryMask) return;

    tctx.clearRect(0, 0, this.width, this.height);
    const tintAndComposite = (mask, rgbArray) => {
      c.globalCompositeOperation = 'source-over';
      c.clearRect(0, 0, this.width, this.height);
      c.drawImage(mask, 0, 0);
      c.globalCompositeOperation = 'source-in';
      c.fillStyle = this.#rgb(rgbArray, 1);
      c.fillRect(0, 0, this.width, this.height);

      tctx.globalCompositeOperation = 'lighter';
      tctx.drawImage(this.tempTintCanvas, 0, 0);
    };

    tintAndComposite(this.primaryMask, this.currentTheme.nebulaPrimary);
    tintAndComposite(this.secondaryMask, this.currentTheme.nebulaSecondary);
  }

  #createLandmark() {
    const isPlanet = Math.random() < 0.42;
    const radius = isPlanet ? 42 + Math.random() * 64 : 14 + Math.random() * 24;

    const spawnFromTop = Math.abs(this.velY) >= Math.abs(this.velX);
    const x = spawnFromTop
      ? Math.random() * this.width
      : (this.velX > 0 ? -radius * 2 : this.width + radius * 2);
    const y = spawnFromTop
      ? (this.velY > 0 ? -radius * 2 : this.height + radius * 2)
      : Math.random() * this.height;

    const vertices = [];
    if (!isPlanet) {
      const points = 9 + Math.floor(Math.random() * 5);
      for (let i = 0; i < points; i++) {
        const angle = (i / points) * Math.PI * 2;
        const r = radius * (0.72 + Math.random() * 0.42);
        vertices.push({ x: Math.cos(angle) * r, y: Math.sin(angle) * r });
      }
    }

    return {
      type: isPlanet ? 'planet' : 'asteroid',
      x,
      y,
      radius,
      speedMult: isPlanet ? 0.055 : 0.095,
      rotation: Math.random() * Math.PI * 2,
      rotSpeed: isPlanet ? 0 : (Math.random() - 0.5) * 0.22,
      hasRings: isPlanet && Math.random() < 0.65,
      ringTilt: -0.35 + Math.random() * 0.7,
      vertices,
    };
  }

  #updateLandmarks(dt) {
    this.landmarkSpawnTimer -= dt;
    if (this.landmarkSpawnTimer <= 0 && this.landmarks.length < 5) {
      this.landmarks.push(this.#createLandmark());
      this.landmarkSpawnTimer = 6.5 + Math.random() * 6;
    }

    const margin = 220;
    for (let i = this.landmarks.length - 1; i >= 0; i--) {
      const lm = this.landmarks[i];
      lm.x += this.velX * lm.speedMult * dt;
      lm.y += this.velY * lm.speedMult * dt;
      lm.rotation += lm.rotSpeed * dt;

      if (
        lm.x < -margin || lm.x > this.width + margin ||
        lm.y < -margin || lm.y > this.height + margin
      ) {
        this.landmarks.splice(i, 1);
      }
    }

    // Update streaking meteorites
    this.meteoriteTimer -= dt;
    if (this.meteoriteTimer <= 0 && this.meteorites.length < 4) {
      this.meteoriteTimer = 2.0 + Math.random() * 3.2;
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

    // Update distant Alien Invasion fleet silhouettes (drifting continuously downward with cosmic depth)
    for (const s of this.invasionShips) {
      s.phase += dt * 2.2;
      s.x += (s.vx + this.velX * 0.03) * dt;
      s.y += (Math.max(10, s.vy) + Math.max(0, this.velY) * 0.06) * dt;
      if (s.x < -70) s.x = this.width + 70;
      else if (s.x > this.width + 70) s.x = -70;
      if (s.y < -70) s.y = this.height + 70;
      else if (s.y > this.height + 70) s.y = -70;
    }
  }

  #drawLandmarks(ctx) {
    if (this.landmarks.length === 0) return;

    const bg = this.currentTheme.bg;
    const fillCol = `rgb(${Math.round(bg[0] + 10)}, ${Math.round(bg[1] + 13)}, ${Math.round(bg[2] + 22)})`;
    const rimCol = this.#rgb(this.currentTheme.vignette, 0.16);

    ctx.save();
    for (const lm of this.landmarks) {
      ctx.save();
      ctx.translate(lm.x, lm.y);
      ctx.rotate(lm.rotation);

      if (lm.type === 'planet') {
        if (lm.hasRings && typeof ctx.ellipse === 'function') {
          ctx.save();
          ctx.rotate(lm.ringTilt);
          ctx.strokeStyle = rimCol;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.ellipse(0, 0, lm.radius * 2.1, lm.radius * 0.48, 0, Math.PI, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        const grad = ctx.createRadialGradient(
          -lm.radius * 0.35, -lm.radius * 0.35, lm.radius * 0.1,
          0, 0, lm.radius
        );
        grad.addColorStop(0, this.#rgb(this.currentTheme.nebulaPrimary, 0.18));
        grad.addColorStop(0.65, fillCol);
        grad.addColorStop(1, this.#rgb(bg, 0.95));

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, lm.radius, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = rimCol;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(0, 0, lm.radius, Math.PI * 0.85, Math.PI * 1.65);
        ctx.stroke();

        if (lm.hasRings && typeof ctx.ellipse === 'function') {
          ctx.save();
          ctx.rotate(lm.ringTilt);
          ctx.strokeStyle = rimCol;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.ellipse(0, 0, lm.radius * 2.1, lm.radius * 0.48, 0, 0, Math.PI);
          ctx.stroke();
          ctx.restore();
        }
      } else {
        ctx.fillStyle = fillCol;
        ctx.strokeStyle = rimCol;
        ctx.lineWidth = 1.2;

        ctx.beginPath();
        lm.vertices.forEach((v, idx) => {
          if (idx === 0) ctx.moveTo(v.x, v.y);
          else ctx.lineTo(v.x, v.y);
        });
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      ctx.restore();
    }
    ctx.restore();
  }

  /**
   * Smoothly shift space & nebula colors when advancing to a new wave (1-indexed)
   */
  setWave(waveNumber) {
    const index = Math.max(0, (Math.floor(waveNumber || 1) - 1) % this.waveThemes.length);
    this.targetTheme = this.#cloneTheme(this.waveThemes[index]);
  }

  resize(width, height) {
    if (width <= 0 || height <= 0) return;
    this.width = width;
    this.height = height;

    if (this._canUseOffscreen) {
      this.primaryMask = this.#createCloudMask([
        { x: 0.25, y: 0.30, r: 0.45, alpha: 0.11 },
        { x: 0.80, y: 0.20, r: 0.35, alpha: 0.08 },
      ]);
      this.secondaryMask = this.#createCloudMask([
        { x: 0.72, y: 0.68, r: 0.50, alpha: 0.12 },
        { x: 0.20, y: 0.80, r: 0.38, alpha: 0.07 },
      ]);

      this.tempTintCanvas.width = this.width;
      this.tempTintCanvas.height = this.height;
      this.tintedNebulaCanvas.width = this.width;
      this.tintedNebulaCanvas.height = this.height;
      this.#rebuildTintedNebula();
    }
    this.#initStars();
  }

  update(dt, shipVx = 0, shipVy = 0, isBoosting = false) {
    const factor = Math.min(1, dt * this.colorTransitionSpeed);
    const c1 = this.#lerpColor(this.currentTheme.bg, this.targetTheme.bg, factor);
    const c2 = this.#lerpColor(this.currentTheme.nebulaPrimary, this.targetTheme.nebulaPrimary, factor);
    const c3 = this.#lerpColor(this.currentTheme.nebulaSecondary, this.targetTheme.nebulaSecondary, factor);
    const c4 = this.#lerpColor(this.currentTheme.vignette, this.targetTheme.vignette, factor);

    if (c1 || c2 || c3 || c4) {
      this.#rebuildTintedNebula();
    }

    const targetWarp = isBoosting ? 1 : 0;
    this.warpFactor += (targetWarp - this.warpFactor) * Math.min(1, dt * 6);
    this.flightSpeed += (this.targetFlightSpeed - this.flightSpeed) * Math.min(1, 3.6 * dt);
    const fs = this.flightSpeed;

    const baseCruiseSpeed = (165 + this.warpFactor * 680) * fs;
    const targetVelX = -shipVx * 0.55;
    // Always enforce positive downward cosmic flow (+Y) scaled by global flightSpeed
    const targetVelY = Math.max(125 * fs, baseCruiseSpeed - shipVy * 0.38);

    this.velX += (targetVelX - this.velX) * Math.min(1, dt * 8);
    this.velY += (targetVelY - this.velY) * Math.min(1, dt * 8);

    this.nebulaX = (this.nebulaX + this.velX * 0.04 * dt) % this.width;
    this.nebulaY = (this.nebulaY + Math.max(30 * fs, this.velY) * 0.065 * dt) % this.height;

    if (!this.performanceMode) {
      this.#updateLandmarks(dt);

      // Update close fast-passing cosmic dust clouds
      for (const dc of this.dustClouds) {
        dc.x += this.velX * dc.parallax * 0.28 * dt;
        dc.y += (dc.driftY * fs + this.velY * dc.parallax * 0.35) * dt;
        if (dc.x < -dc.radius) dc.x = this.width + dc.radius;
        else if (dc.x > this.width + dc.radius) dc.x = -dc.radius;
        if (dc.y > this.height + dc.radius) {
          dc.y = -dc.radius;
          dc.x = Math.random() * this.width;
        }
      }

      // Spawn & advance vertical speed lines when flying fast or boosting
      if ((fs >= 1.25 || isBoosting) && Math.random() < Math.min(0.75, (fs - 1.05 + this.warpFactor) * dt * 26)) {
        this.spawnSpeedLine();
      }
      for (let i = this.speedLines.length - 1; i >= 0; i--) {
        const sl = this.speedLines[i];
        sl.y += sl.speed * Math.max(1.0, fs) * dt;
        if (sl.y - sl.length > this.height + 24) {
          this.speedLines.splice(i, 1);
        }
      }

      // Occasional distant shooting stars streaking across deep space
      this.shootingStarTimer -= dt;
      if (this.shootingStarTimer <= 0 && this.shootingStars.length < 2) {
        this.shootingStarTimer = 3.5 + Math.random() * 4.5;
        const fromLeft = Math.random() < 0.5;
        this.shootingStars.push({
          x: fromLeft ? -20 : this.width + 20,
          y: Math.random() * this.height * 0.55,
          vx: (fromLeft ? 1 : -1) * (540 + Math.random() * 320),
          vy: 260 + Math.random() * 240 * fs,
          life: 0,
          maxLife: 0.75 + Math.random() * 0.35,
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

    this.blackHoleTime += dt;
    for (const arc of this.blackHoleArcs) {
      arc.angle = (arc.angle + arc.speed * dt) % (Math.PI * 2);
    }

    for (const s of this.stars) {
      s.x += this.velX * s.speedMult * dt;
      s.y += (s.driftY * fs + this.velY * s.speedMult) * 0.55 * dt;
      s.twinklePhase += dt * (2.4 + fs * 1.1);

      if (s.x < 0) s.x += this.width;
      else if (s.x > this.width) s.x -= this.width;

      if (s.y < 0) s.y += this.height;
      else if (s.y > this.height) s.y -= this.height;
    }
  }

  render(ctx) {
    this.draw(ctx);
  }

  draw(ctx) {
    // 1. Dynamic deep-space background fill
    ctx.fillStyle = this.#rgb(this.currentTheme.bg, 1);
    ctx.fillRect(0, 0, this.width, this.height);

    // 2. Seamless tiled tinted nebula layer
    if (!this.performanceMode && this.tintedNebulaCanvas) {
      ctx.save();
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          ctx.drawImage(
            this.tintedNebulaCanvas,
            this.nebulaX + dx * this.width,
            this.nebulaY + dy * this.height
          );
        }
      }
      ctx.restore();
    }

    // 3. Static Gargantua Black Hole with Rotating Circular Photon Outliner & Relativistic Accretion Disk
    this.#drawBlackHole(ctx);

    // 4. Distant planets, asteroids, blazing meteorites & background alien invasion fleet
    if (!this.performanceMode) {
      this.#drawLandmarks(ctx);
      this.#drawBackdropInvasion(ctx);
    }

    // 4. Parallax stars & dynamic velocity streaks (plus close dust clouds, speed lines & shooting stars)
    if (!this.performanceMode && typeof ctx.createRadialGradient === 'function' && this.dustClouds.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const dc of this.dustClouds) {
        const dGrad = ctx.createRadialGradient(dc.x, dc.y, 0, dc.x, dc.y, dc.radius);
        dGrad.addColorStop(0, this.#rgb(this.currentTheme.nebulaPrimary, dc.alpha));
        dGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = dGrad;
        ctx.beginPath();
        ctx.arc(dc.x, dc.y, dc.radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    ctx.save();
    ctx.lineCap = 'round';
    const speedMag = Math.hypot(this.velX, this.velY);
    const blueShift = this.flightSpeed >= 1.45;
    const stretchIntensity = Math.max(0, (speedMag - 95) / 420) + this.warpFactor * 0.95 + Math.max(0, (this.flightSpeed - 1.0) * 0.48);

    for (const s of this.stars) {
      const twinkle = 0.72 + 0.28 * Math.sin(s.twinklePhase);
      ctx.globalAlpha = Math.min(1, s.alpha * twinkle);

      const streakScale = stretchIntensity * s.stretchMult * 0.055;
      const tailX = s.x - this.velX * s.speedMult * streakScale;
      const tailY = s.y - (s.driftY * this.flightSpeed + this.velY * s.speedMult) * streakScale;
      const streakLength = Math.hypot(s.x - tailX, s.y - tailY);

      if (streakLength > 2.0) {
        ctx.strokeStyle = blueShift && s.layer >= 2 ? '#e0f7ff' : s.color;
        ctx.lineWidth = s.size * 0.88;
        ctx.beginPath();
        ctx.moveTo(tailX, tailY);
        ctx.lineTo(s.x, s.y);
        ctx.stroke();
      } else {
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.size * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // High-speed thin velocity lines
    if (!this.performanceMode && this.speedLines.length > 0) {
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

    // Occasional distant shooting stars
    if (!this.performanceMode && this.shootingStars.length > 0) {
      for (const ss of this.shootingStars) {
        const lifeRatio = 1 - ss.life / ss.maxLife;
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

    // 5. Subtle ambient edge vignette matching current wave theme
    if (typeof ctx.createRadialGradient === 'function') {
      const vigGrad = ctx.createRadialGradient(
        this.width * 0.5, this.height * 0.5, this.width * 0.25,
        this.width * 0.5, this.height * 0.5, Math.max(this.width, this.height) * 0.75
      );
      vigGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
      vigGrad.addColorStop(1, this.#rgb(this.currentTheme.vignette, 0.08));

      ctx.fillStyle = vigGrad;
      ctx.fillRect(0, 0, this.width, this.height);
    }
  }

  #drawBlackHole(ctx) {
    // Reference Gargantua composition: offset slightly right/upper-center with sweeping -18 deg accretion plane
    const cx = this.width * 0.63;
    const cy = this.height * 0.37;
    const coreR = Math.max(54, Math.min(this.width, this.height) * 0.185);
    const t = this.blackHoleTime;
    const tilt = -0.31;

    ctx.save();
    ctx.translate(cx, cy);

    // 1. Wide Golden-Amber Relativistic Lensing Aura behind the static black sphere
    if (typeof ctx.createRadialGradient === 'function') {
      const lensedHalo = ctx.createRadialGradient(0, 0, coreR * 0.94, 0, 0, coreR * 2.55);
      lensedHalo.addColorStop(0, 'rgba(255, 245, 224, 0.92)');
      lensedHalo.addColorStop(0.14, 'rgba(255, 206, 134, 0.72)');
      lensedHalo.addColorStop(0.36, 'rgba(220, 108, 42, 0.36)');
      lensedHalo.addColorStop(0.65, 'rgba(110, 34, 12, 0.14)');
      lensedHalo.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = lensedHalo;
      ctx.beginPath();
      ctx.arc(0, 0, coreR * 2.55, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Gravitationally Bent Upper & Lower Einstein Halo Domes with Circularly Moving Outliner Arcs
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const arc of this.blackHoleArcs) {
      const r = coreR * (1.03 + (arc.radiusMult - 1.0) * 1.45);
      ctx.strokeStyle = arc.hot
        ? `rgba(255, 244, 218, ${arc.alpha * 0.95})`
        : `rgba(245, 148, 66, ${arc.alpha * 0.72})`;
      ctx.lineWidth = arc.width * 1.35;
      ctx.beginPath();
      ctx.arc(0, 0, r, arc.angle, arc.angle + arc.span);
      ctx.stroke();
    }

    // Bright rotating Einstein ring outliner hugging the lensed perimeter
    ctx.save();
    ctx.rotate(t * 0.85);
    ctx.strokeStyle = 'rgba(255, 232, 185, 0.78)';
    ctx.lineWidth = 2.8;
    if (ctx.setLineDash) ctx.setLineDash([42, 16, 22, 12]);
    ctx.beginPath();
    ctx.arc(0, 0, coreR * 1.15, 0, Math.PI * 2);
    ctx.stroke();
    if (ctx.setLineDash) ctx.setLineDash([]);
    ctx.restore();
    ctx.restore();

    // 3. Backside Accretion Sheet stretching far down-left and up-right (Doppler-shifted warm amber/copper)
    ctx.save();
    ctx.rotate(tilt);
    ctx.globalCompositeOperation = 'lighter';
    const diskSpan = Math.max(this.width, coreR * 6.5);
    if (typeof ctx.createLinearGradient === 'function') {
      const diskGrad = ctx.createLinearGradient(-diskSpan * 0.65, 0, diskSpan * 0.52, 0);
      diskGrad.addColorStop(0, 'rgba(95, 26, 8, 0)');
      diskGrad.addColorStop(0.28, 'rgba(205, 86, 30, 0.42)');
      diskGrad.addColorStop(0.5, 'rgba(255, 232, 188, 0.92)');
      diskGrad.addColorStop(0.75, 'rgba(248, 178, 92, 0.56)');
      diskGrad.addColorStop(1, 'rgba(110, 38, 12, 0)');
      ctx.fillStyle = diskGrad;
    } else {
      ctx.fillStyle = 'rgba(255, 204, 120, 0.65)';
    }
    if (typeof ctx.ellipse === 'function') {
      ctx.beginPath();
      ctx.ellipse(-coreR * 0.35, 0, diskSpan * 0.62, coreR * 0.34, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 4. Pitch-Black Static Event Horizon Shadow (completely still circle)
    ctx.fillStyle = '#000000';
    ctx.beginPath();
    ctx.arc(0, 0, coreR, 0, Math.PI * 2);
    ctx.fill();

    // Razor-sharp glowing creamy-white photon sphere edge hugging the static shadow
    ctx.strokeStyle = 'rgba(255, 248, 232, 0.95)';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.arc(0, 0, coreR * 1.01, 0, Math.PI * 2);
    ctx.stroke();

    // 5. Foreground Sweeping Accretion Band slicing across the front of the black hole + animated circular plasma streams
    ctx.save();
    ctx.rotate(tilt);
    ctx.globalCompositeOperation = 'lighter';
    const streamCount = 6;
    for (let i = 0; i < streamCount; i++) {
      const flowShift = ((t * 0.38 + i / streamCount) % 1) * 2 - 1;
      const sx = flowShift * coreR * 3.8;
      const sy = (i - streamCount * 0.5) * 4.5;
      const sw = coreR * (1.4 + (i % 3) * 0.55);
      const sg = typeof ctx.createLinearGradient === 'function'
        ? ctx.createLinearGradient(sx - sw, sy, sx + sw, sy)
        : null;
      if (sg) {
        sg.addColorStop(0, 'rgba(220, 90, 28, 0)');
        sg.addColorStop(0.5, i % 2 === 0 ? 'rgba(255, 248, 224, 0.85)' : 'rgba(255, 174, 86, 0.62)');
        sg.addColorStop(1, 'rgba(220, 90, 28, 0)');
        ctx.strokeStyle = sg;
      } else {
        ctx.strokeStyle = 'rgba(255, 230, 180, 0.7)';
      }
      ctx.lineWidth = 3.5 + (i % 3) * 2.2;
      ctx.beginPath();
      ctx.moveTo(sx - sw, sy);
      ctx.lineTo(sx + sw, sy);
      ctx.stroke();
    }

    // Incandescent front accretion beam bar
    ctx.fillStyle = 'rgba(255, 242, 214, 0.82)';
    if (typeof ctx.ellipse === 'function') {
      ctx.beginPath();
      ctx.ellipse(-coreR * 0.25, 0, coreR * 3.1, coreR * 0.085, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 6. Small Backlit Silhouette Exoplanet beside the flaring accretion tail (matching reference photo)
    const moonX = -coreR * 1.92;
    const moonY = -coreR * 0.14;
    const moonR = Math.max(6, coreR * 0.085);
    ctx.fillStyle = '#070609';
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 214, 156, 0.85)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonR, -Math.PI * 0.45, Math.PI * 0.45);
    ctx.stroke();

    ctx.restore();
  }

  #drawBackdropInvasion(ctx) {
    // 1. Blazing Meteorites with incandescent plasma wakes
    ctx.save();
    for (const m of this.meteorites) {
      const mag = Math.max(1, Math.hypot(m.vx, m.vy));
      const nx = m.vx / mag;
      const ny = m.vy / mag;
      const tailX = m.x - nx * m.tailLen;
      const tailY = m.y - ny * m.tailLen;

      if (typeof ctx.createLinearGradient === 'function') {
        const mg = ctx.createLinearGradient(tailX, tailY, m.x, m.y);
        mg.addColorStop(0, 'rgba(255, 90, 20, 0)');
        mg.addColorStop(0.65, 'rgba(255, 165, 65, 0.55)');
        mg.addColorStop(1, 'rgba(255, 248, 220, 0.95)');
        ctx.strokeStyle = mg;
      } else {
        ctx.strokeStyle = 'rgba(255, 180, 90, 0.7)';
      }
      ctx.lineWidth = m.radius * 1.3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(tailX, tailY);
      ctx.lineTo(m.x, m.y);
      ctx.stroke();

      ctx.fillStyle = '#3f3f46';
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fffbeb';
      ctx.beginPath();
      ctx.arc(m.x + nx * m.radius * 0.3, m.y + ny * m.radius * 0.3, m.radius * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 2. Distant Alien Invasion Fleet Silhouettes drifting across deep space
    ctx.save();
    for (const s of this.invasionShips) {
      const pulse = 0.5 + 0.5 * Math.sin(s.phase);
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.scale(s.scale, s.scale);

      ctx.fillStyle = 'rgba(12, 10, 22, 0.85)';
      ctx.strokeStyle = `rgba(220, 38, 38, ${0.22 + 0.25 * pulse})`;
      ctx.lineWidth = 1.2;

      if (s.kind === 0) {
        // Alien Saucer Mothership silhouette
        if (typeof ctx.ellipse === 'function') {
          ctx.beginPath();
          ctx.ellipse(0, 0, 26, 7.5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        ctx.fillStyle = `rgba(244, 63, 94, ${0.35 + 0.45 * pulse})`;
        for (let k = -2; k <= 2; k++) {
          ctx.beginPath();
          ctx.arc(k * 7, 1, 1.4, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (s.kind === 1) {
        // Biomechanical Crescent Dreadnought silhouette
        ctx.beginPath();
        ctx.moveTo(0, 14);
        ctx.lineTo(-18, -10);
        ctx.lineTo(-7, -3);
        ctx.lineTo(0, -14);
        ctx.lineTo(7, -3);
        ctx.lineTo(18, -10);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = `rgba(192, 132, 252, ${0.4 + 0.4 * pulse})`;
        ctx.beginPath();
        ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Spiked Alien Invasion Corvette
        ctx.beginPath();
        ctx.moveTo(0, 16);
        ctx.lineTo(-10, -4);
        ctx.lineTo(-4, -14);
        ctx.lineTo(4, -14);
        ctx.lineTo(10, -4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
  }
}

export class WarpPortal {
  constructor(x, y, color = '#ff2a6d', onCompleteSpawn = null, duration = 0.75) {
    this.x = x;
    this.y = y;
    this.color = color;
    this.onCompleteSpawn = onCompleteSpawn;

    this.timer = 0;
    this.duration = Math.max(0.3, duration || 0.75);
    this.enemySpawned = false;
    this.finished = false;

    this.sparks = Array.from({ length: 14 }, () => ({
      angle: Math.random() * Math.PI * 2,
      dist: 25 + Math.random() * 35,
      speed: 40 + Math.random() * 60,
      length: 4 + Math.random() * 8,
    }));
  }

  update(dt) {
    this.timer += dt;
    const progress = Math.min(this.timer / this.duration, 1);

    if (!this.enemySpawned && progress >= 0.35) {
      this.enemySpawned = true;
      if (this.onCompleteSpawn) {
        this.onCompleteSpawn(this.x, this.y);
      }
    }

    for (const s of this.sparks) {
      if (progress < 0.4) {
        s.dist = Math.max(2, s.dist - s.speed * dt);
      } else {
        s.dist += s.speed * 1.4 * dt;
      }
    }

    if (progress >= 1) {
      this.finished = true;
    }
  }

  draw(ctx) {
    const progress = Math.min(this.timer / this.duration, 1);
    const envelope = Math.sin(progress * Math.PI);
    const maxRadius = 34;
    const radius = maxRadius * envelope;

    if (radius <= 0.5) return;

    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.globalCompositeOperation = 'lighter';

    // 1. Core slipspace flash
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, radius * 1.3);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.35, this.color);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

    ctx.globalAlpha = envelope * 0.85;
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 1.3, 0, Math.PI * 2);
    ctx.fill();

    // 2. Rotating segmented neon ring
    ctx.rotate(this.timer * 5);
    ctx.strokeStyle = this.color;
    ctx.lineWidth = 2.5 * envelope;

    for (let i = 0; i < 3; i++) {
      const startAngle = (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.arc(0, 0, radius, startAngle, startAngle + Math.PI * 0.45);
      ctx.stroke();
    }

    // 3. Horizontal slipspace slit flare
    ctx.rotate(-this.timer * 5);
    ctx.fillStyle = '#ffffff';
    ctx.globalAlpha = envelope * 0.9;
    if (typeof ctx.ellipse === 'function') {
      ctx.beginPath();
      ctx.ellipse(0, 0, radius * 1.8, Math.max(0.5, 2 * envelope), 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4. Radial energy streaks
    ctx.strokeStyle = this.color;
    ctx.lineWidth = 1.5;
    ctx.globalAlpha = envelope * 0.7;
    for (const s of this.sparks) {
      const x1 = Math.cos(s.angle) * s.dist;
      const y1 = Math.sin(s.angle) * s.dist;
      const x2 = Math.cos(s.angle) * (s.dist + s.length);
      const y2 = Math.sin(s.angle) * (s.dist + s.length);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    ctx.restore();
  }
}

export class WarpEmergence {
  constructor(duration = 0.45) {
    this.spawnTimer = 0;
    this.spawnDuration = duration;
    this.isActive = false;
  }

  update(dt) {
    if (this.spawnTimer < this.spawnDuration) {
      this.spawnTimer += dt;
      if (this.spawnTimer >= this.spawnDuration) {
        this.isActive = true;
      }
    }
  }

  get progress() {
    return Math.min(this.spawnTimer / this.spawnDuration, 1);
  }

  get scale() {
    const t = this.progress;
    return 0.25 + 0.75 * (1 - Math.pow(1 - t, 3));
  }

  applyTransform(ctx, glowColor = '#ff2a6d') {
    const t = this.progress;
    if (t >= 1) return;
    const s = this.scale;
    ctx.scale(s, s);
    ctx.globalAlpha = 0.3 + 0.7 * t;
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = 20 * (1 - t);
  }
}

export class GameCamera {
  constructor(width, height, options = {}) {
    this.width = Math.max(1, width || 1280);
    this.height = Math.max(1, height || 720);

    this.x = this.width * 0.5;
    this.y = this.height * 0.5;

    this.lookOffsetX = 0;
    this.lookOffsetY = 0;

    this.zoom = 1.0;
    this.baseZoom = options.baseZoom ?? 1.0;
    this.boostZoom = options.boostZoom ?? 0.92;
    this.maxLookDist = options.maxLookDist ?? 38;
    this.followPlayer = Boolean(options.followPlayer);

    this.shakeTrauma = 0;
    this.cinematicTargetX = null;
    this.cinematicTargetY = null;
    this.cinematicZoom = null;
  }

  setCinematicFocus(x, y, zoom) {
    this.cinematicTargetX = x;
    this.cinematicTargetY = y;
    this.cinematicZoom = zoom;
  }

  clearCinematicFocus() {
    this.cinematicTargetX = null;
    this.cinematicTargetY = null;
    this.cinematicZoom = null;
  }

  resize(width, height) {
    if (width <= 0 || height <= 0) return;
    this.width = width;
    this.height = height;
    if (!this.followPlayer) {
      this.x = this.width * 0.5 + this.lookOffsetX;
      this.y = this.height * 0.5 + this.lookOffsetY;
    }
  }

  addShake(amount) {
    this.shakeTrauma = Math.min(1, this.shakeTrauma + amount);
  }

  update(dt, player, maxSpeed = 380) {
    if (this.cinematicZoom !== null && this.cinematicTargetX !== null && this.cinematicTargetY !== null) {
      const camSmooth = 1 - Math.exp(-5.0 * dt);
      this.zoom += (this.cinematicZoom - this.zoom) * camSmooth;
      this.x += (this.cinematicTargetX - this.x) * camSmooth;
      this.y += (this.cinematicTargetY - this.y) * camSmooth;
      this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 1.4);
      return;
    }

    if (!player) return;
    const velRatioX = Math.max(-1, Math.min(1, (player.vx || 0) / maxSpeed));
    const velRatioY = Math.max(-1, Math.min(1, (player.vy || 0) / maxSpeed));

    const noseX = Math.cos(player.angle || 0) * 0.25;
    const noseY = Math.sin(player.angle || 0) * 0.25;

    const targetLookX = (velRatioX * 0.75 + noseX) * this.maxLookDist;
    const targetLookY = (velRatioY * 0.75 + noseY) * this.maxLookDist;

    const lookSmooth = 1 - Math.exp(-5.5 * dt);
    this.lookOffsetX += (targetLookX - this.lookOffsetX) * lookSmooth;
    this.lookOffsetY += (targetLookY - this.lookOffsetY) * lookSmooth;

    const targetZoom = player.isBoosting ? this.boostZoom : this.baseZoom;
    const zoomSmooth = 1 - Math.exp(-4.0 * dt);
    this.zoom += (targetZoom - this.zoom) * zoomSmooth;

    this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.2);

    const anchorX = this.followPlayer ? player.x : this.width * 0.5;
    const anchorY = this.followPlayer ? player.y : this.height * 0.5;
    this.x = anchorX + this.lookOffsetX;
    this.y = anchorY + this.lookOffsetY;
  }

  applyTransform(ctx) {
    ctx.save();
    const shakeMag = this.shakeTrauma * this.shakeTrauma * 14;
    const shakeX = (Math.random() * 2 - 1) * shakeMag;
    const shakeY = (Math.random() * 2 - 1) * shakeMag;

    ctx.translate(this.width * 0.5 + shakeX, this.height * 0.5 + shakeY);
    ctx.scale(this.zoom, this.zoom);
    ctx.translate(-this.x, -this.y);
  }

  resetTransform(ctx) {
    ctx.restore();
  }

  screenToWorld(screenX, screenY) {
    return {
      x: (screenX - this.width * 0.5) / this.zoom + this.x,
      y: (screenY - this.height * 0.5) / this.zoom + this.y,
    };
  }
}

export class ThrusterAudio {
  constructor(existingAudioContext = null) {
    this.ctx = existingAudioContext;
    this.isInitialized = false;
    this.isMuted = false;
    this.volumeScale = 1.0;

    this.masterGain = null;
    this.humOsc1 = null;
    this.humOsc2 = null;
    this.humFilter = null;
    this.humGain = null;

    this.boostSrc = null;
    this.boostFilter = null;
    this.boostGain = null;
    this.wasBoosting = false;
  }

  init(existingAudioContext = null) {
    if (existingAudioContext && !this.ctx) {
      this.ctx = existingAudioContext;
    }
    if (this.isInitialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume?.().catch?.(() => {});
      }
      return;
    }

    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
    } else if (this.ctx?.state === 'suspended') {
      this.ctx.resume?.().catch?.(() => {});
    }
    if (!this.ctx || typeof this.ctx.createGain !== 'function') return;

    const now = this.ctx.currentTime;

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.setValueAtTime(this.isMuted ? 0 : 0.24 * this.volumeScale, now);
    this.masterGain.connect(this.ctx.destination);

    // 1. Continuous thruster hum (dual detuned oscillators)
    this.humOsc1 = this.ctx.createOscillator();
    this.humOsc2 = this.ctx.createOscillator();
    this.humOsc1.type = 'sawtooth';
    this.humOsc2.type = 'triangle';

    this.humOsc1.frequency.setValueAtTime(52, now);
    this.humOsc2.frequency.setValueAtTime(104.5, now);

    this.humFilter = this.ctx.createBiquadFilter();
    this.humFilter.type = 'lowpass';
    this.humFilter.frequency.setValueAtTime(140, now);
    this.humFilter.Q.setValueAtTime(3.2, now);

    this.humGain = this.ctx.createGain();
    this.humGain.gain.setValueAtTime(0.08, now);

    this.humOsc1.connect(this.humFilter);
    this.humOsc2.connect(this.humFilter);
    this.humFilter.connect(this.humGain);
    this.humGain.connect(this.masterGain);

    this.humOsc1.start(now);
    this.humOsc2.start(now);

    // 2. Boost whoosh (looping bandpass-filtered pink noise)
    const noiseBuffer = this.#createNoiseBuffer(2.0);
    const noiseSource = this.ctx.createBufferSource();
    noiseSource.buffer = noiseBuffer;
    noiseSource.loop = true;

    this.boostFilter = this.ctx.createBiquadFilter();
    this.boostFilter.type = 'bandpass';
    this.boostFilter.frequency.setValueAtTime(280, now);
    this.boostFilter.Q.setValueAtTime(1.4, now);

    this.boostGain = this.ctx.createGain();
    this.boostGain.gain.setValueAtTime(0.0001, now);

    noiseSource.connect(this.boostFilter);
    this.boostFilter.connect(this.boostGain);
    this.boostGain.connect(this.masterGain);

    noiseSource.start(now);
    this.boostSrc = noiseSource;
    this.isInitialized = true;
  }

  #createNoiseBuffer(durationSec) {
    const sampleRate = this.ctx.sampleRate;
    const length = Math.floor(sampleRate * durationSec);
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);

    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.96300 * b1 + white * 0.2965164;
      b2 = 0.57000 * b2 + white * 1.0526913;
      data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.18;
    }
    return buffer;
  }

  update(speed, maxSpeed = 380, isBoosting = false) {
    if (!this.isInitialized || this.isMuted || !this.ctx || this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    const speedRatio = Math.max(0, Math.min(1.5, speed / maxSpeed));

    const targetBaseFreq = 48 + speedRatio * 42 + (isBoosting ? 24 : 0);
    const targetFilterFreq = 130 + speedRatio * 290 + (isBoosting ? 320 : 0);
    const targetHumVol = 0.08 + Math.min(0.14, speedRatio * 0.12);

    this.humOsc1.frequency.setTargetAtTime(targetBaseFreq, now, 0.06);
    this.humOsc2.frequency.setTargetAtTime(targetBaseFreq * 2.01, now, 0.06);
    this.humFilter.frequency.setTargetAtTime(targetFilterFreq, now, 0.08);
    this.humGain.gain.setTargetAtTime(targetHumVol, now, 0.08);

    if (isBoosting && !this.wasBoosting) {
      this.boostFilter.frequency.cancelScheduledValues(now);
      this.boostFilter.frequency.setValueAtTime(220, now);
      this.boostFilter.frequency.exponentialRampToValueAtTime(950, now + 0.25);
    }

    const targetBoostGain = isBoosting ? 0.30 : 0.0001;
    const targetBoostFreq = isBoosting ? 650 + speedRatio * 250 : 240;

    this.boostGain.gain.setTargetAtTime(targetBoostGain, now, isBoosting ? 0.05 : 0.14);
    if (!isBoosting) {
      this.boostFilter.frequency.setTargetAtTime(targetBoostFreq, now, 0.12);
    }

    this.wasBoosting = isBoosting;
  }

  setMuted(muted, volumeScale = this.volumeScale) {
    this.isMuted = Boolean(muted);
    this.volumeScale = Math.max(0, Math.min(1, Number(volumeScale)));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.isMuted ? 0 : 0.24 * this.volumeScale,
        this.ctx.currentTime,
        0.05
      );
    }
  }

  stop() {
    if (!this.isInitialized || !this.ctx) return;
    const now = this.ctx.currentTime;
    this.humGain.gain.setTargetAtTime(0.0001, now, 0.1);
    this.boostGain.gain.setTargetAtTime(0.0001, now, 0.1);
  }

  dispose() {
    try { this.humOsc1?.stop(); } catch (_) {}
    try { this.humOsc2?.stop(); } catch (_) {}
    try { this.boostSrc?.stop(); } catch (_) {}
    this.isInitialized = false;
  }
}
