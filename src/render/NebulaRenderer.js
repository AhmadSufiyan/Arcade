import { createSeededRng } from './StarField.js';

/**
 * Procedural nebula & deep-space gradient renderer with offscreen cloud mask caching,
 * wave-theme RGB tint interpolation, and atmospheric haze layers.
 */
export class NebulaRenderer {
  constructor(width, height, initialTheme) {
    this.width = Math.max(1, width || 1280);
    this.height = Math.max(1, height || 720);
    this.performanceMode = false;

    this.currentTheme = this._cloneTheme(initialTheme);
    this.targetTheme = this._cloneTheme(initialTheme);
    this.transitionSpeed = 1.15;

    this.scrollX = 0;
    this.scrollY = 0;
    this.hazeDriftX = 0;
    this.hazeDriftY = 0;

    this.primaryMask = null;
    this.secondaryMask = null;
    this.tintedNebulaCanvas = null;
    this.tempTintCanvas = null;
    this.backdropGradientCanvas = null;

    this._canUseOffscreen =
      typeof document !== 'undefined' && typeof document.createElement === 'function';

    if (this._canUseOffscreen) {
      try {
        this.tempTintCanvas = document.createElement('canvas');
        this.tintedNebulaCanvas = document.createElement('canvas');
        this.backdropGradientCanvas = document.createElement('canvas');
        const testCtx = this.tempTintCanvas.getContext?.('2d');
        if (!testCtx) this._canUseOffscreen = false;
      } catch (_) {
        this._canUseOffscreen = false;
      }
    }

    this.resize(this.width, this.height);
  }

  _cloneTheme(t) {
    return {
      bg: [...t.bg],
      nebulaPrimary: [...t.nebulaPrimary],
      nebulaSecondary: [...t.nebulaSecondary],
      vignette: [...t.vignette],
    };
  }

  _rgb(arr, alpha = 1) {
    return `rgba(${Math.round(arr[0])}, ${Math.round(arr[1])}, ${Math.round(arr[2])}, ${alpha})`;
  }

  _lerpArray(curr, target, factor) {
    let changed = false;
    for (let i = 0; i < 3; i++) {
      const diff = target[i] - curr[i];
      if (Math.abs(diff) > 0.25) {
        curr[i] += diff * factor;
        changed = true;
      } else if (curr[i] !== target[i]) {
        curr[i] = target[i];
        changed = true;
      }
    }
    return changed;
  }

  setTargetTheme(theme) {
    this.targetTheme = this._cloneTheme(theme);
  }

  setPerformanceMode(enabled) {
    this.performanceMode = Boolean(enabled);
  }

  _createCloudMask(blobs, texW = this.width, texH = this.height) {
    if (!this._canUseOffscreen) return null;
    const off = document.createElement('canvas');
    off.width = texW;
    off.height = texH;
    const octx = off.getContext?.('2d');
    if (!octx || typeof octx.createRadialGradient !== 'function') return null;

    for (let i = 0; i < blobs.length; i++) {
      const b = blobs[i];
      const cx = texW * b.x;
      const cy = texH * b.y;
      const radius = Math.max(texW, texH) * b.r;
      const grad = octx.createRadialGradient(cx, cy, 0, cx, cy, radius);
      grad.addColorStop(0, `rgba(255, 255, 255, ${b.alpha})`);
      grad.addColorStop(0.55, `rgba(255, 255, 255, ${b.alpha * 0.45})`);
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      octx.fillStyle = grad;
      octx.beginPath();
      octx.arc(cx, cy, radius, 0, Math.PI * 2);
      octx.fill();
    }
    return off;
  }

  _rebuildBackdropCache() {
    if (!this._canUseOffscreen || !this.backdropGradientCanvas) return;
    const c = this.backdropGradientCanvas;
    const tw = this._texW || this.width;
    const th = this._texH || this.height;
    if (c.width !== tw || c.height !== th) {
      c.width = tw;
      c.height = th;
    }
    const bctx = c.getContext?.('2d');
    if (!bctx) return;

    const bg = this.currentTheme.bg;
    if (typeof bctx.createLinearGradient === 'function') {
      const sky = bctx.createLinearGradient(0, 0, 0, th);
      sky.addColorStop(0, this._rgb([bg[0] + 4, bg[1] + 5, bg[2] + 10], 1));
      sky.addColorStop(0.5, this._rgb(bg, 1));
      sky.addColorStop(1, this._rgb([bg[0] + 4, bg[1] + 5, bg[2] + 10], 1));
      bctx.fillStyle = sky;
    } else {
      bctx.fillStyle = this._rgb(bg, 1);
    }
    bctx.fillRect(0, 0, tw, th);

    // Symmetrical atmospheric nebula glow covering both upper and lower halves evenly
    if (typeof bctx.createRadialGradient === 'function') {
      const rad = Math.max(tw, th) * 0.72;
      const hazeTop = bctx.createRadialGradient(tw * 0.52, th * 0.30, 0, tw * 0.52, th * 0.30, rad);
      hazeTop.addColorStop(0, this._rgb(this.currentTheme.nebulaPrimary, 0.21));
      hazeTop.addColorStop(0.55, this._rgb(this.currentTheme.nebulaSecondary, 0.11));
      hazeTop.addColorStop(1, 'rgba(0, 0, 0, 0)');
      bctx.fillStyle = hazeTop;
      bctx.fillRect(0, 0, tw, th);

      const hazeBot = bctx.createRadialGradient(tw * 0.48, th * 0.72, 0, tw * 0.48, th * 0.72, rad);
      hazeBot.addColorStop(0, this._rgb(this.currentTheme.nebulaPrimary, 0.21));
      hazeBot.addColorStop(0.55, this._rgb(this.currentTheme.nebulaSecondary, 0.11));
      hazeBot.addColorStop(1, 'rgba(0, 0, 0, 0)');
      bctx.fillStyle = hazeBot;
      bctx.fillRect(0, 0, tw, th);
    }
  }

  _rebuildTintedNebula() {
    this._rebuildBackdropCache();
    if (!this._canUseOffscreen || !this.tintedNebulaCanvas || !this.tempTintCanvas) return;
    const tw = this._texW || this.width;
    const th = this._texH || this.height;
    const tctx = this.tintedNebulaCanvas.getContext?.('2d');
    const c = this.tempTintCanvas.getContext?.('2d');
    if (!tctx || !c || !this.primaryMask || !this.secondaryMask) return;

    tctx.clearRect(0, 0, tw, th);
    const tintAndComposite = (mask, rgbArray) => {
      c.globalCompositeOperation = 'source-over';
      c.clearRect(0, 0, tw, th);
      c.drawImage(mask, 0, 0);
      c.globalCompositeOperation = 'source-in';
      c.fillStyle = this._rgb(rgbArray, 1);
      c.fillRect(0, 0, tw, th);

      tctx.globalCompositeOperation = 'lighter';
      tctx.drawImage(this.tempTintCanvas, 0, 0);
    };

    tintAndComposite(this.primaryMask, this.currentTheme.nebulaPrimary);
    tintAndComposite(this.secondaryMask, this.currentTheme.nebulaSecondary);
  }

  resize(width, height) {
    if (width <= 0 || height <= 0) return;
    this.width = width;
    this.height = height;
    this._texW = Math.max(160, Math.ceil(width * 0.5));
    this._texH = Math.max(120, Math.ceil(height * 0.5));

    if (this._canUseOffscreen) {
      const rand = createSeededRng(7331);
      const pBlobs = Array.from({ length: 5 }, (_, i) => ({
        x: 0.14 + rand() * 0.74,
        y: 0.14 + i * 0.17,
        r: 0.24 + rand() * 0.24,
        alpha: 0.11 + rand() * 0.06,
      }));
      const sBlobs = Array.from({ length: 4 }, (_, i) => ({
        x: 0.18 + rand() * 0.68,
        y: 0.18 + i * 0.21,
        r: 0.26 + rand() * 0.25,
        alpha: 0.095 + rand() * 0.065,
      }));
      this.primaryMask = this._createCloudMask(pBlobs, this._texW, this._texH);
      this.secondaryMask = this._createCloudMask(sBlobs, this._texW, this._texH);

      this.tempTintCanvas.width = this._texW;
      this.tempTintCanvas.height = this._texH;
      this.tintedNebulaCanvas.width = this._texW;
      this.tintedNebulaCanvas.height = this._texH;
      this._themeDirtyTimer = 0;
      this._rebuildTintedNebula();
    }
  }

  update(dt, velX, velY, flightSpeed = 1.0) {
    const factor = Math.min(1, dt * this.transitionSpeed);
    const c1 = this._lerpArray(this.currentTheme.bg, this.targetTheme.bg, factor);
    const c2 = this._lerpArray(this.currentTheme.nebulaPrimary, this.targetTheme.nebulaPrimary, factor);
    const c3 = this._lerpArray(this.currentTheme.nebulaSecondary, this.targetTheme.nebulaSecondary, factor);
    const c4 = this._lerpArray(this.currentTheme.vignette, this.targetTheme.vignette, factor);
    if (c1 || c2 || c3 || c4) {
      this._themeDirtyTimer = (this._themeDirtyTimer || 0) + dt;
      if (this._themeDirtyTimer >= 0.08) {
        this._themeDirtyTimer = 0;
        this._rebuildTintedNebula();
      }
    }

    this.scrollX = (this.scrollX + velX * 0.045 * dt) % this.width;
    this.scrollY = (this.scrollY + Math.max(30 * flightSpeed, velY) * 0.068 * dt) % this.height;
    this.hazeDriftX = (this.hazeDriftX + velX * 0.08 * dt) % this.width;
    this.hazeDriftY = (this.hazeDriftY + Math.max(40 * flightSpeed, velY) * 0.095 * dt) % this.height;
  }

  render(ctx, bossDarken = 0) {
    // 1. Layered deep-space gradient backdrop (guard against 0x0 offscreen canvas InvalidStateError)
    if (
      this._canUseOffscreen &&
      this.backdropGradientCanvas &&
      this.backdropGradientCanvas.width > 0 &&
      this.backdropGradientCanvas.height > 0
    ) {
      ctx.drawImage(this.backdropGradientCanvas, 0, 0, this.width, this.height);
    } else {
      ctx.fillStyle = this._rgb(this.currentTheme.bg, 1);
      ctx.fillRect(0, 0, this.width, this.height);
    }

    // 2. Seamless tiled procedural nebula clouds (render only visible <=4 intersecting tiles)
    if (
      !this.performanceMode &&
      this.tintedNebulaCanvas &&
      this.tintedNebulaCanvas.width > 0 &&
      this.tintedNebulaCanvas.height > 0
    ) {
      const sx = ((this.scrollX % this.width) + this.width) % this.width;
      const sy = ((this.scrollY % this.height) + this.height) % this.height;
      const x0 = sx > 0 ? sx - this.width : 0;
      const y0 = sy > 0 ? sy - this.height : 0;
      ctx.save();
      ctx.globalAlpha = Math.max(0.45, 1 - bossDarken * 0.45);
      for (let px = x0; px < this.width; px += this.width) {
        for (let py = y0; py < this.height; py += this.height) {
          ctx.drawImage(this.tintedNebulaCanvas, px, py, this.width, this.height);
        }
      }
      ctx.restore();
    }
  }
}
