/**
 * Full-screen HiDPI 60fps procedural HD Splash Screen Animator for Soldier Of Galaxy (SOG).
 * Combines 3D hyperspace star streaks, rotating spiral galaxy backdrop, vector starfighter fly-in,
 * glowing concentric energy rings, and feathered blend of assets/logo.jpg with zero video decode lag.
 */
export class SplashAnimator {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.ctx = canvas?.getContext?.('2d', { alpha: false }) || null;
    this.duration = Math.max(0.15, opts.duration || 1.25);
    this.onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : null;
    this.onComplete = typeof opts.onComplete === 'function' ? opts.onComplete : null;

    this.width = 1280;
    this.height = 720;
    this.dpr = 1;
    this.elapsed = 0;
    this.stopped = false;
    this._rafId = 0;
    this._lastTs = 0;
    this._completed = false;
    this._onResize = () => this.resize();

    // Load high-res brand emblem artwork for centerpiece reveal
    this._logoImg = null;
    this._logoLoaded = false;
    if (typeof Image !== 'undefined') {
      const img = new Image();
      img.onload = () => {
        this._logoLoaded = Boolean(img.naturalWidth > 0 && img.naturalHeight > 0);
      };
      img.src = 'assets/logo.jpg?v=20261206h';
      this._logoImg = img;
    }

    // Deterministic 3D hyperspace stars
    this.stars = Array.from({ length: 180 }, (_, i) => {
      const a = ((i * 137.508) % 360) * (Math.PI / 180);
      const dist = 0.08 + ((i * 73) % 97) / 100;
      const palette = ['#e0faff', '#7df9ff', '#ffd59a', '#d8b4fe'];
      return {
        cos: Math.cos(a),
        sin: Math.sin(a),
        z: 0.12 + ((i * 29) % 100) / 100,
        spread: dist,
        color: palette[i % palette.length],
        size: 1.0 + (i % 3) * 0.55,
      };
    });

    // Sparkle flare particles around centerpiece ring
    this.sparkles = Array.from({ length: 28 }, (_, i) => ({
      angle: (i / 28) * Math.PI * 2,
      radiusMult: 0.78 + (i % 5) * 0.14,
      speed: 0.25 + (i % 4) * 0.12,
      phase: i * 0.7,
      color: i % 3 === 0 ? '#fde68a' : i % 2 === 0 ? '#38f2ff' : '#e879f9',
    }));

    this.resize();
  }

  resize() {
    if (!this.canvas) return;
    const winW = (typeof window !== 'undefined' && (window.innerWidth || document.documentElement?.clientWidth)) || 1280;
    const winH = (typeof window !== 'undefined' && (window.innerHeight || document.documentElement?.clientHeight)) || 720;
    this.width = Math.max(320, winW);
    this.height = Math.max(240, winH);
    const isMobile = this.width <= 860;
    this.dpr = typeof window !== 'undefined'
      ? (isMobile ? Math.min(window.devicePixelRatio || 1, 1.75) : Math.min(window.devicePixelRatio || 1, 2))
      : 1;
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    if (this.ctx?.setTransform) {
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    }
  }

  start() {
    if (this.stopped) return;
    if (typeof window !== 'undefined') {
      window.addEventListener?.('resize', this._onResize);
    }
    this._lastTs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.renderFrame(0);
    const loop = (ts) => {
      if (this.stopped) return;
      const now = ts || (typeof performance !== 'undefined' ? performance.now() : Date.now());
      const dt = Math.min(0.05, Math.max(0.001, (now - this._lastTs) / 1000));
      this._lastTs = now;
      this.step(dt);
      this.renderFrame(this.elapsed);
      if (!this.stopped && !this._completed && typeof requestAnimationFrame === 'function') {
        this._rafId = requestAnimationFrame(loop);
      }
    };
    if (typeof requestAnimationFrame === 'function') {
      this._rafId = requestAnimationFrame(loop);
    }
  }

  stop() {
    this.stopped = true;
    if (this._rafId && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this._rafId);
      this._rafId = 0;
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener?.('resize', this._onResize);
    }
  }

  step(dt) {
    if (this.stopped) return;
    this.elapsed += dt;
    const progress = Math.min(1, this.elapsed / this.duration);
    this.onProgress?.(progress);

    // Accelerate warp stars brightly during entry, then settle into heroic galactic cruise
    const warpVel = progress < 0.35 ? 1.85 : Math.max(0.45, 1.85 - (progress - 0.35) * 1.9);
    for (const st of this.stars) {
      st.z -= warpVel * dt * 0.55;
      if (st.z <= 0.04) st.z += 0.96;
    }

    if (this.elapsed >= this.duration && !this._completed) {
      this._completed = true;
      this.onComplete?.();
    }
  }

  renderFrame(t = this.elapsed, overrideCtx = null) {
    const ctx = overrideCtx || this.ctx;
    if (!ctx) return;

    const w = this.width;
    const h = this.height;
    const cx = w * 0.5;
    const cy = h * 0.45;
    const minDim = Math.min(w, h);
    const maxDim = Math.max(w, h);
    const progress = Math.min(1, t / this.duration);

    // Ease helper
    const easeOut = (x) => 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3);

    // 1. Deep Full-Screen Nebula Void Backdrop
    if (typeof ctx.createRadialGradient === 'function') {
      const bg = ctx.createRadialGradient(cx, cy, minDim * 0.04, cx, cy, maxDim * 0.78);
      bg.addColorStop(0, '#0f234c');
      bg.addColorStop(0.42, '#07122b');
      bg.addColorStop(0.82, '#040818');
      bg.addColorStop(1, '#02040c');
      ctx.fillStyle = bg;
    } else {
      ctx.fillStyle = '#040818';
    }
    ctx.fillRect(0, 0, w, h);

    ctx.save();

    // Volumetric cyan & magenta cosmic nebula blooms
    if (typeof ctx.createRadialGradient === 'function') {
      const cyanGlow = ctx.createRadialGradient(cx - w * 0.22, cy - h * 0.14, 10, cx - w * 0.22, cy - h * 0.14, maxDim * 0.42);
      cyanGlow.addColorStop(0, 'rgba(34, 211, 238, 0.22)');
      cyanGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = cyanGlow;
      ctx.fillRect(0, 0, w, h);

      const magGlow = ctx.createRadialGradient(cx + w * 0.24, cy + h * 0.12, 10, cx + w * 0.24, cy + h * 0.12, maxDim * 0.40);
      magGlow.addColorStop(0, 'rgba(192, 38, 211, 0.16)');
      magGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = magGlow;
      ctx.fillRect(0, 0, w, h);
    }

    // 2. Rotating Background Spiral Galaxy Core
    ctx.save();
    ctx.translate(cx, cy - minDim * 0.04);
    ctx.rotate(-0.32 + t * 0.09);
    if (typeof ctx.scale === 'function') ctx.scale(1.45, 0.54);
    const galR = minDim * 0.46;
    if (typeof ctx.createRadialGradient === 'function') {
      const gal = ctx.createRadialGradient(0, 0, 2, 0, 0, galR);
      gal.addColorStop(0, 'rgba(255, 240, 200, 0.48)');
      gal.addColorStop(0.28, 'rgba(147, 197, 253, 0.24)');
      gal.addColorStop(0.65, 'rgba(168, 85, 247, 0.12)');
      gal.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = gal;
      ctx.beginPath();
      ctx.arc(0, 0, galR, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let arm = 0; arm < 2; arm++) {
      ctx.beginPath();
      const baseAng = arm * Math.PI;
      for (let s = 0; s <= 20; s++) {
        const frac = s / 20;
        const ang = baseAng + frac * Math.PI * 2.0;
        const rad = galR * (0.1 + frac * 0.86);
        const px = Math.cos(ang) * rad;
        const py = Math.sin(ang) * rad;
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = arm === 0 ? 'rgba(103, 232, 249, 0.22)' : 'rgba(196, 181, 253, 0.18)';
      ctx.lineWidth = Math.max(8, galR * 0.16);
      ctx.lineCap = 'round';
      ctx.stroke();
    }
    ctx.restore();

    // 3. 3D Hyperspace Star Streaks
    const streakLenMult = progress < 0.38 ? 0.16 : 0.07;
    for (const st of this.stars) {
      const invZ = 1 / Math.max(0.05, st.z);
      const dist = st.spread * invZ * maxDim * 0.36;
      const sx = cx + st.cos * dist;
      const sy = cy + st.sin * dist;
      const tailDist = dist * (1 - streakLenMult);
      const tx = cx + st.cos * tailDist;
      const ty = cy + st.sin * tailDist;
      const alpha = Math.min(0.95, Math.max(0.12, (1 - st.z) * 1.1));

      ctx.globalAlpha = alpha;
      ctx.strokeStyle = st.color;
      ctx.lineWidth = st.size * (0.65 + (1 - st.z) * 1.15);
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(sx, sy);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // 4. Concentric Golden & Cyan Orbital Portal Rings
    const ringRadius = Math.min(w * 0.38, h * 0.29, 250);
    const introScale = 0.72 + 0.28 * easeOut(progress * 2.1);
    const rMain = ringRadius * introScale;

    // Expanding shockwave ring burst around t = 0.45s
    if (t > 0.3 && t < 1.35) {
      const shockP = (t - 0.3) / 1.05;
      ctx.save();
      ctx.globalAlpha = (1 - shockP) * 0.55;
      ctx.strokeStyle = '#38f2ff';
      ctx.lineWidth = 3 * (1 - shockP * 0.6);
      ctx.beginPath();
      ctx.arc(cx, cy, rMain * (0.85 + shockP * 1.35), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Dual golden & cyan crisp outer orbital rings
    ctx.save();
    ctx.globalAlpha = Math.min(1, progress * 3.0);
    ctx.strokeStyle = 'rgba(253, 224, 130, 0.78)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(cx, cy, rMain * 1.04, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(56, 242, 255, 0.85)';
    ctx.lineWidth = 3.0;
    ctx.beginPath();
    ctx.arc(cx, cy, rMain, t * 0.8, t * 0.8 + Math.PI * 1.55);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(168, 85, 247, 0.65)';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.arc(cx, cy, rMain * 0.92, -t * 1.1, -t * 1.1 + Math.PI * 1.2);
    ctx.stroke();
    ctx.restore();

    // Orbiting sparkle highlights around rings
    for (const sp of this.sparkles) {
      const a = sp.angle + t * sp.speed;
      const px = cx + Math.cos(a) * rMain * sp.radiusMult;
      const py = cy + Math.sin(a) * rMain * sp.radiusMult;
      const pulse = 0.35 + 0.65 * Math.abs(Math.sin(t * 2.8 + sp.phase));
      ctx.fillStyle = sp.color;
      ctx.globalAlpha = pulse * Math.min(1, progress * 2.5);
      ctx.beginPath();
      ctx.arc(px, py, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 5. Centerpiece Hero Crest (Circularly Masked HD Emblem + Animated Light Sweep)
    const crestAlpha = easeOut((progress - 0.14) * 3.2);
    if (this._logoLoaded && this._logoImg && typeof ctx.drawImage === 'function' && crestAlpha > 0.01) {
      const iw = this._logoImg.naturalWidth || 1376;
      const ih = this._logoImg.naturalHeight || 768;
      // Extract the exact square centered badge region so circular clip showcases starship + title crisply
      const cropSize = ih * 0.92;
      const sx = (iw - cropSize) * 0.5;
      const sy = (ih - cropSize) * 0.5;

      const drawR = rMain * 0.97;
      ctx.save();
      ctx.globalAlpha = crestAlpha;
      ctx.beginPath();
      ctx.arc(cx, cy, drawR, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(this._logoImg, sx, sy, cropSize, cropSize, cx - drawR, cy - drawR, drawR * 2, drawR * 2);

      // Animated diagonal specular sheen sweeping across the crest
      const sweepP = (t * 0.65) % 2.2;
      if (sweepP <= 1.0) {
        const sweepX = cx - drawR * 1.4 + sweepP * drawR * 2.8;
        if (typeof ctx.createLinearGradient === 'function') {
          const sg = ctx.createLinearGradient(sweepX - 45, cy - drawR, sweepX + 45, cy + drawR);
          sg.addColorStop(0, 'rgba(255, 255, 255, 0)');
          sg.addColorStop(0.5, 'rgba(224, 252, 255, 0.28)');
          sg.addColorStop(1, 'rgba(255, 255, 255, 0)');
          ctx.fillStyle = sg;
          ctx.fillRect(cx - drawR, cy - drawR, drawR * 2, drawR * 2);
        }
      }
      ctx.restore();
    } else {
      // Crisp HD vector fallback / initial launch frame before image decode completes
      this._renderVectorHero(ctx, cx, cy, rMain, progress, t);
    }

    // 6. Dynamic Vector Interceptor Fly-In Swoop during opening 0..1.05s
    if (t < 1.15) {
      const flyP = easeOut(t / 1.05);
      const shipX = cx - rMain * 0.85 * (1 - flyP);
      const shipY = h * 0.82 - (h * 0.82 - cy) * flyP;
      const shipAlpha = t < 0.72 ? 1 : Math.max(0, 1 - (t - 0.72) / 0.38);
      const shipScale = (minDim / 520) * (1.35 - 0.35 * flyP);
      this._renderFlyingInterceptor(ctx, shipX, shipY, shipScale, -0.58 + 0.14 * flyP, shipAlpha, t);
    }

    ctx.restore();
  }

  _renderFlyingInterceptor(ctx, x, y, scale, angle, alpha, t) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(scale, scale);

    // Twin cyan ion engine exhaust trails
    const flicker = 0.85 + 0.3 * Math.sin(t * 42);
    ctx.fillStyle = 'rgba(56, 242, 255, 0.75)';
    ctx.beginPath();
    ctx.moveTo(-10, 26);
    ctx.lineTo(-4, 26);
    ctx.lineTo(-7, 26 + 44 * flicker);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(4, 26);
    ctx.lineTo(10, 26);
    ctx.lineTo(7, 26 + 44 * flicker);
    ctx.closePath();
    ctx.fill();

    // Metallic dark hull wings + cyan bevel stroke
    ctx.fillStyle = '#0f2847';
    ctx.strokeStyle = '#7df9ff';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(0, -44);
    ctx.lineTo(34, 20);
    ctx.lineTo(12, 14);
    ctx.lineTo(8, 28);
    ctx.lineTo(-8, 28);
    ctx.lineTo(-12, 14);
    ctx.lineTo(-34, 20);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Glowing plasma reactor core
    ctx.fillStyle = '#e0faff';
    ctx.beginPath();
    ctx.arc(0, -4, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  _renderVectorHero(ctx, cx, cy, rMain, progress, t) {
    this._renderFlyingInterceptor(ctx, cx, cy - rMain * 0.24, Math.max(0.8, rMain / 120), 0.32, 0.95, t);
    if (typeof ctx.fillText === 'function') {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#e0faff';
      ctx.font = `900 ${Math.max(18, Math.round(rMain * 0.22))}px "JetBrains Mono", Consolas, monospace`;
      ctx.fillText('SOLDIER OF GALAXY', cx, cy + rMain * 0.32);
      ctx.restore();
    }
  }
}
