import { PowerUp } from '../entities/PowerUp.js';
import { Storage } from '../engine/Storage.js';
import { GraphicsPipeline } from './GraphicsPipeline.js';
import { WORLDS, CAMPAIGN_LEVELS, getSectorBriefing } from '../data/campaignLevels.js';
import { SHIP_IDENTITIES, ACHIEVEMENTS, CODEX_ENTRIES, getWeaponDisplayInfo } from '../data/rewardConfigs.js';
import { BOSS_CATALOG_50 } from '../data/bossCatalog50.js';

const UI_FONTS = {
  display: '"Inter", "Space Grotesk", "Outfit", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  body: '"Inter", "Space Grotesk", "Outfit", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  mono: '"JetBrains Mono", "IBM Plex Mono", ui-monospace, SFMono-Regular, Consolas, monospace',
};

const UI_PALETTE = {
  panelTop: 'rgba(8, 18, 39, 0.97)',
  panelMid: 'rgba(5, 13, 30, 0.98)',
  panelBot: 'rgba(3, 8, 21, 0.985)',
  cardBg: 'rgba(10, 24, 48, 0.92)',
  cardSelBg: 'rgba(14, 49, 77, 0.96)',
  hairline: 'rgba(125, 211, 252, 0.25)',
  cyan: '#43d9ff',
  cyanBright: '#b6f3ff',
  emerald: '#4adeb5',
  amber: '#ffc66d',
  violet: '#a99aff',
  magenta: '#ed9bff',
  coral: '#ff7893',
  textMain: '#f4f8ff',
  textSub: '#c8d6e8',
  textMuted: '#91a4bd',
};

const SKIN_PALETTES = {
  cyan: { skin: 'cyan', main: '#38f2ff', armor: '#1e2736', plate: '#2e3c52', dark: '#0f141e', metal: '#cbd5e1', highlight: '#7dd3fc' },
  gold: { skin: 'gold', main: '#ffbe4d', armor: '#292218', plate: '#3f3320', dark: '#14100a', metal: '#fde047', highlight: '#f59e0b' },
  crimson: { skin: 'crimson', main: '#ff5277', armor: '#2b1921', plate: '#44202d', dark: '#140b0f', metal: '#fda4af', highlight: '#fb7185' },
  void: { skin: 'void', main: '#a78bfa', armor: '#211b38', plate: '#35295a', dark: '#110d20', metal: '#ddd6fe', highlight: '#c4b5fd' },
  emerald: { skin: 'emerald', main: '#42ff9e', armor: '#132821', plate: '#1e4236', dark: '#081410', metal: '#a7f3d0', highlight: '#34d399' },
};

function _hexToRgba(color, alpha = 1) {
  if (typeof color !== 'string') return `rgba(56, 189, 248, ${alpha})`;
  const hex = color.trim();
  if (hex.startsWith('#') && (hex.length === 7 || hex.length === 4)) {
    const full = hex.length === 4
      ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`
      : hex;
    const r = parseInt(full.slice(1, 3), 16);
    const g = parseInt(full.slice(3, 5), 16);
    const b = parseInt(full.slice(5, 7), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
  }
  return color;
}

/**
 * Full-viewport HiDPI Canvas renderer with additive neon blending,
 * directional screen shake, diegetic HUD, and state screen overlays.
 */
export class Renderer {
  /**
   * @param {HTMLCanvasElement} canvas
   */
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false }) || canvas.getContext('2d');
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.dpr = 1;
    this.vfxTier = 'HIGH';
    this.autoPerfReduced = false;
    this._lastDprCombat = null;
    this._displayedScore = 0;
    this._lastScoreVal = 0;
    this._displayScore = 0;
    this._hudScoreInit = false;
    this._scorePopUntil = 0;
    this._letterboxFrac = 0;
    this._lastRenderedStyleRank = 'D';
    this._styleRankPulseUntil = 0;
    this._overlayKey = '';
    this._overlayFade = 1;
    this._tapRipples = [];

    // Directional & trauma-based screen shake state
    this._shakeTime = 0;
    this._shakeMaxTime = 0.2;
    this._shakeMag = 0;
    this._shakeDirX = 0;
    this._shakeDirY = 0;
    this._trauma = 0;
    this._shakeFreq = 'med';

    // Clickable UI hitboxes in logical pixels for Canvas buttons
    this.buttons = [];
    this._tooltips = new Map();
    this.hoveredButtonId = null;
    this.pressedButtonId = null;
    this.pressedUntil = 0;
    this._bossGhostHp = {};

    // Cached gradients for zero-allocation 60-120fps rendering
    this._tracerGrad = null;
    this.graphics = new GraphicsPipeline(this.width, this.height);

    // Brand image logo loaded once for Start Screen / Title Deck
    this._logoImg = null;
    this._logoLoaded = false;
    if (typeof Image !== 'undefined') {
      const logoImg = new Image();
      logoImg.onload = () => {
        this._logoLoaded = Boolean(logoImg.naturalWidth > 0 && logoImg.naturalHeight > 0);
      };
      logoImg.src = 'assets/logo.jpg?v=20261206h';
      this._logoImg = logoImg;
    }
    this._initCombatSprites();
  }

  _loadCombatSpriteKey(key) {
    const entry = this._combatSprites?.[key];
    if (!entry || entry.img || typeof Image === 'undefined') return entry;
    const img = new Image();
    img.onload = () => {
      entry.loaded = Boolean(img.naturalWidth > 0 && img.naturalHeight > 0);
    };
    img.src = `assets/sprites/${key}.png?v=20261225-combat-art-01`;
    entry.img = img;
    return entry;
  }

  _initCombatSprites() {
    this._combatSprites = {};
    this._scaledSpriteCache = new Map();
    this._titleDioramaCache = null;
    this._titleDioramaKey = '';
    this._hudControlsRect = null;
    this._hudControlsRectAt = 0;
    const activeSkin = Storage.getShipSkin?.() || 'cyan';
    const allHeroSkins = ['hero-cyan', 'hero-crimson', 'hero-gold', 'hero-void'];
    const activeHeroKey = allHeroSkins.includes(`hero-${activeSkin}`) ? `hero-${activeSkin}` : 'hero-cyan';
    // Critical path: load only currently equipped hero skin + core Wave 1-2 enemies (~75% lighter cold boot)
    const immediateKeys = [
      activeHeroKey,
      'enemy-scout', 'enemy-swarmer', 'enemy-heavy',
    ];
    const onDemandKeys = [
      ...allHeroSkins.filter((k) => k !== activeHeroKey),
      'enemy-crystal', 'enemy-bomber',
      'elite-shield', 'elite-blade', 'elite-sniper',
      'boss-dreadnought', 'boss-leviathan', 'boss-carrier', 'boss-apex',
    ];
    for (const key of [...immediateKeys, ...onDemandKeys]) {
      this._combatSprites[key] = { img: null, loaded: false };
    }
    if (typeof Image === 'undefined') return;
    for (const key of immediateKeys) {
      this._loadCombatSpriteKey(key);
    }
  }

  prewarmSectorSprites(wave = 1) {
    if (typeof Image === 'undefined') return;
    const w = Math.max(1, Number(wave) || 1);
    const toWarm = [];
    if (w >= 2) {
      toWarm.push('enemy-crystal', 'enemy-bomber', 'elite-shield', 'elite-blade', 'elite-sniper', 'boss-dreadnought');
    }
    if (w >= 8) toWarm.push('boss-leviathan');
    if (w >= 13) toWarm.push('boss-carrier');
    if (w >= 18) toWarm.push('boss-apex');
    for (const key of toWarm) {
      this._loadCombatSpriteKey(key);
    }
  }

  _getHudControlsRect() {
    if (typeof document === 'undefined') return null;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (this._hudControlsRect && now - (this._hudControlsRectAt || 0) < 400) {
      return this._hudControlsRect;
    }
    const hudEl = document.getElementById?.('hudControls');
    const rect = hudEl?.getBoundingClientRect?.() || null;
    if (rect) {
      this._hudControlsRect = { top: rect.top, left: rect.left, bottom: rect.bottom, height: rect.height };
      this._hudControlsRectAt = now;
    }
    return this._hudControlsRect;
  }

  _getScaledSprite(key, entry, dw, dh) {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
      return null;
    }
    const dprScale = Math.max(1.5, this.dpr || 1);
    const bw = Math.max(8, Math.round((dw * dprScale) / 4) * 4);
    const bh = Math.max(8, Math.round((dh * dprScale) / 4) * 4);
    const cacheKey = `${key}|${bw}x${bh}`;
    const existing = this._scaledSpriteCache?.get(cacheKey);
    if (existing) return existing;
    try {
      const iw = entry.img.naturalWidth || entry.img.width || bw;
      const ih = entry.img.naturalHeight || entry.img.height || bh;
      // Progressive 2x stepped mipmap halving keeps HD sprites razor-sharp at small canvas sizes
      let curSrc = entry.img;
      let curW = iw;
      let curH = ih;
      while (curW * 0.5 > bw * 1.15 && curH * 0.5 > bh * 1.15 && curW > bw * 2) {
        const nextW = Math.max(bw, Math.round(curW * 0.5));
        const nextH = Math.max(bh, Math.round(curH * 0.5));
        const step = document.createElement('canvas');
        step.width = nextW;
        step.height = nextH;
        const stx = step.getContext?.('2d');
        if (!stx || typeof stx.drawImage !== 'function') break;
        if ('imageSmoothingEnabled' in stx) stx.imageSmoothingEnabled = true;
        if ('imageSmoothingQuality' in stx) stx.imageSmoothingQuality = 'high';
        stx.drawImage(curSrc, 0, 0, nextW, nextH);
        curSrc = step;
        curW = nextW;
        curH = nextH;
      }

      const c = document.createElement('canvas');
      c.width = bw;
      c.height = bh;
      const sctx = c.getContext?.('2d');
      if (!sctx || typeof sctx.drawImage !== 'function') return null;
      if ('imageSmoothingEnabled' in sctx) sctx.imageSmoothingEnabled = true;
      if ('imageSmoothingQuality' in sctx) sctx.imageSmoothingQuality = 'high';
      sctx.drawImage(curSrc, 0, 0, bw, bh);
      if (this._scaledSpriteCache.size > 96) {
        this._scaledSpriteCache.clear();
      }
      this._scaledSpriteCache.set(cacheKey, c);
      return c;
    } catch {
      return null;
    }
  }

  _drawCombatSprite(ctx, key, x, y, maxW, maxH, rot = 0, isFlashing = false, flashColor = '#ffffff', flashAlphaScale = 1) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(maxW) || !Number.isFinite(maxH) || maxW <= 0 || maxH <= 0) {
      return false;
    }
    const entry = this._combatSprites?.[key];
    if (entry && !entry.img) this._loadCombatSpriteKey(key);
    if (!entry || !entry.loaded || !entry.img || typeof ctx.drawImage !== 'function') {
      return false;
    }
    const iw = entry.img.naturalWidth || entry.img.width || 0;
    const ih = entry.img.naturalHeight || entry.img.height || 0;
    if (iw <= 0 || ih <= 0) return false;

    const sc = Math.min(maxW / iw, maxH / ih);
    const dw = iw * sc;
    const dh = ih * sc;
    const cached = this._getScaledSprite(key, entry, dw, dh);
    const srcImg = cached || entry.img;

    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.translate(x, y);
    if (rot !== 0) ctx.rotate(rot);
    if ('imageSmoothingEnabled' in ctx) ctx.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in ctx) {
      ctx.imageSmoothingQuality = (this.vfxTier === 'HIGH' && !this.autoPerfReduced) ? 'high' : 'medium';
    }
    ctx.drawImage(srcImg, -dw * 0.5, -dh * 0.5, dw, dh);
    if (isFlashing && flashAlphaScale > 0) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.72 * flashAlphaScale;
      ctx.drawImage(srcImg, -dw * 0.5, -dh * 0.5, dw, dh);
      ctx.fillStyle = _hexToRgba(flashColor || '#ffffff', 0.36 * flashAlphaScale);
      ctx.beginPath();
      ctx.arc(0, 0, Math.min(dw, dh) * 0.32, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    return true;
  }

  resize() {
    const winW = (typeof window !== 'undefined' && (window.innerWidth || document.documentElement?.clientWidth)) || 320;
    const winH = (typeof window !== 'undefined' && (window.innerHeight || document.documentElement?.clientHeight)) || 240;
    this.width = Math.max(320, winW);
    this.height = Math.max(240, winH);
    this._lastDprCombat = null;
    this._hudControlsRectAt = 0;
    this._titleDioramaKey = '';
    this.syncRenderDpr(false, true);
    this.graphics?.resize?.(this.width, this.height);
    if (this.canvas) {
      this.canvas.style.width = '100%';
      this.canvas.style.height = '100%';
    }
  }

  syncRenderDpr(isCombat = false, forceBufferUpdate = false) {
    // Hold canvas pixel buffer steady during continuous active combat; only resize at safe points (transition / pause / menu / forced)
    if (isCombat && !forceBufferUpdate && this._lastDprCombat === true) {
      return;
    }
    const rawDpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
    const isMobileDevice = this.width <= 860 || this._isTouchPlatform();
    if (typeof this._dynamicDprMult !== 'number') this._dynamicDprMult = 1.0;
    const liveFps = this.lastFps ?? 60;
    if (isCombat && isMobileDevice) {
      if (liveFps < 50) {
        this._dynamicDprMult = Math.max(0.78, this._dynamicDprMult - 0.04);
      } else if (liveFps >= 56 && this._dynamicDprMult < 1.0) {
        this._dynamicDprMult = Math.min(1.0, this._dynamicDprMult + 0.02);
      }
    } else if (!isCombat) {
      this._dynamicDprMult = 1.0;
    }
    let targetDpr = 1.0;
    if (this.autoPerfReduced) {
      // Keep Pause/Menu text sharp even when combat auto-throttles FPS
      targetDpr = isCombat ? 1.0 : Math.min(rawDpr, 1.5);
    } else if ((this.vfxTier || 'HIGH') === 'LOW') {
      targetDpr = isCombat ? 1.0 : Math.min(rawDpr, 1.5);
    } else if (isMobileDevice) {
      // Crisp Retina rendering on both mobile menus (up to 2.0x) and dynamic DPR scaling during heavy combat
      targetDpr = isCombat ? Math.max(1.0, Math.min(rawDpr, 1.5) * this._dynamicDprMult) : Math.min(rawDpr, 2.0);
    } else if (this.vfxTier === 'MED') {
      targetDpr = Math.min(rawDpr, 1.75);
    } else {
      targetDpr = Math.min(rawDpr, 2.0);
    }

    if (forceBufferUpdate || Math.abs(targetDpr - (this.dpr || 1)) > 0.02 || this._lastDprCombat !== isCombat) {
      const prevDpr = this.dpr;
      this.dpr = targetDpr;
      this._lastDprCombat = isCombat;
      if (this.canvas && (forceBufferUpdate || Math.abs(targetDpr - prevDpr) > 0.02)) {
        const nextW = Math.floor(this.width * this.dpr);
        const nextH = Math.floor(this.height * this.dpr);
        // Only mutate canvas pixel buffer when dimensions actually change (assigning same size clears canvas black)
        if (this.canvas.width !== nextW) this.canvas.width = nextW;
        if (this.canvas.height !== nextH) this.canvas.height = nextH;
      }
    }
  }

  _isGlowEnabled() {
    return (this.vfxTier || 'HIGH') === 'HIGH' && !this.autoPerfReduced && !Storage.getBatterySaver?.() && this.width > 860;
  }

  _applyGlow(ctx, color, blurPx) {
    if (blurPx > 0 && this._isGlowEnabled()) {
      ctx.shadowColor = color;
      ctx.shadowBlur = blurPx;
    } else {
      ctx.shadowBlur = 0;
    }
  }

  setVfxTier(tier) {
    this.vfxTier = tier;
    this.syncRenderDpr(Boolean(this._lastDprCombat), true);
  }

  /**
   * Trigger directional camera impulse scaled by impact magnitude.
   */
  addTrauma(amount = 0.25, dirX = 0, dirY = 0, freq = 'med') {
    let shakeScale = Storage.getScreenShake?.() ?? 1.0;
    if (Storage.getReducedMotion?.()) {
      shakeScale = 0;
    }
    if (shakeScale <= 0) return;
    const len = Math.hypot(dirX, dirY);
    if (len > 0.001) {
      this._shakeDirX = dirX / len;
      this._shakeDirY = dirY / len;
    }
    this._shakeFreq = freq || 'med';
    this._trauma = Math.max(0, Math.min(1, (this._trauma || 0) + Math.max(0, amount) * shakeScale));
  }

  addProximityShake(srcX, srcY, targetX, targetY, maxMag = 18, maxRange = 460, freq = 'low') {
    const dx = targetX - srcX;
    const dy = targetY - srcY;
    const dist = Math.hypot(dx, dy);
    if (dist >= maxRange) return;
    const falloff = Math.pow(Math.max(0, 1 - dist / maxRange), 1.5);
    if (falloff <= 0.04) return;
    this.addShake(dx, dy, maxMag * falloff, freq);
  }

  addShake(dirX, dirY, magnitude, freq = 'med') {
    let shakeScale = Storage.getScreenShake?.() ?? 1.0;
    if (Storage.getReducedMotion?.()) {
      shakeScale = 0;
    }
    if (shakeScale <= 0) return;
    const capPx = this._isTouchPlatform() ? 19 : 24;
    const effMag = magnitude * shakeScale;
    const len = Math.hypot(dirX, dirY);
    if (len > 0.001) {
      this._shakeDirX = dirX / len;
      this._shakeDirY = dirY / len;
    } else {
      const a = Math.random() * Math.PI * 2;
      this._shakeDirX = Math.cos(a);
      this._shakeDirY = Math.sin(a);
    }
    this._shakeFreq = freq || (magnitude >= 14 ? 'low' : magnitude <= 7 ? 'high' : 'med');
    this._shakeMag = Math.min(capPx, Math.max(this._shakeMag, effMag));
    this._shakeMaxTime = 0.14 + Math.min(0.28, effMag * 0.012);
    this._shakeTime = this._shakeMaxTime;
    this._trauma = Math.max(this._trauma || 0, Math.min(1, effMag / capPx));
  }

  updateShake(dt) {
    if (this._shakeTime > 0) {
      this._shakeTime = Math.max(0, this._shakeTime - dt);
      if (this._shakeTime === 0) this._shakeMag = 0;
    }
    if ((this._trauma || 0) > 0) {
      this._trauma = Math.max(0, this._trauma - dt * 2.5);
    }
  }

  triggerButtonPress(id) {
    if (!id) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.pressedButtonId = id;
    this.pressedUntil = now + 150;
  }

  spawnTapRipple(x, y, color = '#38f2ff') {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (!this._tapRipples) this._tapRipples = [];
    if (this._tapRipples.length >= 4) this._tapRipples.shift();
    this._tapRipples.push({
      x,
      y,
      color: color || '#38f2ff',
      createdAt: typeof performance !== 'undefined' ? performance.now() : Date.now(),
      durationMs: 260,
    });
  }

  isButtonPressed(id) {
    if (!id || this.pressedButtonId !== id) return false;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now > this.pressedUntil) {
      this.pressedButtonId = null;
      return false;
    }
    return true;
  }

  /**
   * Hit-test Canvas overlay buttons on pointer click.
   * @param {number} x
   * @param {number} y
   * @returns {string|null} button id if hit
   */
  hitTestButton(x, y) {
    // Pass 1: exact bounds (top-most drawn buttons win)
    for (let i = this.buttons.length - 1; i >= 0; i--) {
      const btn = this.buttons[i];
      if (
        x >= btn.x &&
        x <= btn.x + btn.w &&
        y >= btn.y &&
        y <= btn.y + btn.h
      ) {
        return btn.id;
      }
    }
    // Pass 2: generous hit-zone slop fallback so tight edge clicks & mobile taps never miss
    const defaultPad = this._isTouchPlatform() ? 16 : 12;
    for (let i = this.buttons.length - 1; i >= 0; i--) {
      const btn = this.buttons[i];
      const basePad = btn.hitPad ?? defaultPad;
      const pad = this.isButtonPressed(btn.id) ? basePad + 4 : basePad;
      if (
        pad > 0 &&
        x >= btn.x - pad &&
        x <= btn.x + btn.w + pad &&
        y >= btn.y - pad &&
        y <= btn.y + btn.h + pad
      ) {
        return btn.id;
      }
    }
    return null;
  }

  render(game, fps) {
    if (!this.width || !this.height || !Number.isFinite(this.width) || !Number.isFinite(this.height)) {
      this.resize();
    }
    const mobLowDprState = game.state === 'PLAYING' || game.state === 'PAUSED';
    this.syncRenderDpr(mobLowDprState);
    this.graphics?.updatePerfMetrics?.(fps, {
      autoPerfReduced: Boolean(this.autoPerfReduced),
      vfxTier: this.vfxTier || 'HIGH',
      reducedMotion: Boolean(Storage.getReducedMotion?.()),
      batterySaver: Boolean(Storage.getBatterySaver?.()),
    });
    let ctx = this.ctx;
    if (ctx && typeof ctx.isContextLost === 'function' && ctx.isContextLost() && this.canvas) {
      this.canvas.width = Math.max(1, Math.floor(this.width * (this.dpr || 1)));
      this.canvas.height = Math.max(1, Math.floor(this.height * (this.dpr || 1)));
      ctx = this.canvas.getContext('2d', { alpha: false }) || this.canvas.getContext('2d');
      this.ctx = ctx;
      if (!ctx || (typeof ctx.isContextLost === 'function' && ctx.isContextLost())) {
        game?.notifyRenderIssue?.(new Error('canvas_context_lost'));
        return false;
      }
    }
    if (!ctx || this.width <= 0 || this.height <= 0) return false;
    if (!Number.isFinite(this.dpr) || this.dpr <= 0) this.dpr = 1;
    this.buttons.length = 0;
    if (!this._tooltips) this._tooltips = new Map();
    else this._tooltips.clear();

    let renderHadError = false;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.save();

    try {
    // 1. Background parallax starfield & nebula (hides/fades planet nameplates smoothly during active combat)
    const showCombatMapLabels = Boolean(Storage.getShowMapLabels?.());
    const inActiveCombat =
      game.state === 'PLAYING' &&
      ((game.enemies?.length || 0) >= 3 || Boolean(game.boss) || (game.waveManager?.waveTimer || 0) > 0.8);
    const nameplateAlpha = game.state !== 'PLAYING'
      ? 1.0
      : showCombatMapLabels
        ? (inActiveCombat ? 0.26 : 0.62)
        : 0.0;
    game.background.render(ctx, nameplateAlpha);
    this.graphics?.renderNightHdriPass?.(ctx, game.background?.currentTheme);

    // 2. Apply Camera look-ahead, boost zoom-out & directional screen shake for world entities
    if (game.camera) {
      game.camera.applyTransform(ctx);
    } else {
      ctx.save();
    }
    const capPx = this._isTouchPlatform() ? 19 : 24;
    const linearShakeMag = this._shakeTime > 0 ? this._shakeMag * (this._shakeTime / this._shakeMaxTime) : 0;
    const traumaShakeMag = ((this._trauma || 0) * (this._trauma || 0)) * capPx;
    const baseShakeMag = Math.max(linearShakeMag, traumaShakeMag);
    const atomShakeMag = (game.atomShakeTimer || 0) > 0 ? (game.atomShakeTimer / 0.25) * 9.0 : 0;
    const tsarShakeMag = (game.tsarShakeTimer || 0) > 0 ? (game.tsarShakeTimer / 0.40) * 16.5 : 0;
    let bombShakeScale = Storage.getScreenShake?.() ?? 1.0;
    if (Storage.getReducedMotion?.()) bombShakeScale = 0;
    const totalShakeMag = Math.min(capPx, Math.max(baseShakeMag, (atomShakeMag + tsarShakeMag) * bombShakeScale));
    if (totalShakeMag > 0.05) {
      const nowS = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const freqMult = this._shakeFreq === 'high' ? 1.55 : this._shakeFreq === 'low' ? 0.58 : 1.0;
      const w1 = Math.sin(nowS * 0.095 * freqMult);
      const w2 = Math.cos(nowS * 0.145 * freqMult);
      const bias = w1 * totalShakeMag * 0.65;
      const jitterX = w2 * totalShakeMag * 0.35 + (this._shakeDirX || 0) * bias;
      const jitterY = Math.sin(nowS * 0.125 * freqMult) * totalShakeMag * 0.35 + (this._shakeDirY || 0) * bias;
      ctx.translate(jitterX, jitterY);
    }

    // 3. World Entities
    if (game.atomResidualField && game.atomResidualField.timer > 0) {
      const af = game.atomResidualField;
      const frac = Math.max(0, Math.min(1, af.timer / Math.max(0.1, af.maxTimer || 1.5)));
      const nowF = (typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.004;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      if (typeof ctx.createRadialGradient === 'function') {
        const fg = ctx.createRadialGradient(af.x, af.y, 10, af.x, af.y, af.radius);
        fg.addColorStop(0, `rgba(224, 247, 255, ${(0.34 * frac).toFixed(2)})`);
        fg.addColorStop(0.5, _hexToRgba(af.color || '#38f2ff', 0.24 * frac));
        fg.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(af.x, af.y, af.radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = _hexToRgba(af.color || '#38f2ff', 0.65 * frac);
      ctx.lineWidth = 2;
      ctx.setLineDash([10, 8]);
      ctx.beginPath();
      ctx.arc(af.x, af.y, af.radius * (0.94 + Math.sin(nowF * 3) * 0.04), nowF, nowF + Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
    if (game.nuclearMissile) {
      this._renderNuclearMissile(ctx, game.nuclearMissile);
    }
    if (game.mushroomBlast) {
      this._renderMushroomBlast(ctx, game.mushroomBlast);
    }
    if (game.atomChainBlasts && game.atomChainBlasts.length > 0) {
      for (const cb of game.atomChainBlasts) {
        const p = Math.min(1, (cb.age || 0) / Math.max(0.05, cb.maxAge || 0.34));
        const r = 12 + (cb.radius || 90) * (1 - (1 - p) * (1 - p));
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = Math.max(0, (1 - p) * 0.85);
        ctx.strokeStyle = '#ff3df2';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(cb.x, cb.y, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#ffd700';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(cb.x, cb.y, r * 0.65, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }
    if (game.tsarBomba) {
      const tbStage = game.tsarBomba.stage;
      if (tbStage === 'release' || tbStage === 'flight') {
        this._renderTsarBombMunition(ctx, game.tsarBomba);
      } else if (tbStage === 'impact') {
        this._renderTsarImpactFireball(ctx, game.tsarBomba);
      } else if (tbStage === 'blast') {
        this._renderTsarBlast(ctx, game.tsarBomba);
      }
    }
    if (!game.boss) {
      this._renderSpawnPortals(ctx, game.spawnPortals);
    }
    this._renderDangerZones(ctx, game.dangerZones);
    if (game.envHazards && game.envHazards.length > 0) {
      this._renderEnvHazards(ctx, game.envHazards);
    }
    if (game.levelExtractPortal) {
      this._renderExtractPortal(ctx, game.levelExtractPortal);
    }
    if (game.overchargePortal) {
      this._renderExtractPortal(ctx, game.overchargePortal);
    }
    this._renderPowerUps(ctx, game.powerUps);
    if (game.state === 'PLAYING' && game.player.laserActive) {
      this._renderMegaLaser(ctx, game.player);
    }
    this._renderProjectiles(ctx, game.projectiles.active);
    if (!game.boss) {
      const wm = game.waveManager;
      const isFinalStretch = Boolean(
        wm && !wm.isBossWave && (wm.currentWaveQuota || 0) > 0 && ((wm.currentWaveQuota - (wm.currentWaveKills || 0)) <= 4)
      );
      this._renderEnemies(ctx, game.enemies, isFinalStretch);
    }
    if (game.goldenCourier) {
      this._renderGoldenCourier(ctx, game.goldenCourier);
    }
    if (game.mysteryCrate) {
      this._renderMysteryCrate(ctx, game.mysteryCrate);
    }
    if (game.boss) {
      this._renderBoss(ctx, game.boss);
    }
    if (game.bossBombs && game.bossBombs.length > 0) {
      this._renderBossBombs(ctx, game.bossBombs, game.player);
    }
    if (game.state !== 'GAME_OVER') {
      if (game.state === 'PLAYING' && (game.dashReadyFlashTimer || 0) > 0 && game.player) {
        const dProg = Math.min(1, game.dashReadyFlashTimer / 0.45);
        const dRad = 22 + (1 - dProg) * 26;
        ctx.save();
        ctx.strokeStyle = `rgba(56, 242, 255, ${(dProg * 0.78).toFixed(2)})`;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(game.player.x, game.player.y, dRad, 0, Math.PI * 2);
        ctx.stroke();
        if (dProg > 0.35) {
          ctx.font = `800 8.5px ${UI_FONTS.display}`;
          ctx.textAlign = 'center';
          ctx.fillStyle = `rgba(125, 249, 255, ${(dProg * 0.9).toFixed(2)})`;
          ctx.fillText('⚡ DASH READY', game.player.x, game.player.y - dRad - 6);
        }
        ctx.restore();
      }
      if (game.state === 'PLAYING' && (game.flowStateTimer || 0) > 0 && game.player) {
        const fPulse = 1 + 0.04 * Math.sin(performance.now() * 0.008);
        const fAlpha = Math.min(1, game.flowStateTimer / 0.2) * 0.26;
        ctx.save();
        ctx.strokeStyle = `rgba(0, 229, 255, ${fAlpha.toFixed(2)})`;
        ctx.lineWidth = 1.6;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.arc(game.player.x, game.player.y, 200 * fPulse, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }
      if (game.state !== 'TITLE') {
        this._renderPlayer(ctx, game.player, false, game.shipTrailId, game.shipIdentityId, game);
        this._renderAtomShield(ctx, game.player, game);
        // Safe Training Bubble visual around player during Wave 1 interactive Dash micro-tutorial (C1)
        if (game.state === 'PLAYING' && game.dashTutorialActive && game.player) {
          const bNow = typeof performance !== 'undefined' ? performance.now() : Date.now();
          const bPulse = 0.65 + 0.35 * Math.sin(bNow * 0.008);
          ctx.save();
          ctx.strokeStyle = `rgba(56, 242, 255, ${(0.55 + bPulse * 0.35).toFixed(2)})`;
          ctx.fillStyle = 'rgba(56, 242, 255, 0.07)';
          ctx.lineWidth = 2.0;
          ctx.setLineDash([7, 5]);
          ctx.beginPath();
          ctx.arc(game.player.x, game.player.y, 44, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.font = `800 7.6px ${UI_FONTS.mono}`;
          ctx.textAlign = 'center';
          ctx.fillStyle = '#7df9ff';
          ctx.fillText('SAFE DRILL ZONE', game.player.x, game.player.y - 52);
          ctx.restore();
        }
        // Player-centered radial Doomsday Bomb countdown & "SAFE // DEFUSED" feedback ring
        if (game.state === 'PLAYING' && game.player) {
          const armRem = game.boss?._bossBombTelegraph || 0;
          const armMax = Math.max(0.5, game.boss?._bossBombTelegraphMax || 1.45);
          const hasLiveBomb = Boolean(game.bossBombs && game.bossBombs.length > 0);
          if (armRem > 0 || hasLiveBomb) {
            const frac = armRem > 0 ? Math.max(0.05, Math.min(1, armRem / armMax)) : 1.0;
            const atomSafeReady = (game.player.nukeCount || 0) > 0 && (game.player.atomCooldown || 0) <= 0;
            const ringR = 36;
            const ringColor = atomSafeReady ? '#42ff9e' : (frac < 0.4 ? '#ff385c' : '#fbbf24');
            ctx.save();
            // Outer subtle radar halo + twin curved tactical flank arcs matching cabinet HUD
            ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
            ctx.lineWidth = 2.6;
            ctx.beginPath();
            ctx.arc(game.player.x, game.player.y, ringR, 0, Math.PI * 2);
            ctx.stroke();

            ctx.shadowColor = _hexToRgba(ringColor, 0.65);
            ctx.shadowBlur = 10;
            ctx.strokeStyle = ringColor;
            ctx.lineWidth = 2.8;
            ctx.lineCap = 'round';
            // Left & right flank arcs
            ctx.beginPath();
            ctx.arc(game.player.x, game.player.y, ringR, Math.PI * 0.64, Math.PI * 1.36);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(game.player.x, game.player.y, ringR, -Math.PI * 0.36, Math.PI * 0.36);
            ctx.stroke();
            // Top countdown progress arc
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.arc(game.player.x, game.player.y, ringR + 4, -Math.PI * 0.78, -Math.PI * 0.78 + Math.PI * 0.56 * frac);
            ctx.stroke();

            ctx.shadowBlur = 0;
            ctx.font = `900 8.5px ${UI_FONTS.mono}`;
            ctx.textAlign = 'center';
            ctx.fillStyle = atomSafeReady ? '#42ff9e' : '#fde68a';
            ctx.fillText(atomSafeReady ? 'ATOM: SAFE' : 'DASH / DODGE', game.player.x, game.player.y + ringR + 12);
            ctx.restore();
          }
          if ((game.defuseProtectedTimer || 0) > 0) {
            const dFrac = Math.max(0, Math.min(1, game.defuseProtectedTimer / 1.15));
            const protR = 36 + (1 - dFrac) * 14;
            ctx.save();
            ctx.globalAlpha = Math.min(1, dFrac * 1.4);
            ctx.strokeStyle = '#42ff9e';
            ctx.lineWidth = 2.6;
            ctx.beginPath();
            ctx.arc(game.player.x, game.player.y, protR, 0, Math.PI * 2);
            ctx.stroke();
            ctx.font = `900 9px ${UI_FONTS.display}`;
            ctx.textAlign = 'center';
            ctx.fillStyle = '#86efac';
            ctx.fillText('⚛ PROTECTED', game.player.x, game.player.y - protR - 6);
            ctx.restore();
          }
        }
      }
    }
    if (game.phaseBlades && game.phaseBlades.length > 0) {
      for (const pb of game.phaseBlades) {
        const alpha = Math.max(0.08, (pb.timer || 0) / Math.max(0.1, pb.maxTimer || 0.42));
        ctx.save();
        ctx.translate(pb.x, pb.y);
        ctx.rotate(pb.angle || 0);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = '#ff3df2';
        ctx.lineWidth = 4.2;
        ctx.beginPath();
        ctx.arc(0, 0, pb.radius || 36, -Math.PI * 0.42, Math.PI * 0.42);
        ctx.stroke();
        ctx.strokeStyle = '#ffd700';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.arc(0, 0, (pb.radius || 36) - 5, -Math.PI * 0.34, Math.PI * 0.34);
        ctx.stroke();
        ctx.restore();
      }
    }
    if (game.plasmaWakes && game.plasmaWakes.length > 0) {
      for (const pw of game.plasmaWakes) {
        const pulse = 0.5 + 0.5 * Math.sin((pw.timer || 0) * 28);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = `rgba(56, 242, 255, ${(0.28 + 0.25 * pulse).toFixed(2)})`;
        ctx.strokeStyle = '#38f2ff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(pw.x, pw.y, 12 + pulse * 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }
    if (game.grazeArcs && game.grazeArcs.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const arc of game.grazeArcs) {
        const prog = Math.max(0, Math.min(1, arc.age / Math.max(0.05, arc.maxAge)));
        const alpha = Math.max(0, 1 - prog);
        const mx = (arc.x1 + arc.x2) * 0.5 + (Math.random() - 0.5) * 14;
        const my = (arc.y1 + arc.y2) * 0.5 + (Math.random() - 0.5) * 14;
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = '#38f2ff';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(arc.x1, arc.y1);
        ctx.lineTo(mx, my);
        ctx.lineTo(arc.x2, arc.y2);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.1;
        ctx.stroke();

        // Crisp near-miss sparkle ring & flash at projectile graze point
        ctx.strokeStyle = '#ffd700';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(arc.x2, arc.y2, 5 + prog * 16, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(arc.x2, arc.y2, 2.2 * alpha, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    const scaleMode = Storage.getHudScale?.() || 'normal';
    const scaleMult = scaleMode === 'large' ? 1.12 : scaleMode === 'compact' ? 0.90 : 1.0;
    const largeMult = Storage.getLargeText?.() ? 1.16 : 1.0;
    game.particles.render(ctx, {
      width: this.width,
      height: this.height,
      topSafePad: 84,
      bottomSafePad: this.width < 640 ? 190 : 94,
      hudTextScale: scaleMult * largeMult,
      reducedMotion: Boolean(Storage.getReducedMotion?.()),
    });
    if (this.graphics && game.state === 'PLAYING') {
      this.graphics.clearInstances();
      const projs = game.projectiles?.active || [];
      const instCap = this.width <= 860 ? 64 : 128;
      for (let i = 0; i < projs.length && i < instCap; i++) {
        const pr = projs[i];
        if (!pr) continue;
        if (pr.isPlayer) {
          this.graphics.queueInstance(pr.x, pr.y, (pr.radius || 5) * 2.2, 0.22, 0.95, 1.0, 0.34);
        } else {
          this.graphics.queueInstance(pr.x, pr.y, (pr.radius || 5) * 2.0, 1.0, 0.28, 0.45, 0.32);
        }
      }
      this.graphics.renderInstancedLayer(ctx);
    }

    // Aim reticle during active play (world space)
    if (game.state === 'PLAYING') {
      if (game.input.useMouseAim) {
        const aimPt = game.camera ? game.camera.screenToWorld(game.input.mouseX, game.input.mouseY) : { x: game.input.mouseX, y: game.input.mouseY };
        this._renderReticle(ctx, aimPt.x, aimPt.y);
      } else if (game.player.isAiming) {
        const reticleDist = 180;
        const rx = game.player.x + Math.cos(game.player.angle) * reticleDist;
        const ry = game.player.y + Math.sin(game.player.angle) * reticleDist;
        this._renderReticle(ctx, rx, ry);
      }
    }

    if (game.camera) {
      game.camera.resetTransform(ctx);
    } else {
      ctx.restore();
    }
    this.graphics?.renderPostPasses?.(
      ctx,
      game,
      (typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.001
    );

    // ATOM / TSAR brief high-contrast impact pulse (GPU-safe source-over tint; avoids 'saturation' readback stalls on mobile GPUs)
    const rmFlash = Boolean(Storage.getReducedMotion?.());
    const isAtomImpact = game.nukeFlashTimer > 0.04;
    const isTsarImpact = Boolean(game.tsarBomba && game.tsarBomba.stage === 'blast' && (game.tsarBomba.stageAge || 0) < 0.22);
    if ((isAtomImpact || isTsarImpact) && !rmFlash) {
      ctx.save();
      ctx.fillStyle = isTsarImpact ? 'rgba(255, 224, 210, 0.20)' : 'rgba(195, 226, 245, 0.22)';
      ctx.fillRect(0, 0, this.width, this.height);
      ctx.restore();
    }

    // ATOM Ignition (0.22 - 0.32s): Sharp white-cyan flash (clamped in Reduced Motion)
    if (game.nukeFlashTimer > 0 && !rmFlash) {
      const flashRatio = Math.min(1, game.nukeFlashTimer / 0.10);
      ctx.save();
      ctx.globalAlpha = 0.72 * flashRatio;
      ctx.fillStyle = '#e6fbff';
      ctx.fillRect(0, 0, this.width, this.height);
      ctx.restore();
    }

    // ATOM Residual Tint (0.70 - 1.30s): Light cyan fade (#00E5FF), Peak Opacity 0.40 (attenuated in Reduced Motion)
    if (game.mushroomBlast) {
      const gAge = 0.22 + (game.mushroomBlast.age || 0);
      if (gAge >= 0.70 && gAge <= 1.30) {
        let tintAlpha = 0;
        if (gAge < 0.85) {
          const u = (gAge - 0.70) / 0.15;
          tintAlpha = 0.40 * (1 - (1 - u) * (1 - u)); // easeOutQuad
        } else {
          const u = (gAge - 0.85) / 0.45;
          tintAlpha = 0.40 * (1 - u * u); // easeInQuad
        }
        if (rmFlash) tintAlpha *= 0.25;
        if (tintAlpha > 0.005) {
          ctx.save();
          ctx.globalAlpha = tintAlpha;
          ctx.fillStyle = '#00E5FF';
          ctx.fillRect(0, 0, this.width, this.height);
          ctx.restore();
        }
      }
    }

    // Brief Chromatic Aberration / Scanline / Heat-Haze Edge FX
    if ((game.chromaticTimer || 0) > 0 && !rmFlash) {
      const ca = Math.min(1, game.chromaticTimer / 0.25);
      ctx.save();
      ctx.lineWidth = 3 + ca * 4;
      ctx.strokeStyle = `rgba(255, 45, 95, ${(0.38 * ca).toFixed(2)})`;
      ctx.strokeRect(2, 2, this.width - 8, this.height - 8);
      ctx.strokeStyle = `rgba(0, 229, 255, ${(0.38 * ca).toFixed(2)})`;
      ctx.strokeRect(6, 6, this.width - 8, this.height - 8);
      ctx.restore();
    }
    if ((game.waveScanBurstTimer || 0) > 0 && !rmFlash && !game.rendererPerfReduced) {
      const sb = Math.min(1, game.waveScanBurstTimer / 0.8);
      ctx.save();
      ctx.fillStyle = `rgba(56, 242, 255, ${(0.045 * sb).toFixed(3)})`;
      for (let sy = 4; sy < this.height; sy += 12) {
        ctx.fillRect(0, sy, this.width, 1);
      }
      ctx.restore();
    }
    if ((game.waveHeatHazeTimer || 0) > 0 && !rmFlash && typeof ctx.createLinearGradient === 'function') {
      const hh = Math.min(1, game.waveHeatHazeTimer / 1.2);
      ctx.save();
      const hg = ctx.createLinearGradient(0, 0, 0, 56);
      hg.addColorStop(0, `rgba(251, 146, 60, ${(0.18 * hh).toFixed(3)})`);
      hg.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = hg;
      ctx.fillRect(0, 0, this.width, 56);
      ctx.restore();
    }

    // TSAR BOMBA Charge (0.00 - 0.35s): Crimson-darkening vignette (easeInCubic)
    if (game.tsarBomba && game.tsarBomba.stage === 'release') {
      const stageP = Math.min(1, (game.tsarBomba.stageAge || 0) / Math.max(0.1, game.tsarBomba.releaseDuration || 0.35));
      const easedV = stageP * stageP * stageP; // easeInCubic
      ctx.save();
      if (typeof ctx.createRadialGradient === 'function') {
        const dg = ctx.createRadialGradient(
          this.width * 0.5, this.height * 0.5, Math.min(this.width, this.height) * 0.22,
          this.width * 0.5, this.height * 0.5, Math.max(this.width, this.height) * 0.72
        );
        dg.addColorStop(0, 'rgba(0, 0, 0, 0)');
        dg.addColorStop(0.65, `rgba(139, 0, 0, ${(0.32 * easedV).toFixed(2)})`);
        dg.addColorStop(1, `rgba(14, 0, 2, ${(0.68 * easedV).toFixed(2)})`);
        ctx.fillStyle = dg;
        ctx.fillRect(0, 0, this.width, this.height);
      }
      ctx.restore();
    }

    // TSAR BOMBA Ignition (0.35 - 0.48s) & Edge-Only Shock Tint (keeps center arena & Boss readable)
    if (game.tsarBomba) {
      const tb = game.tsarBomba;
      if (tb.stage === 'blast' && tb.iceFlashAlpha > 0.01 && !rmFlash) {
        ctx.save();
        ctx.globalAlpha = Math.min(0.32, tb.iceFlashAlpha * 0.42);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, this.width, this.height);
        ctx.restore();
      }
      if (tb.age >= 1.00 && tb.age <= 2.10) {
        let tintAlpha = 0;
        if (tb.age < 1.25) {
          const u = (tb.age - 1.00) / 0.25;
          tintAlpha = 0.26 * (1 - Math.pow(1 - u, 3));
        } else if (tb.age < 1.45) {
          tintAlpha = 0.26;
        } else {
          const u = (tb.age - 1.45) / 0.65;
          tintAlpha = 0.26 * (1 - u * u * u);
        }
        if (rmFlash) tintAlpha *= 0.25;
        if (tintAlpha > 0.005) {
          ctx.save();
          ctx.globalAlpha = tintAlpha;
          if (typeof ctx.createRadialGradient === 'function') {
            const radEdge = Math.max(this.width, this.height) * 0.72;
            const tg = ctx.createRadialGradient(
              this.width * 0.5, this.height * 0.5, radEdge * 0.52,
              this.width * 0.5, this.height * 0.5, radEdge
            );
            tg.addColorStop(0, 'rgba(0, 0, 0, 0)');
            tg.addColorStop(0.75, 'rgba(255, 56, 92, 0.55)');
            tg.addColorStop(1, '#8B0000');
            ctx.fillStyle = tg;
            ctx.fillRect(0, 0, this.width, this.height);
          } else {
            ctx.strokeStyle = '#ff385c';
            ctx.lineWidth = 10;
            ctx.strokeRect(5, 5, this.width - 10, this.height - 10);
          }
          ctx.restore();
        }
      }
    }

    if ((game.tsarImpactBannerTimer || 0) > 0) {
      const bRatio = Math.min(1, game.tsarImpactBannerTimer * 1.4);
      const remTsar = game.player?.tsarBombaCount || 0;
      ctx.save();
      ctx.globalAlpha = bRatio;
      const bwImp = Math.min(this.width - 28, 340);
      const bxImp = (this.width - bwImp) / 2;
      const byImp = this.height * 0.16;
      ctx.fillStyle = 'rgba(42, 6, 10, 0.9)';
      ctx.strokeStyle = '#ff5277';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      this._drawRoundedRect(ctx, bxImp, byImp, bwImp, 32, 8);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffbe4d';
      this._drawFittedText(ctx, `☢ TSAR BOMB LAUNCHED // ${remTsar} LEFT`, this.width / 2, byImp + 16.5, bwImp - 16, {
        weight: 900,
        maxSize: 12,
        fontType: 'display',
      });
      ctx.restore();
    }

    if (game.tsarWakeFlash > 0) {
      const wProg = Math.min(1, game.tsarWakeFlash / 0.85);
      // Lightweight expanding 4D Wake-Up horizon ring without full-screen white blackout
      this._render4DTesseract(
        ctx,
        this.width * 0.5,
        this.height * 0.5,
        (1 - wProg) * Math.max(this.width, this.height) * 0.45 + 24,
        (1 - wProg) * 3.0,
        `rgba(255, 255, 255, ${(wProg * 0.45).toFixed(2)})`,
        `rgba(255, 42, 0, ${(wProg * 0.45).toFixed(2)})`
      );
    }

    // 4. Low-Health Danger Vignette + Chronos Last Stand Edge + Doomsday Counter Alert
    if ((game.lastStandTimer || 0) > 0) {
      const lsAlpha = Math.min(1, game.lastStandTimer / 0.52) * 0.42;
      ctx.save();
      ctx.strokeStyle = `rgba(168, 85, 247, ${lsAlpha.toFixed(2)})`;
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, this.width - 8, this.height - 8);
      ctx.restore();
    }
    if (
      game.state === 'PLAYING' &&
      game.bossBombs &&
      game.bossBombs.length > 0 &&
      !game.tsarBomba &&
      !game.mushroomBlast &&
      ((game.player?.nukeCount || 0) > 0 || (game.player?.tsarBombaCount || 0) > 0)
    ) {
      const nowC = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const pulseC = 0.5 + 0.5 * Math.sin(nowC * 0.022);
      ctx.save();
      ctx.strokeStyle = `rgba(255, 190, 77, ${(0.28 + 0.36 * pulseC).toFixed(2)})`;
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, this.width - 4, this.height - 4);
      ctx.restore();
    }
    if (game.state === 'PLAYING' && (game.player?.tsarBombaCount || 0) > 0 && !game.tsarBomba) {
      const tPulse = 0.5 + 0.5 * Math.sin((typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.006);
      ctx.save();
      ctx.strokeStyle = `rgba(239, 68, 68, ${(0.12 + 0.16 * tPulse).toFixed(2)})`;
      ctx.lineWidth = 3;
      ctx.strokeRect(1.5, 1.5, this.width - 3, this.height - 3);
      ctx.restore();
    }
    // 2s Red-Edge Flash on Cadet Shield Expiry (M3)
    if (game.state === 'PLAYING' && (game.cadetDepletedFlashTimer || 0) > 0 && !rmFlash) {
      const cdFrac = Math.min(1, game.cadetDepletedFlashTimer / 0.45);
      const pulse = 0.55 + 0.45 * Math.sin((game.cadetDepletedFlashTimer || 0) * 14);
      ctx.save();
      ctx.strokeStyle = `rgba(255, 56, 92, ${(0.52 * cdFrac * pulse).toFixed(2)})`;
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, this.width - 6, this.height - 6);
      ctx.restore();
    }
    this._renderLowHealthVignette(ctx, game);
    this._renderOffscreenThreatChevrons(ctx, game);
    if (game.state === 'PLAYING' && (game.dashBulletTimeTimer || 0) > 0 && !rmFlash) {
      const btAlpha = Math.min(0.28, (game.dashBulletTimeTimer / 0.35) * 0.28);
      ctx.save();
      ctx.strokeStyle = `rgba(0, 229, 255, ${btAlpha.toFixed(2)})`;
      ctx.lineWidth = 5;
      ctx.strokeRect(2.5, 2.5, this.width - 5, this.height - 5);
      ctx.restore();
    }
    if (game.state === 'PLAYING' && (game.combo || 1) >= 8 && (game.comboTimer || 0) > 0) {
      const hiPulse = 0.65 + 0.35 * Math.sin((typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.01);
      const hiAlpha = Math.min(0.32, (0.14 + Math.min(8, game.combo - 7) * 0.02) * hiPulse);
      ctx.save();
      if (typeof ctx.createRadialGradient === 'function') {
        const hg = ctx.createRadialGradient(
          this.width * 0.5, this.height * 0.5, Math.min(this.width, this.height) * 0.38,
          this.width * 0.5, this.height * 0.5, Math.max(this.width, this.height) * 0.72
        );
        hg.addColorStop(0, 'rgba(0, 0, 0, 0)');
        hg.addColorStop(0.75, 'rgba(0, 0, 0, 0)');
        hg.addColorStop(1, '#ff3df2');
        ctx.globalAlpha = hiAlpha;
        ctx.fillStyle = hg;
        ctx.fillRect(0, 0, this.width, this.height);
      }
      ctx.restore();
    }
    if (game.comboEdgeGlow && game.comboEdgeGlow.timer > 0) {
      const cRatio = Math.max(0, Math.min(1, game.comboEdgeGlow.timer / (game.comboEdgeGlow.maxTimer || 0.42)));
      const cAlpha = cRatio * (game.comboEdgeGlow.intensity || 0.45) * 0.42;
      ctx.save();
      if (typeof ctx.createRadialGradient === 'function') {
        const cGrad = ctx.createRadialGradient(
          this.width * 0.5, this.height * 0.5, Math.min(this.width, this.height) * 0.36,
          this.width * 0.5, this.height * 0.5, Math.max(this.width, this.height) * 0.72
        );
        cGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
        cGrad.addColorStop(0.74, 'rgba(0, 0, 0, 0)');
        cGrad.addColorStop(1, game.comboEdgeGlow.color || '#38f2ff');
        ctx.globalAlpha = cAlpha;
        ctx.fillStyle = cGrad;
        ctx.fillRect(0, 0, this.width, this.height);
      } else {
        ctx.globalAlpha = cAlpha;
        ctx.strokeStyle = game.comboEdgeGlow.color || '#38f2ff';
        ctx.lineWidth = 6;
        ctx.strokeRect(3, 3, this.width - 6, this.height - 6);
      }
      ctx.restore();
    }
    if (game.state === 'PLAYING' && game.waveManager?.bannerTimer > 1.2) {
      const prog = Math.max(0, Math.min(1, 1 - (game.waveManager.bannerTimer - 1.2) / 2.3));
      const scanY = this.height * (0.12 + prog * 0.76);
      ctx.save();
      ctx.globalAlpha = 0.28 * Math.sin(prog * Math.PI);
      ctx.strokeStyle = game.waveManager.isBossWave ? '#ff385c' : '#38f2ff';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(0, scanY);
      ctx.lineTo(this.width, scanY);
      ctx.stroke();
      ctx.restore();
    }
    if (game.screenFlash && game.screenFlash.timer > 0 && !rmFlash) {
      const fRatio = Math.max(0, Math.min(1, game.screenFlash.timer / (game.screenFlash.maxTimer || 0.08)));
      ctx.save();
      ctx.globalAlpha = fRatio * (game.screenFlash.alpha || 0.25);
      ctx.fillStyle = game.screenFlash.color || '#00f0ff';
      ctx.fillRect(0, 0, this.width, this.height);
      ctx.restore();
    }
    if ((game.waveFlashAlpha || 0) > 0 && !rmFlash) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, game.waveFlashAlpha));
      if (game.waveFlashColor === 'white') {
        ctx.fillStyle = 'rgba(255, 255, 255, 1)';
      } else if (game.waveFlashColor === 'magenta') {
        ctx.fillStyle = 'rgba(255, 50, 200, 1)';
      } else {
        ctx.fillStyle = 'rgba(0, 240, 255, 1)';
      }
      ctx.fillRect(0, 0, this.width, this.height);
      ctx.restore();
    }

    // Low-HP Red Warning Radial Vignette (< 40% shield/hull)
    if (game.state === 'PLAYING' && game.player) {
      const hpRatio = (game.player.hp || 0) / Math.max(1, game.player.maxHp || 100);
      if (hpRatio < 0.40) {
        const intensity = Math.max(0.14, (0.40 - hpRatio) / 0.40);
        ctx.save();
        if (typeof ctx.createRadialGradient === 'function') {
          const vGrad = ctx.createRadialGradient(
            this.width / 2,
            this.height / 2,
            this.height * 0.25,
            this.width / 2,
            this.height / 2,
            this.height * 0.75
          );
          vGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
          vGrad.addColorStop(1, `rgba(180, 0, 30, ${(0.35 * intensity).toFixed(3)})`);
          ctx.fillStyle = vGrad;
          ctx.fillRect(0, 0, this.width, this.height);
        } else {
          ctx.strokeStyle = `rgba(180, 0, 30, ${(0.35 * intensity).toFixed(3)})`;
          ctx.lineWidth = 14;
          ctx.strokeRect(0, 0, this.width, this.height);
        }
        ctx.restore();
      }
    }

    // Short Directional Damage Chevron + Screen-Edge Directional Vignette Flash
    if (
      game.state === 'PLAYING' &&
      game.damageDirectionIndicator &&
      game.damageDirectionIndicator.timer > 0 &&
      game.player &&
      Storage.getScreenEdgeWarnings?.() !== false
    ) {
      const di = game.damageDirectionIndicator;
      const dAlpha = Math.max(0, Math.min(1, di.timer / (di.maxTimer || 0.52)));
      const dmgIsShield = Boolean(di.hadShield);
      const dmgHex = dmgIsShield ? '#38f2ff' : '#ff2d4a';
      const dmgRgb = dmgIsShield ? '56, 242, 255' : '255, 45, 74';
      if (typeof ctx.createRadialGradient === 'function') {
        const edgeX = this.width * 0.5 + Math.cos(di.angle) * this.width * 0.48;
        const edgeY = this.height * 0.5 + Math.sin(di.angle) * this.height * 0.48;
        const edgeR = Math.max(this.width, this.height) * 0.52;
        const dGrad = ctx.createRadialGradient(edgeX, edgeY, edgeR * 0.08, edgeX, edgeY, edgeR);
        dGrad.addColorStop(0, `rgba(${dmgRgb}, ${((dmgIsShield ? 0.24 : 0.34) * dAlpha).toFixed(3)})`);
        dGrad.addColorStop(1, `rgba(${dmgRgb}, 0)`);
        ctx.save();
        ctx.fillStyle = dGrad;
        ctx.fillRect(0, 0, this.width, this.height);
        ctx.restore();
      }
      ctx.save();
      ctx.translate(game.player.x, game.player.y);
      ctx.rotate(di.angle);
      ctx.globalAlpha = dAlpha * 0.94;
      ctx.strokeStyle = dmgHex;
      ctx.fillStyle = dmgHex;
      ctx.lineWidth = dmgIsShield ? 2.4 : 3.0;
      ctx.beginPath();
      ctx.arc(0, 0, 40, -0.45, 0.45);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(49, 0);
      ctx.lineTo(41, -5.5);
      ctx.lineTo(41, 5.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    if (game.ambushEdgeTelegraph && game.ambushEdgeTelegraph.timer > 0) {
      const ae = game.ambushEdgeTelegraph;
      const aeAlpha = Math.max(0, Math.min(1, ae.timer / (ae.maxTimer || 0.95)));
      const isLeft = ae.side === 'left';
      const ex = isLeft ? 8 : this.width - 8;
      ctx.save();
      ctx.globalAlpha = 0.35 + 0.65 * Math.abs(Math.sin((ae.timer || 0) * 14)) * aeAlpha;
      ctx.strokeStyle = '#ff385c';
      ctx.fillStyle = '#ff385c';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(ex, Math.max(66, ae.y - 44));
      ctx.lineTo(ex, Math.min(this.height - 90, ae.y + 44));
      ctx.stroke();
      ctx.font = `900 9px ${UI_FONTS.mono}`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = isLeft ? 'left' : 'right';
      ctx.fillText(isLeft ? '▶ FLANK AMBUSH' : 'FLANK AMBUSH ◀', isLeft ? 14 : this.width - 14, ae.y);
      ctx.restore();
    }
    if (game.pickupEdgeGlow && game.pickupEdgeGlow.timer > 0) {
      const glowRatio = Math.max(0, Math.min(1, game.pickupEdgeGlow.timer / (game.pickupEdgeGlow.maxTimer || 0.52)));
      ctx.save();
      if (typeof ctx.createRadialGradient === 'function') {
        const edgeGrad = ctx.createRadialGradient(
          this.width * 0.5,
          this.height * 0.5,
          Math.min(this.width, this.height) * 0.34,
          this.width * 0.5,
          this.height * 0.5,
          Math.max(this.width, this.height) * 0.72
        );
        edgeGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
        edgeGrad.addColorStop(0.75, 'rgba(0, 0, 0, 0)');
        edgeGrad.addColorStop(1, game.pickupEdgeGlow.color || '#38f2ff');
        ctx.globalAlpha = glowRatio * 0.36;
        ctx.fillStyle = edgeGrad;
        ctx.fillRect(0, 0, this.width, this.height);
      } else {
        ctx.globalAlpha = glowRatio * 0.36;
        ctx.strokeStyle = game.pickupEdgeGlow.color || '#38f2ff';
        ctx.lineWidth = 8;
        ctx.strokeRect(4, 4, this.width - 8, this.height - 8);
      }
      ctx.restore();
    }
    } catch (worldErr) {
      renderHadError = true;
      console.error('World render error:', worldErr);
      game?.notifyRenderIssue?.(worldErr);
      // Reset canvas state/clip stack so a mid-frame throw never clips future frames to blank
      try {
        ctx.reset?.();
      } catch (_) { }
      if (this.canvas && typeof ctx.reset !== 'function') {
        this.canvas.width = Math.max(1, Math.floor(this.width * (this.dpr || 1)));
      }
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#040917';
      ctx.fillRect(0, 0, this.width, this.height);
    } finally {
      try { ctx.restore(); } catch (_) { }
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }

    try {
      if (game.state === 'PLAYING' || game.state === 'PAUSED') {
        if (game.state === 'PLAYING') {
          this._renderCinematicLetterbox(ctx, game);
        }
        this._renderOffscreenThreats(ctx, game);
        if (game.state === 'PLAYING') {
          this._renderHudFlyers(ctx, game.hudFlyers);
          this._liveRenderFrame = true;
          try {
            this._renderHUD(ctx, game, fps);
          } finally {
            this._liveRenderFrame = false;
          }
          if (game.debugDirectorOverlay) {
            this._renderDebugDirectorOverlay(ctx, game);
          }
        }
      }
    } catch (hudErr) {
      renderHadError = true;
      console.error('HUD render error:', hudErr);
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    }

    const curOverlayKey = `${game.state}|${game.titleSubscreen || ''}|${game.pauseTab || ''}`;
    if (curOverlayKey !== this._overlayKey) {
      this._overlayKey = curOverlayKey;
      if (game.state !== 'PLAYING') {
        this._overlayFade = 0.22;
      } else {
        this._overlayFade = 1;
      }
    } else if ((this._overlayFade ?? 1) < 1) {
      this._overlayFade = Math.min(1, (this._overlayFade ?? 1) + 0.22);
    }

    if (game.state !== 'PLAYING') {
      ctx.save();
      const ovAlpha = this._overlayFade ?? 1;
      ctx.globalAlpha = ovAlpha;
      if (ovAlpha < 0.999 && !Storage.getReducedMotion?.()) {
        const easeOv = 1 - Math.pow(1 - ovAlpha, 3);
        const ovScale = 0.96 + 0.04 * easeOv;
        ctx.translate(this.width * 0.5, this.height * 0.5);
        ctx.scale(ovScale, ovScale);
        ctx.translate(-this.width * 0.5, -this.height * 0.5);
      }
      try {
        if (game.state === 'TITLE') {
          this._renderTitleOverlay(ctx, game);
        } else if (game.state === 'PAUSED') {
          this._renderPausedOverlay(ctx, game);
        } else if (game.state === 'GAME_OVER') {
          this._renderGameOverOverlay(ctx, game);
        }
      } catch (overlayErr) {
        renderHadError = true;
        console.error('Overlay render error:', overlayErr);
        game?.notifyRenderIssue?.(overlayErr);
        this._overlayFade = 1;
        ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        ctx.globalAlpha = 1;
        ctx.fillStyle = 'rgba(7, 14, 32, 0.92)';
        ctx.fillRect(0, 0, this.width, this.height);
        this._drawButton(ctx, 'start', Math.max(16, this.width * 0.5 - 95), this.height * 0.5 - 24, 190, 48, 'PLAY', UI_PALETTE.cyan, {
          variant: 'solid_cyan',
          fontSize: 14,
          radius: 10,
          hitPad: 16,
        });
      } finally {
        ctx.restore();
      }
    }

    if (game.state === 'PLAYING' && (game.resumeCountdownTimer || 0) > 0) {
      const rem = game.resumeCountdownTimer;
      const lbl = rem > 0.9 ? 'RESUMING · 2' : rem > 0.35 ? 'RESUMING · 1' : 'ENGAGE!';
      const col = rem > 0.35 ? '#38f2ff' : '#42ff9e';
      ctx.save();
      ctx.fillStyle = 'rgba(6, 12, 28, 0.86)';
      ctx.strokeStyle = col;
      ctx.lineWidth = 2;
      this._drawRoundedRect(ctx, this.width * 0.5 - 92, this.height * 0.42 - 20, 184, 40, 12);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = col;
      this._drawFittedText(ctx, lbl, this.width * 0.5, this.height * 0.42, 164, {
        weight: 900,
        maxSize: 16,
        fontType: 'display',
      });
      ctx.restore();
    }

    // Always render active Toast banner, Hover Tooltips & Tap Ripples on top (unless Showcase Update Modal holds focus)
    if (!(game.appUpdateModalOpen && game.appUpdateAvailable)) {
      this._renderToast(ctx, game);
    }
    this._renderTooltipOverlay(ctx);
    this._renderTapRipples(ctx);
    if (!renderHadError) {
      if (game) game._firstMenuFrameDrawn = true;
      game?.onRenderHealthy?.();
    }
    return !renderHadError;
  }

  _setTooltip(id, text) {
    if (!id || !text) return;
    if (!this._tooltips) this._tooltips = new Map();
    this._tooltips.set(id, text);
  }

  _renderTooltipOverlay(ctx) {
    if (!this.hoveredButtonId || !this._tooltips?.size) return;
    const tipText = this._tooltips.get(this.hoveredButtonId);
    const btn = this.buttons.find((b) => b.id === this.hoveredButtonId);
    if (!tipText || !btn) return;
    const tipW = Math.min(this.width - 24, 340);
    const tipH = 26;
    const cx = Math.max(12 + tipW / 2, Math.min(this.width - 12 - tipW / 2, btn.x + btn.w / 2));
    const tx = cx - tipW / 2;
    const placeBelow = btn.y < 76;
    const ty = placeBelow ? Math.min(this.height - tipH - 8, btn.y + btn.h + 8) : Math.max(8, btn.y - tipH - 8);
    ctx.save();
    ctx.fillStyle = 'rgba(6, 13, 30, 0.96)';
    ctx.strokeStyle = 'rgba(56, 242, 255, 0.65)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    this._drawRoundedRect(ctx, tx, ty, tipW, tipH, 7);
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#e0f2fe';
    this._drawFittedText(ctx, tipText, cx, ty + tipH / 2 + 0.5, tipW - 14, {
      weight: 600,
      maxSize: 9.2,
      fontType: 'body',
    });
    ctx.restore();
  }

  _renderTapRipples(ctx) {
    if (!this._tapRipples || this._tapRipples.length === 0) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    for (let i = this._tapRipples.length - 1; i >= 0; i--) {
      const rp = this._tapRipples[i];
      const frac = (now - rp.createdAt) / (rp.durationMs || 260);
      if (frac >= 1 || frac < 0) {
        this._tapRipples.splice(i, 1);
        continue;
      }
      const ease = 1 - Math.pow(1 - frac, 2);
      const r = 6 + ease * 24;
      ctx.save();
      ctx.globalAlpha = (1 - frac) * 0.68;
      ctx.strokeStyle = rp.color || '#38f2ff';
      ctx.lineWidth = Math.max(0.8, 2.2 * (1 - frac));
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  _renderCinematicLetterbox(ctx, game) {
    const isBossBeat = (game.bossArrivalTimer || 0) > 0 || (game.bossKillSeqTimer || 0) > 0;
    const isChronos = (game.lastStandTimer || 0) > 0;
    const isTsarCharge = Boolean(game.tsarBomba && game.tsarBomba.stage === 'charge');
    const targetFrac = isBossBeat || isChronos || isTsarCharge ? 1.0 : 0.0;
    this._letterboxFrac += (targetFrac - (this._letterboxFrac || 0)) * (targetFrac > this._letterboxFrac ? 0.18 : 0.12);
    if (this._letterboxFrac <= 0.02) return;

    const barH = Math.round(Math.min(24, Math.max(14, this.height * 0.028)) * this._letterboxFrac);
    const accent = isChronos ? 'rgba(168, 85, 247, 0.72)' : 'rgba(255, 56, 92, 0.75)';
    ctx.save();
    ctx.fillStyle = `rgba(3, 6, 16, ${(0.88 * this._letterboxFrac).toFixed(2)})`;
    ctx.fillRect(0, 0, this.width, barH);
    ctx.fillRect(0, this.height - barH, this.width, barH);
    ctx.fillStyle = accent;
    ctx.fillRect(0, barH - 1.5, this.width, 1.5);
    ctx.fillRect(0, this.height - barH, this.width, 1.5);
    ctx.restore();
  }

  _renderOffscreenThreats(ctx, game) {
    if (game.state !== 'PLAYING' || !game.player) return;
    const pad = 18;
    const threats = [...(game.enemies || []), ...(game.bossBombs || []).map((b) => ({ ...b, isBombThreat: true }))];
    if (game.boss && game.boss.hp > 0) threats.push(game.boss);

    for (let i = 0; i < threats.length; i++) {
      const t = threats[i];
      if (!t || (!t.isBombThreat && t.hp <= 0)) continue;
      // Only render chevrons for targets that are off-screen
      if (t.x >= 0 && t.x <= this.width && t.y >= 0 && t.y <= this.height) continue;

      const screenMidX = this.width / 2;
      const screenMidY = this.height / 2;
      const relX = t.x - screenMidX;
      const relY = t.y - screenMidY;

      const halfW = (this.width - pad * 2) / 2;
      const halfH = (this.height - pad * 2) / 2;

      const scaleX = halfW / Math.max(0.001, Math.abs(relX));
      const scaleY = halfH / Math.max(0.001, Math.abs(relY));
      const s = Math.min(scaleX, scaleY);

      const edgeX = screenMidX + relX * s;
      const edgeY = screenMidY + relY * s;
      const angle = Math.atan2(t.y - game.player.y, t.x - game.player.x);

      const isUrgent = Boolean(t.isBombThreat || t.isBoss || t.state === 'telegraph' || t.state === 'telegraph_dive' || t.state === 'charge' || t.preFireWarn);
      const col = t.isBombThreat ? '#ffbe4d' : isUrgent ? '#ff385c' : t.isElite ? '#facc15' : t.color || '#ff385c';

      ctx.save();
      ctx.translate(edgeX, edgeY);
      ctx.rotate(angle);
      ctx.globalCompositeOperation = 'lighter';

      const pulse = 0.7 + 0.3 * Math.sin(Date.now() * (isUrgent ? 0.02 : 0.012));
      const scale = isUrgent ? 1.35 : 1.0;
      ctx.strokeStyle = col;
      ctx.fillStyle = col;
      ctx.globalAlpha = pulse;
      ctx.lineWidth = isUrgent ? 2.2 : 1.8;

      ctx.beginPath();
      ctx.moveTo(8 * scale, 0);
      ctx.lineTo(-4 * scale, -6 * scale);
      ctx.lineTo(-1 * scale, 0);
      ctx.lineTo(-4 * scale, 6 * scale);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.restore();

      if (isUrgent) {
        ctx.save();
        ctx.fillStyle = '#fef08a';
        ctx.font = `900 9px ${UI_FONTS.mono}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('!', edgeX - Math.cos(angle) * 14, edgeY - Math.sin(angle) * 14);
        ctx.restore();
      }
    }
  }

  _renderEnvHazards(ctx, hazards) {
    if (!hazards || hazards.length === 0) return;
    const now = performance.now();
    const hcMode = Boolean(Storage.getHighContrastShots?.());
    for (const hz of hazards) {
      ctx.save();
      if (hz.kind === 'meteor' || hz.kind === 'crystal_meteor' || hz.kind === 'fuel_barrel' || hz.kind === 'cryo_barrel') {
        const isCrystal = hz.kind === 'crystal_meteor';
        const isBarrel = hz.kind === 'fuel_barrel';
        const isCryo = hz.kind === 'cryo_barrel';
        const isCanister = isBarrel || isCryo;
        if (hz.warnTimer > 0) {
          const pulse = 0.5 + 0.5 * Math.sin(now * 0.025);
          ctx.strokeStyle = isCryo
            ? `rgba(125, 249, 255, ${0.42 + 0.45 * pulse})`
            : isBarrel
              ? `rgba(249, 115, 22, ${0.42 + 0.45 * pulse})`
              : isCrystal
                ? `rgba(56, 242, 255, ${0.4 + 0.45 * pulse})`
                : hcMode
                  ? `rgba(250, 204, 21, ${0.45 + 0.45 * pulse})`
                  : `rgba(251, 146, 60, ${0.35 + 0.45 * pulse})`;
          ctx.lineWidth = isCrystal || isCanister ? 2.4 : 2;
          ctx.setLineDash([8, 6]);
          ctx.beginPath();
          ctx.moveTo(0, hz.y);
          ctx.lineTo(this.width, hz.y + (hz.vy / (hz.vx || 1)) * this.width * (hz.vx > 0 ? 1 : -1));
          ctx.stroke();
          ctx.setLineDash([]);
        } else if (isCanister) {
          ctx.translate(hz.x, hz.y);
          ctx.save();
          ctx.rotate(hz.angle || 0);
          ctx.fillStyle = isCryo ? '#083344' : '#7c2d12';
          ctx.strokeStyle = isCryo ? '#7df9ff' : '#fb923c';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          this._drawRoundedRect(ctx, -hz.radius * 0.72, -hz.radius * 0.92, hz.radius * 1.44, hz.radius * 1.84, 5);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = isCryo ? '#38f2ff' : '#fbbf24';
          ctx.fillRect(-hz.radius * 0.55, -3.5, hz.radius * 1.1, 7);
          ctx.restore();
          ctx.font = `900 8px ${UI_FONTS.mono}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = isCryo ? '#e0f2fe' : '#fef08a';
          ctx.fillText(isCryo ? 'CRYO' : 'FUEL', 0, -hz.radius - 9);
        } else {
          ctx.translate(hz.x, hz.y);
          ctx.save();
          ctx.rotate(hz.angle || 0);
          ctx.fillStyle = isCrystal ? '#0e7490' : '#7c2d12';
          ctx.strokeStyle = isCrystal ? (hcMode ? '#ffffff' : '#38f2ff') : (hcMode ? '#facc15' : '#fb923c');
          ctx.lineWidth = hcMode ? 2.6 : (isCrystal ? 2.2 : 2);
          const sides = isCrystal ? 6 : 7;
          ctx.beginPath();
          for (let k = 0; k < sides; k++) {
            const a = (k / sides) * Math.PI * 2;
            const rr = hz.radius * (isCrystal ? (k % 2 === 0 ? 1.05 : 0.86) : (k % 2 === 0 ? 1.0 : 0.78));
            const px = Math.cos(a) * rr;
            const py = Math.sin(a) * rr;
            if (k === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          if (hcMode && !isCrystal) {
            ctx.strokeStyle = '#facc15';
            ctx.lineWidth = 1.6;
            const cr = hz.radius * 0.42;
            ctx.beginPath();
            ctx.moveTo(-cr, -cr);
            ctx.lineTo(cr, cr);
            ctx.moveTo(cr, -cr);
            ctx.lineTo(-cr, cr);
            ctx.stroke();
          }
          if (isCrystal) {
            ctx.strokeStyle = '#e0f2fe';
            ctx.lineWidth = 1.1;
            ctx.beginPath();
            ctx.moveTo(-hz.radius * 0.45, -hz.radius * 0.2);
            ctx.lineTo(0, -hz.radius * 0.55);
            ctx.lineTo(hz.radius * 0.4, hz.radius * 0.15);
            ctx.lineTo(-hz.radius * 0.15, hz.radius * 0.45);
            ctx.closePath();
            ctx.stroke();
          }
          ctx.restore();
          if (isCrystal && hz.maxHp > 0 && hz.hp < hz.maxHp) {
            const bw = hz.radius * 1.9;
            const ratio = Math.max(0, Math.min(1, hz.hp / hz.maxHp));
            ctx.fillStyle = 'rgba(2, 6, 23, 0.85)';
            ctx.fillRect(-bw / 2, -hz.radius - 10, bw, 4);
            ctx.fillStyle = '#38f2ff';
            ctx.fillRect(-bw / 2, -hz.radius - 10, bw * ratio, 4);
          }
        }
      } else if (hz.kind === 'scan_beam') {
        const isWarn = hz.warnTimer > 0;
        const pulse = 0.5 + 0.5 * Math.sin(now * 0.03);
        ctx.fillStyle = isWarn
          ? `rgba(255, 56, 92, ${0.1 + 0.12 * pulse})`
          : 'rgba(255, 56, 92, 0.34)';
        if (hz.isHorizontal) {
          ctx.fillRect(0, hz.pos - hz.halfWidth, this.width, hz.halfWidth * 2);
          ctx.strokeStyle = isWarn ? 'rgba(255, 56, 92, 0.8)' : '#ffffff';
          ctx.lineWidth = isWarn ? 1.5 : 3;
          ctx.beginPath();
          ctx.moveTo(0, hz.pos);
          ctx.lineTo(this.width, hz.pos);
          ctx.stroke();
          if (!isWarn) {
            ctx.strokeStyle = 'rgba(251, 146, 60, 0.55)';
            ctx.lineWidth = 1;
            for (let lx = 20; lx < this.width; lx += 38) {
              ctx.beginPath();
              ctx.moveTo(lx, hz.pos - hz.halfWidth);
              ctx.lineTo(lx + 16, hz.pos + hz.halfWidth);
              ctx.stroke();
            }
          }
        } else {
          ctx.fillRect(hz.pos - hz.halfWidth, 0, hz.halfWidth * 2, this.height);
          ctx.strokeStyle = isWarn ? 'rgba(255, 56, 92, 0.8)' : '#ffffff';
          ctx.lineWidth = isWarn ? 1.5 : 3;
          ctx.beginPath();
          ctx.moveTo(hz.pos, 0);
          ctx.lineTo(hz.pos, this.height);
          ctx.stroke();
          if (!isWarn) {
            ctx.strokeStyle = 'rgba(251, 146, 60, 0.55)';
            ctx.lineWidth = 1;
            for (let ly = 20; ly < this.height; ly += 38) {
              ctx.beginPath();
              ctx.moveTo(hz.pos - hz.halfWidth, ly);
              ctx.lineTo(hz.pos + hz.halfWidth, ly + 16);
              ctx.stroke();
            }
          }
        }
      } else if (hz.kind === 'gravity_pulse') {
        const isWarn = hz.warnTimer > 0;
        const ringR = isWarn ? hz.radius * (0.4 + 0.6 * (1 - hz.warnTimer / (hz.maxWarn || 1.25))) : hz.radius;
        if (!isWarn && !hz.pullOut) {
          // Black Hole Singularity accretion halo & dark event horizon core
          const bhGrad = ctx.createRadialGradient(hz.x, hz.y, 4, hz.x, hz.y, ringR);
          bhGrad.addColorStop(0, 'rgba(3, 4, 10, 0.95)');
          bhGrad.addColorStop(0.22, 'rgba(88, 28, 135, 0.65)');
          bhGrad.addColorStop(0.55, 'rgba(168, 85, 247, 0.18)');
          bhGrad.addColorStop(1, 'rgba(168, 85, 247, 0)');
          ctx.fillStyle = bhGrad;
          ctx.beginPath();
          ctx.arc(hz.x, hz.y, ringR, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#03040a';
          ctx.strokeStyle = '#c084fc';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(hz.x, hz.y, 16, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        ctx.strokeStyle = isWarn ? 'rgba(168, 85, 247, 0.55)' : 'rgba(192, 132, 252, 0.85)';
        ctx.lineWidth = isWarn ? 1.5 : 2.2;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.arc(hz.x, hz.y, ringR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
    }
  }

  _renderExtractPortal(ctx, portal) {
    if (!portal) return;
    const isOvercharge = portal.kind === 'overcharge';
    const hcMode = Boolean(Storage.getHighContrastShots?.());
    const outerCol = isOvercharge ? (hcMode ? '#fbbf24' : '#ff385c') : '#7df9ff';
    const midCol = isOvercharge ? '#f97316' : '#a855f7';
    const innerRingCol = isOvercharge ? '#fde047' : '#e879f9';
    const fadeCol = isOvercharge ? 'rgba(255, 56, 92, 0)' : 'rgba(168, 85, 247, 0)';
    const now = (typeof performance !== 'undefined' ? performance.now() : Date.now()) * (isOvercharge ? -0.005 : 0.004);
    ctx.save();
    ctx.translate(portal.x, portal.y);
    const pGrad = ctx.createRadialGradient(0, 0, 4, 0, 0, portal.radius * 1.25);
    pGrad.addColorStop(0, '#ffffff');
    pGrad.addColorStop(0.35, outerCol);
    pGrad.addColorStop(0.7, midCol);
    pGrad.addColorStop(1, fadeCol);
    ctx.fillStyle = pGrad;
    ctx.beginPath();
    ctx.arc(0, 0, portal.radius * 1.25, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(now);
    ctx.strokeStyle = outerCol;
    ctx.lineWidth = 2.6;
    ctx.setLineDash([12, 6]);
    ctx.beginPath();
    ctx.arc(0, 0, portal.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.rotate(-now * 1.7);
    ctx.strokeStyle = innerRingCol;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    if (isOvercharge && hcMode) {
      const dr = portal.radius * 0.72;
      ctx.moveTo(0, -dr);
      ctx.lineTo(dr, 0);
      ctx.lineTo(0, dr);
      ctx.lineTo(-dr, 0);
      ctx.closePath();
    } else {
      ctx.arc(0, 0, portal.radius * 0.72, 0, Math.PI * 2);
    }
    ctx.stroke();

    ctx.rotate(now * 0.7);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 9.5px "JetBrains Mono", Consolas, monospace';
    ctx.fillStyle = isOvercharge ? '#fca5a5' : '#fef08a';
    const label = isOvercharge
      ? `RIFT +ATOM +80⬡ (${portal.timer.toFixed(1)}s)`
      : `WARP +150 (${portal.timer.toFixed(1)}s)`;
    ctx.fillText(label, 0, -portal.radius - 11);
    ctx.restore();
  }

  /**
   * Renders unique vector silhouette overlays and a 0.65s wind-up telegraph ring
   * tailored to each of the 50 catalog bosses.
   */
  _renderCatalog50BossCrest(ctx, boss) {
    const cfg = boss.bossConfig;
    if (!cfg) return;
    const powers = Array.isArray(cfg.powers) ? cfg.powers : [];
    const col = cfg.color || boss.accentColor || '#38f2ff';
    const r = (boss.radius || 42) + 12;
    const age = boss.age || 0;

    ctx.save();
    ctx.translate(boss.x, boss.y);

    // Pre-fire 0.65s charge-up telegraph warning ring before next catalog power burst
    if (!boss.entering && (boss._catalogPowerTimer ?? 99) < 0.65 && (boss._catalogPowerTimer ?? 99) > 0) {
      const chargeProg = 1 - (boss._catalogPowerTimer / 0.65);
      ctx.strokeStyle = '#ffbe4d';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, r + 6 - chargeProg * 8, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * chargeProg);
      ctx.stroke();
    }

    ctx.strokeStyle = _hexToRgba(col, 0.62);
    ctx.fillStyle = _hexToRgba(col, 0.22);
    ctx.lineWidth = 1.6;

    if (powers.some((p) => p.includes('Ring') || p.includes('ring') || p.includes('Pulse'))) {
      // Saturn-style dual tilted orbital rings
      ctx.save();
      ctx.rotate(Math.sin(age * 0.8) * 0.28);
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.45, r * 0.42, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else if (powers.some((p) => p.includes('pull') || p.includes('Gravity') || p.includes('accretion'))) {
      // Singularity event-horizon shadow + swirling dashes
      ctx.fillStyle = 'rgba(2, 4, 14, 0.52)';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.rotate(-age * 1.4);
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.25, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    } else if (powers.some((p) => p.includes('Crystal') || p.includes('Prism') || p.includes('splitting') || p.includes('rainbow'))) {
      // Prismatic crystalline diamond crown
      const facets = 6;
      for (let i = 0; i < facets; i++) {
        const a = age * 0.45 + (i * Math.PI * 2) / facets;
        const px = Math.cos(a) * (r * 1.15);
        const py = Math.sin(a) * (r * 1.15);
        ctx.beginPath();
        ctx.moveTo(px, py - 6);
        ctx.lineTo(px + 5, py);
        ctx.lineTo(px, py + 6);
        ctx.lineTo(px - 5, py);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    } else if (powers.some((p) => p.includes('Rock') || p.includes('Escort') || p.includes('minion') || p.includes('Head'))) {
      // Orbiting satellite pods / hydra nodes
      const count = (cfg.tier || 1) >= 3 ? 4 : 3;
      for (let i = 0; i < count; i++) {
        const a = age * 1.1 + (i * Math.PI * 2) / count;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * r * 1.22, Math.sin(a) * r * 1.22, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    } else if ((cfg.tier || 1) >= 5) {
      // Crown spires for Galaxy Sovereign / The Final Signal
      for (let s = -1; s <= 1; s++) {
        const sx = s * 18;
        ctx.beginPath();
        ctx.moveTo(sx - 6, -r * 0.72);
        ctx.lineTo(sx, -r * 1.12 - (s === 0 ? 8 : 0));
        ctx.lineTo(sx + 6, -r * 0.72);
        ctx.stroke();
      }
    } else {
      // Sharp geometric vanguard fins
      ctx.beginPath();
      ctx.moveTo(-r * 1.25, -4);
      ctx.lineTo(-r * 0.85, -18);
      ctx.moveTo(r * 1.25, -4);
      ctx.lineTo(r * 0.85, -18);
      ctx.stroke();
    }

    ctx.restore();
  }

  /**
   * Renders directional edge warning chevrons for off-screen enemies or locking snipers.
   */
  _renderOffscreenThreatChevrons(ctx, game) {
    if (game.state !== 'PLAYING' || !Array.isArray(game.enemies) || game.enemies.length === 0) return;
    const w = this.width;
    const h = this.height;
    const pad = 16;
    const nowSec = (typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.001;
    const pulse = 0.55 + 0.45 * Math.sin(nowSec * 12);

    ctx.save();
    let drawn = 0;
    for (const e of game.enemies) {
      if (!e || e.dead) continue;
      const isOffscreen = e.x < 4 || e.x > w - 4 || e.y < -12 || e.y > h - 4;
      const isChargingSniper = (e.type === 'sniper' || e.type === 'rail') && (e.aimTimer || 0) > 0;
      if (!isOffscreen && !isChargingSniper) continue;
      if (drawn >= 6) break;

      const ex = Math.max(pad, Math.min(w - pad, e.x));
      const ey = Math.max(pad + 26, Math.min(h - pad - 24, e.y));
      const ang = Math.atan2(e.y - h * 0.5, e.x - w * 0.5);
      const col = isChargingSniper ? '#ff385c' : e.isElite ? '#ffbe4d' : '#fb7185';

      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(ang);
      ctx.globalAlpha = 0.72 + 0.25 * pulse;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(8, 0);
      ctx.lineTo(-4, -5);
      ctx.lineTo(-2, 0);
      ctx.lineTo(-4, 5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      drawn++;
    }
    ctx.restore();
  }

  _renderLowHealthVignette(ctx, game) {
    if (game.state !== 'PLAYING') {
      this._lowHpVignetteAlpha = 0;
      return;
    }
    const player = game.player;
    const hpRatio = player ? player.hp / (player.maxHp || 100) : 1;
    const isLow = Boolean(player && player.hp > 0 && hpRatio < 0.40);
    const isDanger = isLow && hpRatio <= 0.25;
    const isCritical = isLow && hpRatio <= 0.10;
    const reducedMotion = Boolean(Storage.getReducedMotion?.());
    let targetAlpha = 0;
    if (isLow) {
      const pulseSpeed = isCritical ? 0.011 : isDanger ? 0.008 : 0.006;
      const pulse = reducedMotion ? 0.5 : (0.45 + 0.55 * Math.sin(performance.now() * pulseSpeed));
      const base = isCritical ? 0.24 : isDanger ? 0.16 : 0.08;
      targetAlpha = base * (0.72 + 0.28 * pulse);
      if (game.damageDirectionIndicator && game.damageDirectionIndicator.timer > 0) {
        targetAlpha *= 0.45;
      }
    }
    const prevAlpha = this._lowHpVignetteAlpha || 0;
    const rate = targetAlpha > prevAlpha ? 0.25 : 0.08;
    const curAlpha = prevAlpha + (targetAlpha - prevAlpha) * rate;
    this._lowHpVignetteAlpha = curAlpha < 0.004 && targetAlpha === 0 ? 0 : curAlpha;
    if (this._lowHpVignetteAlpha <= 0.004) return;

    ctx.save();
    const cx = this.width / 2;
    const cy = this.height / 2;
    const dangerRatio = Math.max(0, Math.min(1, (0.25 - hpRatio) / 0.25));
    const innerR = Math.min(this.width, this.height) * (0.40 - dangerRatio * 0.10);
    const outerR = Math.hypot(cx, cy);

    const grad = ctx.createRadialGradient(cx, cy, innerR, cx, cy, outerR);
    grad.addColorStop(0, 'rgba(220, 20, 40, 0)');
    grad.addColorStop(0.55, `rgba(220, 20, 40, ${(this._lowHpVignetteAlpha * 0.45).toFixed(3)})`);
    grad.addColorStop(1, `rgba(235, 10, 30, ${this._lowHpVignetteAlpha.toFixed(3)})`);

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.width, this.height);

    if (isCritical && !reducedMotion) {
      ctx.textAlign = 'center';
      ctx.font = `900 11.5px ${UI_FONTS.display}`;
      ctx.fillStyle = '#ff2b4c';
      const warnY = game.boss ? Math.max(this.height * 0.22, 146) : Math.max(this.height * 0.14, 92);
      ctx.fillText('⚠ CRITICAL SHIELD INTEGRITY ⚠', cx, warnY);
    }
    ctx.restore();
  }

  /**
   * Computes visual sprite size for the hero interceptor (~30% larger presence with platform balance)
   * completely independent of collision hitboxes (player.radius / player.hitboxRadius).
   */
  _getHeroVisualSpan(shipIdentityId = 'interceptor') {
    const baseSpan = shipIdentityId === 'tank' ? 68 : shipIdentityId === 'phantom' ? 58 : 62;
    const visualScale = 1.38;
    const w = Math.max(320, this.width || 1280);
    const h = Math.max(240, this.height || 720);
    const isPortraitMobile = w < 560 && h > w;
    const isLandscapeMobile = w >= 560 && h <= 520;
    const scaled = baseSpan * visualScale;
    if (isPortraitMobile) {
      return Math.round(Math.max(66, Math.min(92, w * 0.198 * (baseSpan / 62))));
    }
    if (isLandscapeMobile) {
      return Math.round(Math.max(scaled, Math.min(102, w * 0.115 * (baseSpan / 62))));
    }
    return Math.round(Math.max(scaled, Math.min(106, w * 0.088 * (baseSpan / 62))));
  }

  _renderPlayer(ctx, player, isDemo, trailId = 'ion_cyan', shipIdentityId = 'interceptor', game = null) {
    const heroSpriteSpan = this._getHeroVisualSpan(shipIdentityId);
    const shipScaleRatio = heroSpriteSpan / 62;
    if (!isDemo) {
      ctx.save();
      const ringRadius = Math.max(26, Math.round(heroSpriteSpan * 0.41));
      const ready = player.dashReadyRatio;

      // 1. Diegetic Under-Ship Dash Readiness Ring (shown cleanly when recharging or dashing/focused)
      if (ready < 1 || player.dashTimer > 0 || player.isFocused) {
        ctx.lineWidth = 1.8;
        ctx.strokeStyle = 'rgba(56, 242, 255, 0.14)';
        ctx.beginPath();
        ctx.arc(player.x, player.y, ringRadius, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = ready >= 1 ? '#42ff9e' : '#38f2ff';
        ctx.globalAlpha = ready >= 1 ? 0.55 : 0.85;
        ctx.beginPath();
        ctx.arc(
          player.x,
          player.y,
          ringRadius,
          -Math.PI / 2,
          -Math.PI / 2 + Math.PI * 2 * ready
        );
        ctx.stroke();
      }

      // Clutch Adrenaline Ring (<= 30% HP: +50% Score & +25% Scrap aura)
      if (player.isClutchActive && player.hp > 0) {
        const clutchNow = typeof performance !== 'undefined' ? performance.now() : Date.now();
        const pulse = 0.5 + 0.5 * Math.sin(clutchNow * 0.014);
        ctx.save();
        ctx.strokeStyle = `rgba(255, 56, 92, ${(0.38 + 0.42 * pulse).toFixed(2)})`;
        ctx.lineWidth = 2.4;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.arc(player.x, player.y, Math.round(heroSpriteSpan * 0.54) + pulse * 4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.font = `900 7.5px ${UI_FONTS.mono}`;
        ctx.textAlign = 'center';
        ctx.fillStyle = '#fda4af';
        ctx.fillText('⚡ CLUTCH +50%', player.x, player.y + Math.round(heroSpriteSpan * 0.62) + 8);
        ctx.restore();
      }

      // Readable Phase Dash Invulnerability Window Halo + Trailing Ghost Silhouettes
      if (player.dashTimer > 0 || (player.dashGraceTimer || 0) > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const dashR = Math.round(heroSpriteSpan * 0.50);
        const speedMag = Math.hypot(player.vx || 0, player.vy || 0);
        if (speedMag > 40) {
          const nx = (player.vx || 0) / speedMag;
          const ny = (player.vy || 0) / speedMag;
          for (let g = 1; g <= 3; g++) {
            const gx = player.x - nx * g * 13;
            const gy = player.y - ny * g * 13;
            ctx.strokeStyle = `rgba(0, 229, 255, ${(0.52 - g * 0.13).toFixed(2)})`;
            ctx.lineWidth = 2.2 - g * 0.35;
            ctx.beginPath();
            ctx.arc(gx, gy, Math.max(10, dashR - g * 4), 0, Math.PI * 2);
            ctx.stroke();
          }
        }
        ctx.fillStyle = 'rgba(0, 229, 255, 0.12)';
        ctx.beginPath();
        ctx.arc(player.x, player.y, dashR, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(125, 249, 255, 0.92)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(player.x, player.y, dashR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(player.x, player.y, dashR + 4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.font = `800 8px ${UI_FONTS.mono}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#e0fbff';
        ctx.fillText('PHASE INVULN', player.x, player.y + dashR + 11);
        ctx.restore();
      } else if ((player.invulnTimer || 0) > 0 && !(player.atomShieldActive || player.atomShieldTimer > 0)) {
        const invAlpha = 0.25 + 0.35 * ((Math.sin(Date.now() * 0.018) + 1) * 0.5);
        const invR = Math.round(heroSpriteSpan * 0.46);
        ctx.save();
        ctx.strokeStyle = `rgba(66, 255, 158, ${invAlpha.toFixed(2)})`;
        ctx.lineWidth = 1.8;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.arc(player.x, player.y, invR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      // 2. Low-HP Hull Alert Halo & Edge Crack Damage Silhouettes (keeps crisp arrow core)
      const hpRatio = Math.max(0, Math.min(1, player.hp / (player.maxHp || 100)));
      if (hpRatio <= 0.45) {
        ctx.save();
        const crackAlpha = hpRatio <= 0.25 ? 0.85 : 0.55;
        ctx.strokeStyle = `rgba(255, 59, 92, ${crackAlpha})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(player.x - 10, player.y + 4);
        ctx.lineTo(player.x - 3, player.y - 2);
        ctx.lineTo(player.x + 2, player.y + 5);
        ctx.moveTo(player.x + 9, player.y + 3);
        ctx.lineTo(player.x + 3, player.y - 4);
        ctx.stroke();
        ctx.restore();
      }
      if (hpRatio <= 0.30) {
        const pulseAlpha = 0.28 + 0.52 * ((Math.sin(Date.now() * 0.014) + 1) * 0.5);
        const lowHpR = Math.round(heroSpriteSpan * 0.49);
        ctx.strokeStyle = `rgba(255, 56, 92, ${pulseAlpha.toFixed(2)})`;
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.arc(player.x, player.y, lowHpR, Math.PI * 0.72, Math.PI * 1.28);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(player.x, player.y, lowHpR, -Math.PI * 0.28, Math.PI * 0.28);
        ctx.stroke();
      }

      // 2a. Diegetic Peripheral Arcs: Right-side Weapon Heat & Left-side Dash Charge Pips
      const heatVal = Math.max(0, Math.min(100, player.weaponHeat || 0));
      if (heatVal >= 45 || player.isOverheated) {
        const heatR = Math.round(heroSpriteSpan * 0.54);
        const heatFrac = player.isOverheated ? 1 : heatVal / 100;
        const heatSpan = Math.PI * 0.52;
        const heatStart = -heatSpan * 0.5;
        ctx.save();
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.arc(player.x, player.y, heatR, heatStart, heatStart + heatSpan);
        ctx.stroke();
        ctx.strokeStyle = player.isOverheated ? '#ff385c' : heatVal >= 78 ? '#fb7185' : '#fbbf24';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(player.x, player.y, heatR, heatStart, heatStart + heatSpan * heatFrac);
        ctx.stroke();
        ctx.restore();
      }
      const dMaxP = Math.max(1, player.dashMaxCharges || 3);
      const dCurP = Math.max(0, Math.min(dMaxP, player.dashCharges ?? dMaxP));
      if (dCurP < dMaxP && player.dashTimer <= 0) {
        const pipR = Math.round(heroSpriteSpan * 0.54);
        const totalSpan = Math.PI * 0.48;
        const segStep = totalSpan / dMaxP;
        const segStartBase = Math.PI - totalSpan * 0.5;
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineWidth = 2.2;
        for (let dp = 0; dp < dMaxP; dp++) {
          const s0 = segStartBase + dp * segStep + 0.04;
          const s1 = segStartBase + (dp + 1) * segStep - 0.04;
          ctx.strokeStyle = dp < dCurP ? 'rgba(56, 242, 255, 0.85)' : 'rgba(148, 163, 184, 0.25)';
          ctx.beginPath();
          ctx.arc(player.x, player.y, pipR, s0, s1);
          ctx.stroke();
        }
        ctx.restore();
      }

      // 2b. Dense-Bullet-Cloud Player Silhouette & Exact Hitbox Indicator
      if (game?.projectiles?.active) {
        let nearThreat = 0;
        const activeProjs = game.projectiles.active;
        for (let pi = 0; pi < activeProjs.length; pi++) {
          const pr = activeProjs[pi];
          if (!pr.isPlayer && pr.life > 0) {
            const dx = pr.x - player.x;
            const dy = pr.y - player.y;
            if (dx * dx + dy * dy <= 135 * 135) {
              nearThreat++;
              if (nearThreat >= 4) break;
            }
          }
        }
        if (nearThreat >= 4) {
          ctx.save();
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
          ctx.lineWidth = 2.0;
          ctx.beginPath();
          ctx.arc(player.x, player.y, (player.radius || 11) + 5, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(player.x, player.y, 2.6, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      // 3. Magnet Active Attraction Field Aura
      if ((player.magnetBoostTimer || 0) > 0) {
        const tMag = Date.now() * 0.003;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = 'rgba(192, 132, 252, 0.42)';
        ctx.lineWidth = 1.4;
        ctx.setLineDash([5, 7]);
        ctx.beginPath();
        ctx.arc(player.x, player.y, 40 + Math.sin(tMag * 2) * 2.5, tMag, tMag + Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      // 3b. ATOM Launch Charge (0.00 - 0.38s): Cyan-gold glow + 1 expanding ring (easeInOutSine)
      if (game && (game.atomChargeTimer || 0) > 0) {
        const chProg = 1 - Math.min(1, game.atomChargeTimer / 0.38);
        const eased = -(Math.cos(Math.PI * chProg) - 1) / 2; // easeInOutSine
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        if (typeof ctx.createRadialGradient === 'function') {
          const glow = ctx.createRadialGradient(player.x, player.y, 4, player.x, player.y, 44);
          glow.addColorStop(0, `rgba(255, 255, 255, ${(0.55 * eased).toFixed(2)})`);
          glow.addColorStop(0.45, `rgba(0, 229, 255, ${(0.65 * eased).toFixed(2)})`);
          glow.addColorStop(1, 'rgba(0, 229, 255, 0)');
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(player.x, player.y, 44, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.strokeStyle = '#00E5FF';
        ctx.globalAlpha = Math.max(0.15, 1 - eased * 0.65);
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.arc(player.x, player.y, 18 + eased * 48, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      // 3c. TSAR Charge (0.00 - 0.35s): Strong crimson glow (#FF2A00) + 2 rings (easeInCubic)
      if (game && game.tsarBomba && game.tsarBomba.stage === 'release') {
        const tb = game.tsarBomba;
        const chProg = Math.min(1, (tb.stageAge || 0) / Math.max(0.1, tb.releaseDuration || 0.35));
        const eased = chProg * chProg * chProg; // easeInCubic
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        if (typeof ctx.createRadialGradient === 'function') {
          const glow = ctx.createRadialGradient(player.x, player.y, 6, player.x, player.y, 64);
          glow.addColorStop(0, `rgba(255, 210, 170, ${(0.55 * Math.min(1, chProg * 1.4)).toFixed(2)})`);
          glow.addColorStop(0.45, `rgba(255, 42, 0, ${(0.78 * Math.min(1, 0.3 + eased)).toFixed(2)})`);
          glow.addColorStop(1, 'rgba(139, 0, 0, 0)');
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(player.x, player.y, 64, 0, Math.PI * 2);
          ctx.fill();
        }
        for (let rIdx = 0; rIdx < 2; rIdx++) {
          const ringR = rIdx === 0 ? 58 - eased * 32 : 24 + eased * 54;
          ctx.strokeStyle = rIdx === 0 ? '#FF2A00' : '#ff8c1a';
          ctx.globalAlpha = 0.35 + 0.65 * Math.min(1, chProg * 1.3);
          ctx.lineWidth = rIdx === 0 ? 4.0 : 2.6;
          ctx.beginPath();
          ctx.arc(player.x, player.y, Math.max(8, ringR), 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }
      if (game && (game.waveChoiceAbsorb?.timer || 0) > 0) {
        const ab = game.waveChoiceAbsorb;
        const ap = Math.max(0, Math.min(1, ab.timer / Math.max(0.1, ab.maxTimer || 0.45)));
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = ab.color || '#38f2ff';
        ctx.globalAlpha = ap * 0.9;
        ctx.lineWidth = 3.2 * ap + 1;
        ctx.beginPath();
        ctx.arc(player.x, player.y, 16 + ap * 72, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      if (game && (game.weaponSwitchFlashTimer || 0) > 0) {
        const wf = 1 - Math.min(1, game.weaponSwitchFlashTimer / 0.36);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = game.weaponSwitchColor || '#38f2ff';
        ctx.globalAlpha = (1 - wf) * 0.85;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(player.x, player.y, 20 + wf * 34, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // 4. Always-Visible Subtle Precision Core Hitbox Dot (expands in Focus mode)
      if (player.isFocused) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(player.x, player.y, player.hitboxRadius || 5.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#38f2ff';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(player.x, player.y, (player.hitboxRadius || 5.5) + 3.5, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(224, 242, 254, 0.62)';
        ctx.beginPath();
        ctx.arc(player.x, player.y, 2.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(56, 242, 255, 0.32)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(player.x, player.y, 4.6, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 5. Electric Screen Edge Ripple
      if (player.isAtEdge) {
        ctx.strokeStyle = 'rgba(56, 242, 255, 0.55)';
        ctx.lineWidth = 1.8;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(player.x, player.y, 22, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      ctx.restore();
    }

    // Holographic laser targeting sight when aiming independently
    if (player.isAiming && !isDemo) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const sightLen = 220;
      const sx = player.x + Math.cos(player.angle) * 18;
      const sy = player.y + Math.sin(player.angle) * 18;
      const ex = player.x + Math.cos(player.angle) * sightLen;
      const ey = player.y + Math.sin(player.angle) * sightLen;
      const grad = ctx.createLinearGradient(sx, sy, ex, ey);
      grad.addColorStop(0, 'rgba(56, 242, 255, 0.45)');
      grad.addColorStop(0.65, 'rgba(255, 61, 242, 0.28)');
      grad.addColorStop(1, 'rgba(255, 61, 242, 0)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([5, 6]);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      ctx.restore();
    }

    // Blink during post-hit i-frames
    if (
      player.invulnTimer > 0 &&
      player.dashTimer <= 0 &&
      Math.floor(player.invulnTimer * 22) % 2 === 0
    ) {
      return;
    }

    ctx.save();
    ctx.translate(player.x, player.y);
    const lateralTilt = Math.max(-0.24, Math.min(0.24, (player.bankAngle || 0) * 0.45 + ((player.vx || 0) / 520) * 0.10));
    ctx.rotate(player.angle + lateralTilt * 0.45);
    if (player.bankAngle && typeof ctx.transform === 'function') {
      ctx.transform(1, 0, Math.sin(player.bankAngle) * 0.36, 1, 0, 0);
      ctx.scale(1, 1 - Math.min(0.18, Math.abs(player.bankAngle) * 0.32));
    }

    // Dynamic Astra-X7 Dual Separated Rear Plasma Thrusters & Outer Wingtip Trails
    const nowSec = (typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.001;
    const hasMove = Boolean(player.isMoving);
    const relAngle = hasMove ? (player.moveAngle - player.angle) : 0;
    const forwardFactor = hasMove ? Math.cos(relAngle) : 0;
    const lateralFactor = hasMove ? Math.sin(relAngle) : 0;
    const wingWidthScale = 1.14;
    const shipTier = isDemo
      ? 3
      : Math.max(
          1,
          Math.min(
            5,
            1 + Math.max(
              player.spreadTier || 0,
              Math.floor(((player.spreadTier || 0) + (player.overdriveTier || 0)) * 0.5)
            )
          )
        );

    if (player.dashTimer > 0 || forwardFactor > -0.25 || !hasMove) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const flameWave = 0.88 + 0.16 * Math.sin(nowSec * 34);
      const plumeIntensity = (player.dashTimer > 0 ? 1.95 : Math.max(0.92, (hasMove ? Math.max(0.92, forwardFactor) : 0.92) * (player.thrustIntensity || 1))) * flameWave;
      const innerLen = (21 + plumeIntensity * 27 + Math.random() * 5) * shipScaleRatio;
      const outerLen = (13 + plumeIntensity * 16 + Math.random() * 4) * shipScaleRatio;
      const isDash = player.dashTimer > 0;

      // Primary separated twin rear turbine exhausts (y = ±9.1 * wingScale) + secondary outer fin ion vents
      const nozzles = [
        { x: -20.2 * shipScaleRatio, y: -9.1 * shipScaleRatio * wingWidthScale, len: innerLen, halfW: 3.6 * shipScaleRatio },
        { x: -20.2 * shipScaleRatio, y: 9.1 * shipScaleRatio * wingWidthScale, len: innerLen, halfW: 3.6 * shipScaleRatio },
        { x: -18.5 * shipScaleRatio, y: -16.8 * shipScaleRatio * wingWidthScale, len: outerLen, halfW: 2.1 * shipScaleRatio },
        { x: -18.5 * shipScaleRatio, y: 16.8 * shipScaleRatio * wingWidthScale, len: outerLen, halfW: 2.1 * shipScaleRatio },
      ];
      for (const n of nozzles) {
        const grad = ctx.createLinearGradient(n.x, n.y, n.x - n.len, n.y);
        const isAsc = Boolean(player.ascensionUnlocked);
        const isBlade = Boolean(player.phaseBladeActive && isDash);
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(0.24, isBlade ? '#ffd700' : isAsc ? '#ffd700' : isDash ? '#7dd3fc' : '#00bfff');
        grad.addColorStop(0.64, isBlade ? '#ff3df2' : isAsc ? '#ff3df2' : isDash ? '#0ea5e9' : '#2563eb');
        grad.addColorStop(1, 'rgba(0, 191, 255, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(n.x, n.y - n.halfW);
        ctx.lineTo(n.x - n.len, n.y);
        ctx.lineTo(n.x, n.y + n.halfW);
        ctx.closePath();
        ctx.fill();

        // White-cyan ionized exhaust throat & animated shock diamond
        ctx.fillStyle = isDash ? 'rgba(224, 248, 255, 0.98)' : 'rgba(240, 252, 255, 0.96)';
        ctx.beginPath();
        ctx.ellipse(n.x - 2.0 * shipScaleRatio, n.y, 4.0 * shipScaleRatio, n.halfW * 0.7, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      if (player.ascensionUnlocked) {
        ctx.strokeStyle = 'rgba(255, 215, 0, 0.55)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, 28, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (player.overchargeMode && (player.overchargeChargeTimer || 0) > 0.25) {
        const ch = Math.min(1, player.overchargeChargeTimer / 2.0);
        ctx.fillStyle = `rgba(255, 215, 0, ${(0.35 + 0.55 * ch).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(19, 0, 2.5 + ch * 4.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Twin outer kinetic speed ribbons styled by active Cosmetic Ship Trail (or electric blue Phase Dash trail)
      const trailDef = (Storage.SHIP_TRAILS || []).find((t) => t.id === trailId) || {
        color: 'rgba(56, 242, 255, 0.85)',
        mid: 'rgba(37, 99, 235, 0.52)',
        tip: 'rgba(56, 189, 248, 0.22)',
      };
      if (plumeIntensity > 0.35 || isDash || (player.speedBoostTimer || 0) > 0) {
        const speedMult = (player.speedBoostTimer || 0) > 0 ? 1.35 : 1.0;
        const ribbonLen = (isDash ? 38 : 22) * Math.min(1.6, plumeIntensity) * speedMult;
        const comboCol = !isDash && player.comboTrailColor ? player.comboTrailColor : null;
        for (const side of [-1, 1]) {
          const ry = side * 9.1 * shipScaleRatio * wingWidthScale;
          const rGrad = ctx.createLinearGradient(-20 * shipScaleRatio, ry, -20 * shipScaleRatio - ribbonLen, ry);
          rGrad.addColorStop(0, isDash ? '#38f2ff' : (comboCol || trailDef.color));
          rGrad.addColorStop(0.5, isDash ? '#0284c7' : (comboCol ? _hexToRgba(comboCol, 0.56) : trailDef.mid));
          rGrad.addColorStop(0.85, isDash ? 'rgba(14, 165, 233, 0.25)' : (comboCol ? _hexToRgba(comboCol, 0.22) : trailDef.tip));
          rGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.strokeStyle = rGrad;
          ctx.lineWidth = isDash ? 3.5 : ((player.speedBoostTimer || 0) > 0 || comboCol ? 2.8 : 2.1);
          ctx.beginPath();
          ctx.moveTo(-20 * shipScaleRatio, ry);
          ctx.lineTo(-20 * shipScaleRatio - ribbonLen, ry + side * (isDash ? 1.8 : 0.9));
          ctx.stroke();
        }
      }

      // Dynamic banking Astra-X7 swept wingtip ion contrails (tinted on high combo tiers x3/x5/x8)
      if (plumeIntensity > 0.45 || isDash) {
        const bankCurl = (player.bankAngle || 0) * 16;
        const wcCol = player.comboTrailColor && !isDash ? _hexToRgba(player.comboTrailColor, 0.72) : 'rgba(56, 242, 255, 0.54)';
        ctx.strokeStyle = isDash ? 'rgba(56, 242, 255, 0.85)' : wcCol;
        ctx.lineWidth = isDash ? 2.2 : 1.4;
        for (const side of [-1, 1]) {
          const tipY = side * 26.8 * shipScaleRatio * wingWidthScale;
          ctx.beginPath();
          ctx.moveTo(10 * shipScaleRatio, tipY);
          ctx.quadraticCurveTo(
            -4 - outerLen * 0.65,
            tipY + bankCurl * 0.45,
            -10 - outerLen * 1.45,
            tipY + side * 0.8 + bankCurl
          );
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // Flank RCS and Retro thrusters
    if (hasMove) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      if (forwardFactor < -0.2) {
        const retroLen = Math.min(12, Math.abs(forwardFactor) * 11 + Math.random() * 3);
        ctx.fillStyle = 'rgba(255, 190, 77, 0.78)';
        ctx.beginPath();
        ctx.moveTo(9, -7);
        ctx.lineTo(9 + retroLen, -7);
        ctx.lineTo(7, -5);
        ctx.closePath();
        ctx.moveTo(9, 7);
        ctx.lineTo(9 + retroLen, 7);
        ctx.lineTo(7, 5);
        ctx.closePath();
        ctx.fill();
      }
      if (Math.abs(lateralFactor) > 0.22) {
        const sideY = lateralFactor > 0 ? -1 : 1;
        const sideLen = Math.min(10, Math.abs(lateralFactor) * 8 + Math.random() * 3);
        ctx.fillStyle = 'rgba(255, 190, 77, 0.7)';
        ctx.beginPath();
        ctx.moveTo(-4, sideY * 14);
        ctx.lineTo(-4, sideY * (14 + sideLen));
        ctx.lineTo(-1, sideY * 14);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // Skin palettes: Astra-X7 Elite Interceptor armor + accent illumination
    const currentSkin = SKIN_PALETTES[player.skin] || SKIN_PALETTES.cyan;

    const mainColor =
      player.hitFlashTimer > 0
        ? '#ffffff'
        : player.dashTimer > 0
          ? '#38f2ff'
          : player.isHyperOverdrive
            ? '#ffd700'
            : currentSkin.main;

    // Subtle luminous cyan (#00BFFF) under-hull halo so enlarged Astra-X7 stands out clearly against dark space
    if (typeof ctx.createRadialGradient === 'function') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const glowCol = player.isHyperOverdrive ? '#ffd700' : (currentSkin.id === 'cyan' ? '#00bfff' : currentSkin.main);
      const auraR = Math.round(heroSpriteSpan * 0.72);
      const glowGrad = ctx.createRadialGradient(0, 0, 5, 0, 0, auraR);
      glowGrad.addColorStop(0, _hexToRgba(glowCol, 0.30));
      glowGrad.addColorStop(0.55, _hexToRgba(glowCol, 0.11));
      glowGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = glowGrad;
      ctx.beginPath();
      ctx.arc(0, 0, auraR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    const isBayOpen = Boolean(player._bombBayOpen);
    const roll3D = (player.bankAngle || 0) + Math.sin(nowSec * 1.4) * 0.14;
    const pitch3D = Math.max(-0.35, Math.min(0.35, ((player.vy || 0) * -0.00055) + 0.25));
    const kickOffset = !isDemo && (player.recoilFlashTimer || 0) > 0
      ? -Math.min(1, player.recoilFlashTimer / 0.08) * 2.4
      : 0;

    const isDashing = player.dashTimer > 0;
    const isBoostFast = isDashing || (player.speedBoostTimer || 0) > 0;

    ctx.save();
    if (kickOffset !== 0) ctx.translate(kickOffset, 0);
    if (isBoostFast) {
      ctx.scale(isDashing ? 1.10 : 1.05, isDashing ? 0.92 : 0.96);
    }
    const heroSpriteKey = `hero-${player.skin || 'cyan'}`;
    ctx.save();
    // Broaden swept wings (+14% lateral span) without altering nose sharpness or collision area
    ctx.scale(1.0, wingWidthScale);
    if (this._isGlowEnabled() && 'shadowBlur' in ctx) {
      ctx.shadowColor = player.isHyperOverdrive ? '#ffd700' : (currentSkin.main || '#00bfff');
      ctx.shadowBlur = 16;
    }
    const heroFlashMode = Storage.getHitFlashMode?.() || 'full';
    const drewHeroSprite = this._drawCombatSprite(
      ctx,
      heroSpriteKey,
      0,
      0,
      heroSpriteSpan,
      heroSpriteSpan,
      Math.PI * 0.5,
      heroFlashMode !== 'off' && player.hitFlashTimer > 0,
      player.hitFlashColor || '#ffffff',
      heroFlashMode === 'low' ? 0.5 : 1.0
    );
    if (!drewHeroSprite) {
      ctx.transform(1.12, -0.05, 0.07, 1.02, 0, 0);
      this._drawArmoredFighter(ctx, mainColor, currentSkin, 1.1 * shipScaleRatio, isBayOpen, {
        roll: roll3D,
        pitch: pitch3D,
        shipClass: shipIdentityId,
        bossStacks: player.bossKillPowerStacks || 0,
        weaponHeat: player.weaponHeat || 0,
        weaponMod: player.weaponMod || 'standard',
      });
    }
    this.graphics?.renderPbrHullOverlay?.(ctx, 1.1 * shipScaleRatio, currentSkin.main || '#38f2ff', roll3D, pitch3D);
    // Asphalt-style Hull Damage Visuals: scorch scars & glowing breach seams below 40% HP
    if (!isDemo && (player.maxHp || 0) > 0) {
      const hpRatio = Math.max(0, Math.min(1, (player.hp || 0) / player.maxHp));
      if (hpRatio <= 0.40) {
        const dmgInt = Math.min(1, (0.42 - hpRatio) / 0.35);
        const blinkDmg = hpRatio <= 0.22 ? (0.55 + 0.45 * Math.sin(nowSec * 18)) : 0.72;
        ctx.save();
        ctx.fillStyle = `rgba(10, 12, 18, ${(0.45 * dmgInt).toFixed(2)})`;
        ctx.beginPath();
        ctx.ellipse(-6 * shipScaleRatio, -8 * shipScaleRatio, 6.5 * shipScaleRatio, 3.2 * shipScaleRatio, 0.3, 0, Math.PI * 2);
        ctx.ellipse(2 * shipScaleRatio, 9 * shipScaleRatio, 5.2 * shipScaleRatio, 2.8 * shipScaleRatio, -0.25, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(255, 88, 36, ${(0.82 * dmgInt * blinkDmg).toFixed(2)})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-10 * shipScaleRatio, -9 * shipScaleRatio);
        ctx.lineTo(-4 * shipScaleRatio, -5 * shipScaleRatio);
        ctx.lineTo(-7 * shipScaleRatio, -2 * shipScaleRatio);
        ctx.moveTo(4 * shipScaleRatio, 10 * shipScaleRatio);
        ctx.lineTo(-1 * shipScaleRatio, 6 * shipScaleRatio);
        ctx.stroke();
        ctx.restore();
      }
    }
    ctx.restore();

    // Modular separated weapons, glowing cockpit core, rear turbine rings & 5 visible ship upgrade tiers
    this._renderHeroModules(ctx, player, shipTier, shipScaleRatio, wingWidthScale, isDemo, currentSkin, nowSec);

    // Translucent electric-blue Mach phase bow cone across Astra-X7 nose/wings during Phase Dash
    if (!isDemo && isDashing) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = 'rgba(56, 242, 255, 0.84)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(8, -26);
      ctx.quadraticCurveTo(30, -9, 32, 0);
      ctx.quadraticCurveTo(30, 9, 8, 26);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(224, 248, 255, 0.65)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(2, -31);
      ctx.quadraticCurveTo(25, -10, 27, 0);
      ctx.quadraticCurveTo(25, 10, 2, 31);
      ctx.stroke();
      ctx.restore();
    }

    // Twin forward plasma cannon muzzle starbursts + soft bloom halo (separates shots from ship & footer)
    if (!isDemo && (player.recoilFlashTimer || 0) > 0) {
      const mProg = Math.min(1, player.recoilFlashTimer / 0.08);
      const mCol = player.recoilWeaponColor || '#38f2ff';
      const isLaserMode = player.weaponMode === 'laser';
      const cannonY = 4.9 * shipScaleRatio;
      const cannonTipX = 23.8 * shipScaleRatio;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = mProg;
      const muzzles = isLaserMode ? [0] : [-cannonY, cannonY];
      for (const my of muzzles) {
        const mx = isLaserMode ? 27.5 * shipScaleRatio : cannonTipX;
        if (typeof ctx.createRadialGradient === 'function') {
          const mg = ctx.createRadialGradient(mx, my, 1, mx, my, 8.5 + mProg * 5.5);
          mg.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
          mg.addColorStop(0.45, _hexToRgba(mCol, 0.55));
          mg.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.fillStyle = mg;
          ctx.beginPath();
          ctx.arc(mx, my, 8.5 + mProg * 5.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(mx, my, 2.0 + mProg * 1.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = mCol;
        ctx.lineWidth = 1.6;
        const mR = 4.8 + mProg * 4.2;
        ctx.beginPath();
        ctx.moveTo(mx - mR * 0.3, my);
        ctx.lineTo(mx + mR * 1.25, my);
        ctx.moveTo(mx, my - mR * 0.62);
        ctx.lineTo(mx, my + mR * 0.62);
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();

    // Circular Cyan Energy Barrier (Atom Shield & active protective energy shield)
    if (!isDemo && (player.atomShieldActive || (player.atomShieldTimer || 0) > 0)) {
      const shPulse = 0.68 + 0.32 * Math.sin(nowSec * 14);
      const shR = 32 * shipScaleRatio;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      if (typeof ctx.createRadialGradient === 'function') {
        const sg = ctx.createRadialGradient(0, 0, shR * 0.45, 0, 0, shR + 4);
        sg.addColorStop(0, 'rgba(56, 242, 255, 0.02)');
        sg.addColorStop(0.75, `rgba(56, 242, 255, ${(0.22 * shPulse).toFixed(2)})`);
        sg.addColorStop(1, 'rgba(0, 229, 255, 0)');
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.arc(0, 0, shR + 4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = `rgba(56, 242, 255, ${(0.88 * shPulse).toFixed(2)})`;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, shR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(224, 248, 255, 0.72)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, shR - 3, nowSec * 2.4, nowSec * 2.4 + Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Low-HP critical hull exhaust distress embers (< 30% HP)
    if (!isDemo && (player.hp || 0) / (player.maxHp || 100) <= 0.30) {
      const flicker = Math.sin(nowSec * 24);
      if (flicker > -0.2) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = flicker > 0.45 ? 'rgba(255, 190, 77, 0.85)' : 'rgba(255, 56, 92, 0.72)';
        ctx.beginPath();
        ctx.arc(-14 - (flicker * 3), 7, 2.2 + flicker * 1.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // Hyper Overdrive dynamic dual-ring energy aura
    if (player.isHyperOverdrive && !isDemo) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = 'rgba(255, 215, 0, 0.82)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, 0, 29 + Math.sin(nowSec * 15) * 2.5, nowSec * 4.5, nowSec * 4.5 + Math.PI * 1.35);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(56, 242, 255, 0.72)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, 33 + Math.cos(nowSec * 12) * 2.0, -nowSec * 3.2, -nowSec * 3.2 + Math.PI * 1.25);
      ctx.stroke();
      ctx.restore();
    }

    // Directional Shield Impact Ripple Dome on hull/shield hit
    if ((player.shieldRippleTimer || 0) > 0 && !isDemo) {
      const rProg = Math.min(1, player.shieldRippleTimer / 0.28);
      const localImpactAngle = (player.shieldRippleAngle ?? -Math.PI / 2) - player.angle;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(56, 242, 255, ${(0.88 * rProg).toFixed(2)})`;
      ctx.lineWidth = 3.2 * rProg + 1.0;
      ctx.beginPath();
      ctx.arc(0, 0, 28 + (1 - rProg) * 8, localImpactAngle - 0.85, localImpactAngle + 0.85);
      ctx.stroke();
      ctx.restore();
    }

    // Diegetic Weapon Heat Warning Arc near nose (>= 65% heat)
    if (!isDemo && (player.weaponHeat || 0) >= 65) {
      const heatPct = Math.min(1, player.weaponHeat / 100);
      const isCritHeat = player.weaponHeat >= 85 || player.isOverheated;
      const pulseA = isCritHeat ? (0.55 + 0.4 * Math.sin(nowSec * 18)) : 0.72;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.65)';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(0, 0, 24, -0.58, 0.58);
      ctx.stroke();
      ctx.strokeStyle = isCritHeat ? `rgba(251, 113, 133, ${pulseA.toFixed(2)})` : `rgba(251, 191, 36, ${pulseA.toFixed(2)})`;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, 24, -0.58, -0.58 + 1.16 * heatPct);
      ctx.stroke();
      ctx.restore();
    }

    // Hyper Overdrive Combo-Expiry Urgent Pulse (< 1.15s left at combo >= 8)
    if (!isDemo && player._comboDanger) {
      const warnAlpha = 0.45 + 0.45 * Math.sin(nowSec * 16);
      ctx.save();
      ctx.strokeStyle = `rgba(251, 191, 36, ${warnAlpha.toFixed(2)})`;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, 35, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();

    // Diegetic Horizontal Green Hull Life Micro-Bar just below hero ship (matching tactical reference)
    if (!isDemo) {
      if ((player.wingmanDrones || 0) > 0) {
        ctx.save();
        for (let d = 0; d < player.wingmanDrones; d++) {
          const a = (player.droneOrbitAngle || 0) + d * Math.PI;
          const dx = player.x + Math.cos(a) * 30;
          const dy = player.y + Math.sin(a) * 30;
          // Subtle thruster wake under each wingman drone
          ctx.fillStyle = 'rgba(56, 242, 255, 0.65)';
          ctx.beginPath();
          ctx.arc(dx, dy + 6, 1.8 + Math.sin(nowSec * 20 + d) * 0.6, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#0f2942';
          ctx.strokeStyle = '#38f2ff';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(dx, dy - 6.5);
          ctx.lineTo(dx + 5.5, dy + 4);
          ctx.lineTo(dx, dy + 1.8);
          ctx.lineTo(dx - 5.5, dy + 4);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(dx, dy - 3.5, 1.1, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      ctx.save();
      const hpRatio = Math.max(0, Math.min(1, (player.hp || 0) / (player.maxHp || 100)));
      const barW = Math.round(28 * Math.min(1.25, shipScaleRatio));
      const barH = 3.5;
      const bx = player.x - barW / 2 + 4;
      const by = player.y + Math.round(heroSpriteSpan * 0.37);
      // Mini Heart Emblem beside ship HP micro-gauge
      const hs = 3.2;
      const hcx = bx - 6;
      const hcy = by + 1.5;
      ctx.fillStyle = hpRatio > 0.45 ? '#f43f5e' : hpRatio >= 0.25 ? '#fbbf24' : '#ff1e42';
      ctx.beginPath();
      ctx.moveTo(hcx, hcy + hs * 0.8);
      ctx.bezierCurveTo(hcx - hs * 1.2, hcy + hs * 0.1, hcx - hs * 1.1, hcy - hs * 0.85, hcx, hcy - hs * 0.25);
      ctx.bezierCurveTo(hcx + hs * 1.1, hcy - hs * 0.85, hcx + hs * 1.2, hcy + hs * 0.1, hcx, hcy + hs * 0.8);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(8, 16, 28, 0.85)';
      ctx.fillRect(bx - 0.5, by - 0.5, barW + 1, barH + 1);
      ctx.fillStyle = hpRatio > 0.45 ? '#f43f5e' : hpRatio >= 0.25 ? '#fbbf24' : '#ff1e42';
      ctx.fillRect(bx, by, barW * hpRatio, barH);
      ctx.strokeStyle = 'rgba(251, 113, 133, 0.72)';
      ctx.lineWidth = 0.7;
      ctx.strokeRect(bx - 0.5, by - 0.5, barW + 1, barH + 1);
      ctx.restore();
    }
  }

  /**
   * Renders separated modular Astra-X7 weapons, dual rear core rings, and 5 visible ship upgrade tiers
   * cleanly over the transparent chassis without altering gameplay hitboxes or ship silhouette.
   */
  _renderHeroModules(ctx, player, shipTier, s, ws = 1.14, isDemo = false, skinPalette = null, nowSec = 0) {
    const accent = skinPalette?.main || '#38f2ff';
    const isLaser = player?.weaponMode === 'laser';
    const isShotgun = player?.weaponMode === 'shotgun';
    const recoilPull = !isDemo && (player?.recoilFlashTimer || 0) > 0
      ? Math.min(1, player.recoilFlashTimer / 0.08) * 1.9
      : 0;
    const pulse = 0.72 + 0.28 * Math.sin(nowSec * 6.5);

    ctx.save();
    // 0. Enlarged Glowing Central Cockpit Canopy & Energy Core
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    if (typeof ctx.createRadialGradient === 'function') {
      const coreGrad = ctx.createRadialGradient(1.2 * s, 0, 0.5, 1.2 * s, 0, 7.6 * s);
      coreGrad.addColorStop(0, `rgba(224, 248, 255, ${(0.72 * pulse).toFixed(2)})`);
      coreGrad.addColorStop(0.45, `rgba(0, 191, 255, ${(0.52 * pulse).toFixed(2)})`);
      coreGrad.addColorStop(1, 'rgba(0, 191, 255, 0)');
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.ellipse(1.2 * s, 0, 7.6 * s, 3.8 * s, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(125, 249, 255, 0.72)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(1.2 * s, 0, 6.2 * s, 2.7 * s, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // 1. Twin Forward-Facing Plasma Cannons (mounted symmetrically along fuselage shoulders)
    for (const side of [-1, 1]) {
      const cy = side * 4.9 * s;
      const cx0 = (11.5 - recoilPull) * s;
      const cx1 = (23.6 - recoilPull) * s;
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(cx0, cy - 1.35 * s);
      ctx.lineTo(cx1, cy - 0.85 * s);
      ctx.lineTo(cx1, cy + 0.85 * s);
      ctx.lineTo(cx0, cy + 1.35 * s);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Glowing cannon muzzle coil
      ctx.fillStyle = isLaser ? '#f472d0' : isShotgun ? '#fbbf24' : '#38f2ff';
      ctx.beginPath();
      ctx.arc(cx1 - 0.5 * s, cy, 1.35 * s, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Twin Separated Rear Turbine Core Glow Rings + Wing-Mounted TSAR (Left) & ATOM (Right) Ordnance Launch Bays
    ctx.save();
    for (const side of [-1, 1]) {
      const isTsarWing = side < 0;
      const bayY = side * 15.2 * s * ws;
      const hasCharge = isTsarWing ? (player?.tsarBombaCount || 0) > 0 : (player?.nukeCount || 0) > 0;
      const launchFlash = isTsarWing
        ? Math.max(player?._tsarLaunchFlash || 0, player?._bombBayOpen ? 0.55 : 0)
        : (player?._atomLaunchFlash || 0);
      const bayCol = isTsarWing ? '#ff6b1a' : '#38f2ff';
      const bayGlow = isTsarWing ? '#fbbf24' : '#34d399';

      // Armored Wing Ordnance Pod Housing
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = launchFlash > 0 ? bayGlow : hasCharge ? bayCol : 'rgba(148, 163, 184, 0.45)';
      ctx.lineWidth = launchFlash > 0 ? 1.8 : 1.1;
      ctx.beginPath();
      this._drawRoundedRect(ctx, -10.5 * s, bayY - 3.6 * s, 18 * s, 7.2 * s, 2.2 * s);
      ctx.fill();
      ctx.stroke();

      // Visible Armed Warhead Tip inside Wing Bay when charge >= 1
      if (hasCharge && launchFlash <= 0.05) {
        ctx.fillStyle = bayCol;
        ctx.beginPath();
        ctx.moveTo(9.2 * s, bayY);
        ctx.lineTo(4.2 * s, bayY - 2.2 * s);
        ctx.lineTo(4.2 * s, bayY + 2.2 * s);
        ctx.closePath();
        ctx.fill();
      }

      // Wing Silo Ignition Flare & Launch Recoil Jet during Bomb Release
      if (!isDemo && launchFlash > 0) {
        const lf = Math.min(1, launchFlash / 0.45);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        if (typeof ctx.createRadialGradient === 'function') {
          const ig = ctx.createRadialGradient(2 * s, bayY, 1, 2 * s, bayY, 18 * s * lf + 6);
          ig.addColorStop(0, '#ffffff');
          ig.addColorStop(0.35, bayGlow);
          ig.addColorStop(0.75, _hexToRgba(bayCol, 0.55 * lf));
          ig.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = ig;
          ctx.beginPath();
          ctx.arc(2 * s, bayY, 18 * s * lf + 6, 0, Math.PI * 2);
          ctx.fill();
        }
        // Silo back-blast flame venting aft from wing pod
        ctx.fillStyle = bayGlow;
        ctx.globalAlpha = 0.85 * lf;
        ctx.beginPath();
        ctx.moveTo(-10.5 * s, bayY - 3.0 * s);
        ctx.lineTo((-24 - lf * 16) * s, bayY);
        ctx.lineTo(-10.5 * s, bayY + 3.0 * s);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.globalCompositeOperation = 'lighter';
    for (const side of [-1, 1]) {
      const ty = side * 9.1 * s * ws;
      ctx.strokeStyle = accent;
      ctx.globalAlpha = 0.62 + 0.25 * pulse;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(-18.5 * s, ty, 2.9 * s, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 3. Five-Tier Visible Ship Upgrade Progression (Tiers 2..5 add hardpoints & luminous wing geometry)
    if (shipTier >= 2) {
      // Tier 2: Dual Wing-Shoulder Spread-Shot Pods
      for (const side of [-1, 1]) {
        const py = side * 12.2 * s * ws;
        ctx.fillStyle = '#334155';
        ctx.strokeStyle = '#38f2ff';
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.moveTo(2.5 * s, py - 1.2 * s);
        ctx.lineTo(12.2 * s, py - 0.5 * s);
        ctx.lineTo(12.2 * s, py + 0.5 * s);
        ctx.lineTo(2.5 * s, py + 1.2 * s);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#a5f3fc';
        ctx.beginPath();
        ctx.arc(12.2 * s, py, 1.25 * s, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (shipTier >= 3) {
      // Tier 3: Forward Wingtip Arc Converters
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.5;
      ctx.globalAlpha = 0.82;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(3.5 * s, side * 17.5 * s * ws);
        ctx.lineTo(13.8 * s, side * 24.8 * s * ws);
        ctx.stroke();
        ctx.fillStyle = '#e0f2fe';
        ctx.beginPath();
        ctx.arc(14.0 * s, side * 24.8 * s * ws, 1.5 * s, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (shipTier >= 4) {
      // Tier 4: Dorsal Overdrive Energy Conduits & Stabilizer Rings
      ctx.strokeStyle = '#38f2ff';
      ctx.lineWidth = 1.4;
      ctx.globalAlpha = 0.72 * pulse;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(-14 * s, side * 4.2 * s);
        ctx.lineTo(5 * s, side * 5.8 * s);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(-14.2 * s, side * 13.6 * s * ws, 2.2 * s, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    if (shipTier >= 5) {
      // Tier 5: Apex Interceptor Nova Spine & Wingtip Micro-Lances (Gold + Electric Cyan)
      ctx.strokeStyle = '#ffd700';
      ctx.lineWidth = 1.6;
      ctx.globalAlpha = 0.86 * pulse;
      ctx.beginPath();
      ctx.moveTo(-11 * s, 0);
      ctx.lineTo(17 * s, 0);
      ctx.stroke();
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(11.5 * s, side * 23.8 * s * ws);
        ctx.lineTo(18.5 * s, side * 26.5 * s * ws);
        ctx.stroke();
        ctx.fillStyle = '#ffd700';
        ctx.beginPath();
        ctx.arc(18.5 * s, side * 26.5 * s * ws, 1.55 * s, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
    ctx.restore();
  }

  _drawArmoredFighter(ctx, mainColor, palette, scale = 1, bayOpen = false, view3D = null) {
    ctx.save();
    if (scale !== 1) ctx.scale(scale, scale);

    const roll = view3D?.roll ?? 0.22;
    const pitch = view3D?.pitch ?? 0.18;
    const gearDown = Boolean(view3D?.gearDown);
    const cosR = Math.cos(roll);
    const sinR = Math.sin(roll);
    const p3 = (x, y, z = 0) => ({
      x: x - z * pitch * 2.2,
      y: y * (0.86 + 0.14 * cosR) + z * (sinR * 2.1 - 0.55),
    });
    const tracePoly = (pts) => {
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        if (i === 0) ctx.moveTo(pts[i].x, pts[i].y);
        else ctx.lineTo(pts[i].x, pts[i].y);
      }
      ctx.closePath();
    };

    // Matte Charcoal-Gray Radar-Absorbent Material (RAM) Composite Palette
    const matteTop = palette?.plate || '#242832';
    const matteBase = palette?.armor || '#14171e';
    const matteShadow = palette?.dark || '#0a0b0f';
    const trimCol = palette?.highlight || '#788496';
    const metalCol = palette?.metal || '#cbd5e1';

    // 0. Optional Deployed Tricycle Landing Gear with Heavy-Duty Oleo Struts (Studio / Hangar CAD View)
    if (gearDown) {
      ctx.save();
      const gearStruts = [
        [12, 0, -5.8],
        [-3, -10.5, -5.5],
        [-3, 10.5, -5.5],
      ];
      for (const [gx, gy, gz] of gearStruts) {
        const gTop = p3(gx, gy, -1.6);
        const gBot = p3(gx, gy, gz);
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(gTop.x, gTop.y);
        ctx.lineTo(gBot.x, gBot.y);
        ctx.stroke();
        ctx.fillStyle = '#090b0f';
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.ellipse(gBot.x, gBot.y, 2.3, 1.3, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // 1. Tailless 33-deg Swept Flying Wing + Sawtooth "Double-W" Trailing Edge + Central "Beaver Tail"
    const wingVerts = [
      [22, 0], [7, -12], [-4, -30], [-10.5, -30], [-16.5, -21],
      [-9.5, -14], [-18, -7], [-12.5, 0], [-18, 7], [-9.5, 14],
      [-16.5, 21], [-10.5, 30], [-4, 30], [7, 12],
    ];

    const underPts = wingVerts.map(([vx, vy]) => p3(vx, vy, -2.2));
    ctx.fillStyle = '#040507';
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.5)';
    ctx.lineWidth = 0.85;
    tracePoly(underPts);
    ctx.fill();
    ctx.stroke();

    const topPts = wingVerts.map(([vx, vy]) => p3(vx, vy, 0.45));
    ctx.fillStyle = '#090b10';
    for (let i = 0; i < topPts.length; i++) {
      const next = (i + 1) % topPts.length;
      if (underPts[i].y >= topPts[i].y - 0.1 || underPts[next].y >= topPts[next].y - 0.1) {
        tracePoly([topPts[i], topPts[next], underPts[next], underPts[i]]);
        ctx.fill();
      }
    }

    if (typeof ctx.createLinearGradient === 'function') {
      const topLightY = -26 * cosR;
      const botDarkY = 26 * cosR;
      const hullGrad = ctx.createLinearGradient(20, sinR >= 0 ? topLightY : botDarkY, -16, sinR >= 0 ? botDarkY : topLightY);
      hullGrad.addColorStop(0, matteTop);
      hullGrad.addColorStop(0.5, matteBase);
      hullGrad.addColorStop(1, matteShadow);
      ctx.fillStyle = hullGrad;
    } else {
      ctx.fillStyle = matteBase;
    }
    tracePoly(topPts);
    ctx.fill();
    ctx.strokeStyle = trimCol;
    ctx.lineWidth = 1.45;
    ctx.stroke();

    // Crisp luminous forward leading-edge trim so B-2 wing silhouette reads clearly over space
    ctx.save();
    ctx.strokeStyle = mainColor;
    ctx.lineWidth = 2.05;
    ctx.beginPath();
    ctx.moveTo(topPts[2].x, topPts[2].y);
    ctx.lineTo(topPts[1].x, topPts[1].y);
    ctx.lineTo(topPts[0].x, topPts[0].y);
    ctx.lineTo(topPts[13].x, topPts[13].y);
    ctx.lineTo(topPts[12].x, topPts[12].y);
    ctx.stroke();
    ctx.restore();

    // Micro-textured RAM sawtooth panel seams & access hatches on Port Wing (y < 0)
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 0.75;
    for (const [ax, ay, bx, by] of [
      [14, -3.5, -9.5, -14], [5, -11, -14.5, -20], [1, -15, -6.5, -25],
    ]) {
      const pa = p3(ax, ay, 0.55);
      const pb = p3(bx, by, 0.55);
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
      ctx.stroke();
    }

    // 2. Partial Translucent X-Ray Structural Cutaway on Starboard Wing (y > 0):
    //    Carbon-Fiber Graphite-Epoxy Spars, Honeycomb RAM Core & 2 Buried GE F118-GE-100 Turbofans
    ctx.save();
    const cutPts = [[8, 8.5], [-3, 25], [-11.5, 21.5], [-8.5, 9.5]].map(([cx, cy]) => p3(cx, cy, 0.52));
    tracePoly(cutPts);
    ctx.fillStyle = 'rgba(12, 22, 36, 0.90)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(56, 242, 255, 0.88)';
    ctx.lineWidth = 1.25;
    ctx.stroke();
    ctx.clip();

    // Graphite-epoxy wing structural spars
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.62)';
    ctx.lineWidth = 1.05;
    for (const sy of [11.5, 16.5, 21.5]) {
      const sp0 = p3(7 - sy * 0.42, sy, 0.4);
      const sp1 = p3(-11, sy, 0.4);
      ctx.beginPath();
      ctx.moveTo(sp0.x, sp0.y);
      ctx.lineTo(sp1.x, sp1.y);
      ctx.stroke();
    }

    // Honeycomb RAM structural core lattice
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.65)';
    ctx.lineWidth = 0.72;
    for (let hx = -11; hx <= 8; hx += 3.2) {
      for (let hy = 9; hy <= 25; hy += 3.0) {
        const ox = (Math.round(hy) % 2) * 1.4;
        const cPt = p3(hx + ox, hy, 0.35);
        ctx.beginPath();
        ctx.moveTo(cPt.x + 1.25, cPt.y);
        ctx.lineTo(cPt.x + 0.6, cPt.y + 1.05);
        ctx.lineTo(cPt.x - 0.6, cPt.y + 1.05);
        ctx.lineTo(cPt.x - 1.25, cPt.y);
        ctx.lineTo(cPt.x - 0.6, cPt.y - 1.05);
        ctx.lineTo(cPt.x + 0.6, cPt.y - 1.05);
        ctx.closePath();
        ctx.stroke();
      }
    }
    ctx.restore();

    // 3. Articulated Open Split Drag Rudders (Outer Wingtips) & Three Pairs of Trailing-Edge Elevons
    for (const side of [-1, 1]) {
      const rudderTop = [p3(-10.5, side * 29.2, 0.8), p3(-17.8, side * 24.5, 1.8), p3(-16.2, side * 21.0, 0.7), p3(-11.2, side * 24.8, 0.5)];
      const rudderBot = [p3(-10.5, side * 29.2, -0.5), p3(-17.8, side * 24.5, -1.6), p3(-16.2, side * 21.0, -0.5), p3(-11.2, side * 24.8, -0.4)];
      ctx.fillStyle = '#07090e';
      ctx.strokeStyle = metalCol;
      ctx.lineWidth = 1.15;
      tracePoly(rudderBot);
      ctx.fill();
      tracePoly(rudderTop);
      ctx.fill();
      ctx.stroke();

      // Three pairs of trailing-edge elevon control surface seams
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
      ctx.lineWidth = 0.85;
      for (const [ex0, ey0, ex1, ey1] of [
        [-11.8, side * 19.5, -9.8, side * 15.2],
        [-10.2, side * 13.8, -14.8, side * 9.5],
        [-16.5, side * 6.8, -13.2, side * 2.2],
      ]) {
        const ep0 = p3(ex0, ey0, 0.45);
        const ep1 = p3(ex1, ey1, 0.45);
        ctx.beginPath();
        ctx.moveTo(ep0.x, ep0.y);
        ctx.lineTo(ep1.x, ep1.y);
        ctx.stroke();
      }
    }

    // 4. Serrated Dorsal S-Duct Air Intakes, 4 GE F118-GE-100 Buried Turbofans & Ceramic-Tiled Over-Wing Exhaust Troughs
    for (const side of [-1, 1]) {
      const nacTop = [
        p3(10, side * 4.5, 2.0),
        p3(4, side * 10.6, 2.1),
        p3(-15.5, side * 9.5, 1.8),
        p3(-15.5, side * 4.8, 1.8),
      ];
      ctx.fillStyle = '#0e1118';
      ctx.strokeStyle = trimCol;
      ctx.lineWidth = 0.85;
      tracePoly(nacTop);
      ctx.fill();
      ctx.stroke();

      // Serpentine S-duct curve + 2 buried GE F118-GE-100 non-afterburning turbofans per wing (4 total)
      const s0 = p3(7.5, side * 5.6, 2.15);
      const s1 = p3(3, side * 8.4, 2.15);
      const s2 = p3(0, side * 5.6, 2.15);
      const s3 = p3(-4.5, side * 7.2, 2.15);
      const wTintMap = {
        heavy_cannon: 'rgba(251, 191, 36, 0.78)',
        twin_linked: 'rgba(52, 211, 153, 0.78)',
        spread_shot: 'rgba(251, 146, 60, 0.78)',
        rail_lance: 'rgba(232, 121, 249, 0.84)',
      };
      ctx.strokeStyle = wTintMap[view3D?.weaponMod] || 'rgba(56, 189, 248, 0.58)';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(s0.x, s0.y);
      ctx.bezierCurveTo(s1.x, s1.y, s2.x, s2.y, s3.x, s3.y);
      ctx.stroke();

      for (const ty of [side * 5.9, side * 8.2]) {
        const fanPt = p3(-5.2, ty, 2.2);
        ctx.fillStyle = '#334155';
        ctx.beginPath();
        ctx.arc(fanPt.x, fanPt.y, 1.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 0.55;
        ctx.stroke();

        // Over-wing exhaust trough lined with segmented heat-resistant ceramic tiles
        const t0 = p3(-9.5, ty, 1.9);
        const t1 = p3(-15.2, ty, 1.85);
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 1.65;
        ctx.beginPath();
        ctx.moveTo(t0.x, t0.y);
        ctx.lineTo(t1.x, t1.y);
        ctx.stroke();
        ctx.fillStyle = mainColor;
        ctx.fillRect(t1.x - 1.5, t1.y - 0.85, 2.5, 1.7);
      }
    }

    // 5. Blended Center Fuselage & Sawtooth Ventral Rotary Weapons Bays (CSRL + Precision Munitions)
    const spineBase = [p3(21, 0, 0.9), p3(7, -4.4, 1.5), p3(-12.5, -3.5, 1.4), p3(-13.5, 0, 1.6), p3(-12.5, 3.5, 1.4), p3(7, 4.4, 1.5)];
    const spineRidge = [p3(19, 0, 2.9), p3(6, -1.9, 3.2), p3(-11, -1.5, 2.8), p3(-12, 0, 3.0), p3(-11, 1.5, 2.8), p3(6, 1.9, 3.2)];
    ctx.fillStyle = '#090b10';
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.3;
    tracePoly(spineBase);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = matteTop;
    tracePoly(spineRidge);
    ctx.fill();
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.55)';
    ctx.stroke();

    for (const side of [-1, 1]) {
      const bayZ = bayOpen ? -2.6 : 2.35;
      const bayY0 = side < 0 ? -3.1 : 0.8;
      const bayY1 = side < 0 ? -0.8 : 3.1;
      const bayPoly = [p3(-7.5, bayY0, bayZ), p3(2.0, bayY0, bayZ), p3(2.0, bayY1, bayZ), p3(-7.5, bayY1, bayZ)];
      ctx.fillStyle = bayOpen ? '#24080c' : '#161b26';
      ctx.strokeStyle = bayOpen ? '#ef4444' : '#94a3b8';
      ctx.lineWidth = 0.9;
      tracePoly(bayPoly);
      ctx.fill();
      ctx.stroke();

      // Common Strategic Rotary Launcher munitions inside bay
      ctx.fillStyle = bayOpen ? '#dc2626' : '#fbbf24';
      for (let rx = -6; rx <= 0.5; rx += 2.2) {
        const rp = p3(rx, (bayY0 + bayY1) * 0.5, bayZ + 0.15);
        ctx.fillRect(rp.x - 0.85, rp.y - 0.85, 1.7, 1.7);
      }
    }

    // 6. Four-Pane Glazed Cockpit Canopy with Iridescent Gold Indium-Tin-Oxide (ITO) Coating
    const canOuter = [p3(16.4, 0, 3.3), p3(9.0, -3.2, 3.6), p3(3.2, -1.6, 3.5), p3(3.2, 1.6, 3.5), p3(9.0, 3.2, 3.6)];
    ctx.fillStyle = '#030407';
    tracePoly(canOuter);
    ctx.fill();

    const canGlass = [p3(14.8, 0, 4.1), p3(9.2, -2.0, 4.3), p3(4.8, -0.9, 4.1), p3(4.8, 0.9, 4.1), p3(9.2, 2.0, 4.3)];
    if (typeof ctx.createLinearGradient === 'function') {
      const gTop = p3(14, -2, 4.2);
      const gBot = p3(5, 2, 4.2);
      const itoGrad = ctx.createLinearGradient(gTop.x, gTop.y, gBot.x, gBot.y);
      itoGrad.addColorStop(0, '#fef08a'); // Gold ITO highlight
      itoGrad.addColorStop(0.5, '#f59e0b');
      itoGrad.addColorStop(0.85, '#b45309');
      itoGrad.addColorStop(1, '#38f2ff'); // Iridescent edge shimmer
      ctx.fillStyle = itoGrad;
    } else {
      ctx.fillStyle = '#f59e0b';
    }
    tracePoly(canGlass);
    ctx.fill();

    // 4-pane canopy structural mullions
    const mullionMidA = p3(14.8, 0, 4.15);
    const mullionMidB = p3(4.8, 0, 4.15);
    const mullionSideL = p3(9.2, -2.0, 4.3);
    const mullionSideR = p3(9.2, 2.0, 4.3);
    ctx.strokeStyle = '#0b0d12';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(mullionMidA.x, mullionMidA.y);
    ctx.lineTo(mullionMidB.x, mullionMidB.y);
    ctx.moveTo(mullionSideL.x, mullionSideL.y);
    ctx.lineTo(mullionSideR.x, mullionSideR.y);
    ctx.stroke();

    const canPeak = [p3(13.0, 0, 4.65), p3(9.2, -0.8, 4.75), p3(6.8, 0, 4.6), p3(9.2, 0.8, 4.75)];
    ctx.fillStyle = 'rgba(255, 251, 235, 0.82)';
    tracePoly(canPeak);
    ctx.fill();

    // Dynamic cockpit sheen shifting smoothly with aerodynamic roll angle
    {
      const glintShift = Math.max(-1.2, Math.min(1.2, roll * 3.0));
      const gp = p3(10.8, glintShift, 4.8);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.beginPath();
      ctx.ellipse(gp.x, gp.y, 2.2, 0.55, 0.25, 0, Math.PI * 2);
      ctx.fill();
    }

    // 7. Ship-Identity Silhoutte Differentiation & Boss-Kill Firepower Rank Chevrons
    const shipClass = view3D?.shipClass || 'interceptor';
    if (shipClass === 'striker') {
      // Twin forward wingtip railgun pods
      for (const side of [-1, 1]) {
        const pod = [p3(3.5, side * 29.8, 1.0), p3(-1.5, side * 32.0, 1.0), p3(-12.5, side * 31.2, 0.9), p3(-11.0, side * 28.4, 0.9)];
        ctx.fillStyle = '#1e293b';
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 1.1;
        tracePoly(pod);
        ctx.fill();
        ctx.stroke();
      }
    } else if (shipClass === 'tank' || shipClass === 'titan') {
      // Reinforced heavy dorsal armor chine plates for Tank class
      for (const side of [-1, 1]) {
        const plate = [p3(11.5, side * 4.5, 2.3), p3(2.0, side * 14.5, 2.1), p3(-9.5, side * 13.5, 1.9), p3(-7.0, side * 4.2, 2.1)];
        ctx.fillStyle = 'rgba(66, 255, 158, 0.20)';
        ctx.strokeStyle = '#42ff9e';
        ctx.lineWidth = 1.15;
        tracePoly(plate);
        ctx.fill();
        ctx.stroke();
      }
    } else if (shipClass === 'phantom') {
      // Razor swept wingtip phase emitters
      for (const side of [-1, 1]) {
        const w0 = p3(-2, side * 28.5, 1.0);
        const w1 = p3(-15, side * 34.5, 1.4);
        ctx.strokeStyle = '#c084fc';
        ctx.lineWidth = 1.7;
        ctx.beginPath();
        ctx.moveTo(w0.x, w0.y);
        ctx.lineTo(w1.x, w1.y);
        ctx.stroke();
      }
    }

    // 7b. Alternating Port/Starboard Wingtip Navigation Strobes & Over-Wing Thermal Vents
    {
      const nowStrobe = (typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.001;
      const strobePhase = (nowStrobe * 1.4) % 1;
      const strobeOn = strobePhase < 0.18 || (strobePhase > 0.26 && strobePhase < 0.42);
      const portTip = p3(-6.5, -29.8, 0.8);
      const stbdTip = p3(-6.5, 29.8, 0.8);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = strobeOn ? '#ff385c' : 'rgba(255, 56, 92, 0.45)';
      ctx.beginPath();
      ctx.arc(portTip.x, portTip.y, strobeOn ? 2.1 : 1.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = strobeOn ? '#42ff9e' : 'rgba(66, 255, 158, 0.45)';
      ctx.beginPath();
      ctx.arc(stbdTip.x, stbdTip.y, strobeOn ? 2.1 : 1.2, 0, Math.PI * 2);
      ctx.fill();

      const wHeat = view3D?.weaponHeat || 0;
      if (wHeat >= 65) {
        const heatAlpha = Math.min(0.95, ((wHeat - 65) / 35) * 0.7 + 0.25);
        ctx.strokeStyle = wHeat >= 85
          ? `rgba(255, 56, 92, ${heatAlpha.toFixed(2)})`
          : `rgba(251, 146, 60, ${heatAlpha.toFixed(2)})`;
        ctx.lineWidth = 2.0;
        for (const side of [-1, 1]) {
          const v0 = p3(-8.0, side * 7.1, 2.0);
          const v1 = p3(-14.2, side * 7.1, 1.9);
          ctx.beginPath();
          ctx.moveTo(v0.x, v0.y);
          ctx.lineTo(v1.x, v1.y);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    const bossStacks = view3D?.bossStacks || 0;
    if (bossStacks > 0) {
      const rankTiers = Math.min(3, Math.max(1, Math.ceil(bossStacks / 2)));
      ctx.strokeStyle = '#ffd700';
      ctx.lineWidth = 1.15;
      for (let t = 0; t < rankTiers; t++) {
        const rx = -1.5 - t * 3.0;
        const cL = p3(rx, -6.5, 2.3);
        const cM = p3(rx + 2.2, 0, 2.9);
        const cR = p3(rx, 6.5, 2.3);
        ctx.beginPath();
        ctx.moveTo(cL.x, cL.y);
        ctx.lineTo(cM.x, cM.y);
        ctx.lineTo(cR.x, cR.y);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  _renderGoldenCourier(ctx, gc) {
    if (!gc) return;
    const tFrac = Math.max(0, Math.min(1, gc.timer / Math.max(0.1, gc.maxTimer || 10.5)));
    const hpFrac = Math.max(0, Math.min(1, gc.hp / Math.max(1, gc.maxHp || 1)));
    const dir = gc.vx >= 0 ? 1 : -1;
    ctx.save();
    ctx.translate(gc.x, gc.y);

    // Outer amber countdown escape ring
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.24)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, gc.radius + 7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = gc.timer < 3.0 ? '#ff385c' : '#ffd700';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, gc.radius + 7, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * tFrac);
    ctx.stroke();

    // Sleek gilded stealth freighter silhouette
    ctx.save();
    ctx.scale(dir, 1);
    ctx.fillStyle = gc.hitFlash > 0 ? '#ffffff' : 'rgba(69, 39, 6, 0.94)';
    ctx.strokeStyle = '#ffd700';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(22, 0);
    ctx.lineTo(4, -14);
    ctx.lineTo(-16, -9);
    ctx.lineTo(-10, 0);
    ctx.lineTo(-16, 9);
    ctx.lineTo(4, 14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(5, 0, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Mini HP bar & Escape Seconds pill
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fillRect(-18, -gc.radius - 13, 36, 4);
    ctx.fillStyle = '#ffd700';
    ctx.fillRect(-18, -gc.radius - 13, 36 * hpFrac, 4);
    if (gc.timer < 3.5) {
      const urgBlink = 0.55 + 0.45 * Math.sin((typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.018);
      ctx.fillStyle = `rgba(255, 56, 92, ${urgBlink.toFixed(2)})`;
      ctx.font = `900 8.2px ${UI_FONTS.mono}`;
      ctx.textAlign = 'center';
      ctx.fillText('URGENT!', 0, -gc.radius - 18);
    }
    ctx.fillStyle = gc.timer < 3.0 ? '#ff385c' : '#fef08a';
    ctx.font = `800 8.5px ${UI_FONTS.mono}`;
    ctx.textAlign = 'center';
    ctx.fillText(`${Math.ceil(gc.timer)}s`, 0, gc.radius + 17);
    ctx.restore();
  }

  _renderMysteryCrate(ctx, mc) {
    if (!mc) return;
    const tFrac = Math.max(0, Math.min(1, mc.timer / Math.max(0.1, mc.maxTimer || 9.5)));
    const hpFrac = Math.max(0, Math.min(1, mc.hp / Math.max(1, mc.maxHp || 1)));
    ctx.save();
    ctx.translate(mc.x, mc.y);
    ctx.strokeStyle = mc.timer < 3.0 ? '#ff385c' : '#38f2ff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, mc.radius + 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * tFrac);
    ctx.stroke();

    ctx.rotate(Math.sin(mc.age * 2.5) * 0.14);
    ctx.fillStyle = mc.hitFlash > 0 ? '#ffffff' : 'rgba(15, 23, 42, 0.94)';
    ctx.strokeStyle = '#a855f7';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    this._drawRoundedRect(ctx, -14, -14, 28, 28, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffd700';
    ctx.font = `900 13px ${UI_FONTS.display}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', 0, 1);

    ctx.rotate(-Math.sin(mc.age * 2.5) * 0.14);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fillRect(-16, -mc.radius - 12, 32, 4);
    ctx.fillStyle = '#38f2ff';
    ctx.fillRect(-16, -mc.radius - 12, 32 * hpFrac, 4);
    ctx.restore();
  }

  _renderDebugDirectorOverlay(ctx, game) {
    const wm = game?.waveManager;
    const ad = wm?.adaptiveDirector;
    if (!wm || !ad) return;
    const cards = Array.isArray(wm.selectedCards) ? wm.selectedCards : [];
    const dp = wm.lastDifficultyParams || {};
    const stateCounts = {};
    for (const e of game.enemies || []) {
      const st = `${e.type}:${e.state || 'idle'}`;
      stateCounts[st] = (stateCounts[st] || 0) + 1;
    }
    const stateSummary = Object.entries(stateCounts)
      .slice(0, 4)
      .map(([k, v]) => `${k}×${v}`)
      .join('  ');

    const bx = 12;
    const by = Math.max(96, this.height - 178);
    const bw = Math.min(340, this.width - 24);
    const bh = 112;
    ctx.save();
    ctx.fillStyle = 'rgba(6, 12, 26, 0.86)';
    ctx.strokeStyle = 'rgba(56, 242, 255, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect?.(bx, by, bw, bh, 8);
    if (!ctx.roundRect) ctx.rect(bx, by, bw, bh);
    ctx.fill();
    ctx.stroke();

    ctx.font = `700 10px ${UI_FONTS.mono || 'monospace'}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#7df9ff';
    ctx.fillText(`AI DIRECTOR [F3]  W${wm.wave}  SEED:${wm.lastWaveSeed ?? '-'}  [F4 REPLAY]`, bx + 8, by + 7);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(
      `AGGR:${(ad.aggression || 0).toFixed(2)}  THREAT:${ad.lastTargetThreat ?? '-'}  HP:${Math.round((ad.performance?.healthRatio ?? 1) * 100)}%  DMG10s:${Math.round(ad.performance?.recentDamageTaken || 0)}`,
      bx + 8,
      by + 23
    );
    ctx.fillStyle = '#fbbf24';
    ctx.fillText(
      `SPD×${(dp.speedMult || 1).toFixed(2)}  CD×${(dp.attackCooldownMult || 1).toFixed(2)}  TEL:${(dp.telegraphTime || 0.36).toFixed(2)}s`,
      bx + 8,
      by + 39
    );
    ctx.fillStyle = '#a5b4fc';
    const cardStr = cards.length > 0 ? cards.map((c) => `${c.id}[${c.variant}]`).join(', ') : 'classic-wave';
    ctx.fillText(`CARDS: ${cardStr.slice(0, 44)}`, bx + 8, by + 56);
    ctx.fillStyle = '#42ff9e';
    ctx.fillText(`FSM: ${stateSummary || 'no active enemies'}`, bx + 8, by + 73);
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(`QUEUED:${wm._spawnQueue?.length || 0}  ACTIVE:${game.enemies?.length || 0}`, bx + 8, by + 90);
    ctx.restore();
  }

  _getProceduralArchetypeSprite(type) {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
    if (!this._procArchetypeCache) this._procArchetypeCache = new Map();
    if (this._procArchetypeCache.has(type)) return this._procArchetypeCache.get(type);
    try {
      const sz = 68;
      const c = document.createElement('canvas');
      c.width = sz;
      c.height = sz;
      const sctx = c.getContext('2d');
      if (!sctx) return null;
      sctx.translate(sz * 0.5, sz * 0.5);
      if (type === 'fractal_mite') {
        sctx.fillStyle = 'rgba(8, 46, 36, 0.92)';
        sctx.beginPath();
        sctx.moveTo(14, 0); sctx.lineTo(0, -10); sctx.lineTo(-12, 0); sctx.lineTo(0, 10);
        sctx.closePath(); sctx.fill();
        sctx.strokeStyle = '#34d399'; sctx.lineWidth = 1.9; sctx.stroke();
        sctx.fillStyle = '#a7f3d0'; sctx.beginPath(); sctx.arc(0, 0, 3.2, 0, Math.PI * 2); sctx.fill();
      } else if (type === 'rail_battery') {
        sctx.fillStyle = 'rgba(48, 10, 22, 0.94)';
        sctx.beginPath();
        sctx.moveTo(22, -4); sctx.lineTo(22, 4); sctx.lineTo(-10, 13); sctx.lineTo(-16, 0); sctx.lineTo(-10, -13);
        sctx.closePath(); sctx.fill();
        sctx.strokeStyle = '#f43f5e'; sctx.lineWidth = 2.1; sctx.stroke();
        sctx.fillStyle = '#fda4af'; sctx.fillRect(4, -2, 16, 4);
      } else if (type === 'swarm_queen') {
        sctx.fillStyle = 'rgba(54, 10, 42, 0.92)';
        sctx.beginPath();
        sctx.moveTo(20, 0); sctx.lineTo(4, -17); sctx.lineTo(-16, -11); sctx.lineTo(-11, 0); sctx.lineTo(-16, 11); sctx.lineTo(4, 17);
        sctx.closePath(); sctx.fill();
        sctx.strokeStyle = '#ec4899'; sctx.lineWidth = 2.2; sctx.stroke();
        for (const side of [-10, 10]) {
          sctx.fillStyle = '#f9a8d4'; sctx.beginPath(); sctx.arc(-4, side, 3.6, 0, Math.PI * 2); sctx.fill();
        }
      } else if (type === 'solar_flare') {
        sctx.fillStyle = 'rgba(58, 22, 6, 0.94)';
        sctx.beginPath();
        sctx.moveTo(19, 0); sctx.lineTo(2, -13); sctx.lineTo(-16, -9); sctx.lineTo(-9, 0); sctx.lineTo(-16, 9); sctx.lineTo(2, 13);
        sctx.closePath(); sctx.fill();
        sctx.strokeStyle = '#fb923c'; sctx.lineWidth = 2.1; sctx.stroke();
        sctx.fillStyle = '#fde047'; sctx.beginPath(); sctx.arc(2, 0, 4.2, 0, Math.PI * 2); sctx.fill();
      } else if (type === 'aegis_pair') {
        sctx.fillStyle = 'rgba(12, 34, 68, 0.94)';
        sctx.beginPath();
        sctx.moveTo(18, -8); sctx.lineTo(18, 8); sctx.lineTo(-12, 14); sctx.lineTo(-16, 0); sctx.lineTo(-12, -14);
        sctx.closePath(); sctx.fill();
        sctx.strokeStyle = '#60a5fa'; sctx.lineWidth = 2.1; sctx.stroke();
      } else {
        this._procArchetypeCache.set(type, null);
        return null;
      }
      this._procArchetypeCache.set(type, c);
      return c;
    } catch (_) {
      return null;
    }
  }

  _renderEnemies(ctx, enemies, isFinalStretch = false) {
    // Draw energy tethers linking active Aegis Pair units
    const aegisUnits = enemies.filter((u) => u && u.type === 'aegis_pair' && u.hp > 0);
    if (aegisUnits.length >= 2) {
      ctx.save();
      ctx.strokeStyle = 'rgba(96, 165, 250, 0.62)';
      ctx.lineWidth = 2.2;
      ctx.setLineDash([8, 5]);
      for (let i = 0; i + 1 < aegisUnits.length; i += 2) {
        const a = aegisUnits[i];
        const b = aegisUnits[i + 1];
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.restore();
    }
    for (const e of enemies) {
      if (isFinalStretch && e.type !== 'asteroid') {
        const fPulse = 0.5 + 0.5 * Math.sin((performance.now ? performance.now() : Date.now()) * 0.012 + (e.x || 0) * 0.05);
        ctx.save();
        ctx.strokeStyle = `rgba(56, 242, 255, ${(0.35 + fPulse * 0.45).toFixed(2)})`;
        ctx.lineWidth = 1.8;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.arc(e.x, e.y, (e.radius || 16) + 9 + fPulse * 3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      // Charger laser sight telegraph line (0.8s warning before dash)
      if (e.type === 'charger' && e.state === 'telegraph') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const pulse = 0.5 + 0.5 * Math.sin(e.age * 36);
        const warnProg = Math.max(0, 1 - e.stateTimer / (e.telegraphDuration || 0.8));

        // Concentric charging warning pulse before beam lock
        const ringR = 8 + warnProg * 26;
        const chargeBeat = 0.5 + 0.5 * Math.sin(e.age * 28);
        if (warnProg < 0.72 && typeof ctx.createRadialGradient === 'function') {
          const cg = ctx.createRadialGradient(e.x, e.y, 2, e.x, e.y, 18 + chargeBeat * 10);
          cg.addColorStop(0, 'rgba(255, 190, 120, 0.72)');
          cg.addColorStop(0.55, 'rgba(255, 56, 92, 0.34)');
          cg.addColorStop(1, 'rgba(255, 56, 92, 0)');
          ctx.fillStyle = cg;
          ctx.beginPath();
          ctx.arc(e.x, e.y, 18 + chargeBeat * 10, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.strokeStyle = `rgba(255, 56, 92, ${0.4 + 0.6 * (1 - warnProg)})`;
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.arc(e.x, e.y, ringR, 0, Math.PI * 2);
        ctx.stroke();

        // Pulsing directional attack beam
        ctx.strokeStyle = `rgba(255, 56, 92, ${0.45 + 0.55 * pulse})`;
        ctx.lineWidth = 2.2 + warnProg * 2.4;
        ctx.setLineDash([12, 6]);
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        const ex = e.x + Math.cos(e.chargeAngle) * 1400;
        const ey = e.y + Math.sin(e.chargeAngle) * 1400;
        ctx.lineTo(ex, ey);
        ctx.stroke();

        // Locked laser core + muzzle lock flash in final 0.35s
        if (e.stateTimer <= 0.35) {
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.6;
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.moveTo(e.x, e.y);
          ctx.lineTo(ex, ey);
          ctx.stroke();
          ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
          ctx.beginPath();
          ctx.arc(e.x, e.y, 5.5 + (0.35 - e.stateTimer) * 8, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Sniper & Rail Battery laser sight telegraph line (warning before rail shot)
      if ((e.type === 'sniper' || e.type === 'rail_battery') && e.state === 'telegraph') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const pulse = 0.5 + 0.5 * Math.sin(e.age * 38);
        const warnProg = Math.max(0, 1 - e.stateTimer / (e.telegraphDuration || 1.0));

        // Rhythmic muzzle charge pulse before rail lock
        const chargeBeat = 0.5 + 0.5 * Math.sin(e.age * 26);
        if (typeof ctx.createRadialGradient === 'function') {
          const sg = ctx.createRadialGradient(e.x, e.y, 2, e.x, e.y, 16 + chargeBeat * 12);
          sg.addColorStop(0, e.stateTimer <= 0.4 ? 'rgba(255, 255, 255, 0.82)' : 'rgba(254, 202, 202, 0.72)');
          sg.addColorStop(0.55, 'rgba(239, 68, 68, 0.36)');
          sg.addColorStop(1, 'rgba(239, 68, 68, 0)');
          ctx.fillStyle = sg;
          ctx.beginPath();
          ctx.arc(e.x, e.y, 16 + chargeBeat * 12, 0, Math.PI * 2);
          ctx.fill();
        }

        // Converging reticle warning ring
        const ringR = Math.max(8, 38 * (1 - warnProg));
        ctx.strokeStyle = `rgba(239, 68, 68, ${0.6 + 0.4 * pulse})`;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(e.x, e.y, ringR, 0, Math.PI * 2);
        ctx.stroke();

        // Pulsing warning rail ray
        ctx.strokeStyle = `rgba(239, 68, 68, ${0.5 + 0.5 * pulse})`;
        ctx.lineWidth = 2.0 + warnProg * 2.2;
        ctx.setLineDash([14, 5]);
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        const ex = e.x + Math.cos(e.aimAngle) * 1600;
        const ey = e.y + Math.sin(e.aimAngle) * 1600;
        ctx.lineTo(ex, ey);
        ctx.stroke();

        // Locked rail core in final 0.4s
        if (e.stateTimer <= 0.4) {
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.8;
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.moveTo(e.x, e.y);
          ctx.lineTo(ex, ey);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Heavy/Artillery/Shielded/Elite pre-fire red warning telegraph ring
      if (e.preFireWarn) {
        ctx.save();
        const wPulse = 0.6 + 0.4 * Math.sin((e.age || 0) * 34);
        ctx.globalAlpha = wPulse;
        ctx.strokeStyle = '#ff2d4a';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(e.x, e.y, (e.radius || 18) + 14 + wPulse * 3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#ff2d4a';
        ctx.font = '900 13px "JetBrains Mono", Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('!', e.x, e.y - (e.radius || 18) - 18);
        ctx.restore();
      }

      // Shared FSM telegraph visual indicator ('dive' | 'burst' | 'beam' | 'ring')
      if (e.isTelegraphing && e.telegraphTimer > 0) {
        const dur = Math.max(0.15, e.telegraphDuration || 0.36);
        const prog = Math.max(0, Math.min(1, 1 - e.telegraphTimer / dur));
        const pulse = 0.5 + 0.5 * Math.sin((e.age || 0) * 32);
        const tCol = e.glowColor || '#ff385c';
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = tCol;
        ctx.globalAlpha = 0.35 + prog * 0.55;
        ctx.lineWidth = 2 + prog * 2;
        ctx.beginPath();
        ctx.arc(e.x, e.y, (e.radius || 16) + 8 + pulse * 4 + (e.telegraphType === 'ring' ? prog * 18 : 0), 0, Math.PI * 2);
        ctx.stroke();

        if (e.telegraphType === 'dive' && typeof e.diveTargetAngle === 'number') {
          ctx.setLineDash([7, 5]);
          ctx.beginPath();
          ctx.moveTo(e.x, e.y);
          ctx.lineTo(
            e.x + Math.cos(e.diveTargetAngle) * (70 + prog * 55),
            e.y + Math.sin(e.diveTargetAngle) * (70 + prog * 55)
          );
          ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.restore();
      }

      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.rotate(e.angle);
      if (e.scalePulse && e.scalePulse !== 1) {
        ctx.scale(e.scalePulse, e.scalePulse);
      }
      e.warp?.applyTransform(ctx, e.color);
      if (e.type === 'phase_enemy' && e.isPhased) {
        ctx.globalAlpha = 0.36;
      }
      // Subtle per-wave rank aura so every new wave's stronger enemies look visibly evolved
      if ((e.waveTier || 1) >= 2 && e.type !== 'asteroid' && e.waveAccent) {
        ctx.save();
        const tierR = (e.radius || 16) + 5;
        ctx.globalAlpha = 0.28 + Math.min(0.28, (e.waveTier - 1) * 0.03);
        ctx.strokeStyle = e.waveAccent;
        ctx.lineWidth = 1.4;
        ctx.setLineDash([5, 6]);
        ctx.beginPath();
        ctx.arc(0, 0, tierR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }
      // Realistic alien biomechanical armor base with luminous high-tech accents
      ctx.globalCompositeOperation = 'source-over';

      if (e.type === 'commander') {
        ctx.save();
        ctx.strokeStyle = 'rgba(253, 224, 71, 0.24)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.arc(0, 0, e.buffRadius || 175, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      } else if (e.type === 'mirror_drone' && Array.isArray(e.decoyOffsets)) {
        ctx.save();
        ctx.globalAlpha = 0.34;
        ctx.strokeStyle = '#67e8f9';
        for (const off of e.decoyOffsets) {
          ctx.beginPath();
          ctx.moveTo(off.dx + 10, off.dy);
          ctx.lineTo(off.dx - 8, off.dy - 8);
          ctx.lineTo(off.dx - 8, off.dy + 8);
          ctx.closePath();
          ctx.stroke();
        }
        ctx.restore();
      }

      const hitFlashMode = Storage.getHitFlashMode?.() || 'full';
      const showEnemyFlash = hitFlashMode !== 'off' && e.hitFlash > 0;
      const flashCol = e.hitFlashColor || '#ffffff';
      const flashAlphaScale = hitFlashMode === 'low' ? 0.5 : 1.0;
      const color = showEnemyFlash ? flashCol : e.color;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.9;

      // M3: Subtle dark-halo silhouette contrast separation over bright planets/nebulas
      if (e.type !== 'asteroid') {
        const hcEnemies = Boolean(Storage.getHighContrastShots?.());
        const haloR = (e.radius || 16) + (hcEnemies ? 5 : 2);
        ctx.save();
        ctx.fillStyle = hcEnemies ? 'rgba(2, 6, 18, 0.72)' : 'rgba(3, 7, 18, 0.44)';
        ctx.beginPath();
        ctx.arc(0, 0, haloR, 0, Math.PI * 2);
        ctx.fill();
        if (hcEnemies) {
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
          ctx.lineWidth = 1.4;
          ctx.stroke();
        }
        ctx.restore();
      }

      // Ambient alien thruster plasma wake (zero-allocation dual ion plume)
      if (e.type !== 'asteroid') {
        const thrLen = e.type === 'heavy' ? 14 : e.type === 'charger' ? 12 : 8;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.55;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(-9, -3);
        ctx.lineTo(-10 - thrLen, 0);
        ctx.lineTo(-9, 3);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 0.9;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(-9, -1.5);
        ctx.lineTo(-9 - thrLen * 0.52, 0);
        ctx.lineTo(-9, 1.5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      const enemySpriteMap = {
        scout: { key: 'enemy-scout', size: e.isElite ? 54 : 44 },
        swarmer: { key: 'enemy-swarmer', size: e.isElite ? 48 : 38 },
        splitter: { key: 'enemy-swarmer', size: e.isElite ? 54 : 44 },
        heavy: { key: 'enemy-heavy', size: e.isElite ? 76 : 64 },
        artillery: { key: 'enemy-crystal', size: e.isElite ? 64 : 54 },
        mirror_drone: { key: 'enemy-crystal', size: e.isElite ? 58 : 48 },
        commander: { key: 'enemy-crystal', size: e.isElite ? 66 : 56 },
        charger: { key: 'elite-blade', size: e.isElite ? 66 : 54 },
        phase_enemy: { key: 'elite-blade', size: e.isElite ? 60 : 50 },
        sniper: { key: 'elite-sniper', size: e.isElite ? 68 : 56 },
        shielded: { key: 'elite-shield', size: e.isElite ? 68 : 58 },
        repair_drone: { key: 'elite-shield', size: e.isElite ? 56 : 46 },
        bomber: { key: 'enemy-bomber', size: e.isElite ? 66 : 54 },
        burner: { key: 'enemy-bomber', size: e.isElite ? 62 : 52 },
        mine_layer: { key: 'enemy-bomber', size: e.isElite ? 62 : 52 },
      };
      const eSpecRaw =
        e.type === 'carrier' && !e.detonatesOnDeath
          ? { key: 'boss-carrier', size: e.isElite ? 82 : 70 }
          : enemySpriteMap[e.type];
      const portraitEnemyScale = (this.height > this.width && this.width < 560) ? 1.16 : 1.0;
      const eSpec = eSpecRaw ? { ...eSpecRaw, size: Math.round(eSpecRaw.size * portraitEnemyScale) } : null;
      const drewEnemySprite =
        eSpec &&
        this._drawCombatSprite(
          ctx,
          eSpec.key,
          0,
          0,
          eSpec.size,
          eSpec.size,
          Math.PI * 0.5,
          showEnemyFlash,
          flashCol,
          flashAlphaScale
        );

      if (drewEnemySprite) {
        if ((e.type === 'heavy' || e.type === 'shielded') && (e.shieldHp || 0) > 0) {
          const shieldAlpha = e.type === 'shielded'
            ? Math.min(1.0, 0.35 + (e.shieldHp / (e.shieldMaxHp || 70)) * 0.65)
            : 0.88;
          ctx.save();
          ctx.strokeStyle = `rgba(88, 216, 255, ${shieldAlpha})`;
          ctx.lineWidth = 3.2;
          ctx.beginPath();
          ctx.arc(0, 0, (e.radius || 20) + 7, -Math.PI * 0.42, Math.PI * 0.42);
          ctx.stroke();
          ctx.restore();
        }
        if (e.type === 'phase_enemy') {
          ctx.strokeStyle = e.isPhased ? '#38f2ff' : '#c084fc';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(0, 0, (e.radius || 16) + 4, e.age * 2, e.age * 2 + Math.PI * 1.4);
          ctx.stroke();
        }
        if (e.type === 'repair_drone') {
          ctx.fillStyle = '#34d399';
          ctx.fillRect(-5, -1.8, 10, 3.6);
          ctx.fillRect(-1.8, -5, 3.6, 10);
        }
      } else if (e.type === 'scout') {
        // Drift Scout (Fast, low HP): amber-orange & obsidian cyber-scout with bright cyan optic visor (Image spec)
        ctx.save();
        ctx.rotate(Math.PI / 2);
        this._drawArmoredVillainSprite(ctx, 'drift_scout', 0, 0, e.isElite ? 0.56 : 0.48, e.age || 0, showEnemyFlash, flashCol);
        ctx.restore();
      } else if (e.type === 'swarmer') {
        // Alien Bio-Stinger: dark chitin-titanium twin scythe wings + pulsing violet-pink reactor
        const g = ctx.createLinearGradient(16, -8, -12, 8);
        g.addColorStop(0, '#4c1d95');
        g.addColorStop(0.5, '#240b36');
        g.addColorStop(1, '#0f0718');
        ctx.fillStyle = showEnemyFlash ? flashCol : g;
        ctx.beginPath();
        ctx.moveTo(16, -3.2);
        ctx.lineTo(6, -2.2);
        ctx.lineTo(-10, -12);
        ctx.lineTo(-13, -5);
        ctx.lineTo(-7, 0);
        ctx.lineTo(-13, 5);
        ctx.lineTo(-10, 12);
        ctx.lineTo(6, 2.2);
        ctx.lineTo(16, 3.2);
        ctx.lineTo(8.5, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#f9a8d4';
        ctx.beginPath();
        ctx.arc(0, 0, 2.8, 0, Math.PI * 2);
        ctx.fill();
      } else if (e.type === 'charger') {
        // Starbreaker Viper Interceptor: forward-swept obsidian-crimson intake blades & forked prow
        const g = ctx.createLinearGradient(22, -16, -15, 16);
        g.addColorStop(0, '#881337');
        g.addColorStop(0.5, '#3b0719');
        g.addColorStop(1, '#0f0308');
        ctx.fillStyle = showEnemyFlash ? flashCol : g;
        ctx.beginPath();
        ctx.moveTo(22.5, -5.2);
        ctx.lineTo(13, -7.2);
        ctx.lineTo(16, -14.5);
        ctx.lineTo(2, -16.5);
        ctx.lineTo(-13, -12.5);
        ctx.lineTo(-9.5, -4.8);
        ctx.lineTo(-16, 0);
        ctx.lineTo(-9.5, 4.8);
        ctx.lineTo(-13, 12.5);
        ctx.lineTo(2, 16.5);
        ctx.lineTo(16, 14.5);
        ctx.lineTo(13, 7.2);
        ctx.lineTo(22.5, 5.2);
        ctx.lineTo(11, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Swept crimson intake edges & dual core vents
        ctx.strokeStyle = e.isElite ? '#f472b6' : '#fb7185';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(15, -13);
        ctx.lineTo(-6, -11);
        ctx.moveTo(15, 13);
        ctx.lineTo(-6, 11);
        ctx.stroke();

        ctx.fillStyle = e.isElite ? '#f472b6' : '#ff8fa3';
        ctx.fillRect(-12, -8, 5, 2.5);
        ctx.fillRect(-12, 5.5, 5, 2.5);
        ctx.fillStyle = '#fff1f2';
        ctx.fillRect(5, -1.3, 6.5, 2.6);
      } else if (e.type === 'heavy') {
        // Aether Brute (High HP): royal purple & gold spiked-pauldron juggernaut + Aegis frontal shield (Image spec)
        ctx.save();
        ctx.rotate(Math.PI / 2);
        this._drawArmoredVillainSprite(ctx, 'aether_brute', 0, 0, e.isElite ? 0.78 : 0.68, e.age || 0, showEnemyFlash, flashCol);
        ctx.restore();
        if ((e.shieldHp || 0) > 0) {
          ctx.strokeStyle = 'rgba(56, 242, 255, 0.88)';
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.arc(4, 0, (e.radius || 22) + 6, -0.9, 0.9);
          ctx.stroke();
        }
      } else if (e.type === 'artillery') {
        // Void Turret (Area control): floating obsidian-violet sentry over neon purple rune pedestal (Image spec)
        ctx.save();
        ctx.rotate(Math.PI / 2);
        this._drawArmoredVillainSprite(ctx, 'void_turret', 0, 0, e.isElite ? 0.68 : 0.60, e.age || 0, showEnemyFlash, flashCol);
        ctx.restore();
        ctx.save();
        ctx.rotate(e.ringRot || 0);
        ctx.strokeStyle = '#c084fc';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(0, 0, 15, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (e.type === 'carrier' && !e.detonatesOnDeath) {
        // Aetherna Gilded Carrier Mothership: wide amber-bronze deck + dual lit fighter launch hangars
        const g = ctx.createLinearGradient(24, -22, -22, 22);
        g.addColorStop(0, '#92400e');
        g.addColorStop(0.5, '#451a03');
        g.addColorStop(1, '#1c0b02');
        ctx.fillStyle = showEnemyFlash ? flashCol : g;
        ctx.beginPath();
        ctx.moveTo(24, -7);
        ctx.lineTo(24, 7);
        ctx.lineTo(10, 21);
        ctx.lineTo(-16, 22);
        ctx.lineTo(-22, 11);
        ctx.lineTo(-14, 5);
        ctx.lineTo(-14, -5);
        ctx.lineTo(-22, -11);
        ctx.lineTo(-16, -22);
        ctx.lineTo(10, -21);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Twin glowing drone hangar bays
        ctx.fillStyle = 'rgba(0, 240, 255, 0.35)';
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 1.25;
        ctx.fillRect(-9, -17, 21, 7.5);
        ctx.strokeRect(-9, -17, 21, 7.5);
        ctx.fillRect(-9, 9.5, 21, 7.5);
        ctx.strokeRect(-9, 9.5, 21, 7.5);

        // Central gilded command bridge & reactor jewel
        ctx.fillStyle = '#fde68a';
        ctx.beginPath();
        ctx.arc(1, 0, 4.4, 0, Math.PI * 2);
        ctx.fill();
      } else if (e.type === 'carrier' || e.type === 'mine') {
        // Volatile Plasma Pod: armored containment hexagon + rotating amber stabilizer fins
        const pulse = 1 + 0.14 * Math.sin(e.pulsePhase || (e.age * 4));
        ctx.fillStyle = 'rgba(54, 30, 8, 0.9)';
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const r = 13 * pulse;
          if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = '#ffbe4d';
        ctx.lineWidth = 2.0;
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2 + (e.age * 1.5);
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * 10, Math.sin(a) * 10);
          ctx.lineTo(Math.cos(a) * (17 * pulse), Math.sin(a) * (17 * pulse));
          ctx.stroke();
        }
        ctx.fillStyle = '#fffbeb';
        ctx.beginPath();
        ctx.arc(0, 0, 4, 0, Math.PI * 2);
        ctx.fill();
      } else if (e.type === 'splitter') {
        // Twin-Hull Escort Frigate: dual armored hulls + glowing energy bridge
        ctx.fillStyle = 'rgba(34, 18, 58, 0.9)';
        for (const side of [-9, 9]) {
          ctx.beginPath();
          ctx.moveTo(14, side);
          ctx.lineTo(2, side - 4.5);
          ctx.lineTo(-12, side - 3.5);
          ctx.lineTo(-10, side + 3.5);
          ctx.lineTo(2, side + 4.5);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        ctx.strokeStyle = '#c084fc';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(-2, -6);
        ctx.lineTo(3, 0);
        ctx.lineTo(-2, 6);
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(1, 0, 3, 0, Math.PI * 2);
        ctx.fill();
      } else if (e.type === 'sniper') {
        // AI-War Phantom Stealth Rail Interceptor: elongated shadow needle, split triple fins & optic halo
        ctx.fillStyle = showEnemyFlash ? flashCol : 'rgba(30, 8, 24, 0.94)';
        ctx.beginPath();
        ctx.moveTo(25, 0);
        ctx.lineTo(6, -3.5);
        ctx.lineTo(-12, -12.5);
        ctx.lineTo(-16, -6.5);
        ctx.lineTo(-9, -2);
        ctx.lineTo(-16, 0);
        ctx.lineTo(-9, 2);
        ctx.lineTo(-16, 6.5);
        ctx.lineTo(-12, 12.5);
        ctx.lineTo(6, 3.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = '#f43f5e';
        ctx.lineWidth = 1.9;
        ctx.beginPath();
        ctx.moveTo(4, 0);
        ctx.lineTo(27, 0);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(244, 63, 94, 0.6)';
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.arc(2, 0, 5.2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#ffe4e6';
        ctx.beginPath();
        ctx.arc(2, 0, 2.4, 0, Math.PI * 2);
        ctx.fill();
      } else if (e.type === 'asteroid') {
        // Shaded Basalt Space Asteroid with rim bevel & impact craters
        ctx.fillStyle = 'rgba(51, 65, 85, 0.72)';
        ctx.beginPath();
        if (e.facets && e.facets.length > 0) {
          ctx.moveTo(e.facets[0].x, e.facets[0].y);
          for (let i = 1; i < e.facets.length; i++) {
            ctx.lineTo(e.facets[i].x, e.facets[i].y);
          }
          ctx.closePath();
        } else {
          ctx.arc(0, 0, e.radius, 0, Math.PI * 2);
        }
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(-e.radius * 0.3, -e.radius * 0.22, e.radius * 0.24, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(e.radius * 0.26, e.radius * 0.26, e.radius * 0.17, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (e.type === 'shielded') {
        // Aegis Bulwark Frigate: armored broadhead prow + emitter pylons + forward energy shield
        ctx.fillStyle = 'rgba(12, 34, 62, 0.92)';
        ctx.beginPath();
        ctx.moveTo(19, 0);
        ctx.lineTo(7, -11);
        ctx.lineTo(-10, -16);
        ctx.lineTo(-15, -10);
        ctx.lineTo(-9, 0);
        ctx.lineTo(-15, 10);
        ctx.lineTo(-10, 16);
        ctx.lineTo(7, 11);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Inner armored deck + reactor core
        ctx.fillStyle = 'rgba(30, 64, 110, 0.85)';
        ctx.fillRect(-7, -5, 14, 10);
        ctx.fillStyle = '#58d8ff';
        ctx.beginPath();
        ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
        ctx.fill();

        // Frontal active shield arc
        if (e.shieldHp > 0) {
          const shieldAlpha = Math.min(1.0, 0.35 + (e.shieldHp / (e.shieldMaxHp || 70)) * 0.65);
          ctx.save();
          ctx.strokeStyle = `rgba(88, 216, 255, ${shieldAlpha})`;
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.arc(0, 0, e.radius + 8, -Math.PI * 0.42, Math.PI * 0.42);
          ctx.stroke();

          ctx.strokeStyle = `rgba(186, 230, 253, ${shieldAlpha * 0.5})`;
          ctx.lineWidth = 7.0;
          ctx.stroke();
          ctx.restore();
        }
      } else if (e.type === 'repair_drone') {
        ctx.fillStyle = 'rgba(16, 65, 48, 0.9)';
        ctx.beginPath();
        ctx.arc(0, 0, e.radius * 0.85, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#34d399';
        ctx.fillRect(-6, -2, 12, 4);
        ctx.fillRect(-2, -6, 4, 12);
      } else if (e.type === 'bomber' || e.type === 'burner' || e.type === 'mine_layer') {
        ctx.fillStyle = 'rgba(42, 16, 28, 0.92)';
        ctx.beginPath();
        ctx.moveTo(18, 0);
        ctx.lineTo(4, -15);
        ctx.lineTo(-14, -11);
        ctx.lineTo(-10, 0);
        ctx.lineTo(-14, 11);
        ctx.lineTo(4, 15);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(0, 0, 5, 0, Math.PI * 2);
        ctx.fill();
      } else if (e.type === 'commander') {
        // Support Officer Command Frigate: gilded crown wings & buff spire
        ctx.fillStyle = showEnemyFlash ? flashCol : 'rgba(46, 30, 6, 0.94)';
        ctx.beginPath();
        ctx.moveTo(20, 0);
        ctx.lineTo(6, -10);
        ctx.lineTo(-8, -18);
        ctx.lineTo(-14, -10);
        ctx.lineTo(-9, 0);
        ctx.lineTo(-14, 10);
        ctx.lineTo(-8, 18);
        ctx.lineTo(6, 10);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fde047';
        ctx.fillRect(-5, -3.5, 10, 7);
        ctx.beginPath();
        ctx.arc(4, 0, 4, 0, Math.PI * 2);
        ctx.fill();
      } else if (e.type === 'phase_enemy') {
        // Evasive Phase Stalker: split amethyst stealth boomerang + shifting phase ring
        ctx.fillStyle = showEnemyFlash ? flashCol : 'rgba(32, 10, 58, 0.9)';
        ctx.beginPath();
        ctx.moveTo(19, 0);
        ctx.lineTo(-2, -14);
        ctx.lineTo(-14, -11);
        ctx.lineTo(-7, 0);
        ctx.lineTo(-14, 11);
        ctx.lineTo(-2, 14);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = e.isPhased ? '#38f2ff' : '#c084fc';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(0, 0, 9, e.age * 2, e.age * 2 + Math.PI * 1.4);
        ctx.stroke();
      } else if (e.type === 'mirror_drone') {
        // Mirror Decoy Prism: holographic twin-faceted diamond delta
        ctx.fillStyle = showEnemyFlash ? flashCol : 'rgba(10, 44, 64, 0.88)';
        ctx.beginPath();
        ctx.moveTo(18, 0);
        ctx.lineTo(0, -12);
        ctx.lineTo(-14, -6);
        ctx.lineTo(-8, 0);
        ctx.lineTo(-14, 6);
        ctx.lineTo(0, 12);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = '#67e8f9';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(10, 0);
        ctx.lineTo(-6, -7);
        ctx.moveTo(10, 0);
        ctx.lineTo(-6, 7);
        ctx.stroke();
      } else if (e.type === 'pulse_beacon') {
        // Pulsing cyan core + rotating concentric resonator ring
        const pulse = 0.5 + 0.5 * Math.sin((e.age || 0) * 6);
        ctx.fillStyle = showEnemyFlash ? flashCol : 'rgba(8, 36, 56, 0.92)';
        ctx.beginPath();
        ctx.arc(0, 0, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#22d3ee';
        ctx.lineWidth = 2.0;
        ctx.stroke();
        ctx.strokeStyle = `rgba(34, 211, 238, ${0.35 + pulse * 0.5})`;
        ctx.lineWidth = 1.4;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.arc(0, 0, 20 + pulse * 4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#e0f2fe';
        ctx.beginPath();
        ctx.arc(0, 0, 4.5 + pulse * 1.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (e.type === 'gravity_anchor') {
        // Dark purple gravity well + orbiting violet containment lobes
        const swirl = (e.age || 0) * 2.4;
        ctx.save();
        ctx.strokeStyle = 'rgba(168, 85, 247, 0.34)';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.arc(0, 0, 32, swirl, swirl + Math.PI * 1.7);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
        ctx.fillStyle = showEnemyFlash ? flashCol : 'rgba(30, 12, 54, 0.95)';
        ctx.beginPath();
        ctx.arc(0, 0, 15, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#a855f7';
        ctx.lineWidth = 2.2;
        ctx.stroke();
        ctx.fillStyle = '#d8b4fe';
        ctx.beginPath();
        ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (['fractal_mite', 'rail_battery', 'swarm_queen', 'solar_flare', 'aegis_pair'].includes(e.type) && !showEnemyFlash && this._getProceduralArchetypeSprite(e.type)) {
        const cachedArch = this._getProceduralArchetypeSprite(e.type);
        ctx.drawImage(cachedArch, -cachedArch.width * 0.5, -cachedArch.height * 0.5);
        if (e.type === 'aegis_pair') {
          ctx.strokeStyle = '#93c5fd';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(2, 0, (e.radius || 18) + 4, -Math.PI * 0.4, Math.PI * 0.4);
          ctx.stroke();
        }
      } else if (e.type === 'rail_battery') {
        // Crimson heavy railgun turret platform
        ctx.fillStyle = showEnemyFlash ? flashCol : 'rgba(48, 10, 22, 0.94)';
        ctx.beginPath();
        ctx.moveTo(22, -4);
        ctx.lineTo(22, 4);
        ctx.lineTo(-10, 13);
        ctx.lineTo(-16, 0);
        ctx.lineTo(-10, -13);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#f43f5e';
        ctx.lineWidth = 2.1;
        ctx.stroke();
        ctx.fillStyle = '#fda4af';
        ctx.fillRect(4, -2, 16, 4);
      } else if (e.type === 'swarm_queen') {
        // Magenta hive queen + twin glowing birth portals
        ctx.fillStyle = showEnemyFlash ? flashCol : 'rgba(54, 10, 42, 0.92)';
        ctx.beginPath();
        ctx.moveTo(20, 0);
        ctx.lineTo(4, -17);
        ctx.lineTo(-16, -11);
        ctx.lineTo(-11, 0);
        ctx.lineTo(-16, 11);
        ctx.lineTo(4, 17);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#ec4899';
        ctx.lineWidth = 2.2;
        ctx.stroke();
        for (const side of [-10, 10]) {
          ctx.fillStyle = '#f9a8d4';
          ctx.beginPath();
          ctx.arc(-4, side, 3.6, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (e.type === 'fractal_mite') {
        // Crystalline emerald diamond shard
        ctx.fillStyle = showEnemyFlash ? flashCol : 'rgba(8, 46, 36, 0.92)';
        ctx.beginPath();
        ctx.moveTo(14, 0);
        ctx.lineTo(0, -10);
        ctx.lineTo(-12, 0);
        ctx.lineTo(0, 10);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#34d399';
        ctx.lineWidth = 1.9;
        ctx.stroke();
        ctx.fillStyle = '#a7f3d0';
        ctx.beginPath();
        ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (e.type === 'solar_flare') {
        // Flame-swept solar raider
        ctx.fillStyle = showEnemyFlash ? flashCol : 'rgba(58, 22, 6, 0.94)';
        ctx.beginPath();
        ctx.moveTo(19, 0);
        ctx.lineTo(2, -13);
        ctx.lineTo(-16, -9);
        ctx.lineTo(-9, 0);
        ctx.lineTo(-16, 9);
        ctx.lineTo(2, 13);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#fb923c';
        ctx.lineWidth = 2.1;
        ctx.stroke();
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(2, 0, 4.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (e.type === 'aegis_pair') {
        // Paired broad-plate cyan-blue escort with twin shield pylons
        ctx.fillStyle = showEnemyFlash ? flashCol : 'rgba(12, 34, 68, 0.94)';
        ctx.beginPath();
        ctx.moveTo(18, -8);
        ctx.lineTo(18, 8);
        ctx.lineTo(-12, 14);
        ctx.lineTo(-16, 0);
        ctx.lineTo(-12, -14);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#60a5fa';
        ctx.lineWidth = 2.1;
        ctx.stroke();
        ctx.strokeStyle = '#93c5fd';
        ctx.beginPath();
        ctx.arc(2, 0, (e.radius || 18) + 4, -Math.PI * 0.4, Math.PI * 0.4);
        ctx.stroke();
      } else {
        // Orbiter rotating diamond ring
        ctx.fillStyle = 'rgba(255, 184, 56, 0.16)';
        ctx.beginPath();
        ctx.moveTo(16, 0);
        ctx.lineTo(0, -14);
        ctx.lineTo(-16, 0);
        ctx.lineTo(0, 14);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Elite Mini-Boss visual indicator: Distinct Affix Silhouettes + Golden Crown & Title Badge
      if (e.isElite) {
        ctx.save();
        const pulse = 0.5 + 0.5 * Math.sin(e.age * 6);

        // 1. Affix-Specific Visual Language (Shielded / Volatile / Splitter / Haste)
        if (e.eliteAffix === 'SHIELDED') {
          ctx.strokeStyle = `rgba(56, 242, 255, ${0.58 + 0.35 * pulse})`;
          ctx.lineWidth = 2.4;
          const shR = e.radius + 11;
          ctx.beginPath();
          for (let i = 0; i < 6; i++) {
            const a = (i * Math.PI) / 3 - e.age * 1.1;
            const sx = Math.cos(a) * shR;
            const sy = Math.sin(a) * shR;
            if (i === 0) ctx.moveTo(sx, sy);
            else ctx.lineTo(sx, sy);
          }
          ctx.closePath();
          ctx.stroke();
        } else if (e.eliteAffix === 'VOLATILE') {
          ctx.fillStyle = '#fb923c';
          for (let sp = 0; sp < 4; sp++) {
            const sa = e.age * 5.2 + (sp * Math.PI) / 2;
            const sr = e.radius + 7 + Math.sin(e.age * 12 + sp) * 2.5;
            ctx.beginPath();
            ctx.arc(Math.cos(sa) * sr, Math.sin(sa) * sr, 2.5, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (e.eliteAffix === 'SPLITTER') {
          ctx.strokeStyle = 'rgba(192, 132, 252, 0.85)';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(-e.radius * 0.6, -e.radius * 0.35);
          ctx.lineTo(0, 0);
          ctx.lineTo(e.radius * 0.6, e.radius * 0.4);
          ctx.moveTo(-e.radius * 0.4, e.radius * 0.45);
          ctx.lineTo(0, 0);
          ctx.lineTo(e.radius * 0.5, -e.radius * 0.45);
          ctx.stroke();
        } else if (e.eliteAffix === 'HASTE') {
          ctx.strokeStyle = `rgba(66, 255, 158, ${0.48 + 0.38 * pulse})`;
          ctx.lineWidth = 1.8;
          for (let tr = 1; tr <= 2; tr++) {
            const tx = -e.radius - tr * 7;
            ctx.beginPath();
            ctx.moveTo(tx + 5, -7);
            ctx.lineTo(tx, 0);
            ctx.lineTo(tx + 5, 7);
            ctx.stroke();
          }
        }

        // 2. Glowing outer energy corona / aura
        ctx.strokeStyle = `rgba(250, 204, 21, ${0.45 + 0.35 * pulse})`;
        ctx.lineWidth = 2.2;
        const hexR = e.radius + 8;
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3 + e.age * 1.5;
          const hx = Math.cos(a) * hexR;
          const hy = Math.sin(a) * hexR;
          if (i === 0) ctx.moveTo(hx, hy);
          else ctx.lineTo(hx, hy);
        }
        ctx.closePath();
        ctx.stroke();

        // 2. Corner diamond spurs (+ crimson Nightmare spines for Tier 5+ elites)
        const isNightmare = (e.waveTier || 1) >= 5;
        ctx.fillStyle = isNightmare ? '#ff2a85' : '#fde047';
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3 + e.age * 1.5;
          const hx = Math.cos(a) * hexR;
          const hy = Math.sin(a) * hexR;
          ctx.beginPath();
          ctx.arc(hx, hy, isNightmare ? 2.6 : 2.2, 0, Math.PI * 2);
          ctx.fill();
          if (isNightmare) {
            ctx.strokeStyle = '#ff2a85';
            ctx.lineWidth = 1.3;
            ctx.beginPath();
            ctx.moveTo(hx, hy);
            ctx.lineTo(Math.cos(a) * (hexR + 5.5), Math.sin(a) * (hexR + 5.5));
            ctx.stroke();
          }
        }

        // 3. Mini HP Bar above Elite
        const barW = Math.max(34, e.radius * 2 + 8);
        const barH = 3.5;
        const barX = -barW / 2;
        const barY = -e.radius - 16;
        const hpPct = Math.max(0, Math.min(1, e.hp / (e.maxHp || e.hp)));

        ctx.fillStyle = 'rgba(10, 15, 30, 0.85)';
        ctx.fillRect(barX, barY, barW, barH);
        ctx.fillStyle = hpPct > 0.4 ? '#facc15' : '#ef4444';
        ctx.fillRect(barX, barY, barW * hpPct, barH);
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 0.8;
        ctx.strokeRect(barX, barY, barW, barH);

        // 4. Elite title badge + Named Affix pill
        ctx.fillStyle = '#fde047';
        ctx.font = 'bold 9px "JetBrains Mono", Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`★ ${e.eliteTitle || 'ELITE'} ★`, 0, barY - 4);
        if (e.eliteAffix) {
          const affixColors = {
            SHIELDED: '#38f2ff',
            VOLATILE: '#fb923c',
            SPLITTER: '#c084fc',
            HASTE: '#42ff9e',
          };
          const aCol = affixColors[e.eliteAffix] || '#fde047';
          ctx.fillStyle = 'rgba(7, 13, 28, 0.9)';
          ctx.strokeStyle = aCol;
          ctx.lineWidth = 0.85;
          ctx.beginPath();
          this._drawRoundedRect(ctx, -31, barY - 26, 62, 11, 4);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = aCol;
          ctx.font = 'bold 7.2px "JetBrains Mono", Consolas, monospace';
          ctx.textBaseline = 'middle';
          ctx.fillText(e.eliteAffix, 0, barY - 20.5);
        }
        ctx.restore();
      }
      ctx.restore();

      // Horizontal tactical green HP micro-bar beneath damaged regular enemies
      if (!e.isElite && e.maxHp > 0 && e.hp < e.maxHp && e.hp > 0) {
        ctx.save();
        const barW = Math.max(24, (e.radius || 14) * 1.8);
        const barH = 3.2;
        const bx = e.x - barW / 2;
        const by = e.y + (e.radius || 14) + 7;
        const hpPct = Math.max(0, Math.min(1, e.hp / e.maxHp));
        ctx.fillStyle = 'rgba(8, 16, 28, 0.86)';
        ctx.fillRect(bx - 0.5, by - 0.5, barW + 1, barH + 1);
        ctx.fillStyle = hpPct > 0.4 ? '#52e33b' : '#fbbf24';
        ctx.fillRect(bx, by, barW * hpPct, barH);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.6)';
        ctx.lineWidth = 0.7;
        ctx.strokeRect(bx - 0.5, by - 0.5, barW + 1, barH + 1);
        ctx.restore();
      }
    }
  }

  _renderBoss(ctx, boss) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // 0. Boss Rotating / Focused / Telegraph Energy Beams
    if (boss.activeBeams && boss.activeBeams.length > 0) {
      const pulse = 0.55 + 0.45 * Math.sin(boss.age * 24);
      for (const beam of boss.activeBeams) {
        ctx.save();
        if (beam.isTelegraph) {
          ctx.globalAlpha = pulse;
          ctx.strokeStyle = beam.color;
          ctx.lineWidth = beam.width;
          ctx.setLineDash([8, 6]);
          ctx.beginPath();
          ctx.moveTo(beam.startX, beam.startY);
          ctx.lineTo(beam.endX, beam.endY);
          ctx.stroke();
          ctx.setLineDash([]);
        } else {
          ctx.strokeStyle = beam.color;
          ctx.lineWidth = beam.width;
          ctx.beginPath();
          ctx.moveTo(beam.startX, beam.startY);
          ctx.lineTo(beam.endX, beam.endY);
          ctx.stroke();

          // High-energy white laser core
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = beam.width * 0.38;
          ctx.beginPath();
          ctx.moveTo(beam.startX, beam.startY);
          ctx.lineTo(beam.endX, beam.endY);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // 0b. Boss Charge Rush & Ring Telegraphs
    if (boss.chargeState === 'telegraph') {
      ctx.save();
      ctx.strokeStyle = '#ff385c';
      ctx.lineWidth = 2.4;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.moveTo(boss.x, boss.y);
      ctx.lineTo(boss.chargeTargetX, boss.chargeTargetY);
      ctx.stroke();
      ctx.setLineDash([]);

      // Target impact reticle
      ctx.beginPath();
      ctx.arc(boss.chargeTargetX, boss.chargeTargetY, 24, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (boss.ringTelegraphTimer > 0) {
      ctx.save();
      const prog = Math.max(0, 1 - boss.ringTelegraphTimer / 0.7);
      ctx.strokeStyle = `rgba(255, 0, 85, ${0.45 + 0.55 * prog})`;
      ctx.lineWidth = 2.4;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.arc(boss.x, boss.y, boss.radius + 12 + prog * 28, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // 0b2. Aegis Dreadnought Side Bullet-Wall Telegraphs
    if (boss.wallTelegraphs && boss.wallTelegraphs.length > 0) {
      for (const wt of boss.wallTelegraphs) {
        ctx.save();
        const edgeX = wt.fromLeft ? 16 : wt.width - 16;
        const pulse = 0.5 + 0.5 * Math.sin(boss.age * 24);
        ctx.strokeStyle = `rgba(255, 61, 242, ${0.5 + 0.5 * pulse})`;
        ctx.fillStyle = `rgba(255, 61, 242, ${0.25 + 0.35 * pulse})`;
        ctx.lineWidth = 2;
        for (let row = 0; row < wt.rows; row++) {
          if (row === wt.gapRow) continue;
          const sy = wt.startY + row * wt.stepY;
          ctx.beginPath();
          ctx.arc(edgeX, sy, 6, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(edgeX, sy);
          ctx.lineTo(edgeX + (wt.fromLeft ? 48 : -48), sy);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // 0c. Phase 3 Expanding Energy Ring
    if (boss.expandingRing && boss.expandingRing.active) {
      ctx.save();
      ctx.strokeStyle = '#ff0055';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(boss.expandingRing.x, boss.expandingRing.y, boss.expandingRing.radius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 0, 85, 0.35)';
      ctx.lineWidth = 8.0;
      ctx.stroke();
      ctx.restore();
    }

    // 1. Translucent Shield Barrier Dome + Tether Ring when any shield node is alive
    if (boss.activeShieldCount > 0) {
      const shR = boss.shieldOrbitRadius || (boss.radius || 40) + 28;
      if (typeof ctx.createRadialGradient === 'function') {
        const domeGrad = ctx.createRadialGradient(boss.x, boss.y, shR * 0.45, boss.x, boss.y, shR);
        domeGrad.addColorStop(0, 'rgba(56, 242, 255, 0.02)');
        domeGrad.addColorStop(0.78, 'rgba(56, 242, 255, 0.10)');
        domeGrad.addColorStop(1, 'rgba(56, 242, 255, 0.24)');
        ctx.fillStyle = domeGrad;
        ctx.beginPath();
        ctx.arc(boss.x, boss.y, shR, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(56, 242, 255, 0.36)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.arc(boss.x, boss.y, shR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 1b. Boss Phase 2 / Phase 3 Enrage Aura
    if ((boss.phase || 1) >= 2) {
      const isP3 = boss.phase >= 3;
      const ePulse = 0.5 + 0.5 * Math.sin(boss.age * (isP3 ? 14 : 8));
      const eRadius = (boss.radius || 42) + (isP3 ? 24 : 18);
      ctx.save();
      ctx.strokeStyle = isP3
        ? `rgba(255, 45, 110, ${(0.36 + 0.34 * ePulse).toFixed(2)})`
        : `rgba(244, 114, 208, ${(0.22 + 0.2 * ePulse).toFixed(2)})`;
      ctx.lineWidth = isP3 ? 2.6 : 1.8;
      ctx.setLineDash(isP3 ? [12, 8] : [10, 12]);
      ctx.beginPath();
      ctx.arc(boss.x, boss.y, eRadius, -boss.age * 1.4, -boss.age * 1.4 + Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // 2. Destructible orbiting shield nodes with individual micro-HP arc
    for (const node of boss.shieldNodes) {
      if (!node.alive) continue;
      const color = node.hitFlash > 0 ? '#ffffff' : '#38f2ff';
      const nHpRatio = node.maxHp > 0 ? Math.max(0, Math.min(1, (node.hp ?? node.maxHp) / node.maxHp)) : 1;
      ctx.save();
      ctx.translate(node.x, node.y);

      // Unrotated node HP arc
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.72)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, node.radius + 4, -Math.PI * 0.85, -Math.PI * 0.15);
      ctx.stroke();
      ctx.strokeStyle = nHpRatio > 0.45 ? '#38f2ff' : '#fbbf24';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.arc(0, 0, node.radius + 4, -Math.PI * 0.85, -Math.PI * 0.85 + Math.PI * 0.7 * nHpRatio);
      ctx.stroke();

      ctx.rotate(boss.age * 2.5 + node.index);
      ctx.strokeStyle = color;
      ctx.fillStyle = 'rgba(56, 242, 255, 0.2)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        const px = Math.cos(a) * node.radius;
        const py = Math.sin(a) * node.radius;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 2b. Destructible Armored Flank Pods (subParts)
    if (boss.subParts && boss.subParts.length > 0) {
      for (const part of boss.subParts) {
        const px = boss.x + part.xOffset;
        const py = boss.y + part.yOffset;
        ctx.save();
        ctx.translate(px, py);
        if (!part.alive) {
          // Charred destroyed pod mount stub
          ctx.fillStyle = 'rgba(30, 41, 59, 0.72)';
          ctx.strokeStyle = 'rgba(100, 116, 139, 0.45)';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(0, 0, Math.max(6, (part.radius || 15) * 0.55), 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        } else {
          const hpRatio = part.maxHp > 0 ? Math.max(0, Math.min(1, part.hp / part.maxHp)) : 1;
          const charging = (part.fireTimer || 99) < 0.55;
          // Pod HP arc
          ctx.strokeStyle = 'rgba(15, 23, 42, 0.78)';
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.arc(0, 0, part.radius + 4, -Math.PI * 0.85, -Math.PI * 0.15);
          ctx.stroke();
          ctx.strokeStyle = hpRatio > 0.45 ? '#ff9f1c' : '#ff385c';
          ctx.lineWidth = 2.1;
          ctx.beginPath();
          ctx.arc(0, 0, part.radius + 4, -Math.PI * 0.85, -Math.PI * 0.85 + Math.PI * 0.7 * hpRatio);
          ctx.stroke();

          // Strut arm connecting flank pod to boss core
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(-part.xOffset * 0.42, -part.yOffset * 0.4);
          ctx.stroke();

          // Armored weapon pod body
          ctx.fillStyle = part.hitFlash > 0 ? '#ffffff' : charging ? '#fbbf24' : '#334155';
          ctx.strokeStyle = charging ? '#fde047' : '#ff9f1c';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, part.radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#ff385c';
          ctx.beginPath();
          ctx.arc(0, 4, 4.2, 0, Math.PI * 2);
          ctx.fill();
          if (hpRatio <= 0.40) {
            // Weak-point critical brackets cue players to finish off flank pods
            const bR = part.radius + 7;
            ctx.strokeStyle = '#fde047';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(-bR, -bR + 5);
            ctx.lineTo(-bR, -bR);
            ctx.lineTo(-bR + 5, -bR);
            ctx.moveTo(bR - 5, -bR);
            ctx.lineTo(bR, -bR);
            ctx.lineTo(bR, -bR + 5);
            ctx.stroke();
          }
        }
        ctx.restore();
      }
    }

    // 2c. Distinct 6-Theme Silhouette & Phase Transformation Auras (Phase 2+ transforms silhouette)
    {
      const theme = boss.visualTheme || 'aegis_monolith';
      const br = (boss.radius || 42) + 8 + (boss.phase >= 2 ? 4 : 0);
      ctx.save();
      ctx.translate(boss.x, boss.y);
      ctx.strokeStyle = _hexToRgba(boss.accentColor || '#38f2ff', boss.phase >= 2 ? 0.42 : 0.24);
      ctx.lineWidth = boss.phase >= 2 ? 2.0 : 1.3;
      if (theme === 'crimson_lance') {
        const wingR = br * 1.15;
        ctx.beginPath();
        ctx.moveTo(-wingR, -wingR * 0.45);
        ctx.lineTo(0, wingR * 0.62);
        ctx.lineTo(wingR, -wingR * 0.45);
        ctx.stroke();
      } else if (theme === 'void_bloom') {
        const petals = boss.phase >= 2 ? 6 : 4;
        for (let pt = 0; pt < petals; pt++) {
          const a = boss.age * 0.6 + (pt * Math.PI * 2) / petals;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * br * 0.72, Math.sin(a) * br * 0.72, br * 0.28, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else if (theme === 'aegis_monolith') {
        ctx.rotate(boss.age * 0.35);
        ctx.strokeRect(-br * 0.75, -br * 0.75, br * 1.5, br * 1.5);
      } else if (theme === 'echo_mirage') {
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.arc(Math.sin(boss.age * 4) * 5, 0, br, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (theme === 'corona_tyrant') {
        const spikes = 8;
        for (let sp = 0; sp < spikes; sp++) {
          const a = boss.age * 0.9 + (sp * Math.PI * 2) / spikes;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * br * 0.75, Math.sin(a) * br * 0.75);
          ctx.lineTo(Math.cos(a) * (br + 10), Math.sin(a) * (br + 10));
          ctx.stroke();
        }
      } else if (theme === 'singularity_frame') {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
        ctx.beginPath();
        ctx.arc(0, 0, br * 0.48, 0, Math.PI * 2);
        ctx.fill();
        ctx.rotate(-boss.age * 0.8);
        ctx.setLineDash([10, 6]);
        ctx.beginPath();
        ctx.arc(0, 0, br + 4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
    }

    // 2d. Signature Silhouette Crests & 0.65s Charge Telegraph for 50-Boss Catalog Roster
    if (boss.bossConfig?.catalog50) {
      this._renderCatalog50BossCrest(ctx, boss);
    }

    // 3. Dispatch to Specific Boss Archetype Hull Renderer (HD Sprite with procedural fallback)
    const bossSpritePool = [
      { key: 'boss-dreadnought', rot: Math.PI },
      { key: 'boss-carrier', rot: 0 },
      { key: 'boss-leviathan', rot: 0 },
      { key: 'boss-apex', rot: 0 },
    ];
    let bossSpec =
      boss.bossType === 'fractal_warden'
        ? { key: 'boss-apex', rot: 0 }
        : boss.bossType === 'vesper'
          ? { key: 'boss-carrier', rot: 0 }
          : boss.bossType === 'helix'
            ? { key: 'boss-leviathan', rot: 0 }
            : boss.bossType === 'oblivion_rail'
              ? { key: 'boss-dreadnought', rot: Math.PI }
              : null;
    if (!bossSpec) {
      const bIdx = Math.abs(Number(boss.bossConfig?.index ?? boss.bossConfig?.level ?? boss.tier ?? 0)) % bossSpritePool.length;
      bossSpec = bossSpritePool[bIdx];
    }
    const bossS = (boss.radius || 48) / 48;
    const maxBossByViewport = Math.min(220, Math.round(Math.min(this.width * 0.44, this.height * 0.28)));
    const bossSpriteSize = Math.max(112, Math.min(maxBossByViewport, Math.round(178 * bossS)));
    const bossSway = Math.sin(boss.age * 2.2) * 0.03;

    // Layered reactor halo: gives each sector boss a stronger silhouette and
    // makes phase escalation readable without changing collision or damage.
    {
      const accent = boss.accentColor || '#38f2ff';
      const pulse = 1 + Math.sin((boss.age || 0) * (boss.phase >= 2 ? 3.2 : 2.0)) * 0.035;
      const haloR = bossSpriteSize * 0.43 * pulse;
      ctx.save();
      ctx.translate(boss.x, boss.y);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = boss.phase >= 2 ? 0.34 : 0.22;
      ctx.strokeStyle = accent;
      ctx.lineWidth = boss.phase >= 2 ? 2.4 : 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, haloR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = boss.phase >= 2 ? 0.24 : 0.14;
      ctx.lineWidth = 1;
      ctx.setLineDash([7, 9]);
      ctx.beginPath();
      ctx.arc(0, 0, haloR + 8, -(boss.age || 0) * 0.22, Math.PI * 2 - (boss.age || 0) * 0.22);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Reactive Boss Thruster Plumes & Micro-Recoil
    const bossRecoilY = boss.hitFlash > 0 ? -Math.min(2.2, boss.hitFlash * 22) : 0;
    {
      const plumeBoost = (boss.phase >= 2 ? 1.3 : 1.0) * (boss.rageTimer > 0 ? 1.25 : 1.0);
      const plumeLen = (18 + Math.sin((boss.age || 0) * 28) * 5) * plumeBoost;
      const plumeCol = boss.accentColor || '#ff385c';
      ctx.save();
      ctx.translate(boss.x, boss.y + bossRecoilY);
      ctx.globalCompositeOperation = 'lighter';
      for (const side of [-1, 1]) {
        const tx = side * bossSpriteSize * 0.14;
        const ty = -bossSpriteSize * 0.30;
        ctx.fillStyle = _hexToRgba(plumeCol, 0.48);
        ctx.beginPath();
        ctx.moveTo(tx - 6, ty);
        ctx.lineTo(tx, ty - plumeLen);
        ctx.lineTo(tx + 6, ty);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
        ctx.beginPath();
        ctx.moveTo(tx - 2.5, ty);
        ctx.lineTo(tx, ty - plumeLen * 0.52);
        ctx.lineTo(tx + 2.5, ty);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    const drewBossSprite = this._drawCombatSprite(
      ctx,
      bossSpec.key,
      boss.x,
      boss.y + bossRecoilY,
      bossSpriteSize,
      bossSpriteSize,
      bossSpec.rot + bossSway,
      boss.hitFlash > 0
    );
    if (!drewBossSprite) {
      if (boss.bossType === 'fractal_warden') {
        this._renderBossFractalWarden(ctx, boss);
      } else if (boss.bossType === 'vesper') {
        this._renderBossVesper(ctx, boss);
      } else if (boss.bossType === 'helix') {
        this._renderBossHelix(ctx, boss);
      } else if (boss.bossType === 'oblivion_rail') {
        this._renderBossOblivionRail(ctx, boss);
      } else {
        this._renderBossDreadnought(ctx, boss);
      }
    }

    // 3b. Progressive Hull Damage Cracks & Plasma Fissures (<68% and <35% HP)
    {
      const hpRatio = boss.maxHp > 0 ? boss.hp / boss.maxHp : 1;
      if (hpRatio < 0.68) {
        const severe = hpRatio < 0.35;
        const crackCount = severe ? 6 : 3;
        const r = Math.max(22, (boss.radius || 40) * 0.72);
        const flicker = 0.55 + 0.45 * Math.sin(boss.age * (severe ? 18 : 10));
        ctx.save();
        ctx.translate(boss.x, boss.y);
        ctx.strokeStyle = severe
          ? `rgba(255, 72, 66, ${(0.72 * flicker).toFixed(2)})`
          : `rgba(255, 190, 77, ${(0.55 * flicker).toFixed(2)})`;
        ctx.lineWidth = severe ? 2.1 : 1.5;
        for (let c = 0; c < crackCount; c++) {
          const ang = (c * Math.PI * 2) / crackCount + 0.4;
          const x1 = Math.cos(ang) * (r * 0.24);
          const y1 = Math.sin(ang) * (r * 0.24);
          const midX = Math.cos(ang + 0.22) * (r * 0.62);
          const midY = Math.sin(ang + 0.22) * (r * 0.62);
          const x2 = Math.cos(ang - 0.14) * r;
          const y2 = Math.sin(ang - 0.14) * r;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(midX, midY);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // 4. Phase Transition Flash Ring (1.25s scripted reposition breather)
    if (boss.phaseTransitionTimer > 0) {
      const pProg = Math.max(0, 1 - boss.phaseTransitionTimer / 1.25);
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - pProg);
      ctx.strokeStyle = boss.accentColor || '#ff385c';
      ctx.lineWidth = 4 * (1 - pProg * 0.6);
      ctx.beginPath();
      ctx.arc(boss.x, boss.y, boss.radius + pProg * 140, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 5. Stagger Vulnerability Window Visual (Glass World Pill)
    if (boss.staggerTimer > 0) {
      const pulse = 0.5 + 0.5 * Math.sin(boss.age * 20);
      const tagW = 166;
      const tagH = 20;
      const tagY = boss.y - (boss.radius || 38) - 34;
      ctx.save();
      ctx.strokeStyle = `rgba(250, 204, 21, ${0.55 + 0.45 * pulse})`;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.arc(boss.x, boss.y, boss.radius + 14, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = 'rgba(24, 18, 6, 0.9)';
      ctx.strokeStyle = '#ffd700';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      this._drawRoundedRect(ctx, boss.x - tagW / 2, tagY, tagW, tagH, 7);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffd700';
      ctx.font = `800 9.5px ${UI_FONTS.display}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('⚡ STAGGERED (+50% DMG)', boss.x, tagY + tagH / 2 + 0.5);
      ctx.restore();
    }

    // 5b. Boss Doomsday Bomb Arming Telegraph (Radial Countdown + Glass Callout Pill)
    if (!boss._bossBombThrown && (boss._bossBombTelegraph || 0) > 0) {
      const tp = Math.min(1, Math.max(0, 1 - boss._bossBombTelegraph / Math.max(0.5, boss._bossBombTelegraphMax || 1.5)));
      const pulse = 0.5 + 0.5 * Math.sin(boss.age * 28);
      const rBombRing = (boss.radius || 38) + 11;
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 45, 74, 0.25)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(boss.x, boss.y, rBombRing, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = pulse > 0.5 ? '#ffbe4d' : '#ff385c';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(boss.x, boss.y, rBombRing, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * tp);
      ctx.stroke();

      const pillW = 178;
      const pillH = 20;
      const pillY = boss.y + (boss.radius || 38) + 14;
      ctx.fillStyle = 'rgba(34, 8, 18, 0.92)';
      ctx.strokeStyle = pulse > 0.5 ? '#ffbe4d' : '#ff385c';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      this._drawRoundedRect(ctx, boss.x - pillW / 2, pillY, pillW, pillH, 7);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = pulse > 0.5 ? '#ffbe4d' : '#fecdd3';
      ctx.font = `800 9.5px ${UI_FONTS.display}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`💣 DOOMSDAY IN ${boss._bossBombTelegraph.toFixed(1)}s!`, boss.x, pillY + pillH / 2 + 0.5);
      ctx.restore();
    }

    // 5c. Exposed Telegraphed Weak-Point Reticle (2X CRITICAL DMG)
    const wp = boss.getWeakPointWorldPos?.();
    if (wp && wp.active) {
      const wpFrac = Math.max(0, Math.min(1, wp.timer / Math.max(0.1, wp.maxDuration || 3.0)));
      const pulse = 0.5 + 0.5 * Math.sin(boss.age * 24);
      ctx.save();
      ctx.translate(wp.x, wp.y);
      ctx.globalCompositeOperation = 'lighter';

      // Outer golden halo & duration countdown arc
      ctx.fillStyle = `rgba(255, 215, 0, ${(0.22 + 0.2 * pulse).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(0, 0, wp.radius + 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#ffd700';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.arc(0, 0, wp.radius + 2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * wpFrac);
      ctx.stroke();

      // Rotating precision target crosshairs
      ctx.rotate(boss.age * 2.2);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      const cr = wp.radius + 6;
      for (let q = 0; q < 4; q++) {
        ctx.rotate(Math.PI / 2);
        ctx.beginPath();
        ctx.moveTo(cr - 5, 0);
        ctx.lineTo(cr + 3, 0);
        ctx.stroke();
      }

      ctx.rotate(-(boss.age * 2.2));
      ctx.fillStyle = '#ffd700';
      ctx.font = `900 8.5px ${UI_FONTS.display}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('2X', 0, 0.5);
      ctx.restore();
    }

    // 6. Rotating Tactical Target-Lock Corner Brackets
    {
      const lockR = (boss.radius || 38) + 18;
      const bracketLen = 10;
      const lockAlpha = boss.phaseTransitionTimer > 0 ? 0.9 : 0.42;
      const lockColor = boss.staggerTimer > 0
        ? `rgba(250, 204, 21, ${lockAlpha})`
        : boss.phase >= 3
          ? `rgba(255, 61, 242, ${lockAlpha})`
          : `rgba(67, 234, 255, ${lockAlpha})`;
      ctx.save();
      ctx.translate(boss.x, boss.y);
      ctx.rotate(boss.age * 0.45);
      ctx.strokeStyle = lockColor;
      ctx.lineWidth = 1.6;
      for (let q = 0; q < 4; q++) {
        ctx.save();
        ctx.rotate((q * Math.PI) / 2);
        ctx.beginPath();
        ctx.moveTo(-lockR, -lockR + bracketLen);
        ctx.lineTo(-lockR, -lockR);
        ctx.lineTo(-lockR + bracketLen, -lockR);
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }

    ctx.restore();
  }

  /**
   * Renders Boss Doomsday Bombs styled after classic Fruit Ninja bombs:
   * dark metallic sphere, crimson X hazard emblem, curling rope fuse, incandescent spark flare,
   * and pulsing red danger aura.
   */
  _renderBossBombs(ctx, bossBombs, player = null) {
    const now = (typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.001;
    const w = this.width || 640;
    const h = this.height || 480;
    const hasCounter = Boolean((player?.nukeCount || 0) > 0 || (player?.tsarBombaCount || 0) > 0);
    for (const bomb of bossBombs) {
      const r = bomb.radius || 22;
      const pulse = 0.5 + 0.5 * Math.sin(now * 16 + (bomb.age || 0) * 4);
      const dropUrgency = Math.max(0, Math.min(1, (bomb.y || 0) / Math.max(1, h)));

      // Faint predicted Fruit-Ninja arc path so player has clear dodge/nuke visibility
      ctx.save();
      ctx.strokeStyle = `rgba(255, 72, 100, ${0.28 + pulse * 0.22})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 7]);
      ctx.beginPath();
      let px = bomb.x;
      let py = bomb.y;
      let pvx = bomb.vx || 0;
      let pvy = bomb.vy || 0;
      const g = bomb.gravity || 48;
      const padX = r + 8;
      ctx.moveTo(px, py);
      for (let step = 0; step < 18; step++) {
        const sDt = 0.14;
        pvy += g * sDt;
        px += pvx * sDt;
        py += pvy * sDt;
        if (px < padX) { px = padX; pvx = Math.abs(pvx); }
        else if (px > w - padX) { px = w - padX; pvx = -Math.abs(pvx); }
        ctx.lineTo(px, py);
        if (py > h + 20) break;
      }
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      ctx.save();
      ctx.translate(bomb.x, bomb.y);

      // 1. Pulsing crimson outer danger halo + rotating dashed hazard ring
      ctx.save();
      const auraR = r * 2.05 + pulse * 6;
      if (typeof ctx.createRadialGradient === 'function') {
        const auraGrad = ctx.createRadialGradient(0, 0, r * 0.5, 0, 0, auraR);
        auraGrad.addColorStop(0, `rgba(255, 45, 74, ${0.32 + pulse * 0.22})`);
        auraGrad.addColorStop(0.65, 'rgba(255, 68, 34, 0.14)');
        auraGrad.addColorStop(1, 'rgba(255, 0, 40, 0)');
        ctx.fillStyle = auraGrad;
      } else {
        ctx.fillStyle = 'rgba(255, 45, 74, 0.28)';
      }
      ctx.beginPath();
      ctx.arc(0, 0, auraR, 0, Math.PI * 2);
      ctx.fill();

      ctx.rotate(-now * 2.6);
      ctx.strokeStyle = pulse > 0.45 ? '#ff385c' : '#ffbe4d';
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, r + 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      // Color-blind safe hazard diamond shape marker on bomb perimeter
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 1.4;
      const dr = r + 10;
      ctx.beginPath();
      ctx.moveTo(0, -dr - 4);
      ctx.lineTo(dr + 4, 0);
      ctx.lineTo(0, dr + 4);
      ctx.lineTo(-dr - 4, 0);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();

      // 2. Spinning Classic Fruit Ninja Iron Bomb Body + Rope Fuse
      ctx.save();
      ctx.rotate(bomb.angle || 0);

      // Brass/iron fuse collar cap on top
      ctx.fillStyle = '#475569';
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      this._drawRoundedRect(ctx, -6, -r - 4, 12, 8, 2);
      ctx.fill();
      ctx.stroke();

      // Curling braided rope fuse sticking out the top
      ctx.strokeStyle = '#d6b37c';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, -r - 4);
      ctx.quadraticCurveTo(9, -r - 11, 5, -r - 17);
      ctx.stroke();

      // Incandescent Fruit-Ninja spark star at fuse tip (scales up as bomb descends)
      const fx = 5;
      const fy = -r - 17;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = pulse > 0.5 ? '#fff7aa' : '#ff8c1a';
      const starR = (7 + pulse * 4) * (1 + dropUrgency * 0.55);
      for (let ray = 0; ray < 4; ray++) {
        ctx.save();
        ctx.translate(fx, fy);
        ctx.rotate((ray * Math.PI) / 4 + now * 12);
        ctx.fillRect(-starR, -1.2, starR * 2, 2.4);
        ctx.restore();
      }
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(fx, fy, (3.2 + pulse * 1.5) * (1 + dropUrgency * 0.35), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 3D Dark Obsidian-Iron Sphere
      if (typeof ctx.createRadialGradient === 'function') {
        const sphereGrad = ctx.createRadialGradient(-r * 0.34, -r * 0.34, r * 0.12, 0, 0, r);
        sphereGrad.addColorStop(0, '#52607a');
        sphereGrad.addColorStop(0.35, '#1e2433');
        sphereGrad.addColorStop(0.82, '#0a0d16');
        sphereGrad.addColorStop(1, '#04060b');
        ctx.fillStyle = sphereGrad;
      } else {
        ctx.fillStyle = '#141923';
      }
      ctx.strokeStyle = bomb.parried ? '#38bdf8' : (pulse > 0.5 ? '#ff5277' : '#ef4444');
      ctx.lineWidth = bomb.parried ? 2.8 : 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Specular metallic highlight crescent
      ctx.fillStyle = 'rgba(226, 232, 240, 0.34)';
      ctx.beginPath();
      ctx.ellipse(-r * 0.34, -r * 0.34, r * 0.24, r * 0.13, -Math.PI / 4, 0, Math.PI * 2);
      ctx.fill();

      // Crimson Hazard Ring & Fruit Ninja Red "X" Mark on front of Bomb
      ctx.strokeStyle = '#ff2d4a';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      const xr = r * 0.38;
      ctx.beginPath();
      ctx.moveTo(-xr, -xr);
      ctx.lineTo(xr, xr);
      ctx.moveTo(xr, -xr);
      ctx.lineTo(-xr, xr);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 190, 77, 0.8)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.64, 0, Math.PI * 2);
      ctx.stroke();

      ctx.restore();

      // Unrotated Crisp Warning Callout Pill tailored by Bomb variant
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 9px ${UI_FONTS.display}`;
      const variantLabel = bomb.parried
        ? '⚡ PARRIED COUNTER!'
        : bomb.variant === 'seeker'
          ? '💣 SEEKER · DASH / ATOM!'
          : bomb.variant === 'vortex'
            ? '💣 VORTEX · DASH / ATOM!'
            : '💣 DASH PARRY OR ATOM!';
      const variantColor = bomb.parried
        ? '#38bdf8'
        : bomb.variant === 'seeker'
          ? (pulse > 0.5 ? '#c084fc' : '#ff5277')
          : bomb.variant === 'vortex'
            ? (pulse > 0.5 ? '#fbbf24' : '#f97316')
            : (pulse > 0.5 ? '#ffbe4d' : '#ff5277');
      const bTagW = Math.max(122, variantLabel.length * 6.2 + 16);
      ctx.fillStyle = 'rgba(18, 8, 16, 0.88)';
      ctx.strokeStyle = variantColor;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      this._drawRoundedRect(ctx, -bTagW / 2, r + 11, bTagW, 18, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = variantColor;
      ctx.fillText(variantLabel, 0, r + 20.5);

      if (!bomb.parried && hasCounter) {
        const counterMsg = (player?.tsarBombaCount || 0) > 0 ? '[SPACE / T] COUNTER' : '[SPACE] ATOM COUNTER';
        ctx.font = `800 8px ${UI_FONTS.mono}`;
        ctx.fillStyle = pulse > 0.45 ? '#fde047' : '#38f2ff';
        ctx.fillText(counterMsg, 0, r + 37);
      }

      if (!bomb.parried && typeof bomb.crackHp === 'number' && bomb.maxCrackHp > 0 && bomb.crackHp < bomb.maxCrackHp) {
        const crackPct = Math.max(0, Math.min(1, bomb.crackHp / bomb.maxCrackHp));
        ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
        ctx.fillRect(-16, -r - 10, 32, 4);
        ctx.fillStyle = '#42ff9e';
        ctx.fillRect(-16, -r - 10, 32 * crackPct, 4);
      }

      ctx.restore();
    }
  }

  _renderBossFractalWarden(ctx, boss) {
    const isFlashing = boss.hitFlash > 0;
    const isRaging = boss.rageTimer > 0;
    const isChargingShotgun = boss.shotgunChargeTimer > 0;
    const coreColor = isFlashing ? '#ffffff' : isRaging ? '#ff9f1c' : '#00ffe5';

    // 1. Shard laser tether beams (glow brighter while charging Prism Shotgun)
    for (const node of boss.shieldNodes) {
      if (!node.alive) continue;
      ctx.save();
      ctx.strokeStyle = isChargingShotgun ? 'rgba(0, 255, 229, 0.9)' : 'rgba(0, 255, 229, 0.45)';
      ctx.lineWidth = isChargingShotgun ? 2.6 : 1.6;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(boss.x, boss.y);
      ctx.lineTo(node.x, node.y);
      ctx.stroke();

      if (isChargingShotgun) {
        ctx.fillStyle = 'rgba(0, 255, 229, 0.45)';
        ctx.beginPath();
        ctx.arc(node.x, node.y, node.radius + 7, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 1b. Residual Crystal Shards from Phase 3 Nova
    if (boss.residualShards && boss.residualShards.length > 0) {
      for (const s of boss.residualShards) {
        const pulse = 0.5 + 0.5 * Math.sin(boss.age * 24);
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(boss.age * 5);
        ctx.strokeStyle = pulse > 0.5 ? '#ff385c' : '#00ffe5';
        ctx.fillStyle = 'rgba(255, 56, 92, 0.35)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, -10);
        ctx.lineTo(8, 0);
        ctx.lineTo(0, 10);
        ctx.lineTo(-8, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // 2. Critical Collapse Nova Core warning ring (2.2s charge)
    if (boss.isSelfDestructing) {
      const prog = Math.max(0, Math.min(1, 1 - boss.selfDestructTimer / 2.2));
      ctx.save();
      ctx.strokeStyle = `rgba(255, 56, 92, ${0.4 + 0.6 * prog})`;
      ctx.lineWidth = 2.5 + prog * 1.5;
      ctx.beginPath();
      ctx.arc(boss.x, boss.y, 20 + prog * 160, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = `rgba(0, 255, 229, ${0.18 + 0.35 * prog})`;
      ctx.beginPath();
      ctx.arc(boss.x, boss.y, boss.radius * (0.4 + 0.7 * prog), 0, Math.PI * 2);
      ctx.fill();

      const novaW = 166;
      const novaY = boss.y - (boss.radius || 38) - 28;
      ctx.fillStyle = 'rgba(34, 8, 16, 0.9)';
      ctx.strokeStyle = '#ff385c';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      this._drawRoundedRect(ctx, boss.x - novaW / 2, novaY, novaW, 18, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ff385c';
      ctx.font = `800 9px ${UI_FONTS.display}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('⚠ NOVA CORE CHARGING', boss.x, novaY + 9.5);
      ctx.restore();
    }

    // 3. Central Alien Prismatic Biomechanical Leviathan Carapace
    ctx.save();
    ctx.translate(boss.x, boss.y);

    const r = boss.radius;
    const cfgId = boss.bossConfig?.id || '';
    if (cfgId === 'aether_warden' || cfgId === 'frontier_guardian') {
      // The Rift Sentinel: radiant ice-blue winged armor titan aura behind core (Image spec)
      this._drawArmoredVillainSprite(ctx, 'rift_sentinel', 0, -4, (boss.radius || 38) / 26, boss.age || 0, isFlashing);
    }
    // Articulated swept outer alien mandibles & bio-spines
    ctx.save();
    ctx.fillStyle = isFlashing ? '#ffffff' : '#0b2229';
    ctx.strokeStyle = coreColor;
    ctx.lineWidth = 2.0;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * r * 0.25, -r * 0.45);
      ctx.bezierCurveTo(side * r * 1.15, -r * 0.85, side * r * 1.4, r * 0.35, side * r * 0.72, r * 1.12);
      ctx.bezierCurveTo(side * r * 0.92, r * 0.35, side * r * 0.68, -r * 0.15, side * r * 0.18, r * 0.3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();

    ctx.rotate(boss.age * (isRaging ? 2.8 : 1.0));
    if (!isFlashing && typeof ctx.createRadialGradient === 'function') {
      const fg = ctx.createRadialGradient(0, 0, 4, 0, 0, r);
      fg.addColorStop(0, '#00ffe5');
      fg.addColorStop(0.45, '#0f3443');
      fg.addColorStop(1, '#071019');
      ctx.fillStyle = fg;
    } else {
      ctx.fillStyle = isFlashing ? '#ffffff' : 'rgba(0, 255, 229, 0.25)';
    }
    ctx.strokeStyle = coreColor;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const rad = i % 2 === 0 ? r * 1.06 : r * 0.78;
      const px = Math.cos(a) * rad;
      const py = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Inner alien ocular membrane + pulsing plasma pupil
    ctx.rotate(-boss.age * 1.8);
    ctx.strokeStyle = isRaging ? '#ffd700' : 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.46, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(0, 0, 4.5, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  _renderBossVesper(ctx, boss) {
    const isFlashing = boss.hitFlash > 0;
    const isPhased = boss.isPhased;

    // 0. Damaging Fading Afterimages
    if (boss.afterimages && boss.afterimages.length > 0) {
      for (const img of boss.afterimages) {
        ctx.save();
        const alpha = Math.max(0, Math.min(1, img.life / img.maxLife));
        ctx.translate(img.x, img.y);
        ctx.globalAlpha = alpha * 0.42;
        this._drawVesperHull(ctx, img.radius, false, true);
        ctx.strokeStyle = `rgba(192, 132, 252, ${alpha * 0.7})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(0, 0, img.radius * 0.72, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 1. Lingering Slow Trails (Violet electrical corridors)
    if (boss.slowTrails && boss.slowTrails.length > 0) {
      for (const st of boss.slowTrails) {
        ctx.save();
        const alpha = Math.min(1, st.life / 3.2);
        ctx.strokeStyle = `rgba(192, 132, 252, ${alpha * 0.8})`;
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.moveTo(st.x1, st.y1);
        ctx.lineTo(st.x2, st.y2);
        ctx.stroke();

        ctx.strokeStyle = `rgba(255, 255, 255, ${alpha * 0.9})`;
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.restore();
      }
    }

    // 2. Phase Mines (clear 1.5s fuse + pulsing countdown ring)
    if (boss.phaseMines && boss.phaseMines.length > 0) {
      for (const m of boss.phaseMines) {
        ctx.save();
        const maxT = m.maxTimer || 1.5;
        const fuseProg = Math.max(0, Math.min(1, 1 - m.timer / maxT));
        const pulse = 0.5 + 0.5 * Math.sin(boss.age * (12 + fuseProg * 14));
        ctx.translate(m.x, m.y);

        ctx.strokeStyle = `rgba(244, 63, 94, ${0.4 + 0.5 * fuseProg})`;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(0, 0, 14 + (1 - fuseProg) * 14, 0, Math.PI * 2);
        ctx.stroke();

        ctx.rotate(boss.age * 4);
        ctx.strokeStyle = pulse > 0.5 ? '#f43f5e' : '#c084fc';
        ctx.lineWidth = 2;
        ctx.strokeRect(-8, -8, 16, 16);

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // 3. Echo Clones (Translucent Decoy copies)
    if (boss.echoClones && boss.echoClones.length > 0) {
      for (const c of boss.echoClones) {
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.globalAlpha = 0.42;
        this._drawVesperHull(ctx, boss.radius * 0.85, false, true);
        ctx.restore();
      }
    }

    // 4. Real Vesper Body
    ctx.save();
    ctx.translate(boss.x, boss.y);
    if (isPhased) {
      ctx.globalAlpha = 0.28;
    }
    if (boss.bossConfig?.id === 'dimension_breaker') {
      // Chrono Warden: golden-crested cyan-steel temporal warden + diamond portals (Image spec)
      this._drawArmoredVillainSprite(ctx, 'chrono_warden', 0, -4, (boss.radius || 42) / 26, boss.age || 0, isFlashing);
    } else if (boss.bossConfig?.id === 'rift_hunter') {
      // The Drift Overseer / Rift Hunter: dark gunmetal warlord w/ dual crimson blades (Image spec)
      this._drawArmoredVillainSprite(ctx, 'drift_overseer', 0, -4, (boss.radius || 42) / 26, boss.age || 0, isFlashing);
    }
    this._drawVesperHull(ctx, boss.radius, isFlashing, false);
    ctx.restore();
  }

  _drawVesperHull(ctx, r, isFlashing, isClone) {
    const color = isFlashing ? '#ffffff' : isClone ? '#c084fc' : '#a855f7';
    if (!isFlashing && !isClone && typeof ctx.createLinearGradient === 'function') {
      const vg = ctx.createLinearGradient(0, -r, 0, r);
      vg.addColorStop(0, '#3b0764');
      vg.addColorStop(0.5, '#1e1038');
      vg.addColorStop(1, '#090414');
      ctx.fillStyle = vg;
    } else {
      ctx.fillStyle = isFlashing ? '#ffffff' : 'rgba(15, 10, 30, 0.85)';
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.2;

    // Alien stealth blade-cruiser hull with outer swept mandibles
    ctx.beginPath();
    ctx.moveTo(0, r * 1.05);
    ctx.lineTo(-r * 0.92, -r * 0.35);
    ctx.lineTo(-r * 0.55, -r * 0.65);
    ctx.lineTo(-r * 0.32, -r * 0.14);
    ctx.lineTo(0, -r);
    ctx.lineTo(r * 0.32, -r * 0.14);
    ctx.lineTo(r * 0.55, -r * 0.65);
    ctx.lineTo(r * 0.92, -r * 0.35);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Twin forward alien sniper rail pylons + rib conduits
    ctx.strokeStyle = isClone ? '#c084fc' : '#00ffe5';
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    ctx.moveTo(-r * 0.42, -r * 0.15);
    ctx.lineTo(-r * 0.42, r * 0.86);
    ctx.moveTo(r * 0.42, -r * 0.15);
    ctx.lineTo(r * 0.42, r * 0.86);
    ctx.stroke();

    // Incandescent Alien Optic Reactor Core
    if (!isClone) {
      ctx.fillStyle = 'rgba(0, 255, 229, 0.32)';
      ctx.beginPath();
      ctx.arc(0, r * 0.15, 9, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = isClone ? 'rgba(192, 132, 252, 0.6)' : '#ffffff';
    ctx.beginPath();
    ctx.arc(0, r * 0.15, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  _renderBossHelix(ctx, boss) {
    const isFlashing = boss.hitFlash > 0;
    const accentColor = isFlashing ? '#ffffff' : '#f59e0b';

    // 1. Rotating Segmented Shield Arcs with distinct gaps
    if (boss.shieldSegments) {
      ctx.save();
      for (const seg of boss.shieldSegments) {
        ctx.strokeStyle = isFlashing ? '#ffffff' : '#f59e0b';
        ctx.lineWidth = 4.2;
        ctx.beginPath();
        ctx.arc(
          boss.x,
          boss.y,
          boss.shieldOrbitRadius,
          seg.angle - seg.arc / 2,
          seg.angle + seg.arc / 2
        );
        ctx.stroke();

        ctx.strokeStyle = 'rgba(245, 158, 11, 0.35)';
        ctx.lineWidth = 9;
        ctx.stroke();
      }
      ctx.restore();
    }

    // 1b. Residual Damaging Pulse Arcs (Phase 2+)
    if (boss.lingeringArcs && boss.lingeringArcs.length > 0) {
      for (const la of boss.lingeringArcs) {
        const alpha = Math.max(0, Math.min(1, la.life / (la.maxLife || 1.8)));
        ctx.save();
        ctx.strokeStyle = `rgba(255, 61, 102, ${alpha * 0.85})`;
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(la.x, la.y, la.radius, la.angle - la.arc / 2, la.angle + la.arc / 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 2. Homing Plasma Orb (with shootable HP bar)
    if (boss.homingOrb) {
      const o = boss.homingOrb;
      ctx.save();
      ctx.translate(o.x, o.y);
      ctx.fillStyle = 'rgba(245, 158, 11, 0.3)';
      ctx.beginPath();
      ctx.arc(0, 0, o.radius * 1.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc(0, 0, o.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, o.radius * 0.45, 0, Math.PI * 2);
      ctx.fill();

      if (o.maxHp) {
        const hpRatio = Math.max(0, Math.min(1, o.hp / o.maxHp));
        ctx.fillStyle = 'rgba(10, 15, 30, 0.85)';
        ctx.fillRect(-16, -o.radius - 10, 32, 4);
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(-16, -o.radius - 10, 32 * hpRatio, 4);
      }
      ctx.restore();
    }

    // 3. Central Hive Biomechanical Sphere
    ctx.save();
    ctx.translate(boss.x, boss.y);

    if (boss.bossConfig?.id === 'graveyard_engine') {
      // Lv 35 Graveyard Engine: bio-mechanical skeletal rib claws & emerald repair conduits (PDF Page 8)
      ctx.save();
      ctx.fillStyle = isFlashing ? '#ffffff' : '#0b2219';
      ctx.strokeStyle = isFlashing ? '#ffffff' : '#34d399';
      ctx.lineWidth = 2.2;
      for (const side of [-1, 1]) {
        for (let rib = -1; rib <= 1; rib++) {
          const ry = rib * boss.radius * 0.36;
          ctx.beginPath();
          ctx.moveTo(side * boss.radius * 0.48, ry - 5);
          ctx.quadraticCurveTo(side * boss.radius * 1.55, ry - 14, side * boss.radius * 1.38, ry + 14);
          ctx.quadraticCurveTo(side * boss.radius * 1.15, ry + 2, side * boss.radius * 0.48, ry + 6);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      }
      ctx.restore();
    } else if (boss.bossConfig?.id === 'armada_commander') {
      // 4X Golden Fleet Flagship Carrier Wings + Dual Bridge Spires
      ctx.save();
      const spanX = boss.radius * 2.05;
      ctx.fillStyle = isFlashing ? '#ffffff' : '#2d1a07';
      ctx.strokeStyle = isFlashing ? '#ffffff' : '#fbbf24';
      ctx.lineWidth = 2.2;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(side * boss.radius * 0.55, -boss.radius * 0.52);
        ctx.lineTo(side * spanX, -boss.radius * 0.24);
        ctx.lineTo(side * (spanX * 0.92), boss.radius * 0.46);
        ctx.lineTo(side * boss.radius * 0.55, boss.radius * 0.42);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Illuminated carrier hangar runway strip
        ctx.fillStyle = isFlashing ? '#ffffff' : 'rgba(56, 242, 255, 0.55)';
        ctx.fillRect(side > 0 ? boss.radius * 0.85 : -spanX * 0.85, -boss.radius * 0.08, boss.radius * 0.95, 5);
        ctx.fillStyle = isFlashing ? '#ffffff' : '#2d1a07';
      }
      ctx.restore();
    }

    // Phase 3 Core Overcharge / Core Exposed feedback
    if (boss.isChargingOrb) {
      const prog = Math.max(0, Math.min(1, 1 - boss.overloadTimer / 2.6));
      ctx.fillStyle = `rgba(245, 158, 11, ${0.22 + 0.45 * prog})`;
      ctx.beginPath();
      ctx.arc(0, 0, boss.radius * (0.65 + 0.55 * prog), 0, Math.PI * 2);
      ctx.fill();
    } else if (boss.coreExposedTimer > 0) {
      ctx.strokeStyle = '#42ff9e';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, boss.radius + 10, 0, Math.PI * 2);
      ctx.stroke();

      // High-contrast top callout above boss when Core is exposed
      ctx.save();
      ctx.rotate(0);
      ctx.fillStyle = 'rgba(4, 14, 18, 0.90)';
      ctx.strokeStyle = '#42ff9e';
      ctx.lineWidth = 1.4;
      const ceW = 148;
      const ceH = 20;
      const ceY = -(boss.radius + 32);
      this._drawRoundedRect(ctx, -ceW / 2, ceY, ceW, ceH, 6);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#86efac';
      ctx.font = `900 10px ${UI_FONTS.display}`;
      ctx.fillText('★ BOSS CORE EXPOSED ★', 0, ceY + ceH / 2 + 0.5);
      ctx.restore();
    }

    ctx.rotate(boss.age * 0.8);

    // Undulating Alien Bio-Tentacle Spines around Hive Dome
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 2.6;
    for (let tIdx = 0; tIdx < 8; tIdx++) {
      const baseA = (tIdx / 8) * Math.PI * 2;
      const wave = Math.sin(boss.age * 4.5 + tIdx) * 0.22;
      ctx.beginPath();
      ctx.moveTo(Math.cos(baseA) * (boss.radius * 0.72), Math.sin(baseA) * (boss.radius * 0.72));
      ctx.quadraticCurveTo(
        Math.cos(baseA + wave) * (boss.radius * 1.18),
        Math.sin(baseA + wave) * (boss.radius * 1.18),
        Math.cos(baseA - wave * 0.6) * (boss.radius * 1.42),
        Math.sin(baseA - wave * 0.6) * (boss.radius * 1.42)
      );
      ctx.stroke();
    }

    if (!isFlashing && typeof ctx.createRadialGradient === 'function') {
      const hg = ctx.createRadialGradient(0, 0, 6, 0, 0, boss.radius);
      hg.addColorStop(0, '#f59e0b');
      hg.addColorStop(0.45, '#3b1c0a');
      hg.addColorStop(1, '#120804');
      ctx.fillStyle = hg;
    } else {
      ctx.fillStyle = isFlashing ? '#ffffff' : '#1a1005';
    }
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, boss.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Honeycomb hive vents
    ctx.rotate(-boss.age * 1.6);
    ctx.fillStyle = '#f59e0b';
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      const hx = Math.cos(a) * (boss.radius * 0.55);
      const hy = Math.sin(a) * (boss.radius * 0.55);
      ctx.beginPath();
      ctx.arc(hx, hy, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  _renderBossOblivionRail(ctx, boss) {
    const isFlashing = boss.hitFlash > 0;
    const accentColor = isFlashing ? '#ffffff' : '#ff385c';

    // 0. Lingering Mortar Plasma Pools (Phase 2+)
    if (boss.plasmaPools && boss.plasmaPools.length > 0) {
      for (const pool of boss.plasmaPools) {
        const alpha = Math.max(0, Math.min(1, pool.life / (pool.maxLife || 2.8)));
        const pulse = 0.88 + 0.12 * Math.sin(boss.age * 10 + pool.x);
        ctx.save();
        ctx.fillStyle = `rgba(255, 95, 28, ${alpha * 0.28})`;
        ctx.strokeStyle = `rgba(255, 159, 28, ${alpha * 0.72})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(pool.x, pool.y, pool.radius * pulse, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // 1. Mortar Targets on Arena Ground (Outer blast boundary + shrinking lock ring)
    if (boss.mortarTargets && boss.mortarTargets.length > 0) {
      for (const mt of boss.mortarTargets) {
        ctx.save();
        const maxT = mt.maxTimer || 1.6;
        const prog = Math.max(0, Math.min(1, mt.timer / maxT));
        ctx.strokeStyle = `rgba(255, 159, 28, ${0.35 + 0.45 * (1 - prog)})`;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.arc(mt.x, mt.y, mt.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.strokeStyle = `rgba(255, 56, 92, ${0.45 + 0.55 * (1 - prog)})`;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(mt.x, mt.y, Math.max(4, mt.radius * prog), 0, Math.PI * 2);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(mt.x - 14, mt.y);
        ctx.lineTo(mt.x + 14, mt.y);
        ctx.moveTo(mt.x, mt.y - 14);
        ctx.lineTo(mt.x, mt.y + 14);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 2. Destructible Side Turrets
    if (boss.turrets) {
      for (const t of boss.turrets) {
        ctx.save();
        const tx = boss.x + t.xOffset;
        const ty = boss.y + t.yOffset;
        ctx.translate(tx, ty);

        if (!t.alive) {
          ctx.fillStyle = '#1e293b';
          ctx.strokeStyle = '#475569';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(0, 0, 14, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
          continue;
        }

        const tColor = t.hitFlash > 0 ? '#ffffff' : '#ff385c';
        ctx.fillStyle = '#0f172a';
        ctx.strokeStyle = tColor;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = tColor;
        ctx.fillRect(-6, 8, 4, 16);
        ctx.fillRect(2, 8, 4, 16);

        const hpPct = Math.max(0, t.hp / t.maxHp);
        ctx.fillStyle = 'rgba(10, 15, 30, 0.8)';
        ctx.fillRect(-14, -22, 28, 3.5);
        ctx.fillStyle = '#ff385c';
        ctx.fillRect(-14, -22, 28 * hpPct, 3.5);

        ctx.restore();
      }
    }

    // 3. Main Alien Biomechanical Siege Ark & Crescent Mandibles (Wave 10 / 20 / 30 Boss)
    ctx.save();
    ctx.translate(boss.x, boss.y);

    const halfW = (boss.rectW || 180) / 2;
    const halfH = (boss.rectH || 76) / 2;
    const bioPulse = 0.5 + 0.5 * Math.sin(boss.age * 7);

    if (boss.bossConfig?.id === 'aether_prime') {
      // The Drift Overseer / AETHER Prime Final Boss: armored warlord + dual blazing crimson-orange blades (Image spec)
      this._drawArmoredVillainSprite(ctx, 'drift_overseer', 0, -4, 2.25, boss.age || 0, isFlashing);
    }

    if (!isFlashing && typeof ctx.createLinearGradient === 'function') {
      const ag = ctx.createLinearGradient(0, -halfH, 0, halfH);
      ag.addColorStop(0, '#2e1038');
      ag.addColorStop(0.5, '#17081c');
      ag.addColorStop(1, '#08040c');
      ctx.fillStyle = ag;
    } else {
      ctx.fillStyle = isFlashing ? '#ffffff' : '#090d16';
    }
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 2.6;

    // Swept Organic Crescent Mothership Hull with Serrated Forward Pincer Mandibles
    ctx.beginPath();
    ctx.moveTo(0, -halfH * 1.15);
    ctx.bezierCurveTo(-halfW * 0.55, -halfH * 1.1, -halfW * 1.05, -halfH * 0.55, -halfW * 1.02, halfH * 0.35);
    ctx.lineTo(-halfW * 0.85, halfH * 1.25); // Left forward mandible fang
    ctx.lineTo(-halfW * 0.52, halfH * 0.72);
    ctx.lineTo(-halfW * 0.25, halfH * 1.05);
    ctx.lineTo(0, halfH * 0.78);
    ctx.lineTo(halfW * 0.25, halfH * 1.05);
    ctx.lineTo(halfW * 0.52, halfH * 0.72);
    ctx.lineTo(halfW * 0.85, halfH * 1.25);  // Right forward mandible fang
    ctx.lineTo(halfW * 1.02, halfH * 0.35);
    ctx.bezierCurveTo(halfW * 1.05, -halfH * 0.55, halfW * 0.55, -halfH * 1.1, 0, -halfH * 1.15);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Glowing Alien Plasma Conduit Ribs & Xenotech Armor Ridges
    ctx.strokeStyle = `rgba(244, 63, 94, ${0.42 + 0.4 * bioPulse})`;
    ctx.lineWidth = 1.9;
    for (const side of [-1, 1]) {
      for (const ribX of [0.36, 0.62, 0.82]) {
        ctx.beginPath();
        ctx.moveTo(side * halfW * ribX * 0.55, -halfH * 0.68);
        ctx.quadraticCurveTo(side * halfW * ribX, 0, side * halfW * ribX * 0.88, halfH * 0.72);
        ctx.stroke();
      }
    }

    // Exposed Alien Reactor Heart when Emergency Protocol is active (or Armored Bio-Core Sac)
    if (boss.emergencyProtocol) {
      const pulse = 0.5 + 0.5 * Math.sin(boss.age * 12);
      if (boss.reactorVentTelegraph > 0) {
        const ventProg = Math.max(0, 1 - boss.reactorVentTelegraph / 0.6);
        ctx.strokeStyle = `rgba(255, 184, 56, ${0.4 + 0.6 * ventProg})`;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(0, 0, 26 + ventProg * 18, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = isFlashing ? '#ffffff' : `rgba(255, 0, 85, ${0.4 + 0.5 * pulse})`;
      ctx.strokeStyle = '#ff0055';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 8.5px "JetBrains Mono", Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('CRITICAL CORE', 0, 4);
    } else {
      ctx.fillStyle = `rgba(192, 132, 252, ${0.22 + 0.25 * bioPulse})`;
      ctx.strokeStyle = '#c084fc';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(0, 0, 24, 15, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.ellipse(0, 0, 6, 10, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _renderBossDreadnought(ctx, boss) {
    ctx.save();
    ctx.translate(boss.x, boss.y);

    const s = boss.radius / 48; // Proportional scale
    const isFlashing = boss.hitFlash > 0;
    const accentColor = isFlashing
      ? '#ffffff'
      : boss.phase === 3
        ? '#ff0055'
        : boss.phase === 2
          ? '#ff385c'
          : '#38f2ff';
    const hullStroke = isFlashing
      ? '#ffffff'
      : boss.phase === 3
        ? '#ff2277'
        : boss.phase === 2
          ? '#ff5577'
          : '#00e5ff';

    // Subtle atmospheric hover sway
    const sway = Math.sin(boss.age * 2.2) * 1.5;
    ctx.rotate(sway * 0.02);

    const dreadCfgId = boss.bossConfig?.id || '';
    if (dreadCfgId === 'moonbreaker') {
      // Lv 25 Moonbreaker: fractured glowing lunar crescent armor & orbiting debris rocks (PDF Page 8)
      ctx.save();
      ctx.strokeStyle = isFlashing ? '#ffffff' : '#38f2ff';
      ctx.lineWidth = 2.6 * s;
      ctx.beginPath();
      ctx.arc(0, 0, 72 * s, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 72 * s, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
      ctx.fillStyle = isFlashing ? '#ffffff' : '#334155';
      for (let i = 0; i < 4; i++) {
        const ma = boss.age * 0.9 + (i * Math.PI) / 2;
        ctx.beginPath();
        ctx.arc(Math.cos(ma) * 76 * s, Math.sin(ma) * 76 * s, 7 * s, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    } else if (dreadCfgId === 'void_colossus') {
      // Nebula Colossus: hulking purple & molten-gold armored colossus titan (Image spec)
      this._drawArmoredVillainSprite(ctx, 'nebula_colossus', 0, -2, 1.95 * s, boss.age || 0, isFlashing);
    } else if (dreadCfgId === 'solar_devourer') {
      // The Aether Devourer: sapphire-obsidian horned armor titan with incandescent void-star head (Image spec)
      this._drawArmoredVillainSprite(ctx, 'aether_devourer', 0, -2, 1.95 * s, boss.age || 0, isFlashing);
    }

    // --- A. Heavy Connecting Struts / Pylons (attaching Central Cylinder to Left & Right Spheres) ---
    const strutLeftX = -50 * s;
    const strutRightX = 50 * s;
    const cylHalfW = 18 * s;

    ctx.fillStyle = isFlashing ? '#ffffff' : '#0f172a';
    ctx.strokeStyle = isFlashing ? '#ffffff' : '#334155';
    ctx.lineWidth = 2 * s;

    // Upper structural pylon
    ctx.beginPath();
    ctx.moveTo(strutLeftX, -8 * s);
    ctx.lineTo(strutRightX, -8 * s);
    ctx.lineTo(strutRightX, 6 * s);
    ctx.lineTo(strutLeftX, 6 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Lower reinforced truss
    ctx.beginPath();
    ctx.moveTo(strutLeftX, 10 * s);
    ctx.lineTo(strutRightX, 10 * s);
    ctx.lineTo(strutRightX, 22 * s);
    ctx.lineTo(strutLeftX, 22 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Pylon conduit energy lines
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 1.5 * s;
    ctx.beginPath();
    ctx.moveTo(strutLeftX + 6 * s, -1 * s);
    ctx.lineTo(-cylHalfW, -1 * s);
    ctx.moveTo(cylHalfW, -1 * s);
    ctx.lineTo(strutRightX - 6 * s, -1 * s);
    ctx.moveTo(strutLeftX + 6 * s, 16 * s);
    ctx.lineTo(-cylHalfW, 16 * s);
    ctx.moveTo(cylHalfW, 16 * s);
    ctx.lineTo(strutRightX - 6 * s, 16 * s);
    ctx.stroke();

    // --- B. Two Giant Attached Spheres (Left & Right) ---
    const sphereRadius = 27 * s;
    const sphereCenters = [
      { x: -50 * s, y: 5 * s },
      { x: 50 * s, y: 5 * s },
    ];

    for (let idx = 0; idx < sphereCenters.length; idx++) {
      const sp = sphereCenters[idx];
      ctx.save();
      ctx.translate(sp.x, sp.y);

      // Volumetric 3D Sphere shading
      const sphereGrad = ctx.createRadialGradient(
        -sphereRadius * 0.35,
        -sphereRadius * 0.35,
        sphereRadius * 0.1,
        0,
        0,
        sphereRadius
      );
      if (isFlashing) {
        sphereGrad.addColorStop(0, '#ffffff');
        sphereGrad.addColorStop(1, '#ffffff');
      } else {
        sphereGrad.addColorStop(0, 'rgba(255, 255, 255, 0.45)');
        sphereGrad.addColorStop(0.25, boss.phase === 2 ? '#4a1525' : '#1e3a5f');
        sphereGrad.addColorStop(0.7, boss.phase === 2 ? '#240812' : '#0c1b2f');
        sphereGrad.addColorStop(1, '#050b14');
      }

      ctx.fillStyle = sphereGrad;
      ctx.strokeStyle = hullStroke;
      ctx.lineWidth = 2.5 * s;
      ctx.beginPath();
      ctx.arc(0, 0, sphereRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Equatorial Energy Ring encircling each sphere
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = 2 * s;
      ctx.beginPath();
      ctx.ellipse(
        0,
        0,
        sphereRadius * 1.15,
        sphereRadius * 0.38,
        idx === 0 ? 0.18 : -0.18,
        0,
        Math.PI * 2
      );
      ctx.stroke();

      // Translucent glowing reactor core inside sphere
      ctx.fillStyle = boss.phase === 2 ? 'rgba(255, 56, 92, 0.4)' : 'rgba(0, 229, 255, 0.4)';
      ctx.beginPath();
      ctx.arc(0, 0, sphereRadius * 0.42, 0, Math.PI * 2);
      ctx.fill();

      // Polar containment nodes
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, -sphereRadius * 0.75, 2.5 * s, 0, Math.PI * 2);
      ctx.arc(0, sphereRadius * 0.75, 2.5 * s, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    // --- C. Central Cylinder with the TOP CUT ---
    const cylW = 36 * s;
    const cylHalfH = 40 * s;
    const cutChamfer = 8 * s; // 45-degree chamfered cut corners at top deck

    // Cylinder Hull Geometry (Flat / Cut top deck)
    ctx.beginPath();
    // Top-left cut chamfer
    ctx.moveTo(-cylW * 0.5 + cutChamfer, -cylHalfH);
    // Flat cut top edge
    ctx.lineTo(cylW * 0.5 - cutChamfer, -cylHalfH);
    // Top-right cut chamfer
    ctx.lineTo(cylW * 0.5, -cylHalfH + cutChamfer);
    // Right cylinder wall
    ctx.lineTo(cylW * 0.5, cylHalfH - 4 * s);
    // Bottom thruster deck
    ctx.lineTo(cylW * 0.35, cylHalfH);
    ctx.lineTo(-cylW * 0.35, cylHalfH);
    // Left cylinder wall
    ctx.lineTo(-cylW * 0.5, cylHalfH - 4 * s);
    ctx.lineTo(-cylW * 0.5, -cylHalfH + cutChamfer);
    ctx.closePath();

    // Cylindrical metallic gradient shading
    const cylGrad = ctx.createLinearGradient(-cylW * 0.5, 0, cylW * 0.5, 0);
    if (isFlashing) {
      cylGrad.addColorStop(0, '#ffffff');
      cylGrad.addColorStop(1, '#ffffff');
    } else {
      cylGrad.addColorStop(0, '#0f172a');
      cylGrad.addColorStop(0.22, boss.phase === 2 ? '#3b121e' : '#1e293b');
      cylGrad.addColorStop(0.5, boss.phase === 2 ? '#6b1d30' : '#334155');
      cylGrad.addColorStop(0.78, boss.phase === 2 ? '#3b121e' : '#1e293b');
      cylGrad.addColorStop(1, '#0f172a');
    }
    ctx.fillStyle = cylGrad;
    ctx.fill();
    ctx.strokeStyle = hullStroke;
    ctx.lineWidth = 2.8 * s;
    ctx.stroke();

    // Command Bridge / Cut Top Visor Slit (Horizontal illuminated sensor visor)
    ctx.fillStyle = isFlashing ? '#ffffff' : boss.phase === 2 ? '#ff385c' : '#00ffe5';
    ctx.beginPath();
    ctx.rect(-cylW * 0.36, -cylHalfH + 5 * s, cylW * 0.72, 3.5 * s);
    ctx.fill();

    // Vertical Central Plasma Conduit (Core power running along cylinder centerline)
    const conduitGrad = ctx.createLinearGradient(0, -cylHalfH + 12 * s, 0, cylHalfH - 6 * s);
    conduitGrad.addColorStop(0, 'rgba(255, 255, 255, 0.9)');
    conduitGrad.addColorStop(0.5, boss.phase === 2 ? '#ff2a55' : '#00f0ff');
    conduitGrad.addColorStop(1, 'rgba(255, 255, 255, 0.9)');
    ctx.strokeStyle = conduitGrad;
    ctx.lineWidth = 3.5 * s;
    ctx.beginPath();
    ctx.moveTo(0, -cylHalfH + 12 * s);
    ctx.lineTo(0, cylHalfH - 6 * s);
    ctx.stroke();

    // Central Reactor Core Aperture (Pulsing chamber)
    const corePulse = Math.sin(boss.age * 6) * 2 * s;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 4 * s, 8 * s + corePulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 2 * s;
    ctx.stroke();

    // Bottom Twin Rocket Exhaust Thrusters
    const thrusterY = cylHalfH;
    const thrusterFlameH = (12 + Math.random() * 8) * s;
    const thrusterXOffsets = [-10 * s, 10 * s];

    for (const tx of thrusterXOffsets) {
      // Thruster metal bell
      ctx.fillStyle = isFlashing ? '#ffffff' : '#1e293b';
      ctx.fillRect(tx - 4 * s, thrusterY - 2 * s, 8 * s, 4 * s);

      // Rocket flame plume
      const flameGrad = ctx.createLinearGradient(tx, thrusterY + 2 * s, tx, thrusterY + thrusterFlameH);
      flameGrad.addColorStop(0, '#ffffff');
      flameGrad.addColorStop(0.35, boss.phase === 2 ? '#ff385c' : '#00e5ff');
      flameGrad.addColorStop(1, 'rgba(0, 229, 255, 0)');
      ctx.fillStyle = flameGrad;
      ctx.beginPath();
      ctx.moveTo(tx - 3.5 * s, thrusterY + 2 * s);
      ctx.lineTo(tx, thrusterY + thrusterFlameH);
      ctx.lineTo(tx + 3.5 * s, thrusterY + 2 * s);
      ctx.closePath();
      ctx.fill();
    }

    // --- D. 5X / 25X Deca-Tier Hyper Boss Pulsing Titan Forcefield ---
    if (boss.decaTier > 0) {
      const pulse = Math.sin(boss.age * 8) * 4;
      ctx.strokeStyle = boss.phase === 2 ? '#ff0055' : '#00ffe5';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([12, 6]);
      ctx.beginPath();
      // Elliptical giant forcefield encompassing both spheres and cylinder
      ctx.ellipse(0, 0, 76 * s + pulse, 48 * s + pulse * 0.6, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Final Overload visual containment breach aura
    if (boss.isOverloading) {
      const pulse = 1 + Math.sin(boss.age * 16) * 0.15;
      ctx.save();
      ctx.strokeStyle = '#ff0055';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, (boss.radius + 12) * pulse, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#ff0055';
      ctx.font = 'bold 9px "JetBrains Mono", Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('⚠ CRITICAL OVERLOAD ⚠', 0, -boss.radius - 14);
      ctx.restore();
    }

    ctx.restore();
  }

  /**
   * Render impenetrable Atom Protection Barrier around user ship during nuclear sequence.
   * Features:
   * - High-energy spherical containment dome with glowing multi-stop plasma matrix
   * - Dual concentric deflector rings with counter-rotating phase alignments
   * - Orbiting containment satellite nodes around the barrier perimeter
   * - Hexagonal geodesic energy lattices deflecting blast heat and radiation
   * - Prominent tactical readout: [ ⚛ ATOM SHIELD // PROTECTED ⚛ ]
   * @param {CanvasRenderingContext2D} ctx
   * @param {Player} player
   * @param {Game} game
   */
  _renderAtomShield(ctx, player, game) {
    if (!player) return;
    const isShielded = Boolean(
      player.atomShieldActive ||
      player.atomShieldTimer > 0 ||
      (game && (game.nuclearMissile || game.mushroomBlast))
    );
    if (!isShielded) return;

    ctx.save();
    ctx.translate(player.x, player.y);

    const time = (typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.001;
    const pulse = 0.5 + 0.5 * Math.sin(time * 8);
    const hitFlash = Math.max(0, Math.min(1, (player.atomShieldFlashTimer || 0) / 0.22));
    const shieldR = 36 + Math.sin(time * 6) * 1.6 + hitFlash * 4;
    const isDetonating = Boolean(
      game && (game.nukeFlashTimer > 0 || (game.mushroomBlast && game.mushroomBlast.age < 3.2))
    );

    ctx.globalCompositeOperation = 'lighter';

    // 1. Radiant Multi-Stop Plasma Dome Interior Fill
    const grad = ctx.createRadialGradient(0, 0, 4, 0, 0, shieldR);
    grad.addColorStop(0, 'rgba(0, 255, 255, 0.06)');
    grad.addColorStop(0.55, 'rgba(0, 255, 255, 0.20)');
    grad.addColorStop(0.85, 'rgba(255, 215, 0, 0.30)');
    grad.addColorStop(1.0, isDetonating ? 'rgba(255, 255, 255, 0.75)' : 'rgba(0, 255, 255, 0.65)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, shieldR, 0, Math.PI * 2);
    ctx.fill();

    // 2. Geodesic Hexagonal Forcefield Lattice (diffuses blast impact)
    ctx.strokeStyle = isDetonating ? 'rgba(255, 255, 255, 0.6)' : 'rgba(56, 242, 255, 0.45)';
    ctx.lineWidth = 1.4;
    for (let layer = 0; layer < 2; layer++) {
      const hexR = shieldR * (layer === 0 ? 0.62 : 0.36);
      const hexRot = time * (layer === 0 ? 0.8 : -1.2);
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = hexRot + (i * Math.PI) / 3;
        const hx = Math.cos(a) * hexR;
        const hy = Math.sin(a) * hexR;
        if (i === 0) ctx.moveTo(hx, hy);
        else ctx.lineTo(hx, hy);
      }
      ctx.closePath();
      ctx.stroke();
    }

    // 3. Primary Glowing Outer Barrier Perimeter (+ Absorption Flare when eating bullets)
    ctx.strokeStyle = hitFlash > 0.1 || isDetonating ? '#ffffff' : '#00ffff';
    ctx.lineWidth = 2.4 + pulse * 1.2 + hitFlash * 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, shieldR, 0, Math.PI * 2);
    ctx.stroke();

    if (hitFlash > 0.05) {
      ctx.strokeStyle = `rgba(255, 215, 0, ${(hitFlash * 0.9).toFixed(2)})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, shieldR + 4.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 4. Secondary Counter-Rotating Dashed Deflector Ring
    ctx.save();
    ctx.strokeStyle = '#ffd700';
    ctx.lineWidth = 1.6;
    if (ctx.setLineDash) {
      ctx.setLineDash([7, 6]);
      ctx.lineDashOffset = -time * 26;
    }
    ctx.beginPath();
    ctx.arc(0, 0, shieldR - 4.5, 0, Math.PI * 2);
    ctx.stroke();
    if (ctx.setLineDash) ctx.setLineDash([]);
    ctx.restore();

    // 5. Orbiting Harmonic Deflector Containment Nodes
    for (let i = 0; i < 3; i++) {
      const nodeAngle = time * 2.6 + (i * Math.PI * 2) / 3;
      const nx = Math.cos(nodeAngle) * shieldR;
      const ny = Math.sin(nodeAngle) * shieldR;

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(nx, ny, 3.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#00ffff';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(nx, ny, 5.2, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 6. Surface Micro Electric Arcs (crackling radiation absorption)
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 4; i++) {
      const arcBase = time * 3.5 + i * 1.57;
      const arcX1 = Math.cos(arcBase) * shieldR;
      const arcY1 = Math.sin(arcBase) * shieldR;
      const arcMidX = Math.cos(arcBase + 0.18) * (shieldR + 3.5);
      const arcMidY = Math.sin(arcBase + 0.18) * (shieldR + 3.5);
      const arcX2 = Math.cos(arcBase + 0.35) * shieldR;
      const arcY2 = Math.sin(arcBase + 0.35) * shieldR;

      ctx.beginPath();
      ctx.moveTo(arcX1, arcY1);
      ctx.lineTo(arcMidX, arcMidY);
      ctx.lineTo(arcX2, arcY2);
      ctx.stroke();
    }

    // 7. Radiant Blast Corona during Detonation
    if (isDetonating) {
      const coronaR = shieldR + 8 + Math.sin(time * 16) * 4;
      ctx.strokeStyle = 'rgba(255, 215, 0, 0.7)';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.arc(0, 0, coronaR, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 8. Tactical Floating Protection HUD Badge
    ctx.restore(); // Back to world-space coordinates
    ctx.save();
    const shieldRemTxt = (player.atomShieldTimer || 0) > 0.1 ? ` (${player.atomShieldTimer.toFixed(1)}s)` : '';
    const tagText = `⚛ ATOM SHIELD // PROTECTED${shieldRemTxt}`;
    ctx.font = 'bold 10.5px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const tagW = (ctx.measureText ? ctx.measureText(tagText).width : tagText.length * 7) + 18;
    const tagH = 19;
    const tagX = player.x - tagW / 2;
    const tagY = player.y - shieldR - 17;

    // Badge Backdrop
    ctx.fillStyle = 'rgba(4, 15, 30, 0.88)';
    ctx.strokeStyle = '#00ffff';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    if (ctx.roundRect) {
      ctx.roundRect(tagX, tagY, tagW, tagH, 4);
    } else {
      ctx.rect(tagX, tagY, tagW, tagH);
    }
    ctx.fill();
    ctx.stroke();

    // Badge Text
    ctx.fillStyle = pulse > 0.4 ? '#00ffff' : '#ffd700';
    ctx.fillText(tagText, player.x, tagY + tagH / 2);

    ctx.restore();
  }

  /**
   * Render nuclear missile launched from spaceship in slow motion.
   * Features:
   * - Black aerodynamic nose cone warhead at top
   * - Yellow cylindrical fuselage with radioactive symbol in middle
   * - Olive green rear stage with delta guidance fins and engine nozzle at bottom
   * - Orange-yellow rocket exhaust flame & trailing plume
   * @param {CanvasRenderingContext2D} ctx
   * @param {object} m
   */
  _renderNuclearMissile(ctx, m) {
    // 0. Dashed targeting laser & pulsing ground-zero detonation reticle at targetY
    if (typeof m.targetY === 'number') {
      const pulse = 0.65 + 0.35 * Math.sin(m.age * 26);
      const tgtR = 16 + (1 - Math.min(1, m.age / Math.max(0.05, m.duration || 0.38))) * 18;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(255, 190, 77, ${(0.55 * pulse).toFixed(2)})`;
      ctx.lineWidth = 1.6;
      if (typeof ctx.setLineDash === 'function') {
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.moveTo(m.x, m.y - 26);
        ctx.lineTo(m.x, m.targetY);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.strokeStyle = `rgba(255, 72, 48, ${(0.85 * pulse).toFixed(2)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(m.x, m.targetY, tgtR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(m.x - tgtR - 5, m.targetY);
      ctx.lineTo(m.x + tgtR + 5, m.targetY);
      ctx.moveTo(m.x, m.targetY - tgtR - 5);
      ctx.lineTo(m.x, m.targetY + tgtR + 5);
      ctx.stroke();
      ctx.restore();
    }

    // 0b. Electric Cyan-Emerald Plasma Contrail & Wing-Pod Lightning Wake
    if (typeof m.startX === 'number' && typeof m.startY === 'number') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = 'rgba(103, 232, 249, 0.72)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(m.startX, m.startY);
      const segs = 5;
      for (let sIdx = 1; sIdx < segs; sIdx++) {
        const f = sIdx / segs;
        const jx = m.startX + (m.x - m.startX) * f + Math.sin(m.age * 42 + sIdx * 2.7) * 7;
        const jy = m.startY + (m.y + 18 - m.startY) * f;
        ctx.lineTo(jx, jy);
      }
      ctx.lineTo(m.x, m.y + 16);
      ctx.stroke();
      ctx.restore();
    }
    if (Array.isArray(m.trail) && m.trail.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < m.trail.length; i++) {
        const tp = m.trail[i];
        const frac = (i + 1) / m.trail.length;
        const r = 3.2 + (1 - frac) * 7.2;
        ctx.fillStyle = frac > 0.6
          ? `rgba(167, 243, 208, ${(frac * 0.76).toFixed(2)})`
          : `rgba(56, 242, 255, ${(frac * 0.56).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(tp.x, tp.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    ctx.save();
    ctx.translate(m.x, m.y);
    ctx.scale(1.28, 1.28);

    const wobble = Math.sin(m.age * 22) * 0.035;
    ctx.rotate(wobble);

    const w = 15;
    const halfW = w / 2;
    const nozzleY = 17;

    // 1. Electric Cyan-Emerald Rocket Plasma Exhaust Plume
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const flameLen = 36 + Math.sin(m.age * 55) * 7 + Math.random() * 5;
    if (typeof ctx.createLinearGradient === 'function') {
      const flameGrad = ctx.createLinearGradient(0, nozzleY, 0, nozzleY + flameLen);
      flameGrad.addColorStop(0, '#ffffff');
      flameGrad.addColorStop(0.28, '#67e8f9');
      flameGrad.addColorStop(0.68, '#10b981');
      flameGrad.addColorStop(1, 'rgba(16, 185, 129, 0)');
      ctx.fillStyle = flameGrad;
    } else {
      ctx.fillStyle = '#38f2ff';
    }

    ctx.beginPath();
    ctx.moveTo(-halfW * 0.75, nozzleY);
    ctx.quadraticCurveTo(-halfW * 1.25, nozzleY + flameLen * 0.45, 0, nozzleY + flameLen);
    ctx.quadraticCurveTo(halfW * 1.25, nozzleY + flameLen * 0.45, halfW * 0.75, nozzleY);
    ctx.closePath();
    ctx.fill();

    // Inner White-Yellow Rocket Core
    ctx.fillStyle = '#fffbc7';
    ctx.beginPath();
    ctx.moveTo(-halfW * 0.48, nozzleY);
    ctx.lineTo(0, nozzleY + flameLen * 0.58);
    ctx.lineTo(halfW * 0.48, nozzleY);
    ctx.closePath();
    ctx.fill();

    // Supersonic Mach shock cone around nose tip
    ctx.strokeStyle = 'rgba(224, 251, 255, 0.72)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-halfW * 1.35, -14);
    ctx.quadraticCurveTo(0, -48, halfW * 1.35, -14);
    ctx.stroke();
    ctx.restore();

    // 2. Bottom Stage: Olive Green Fuselage & Guidance Delta Fins
    ctx.fillStyle = '#4d612b'; // Olive green fin shadow
    ctx.strokeStyle = '#35451c';
    ctx.lineWidth = 1;
    // Left Fin
    ctx.beginPath();
    ctx.moveTo(-halfW, 2);
    ctx.lineTo(-halfW - 9, 18);
    ctx.lineTo(-halfW, 16);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Right Fin
    ctx.beginPath();
    ctx.moveTo(halfW, 2);
    ctx.lineTo(halfW + 9, 18);
    ctx.lineTo(halfW, 16);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Bottom Olive Green Fuselage Block
    const bottomH = 14;
    ctx.fillStyle = '#556b2f'; // Olive green
    ctx.fillRect(-halfW, 3, w, bottomH);

    // Rocket Nozzle Bell
    ctx.fillStyle = '#1c1f18';
    ctx.fillRect(-halfW * 0.75, 17, w * 0.75, 3);

    // 3. Middle Section: Hazard Yellow with Radioactive Trefoil
    const midH = 18;
    const midY = -15;
    ctx.fillStyle = '#ffd700'; // Vibrant hazard yellow
    ctx.fillRect(-halfW, midY, w, midH);

    // Separation panel lines
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.4)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-halfW, midY);
    ctx.lineTo(halfW, midY);
    ctx.moveTo(-halfW, 3);
    ctx.lineTo(halfW, 3);
    ctx.stroke();

    // Radioactive Hazard Symbol (Trefoil) on Yellow Fuselage
    const symY = midY + midH / 2;
    ctx.fillStyle = '#111111';

    // Center circular dot
    ctx.beginPath();
    ctx.arc(0, symY, 1.6, 0, Math.PI * 2);
    ctx.fill();

    // 3 Fan blades of the radioactive hazard trefoil
    const bladeInnerR = 2.4;
    const bladeOuterR = 5.2;
    const bladeSpread = 0.52;
    for (let k = 0; k < 3; k++) {
      const angle = (k * Math.PI * 2) / 3 - Math.PI / 2;
      ctx.beginPath();
      ctx.arc(0, symY, bladeOuterR, angle - bladeSpread / 2, angle + bladeSpread / 2);
      ctx.arc(0, symY, bladeInnerR, angle + bladeSpread / 2, angle - bladeSpread / 2, true);
      ctx.closePath();
      ctx.fill();
    }

    // 4. Top Section: Black Aerodynamic Nose Cone Warhead
    ctx.fillStyle = '#141414'; // Matte black
    ctx.beginPath();
    ctx.moveTo(-halfW, midY);
    ctx.quadraticCurveTo(-halfW * 0.9, midY - 14, 0, midY - 25); // Sharp ogive tip
    ctx.quadraticCurveTo(halfW * 0.9, midY - 14, halfW, midY);
    ctx.closePath();
    ctx.fill();

    // Highlight contour on nose cone + Dual Spinning Orbital Atomic Rings around Warhead
    ctx.strokeStyle = '#67e8f9';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let orb = 0; orb < 3; orb++) {
      ctx.save();
      ctx.translate(0, -4);
      ctx.rotate(orb * (Math.PI / 3) + m.age * 6.5);
      ctx.strokeStyle = orb % 2 === 0 ? 'rgba(56, 242, 255, 0.85)' : 'rgba(254, 240, 138, 0.78)';
      ctx.lineWidth = 1.3;
      if (typeof ctx.ellipse === 'function') {
        ctx.beginPath();
        ctx.ellipse(0, 0, 18, 6.2, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();

    ctx.restore();
  }

  _renderMushroomBlast(ctx, blast) {
    const t = Math.min(1, Math.max(0, blast.age / Math.max(0.1, blast.duration)));
    if (t >= 1) return;

    const bx = blast.x;
    const by = blast.y;
    const tintHex = blast.weaponColor || '#00E5FF';

    ctx.save();

    // 1. Blinding Thermal Flash & Fireball Bloom (age 0.00 - 0.42s)
    if (blast.age < 0.42) {
      const p = blast.age / 0.42;
      const coreR = 32 + (1 - Math.pow(1 - p, 2.2)) * 165;
      const coreAlpha = Math.max(0, 1 - p * p);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      if (typeof ctx.createRadialGradient === 'function') {
        const g = ctx.createRadialGradient(bx, by, 4, bx, by, coreR);
        g.addColorStop(0, `rgba(255, 255, 255, ${(0.96 * coreAlpha).toFixed(2)})`);
        g.addColorStop(0.28, `rgba(254, 240, 138, ${(0.84 * coreAlpha).toFixed(2)})`);
        g.addColorStop(0.58, `rgba(255, 115, 29, ${(0.56 * coreAlpha).toFixed(2)})`);
        g.addColorStop(0.82, _hexToRgba(tintHex, 0.34 * coreAlpha));
        g.addColorStop(1, 'rgba(0, 229, 255, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(bx, by, coreR, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 2. Iconic Rising Atomic Mushroom Cloud & Mach Condensation Collar (age 0.04 - duration)
    if (blast.age >= 0.04) {
      const mProg = Math.min(1, (blast.age - 0.04) / Math.max(0.2, blast.duration - 0.04));
      const riseEase = 1 - Math.pow(1 - Math.min(1, mProg * 1.45), 2.5);
      const fadeAlpha = mProg < 0.65 ? 1 : Math.max(0, 1 - (mProg - 0.65) / 0.35);
      const stemH = 22 + riseEase * 96;
      const capR = 26 + riseEase * 58;
      const capY = by - stemH;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = fadeAlpha * 0.92;

      // Ground skirt thermal flash
      this._drawFeatheredFirePlume(ctx, bx, by + 6, 36 + riseEase * 44, '#fff7ed', '#ff6a00', 0.45 * fadeAlpha);

      // Rising plasma stem column
      if (typeof ctx.createLinearGradient === 'function') {
        const stemGrad = ctx.createLinearGradient(bx - 16, by, bx + 16, capY);
        stemGrad.addColorStop(0, 'rgba(255, 120, 20, 0.72)');
        stemGrad.addColorStop(0.5, 'rgba(255, 220, 110, 0.85)');
        stemGrad.addColorStop(1, 'rgba(255, 255, 255, 0.78)');
        ctx.fillStyle = stemGrad;
      } else {
        ctx.fillStyle = 'rgba(255, 180, 60, 0.75)';
      }
      const stemW = 11 + riseEase * 9;
      ctx.beginPath();
      ctx.moveTo(bx - stemW * 1.35, by + 4);
      ctx.quadraticCurveTo(bx - stemW * 0.65, by - stemH * 0.5, bx - stemW * 0.9, capY + 6);
      ctx.lineTo(bx + stemW * 0.9, capY + 6);
      ctx.quadraticCurveTo(bx + stemW * 0.65, by - stemH * 0.5, bx + stemW * 1.35, by + 4);
      ctx.closePath();
      ctx.fill();

      // Toroidal Mach condensation collar around the stem
      ctx.strokeStyle = `rgba(224, 251, 255, ${(0.68 * fadeAlpha).toFixed(2)})`;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(bx, by - stemH * 0.54, stemW * 2.15, 6.5, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Billowing mushroom cap lobes + incandescent core
      this._drawFeatheredFirePlume(ctx, bx - capR * 0.38, capY + 6, capR * 0.72, '#fde047', '#ea580c', 0.85 * fadeAlpha);
      this._drawFeatheredFirePlume(ctx, bx + capR * 0.38, capY + 6, capR * 0.72, '#fde047', '#ea580c', 0.85 * fadeAlpha);
      this._drawFeatheredFirePlume(ctx, bx, capY - 6, capR * 0.95, '#ffffff', '#ff7b29', 0.95 * fadeAlpha);

      // Weapon-tinted plasma rim arc & glowing golden/cyan orbital atomic rings over crown
      ctx.strokeStyle = _hexToRgba(tintHex, 0.7 * fadeAlpha);
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(bx, capY + 2, capR * 0.88, Math.PI * 1.08, Math.PI * 1.92);
      ctx.stroke();

      for (let ar = 0; ar < 3; ar++) {
        ctx.save();
        ctx.translate(bx, by - stemH * 0.35);
        ctx.rotate(ar * (Math.PI / 3) + blast.age * 3.8);
        ctx.strokeStyle = ar === 0 ? `rgba(254, 240, 138, ${(0.72 * fadeAlpha).toFixed(2)})` : `rgba(56, 242, 255, ${(0.78 * fadeAlpha).toFixed(2)})`;
        ctx.lineWidth = 2.0;
        if (typeof ctx.ellipse === 'function') {
          ctx.beginPath();
          ctx.ellipse(0, 0, capR * 1.08, capR * 0.36, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }

      ctx.restore();
    }

    // 3. Primary Expanding Shockwave Ring + Secondary Harmonic Ring + Clear Perimeter Ticks & Geometric Shards
    if (blast.age >= 0.04 && blast.age <= 0.65) {
      const swP = Math.min(1, (blast.age - 0.04) / 0.56);
      const ringAlpha = Math.max(0, 1 - swP * 0.85);
      const wr = blast.waveRadius || 20;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = ringAlpha;
      ctx.lineWidth = 9;
      ctx.strokeStyle = swP < 0.28 ? '#ffffff' : '#00E5FF';
      ctx.beginPath();
      ctx.arc(bx, by, wr, 0, Math.PI * 2);
      ctx.stroke();

      // Secondary inner thermal shock ring
      ctx.lineWidth = 3.2;
      ctx.strokeStyle = '#ffbe4d';
      ctx.beginPath();
      ctx.arc(bx, by, Math.max(10, wr * 0.7), 0, Math.PI * 2);
      ctx.stroke();

      // Clear-radius dashed tactical ring along exact outer damage front
      if (typeof ctx.setLineDash === 'function') {
        ctx.setLineDash([12, 10]);
        ctx.lineWidth = 1.8;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
        ctx.beginPath();
        ctx.arc(bx, by, wr + 6, swP * 1.8, swP * 1.8 + Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Geometric Hex/Triangle circuit shards expanding outward along the wave front
      if (Array.isArray(blast.shards)) {
        for (const sh of blast.shards) {
          const sr = wr * (sh.speedMult || 0.85);
          const sx = bx + Math.cos(sh.ang) * sr;
          const sy = by + Math.sin(sh.ang) * sr;
          const sz = Math.max(3, (sh.size || 8) * (1 - swP * 0.35));
          const sides = sh.shape === 'tri' ? 3 : 6;
          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate(sh.ang + swP * 2.4);
          ctx.strokeStyle = sh.shape === 'tri' ? '#ffd700' : '#00E5FF';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          for (let k = 0; k < sides; k++) {
            const ka = (k / sides) * Math.PI * 2;
            const kx = Math.cos(ka) * sz;
            const ky = Math.sin(ka) * sz;
            if (k === 0) ctx.moveTo(kx, ky);
            else ctx.lineTo(kx, ky);
          }
          ctx.closePath();
          ctx.stroke();
          ctx.restore();
        }
      }
      ctx.restore();
    }

    ctx.restore();
  }

  _drawFeatheredFirePlume(ctx, cx, cy, r, innerColor, midColor, opacity) {
    if (r <= 1 || opacity <= 0.01) return;
    if (!this._firePlumeStamps) this._firePlumeStamps = new Map();
    const key = `${innerColor}|${midColor}`;
    let stamp = this._firePlumeStamps.get(key);
    if (!stamp && typeof document !== 'undefined' && typeof document.createElement === 'function' && this._firePlumeStamps.size < 12) {
      try {
        const off = document.createElement('canvas');
        off.width = 64;
        off.height = 64;
        const octx = off.getContext?.('2d');
        if (octx && typeof octx.createRadialGradient === 'function') {
          const grad = octx.createRadialGradient(32, 32, 1.5, 32, 32, 32);
          grad.addColorStop(0, innerColor);
          grad.addColorStop(0.45, midColor);
          grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
          octx.fillStyle = grad;
          octx.fillRect(0, 0, 64, 64);
          this._firePlumeStamps.set(key, off);
          stamp = off;
        }
      } catch (_) {}
    }
    ctx.save();
    ctx.globalAlpha *= opacity;
    if (stamp && typeof ctx.drawImage === 'function') {
      ctx.drawImage(stamp, cx - r, cy - r, r * 2, r * 2);
    } else if (typeof ctx.createRadialGradient === 'function') {
      const grad = ctx.createRadialGradient(cx, cy, r * 0.05, cx, cy, r);
      grad.addColorStop(0, innerColor);
      grad.addColorStop(0.45, midColor);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    } else {
      ctx.fillStyle = midColor;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /**
   * Project & draw a 4D Tesseract (Hypercube) rotating across XW, ZW, XY, and YZ spacetime planes.
   */
  _render4DTesseract(ctx, cx, cy, size, t4, outerStroke, innerStroke) {
    ctx.save();
    ctx.translate(cx, cy);

    const cosXW = Math.cos(t4 * 1.1);
    const sinXW = Math.sin(t4 * 1.1);
    const cosZW = Math.cos(t4 * 0.85);
    const sinZW = Math.sin(t4 * 0.85);
    const cosXY = Math.cos(t4 * 0.65);
    const sinXY = Math.sin(t4 * 0.65);

    const verts = [];
    for (let i = 0; i < 16; i++) {
      let x = i & 1 ? 1 : -1;
      let y = i & 2 ? 1 : -1;
      let z = i & 4 ? 1 : -1;
      let w = i & 8 ? 1 : -1;

      // 4D Rotation in XW plane
      const nx = x * cosXW - w * sinXW;
      const nw = x * sinXW + w * cosXW;
      x = nx;
      w = nw;

      // 4D Rotation in ZW plane
      const nz = z * cosZW - w * sinZW;
      w = z * sinZW + w * cosZW;
      z = nz;

      // 3D Rotation in XY plane
      const rx = x * cosXY - y * sinXY;
      const ry = x * sinXY + y * cosXY;
      x = rx;
      y = ry;

      // Stereographic 4D -> 3D -> 2D perspective projection
      const wDist = 2.4 / (2.9 - w);
      const px = x * wDist;
      const py = y * wDist;
      const pz = z * wDist;
      const zDist = 2.2 / (2.8 - pz * 0.55);

      verts.push({ x: px * zDist * size, y: py * zDist * size, isInner: (i & 8) !== 0 });
    }

    ctx.lineWidth = 1.25;
    for (let a = 0; a < 16; a++) {
      for (let bit = 0; bit < 4; bit++) {
        const b = a ^ (1 << bit);
        if (b > a) {
          ctx.strokeStyle = bit === 3 ? innerStroke : outerStroke;
          ctx.beginPath();
          ctx.moveTo(verts[a].x, verts[a].y);
          ctx.lineTo(verts[b].x, verts[b].y);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  _renderTsarBombMunition(ctx, tb) {
    const isFlight = tb.stage === 'flight';
    const prog = isFlight
      ? Math.min(1, (tb.stageAge || 0) / Math.max(0.1, tb.flightDuration || 1.7))
      : Math.min(1, (tb.stageAge ?? tb.age) / Math.max(0.1, tb.releaseDuration || 1.8));

    // Shot 2 Backdrop Atmosphere: Hardened Bunker Target + Twilight Storm Streaks & Canyon Horizon
    if (isFlight) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 14; i++) {
        const sx = ((tb.x + i * 95 + tb.age * 680) % (this.width + 120)) - 60;
        const sy = ((tb.y - 180 + i * 32) % this.height);
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx - 68, sy + 18);
        ctx.stroke();
      }
      // Hardened concrete military target bunker silhouette at target coordinates
      const tx = tb.targetX ?? this.width * 0.5;
      const ty = tb.targetY ?? this.height * 0.45;
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(tx - 26, ty + 14);
      ctx.lineTo(tx - 16, ty - 6);
      ctx.lineTo(tx + 16, ty - 6);
      ctx.lineTo(tx + 26, ty + 14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (typeof tb.shipX === 'number' && typeof tb.shipY === 'number') {
      // Left-Wing Ordnance Silo Fiery Ignition Plume connecting Pod -> Ascending TSAR Rocket
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      if (typeof ctx.createLinearGradient === 'function') {
        const tg = ctx.createLinearGradient(tb.x, tb.y + 14, tb.shipX, tb.shipY);
        tg.addColorStop(0, '#fff4cc');
        tg.addColorStop(0.45, '#ff8c1a');
        tg.addColorStop(1, 'rgba(255, 42, 0, 0.15)');
        ctx.strokeStyle = tg;
      } else {
        ctx.strokeStyle = '#ff8c1a';
      }
      ctx.lineWidth = 7.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(tb.shipX, tb.shipY);
      ctx.lineTo(tb.x, tb.y + 14);
      ctx.stroke();
      ctx.restore();
    }

    // 4D Spacetime Hypercube (Tesseract) Warping Around Dropping/Cruising Warhead
    this._render4DTesseract(
      ctx,
      tb.x,
      tb.y,
      26 + Math.sin(tb.age * 4) * 4,
      tb.age * 2.1,
      'rgba(220, 38, 38, 0.7)',
      'rgba(224, 247, 255, 0.8)'
    );

    ctx.save();
    ctx.translate(tb.x, tb.y);

    // Blood-red arming reticle ring & flashing strobe
    const strobe = 0.5 + 0.5 * Math.sin(tb.age * (14 + prog * 18));
    ctx.save();
    ctx.rotate(tb.age * 2.0);
    ctx.strokeStyle = `rgba(239, 68, 68, ${0.4 + 0.5 * strobe})`;
    ctx.lineWidth = 1.6;
    if (ctx.setLineDash) ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.arc(0, 0, isFlight ? 24 : 30 - prog * 6, 0, Math.PI * 2);
    ctx.stroke();
    if (ctx.setLineDash) ctx.setLineDash([]);
    ctx.restore();

    const orient = isFlight ? ((tb.angle || 0) - Math.PI * 0.5) : Math.sin(tb.age * 7) * 0.08;
    ctx.rotate(orient);

    // 1. Folded Wings Snapping Open with Mechanical Precision (Shot 1 -> Shot 2)
    const wDeploy = tb.wingDeploy ?? (isFlight ? 1 : Math.min(1, prog * 2));
    if (wDeploy > 0.05) {
      const span = 24 * wDeploy;
      ctx.fillStyle = '#1e2430';
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, -4);
      ctx.lineTo(-span, 3);
      ctx.lineTo(-span * 0.85, 8);
      ctx.lineTo(0, 4);
      ctx.lineTo(span * 0.85, 8);
      ctx.lineTo(span, 3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // 2. Blinding Orange-Blue Rocket Booster Ignition & White Contrail Smoke
    if (tb.boosterIgnited || isFlight) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const flameLen = (isFlight ? 42 : 28) + Math.random() * 8;
      if (typeof ctx.createLinearGradient === 'function') {
        const bg = ctx.createLinearGradient(0, -15, 0, -15 - flameLen);
        bg.addColorStop(0, '#38bdf8');
        bg.addColorStop(0.28, '#ffffff');
        bg.addColorStop(0.62, '#ff7b29');
        bg.addColorStop(1, 'rgba(255, 90, 0, 0)');
        ctx.fillStyle = bg;
      } else {
        ctx.fillStyle = '#ff7b29';
      }
      ctx.beginPath();
      ctx.moveTo(-4, -15);
      ctx.lineTo(0, -15 - flameLen);
      ctx.lineTo(4, -15);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 3. 3D Matte-Charcoal Stealth Cruise / AN602 Casing with Frost & Heat Shimmer
    if (typeof ctx.createLinearGradient === 'function') {
      const cg = ctx.createLinearGradient(-8, 0, 8, 0);
      cg.addColorStop(0, '#07090d');
      cg.addColorStop(0.35, '#2b3240');
      cg.addColorStop(0.7, '#141821');
      cg.addColorStop(1, '#07090d');
      ctx.fillStyle = cg;
    } else {
      ctx.fillStyle = '#0f172a';
    }
    ctx.strokeStyle = isFlight ? '#bae6fd' : '#94a3b8';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    this._drawRoundedRect(ctx, -7.5, -15, 15, 28, 5);
    ctx.fill();
    ctx.stroke();

    // Aerodynamic nose cone + Mach heat shimmer cone during supersonic flight
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.moveTo(-7.5, 13);
    ctx.quadraticCurveTo(0, 23, 7.5, 13);
    ctx.closePath();
    ctx.fill();

    if (isFlight) {
      ctx.strokeStyle = 'rgba(255, 230, 170, 0.6)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(-16, 4);
      ctx.quadraticCurveTo(0, 26, 16, 4);
      ctx.stroke();
    }

    ctx.save();
    ctx.translate(0, -1);
    this._drawRadioactiveIcon(ctx, 5.8, '#dc2626', '#ff1a1a');
    ctx.restore();

    ctx.fillStyle = strobe > 0.5 ? '#ff1a1a' : '#7f1d1d';
    ctx.beginPath();
    ctx.arc(0, 11, 2.0, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  _renderTsarImpactFireball(ctx, tb) {
    const prog = Math.min(1, (tb.stageAge || 0) / Math.max(0.1, tb.impactDuration || 1.2));
    const r = tb.impactRadius || 60;
    const bx = tb.x;
    const by = tb.y;

    ctx.save();
    // 1. Desert floor supersonic shockwave ring expanding across concrete bunker site
    ctx.strokeStyle = `rgba(255, 224, 160, ${0.9 - prog * 0.45})`;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(bx, by, r * 1.45, 0, Math.PI * 2);
    ctx.stroke();

    // 2. Blinding White-Orange Thermobaric Impact Fireball erupting upward
    ctx.globalCompositeOperation = 'lighter';
    if (typeof ctx.createRadialGradient === 'function') {
      const fb = ctx.createRadialGradient(bx, by, r * 0.08, bx, by, r);
      fb.addColorStop(0, '#ffffff');
      fb.addColorStop(0.32, '#fef08a');
      fb.addColorStop(0.66, '#ff6b1a');
      fb.addColorStop(1, 'rgba(180, 20, 4, 0)');
      ctx.fillStyle = fb;
    } else {
      ctx.fillStyle = '#ff9f1c';
    }
    ctx.beginPath();
    ctx.arc(bx, by, r, 0, Math.PI * 2);
    ctx.fill();

    // 3. Dramatic 70mm IMAX Horizontal Anamorphic Lens Flare Streak
    ctx.fillStyle = `rgba(255, 244, 214, ${0.82 * (1 - prog * 0.35)})`;
    ctx.fillRect(0, by - 4, this.width, 8);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.fillRect(bx - r * 1.8, by - 1.5, r * 3.6, 3);
    ctx.restore();
  }

  _renderTsarBlast(ctx, tb) {
    // TSAR BOMBA (2.10s Total): Bright Ignition Core (0.35-0.65s) + 1 thick red-orange ring (0.42-1.25s, Thickness 20px, Max Scale 2.3)
    const bx = tb.x;
    const by = tb.y;

    ctx.save();

    // Ignition fireball core & mushroom cloud silhouette during blast
    if (tb.blastAge < 1.35) {
      const mProg = Math.min(1, tb.blastAge / 1.35);
      const mFade = mProg < 0.6 ? 1 : Math.max(0, 1 - (mProg - 0.6) / 0.4);
      const stemH = 24 + mProg * 72;
      const capR = 28 + Math.min(1, mProg * 1.4) * 52;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.85 * mFade;
      this._drawFeatheredFirePlume(ctx, bx, by - stemH, capR * 0.9, '#fde047', '#ea580c', 0.8 * mFade);
      this._drawFeatheredFirePlume(ctx, bx - capR * 0.35, by - stemH + 8, capR * 0.65, '#ff9f1c', '#dc2626', 0.72 * mFade);
      this._drawFeatheredFirePlume(ctx, bx + capR * 0.35, by - stemH + 8, capR * 0.65, '#ff9f1c', '#dc2626', 0.72 * mFade);
      ctx.restore();
    }
    if (tb.blastAge < 0.45) {
      const p = tb.blastAge / 0.45;
      const sAlpha = Math.max(0, 1 - p);
      const sphereR = Math.max(24, tb.coreSphereRadius || 40);
      const tintCore = tb.weaponColor || '#FF6E28';
      if (typeof ctx.createRadialGradient === 'function') {
        const coreGrad = ctx.createRadialGradient(bx, by, sphereR * 0.05, bx, by, sphereR);
        coreGrad.addColorStop(0, `rgba(255, 255, 255, ${(0.92 * sAlpha).toFixed(2)})`);
        coreGrad.addColorStop(0.45, _hexToRgba(tintCore, 0.72 * sAlpha));
        coreGrad.addColorStop(0.85, `rgba(139, 0, 0, ${(0.38 * sAlpha).toFixed(2)})`);
        coreGrad.addColorStop(1, 'rgba(139, 0, 0, 0)');
        ctx.fillStyle = coreGrad;
        ctx.beginPath();
        ctx.arc(bx, by, sphereR, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Single Active Thick Red-Orange Shockwave Ring (0.42 - 1.25s -> blastAge 0.07 - 0.90s, Thickness 20px, #FF2A00 -> #8B0000)
    if (tb.blastAge >= 0.07 && tb.blastAge <= 0.92 && tb.waveRadius > 0) {
      const swProg = Math.min(1, (tb.blastAge - 0.07) / 0.83);
      const ringAlpha = Math.max(0, 1 - swProg * 0.82);
      const wr = tb.waveRadius;
      ctx.save();
      ctx.globalAlpha = ringAlpha;
      if (this._isGlowEnabled() && !this.performanceMode && typeof ctx.createRadialGradient === 'function') {
        ctx.lineWidth = 20;
        const rGrad = ctx.createRadialGradient(bx, by, Math.max(1, wr - 14), bx, by, wr + 14);
        rGrad.addColorStop(0, '#8B0000');
        rGrad.addColorStop(0.5, '#FF2A00');
        rGrad.addColorStop(1, '#ff9a3c');
        ctx.strokeStyle = rGrad;
        ctx.beginPath();
        ctx.arc(bx, by, wr, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.lineWidth = 14;
        ctx.strokeStyle = '#FF2A00';
        ctx.beginPath();
        ctx.arc(bx, by, wr, 0, Math.PI * 2);
        ctx.stroke();
        ctx.lineWidth = 5;
        ctx.strokeStyle = '#ff9a3c';
        ctx.beginPath();
        ctx.arc(bx, by, wr + 5, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.restore();
  }

  _renderMegaLaser(ctx, player) {
    const startX = player.x + Math.cos(player.angle) * 20;
    const startY = player.y + Math.sin(player.angle) * 20;
    const beamLen = 1200;
    const endX = startX + Math.cos(player.angle) * beamLen;
    const endY = startY + Math.sin(player.angle) * beamLen;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';

    // Outer plasma containment sheath
    ctx.strokeStyle = 'rgba(0, 255, 229, 0.36)';
    ctx.lineWidth = 22 + Math.sin(now * 0.04) * 5;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(endX, endY);
    ctx.stroke();

    // Secondary helical cyan-blue ion beam
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
    ctx.lineWidth = 11 + Math.cos(now * 0.05) * 2;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(endX, endY);
    ctx.stroke();

    // High-energy white hyper-beam core
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4.6;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(endX, endY);
    ctx.stroke();

    // Muzzle capacitor ionization flare
    ctx.fillStyle = '#e0f7ff';
    ctx.beginPath();
    ctx.arc(startX, startY, 9 + Math.sin(now * 0.06) * 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  _renderProjectiles(ctx, projectiles) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const highContrastShots = Boolean(Storage.getHighContrastShots?.());
    const playerShotAlpha = projectiles.length > 30 ? 0.48 : projectiles.length > 18 ? 0.70 : 1.0;

    // Lazy initialize cached hi-tech ion tracer gradient
    if (!this._tracerGrad) {
      this._tracerGrad = ctx.createLinearGradient(-32, 0, 0, 0);
      this._tracerGrad.addColorStop(0, 'rgba(0, 243, 255, 0)');
      this._tracerGrad.addColorStop(0.45, 'rgba(56, 242, 255, 0.55)');
      this._tracerGrad.addColorStop(1, 'rgba(255, 240, 140, 0.96)');
    }

    const vwCull = this.width + 40;
    const vhCull = this.height + 40;
    const portraitShotBoost = (this.height > this.width && this.width < 560) ? 1.14 : 1.0;
    for (const p of projectiles) {
      if (p.x < -40 || p.x > vwCull || p.y < -40 || p.y > vhCull) continue;
      const eBoost = !p.isPlayer && highContrastShots ? 1.5 : 0;
      const drawR = ((p.radius || 5) + eBoost) * portraitShotBoost;
      if (!p.isPlayer && ((p.trailStrength || 0) > 0.08 || highContrastShots || !this.performanceMode) && !this.performanceMode) {
        const ts = highContrastShots ? Math.max(0.65, p.trailStrength || 0.5) : Math.max(0.42, p.trailStrength || 0.42);
        const isFastZone = (p.timeScale || 1) > 1.15;
        const isSlowZone = (p.timeScale || 1) < 0.92;
        const tAngle = Math.atan2(p.vy || 0, p.vx || 0);
        const tLen = (18 + 22 * ts) * (highContrastShots ? 1.35 : 1.0);
        ctx.save();
        ctx.globalAlpha = Math.min(0.78, 0.34 + ts * 0.44);
        ctx.strokeStyle = isFastZone ? '#ff4466' : isSlowZone ? '#00E5FF' : (p.color || '#ff7b29');
        ctx.lineWidth = Math.max(2.0, drawR * 0.72);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - Math.cos(tAngle) * tLen, p.y - Math.sin(tAngle) * tLen);
        ctx.stroke();
        if (!isFastZone && (p.tintStrength || 0) > 0.25) {
          ctx.globalAlpha = 0.22;
          ctx.fillStyle = '#00E5FF';
          ctx.beginPath();
          ctx.arc(p.x - Math.cos(tAngle) * 5, p.y - Math.sin(tAngle) * 5, drawR, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      if (highContrastShots && !p.isPlayer) {
        ctx.save();
        ctx.globalCompositeOperation = 'source-over';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, drawR + 3.0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (!p.isPlayer) {
        // Threat-coded outer ring & color-blind shape cues (diamond = heavy/homing vs circle = plasma vs bar = rail)
        const isHeavyThreat = (p.damage || 12) >= 20 || (p.radius || 5) >= 8 || p.kind === 'homing_enemy';
        const isFastThreat = !isHeavyThreat && (p.speed || 0) >= 270;
        if (isHeavyThreat) {
          ctx.save();
          ctx.globalCompositeOperation = 'source-over';
          ctx.strokeStyle = 'rgba(255, 56, 92, 0.85)';
          ctx.lineWidth = 1.9;
          const hr = drawR + 3.2;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y - hr);
          ctx.lineTo(p.x + hr, p.y);
          ctx.lineTo(p.x, p.y + hr);
          ctx.lineTo(p.x - hr, p.y);
          ctx.closePath();
          ctx.stroke();
          if (p.kind === 'homing_enemy' && (Math.abs(p.vx || 0) + Math.abs(p.vy || 0)) > 10) {
            const ang = Math.atan2(p.vy || 0, p.vx || 0);
            ctx.globalAlpha = 0.28;
            ctx.strokeStyle = '#d8b4fe';
            ctx.lineWidth = 1.25;
            if (typeof ctx.setLineDash === 'function') ctx.setLineDash([4, 4]);
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.quadraticCurveTo(
              p.x + Math.cos(ang) * 24,
              p.y + Math.sin(ang) * 24,
              p.x + Math.cos(ang + 0.16) * 44,
              p.y + Math.sin(ang + 0.16) * 44
            );
            ctx.stroke();
            if (typeof ctx.setLineDash === 'function') ctx.setLineDash([]);
          }
          ctx.restore();
        } else if (isFastThreat) {
          ctx.save();
          ctx.globalCompositeOperation = 'source-over';
          ctx.strokeStyle = 'rgba(255, 190, 61, 0.78)';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(p.x, p.y, drawR + 2.4, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      }
      ctx.strokeStyle = p.color;
      ctx.fillStyle = p.color;
      if (p.kind === 'missile') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        // Hi-tech vectored exhaust flare
        ctx.fillStyle = 'rgba(56, 242, 255, 0.45)';
        ctx.beginPath();
        ctx.moveTo(-16, 0);
        ctx.lineTo(-5, -3.5);
        ctx.lineTo(-5, 3.5);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#ff7b29';
        ctx.beginPath();
        ctx.moveTo(11, 0);
        ctx.lineTo(-7, -4.5);
        ctx.lineTo(-4, 0);
        ctx.lineTo(-7, 4.5);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#e0f7ff';
        ctx.fillRect(-2, -1.5, 7, 3);
        ctx.restore();
      } else if (p.isPlayer && p.kind === 'laser') {
        // High-Energy Coherent Ion Rail Bolt with Soft Gradient Beam Falloff & Focusing Ring
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);

        const isMagenta = p.color === '#ff3df2';
        if (typeof ctx.createLinearGradient === 'function') {
          const beamTail = ctx.createLinearGradient(-24, 0, 14, 0);
          beamTail.addColorStop(0, 'rgba(0, 0, 0, 0)');
          beamTail.addColorStop(0.35, isMagenta ? 'rgba(255, 61, 242, 0.28)' : 'rgba(56, 242, 255, 0.30)');
          beamTail.addColorStop(1, isMagenta ? 'rgba(255, 61, 242, 0.52)' : 'rgba(56, 242, 255, 0.56)');
          ctx.fillStyle = beamTail;
          ctx.beginPath();
          this._drawRoundedRect(ctx, -24, -5.2, 39, 10.4, 5.2);
          ctx.fill();
        } else {
          ctx.fillStyle = isMagenta ? 'rgba(255, 61, 242, 0.35)' : 'rgba(56, 242, 255, 0.38)';
          ctx.beginPath();
          this._drawRoundedRect(ctx, -18, -4.8, 34, 9.6, 4.8);
          ctx.fill();
        }

        ctx.fillStyle = p.color;
        ctx.beginPath();
        this._drawRoundedRect(ctx, -15, -2.6, 29, 5.2, 2.6);
        ctx.fill();

        // Phase focusing collar ring
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.ellipse(-2, 0, 2.1, 4.8, 0, 0, Math.PI * 2);
        ctx.stroke();

        // Incandescent inner beam core
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        this._drawRoundedRect(ctx, -12, -1.2, 24, 2.4, 1.2);
        ctx.fill();

        ctx.beginPath();
        ctx.arc(13, 0, 2.0, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      } else if (p.isPlayer && p.kind === 'shotgun') {
        // High-Tech Superheated Plasma Flechette Slug
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.fillStyle = 'rgba(255, 120, 20, 0.42)';
        ctx.beginPath();
        ctx.arc(0, 0, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ff7b00';
        ctx.beginPath();
        ctx.moveTo(8, 0);
        ctx.lineTo(-4, -3.5);
        ctx.lineTo(-2, 0);
        ctx.lineTo(-4, 3.5);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#fff4cc';
        ctx.beginPath();
        ctx.ellipse(2, 0, 3.6, 1.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (p.isPlayer && p.kind === 'seeker') {
        // High-Tech Micro-Seeker Dart with Active Telemetry Ring & Ion Trail
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.fillStyle = 'rgba(168, 85, 247, 0.6)';
        ctx.beginPath();
        ctx.moveTo(-18, 0);
        ctx.lineTo(-4, -2.5);
        ctx.lineTo(-4, 2.5);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#c084fc';
        ctx.beginPath();
        ctx.moveTo(10, 0);
        ctx.lineTo(-5, -4);
        ctx.lineTo(-2, 0);
        ctx.lineTo(-5, 4);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(56, 242, 255, 0.7)';
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.arc(1, 0, 5.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#38f2ff';
        ctx.fillRect(1, -1.2, 4.5, 2.4);
        ctx.restore();
      } else if (p.isPlayer) {
        // Hypersonic Rail-Vulcan Sabot Dart with Density-Calibrated Ionized Wake
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);

        ctx.save();
        ctx.globalAlpha = playerShotAlpha * 0.72;
        ctx.fillStyle = this._tracerGrad;
        ctx.beginPath();
        ctx.moveTo(projectiles.length > 20 ? -20 : -28, 0);
        ctx.lineTo(-4, -2.4);
        ctx.lineTo(-4, 2.4);
        ctx.closePath();
        ctx.fill();

        // Electromagnetic plasma halo (calmed during heavy fire so enemy threats stay crisp)
        ctx.fillStyle = `rgba(66, 255, 158, ${(0.28 * playerShotAlpha).toFixed(2)})`;
        ctx.beginPath();
        ctx.moveTo(-6, -4.0);
        ctx.lineTo(5, -4.0);
        ctx.quadraticCurveTo(14, -2.2, 16, 0);
        ctx.quadraticCurveTo(14, 2.2, 5, 4.0);
        ctx.lineTo(-6, 4.0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        // Mach shock-collar ring
        ctx.strokeStyle = `rgba(110, 231, 183, ${(0.75 * playerShotAlpha).toFixed(2)})`;
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.ellipse(-4, 0, 1.4, 3.8, 0, 0, Math.PI * 2);
        ctx.stroke();

        // Hi-tech emerald/gold plasma needle head
        ctx.fillStyle = (!p.color || p.color === '#ffb703') ? '#42ff9e' : p.color;
        ctx.beginPath();
        ctx.moveTo(-4, -2.5);
        ctx.lineTo(5, -2.5);
        ctx.quadraticCurveTo(12, -1.6, 14, 0);
        ctx.quadraticCurveTo(12, 1.6, 5, 2.5);
        ctx.lineTo(-4, 2.5);
        ctx.closePath();
        ctx.fill();

        // Incandescent white-cyan ionized spine
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(-2, -0.9);
        ctx.lineTo(7, -0.9);
        ctx.quadraticCurveTo(11, -0.4, 12.5, 0);
        ctx.quadraticCurveTo(11, 0.4, 7, 0.9);
        ctx.lineTo(-2, 0.9);
        ctx.closePath();
        ctx.fill();

        ctx.restore();
      } else if (p.kind === 'droplet' || p.color === '#ffffff') {
        // Radiant White Drop Bullet with Electric Cyan Aura (Boss Danmaku)
        ctx.save();
        ctx.translate(p.x, p.y);
        const bulletAngle = Math.atan2(p.vy, p.vx);
        ctx.rotate(bulletAngle);

        const r = p.radius || 6.5;
        const tailLen = r * 2.8;

        // 1. High-contrast dark outline backing (instant readability over explosions)
        ctx.globalCompositeOperation = 'source-over';
        ctx.strokeStyle = 'rgba(10, 18, 32, 0.9)';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.arc(0, 0, r + 1, -Math.PI / 2, Math.PI / 2);
        ctx.lineTo(-tailLen - 1.5, 0);
        ctx.closePath();
        ctx.stroke();

        // 2. Electric Cyan outer glow aura
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = 'rgba(56, 242, 255, 0.45)';
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.45, -Math.PI / 2, Math.PI / 2);
        ctx.lineTo(-tailLen * 1.25, 0);
        ctx.closePath();
        ctx.fill();

        // 3. Teardrop fluid body (pure radiant white)
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, r, -Math.PI / 2, Math.PI / 2);
        ctx.lineTo(-tailLen, 0);
        ctx.closePath();
        ctx.fill();

        // 4. White-hot diamond core highlight
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(r * 0.25, 0, r * 0.52, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      } else if (p.kind === 'rail' || (!p.isPlayer && p.damage >= 25)) {
        // High-velocity Piercing Sniper Rail Needle Bolt
        ctx.save();
        ctx.translate(p.x, p.y);
        const bulletAngle = Math.atan2(p.vy, p.vx);
        ctx.rotate(bulletAngle);

        const length = 26;
        const halfWidth = 3.5;

        // 1. Red trailing energy wake
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = 'rgba(239, 68, 68, 0.35)';
        ctx.beginPath();
        ctx.moveTo(-length * 1.4, 0);
        ctx.lineTo(-length * 0.4, -halfWidth * 1.8);
        ctx.lineTo(-length * 0.4, halfWidth * 1.8);
        ctx.closePath();
        ctx.fill();

        // 2. High-contrast dark outer needle contour
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = 'rgba(15, 20, 30, 0.95)';
        ctx.beginPath();
        ctx.moveTo(length * 0.6, 0);
        ctx.lineTo(-length * 0.5, -halfWidth - 1);
        ctx.lineTo(-length * 0.7, 0);
        ctx.lineTo(-length * 0.5, halfWidth + 1);
        ctx.closePath();
        ctx.fill();

        // 3. Incandescent crimson rail needle body
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.moveTo(length * 0.5, 0);
        ctx.lineTo(-length * 0.45, -halfWidth);
        ctx.lineTo(-length * 0.6, 0);
        ctx.lineTo(-length * 0.45, halfWidth);
        ctx.closePath();
        ctx.fill();

        // 4. Pure white ionization core line
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(-length * 0.35, 0);
        ctx.lineTo(length * 0.4, 0);
        ctx.stroke();

        ctx.restore();
      } else if (p.color === '#ffb838' || p.color === '#facc15') {
        // Solar Gold Orbiter / Expanding Ring Plasma Orb
        ctx.save();
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = 'rgba(12, 18, 30, 0.92)';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius + 1.6, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = 'rgba(255, 184, 56, 0.5)';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius * 1.3, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ffb838';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius * 0.42, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (p.color === '#c084fc' || p.color === '#a855f7') {
        // Void Violet Heavy Cruiser / Elite Orb
        ctx.save();
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = 'rgba(10, 12, 28, 0.92)';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius + 1.6, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = 'rgba(192, 132, 252, 0.45)';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius * 1.35, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius * 0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        // Fiery Enemy Plasma Dart Bolts (elongated warm orange-amber needle with glowing exhaust tail & white-hot core)
        const effR = (p.radius || 5) + (highContrastShots ? 1.5 : 0);
        const bAng = (p.vx || p.vy) ? Math.atan2(p.vy || 0, p.vx || 0) : Math.PI / 2;
        const boltCol = p.color && p.color !== '#ff385c' ? p.color : '#ff6d1f';
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(bAng);

        // 1. Dark contrast backing for clean legibility over bright explosions & planets
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = 'rgba(10, 14, 24, 0.88)';
        ctx.beginPath();
        ctx.moveTo(effR * 1.65, 0);
        ctx.lineTo(effR * 0.1, -effR * 0.92);
        ctx.lineTo(-effR * 3.1, 0);
        ctx.lineTo(effR * 0.1, effR * 0.92);
        ctx.closePath();
        ctx.fill();

        // 2. Outer fiery amber-crimson aura + tapered flame tail
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = boltCol;
        ctx.globalAlpha = 0.55;
        ctx.beginPath();
        ctx.moveTo(effR * 1.55, 0);
        ctx.lineTo(0, -effR * 1.05);
        ctx.lineTo(-effR * 3.6, 0);
        ctx.lineTo(0, effR * 1.05);
        ctx.closePath();
        ctx.fill();

        // 3. Bright glowing orange-gold dart body
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#ff9f2e';
        ctx.beginPath();
        ctx.moveTo(effR * 1.4, 0);
        ctx.lineTo(0, -effR * 0.65);
        ctx.lineTo(-effR * 2.4, 0);
        ctx.lineTo(0, effR * 0.65);
        ctx.closePath();
        ctx.fill();

        // 4. White-hot ionized inner needle core
        ctx.fillStyle = '#fff9e6';
        ctx.beginPath();
        ctx.moveTo(effR * 1.15, 0);
        ctx.lineTo(effR * 0.05, -effR * 0.30);
        ctx.lineTo(-effR * 1.35, 0);
        ctx.lineTo(effR * 0.05, effR * 0.30);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // Final readability pass: a compact specular core and velocity-aligned
      // energy wake make every projectile legible against bright nebulae.
      // Keep this allocation-light (no per-projectile gradients or filters).
      const vx = p.vx || 0;
      const vy = p.vy || 0;
      const velocityAngle = Math.atan2(vy, vx);
      const speed = Math.hypot(vx, vy);
      const accent = p.isPlayer
        ? (p.color || '#38f2ff')
        : (p.color || '#ff8a32');
      const coreR = Math.max(1.15, Math.min(3.2, drawR * 0.42));
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(velocityAngle);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = p.isPlayer ? 0.52 : 0.38;
      ctx.strokeStyle = accent;
      ctx.lineWidth = Math.max(1, drawR * 0.28);
      ctx.beginPath();
      ctx.ellipse(-Math.max(2.5, drawR * 0.72), 0, Math.max(2.5, drawR * 0.72), Math.max(1.5, drawR * 0.34), 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 0.88;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(Math.max(0, Math.min(2.2, speed * 0.002)), 0, coreR, Math.max(0.9, coreR * 0.48), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  _renderSpawnPortals(ctx, spawnPortals) {
    if (!spawnPortals || spawnPortals.length === 0) return;
    ctx.save();
    for (const p of spawnPortals) {
      if (p.warp) {
        p.warp.draw(ctx);
        continue;
      }
      const progress = Math.max(0, p.timer / p.maxTimer);
      const currentR = p.radius * (1.1 + progress * 1.6);
      const alpha = 0.35 + (1 - progress) * 0.65;

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.strokeStyle = p.color;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = 1.8;

      // Contracting warp portal ring
      ctx.beginPath();
      ctx.arc(0, 0, currentR, 0, Math.PI * 2);
      ctx.stroke();

      // Rotating dashed targeting reticle
      ctx.rotate((1 - progress) * Math.PI * 4);
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, currentR * 0.65, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Center converging ember
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(1, 3.5 * (1 - progress)), 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
    ctx.restore();
  }

  _renderDangerZones(ctx, dangerZones) {
    if (!dangerZones || dangerZones.length === 0) return;
    ctx.save();
    for (const dz of dangerZones) {
      const ratio = Math.max(0, Math.min(1, 1 - dz.timer / (dz.maxTimer || 1.15)));
      const pulse = 0.55 + 0.45 * Math.sin((dz.timer || 0) * 24);
      const col = dz.color || '#ff5277';
      ctx.fillStyle = `rgba(255, 56, 92, ${0.1 + 0.16 * ratio})`;
      ctx.beginPath();
      ctx.arc(dz.x, dz.y, dz.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = col;
      ctx.globalAlpha = 0.65 + 0.35 * pulse;
      ctx.lineWidth = 2.0;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.arc(dz.x, dz.y, dz.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Contracting inner detonation ring
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(dz.x, dz.y, Math.max(4, dz.radius * (1 - ratio)), 0, Math.PI * 2);
      ctx.stroke();

      // Accessible danger icon (!) + directional safe-route dodge chevrons (>> <<)
      ctx.save();
      ctx.globalAlpha = 0.85 + 0.15 * pulse;
      ctx.fillStyle = '#ffbe4d';
      ctx.strokeStyle = '#ff385c';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(dz.x, dz.y - 10);
      ctx.lineTo(dz.x + 9, dz.y + 7);
      ctx.lineTo(dz.x - 9, dz.y + 7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#090d1a';
      ctx.font = `900 10px ${UI_FONTS.mono}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('!', dz.x, dz.y + 1.5);

      ctx.strokeStyle = '#43d9ff';
      ctx.lineWidth = 1.8;
      for (const dir of [-1, 1]) {
        const ax = dz.x + dir * (dz.radius + 10);
        ctx.beginPath();
        ctx.moveTo(ax - dir * 4, dz.y - 5);
        ctx.lineTo(ax + dir * 2, dz.y);
        ctx.lineTo(ax - dir * 4, dz.y + 5);
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  _renderPowerUps(ctx, powerUps) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 9px "JetBrains Mono", Consolas, monospace';

    for (const pu of powerUps) {
      if (pu.life < 3 && Math.floor(pu.life * 10) % 2 === 0) continue;
      const cfg = PowerUp.CONFIG[pu.type] || PowerUp.CONFIG.spread;
      const scale = 1 + Math.sin(pu.pulse) * 0.1;

      // Subtle trailing particle wake & golden magnetic pull arc behind moving / magnetized pickups
      const pSpd = Math.hypot(pu.vx || 0, pu.vy || 0);
      if (pSpd > 14 && !this.performanceMode) {
        const nx = (pu.vx || 0) / pSpd;
        const ny = (pu.vy || 0) / pSpd;
        if (pu.magnetized && pSpd > 90) {
          ctx.save();
          ctx.strokeStyle = pu.type === 'coin' ? '#fbbf24' : cfg.color;
          ctx.globalAlpha = 0.48;
          ctx.lineWidth = 2.0;
          ctx.beginPath();
          ctx.moveTo(pu.x, pu.y);
          ctx.lineTo(pu.x - nx * Math.min(34, pSpd * 0.08), pu.y - ny * Math.min(34, pSpd * 0.08));
          ctx.stroke();
          ctx.restore();
        }
        for (let t = 1; t <= 3; t++) {
          ctx.save();
          ctx.globalAlpha = 0.42 - t * 0.11;
          ctx.fillStyle = cfg.color;
          ctx.beginPath();
          ctx.arc(pu.x - nx * t * 6.5, pu.y - ny * t * 6.5, Math.max(1.5, 4.2 - t * 0.8), 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      ctx.save();
      ctx.translate(pu.x, pu.y);
      ctx.scale(scale, scale);
      ctx.strokeStyle = cfg.color;
      ctx.fillStyle = 'rgba(10, 16, 36, 0.7)';
      ctx.lineWidth = 2;

      if (pu.type === 'health') {
        this._drawHeartIcon(ctx, pu.radius * 0.95, cfg.color);
      } else if (pu.type === 'bomb') {
        this._drawRadioactiveIcon(ctx, pu.radius, cfg.color);
      } else if (pu.type === 'coin') {
        const coinGrad = ctx.createRadialGradient(-3, -3, 1, 0, 0, pu.radius);
        coinGrad.addColorStop(0, '#fef9c3');
        coinGrad.addColorStop(0.45, '#fbbf24');
        coinGrad.addColorStop(1, '#b45309');
        ctx.fillStyle = coinGrad;
        ctx.strokeStyle = '#fde68a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, pu.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(0, 0, pu.radius * 0.68, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = '#451a03';
        ctx.font = 'bold 11px "JetBrains Mono", Consolas, monospace';
        ctx.fillText('$', 0, 1);
      } else if (pu.type === 'magnet') {
        ctx.fillStyle = 'rgba(88, 28, 135, 0.78)';
        ctx.strokeStyle = '#c084fc';
        ctx.beginPath();
        ctx.arc(0, 0, pu.radius + 1, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = '#e879f9';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(0, 1, pu.radius * 0.46, Math.PI, 0, false);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-pu.radius * 0.46, 1);
        ctx.lineTo(-pu.radius * 0.46, 6);
        ctx.moveTo(pu.radius * 0.46, 1);
        ctx.lineTo(pu.radius * 0.46, 6);
        ctx.stroke();

        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(-pu.radius * 0.56, 3.5, 3.4, 3.2);
        ctx.fillRect(pu.radius * 0.56 - 3.4, 3.5, 3.4, 3.2);
      } else if (pu.type === 'speed') {
        ctx.fillStyle = 'rgba(12, 42, 76, 0.84)';
        ctx.strokeStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(0, 0, pu.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = '#7df9ff';
        ctx.lineWidth = 2.2;
        for (const ox of [-3.2, 2.2]) {
          ctx.beginPath();
          ctx.moveTo(ox - 2.4, -4.5);
          ctx.lineTo(ox + 2.4, 0);
          ctx.lineTo(ox - 2.4, 4.5);
          ctx.stroke();
        }
      } else if (pu.type === 'bait_core') {
        ctx.strokeStyle = '#f97316';
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.arc(0, 0, pu.radius + 4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.beginPath();
        ctx.arc(0, 0, pu.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#fef08a';
        ctx.fillText(cfg.short, 0, 0.5);
      } else if (pu.type === 'shield') {
        ctx.fillStyle = 'rgba(16, 185, 129, 0.30)';
        ctx.strokeStyle = '#34d399';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(0, -pu.radius * 0.92);
        ctx.lineTo(pu.radius * 0.82, -pu.radius * 0.45);
        ctx.lineTo(pu.radius * 0.65, pu.radius * 0.45);
        ctx.lineTo(0, pu.radius * 0.95);
        ctx.lineTo(-pu.radius * 0.65, pu.radius * 0.45);
        ctx.lineTo(-pu.radius * 0.82, -pu.radius * 0.45);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#a7f3d0';
        ctx.beginPath();
        ctx.moveTo(0, -pu.radius * 0.45);
        ctx.lineTo(pu.radius * 0.34, 0);
        ctx.lineTo(0, pu.radius * 0.45);
        ctx.lineTo(-pu.radius * 0.34, 0);
        ctx.closePath();
        ctx.fill();
      } else if (pu.type === 'overdrive') {
        ctx.fillStyle = 'rgba(120, 53, 15, 0.78)';
        ctx.strokeStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(0, 0, pu.radius + 1, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fde047';
        for (const ox of [-4.2, 0, 4.2]) {
          ctx.beginPath();
          ctx.roundRect(ox - 1.4, -5.2, 2.8, 10.4, 1.4);
          ctx.fill();
        }
      } else if (pu.type === 'spread') {
        ctx.fillStyle = 'rgba(8, 47, 73, 0.82)';
        ctx.strokeStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(0, 0, pu.radius + 1, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#7df9ff';
        for (const ox of [-3.4, 3.4]) {
          ctx.beginPath();
          ctx.moveTo(ox, -6.2);
          ctx.lineTo(ox + 2.2, 4.2);
          ctx.lineTo(ox - 2.2, 4.2);
          ctx.closePath();
          ctx.fill();
        }
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, pu.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = cfg.color;
        ctx.fillText(cfg.short, 0, 0.5);
      }
      ctx.restore();
    }
    ctx.restore();
  }

  _drawHeartIcon(ctx, size, color) {
    const s = size;
    ctx.fillStyle = 'rgba(255, 77, 136, 0.28)';
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, s * 0.75);
    ctx.bezierCurveTo(-s * 1.15, s * 0.1, -s * 1.05, -s * 0.85, 0, -s * 0.28);
    ctx.bezierCurveTo(s * 1.05, -s * 0.85, s * 1.15, s * 0.1, 0, s * 0.75);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  _drawRadioactiveIcon(ctx, radius, color, bladeColor = '#ffe638') {
    // Outer hazard ring
    ctx.fillStyle = color === '#dc2626' ? 'rgba(127, 29, 29, 0.48)' : 'rgba(255, 56, 92, 0.18)';
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 3 symmetrical trefoil radiation blades
    const innerR = radius * 0.34;
    const outerR = radius * 0.78;
    ctx.fillStyle = bladeColor;
    for (let i = 0; i < 3; i++) {
      const mid = -Math.PI / 2 + (i * Math.PI * 2) / 3;
      const start = mid - Math.PI / 6;
      const end = mid + Math.PI / 6;
      ctx.beginPath();
      ctx.arc(0, 0, outerR, start, end);
      ctx.arc(0, 0, innerR, end, start, true);
      ctx.closePath();
      ctx.fill();
    }

    // Center core dot
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.18, 0, Math.PI * 2);
    ctx.fill();
  }

  _renderReticle(ctx, x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    ctx.save();
    const rot = (typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.0012;

    // Soft glowing center targeting orb + white-cyan core ring
    const glow = ctx.createRadialGradient(x, y, 1, x, y, 20);
    glow.addColorStop(0, 'rgba(224, 242, 254, 0.75)');
    glow.addColorStop(0.45, 'rgba(56, 242, 255, 0.25)');
    glow.addColorStop(1, 'rgba(56, 242, 255, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, 20, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.arc(x, y, 5.5, 0, Math.PI * 2);
    ctx.stroke();

    // 3 segmented metallic cyan-steel outer arc brackets
    ctx.translate(x, y);
    ctx.rotate(rot);
    for (let i = 0; i < 3; i++) {
      const a0 = i * ((Math.PI * 2) / 3) + 0.18;
      const a1 = a0 + (Math.PI * 2) / 3 - 0.42;
      ctx.strokeStyle = 'rgba(15, 29, 48, 0.85)';
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.arc(0, 0, 15, a0, a1);
      ctx.stroke();

      ctx.strokeStyle = i === 0 ? '#93c5fd' : '#58a6d8';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, 15, a0, a1);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawHeartHealthMeter(ctx, x, y, barW, barH, ratio, valueLabel, isLow = false, lowPulse = 0, isDamaged = false, heartTotal = 5, armorLevel = 0) {
    ctx.save();
    const heartCount = Math.max(5, Math.min(8, heartTotal || 5));
    const isTight = barW < 142 || heartCount >= 6;
    const baseSize = heartCount >= 7 ? 0.42 : heartCount === 6 ? 0.46 : 0.56;
    const heartSize = Math.max(5.2, Math.min(9.5, barH * (isTight ? Math.min(0.48, baseSize) : 0.56)));
    const availHeartSpan = Math.max(76, barW - (valueLabel ? 44 : 10) - (armorLevel > 0 ? armorLevel * 9 : 0));
    const heartGap = Math.min(isTight ? 15.5 : 23, Math.max(10.5, availHeartSpan / heartCount));
    const startX = x + heartSize + 2;
    const centerY = y + barH * 0.54;
    const clamped = Math.max(0, Math.min(1, ratio));
    const beatScale = isDamaged
      ? 1.18
      : isLow
        ? 1 + 0.14 * lowPulse
        : 1 + 0.04 * Math.sin(Date.now() * 0.006);

    const traceHexPath = (cx, cy, s) => {
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = -Math.PI / 2 + (k * Math.PI) / 3;
        const px = cx + Math.cos(a) * s;
        const py = cy + Math.sin(a) * s;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
    };

    for (let i = 0; i < heartCount; i++) {
      const segStart = i / heartCount;
      const segFill = Math.max(0, Math.min(1, (clamped - segStart) * heartCount));
      const hx = startX + i * heartGap;
      const activeScale = segFill > 0 ? beatScale : (isDamaged ? 1.06 : 0.94);

      ctx.save();
      ctx.translate(hx, centerY - 1.2);
      ctx.scale(activeScale, activeScale);

      // Hexagonal player-owned shield cell backing socket
      traceHexPath(0, 0, heartSize * 0.95);
      ctx.fillStyle = isDamaged ? 'rgba(127, 29, 29, 0.95)' : 'rgba(10, 22, 44, 0.9)';
      ctx.fill();
      ctx.strokeStyle = isDamaged ? '#ffffff' : segFill > 0 ? (isLow ? '#ff385c' : '#38f2ff') : 'rgba(148, 163, 184, 0.42)';
      ctx.lineWidth = isDamaged ? 2.0 : isLow && segFill > 0 ? 1.7 : 1.3;
      ctx.stroke();

      // Clipped glowing shield energy fill inside hex cell
      if (segFill > 0) {
        ctx.save();
        traceHexPath(0, 0, heartSize * 0.95);
        ctx.clip();
        const fillW = heartSize * 2.2 * segFill;
        if (typeof ctx.createLinearGradient === 'function') {
          const hg = ctx.createLinearGradient(0, -heartSize, 0, heartSize);
          hg.addColorStop(0, isLow ? '#ff99aa' : '#a5f3fc');
          hg.addColorStop(0.5, isLow ? '#ff2d55' : '#38f2ff');
          hg.addColorStop(1, isLow ? '#881337' : '#0284c7');
          ctx.fillStyle = hg;
        } else {
          ctx.fillStyle = isLow ? '#ff2d55' : '#38f2ff';
        }
        ctx.fillRect(-heartSize * 1.1, -heartSize, fillW, heartSize * 2.1);
        ctx.restore();
      }
      ctx.restore();
    }

    // Continuous thin shield energy bar underneath hexagonal cells
    const trackW = Math.max(48, heartCount * heartGap - 4);
    const barY = centerY + heartSize * 0.9 + 1.5;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.fillRect(x + 2, barY, trackW, 2.5);
    ctx.fillStyle = isLow ? '#ff385c' : '#38f2ff';
    ctx.fillRect(x + 2, barY, Math.max(2, trackW * clamped), 2.5);

    if (valueLabel) {
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const alt = isLow && Math.sin(Date.now() * 0.015) > 0;
      ctx.font = `900 ${isLow ? 11.5 : 10.5}px ${UI_FONTS.mono}`;
      if (isLow) {
        this._applyGlow(ctx, alt ? '#fbbf24' : '#ff1e42', 8 + 4 * lowPulse);
      }
      ctx.fillStyle = isLow ? (alt ? '#fbbf24' : '#ff4d6d') : '#ffe4e6';
      const lblX = startX + heartCount * heartGap - 2;
      ctx.fillText(valueLabel, lblX, centerY + 0.5);
      if (armorLevel > 0) {
        const lblW = typeof ctx.measureText === 'function' ? ctx.measureText(valueLabel).width : valueLabel.length * 6.5;
        ctx.fillStyle = '#38f2ff';
        ctx.font = `800 8.5px ${UI_FONTS.mono}`;
        ctx.fillText('🛡'.repeat(Math.min(4, armorLevel)), lblX + lblW + 3, centerY + 0.5);
      }
    }

    ctx.restore();
  }

  _drawTacticalGaugeCapsule(ctx, x, y, barW, barH, ratio, fillStops, valueLabel, isLow = false, lowPulse = 0) {
    ctx.save();
    const badgeR = Math.round(barH * 0.78);
    const badgeCx = x + badgeR;
    const badgeCy = y + barH / 2;
    const trackX = badgeCx + badgeR * 0.55;
    const trackW = Math.max(60, barW - badgeR * 1.55);
    const notch = 6;

    // 1. Notched beveled dark-steel gauge housing
    ctx.fillStyle = 'rgba(7, 17, 32, 0.9)';
    ctx.strokeStyle = isLow ? `rgba(255, 82, 119, ${0.55 + 0.4 * lowPulse})` : '#4d8cb5';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(trackX, y);
    ctx.lineTo(trackX + trackW - notch, y);
    ctx.lineTo(trackX + trackW, y + barH / 2);
    ctx.lineTo(trackX + trackW - notch, y + barH);
    ctx.lineTo(trackX, y + barH);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 2. Smooth glossy metallic fill bar
    const clamped = Math.max(0, Math.min(1, ratio));
    const innerPad = 2.5;
    const fillMaxW = Math.max(0, trackW - notch - innerPad * 2);
    const fillW = fillMaxW * clamped;
    if (fillW > 1) {
      const fy = y + innerPad;
      const fh = Math.max(4, barH - innerPad * 2);
      const grad = ctx.createLinearGradient(trackX + innerPad, fy, trackX + innerPad, fy + fh);
      grad.addColorStop(0, fillStops[0]);
      grad.addColorStop(0.45, fillStops[1]);
      grad.addColorStop(1, fillStops[2]);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(trackX + innerPad, fy);
      ctx.lineTo(trackX + innerPad + fillW, fy);
      ctx.lineTo(trackX + innerPad + Math.min(fillW + 3, fillMaxW), fy + fh / 2);
      ctx.lineTo(trackX + innerPad + fillW, fy + fh);
      ctx.lineTo(trackX + innerPad, fy + fh);
      ctx.closePath();
      ctx.fill();

      // Top glossy specular highlight
      ctx.fillStyle = 'rgba(255, 255, 255, 0.32)';
      ctx.fillRect(trackX + innerPad + 1, fy + 1, Math.max(0, fillW - 2), 2);
    }

    // Compact numeric/status label inside bar right
    if (valueLabel) {
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.font = `800 9.5px ${UI_FONTS.mono}`;
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(valueLabel, trackX + trackW - notch - 5, y + barH / 2 + 0.5);
    }

    // 3. Circular left starfighter emblem badge
    const badgeGrad = ctx.createRadialGradient(badgeCx - 2, badgeCy - 2, 1, badgeCx, badgeCy, badgeR);
    badgeGrad.addColorStop(0, '#1e3a5f');
    badgeGrad.addColorStop(1, '#081321');
    ctx.fillStyle = badgeGrad;
    ctx.strokeStyle = isLow ? '#ff5277' : '#7ac4f0';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(badgeCx, badgeCy, badgeR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Crisp mini starfighter silhouette inside badge
    ctx.fillStyle = isLow ? '#ff8fa3' : '#93c5fd';
    ctx.beginPath();
    ctx.moveTo(badgeCx, badgeCy - badgeR * 0.52);
    ctx.lineTo(badgeCx + badgeR * 0.44, badgeCy + badgeR * 0.42);
    ctx.lineTo(badgeCx, badgeCy + badgeR * 0.16);
    ctx.lineTo(badgeCx - badgeR * 0.44, badgeCy + badgeR * 0.42);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  _drawHudPill(ctx, rightX, y, text, color, progressRatio = null, alpha = 0.86) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `800 10px ${UI_FONTS.mono}`;
    const textW = typeof ctx.measureText === 'function' ? ctx.measureText(text).width : text.length * 6.5;
    const hexPad = 14;
    const pillW = Math.ceil(textW + 14 + hexPad);
    const pillH = progressRatio !== null ? 21 : 19;
    const pillX = rightX - pillW;

    ctx.fillStyle = 'rgba(10, 17, 34, 0.82)';
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    this._drawRoundedRect(ctx, pillX, y, pillW, pillH, 6);
    ctx.fill();
    ctx.stroke();

    // Left hexagonal buff emblem
    const hx = pillX + 9;
    const hy = y + pillH / 2;
    const hr = 4.2;
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      const px = hx + Math.cos(a) * hr;
      const py = hy + Math.sin(a) * hr;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(text, pillX + hexPad + (pillW - hexPad) / 2, y + (progressRatio !== null ? 9.5 : pillH / 2));

    if (progressRatio !== null) {
      const clamped = Math.max(0, Math.min(1, progressRatio));
      ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.fillRect(pillX + 4, y + pillH - 4, pillW - 8, 2);
      ctx.fillStyle = color;
      ctx.fillRect(pillX + 4, y + pillH - 4, (pillW - 8) * clamped, 2);
    }

    ctx.restore();
    return pillW;
  }

  _drawKillProgressBar(ctx, game, centerX, y, barWidth = 220, isMobile = false) {
    const wm = game.waveManager;
    if (!wm) return;
    const kills = Math.max(0, wm.currentWaveKills || 0);
    const quota = Math.max(1, wm.currentWaveQuota || 30);
    const progress = Math.max(0, Math.min(1, game.waveDisplayProgress ?? (kills / quota)));
    const pulse = Math.max(0, Math.min(1, game.killProgressPulse || 0));
    const nearClear = progress >= 0.80 || (quota - kills) <= 4;
    const almostClear = kills < quota && (quota - kills) <= 4;
    const barHeight = isMobile ? 7.5 : 9.5;
    const halfW = barWidth / 2;

    ctx.save();
    ctx.translate(centerX, y);
    if (pulse > 0) {
      const s = 1 + pulse * 0.055;
      ctx.scale(s, s);
    }

    // Background track pill
    ctx.fillStyle = 'rgba(0, 15, 30, 0.78)';
    ctx.strokeStyle = nearClear ? 'rgba(0, 255, 157, 0.58)' : 'rgba(0, 240, 255, 0.45)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    this._drawRoundedRect(ctx, -halfW, 0, barWidth, barHeight, 5);
    ctx.fill();
    ctx.stroke();

    // Smooth animated gradient fill bar
    if (progress > 0) {
      const fillW = Math.max(barHeight, barWidth * progress);
      if (typeof ctx.createLinearGradient === 'function') {
        const grad = ctx.createLinearGradient(-halfW, 0, -halfW + fillW, 0);
        if (nearClear) {
          grad.addColorStop(0, '#00f0ff');
          grad.addColorStop(1, '#00ff9d');
        } else {
          grad.addColorStop(0, '#00c8ff');
          grad.addColorStop(1, '#00f0ff');
        }
        ctx.fillStyle = grad;
      } else {
        ctx.fillStyle = nearClear ? '#00ff9d' : '#00f0ff';
      }
      this._applyGlow(ctx, nearClear ? '#00ff9d' : '#00f0ff', 10);
      ctx.beginPath();
      this._drawRoundedRect(ctx, -halfW, 0, Math.min(barWidth, fillW), barHeight, 5);
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    // Kill Counter Text cleanly above bar in dark backing pill + remaining enemy count + incoming threat
    const remCount = Math.max(0, quota - kills);
    const nextW = (wm.wave || 1) + 1;
    const bossNextSoon = !wm.isBossWave && progress >= 0.72 && (nextW % 3 === 0 || nextW % 5 === 0);
    const label = almostClear
      ? `W${wm.wave} • ${kills}/${quota} · ${remCount} LEFT!`
      : bossNextSoon
        ? `W${wm.wave} • ${kills}/${quota} · ⚠ BOSS NEXT`
        : `W${wm.wave} • ${kills}/${quota} · ${remCount} LEFT`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${isMobile ? 11.5 : 13}px ${UI_FONTS.mono}`;
    const lblW = Math.min(barWidth + 40, (ctx.measureText ? ctx.measureText(label).width : label.length * 7.5) + 14);
    const lblY = -(isMobile ? 10 : 12);
    ctx.fillStyle = 'rgba(4, 10, 24, 0.78)';
    ctx.beginPath();
    this._drawRoundedRect(ctx, -lblW / 2, lblY - 8.5, lblW, 17, 6);
    ctx.fill();
    ctx.fillStyle = bossNextSoon ? '#ff9f1c' : nearClear ? '#00ff9d' : '#e0f7ff';
    ctx.fillText(label, 0, lblY + 0.5);

    ctx.restore();
  }

  _renderHudFlyers(ctx, flyers) {
    if (!Array.isArray(flyers) || flyers.length === 0) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const f of flyers) {
      const alpha = Math.max(0.2, 1 - f.t * 0.25);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = f.color || '#38f2ff';
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.size * 1.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.size * 0.65, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _renderHUD(ctx, game, fps) {
    const { player, waveManager } = game;
    // Freeze reported FPS while paused so telemetry stays calm instead of jittering on static frames
    if (game.state !== 'PAUSED') {
      this.lastFps = Math.max(0, Math.round(fps || 60));
    }
    ctx.save();

    // Top-Edge Wave / Boss Progress Hairline Rail
    if (game.state === 'PLAYING' && waveManager?.getWaveProgress) {
      const waveProg = waveManager.getWaveProgress(game.enemies?.length || 0, game.boss || null);
      ctx.fillStyle = 'rgba(67, 234, 255, 0.12)';
      ctx.fillRect(0, 0, this.width, 3);
      const railGrad = ctx.createLinearGradient(0, 0, this.width * waveProg, 0);
      if (waveManager.isBossWave) {
        railGrad.addColorStop(0, '#f472d0');
        railGrad.addColorStop(1, '#ff647c');
      } else {
        railGrad.addColorStop(0, '#43eaff');
        railGrad.addColorStop(1, '#a78bfa');
      }
      ctx.fillStyle = railGrad;
      ctx.fillRect(0, 0, Math.max(4, this.width * waveProg), 3);
    }

    // Safe-area aware offset to prevent notch / Dynamic Island / #hudControls clipping
    let hudTop = 10;
    let hudLeft = this.width - 108;
    const rect = this._getHudControlsRect();
    if (rect) {
      if (rect.top > 0) hudTop = rect.top;
      if (rect.left > 0) hudLeft = rect.left;
    }

    const isMobile = this.width < 640;
    const compactHud = Boolean(Storage.getCompactHud?.());
    const padX = isMobile ? 10 : 16;
    // On narrow phones the utility toolbar can consume half the viewport.
    // Move the telemetry deck below it rather than overlap or clip the score.
    const stackHud = isMobile && rect && hudLeft - padX < 240;
    if (stackHud) hudLeft = this.width - padX;
    const barTop = stackHud
      ? Math.max(6, Math.ceil(rect.bottom) + 5)
      : Math.max(isMobile ? 6 : 10, Math.floor(hudTop));

    const hpRatio = Math.max(0, Math.min(1, player.hp / (player.maxHp || 100)));
    const hpPct = Math.ceil(player.hp);
    const lowShield = hpRatio < 0.40;
    const nowMs = performance.now();
    const lowPulse = lowShield ? (Math.sin(nowMs * 0.012) + 1) * 0.5 : 0;
    const highIntensity = (game.enemies && game.enemies.length >= 6) || Boolean(game.boss) || lowShield;

    // Soft Low-HP Crimson Edge Vignette & Gentle Pulse (subtle, non-aggressive)
    if (game.state === 'PLAYING' && hpRatio < 0.35 && !Storage.getReducedMotion?.()) {
      const vigAlpha = (0.14 + 0.14 * lowPulse) * Math.min(1, (0.35 - hpRatio) / 0.25);
      ctx.save();
      if (typeof ctx.createRadialGradient === 'function') {
        const vg = ctx.createRadialGradient(
          this.width * 0.5, this.height * 0.5, Math.min(this.width, this.height) * 0.36,
          this.width * 0.5, this.height * 0.5, Math.max(this.width, this.height) * 0.72
        );
        vg.addColorStop(0, 'rgba(0, 0, 0, 0)');
        vg.addColorStop(1, `rgba(220, 28, 62, ${vigAlpha.toFixed(3)})`);
        ctx.fillStyle = vg;
        ctx.fillRect(0, 0, this.width, this.height);
      }
      ctx.strokeStyle = `rgba(255, 56, 92, ${(0.18 + 0.22 * lowPulse).toFixed(2)})`;
      ctx.lineWidth = 3;
      ctx.strokeRect(1.5, 1.5, this.width - 3, this.height - 3);
      ctx.restore();
    }

    // Unified Top HUD Deck Geometry (Left Survival Capsule + Right Scoreboard Capsule share exact height)
    const domHud = Boolean(game._domHudActive);
    const availTopW = Math.max(190, hudLeft - padX - 8);
    const gaugeW = isMobile
      ? Math.min(168, Math.max(114, Math.floor(availTopW * 0.54)))
      : Math.min(220, Math.max(132, hudLeft - padX - 168));
    const gaugeH = compactHud ? (isMobile ? 10.5 : 12.5) : (isMobile ? (this.width < 360 ? 12.5 : 14) : 16);
    const tlPadX = isMobile ? 7 : 10;
    const tlX = domHud ? padX : Math.max(4, padX - tlPadX);
    const tlY = domHud ? 4 : Math.max(5, barTop - 2);
    const tlW = domHud ? 120 : gaugeW + tlPadX * 2;
    const tlH = domHud
      ? Math.max(54, Math.min(160, Math.ceil(game._domHeaderHeight || (isMobile ? 84 : 94))))
      : (compactHud ? (isMobile ? 28 : 32) : (isMobile ? 36 : 40));

    const hcUi = Boolean(Storage.getHighContrastShots?.());
    // 1. TOP-LEFT SURVIVAL CAPSULE (rendered on canvas only when DOM CSS Grid Header is inactive)
    if (!domHud) {
      ctx.save();
      if (hcUi) {
        ctx.fillStyle = 'rgba(2, 6, 18, 0.96)';
      } else if (typeof ctx.createLinearGradient === 'function') {
        const tlGrad = ctx.createLinearGradient(tlX, tlY, tlX, tlY + tlH);
        tlGrad.addColorStop(0, 'rgba(8, 17, 36, 0.92)');
        tlGrad.addColorStop(1, 'rgba(4, 9, 20, 0.88)');
        ctx.fillStyle = tlGrad;
      } else {
        ctx.fillStyle = 'rgba(5, 11, 24, 0.90)';
      }
      ctx.strokeStyle = lowShield
        ? (hcUi ? '#ff6b81' : 'rgba(255, 56, 92, 0.78)')
        : (hcUi ? '#e0f2fe' : 'rgba(56, 242, 255, 0.36)');
      ctx.lineWidth = hcUi ? 1.8 : 1.25;
      ctx.beginPath();
      this._drawRoundedRect(ctx, tlX, tlY, tlW, tlH, 11);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = lowShield ? 'rgba(255, 100, 124, 0.35)' : 'rgba(186, 230, 253, 0.28)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(tlX + 10, tlY + 1.5);
      ctx.lineTo(tlX + tlW - 10, tlY + 1.5);
      ctx.stroke();
      this._drawCornerBrackets(ctx, tlX + 2, tlY + 2, tlW - 4, tlH - 4, 6, lowShield ? '#ff7893' : UI_PALETTE.cyan, 1.2);

      // Integrated Diamond Dash Charge Indicators along lower row inside Survival Capsule
      const dMax = Math.max(1, player.dashMaxCharges || 3);
      const dCur = player.dashCharges ?? dMax;
      const dashFullShine = dCur >= dMax || (game.dashReadyFlashTimer || 0) > 0;
      const dashLabelW = 28;
      const dashBarAreaX = tlX + tlPadX + dashLabelW;
      const dashRowY = tlY + tlH - (compactHud ? 7.5 : 9);

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = `800 7.5px ${UI_FONTS.mono}`;
      ctx.fillStyle = dashFullShine ? '#ffffff' : (hcUi ? '#e2e8f0' : '#94a3b8');
      ctx.fillText('DASH', tlX + tlPadX, dashRowY + 1);

      const dSpacing = Math.min(14, Math.max(10, Math.floor((tlW - tlPadX * 2 - dashLabelW) / dMax)));
      for (let d = 0; d < dMax; d++) {
        const dx = dashBarAreaX + d * dSpacing + 4;
        const dy = dashRowY + 0.5;
        const dr = 3.8;
        const filled = d < dCur;
        ctx.fillStyle = filled ? (dashFullShine ? '#7df9ff' : '#38bdf8') : 'rgba(56, 242, 255, 0.14)';
        ctx.strokeStyle = filled ? '#bae6fd' : 'rgba(148, 163, 184, 0.35)';
        ctx.lineWidth = 0.9;
        if (filled && dashFullShine) {
          this._applyGlow(ctx, '#38f2ff', 5);
        } else {
          ctx.shadowBlur = 0;
        }
        ctx.beginPath();
        ctx.moveTo(dx, dy - dr);
        ctx.lineTo(dx + dr, dy);
        ctx.lineTo(dx, dy + dr);
        ctx.lineTo(dx - dr, dy);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.shadowBlur = 0;
      ctx.restore();
    }

    if (game.state === 'PLAYING' && Storage.getShowFps?.()) {
      ctx.save();
      const fpsVal = this.lastFps ?? 60;
      const frameMsVal = game.loop?.frameMs != null ? game.loop.frameMs : Math.round((1000 / Math.max(1, fpsVal)) * 10) / 10;
      const longFramesVal = game.loop?.longFrames || 0;
      const tierLbl = Storage.getVfxTier?.() || 'MED';
      const pLive = game.particles?.particles?.activeCount ?? (game.particles?.particles?.active?.length || 0);
      const pCap = Math.round((game.particles?.particles?.maxSize || 480) * (game.particles?.vfxBudgetScale || 1));
      const eCnt = game.enemies?.length || 0;
      const bCnt = game.projectiles?.active?.length || 0;
      const dbgW = isMobile ? 156 : 188;
      const dbgH = 40;
      const fpsX = isMobile ? this.width - dbgW - 8 : tlX;
      const fpsY = isMobile ? tlY + tlH + 24 : tlY + tlH + 6;
      ctx.fillStyle = 'rgba(7, 15, 32, 0.84)';
      ctx.strokeStyle = fpsVal >= 50 ? 'rgba(66, 255, 158, 0.48)' : 'rgba(255, 190, 77, 0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      this._drawRoundedRect(ctx, fpsX, fpsY, dbgW, dbgH, 7);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = `800 8.2px ${UI_FONTS.mono}`;
      ctx.fillStyle = fpsVal >= 50 ? '#42ff9e' : '#ffbe4d';
      ctx.fillText(`${fpsVal} FPS · ${frameMsVal.toFixed(1)}ms · P ${pLive}/${pCap}`, fpsX + 7, fpsY + 10);
      ctx.fillStyle = '#93c5fd';
      ctx.font = `700 7.4px ${UI_FONTS.mono}`;
      ctx.fillText(`${eCnt}E ${bCnt}B · ${longFramesVal}LF · ${this.width}x${this.height}@${(this.dpr || 1).toFixed(1)} ${tierLbl}`, fpsX + 7, fpsY + 27);
      ctx.restore();
    }

    // Heart-Shaped Health Meter Row inside Survival Capsule
    if (!domHud) {
      const cappedHpPct = Math.max(0, Math.min(100, hpPct));
      const lifeLabel = `${cappedHpPct}%`;
      const isDamagedFlash = (player.hitFlash || 0) > 0;
      const lifeProg = player.getLifeProgression?.(waveManager?.wave || 1) || { hearts: 5, armorLevel: 0 };
      this._drawHeartHealthMeter(ctx, tlX + tlPadX, tlY + 4, gaugeW, gaugeH, hpRatio, lifeLabel, lowShield, lowPulse, isDamagedFlash, lifeProg.hearts, lifeProg.armorLevel);
    }

    // 2. TOP-RIGHT UNIFIED SCOREBOARD CAPSULE (Wave/Sector Chip + Animated Score + Personal Best + Bottom Progress Rail)
    const isBossAlert = Boolean(waveManager.isBossWave && (game.boss || (game.bossArrivalTimer || 0) > 0));
    const sectorNum = Math.min(5, Math.max(1, Math.ceil((waveManager.wave || 1) / 10)));
    const waveTag = isBossAlert
      ? '☠ BOSS'
      : waveManager.isBossWave
        ? `W${waveManager.wave} ☠`
        : game.gameMode === 'campaign'
          ? `S${sectorNum}·L${waveManager.wave}`
          : `W${waveManager.wave}`;
    const targetScore = Number(game.score || 0);
    if (!this._hudScoreInit || !this._liveRenderFrame || this._displayScoreGameRef !== game || targetScore < (this._displayScore || 0) || Storage.getReducedMotion?.()) {
      this._hudScoreInit = true;
      this._displayScoreGameRef = game;
      this._displayScore = targetScore;
    } else if (targetScore > (this._displayScore || 0)) {
      const diff = targetScore - (this._displayScore || 0);
      const step = Math.max(1, Math.ceil(diff * 0.28));
      this._displayScore = Math.min(targetScore, (this._displayScore || 0) + step);
    }
    if (game.score > (this._lastScoreVal || 0) && this._lastScoreVal > 0 && game.state === 'PLAYING') {
      this._scorePopUntil = nowMs + 180;
    } else if (game.score < (this._lastScoreVal || 0)) {
      this._scorePopUntil = 0;
    }
    this._lastScoreVal = game.score;
    const scorePopActive = nowMs < (this._scorePopUntil || 0);
    const fmtCompact = (raw) => {
      const n = Math.max(0, Math.round(Number(raw) || 0));
      if (n >= 1_000_000_000) return `${(Math.floor((n / 1_000_000_000) * 100) / 100).toString().replace(/\.0+$/, '')}B`;
      if (n >= 10_000_000) return `${(Math.floor((n / 1_000_000) * 10) / 10).toString().replace(/\.0+$/, '')}M`;
      if (n >= 1_000_000) return `${(Math.floor((n / 1_000_000) * 100) / 100).toString().replace(/(\.\d*[1-9])0+$/, '$1').replace(/\.0+$/, '')}M`;
      if (n >= 100_000) return `${(Math.floor((n / 1_000) * 10) / 10).toString().replace(/\.0+$/, '')}K`;
      return n.toLocaleString('en-US');
    };
    const scoreStr = fmtCompact(this._displayScore || 0);
    const bestTopScore = Math.max(targetScore, game.highScores?.[0]?.score || 0, Storage.getBestScore?.() || 0);
    const tlRightEdge = tlX + tlW;
    const maxPillAvail = Math.max(92, hudLeft - tlRightEdge - 8);
    const desiredPillW = isMobile ? Math.min(168, maxPillAvail) : Math.min(220, maxPillAvail);
    const pillW = domHud ? Math.max(200, this.width - padX * 2) : Math.max(88, desiredPillW);
    const pillH = tlH;
    const pillX = domHud ? padX : Math.max(tlRightEdge + 4, hudLeft - pillW - 6);
    const pillY = tlY;

    if (!domHud) {
      ctx.save();
    if (hcUi) {
      ctx.fillStyle = 'rgba(2, 6, 18, 0.96)';
    } else if (typeof ctx.createLinearGradient === 'function') {
      const pGrad = ctx.createLinearGradient(pillX, pillY, pillX, pillY + pillH);
      pGrad.addColorStop(0, isBossAlert ? 'rgba(54, 12, 28, 0.94)' : 'rgba(8, 17, 36, 0.92)');
      pGrad.addColorStop(1, isBossAlert ? 'rgba(24, 6, 18, 0.90)' : 'rgba(4, 9, 20, 0.88)');
      ctx.fillStyle = pGrad;
    } else {
      ctx.fillStyle = 'rgba(5, 11, 24, 0.90)';
    }
    ctx.strokeStyle = isBossAlert || waveManager.isBossWave
      ? (hcUi ? '#ff6b81' : 'rgba(255, 56, 92, 0.92)')
      : (hcUi ? '#e0f2fe' : 'rgba(56, 242, 255, 0.42)');
    ctx.lineWidth = hcUi ? 1.8 : isBossAlert ? 1.7 : 1.25;
    ctx.beginPath();
    this._drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 11);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = 'rgba(186, 230, 253, 0.28)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pillX + 10, pillY + 1.5);
    ctx.lineTo(pillX + pillW - 10, pillY + 1.5);
    ctx.stroke();
    this._drawCornerBrackets(ctx, pillX + 2, pillY + 2, pillW - 4, pillH - 4, 6, isBossAlert || waveManager.isBossWave ? '#ff7893' : UI_PALETTE.cyan, 1.2);

    // Segmented 5-block Wave Progress rail inside Scoreboard Capsule (H5)
    if (waveManager?.getWaveProgress) {
      const wp = Math.max(0.05, Math.min(1, waveManager.getWaveProgress(game.enemies?.length || 0, game.boss || null)));
      const segCount = 5;
      const barX0 = pillX + 10;
      const barY0 = pillY + pillH - 4.8;
      const barTotalW = Math.max(20, pillW - 20);
      const segGap = 2;
      const segW = Math.max(3, (barTotalW - segGap * (segCount - 1)) / segCount);
      const filledProg = wp * segCount;
      for (let si = 0; si < segCount; si++) {
        const sx = barX0 + si * (segW + segGap);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.09)';
        ctx.fillRect(sx, barY0, segW, 2.3);
        const segFrac = Math.max(0, Math.min(1, filledProg - si));
        if (segFrac > 0) {
          ctx.fillStyle = waveManager.isBossWave ? '#ff5277' : (si >= 4 ? '#42ff9e' : '#38f2ff');
          ctx.fillRect(sx, barY0, segW * segFrac, 2.3);
        }
      }
    }

    // Left Wave Chip Badge inside Scoreboard Capsule
    const chipW = Math.min(48, Math.max(30, Math.floor(pillW * 0.31)));
    const chipH = pillH - 14;
    const chipX = pillX + 7;
    const chipY = pillY + 5;
    ctx.fillStyle = waveManager.isBossWave ? 'rgba(255, 56, 92, 0.26)' : 'rgba(56, 242, 255, 0.14)';
    ctx.strokeStyle = waveManager.isBossWave ? 'rgba(255, 82, 119, 0.65)' : 'rgba(56, 242, 255, 0.38)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    this._drawRoundedRect(ctx, chipX, chipY, chipW, chipH, 6);
    ctx.fill();
    ctx.stroke();

    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillStyle = waveManager.isBossWave ? '#fda4af' : '#7dd3fc';
    this._drawFittedText(ctx, waveTag, chipX + chipW / 2, chipY + chipH / 2 + 0.5, chipW - 4, {
      weight: 900,
      maxSize: isMobile ? 9.2 : 10.2,
      minSize: 6.5,
    });

    // Two-tier score readout: Optional Gold Trophy emblem + Personal Best + SCORE label above animated monospaced score
    const scoreAreaW = Math.max(36, pillW - chipW - 22);
    const scoreRight = pillX + pillW - 9;
    if (pillW >= 166) {
      const trX = chipX + chipW + 10;
      const trY = pillY + pillH * 0.52;
      ctx.save();
      ctx.strokeStyle = '#fbbf24';
      ctx.fillStyle = '#fbbf24';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(trX - 4.5, trY - 5);
      ctx.lineTo(trX + 4.5, trY - 5);
      ctx.lineTo(trX + 3, trY + 1);
      ctx.lineTo(trX - 3, trY + 1);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(trX, trY + 1);
      ctx.lineTo(trX, trY + 5);
      ctx.moveTo(trX - 3.5, trY + 5);
      ctx.lineTo(trX + 3.5, trY + 5);
      ctx.stroke();
      ctx.restore();
    }
    const bestLeftX = chipX + chipW + (pillW >= 166 ? 19 : 6);
    if (pillW >= 156 && bestTopScore > 0) {
      ctx.textAlign = 'left';
      ctx.fillStyle = targetScore >= bestTopScore && targetScore > 0 ? '#42ff9e' : '#64748b';
      this._drawFittedText(ctx, `BEST ${fmtCompact(bestTopScore)}`, bestLeftX, pillY + 9, Math.max(30, scoreAreaW * 0.48), {
        weight: 700, maxSize: 7.2, minSize: 5.5, fontType: 'mono',
      });
    }
    ctx.textAlign = 'right';
    ctx.fillStyle = '#91a4bd';
    this._drawFittedText(ctx, 'SCORE', scoreRight, pillY + 9, pillW >= 156 ? scoreAreaW * 0.44 : scoreAreaW, {
      weight: 700, maxSize: isMobile ? 7 : 8, minSize: 6, fontType: 'mono',
    });
    ctx.fillStyle = scorePopActive ? '#7df9ff' : '#f8fafc';
    if (scorePopActive && !Storage.getReducedMotion?.()) {
      ctx.save();
      ctx.translate(scoreRight, pillY + pillH * 0.61);
      ctx.scale(1.04, 1.04);
      ctx.translate(-scoreRight, -(pillY + pillH * 0.61));
    }
    this._drawFittedText(ctx, scoreStr, scoreRight, pillY + pillH * 0.61, scoreAreaW, {
      weight: 900, maxSize: isMobile ? 15.5 : 19, minSize: 7.5, fontType: 'mono',
    });
    if (scorePopActive && !Storage.getReducedMotion?.()) ctx.restore();
    ctx.restore();
    }

    const barX = padX;
    const barW = Math.max(240, pillX + pillW - padX);
    const barH = gaugeH;

    // 3. CLEAN ROW 2 TELEMETRY (Wide Desktop: Center Top | Mobile: Cleanly Left-Aligned under Survival Capsule so Center Arena stays open)
    const centerGap = pillX - tlRightEdge;
    const killBarOnTopRow = !domHud && !isMobile && centerGap >= 196;
    const killBarW = killBarOnTopRow
      ? Math.min(220, centerGap - 28)
      : Math.min(tlW - 4, Math.max(106, Math.floor(tlW * 0.92)));
    const killBarCenterX = killBarOnTopRow ? (tlRightEdge + pillX) / 2 : tlX + tlW / 2;
    const killBarY = killBarOnTopRow ? tlY + (compactHud ? 14 : 18) : tlY + tlH + (compactHud ? 13 : 17);
    if (!domHud && game.state === 'PLAYING' && waveManager?.currentWaveQuota > 0 && game.gameMode !== 'boss_rush') {
      this._drawKillProgressBar(ctx, game, killBarCenterX, killBarY, killBarW, isMobile);
    }

    // Compact Synergy & Escort Badges: canvas fallback only (in DOM HUD mode perks live in Pause/Toasts per F5)
    if (!domHud && game.state === 'PLAYING' && ((game.activeSynergies?.size || 0) > 0 || (player.wingmanDrones || 0) > 0)) {
      const chips = [];
      if ((player.wingmanDrones || 0) > 0) {
        chips.push({ text: `🛸×${player.wingmanDrones}`, col: '#38bdf8' });
      }
      if (game.activeSynergies?.has('TESLA_ESCORT')) chips.push({ text: '⚡TESLA', col: '#a855f7' });
      if (game.activeSynergies?.has('PHASE_WAKE')) chips.push({ text: '🌀WAKE', col: '#38f2ff' });
      if (game.activeSynergies?.has('MAGNETIC_HARVEST')) chips.push({ text: '🧲HARVEST', col: '#42ff9e' });
      const hasLeftKillBar = !domHud && !killBarOnTopRow && waveManager?.currentWaveQuota > 0 && game.gameMode !== 'boss_rush';
      let chipCurX = tlX + 2;
      const chipCurY = hasLeftKillBar ? tlY + tlH + 31 : tlY + tlH + 10;
      ctx.save();
      ctx.textBaseline = 'middle';
      ctx.font = `800 ${isMobile ? 7.8 : 8.5}px ${UI_FONTS.mono}`;
      for (const chp of chips) {
        const wChip = Math.round(chp.text.length * (isMobile ? 5.1 : 5.6) + 12);
        if (chipCurX + wChip > tlX + Math.max(tlW + 44, 180)) break;
        ctx.fillStyle = 'rgba(7, 15, 32, 0.84)';
        ctx.strokeStyle = _hexToRgba(chp.col, 0.62);
        ctx.lineWidth = 1;
        ctx.beginPath();
        this._drawRoundedRect(ctx, chipCurX, chipCurY, wChip, 16, 6);
        ctx.fill();
        ctx.stroke();
        ctx.textAlign = 'center';
        ctx.fillStyle = chp.col;
        ctx.fillText(chp.text, chipCurX + wChip / 2, chipCurY + 8.5);
        chipCurX += wChip + 4;
      }
      ctx.restore();
    }

    // Compact Practice Mode indicator pill in HUD
    if (game.state === 'PLAYING' && game.isPracticeMode) {
      const pTxt = `🎯 PRACTICE • L${waveManager?.wave || game.campaignLevel || 1}`;
      ctx.save();
      ctx.font = `800 ${isMobile ? 8.2 : 9}px ${UI_FONTS.mono}`;
      const pW = Math.min(this.width - 24, (ctx.measureText ? ctx.measureText(pTxt).width : pTxt.length * 6) + 18);
      const pX = Math.round((this.width - pW) / 2);
      const pY = domHud ? tlY + tlH + 6 : (this.height > 480 ? 34 : 26);
      ctx.fillStyle = 'rgba(14, 24, 48, 0.86)';
      ctx.strokeStyle = 'rgba(56, 242, 255, 0.65)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      this._drawRoundedRect(ctx, pX, pY, pW, 17, 6);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#7df9ff';
      ctx.fillText(pTxt, this.width / 2, pY + 8.8);
      ctx.restore();
    }

    // Top-Center Combo / Multiplier Meter + Right-Aligned Buff Pills
    const hasActiveCombo = game.combo > 1 && (game.comboTimer || 0) > 0;
    const showCanvasCombo = hasActiveCombo && !domHud;
    const meterW = isMobile ? Math.min(108, Math.max(88, Math.floor(this.width * 0.27))) : 122;
    const meterCx = isMobile
      ? Math.round(Math.min(this.width - 56 - meterW * 0.35, Math.max(tlX + tlW + meterW * 0.5 + 4, pillX + 26)))
      : Math.round(Math.min(pillX - meterW * 0.5 - 12, Math.max(tlRightEdge + meterW * 0.5 + 12, this.width * 0.5 - 24)));
    const meterTopY = tlY + tlH + (compactHud ? 8 : 11);
    if (showCanvasCombo) {
      this._drawComboMeter(ctx, game, meterCx, meterTopY, meterW, isMobile, nowMs);
    }

    const row2Y = domHud && game.boss
      ? (game._bossHudClearanceY ? game._bossHudClearanceY + 12 : tlY + tlH + 54)
      : domHud
        ? Math.max(tlY + tlH + 14, (game._domHeaderHeight || 96) + 14)
        : showCanvasCombo && isMobile
          ? tlY + tlH + (compactHud ? 46 : 50)
          : tlY + tlH + (compactHud ? 10 : 14);
    const isWarning = Math.floor(nowMs * 0.008) % 2 === 0;
    const tempAlpha = highIntensity ? 0.72 : 0.80;
    let clusterRightX = pillX + pillW;
    let rightRowUsed = false;
    let floatPillCount = 0;
    const maxFloatPills = 2;

    const styleInfo = game.getStyleRankInfo?.();
    if (styleInfo && styleInfo.rank !== this._lastRenderedStyleRank) {
      const rankOrder = ['D', 'C', 'B', 'A', 'S', 'SS', 'SSS'];
      if (rankOrder.indexOf(styleInfo.rank) > rankOrder.indexOf(this._lastRenderedStyleRank || 'D')) {
        this._styleRankPulseUntil = nowMs + 420;
      }
      this._lastRenderedStyleRank = styleInfo.rank;
    }
    if (!domHud && game.state === 'PLAYING' && styleInfo && styleInfo.rank !== 'D' && floatPillCount < maxFloatPills && (!isMobile || clusterRightX - tlRightEdge >= 58)) {
      ctx.save();
      if (styleInfo.rank === 'SSS' || styleInfo.rank === 'SS') {
        this._applyGlow(ctx, styleInfo.color, 10);
      }
      const styleLabel = isMobile ? styleInfo.rank : `RANK ${styleInfo.rank}`;
      const wStyle = this._drawHudPill(ctx, clusterRightX, row2Y, styleLabel, styleInfo.color, Math.max(0.08, styleInfo.frac), tempAlpha * 0.92);
      if (nowMs < (this._styleRankPulseUntil || 0)) {
        const pf = 1 - Math.max(0, (this._styleRankPulseUntil - nowMs) / 420);
        ctx.strokeStyle = _hexToRgba(styleInfo.color, (1 - pf) * 0.85);
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        this._drawRoundedRect(ctx, clusterRightX - wStyle - pf * 5, row2Y - 10 - pf * 3, wStyle + pf * 10, 20 + pf * 6, 10);
        ctx.stroke();
      }
      ctx.restore();
      clusterRightX -= wStyle + 6;
      rightRowUsed = true;
      floatPillCount += 1;
    }

    if (player.doubleFireTimer > 0 && !domHud && floatPillCount < maxFloatPills) {
      const warn = player.doubleFireTimer < 0.85;
      const col = warn && isWarning ? '#fb923c' : '#ffe638';
      const wUsed = this._drawHudPill(
        ctx,
        clusterRightX,
        row2Y,
        `2X ${player.doubleFireTimer.toFixed(1)}s`,
        col,
        player.doubleFireTimer / 5.0,
        tempAlpha
      );
      clusterRightX -= wUsed + 6;
      rightRowUsed = true;
      floatPillCount += 1;
    }

    if (player.missileTimer > 0 && floatPillCount < maxFloatPills) {
      if (!isMobile || clusterRightX - tlRightEdge >= 64) {
        const warn = player.missileTimer < 1.2;
        const col = warn && isWarning ? '#fb923c' : '#ff7b29';
        const lbl = isMobile && rightRowUsed ? `M${Math.ceil(player.missileTimer)}s` : `MSL ${player.missileTimer.toFixed(1)}s`;
        const wUsed = this._drawHudPill(ctx, clusterRightX, row2Y, lbl, col, player.missileTimer / 8.0, tempAlpha);
        clusterRightX -= wUsed + 6;
        rightRowUsed = true;
        floatPillCount += 1;
      }
    }

    if (player.laserTimer > 0 && floatPillCount < maxFloatPills) {
      if (!isMobile || clusterRightX - tlRightEdge >= 64) {
        const warn = player.laserTimer < 1.2;
        const col = warn && isWarning ? '#fb923c' : '#00ffe5';
        const lbl = isMobile && rightRowUsed ? `L${Math.ceil(player.laserTimer)}s` : `LSR ${player.laserTimer.toFixed(1)}s`;
        const wUsed = this._drawHudPill(ctx, clusterRightX, row2Y, lbl, col, player.laserTimer / 6.0, tempAlpha);
        clusterRightX -= wUsed + 6;
        rightRowUsed = true;
        floatPillCount += 1;
      }
    }

    if ((player.speedBoostTimer || 0) > 0 && floatPillCount < maxFloatPills) {
      if (!isMobile || clusterRightX - tlRightEdge >= 64) {
        const lbl = isMobile && rightRowUsed ? `⚡${Math.ceil(player.speedBoostTimer)}s` : `SPD ${player.speedBoostTimer.toFixed(1)}s`;
        const wUsed = this._drawHudPill(ctx, clusterRightX, row2Y, lbl, '#38bdf8', player.speedBoostTimer / 8.0, tempAlpha);
        clusterRightX -= wUsed + 6;
        rightRowUsed = true;
        floatPillCount += 1;
      }
    }

    if ((player.magnetBoostTimer || 0) > 0 && floatPillCount < maxFloatPills) {
      if (!isMobile || clusterRightX - tlRightEdge >= 64) {
        const lbl = isMobile && rightRowUsed ? `🧲${Math.ceil(player.magnetBoostTimer)}s` : `MAG ${player.magnetBoostTimer.toFixed(1)}s`;
        const wUsed = this._drawHudPill(ctx, clusterRightX, row2Y, lbl, '#c084fc', player.magnetBoostTimer / 10.0, tempAlpha);
        clusterRightX -= wUsed + 6;
        rightRowUsed = true;
        floatPillCount += 1;
      }
    }

    if (game.gameMode === 'campaign' && waveManager.currentLevelConfig && !isMobile) {
      const cfg = waveManager.currentLevelConfig;
      const objStr = `W${cfg.world} L${cfg.id} • FOES ${game.levelEnemiesKilled || 0}/${game.levelEnemiesTotal || '?'} • ORBS ${game.levelOrbsCollected || 0}`;
      ctx.save();
      ctx.font = `700 9.5px ${UI_FONTS.mono}`;
      const objW = (typeof ctx.measureText === 'function' ? ctx.measureText(objStr).width : objStr.length * 6) + 16;
      const objY = barTop + gaugeH + 14;
      ctx.fillStyle = 'rgba(7, 16, 34, 0.72)';
      ctx.strokeStyle = 'rgba(56, 242, 255, 0.25)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      this._drawRoundedRect(ctx, padX, objY, objW, 18, 6);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#bae6fd';
      ctx.fillText(objStr, padX + 8, objY + 9.5);
      ctx.restore();
    }

    // Live Floating Achievement Unlocked Toast Banner
    if (game.state === 'PLAYING' && game.achievementBanner && game.achievementBanner.timer > 0) {
      const ab = game.achievementBanner;
      const frac = Math.min(1, ab.timer / 0.35, (ab.maxTimer - ab.timer + 0.2) / 0.25);
      const abW = Math.min(this.width - 28, 286);
      const abX = Math.round((this.width - abW) / 2);
      const abY = domHud ? tlY + tlH + 8 : barTop + (isMobile ? 54 : 46);
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, frac));
      ctx.fillStyle = 'rgba(10, 20, 44, 0.95)';
      ctx.strokeStyle = '#ffd700';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      this._drawRoundedRect(ctx, abX, abY, abW, 38, 9);
      ctx.fill();
      ctx.stroke();
      this._drawAchievementMedallion(ctx, abX + 20, abY + 19, 12.5, ab.id, true);
      const abTextX = abX + 38 + (abW - 46) / 2;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffd700';
      ctx.font = `900 8px ${UI_FONTS.mono}`;
      ctx.fillText('ACHIEVEMENT UNLOCKED', abTextX, abY + 11.5);
      ctx.fillStyle = '#f8fafc';
      this._drawFittedText(
        ctx,
        `${ab.name}${ab.credits > 0 ? ` (+${ab.credits} CR)` : ''}`,
        abTextX,
        abY + 25.5,
        abW - 48,
        { weight: 800, maxSize: 10.5, fontType: 'display' }
      );
      ctx.restore();
    }

    // Accessibility Visual Audio Cue Pill (for muted / deaf / HoH play)
    if (Storage.getAssistPrefs?.().visualAudioCues) {
      const hasSniperLock = Array.isArray(game.enemies) && game.enemies.some((en) => en?.state === 'telegraph');
      const hasBossBombCue = Boolean(game.bossBombs && game.bossBombs.length > 0);
      const cueLabel = hasBossBombCue
        ? '🔊 BOMB INCOMING — ATOM COUNTER!'
        : hasSniperLock
          ? '🔊 TELEGRAPH LOCK — DASH READY'
          : (game.tsarChargeKills || 0) >= 100 || (player.tsarCount || 0) > 0
            ? '🔊 TSAR SUPERWEAPON READY'
            : null;
      if (cueLabel) {
        const cueW = Math.min(this.width - 28, 224);
        const cueX = Math.round(this.width * 0.5 - cueW * 0.5);
        const cueY = domHud ? tlY + tlH + 8 : Math.max(barTop + 42, (compactHud ? 46 : 56));
        ctx.save();
        ctx.fillStyle = 'rgba(2, 6, 18, 0.90)';
        ctx.strokeStyle = hasBossBombCue ? '#ff385c' : hasSniperLock ? '#facc15' : '#38f2ff';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        this._drawRoundedRect(ctx, cueX, cueY, cueW, 18, 9);
        ctx.fill();
        ctx.stroke();
        ctx.font = `800 9.5px ${UI_FONTS.display}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = ctx.strokeStyle;
        ctx.fillText(cueLabel, cueX + cueW * 0.5, cueY + 9);
        ctx.restore();
      }
    }

    // Stored Atom & Tsar triggers on desktop (radial cooldown wipe + ready pulse + Boss Bomb counter urgency)
    const hasActiveBossBomb = Boolean(game.bossBombs && game.bossBombs.length > 0);
    const curWave = waveManager.wave || 1;
    const budgetCap = player.getAtomWaveBudgetCap?.(curWave) ?? (curWave < 5 ? 1 : curWave < 10 ? 2 : Infinity);
    const waveAtomBudgetOk = (player.atomWaveUsed || 0) + (player.nukeCount || 0) < budgetCap;
    const waveRemBudget = Number.isFinite(budgetCap) ? Math.max(0, budgetCap - (player.atomWaveUsed || 0)) : null;
    const atomEvoHud = player.getAtomEvolution?.(curWave) || { tier: 1, short: 'ATOM' };
    const tsarEvoHud = player.getTsarEvolution?.(curWave) || { tier: 1, short: 'TSAR' };
    const showDepletedDesktopAtom = player.nukeCount === 0 && (player.atomWaveUsed || 0) > 0;
    if (!domHud && (player.nukeCount > 0 || (player.atomRegenTimer || 0) > 0 || showDepletedDesktopAtom) && !isMobile) {
      const atomReady = player.nukeCount > 0 && (player.atomCooldown || 0) <= 0;
      const isAtomHighValue = Boolean(
        atomReady &&
        (hasActiveBossBomb || game.boss || (game.enemies?.length || 0) >= 6 || (player.hp / Math.max(1, player.maxHp || 100)) < 0.45)
      );
      const nukePulse = (Math.sin(nowMs * 0.011) + 1) * 0.5;
      const bombFlash = (hasActiveBossBomb || isAtomHighValue) && atomReady ? (Math.sin(nowMs * 0.022) + 1) * 0.5 : 0;
      const readyFlash = (game.atomReadyFlashTimer || 0) > 0 || (game.atomFiredFlashTimer || 0) > 0;
      const atomCol = atomReady
        ? (hasActiveBossBomb
            ? (bombFlash > 0.45 ? '#ff385c' : '#ffd700')
            : isAtomHighValue
              ? (bombFlash > 0.45 ? '#38f2ff' : '#ffd700')
              : (readyFlash ? '#ffffff' : nukePulse > 0.45 ? '#ffd700' : '#ff9f1c'))
        : !waveAtomBudgetOk && (player.atomRegenTimer || 0) <= 0
          ? '#64748b'
          : '#94a3b8';
      const cycle = player.getAtomCooldown?.(curWave) || 24;
      const canPassiveRegen = curWave >= 5 && waveAtomBudgetOk;
      const cdMax = Math.max(3.5, 5.5 * (1 - Math.min(0.6, player.atomCooldownReduction || 0)));
      const waitSec = (player.nukeCount > 0 ? player.atomCooldown : Math.max(0, cycle - (player.atomRegenTimer || 0))) || 0;
      const cdProgress = player.nukeCount > 0
        ? (atomReady ? 1 : 1 - Math.max(0, Math.min(1, (player.atomCooldown || 0) / cdMax)))
        : canPassiveRegen
          ? Math.max(0, Math.min(1, (player.atomRegenTimer || 0) / Math.max(1, cycle)))
          : 0;
      const atomText = atomReady
        ? (hasActiveBossBomb
          ? `⚛ COUNTER [SPC] (x${player.nukeCount})`
          : isAtomHighValue
            ? `⚛ READY [SPC] (x${player.nukeCount})`
            : Number.isFinite(budgetCap)
              ? `⚛ x${player.nukeCount} (${waveRemBudget}/${budgetCap}W)`
              : `⚛ x${player.nukeCount}`)
        : player.nukeCount > 0
          ? `⚛ x${player.nukeCount} (${Math.max(1, Math.ceil(waitSec))}s)`
          : canPassiveRegen
            ? `⚛ 0 (${Math.max(1, Math.ceil(waitSec))}s)`
            : `⚛ 0/${Number.isFinite(budgetCap) ? budgetCap : 1}`;

      ctx.save();
      if (atomReady) {
        this._applyGlow(ctx, hasActiveBossBomb ? '#ff385c' : (readyFlash ? '#ffffff' : '#fbbf24'), hasActiveBossBomb ? 14 + 10 * bombFlash : (readyFlash ? 16 : 6 + 7 * nukePulse));
      }
      const wUsed = this._drawHudPill(ctx, clusterRightX, row2Y, atomText, atomCol, cdProgress < 1 ? cdProgress : null, atomReady ? 0.96 : 0.72);
      if (isAtomHighValue) {
        ctx.strokeStyle = _hexToRgba(hasActiveBossBomb ? '#ff385c' : '#38f2ff', 0.45 + 0.45 * bombFlash);
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        this._drawRoundedRect(ctx, clusterRightX - wUsed - 2, row2Y - 12, wUsed + 4, 24, 11);
        ctx.stroke();
      }
      ctx.restore();

      // Radial cooldown sweep dial on left edge when recharging
      if (!atomReady && cdProgress < 1) {
        ctx.save();
        const dialX = clusterRightX - wUsed + 8.5;
        const dialY = row2Y;
        const dialR = 5.5;
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.32)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(dialX, dialY, dialR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(dialX, dialY, dialR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * cdProgress);
        ctx.stroke();
        ctx.restore();
      }

      if (player.nukeCount > 0) {
        this.buttons.push({
          id: 'atom_btn',
          x: clusterRightX - wUsed,
          y: row2Y - 11,
          w: wUsed,
          h: 22,
        });
      }
      if (atomEvoHud.tier >= 2) {
        ctx.save();
        ctx.textAlign = 'center';
        ctx.font = `800 7.2px ${UI_FONTS.mono}`;
        ctx.fillStyle = player.nukeCount >= (player.atomMaxCharges || 2) ? '#ffd700' : '#7df9ff';
        this._drawFittedText(ctx, `${atomEvoHud.short} (${player.nukeCount}/${player.atomMaxCharges || 2})`, clusterRightX - wUsed / 2, row2Y + 17, wUsed + 24, {
          weight: 800,
          maxSize: 7.4,
          fontType: 'mono',
        });
        ctx.restore();
      }
      clusterRightX -= wUsed + 6;
      rightRowUsed = true;
    }

    const tsarCount = player.tsarBombaCount || 0;
    const tsarTarget = player.getTsarChargeTarget?.(curWave) || 100;
    const tsarKills = Math.max(0, Math.min(tsarTarget - 1, game.tsarChargeKills || 0));
    const tsarFrac = tsarKills / Math.max(1, tsarTarget);
    if (!domHud && (tsarCount > 0 || tsarKills > 0) && !isMobile) {
      const isReadyTsar = tsarCount > 0;
      const tsarPulse = isReadyTsar ? (Math.sin(nowMs * (hasActiveBossBomb ? 0.026 : 0.011)) + 1) * 0.5 : 0;
      const tsarW = isReadyTsar ? (hasActiveBossBomb ? 128 : 118) : 114;
      const tsarH = 26;
      const tsarX = clusterRightX - tsarW;
      ctx.save();
      if (isReadyTsar) {
        this._applyGlow(ctx, hasActiveBossBomb ? '#ffbe4d' : '#ef4444', hasActiveBossBomb ? 16 + 10 * tsarPulse : (10 + 10 * tsarPulse));
      }
      ctx.fillStyle = !isReadyTsar
        ? 'rgba(34, 10, 16, 0.84)'
        : hasActiveBossBomb
          ? 'rgba(110, 14, 18, 0.95)'
          : 'rgba(69, 10, 10, 0.92)';
      ctx.strokeStyle = !isReadyTsar
        ? 'rgba(220, 38, 38, 0.45)'
        : hasActiveBossBomb
          ? (tsarPulse > 0.5 ? '#ffbe4d' : '#ff385c')
          : (tsarPulse > 0.5 ? '#ff5277' : '#dc2626');
      ctx.lineWidth = isReadyTsar ? (hasActiveBossBomb ? 2.2 : 1.7) : 1.2;
      ctx.beginPath();
      this._drawRoundedRect(ctx, tsarX, row2Y - tsarH / 2, tsarW, tsarH, 7);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Vertical TSAR readiness/kill-charge bar along left inside edge
      const vH = tsarH - 8;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.beginPath();
      this._drawRoundedRect(ctx, tsarX + 4, row2Y - tsarH / 2 + 4, 3.2, vH, 1.6);
      ctx.fill();
      const fillRatio = isReadyTsar ? 1 : Math.max(0.08, tsarFrac);
      ctx.fillStyle = isReadyTsar && hasActiveBossBomb ? '#ffbe4d' : '#ff385c';
      ctx.beginPath();
      this._drawRoundedRect(ctx, tsarX + 4, row2Y + tsarH / 2 - 4 - vH * fillRatio, 3.2, vH * fillRatio, 1.6);
      ctx.fill();

      // Bottom horizontal kill-progress bar toward next TSAR (100 kills)
      if (tsarKills > 0) {
        const barProgW = tsarW - 14;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
        ctx.fillRect(tsarX + 7, row2Y + tsarH / 2 - 3.5, barProgW, 2);
        ctx.fillStyle = '#fb7185';
        ctx.fillRect(tsarX + 7, row2Y + tsarH / 2 - 3.5, Math.max(2, barProgW * tsarFrac), 2);
      }

      this._drawWeaponCoreEmblem(ctx, tsarX + 18, row2Y - 0.5, 7.8, 'tsar', tsarPulse, isReadyTsar);

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = !isReadyTsar ? '#fca5a5' : hasActiveBossBomb ? '#fef08a' : '#fecaca';
      const tsarLbl = isReadyTsar
        ? (hasActiveBossBomb ? 'COUNTER [T]!' : `TSAR x${tsarCount} [T]`)
        : `TSAR ${tsarKills}/${tsarTarget}`;
      this._drawFittedText(ctx, tsarLbl, tsarX + 29, row2Y, tsarW - 34, {
        weight: 900,
        maxSize: isReadyTsar ? 10.2 : 9.6,
        fontType: 'display',
      });
      ctx.restore();

      if (tsarEvoHud.tier >= 2) {
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = isReadyTsar ? '#fca5a5' : '#94a3b8';
        this._drawFittedText(ctx, tsarEvoHud.name, tsarX + tsarW / 2, row2Y + tsarH / 2 + 7, tsarW + 16, {
          weight: 800,
          maxSize: 7.4,
          fontType: 'mono',
        });
        ctx.restore();
      }

      if (isReadyTsar || tsarKills > 0) {
        this.buttons.push({
          id: 'tsar_bomba_btn',
          x: tsarX,
          y: row2Y - tsarH / 2,
          w: tsarW,
          h: tsarH,
        });
      }
      clusterRightX -= tsarW + 6;
      rightRowUsed = true;
    }

    // Active Gun + Live Run Scrap Counter + Radial Heat/Cooldown Ring (when DOM HUD is inactive)
    if (!domHud && game.state === 'PLAYING' && (!isMobile || clusterRightX - tlRightEdge >= 94)) {
      const gunMode = player.laserTimer > 0 ? 'laser' : (player.weaponMode || 'bullet');
      const gunShort = gunMode === 'laser' ? 'LASER' : gunMode === 'shotgun' ? 'FLAK' : gunMode === 'seeker' ? 'SEEKER' : 'BULLET';
      const gunCol = gunMode === 'laser' ? '#00ffe5' : gunMode === 'shotgun' ? '#ff8822' : gunMode === 'seeker' ? '#c084fc' : '#ffe638';
      const scrapRun = Math.max(0, Math.round(game.coinsEarnedThisRun || 0));
      const gunLabel = isMobile ? `⬡${scrapRun} ${gunShort}` : `⬡+${scrapRun} • ${gunShort} [Q]`;
      const heatRatio = player.laserTimer > 0
        ? Math.max(0, Math.min(1, player.laserTimer / 6.0))
        : Math.max(0, Math.min(1, 1 - (player.weaponHeat || 0) / 100));
      const wGun = this._drawHudPill(ctx, clusterRightX, row2Y, gunLabel, gunCol, heatRatio, tempAlpha);
      // Small radial weapon readiness/heat ring on left side of gun pill
      ctx.save();
      const gDialX = clusterRightX - wGun + 8;
      const gDialY = row2Y;
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(gDialX, gDialY, 4.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = player.isOverheated ? '#ff385c' : gunCol;
      ctx.beginPath();
      ctx.arc(gDialX, gDialY, 4.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * heatRatio);
      ctx.stroke();
      ctx.restore();
      this.buttons.push({
        id: 'bottom_weapon_switch',
        x: clusterRightX - wGun,
        y: row2Y - 10,
        w: wGun,
        h: 20,
      });
      clusterRightX -= wGun + 6;
      rightRowUsed = true;
    }

    const row2Height = rightRowUsed ? 22 : 0;
    const killBarBottomOffset = !domHud && !killBarOnTopRow && waveManager?.currentWaveQuota > 0 && game.gameMode !== 'boss_rush' ? 20 : 0;

    if (!domHud && game.state === 'PLAYING' && game.wingmanComms && game.wingmanComms.timer > 0 && !(waveManager?.bannerTimer > 0) && !game.waveCompleteBanner && !(game.activeToast?.timer > 0) && !(game.arcadeCallout?.timer > 0)) {
      const wc = game.wingmanComms;
      const wAlpha = Math.min(1, wc.timer / 0.35);
      const commY = game.boss
        ? Math.max(row2Y + row2Height + 54, tlY + tlH + 60 + killBarBottomOffset)
        : Math.max(row2Y + row2Height + 12, tlY + tlH + 18 + killBarBottomOffset);
      const commW = Math.min(this.width - 36, isMobile ? 276 : 336);
      const commX = (this.width - commW) / 2;
      ctx.save();
      ctx.globalAlpha = wAlpha * 0.94;
      ctx.fillStyle = 'rgba(5, 13, 28, 0.86)';
      ctx.strokeStyle = _hexToRgba(wc.color || '#38f2ff', 0.72);
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      this._drawRoundedRect(ctx, commX, commY - 10, commW, 20, 9);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = wc.color || '#38f2ff';
      let shownComm = wc.text;
      if (wc.typewriter && !Storage.getReducedMotion?.()) {
        const elap = wc.elapsed ?? Math.max(0, (wc.maxTimer || 3.8) - (wc.timer || 0));
        const chars = Math.max(4, Math.min(wc.text.length, Math.floor((elap / 0.85) * wc.text.length)));
        shownComm = wc.text.slice(0, chars);
      }
      this._drawFittedText(ctx, `📡 ${shownComm}`, this.width / 2, commY + 0.5, commW - 14, {
        weight: 800,
        maxSize: isMobile ? 8.6 : 9.4,
        fontType: 'mono',
      });
      ctx.restore();
    }

    // 6. Redesigned Compact Boss Life Bar + Sleek Amber Warning Strip (leaves Boss 100% visible below)
    if (!game.boss) {
      game._bossHudClearanceY = 0;
    }
    if (game.boss) {
      const bw = Math.min(460, this.width - 20);
      const bx = (this.width - bw) / 2;
      const cardPadX = 10;
      const innerW = bw - cardPadX * 2;
      const barX = bx + cardPadX;
      const row1Bottom = Math.max(54, game._domHeaderRow1Height || tlY + tlH);
      const by = domHud
        ? row1Bottom + 4
        : Math.max(row2Y + row2Height + 4, tlY + tlH + 6 + killBarBottomOffset);
      const cardH = 38;
      const ratio = Math.max(0, Math.min(1, game.boss.hp / Math.max(1, game.boss.maxHp)));
      const bPhase = game.boss.phase || 1;
      const bMaxPhases = game.boss.maxPhases || 1;
      const bombsLeft = Math.max(0, game.boss.bossBombCount || 0);
      const armingBomb = !game.boss._bossBombThrown && (game.boss._bossBombTelegraph || 0) > 0;
      const shieldActive = (game.boss.activeShieldCount || 0) > 0;
      const bossKey = game.boss.name || `boss_${waveManager.wave}`;
      const prevGhost = this._bossGhostHp[bossKey] ?? ratio;
      const ghostRatio = Math.max(ratio, prevGhost - (prevGhost - ratio) * 0.08);
      this._bossGhostHp[bossKey] = ghostRatio;
      const prevSnapRatio = this._bossPrevRatio?.[bossKey] ?? ratio;
      const prevSnapPhase = this._bossPrevPhase?.[bossKey] ?? bPhase;
      if (!this._bossPrevRatio) this._bossPrevRatio = {};
      if (!this._bossPrevPhase) this._bossPrevPhase = {};
      if (bPhase > prevSnapPhase || prevSnapRatio - ratio >= 0.06) {
        this._bossBarFlashUntil = nowMs + (bPhase > prevSnapPhase ? 360 : 180);
      }
      this._bossPrevRatio[bossKey] = ratio;
      this._bossPrevPhase[bossKey] = bPhase;
      const bossBarFlashing = nowMs < (this._bossBarFlashUntil || 0);

      ctx.save();
      ctx.shadowColor = armingBomb ? 'rgba(255, 56, 92, 0.4)' : 'rgba(168, 85, 247, 0.36)';
      ctx.shadowBlur = 12;
      ctx.fillStyle = 'rgba(18, 9, 38, 0.92)';
      ctx.strokeStyle = bossBarFlashing
        ? '#ffffff'
        : armingBomb
          ? '#ff385c'
          : bPhase >= 3
            ? 'rgba(255, 56, 92, 0.88)'
            : 'rgba(192, 132, 252, 0.85)';
      ctx.lineWidth = bossBarFlashing ? 1.8 : 1.4;
      this._drawChamferRect(ctx, bx, by, bw, cardH, 8);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.stroke();
      this._drawCornerBrackets(ctx, bx + 2, by + 2, bw - 4, cardH - 4, 6, armingBomb ? '#ff5277' : 'rgba(232, 121, 249, 0.65)', 1.15);

      // Top Line: Boss Name + Bracketed Phase Pill + High-Contrast HP & Bombs + Warning Triangle
      const titleRowY = by + 11.5;
      const shieldTag = shieldActive ? `🛡${game.boss.activeShieldCount} ` : '';
      const phaseColor = game.boss.coreExposedTimer > 0
        ? '#42ff9e'
        : bPhase >= 3
          ? '#ff385c'
          : bPhase === 2
            ? '#fbbf24'
            : '#c084fc';
      const phaseBg = game.boss.coreExposedTimer > 0
        ? 'rgba(6, 78, 59, 0.92)'
        : bPhase >= 3
          ? 'rgba(127, 29, 29, 0.92)'
          : bPhase === 2
            ? 'rgba(120, 53, 15, 0.90)'
            : 'rgba(76, 29, 149, 0.85)';
      const phaseShort = game.boss.coreExposedTimer > 0
        ? 'CORE EXPOSED'
        : (game.boss.getPhaseShortName?.(bPhase) || (bPhase === 1 ? 'PHASE ASSAULT' : bPhase === 2 ? 'ASSAULT' : 'OVERDRIVE'));
      const phasePillTxt = `[PHASE ${bPhase}/${bMaxPhases} - ${phaseShort}]`;
      const bossLabelLeft = `${shieldTag}${String(game.boss.name || 'DREADNOUGHT').toUpperCase()}`;
      const hpStr = `HP ${Math.ceil(Math.max(0, game.boss.hp)).toLocaleString()}${bombsLeft > 0 ? ` 💣×${bombsLeft}` : ''}`;
      const triSize = 6.5;
      const triCx = barX + innerW - triSize - 1;
      const triCy = titleRowY;
      const rightReserve = Math.min(144, hpStr.length * 6.5 + 26);
      const leftAvailW = Math.max(100, innerW - rightReserve - 8);
      const nameMaxW = Math.min(leftAvailW * 0.48, 128);
      const pillMaxW = Math.max(66, leftAvailW - nameMaxW - 6);

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = shieldActive ? '#7df9ff' : '#ffffff';
      this._drawFittedText(ctx, bossLabelLeft, barX, titleRowY, nameMaxW, {
        weight: 900,
        maxSize: isMobile ? 9.8 : 11.2,
        fontType: 'display',
      });

      const pillX = barX + Math.min(nameMaxW + 4, bossLabelLeft.length * 6.4 + 8);
      const pillW = Math.min(pillMaxW, Math.max(68, phasePillTxt.length * 5.0 + 12));
      ctx.save();
      ctx.fillStyle = phaseBg;
      ctx.strokeStyle = phaseColor;
      ctx.lineWidth = 1.05;
      this._drawRoundedRect(ctx, pillX, titleRowY - 7.5, pillW, 15, 4);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#f3e8ff';
      this._drawFittedText(ctx, phasePillTxt, pillX + pillW / 2, titleRowY + 0.5, pillW - 8, {
        weight: 800,
        maxSize: isMobile ? 7.4 : 8.4,
        fontType: 'mono',
      });
      ctx.restore();

      ctx.textAlign = 'right';
      ctx.fillStyle = bPhase >= 3 ? '#fecdd3' : '#ffffff';
      this._drawFittedText(ctx, hpStr, triCx - triSize - 6, titleRowY, rightReserve - 16, {
        weight: 900,
        maxSize: isMobile ? 9.6 : 10.8,
        fontType: 'mono',
      });

      // Right-corner red hazard warning triangle icon
      ctx.save();
      ctx.fillStyle = armingBomb ? '#ff385c' : 'rgba(239, 68, 68, 0.28)';
      ctx.strokeStyle = '#ff5277';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(triCx, triCy - triSize);
      ctx.lineTo(triCx + triSize, triCy + triSize * 0.85);
      ctx.lineTo(triCx - triSize, triCy + triSize * 0.85);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.font = `900 7.5px ${UI_FONTS.mono}`;
      ctx.fillText('!', triCx, triCy + 1.8);
      ctx.restore();

      // Segmented Neon Violet-Magenta Boss Health Bar + Leading Gold Chevron
      const barBossY = by + 21.5;
      const barBossH = 10;
      ctx.fillStyle = 'rgba(10, 5, 22, 0.94)';
      ctx.beginPath();
      this._drawRoundedRect(ctx, barX, barBossY, innerW, barBossH, 4.5);
      ctx.fill();

      if (ghostRatio > ratio + 0.005) {
        ctx.fillStyle = bossBarFlashing ? 'rgba(255, 255, 255, 0.85)' : 'rgba(253, 224, 71, 0.56)';
        ctx.beginPath();
        this._drawRoundedRect(ctx, barX + 1, barBossY + 1, Math.max(4, (innerW - 2) * ghostRatio), barBossH - 2, 3.5);
        ctx.fill();
      }

      const fillW = Math.max(4, (innerW - 2) * ratio);
      if (ratio > 0) {
        const fillCol = bossBarFlashing ? '#fde047' : bPhase >= 3 ? '#ff385c' : bPhase === 2 ? '#fbbf24' : '#a855f7';
        if (typeof ctx.createLinearGradient === 'function' && !bossBarFlashing) {
          const bg = ctx.createLinearGradient(barX, barBossY, barX + innerW, barBossY);
          bg.addColorStop(0, bPhase >= 3 ? '#fb7185' : bPhase === 2 ? '#fde047' : '#e879f9');
          bg.addColorStop(0.55, fillCol);
          bg.addColorStop(1, bPhase >= 3 ? '#be123c' : bPhase === 2 ? '#d97706' : '#7e22ce');
          ctx.fillStyle = bg;
        } else {
          ctx.fillStyle = fillCol;
        }
        ctx.beginPath();
        this._drawRoundedRect(ctx, barX + 1, barBossY + 1, fillW, barBossH - 2, 3.5);
        ctx.fill();
      }

      // Subtle arcade segment dividers (10 segments) + bright phase threshold notches
      ctx.fillStyle = 'rgba(14, 6, 26, 0.62)';
      for (let seg = 1; seg < 10; seg++) {
        const sx = barX + Math.round((innerW * seg) / 10);
        ctx.fillRect(sx - 0.6, barBossY + 1, 1.2, barBossH - 2);
      }
      for (const mark of [0.15, 0.4, 0.7]) {
        const mx = barX + Math.round(innerW * mark);
        ctx.fillStyle = mark <= 0.15
          ? '#fb923c'
          : ratio >= mark
            ? 'rgba(255, 255, 255, 0.90)'
            : 'rgba(167, 139, 250, 0.42)';
        ctx.fillRect(mx - 1, barBossY + 0.5, 2, barBossH - 1);
      }

      // Glowing gold leading chevron '>' at current HP edge
      if (ratio > 0.02 && ratio < 0.995) {
        const chevX = barX + 1 + fillW;
        const chevMidY = barBossY + barBossH * 0.5;
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 1.8;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(chevX - 2.5, chevMidY - 3.2);
        ctx.lineTo(chevX + 1.8, chevMidY);
        ctx.lineTo(chevX - 2.5, chevMidY + 3.2);
        ctx.stroke();
      }

      ctx.strokeStyle = bossBarFlashing ? '#ffffff' : 'rgba(216, 180, 254, 0.75)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      this._drawRoundedRect(ctx, barX, barBossY, innerW, barBossH, 4.5);
      ctx.stroke();
      ctx.restore();

      // Sleek Amber Warning Strip directly below Boss Bar & Sub-Header Weapon Pill
      const showWarnStrip = Boolean(
        game.bossArrivalTimer > 0 ||
        (game.boss.phaseTransitionTimer || 0) > 0 ||
        armingBomb
      );
      const subRowOffset = domHud ? 30 : 4;
      if (showWarnStrip) {
        const warnAlpha = game.bossArrivalTimer > 0
          ? Math.min(1, game.bossArrivalTimer / 0.85) * (0.82 + 0.18 * Math.sin(nowMs * 0.015))
          : 0.94;
        const stripH = 21;
        const stripY = by + cardH + subRowOffset;
        const bossNameUpper = String(game.boss.name || 'DREADNOUGHT').toUpperCase();
        const warnText = armingBomb
          ? `⚠ DOOMSDAY ARMED • USE ATOM OR DODGE`
          : game.bossArrivalTimer > 3.5
            ? `⚠ CAPITAL VESSEL APPROACHING: ${bossNameUpper}`
            : game.bossArrivalTimer > 0
              ? `⚠ BOSS ENGAGED: ${bossNameUpper}`
              : `⚠ PHASE ${bPhase} • ${phaseShort}`;

        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, warnAlpha));
        // Subtle cabinet-edge warning rails during early Boss Cut-In
        if (game.bossArrivalTimer > 3.5) {
          ctx.fillStyle = 'rgba(255, 42, 72, 0.24)';
          ctx.fillRect(0, 0, 4, this.height);
          ctx.fillRect(this.width - 4, 0, 4, this.height);
        }
        ctx.fillStyle = 'rgba(44, 30, 8, 0.88)';
        ctx.strokeStyle = armingBomb ? '#ff5277' : 'rgba(251, 191, 36, 0.82)';
        ctx.lineWidth = 1.3;
        this._drawChamferRect(ctx, bx, stripY, bw, stripH, 5);
        ctx.fill();
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = armingBomb ? '#fecdd3' : '#fde68a';
        this._drawFittedText(ctx, warnText, this.width / 2, stripY + stripH * 0.5 + 0.5, bw - 18, {
          weight: 800,
          maxSize: isMobile ? 8.4 : 9.6,
          fontType: 'display',
        });
        ctx.restore();
      }
      game._bossHudClearanceY = by + cardH + subRowOffset + (showWarnStrip ? 25 : 4);

      // Centered high-contrast 1.5s Doomsday Bomb telegraph banner (auto-dismisses cleanly)
      if ((game._doomsdayBannerTimer || 0) > 0) {
        const dAlpha = Math.min(1, game._doomsdayBannerTimer / 0.25);
        const dbW = Math.min(this.width - 28, 336);
        const dbH = 30;
        const dbX = Math.floor((this.width - dbW) / 2);
        const dbY = Math.floor(this.height * 0.34);
        ctx.save();
        ctx.globalAlpha = dAlpha;
        ctx.fillStyle = 'rgba(24, 6, 16, 0.94)';
        ctx.strokeStyle = '#ff385c';
        ctx.lineWidth = 1.8;
        this._drawRoundedRect(ctx, dbX, dbY, dbW, dbH, 8);
        ctx.fill();
        ctx.stroke();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#fecdd3';
        this._drawFittedText(
          ctx,
          (player?.nukeCount || 0) > 0
            ? (isMobile ? '💣 DOOMSDAY BOMB — TAP ATOM FOR SAFE DEFUSE!' : '💣 DOOMSDAY BOMB — DODGE OR PRESS [SPACE] ATOM!')
            : '💣 DOOMSDAY BOMB — DASH OR SHOOT TO DEFUSE!',
          this.width / 2,
          dbY + dbH / 2 + 0.5,
          dbW - 18,
          { weight: 900, maxSize: isMobile ? 9.8 : 11.2, fontType: 'display' }
        );
        ctx.restore();
      }
    }

    // 7. Galaxy Attack–Style Wave Change Title & Threat Herald Ribbon (auto-hides fast for non-boss waves)
    if (game.state !== 'PAUSED' && game.state !== 'GAME_OVER' && waveManager.bannerTimer > (waveManager.isBossWave ? 0 : 0.35)) {
      const maxT = waveManager.bannerMaxTimer || (waveManager.isBossWave ? 2.6 : 1.8);
      const elapsed = Math.max(0, maxT - waveManager.bannerTimer);
      const slideIn = Math.min(1, elapsed / 0.28);
      const ease = 1 - Math.pow(1 - slideIn, 3);
      const isBossW = Boolean(waveManager.isBossWave);
      const rawOut = isBossW ? waveManager.bannerTimer * 1.8 : Math.max(0, waveManager.bannerTimer - 0.35) * 2.2;
      const alpha = Math.max(0, Math.min(1, slideIn * 1.4, rawOut));
      const cx = this.width / 2;
      const by = Math.floor(this.height * 0.28);
      const hasAnomaly = Boolean(waveManager.anomaly);
      const stageNum = waveManager.stage?.id || Math.max(1, Math.ceil((waveManager.wave || 1) / 10));
      const ribbonW = Math.min(this.width - 16, Math.floor(this.width * (0.44 + 0.52 * ease)));
      const ribbonH = hasAnomaly ? (isMobile ? 74 : 84) : (isMobile ? 58 : 66);
      const rx = cx - ribbonW / 2;
      const waveIdentity = waveManager.identity || null;
      const accentCol = isBossW ? '#ff385c' : (waveIdentity?.accentColor || '#38f2ff');
      const subCol = isBossW ? '#ffbe4d' : (waveIdentity?.isBreather ? '#34d399' : '#42ff9e');

      ctx.save();
      ctx.globalAlpha = alpha;

      // Cinematic Boss Entrance: letterbox cinema bars, pulsing target-lock ring & hazard chevron rails
      if (isBossW) {
        const barH = Math.round((isMobile ? 22 : 30) * ease);
        ctx.fillStyle = 'rgba(2, 4, 12, 0.90)';
        ctx.fillRect(0, 0, this.width, barH);
        ctx.fillRect(0, this.height - barH, this.width, barH);
        ctx.strokeStyle = 'rgba(255, 56, 92, 0.55)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(0, barH);
        ctx.lineTo(this.width, barH);
        ctx.moveTo(0, this.height - barH);
        ctx.lineTo(this.width, this.height - barH);
        ctx.stroke();

        // Sweeping target-lock ring behind boss banner
        const lockR = Math.max(46, Math.round(ribbonH * 0.72));
        ctx.strokeStyle = 'rgba(255, 190, 77, 0.34)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([10, 6]);
        ctx.beginPath();
        ctx.arc(cx, by + ribbonH / 2, lockR, elapsed * 1.8, elapsed * 1.8 + Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Full-width tapered galactic ribbon backdrop
      if (typeof ctx.createLinearGradient === 'function') {
        const rg = ctx.createLinearGradient(rx, by, rx + ribbonW, by);
        rg.addColorStop(0, 'rgba(4, 10, 24, 0)');
        rg.addColorStop(0.16, isBossW ? 'rgba(34, 8, 22, 0.88)' : 'rgba(6, 16, 36, 0.88)');
        rg.addColorStop(0.84, isBossW ? 'rgba(34, 8, 22, 0.88)' : 'rgba(6, 16, 36, 0.88)');
        rg.addColorStop(1, 'rgba(4, 10, 24, 0)');
        ctx.fillStyle = rg;
      } else {
        ctx.fillStyle = isBossW ? 'rgba(34, 8, 22, 0.88)' : 'rgba(6, 16, 36, 0.88)';
      }
      ctx.fillRect(rx, by, ribbonW, ribbonH);

      // Sweeping top & bottom neon rail lines
      ctx.strokeStyle = accentCol;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx - ribbonW * 0.42, by + 1);
      ctx.lineTo(cx + ribbonW * 0.42, by + 1);
      ctx.moveTo(cx - ribbonW * 0.42, by + ribbonH - 1);
      ctx.lineTo(cx + ribbonW * 0.42, by + ribbonH - 1);
      ctx.stroke();

      // Vector side wing chevrons framing the wave title
      const wingSpan = Math.min(isMobile ? 118 : 182, ribbonW * 0.36);
      ctx.strokeStyle = subCol;
      ctx.lineWidth = 2;
      ctx.beginPath();
      // Left chevron + rail
      ctx.moveTo(cx - wingSpan - 6, by + 15);
      ctx.lineTo(cx - wingSpan - 12, by + 20);
      ctx.lineTo(cx - wingSpan - 6, by + 25);
      ctx.moveTo(cx - wingSpan - 14, by + 20);
      ctx.lineTo(cx - wingSpan - 34, by + 20);
      // Right chevron + rail
      ctx.moveTo(cx + wingSpan + 6, by + 15);
      ctx.lineTo(cx + wingSpan + 12, by + 20);
      ctx.lineTo(cx + wingSpan + 6, by + 25);
      ctx.moveTo(cx + wingSpan + 14, by + 20);
      ctx.lineTo(cx + wingSpan + 34, by + 20);
      ctx.stroke();

      // Stage + Wave Change Title Header
      ctx.textAlign = 'center';
      this._applyGlow(ctx, accentCol, 12);
      ctx.fillStyle = isBossW ? '#ffbe4d' : '#ffffff';
      const shortLbl = waveManager.getWaveShortLabel();
      const titleHeader = isBossW
        ? `⚠ BOSS WAVE ${waveManager.wave} — ${shortLbl} ⚠`
        : `STAGE ${stageNum} • WAVE ${waveManager.wave} — ${shortLbl}`;
      const titleMaxW = Math.max(160, Math.min(this.width - 40, wingSpan * 2.15));
      this._drawFittedText(ctx, titleHeader, cx, by + 20, titleMaxW, {
        weight: 900,
        maxSize: isMobile ? 12.6 : 20,
        minSize: 8.0,
      });
      ctx.shadowBlur = 0;

      // Sequenced intro lines so Stage Title -> Quota/Objective -> Briefing/Cadet Shield never visually collide (C2)
      const seqObjAlpha = Math.max(0, Math.min(1, (elapsed - 0.42) / 0.24));
      const seqExtraAlpha = Math.max(0, Math.min(1, (elapsed - 0.92) / 0.26));

      // Threat Title & Quota Callout (compact 1-line briefing on mobile; full intel in Pause log)
      const waveTitle = waveManager.waveConfigName || waveManager.getWaveShortLabel();
      const bannerSub = waveManager.announcementText || waveManager.getWaveSubtitle();
      const quotaTag = isBossW
        ? (waveManager.currentBossConfig?.name || 'BOSS TARGET')
        : `QUOTA ${waveManager.currentWaveQuota || 30}`;
      const subText = isMobile ? `${waveTitle} • ${quotaTag}` : `${waveTitle}  //  ${bannerSub}  •  ${quotaTag}`;
      if (seqObjAlpha > 0.02) {
        ctx.save();
        ctx.globalAlpha = alpha * seqObjAlpha;
        ctx.fillStyle = subCol;
        this._drawFittedText(ctx, subText, cx, by + (hasAnomaly ? 42 : 45), ribbonW - 24, {
          weight: 800,
          maxSize: isMobile ? 9.4 : 11,
        });
        ctx.restore();
      }

      if (seqExtraAlpha > 0.02) {
        if (hasAnomaly) {
          ctx.save();
          ctx.globalAlpha = alpha * seqExtraAlpha;
          ctx.fillStyle = waveManager.anomaly.color || '#38f2ff';
          this._drawFittedText(
            ctx,
            `⚡ ${waveManager.anomaly.name}: ${waveManager.anomaly.desc}`,
            cx,
            by + (isMobile ? 60 : 66),
            ribbonW - 24,
            { weight: 700, maxSize: 9 }
          );
          ctx.restore();
        } else if (game.cadetShieldGranted && (game.cadetShieldCharges || 0) > 0 && (waveManager.wave || 1) <= 2) {
          ctx.save();
          ctx.globalAlpha = alpha * seqExtraAlpha;
          ctx.fillStyle = '#38f2ff';
          this._drawFittedText(
            ctx,
            `🛡 CADET SHIELD ACTIVE (${game.cadetShieldCharges}x) — PROTECTS WAVES 1–2`,
            cx,
            by + (isMobile ? 60 : 66),
            ribbonW - 28,
            { weight: 700, maxSize: isMobile ? 8.2 : 9.2, fontType: 'mono' }
          );
          ctx.restore();
        }
      }
      ctx.restore();
    } else if (waveManager.anomaly && waveManager.anomalyAlertTimer > 0) {
      ctx.save();
      ctx.globalAlpha = Math.max(0.26, game.combatUiAlpha ?? 1.0);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = waveManager.anomaly.color || '#38f2ff';
      this._drawFittedText(
        ctx,
        `⚡ ${waveManager.anomaly.name}: ${waveManager.anomaly.desc}`,
        this.width / 2,
        row2Y + row2Height + 10,
        this.width - 24,
        { weight: 700, maxSize: isMobile ? 8.2 : 9.4, fontType: 'mono' }
      );
      ctx.restore();
    } else if (waveManager.activeWeather && (waveManager.activeWeather.timer || 0) > 0 && !game.boss && !(waveManager.bannerTimer > 0)) {
      const aw = waveManager.activeWeather;
      const awY = row2Y + row2Height + 10;
      const awW = Math.min(this.width - 28, isMobile ? 216 : 268);
      ctx.save();
      ctx.globalAlpha = Math.max(0.32, (game.combatUiAlpha ?? 1.0) * 0.94);
      ctx.fillStyle = 'rgba(5, 13, 28, 0.78)';
      ctx.strokeStyle = _hexToRgba(aw.color || '#fbbf24', 0.68);
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      this._drawRoundedRect(ctx, (this.width - awW) * 0.5, awY - 8.5, awW, 17, 8);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = aw.color || '#fbbf24';
      this._drawFittedText(
        ctx,
        `⚡ ${aw.label} • ${Math.max(0.1, aw.timer).toFixed(1)}s`,
        this.width * 0.5,
        awY,
        awW - 14,
        { weight: 800, maxSize: isMobile ? 8.0 : 8.8, fontType: 'mono' }
      );
      ctx.restore();
    }

    // Mid-Wave Climax Event Banner (mobile-responsive pill, yields to Wave Banner)
    if (game.state !== 'PAUSED' && game.state !== 'GAME_OVER' && waveManager.activeClimaxEvent && (waveManager.activeClimaxEvent.timer || 0) > 0 && (waveManager.bannerTimer || 0) <= 0 && !game.waveCompleteBanner) {
      const ce = waveManager.activeClimaxEvent;
      const ceFade = Math.min(1, (ce.maxTimer - ce.timer) * 4) * Math.min(1, ce.timer * 2.5);
      const ceW = Math.min(this.width - 24, isMobile ? 256 : 332);
      const ceH = isMobile ? 28 : 30;
      const ceX = Math.floor((this.width - ceW) / 2);
      const ceBossFloor = game.boss && game._bossHudClearanceY ? game._bossHudClearanceY + 10 : 0;
      const ceY = Math.max(76, (game._domHeaderHeight || 68) + 8, ceBossFloor);
      ctx.save();
      ctx.globalAlpha = ceFade;
      ctx.fillStyle = 'rgba(6, 12, 28, 0.88)';
      ctx.strokeStyle = ce.color || '#fbbf24';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      this._drawRoundedRect(ctx, ceX, ceY, ceW, ceH, 8);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = ce.color || '#fbbf24';
      this._drawFittedText(ctx, `⚡ ${ce.title}`, this.width * 0.5, ceY + 10, ceW - 18, { weight: 900, maxSize: isMobile ? 9.5 : 10.5 });
      ctx.fillStyle = '#e2e8f0';
      this._drawFittedText(ctx, ce.sub || '', this.width * 0.5, ceY + 21, ceW - 18, { weight: 700, maxSize: isMobile ? 7.5 : 8.2, fontType: 'mono' });
      ctx.restore();
    }

    // Elite Title Card Animation (scale-in badge + accent ring, yields to Wave/Boss banners)
    if (game.state !== 'PAUSED' && game.state !== 'GAME_OVER' && game.eliteHerald && (game.eliteHerald.timer || 0) > 0 && (waveManager.bannerTimer || 0) <= 0 && !(game.boss && game.bossArrivalTimer > 0) && !waveManager.activeClimaxEvent && !(game._doomsdayBannerTimer > 0) && !(game.activeToast?.timer > 0)) {
      const eh = game.eliteHerald;
      const eElap = Math.max(0, (eh.maxTimer || 2.3) - eh.timer);
      const scaleIn = Math.min(1, eElap / 0.18);
      const eAlpha = scaleIn * Math.min(1, eh.timer * 3);
      const eW = Math.min(this.width - 32, isMobile ? 236 : 300);
      const eH = 26;
      const eX = Math.floor((this.width - eW) * 0.5);
      const eBossFloor = game.boss && game._bossHudClearanceY ? game._bossHudClearanceY + 10 : 0;
      const eY = Math.max(76, (game._domHeaderHeight || 68) + 8, eBossFloor);
      ctx.save();
      ctx.globalAlpha = eAlpha;
      ctx.translate(this.width * 0.5, eY + eH * 0.5);
      ctx.scale(0.86 + 0.14 * scaleIn, 0.86 + 0.14 * scaleIn);
      ctx.translate(-this.width * 0.5, -(eY + eH * 0.5));
      ctx.fillStyle = 'rgba(14, 18, 36, 0.90)';
      ctx.strokeStyle = eh.color || '#fbbf24';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      this._drawRoundedRect(ctx, eX, eY, eW, eH, 9);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = eh.color || '#fbbf24';
      this._drawFittedText(ctx, `★ ELITE: ${eh.title} (${eh.role}) ★`, this.width * 0.5, eY + eH * 0.5, eW - 18, { weight: 900, maxSize: isMobile ? 9.5 : 11 });
      ctx.restore();
    }

    // Mid-Wave Sudden Pressure Spike Alert Banner
    if (game.state !== 'PAUSED' && game.state !== 'GAME_OVER' && waveManager.pressureSpikeAlert > 0 && !waveManager.activeClimaxEvent && (waveManager.bannerTimer || 0) <= 0 && !game.waveCompleteBanner && !(game._doomsdayBannerTimer > 0) && !(game.activeToast?.timer > 0) && !(game.arcadeCallout?.timer > 0)) {
      const spikeAlpha = Math.min(1, waveManager.pressureSpikeAlert * 1.5);
      ctx.save();
      ctx.globalAlpha = spikeAlpha;
      ctx.textAlign = 'center';
      const spikeSize = Math.min(22, Math.max(13, Math.floor(this.width * 0.036)));
      ctx.font = `900 ${spikeSize}px ${UI_FONTS.display}`;
      ctx.fillStyle = '#ef4444';
      ctx.fillText(
        '⚠ PRESSURE SPIKE // AMBUSH DETECTED ⚠',
        this.width / 2,
        this.height * 0.24
      );
      ctx.restore();
    }

    // Non-blocking Arcade Micro-Callout Ribbon (Launch, New Hi-Score, Weapon Max, Boss Down)
    if (game.state !== 'PAUSED' && game.state !== 'GAME_OVER' && game.arcadeCallout && (game.arcadeCallout.timer || 0) > 0 && !(waveManager?.bannerTimer > 0) && !(game.activeToast?.timer > 0) && !game.waveCompleteBanner && !(game.boss && game.bossArrivalTimer > 0) && !(game._doomsdayBannerTimer > 0) && !(waveManager?.activeClimaxEvent?.timer > 0) && !(game.eliteHerald?.timer > 0)) {
      const ac = game.arcadeCallout;
      const acMax = Math.max(0.2, ac.maxTimer || 1.6);
      const acElapsed = acMax - ac.timer;
      const acAlpha = Math.min(1, acElapsed * 6) * Math.min(1, ac.timer * 3);
      const acSlide = Math.max(0, 1 - acElapsed * 7) * 10;
      const acW = Math.min(this.width - 28, isMobile ? 268 : 340);
      const acH = ac.sub ? (isMobile ? 34 : 38) : 26;
      const acX = (this.width - acW) / 2;
      const minAcY = game.boss && game._bossHudClearanceY ? game._bossHudClearanceY + 10 : 82;
      const acY = Math.max(minAcY, Math.floor(this.height * 0.145) - acSlide);
      ctx.save();
      ctx.globalAlpha = Math.max(0, acAlpha);
      ctx.fillStyle = 'rgba(6, 14, 30, 0.88)';
      ctx.strokeStyle = ac.color || '#38f2ff';
      ctx.lineWidth = 1.5;
      this._drawChamferRect(ctx, acX, acY, acW, acH, 8);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = ac.color || '#38f2ff';
      this._drawFittedText(ctx, ac.title, this.width / 2, acY + (ac.sub ? 12.5 : acH / 2), acW - 20, {
        weight: 900,
        maxSize: isMobile ? 10.5 : 12.5,
        fontType: 'display',
        tracking: '1.1px',
      });
      if (ac.sub) {
        ctx.fillStyle = '#e2e8f0';
        this._drawFittedText(ctx, ac.sub, this.width / 2, acY + 26, acW - 20, {
          weight: 700,
          maxSize: isMobile ? 7.8 : 8.6,
          fontType: 'mono',
        });
      }
      ctx.restore();
    }

    // Full Polished Centered Wave Clear / Boss Eliminated Sequence Banner
    if (game.waveCompleteBanner) {
      const b = game.waveCompleteBanner;
      const rem = Math.max(0, (b.duration || 2.1) - (b.elapsed || 0));
      const fadeIn = Math.min(1, (b.elapsed || 0) * 6);
      const fadeOut = Math.min(1, rem * 2.2);
      const bannerAlpha = Math.max(0, Math.min(fadeIn, fadeOut));
      ctx.save();
      ctx.globalAlpha = bannerAlpha;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (b.perfectWave && !b.bossEliminated) {
        ctx.save();
        ctx.translate(this.width / 2, this.height * 0.43 - (isMobile ? 28 : 36));
        ctx.rotate(-0.035);
        const stW = isMobile ? 168 : 206;
        ctx.fillStyle = 'rgba(120, 53, 15, 0.92)';
        ctx.strokeStyle = '#ffd700';
        ctx.lineWidth = 1.6;
        this._drawChamferRect(ctx, -stW / 2, -11, stW, 22, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fef08a';
        this._drawFittedText(ctx, '★ NO MISS · PERFECT WAVE ★', 0, 0.5, stW - 14, {
          weight: 900,
          maxSize: isMobile ? 8.8 : 10.2,
          fontType: 'display',
        });
        ctx.restore();
      }
      const mainSize = isMobile ? 26 : 38;
      const headline = b.bossEliminated ? 'BOSS ENEMY ELIMINATED' : `WAVE ${b.wave} CLEARED`;
      const headlineCol = b.bossEliminated ? UI_PALETTE.amber : '#00f0ff';
      this._applyGlow(ctx, headlineCol, 22);
      ctx.fillStyle = headlineCol;
      this._drawFittedText(ctx, headline, this.width / 2, this.height * 0.43, this.width - 28, {
        weight: 900,
        maxSize: mainSize,
        fontType: 'display',
        tracking: '1.6px',
        textShadow: 'rgba(2, 6, 18, 0.9)',
      });

      if ((b.elapsed || 0) >= 0.35) {
        const subFade = Math.min(1, ((b.elapsed || 0) - 0.35) * 5);
        ctx.globalAlpha = bannerAlpha * subFade;
        const subSize = isMobile ? 15 : 21;
        this._applyGlow(ctx, '#00ff9d', 14);
        ctx.fillStyle = '#00ff9d';
        const slideUp = (1 - subFade) * 10;
        const subText = b.bossEliminated
          ? `LEVEL ${b.wave} CLEARED  •  +${b.repairAmount} HP REPAIRED`
          : `+${b.repairAmount} HP REPAIRED`;
        const split = b.splitInfo;
        const splitTag = split
          ? (split.isNewBest
            ? (split.prevBest ? `  •  ★ NEW BEST ${split.time.toFixed(1)}s (-${Math.abs(split.delta).toFixed(1)}s)` : `  •  SPLIT ${split.time.toFixed(1)}s`)
            : `  •  ${split.time.toFixed(1)}s (+${Math.abs(split.delta).toFixed(1)}s)`)
          : '';
        this._drawFittedText(ctx, `${subText}${splitTag}`, this.width / 2, this.height * 0.43 + 42 + slideUp, this.width - 32, {
          weight: 800,
          maxSize: subSize,
          fontType: 'display',
        });
        const roadmap = waveManager?.getUpcomingRoadmap?.((b.wave || 1) + 1, 3);
        const scrapEarned = Math.max(0, Math.round(game.coinsEarnedThisRun || 0));
        const totalScrapNow = Math.max(0, Math.round((Storage.getScrap?.() || 0) + scrapEarned));
        const sugGoal = Storage.getNextUnlockGoal?.();
        const scrapLine = `⬡ +${scrapEarned.toLocaleString('en-IN')} SCRAP RUN  •  TOTAL ${totalScrapNow.toLocaleString('en-IN')} CR${sugGoal?.ready ? `  •  UNLOCK READY: ${sugGoal.title}` : ''}`;
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#fbbf24';
        this._drawFittedText(ctx, scrapLine, this.width / 2, this.height * 0.43 + 64 + slideUp, Math.min(this.width - 28, 420), {
          weight: 800,
          maxSize: isMobile ? 8.8 : 9.8,
          fontType: 'mono',
        });
        const rankInfo = Storage.getPilotRank?.() || { badge: '⭐', name: 'CADET', progress: 0 };
        const xpFrac = Math.max(0, Math.min(1, Number(rankInfo.progress ?? 0)));
        const xpBarW = Math.min(this.width - 48, isMobile ? 196 : 244);
        const xpBarY = this.height * 0.43 + 80 + slideUp;
        const xpFill = xpFrac * Math.min(1, Math.max(0.25, ((b.elapsed || 0) - 0.35) * 2.2));
        ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
        this._drawRoundedRect(ctx, this.width / 2 - xpBarW / 2, xpBarY, xpBarW, 4.5, 2.5);
        ctx.fill();
        ctx.fillStyle = '#38f2ff';
        if (xpFill > 0.01) {
          this._drawRoundedRect(ctx, this.width / 2 - xpBarW / 2, xpBarY, Math.max(4, xpBarW * xpFill), 4.5, 2.5);
          ctx.fill();
        }
        ctx.fillStyle = '#94a3b8';
        this._drawFittedText(ctx, `${rankInfo.badge || '⭐'} ${rankInfo.name} • XP ${Math.round(xpFrac * 100)}%`, this.width / 2, xpBarY + 12, xpBarW, {
          weight: 700,
          maxSize: isMobile ? 7.4 : 8.2,
          fontType: 'mono',
        });
        const dirComment = waveManager?.getDirectorTacticalComment?.({
          accuracy: Math.round(((game.shotsHitThisRun || 0) / Math.max(1, game.shotsFiredThisRun || 1)) * 100),
        });
        let nextY = xpBarY + 28;
        if (dirComment) {
          ctx.fillStyle = '#7dd3fc';
          this._drawFittedText(ctx, dirComment, this.width / 2, xpBarY + 24, Math.min(this.width - 24, 380), {
            weight: 700,
            maxSize: isMobile ? 7.6 : 8.4,
            fontType: 'mono',
          });
          nextY = xpBarY + 42;
        }
        if (roadmap && roadmap.length > 0 && nextY + 16 < this.height * 0.78) {
          this._drawWaveRoadmapStrip(ctx, roadmap, this.width / 2, nextY, Math.min(this.width - 28, 390));
        }
      }
      ctx.restore();
    }

    if (game.challengingStage?.active && !game.waveCompleteBanner) {
      const cs = game.challengingStage;
      const cw = Math.min(this.width - 28, isMobile ? 280 : 340);
      const ch = 36;
      const cx0 = (this.width - cw) / 2;
      const cy0 = Math.max(82, Math.floor(this.height * 0.14));
      ctx.save();
      ctx.fillStyle = 'rgba(30, 18, 6, 0.88)';
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      this._drawRoundedRect(ctx, cx0, cy0, cw, ch, 8);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fde047';
      this._drawFittedText(
        ctx,
        `🎯 CHALLENGING STAGE  •  ${cs.killed || 0}/${cs.total || 8} HIT  •  ${Math.max(0, cs.timer).toFixed(1)}s`,
        this.width / 2,
        cy0 + ch / 2,
        cw - 16,
        { weight: 900, maxSize: isMobile ? 9.5 : 11, fontType: 'display' }
      );
      ctx.restore();
    }

    // Non-empty warp transition indicator (suppressed when Wave Banner is active so intros sequence cleanly - C2)
    if (game.state === 'PLAYING' && (game.sectorTransitionTimer || 0) > 0 && !game.waveCompleteBanner && !(waveManager?.bannerTimer > 0)) {
      const tf = Math.min(1, (game.sectorTransitionTimer || 0) / 0.25);
      const tW = Math.min(260, this.width - 40);
      const tX = (this.width - tW) * 0.5;
      const tY = this.height * 0.5 - 16;
      ctx.save();
      ctx.globalAlpha = tf * 0.92;
      ctx.fillStyle = 'rgba(6, 15, 34, 0.86)';
      ctx.strokeStyle = 'rgba(56, 242, 255, 0.72)';
      ctx.lineWidth = 1.4;
      this._drawChamferRect(ctx, tX, tY, tW, 32, 8);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#7df9ff';
      this._drawFittedText(ctx, `⚡ ENGAGING SECTOR ${waveManager?.wave || 1}...`, this.width * 0.5, tY + 16, tW - 20, {
        weight: 800,
        maxSize: 10.5,
        fontType: 'mono',
      });
      ctx.restore();
    }

    // Sleek Non-Blocking Wave Cleared / Boss Eliminated Center-Arena Banner (fallback)
    if (waveManager.waveClearedData && !game.waveCompleteBanner) {
      ctx.save();
      const d = waveManager.waveClearedData;
      const bannerW = Math.min(this.width - 32, 430);
      const bannerH = 44;
      const bx = (this.width - bannerW) / 2;
      const by = Math.floor(this.height * 0.36);

      ctx.fillStyle = 'rgba(8, 20, 38, 0.94)';
      ctx.strokeStyle = d.bossEliminated ? UI_PALETTE.amber : '#42ff9e';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      this._drawRoundedRect(ctx, bx, by, bannerW, bannerH, 8);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = d.bossEliminated ? UI_PALETTE.amber : '#42ff9e';
      const isHpFull = player.hp >= player.maxHp;
      const bonusText = isHpFull ? 'HULL 100% MAX' : `+${d.healBonus} HP REPAIR`;
      const topLine = d.bossEliminated
        ? `BOSS ENEMY ELIMINATED  //  LEVEL ${d.wave} CLEARED`
        : `WAVE ${d.wave} CLEARED  //  ${bonusText}`;
      this._drawFittedText(ctx, topLine, this.width / 2, by + 15, bannerW - 18, {
        weight: 900,
        maxSize: 13,
        fontType: 'display',
      });

      ctx.fillStyle = '#38bdf8';
      this._drawFittedText(ctx, `NEXT LEVEL ${d.nextWave}: ${d.nextSubtitle}`, this.width / 2, by + 31, bannerW - 18, {
        weight: 700,
        maxSize: 10.5,
        fontType: 'display',
      });

      // Compact Countdown timer line
      const prog = Math.max(0, d.timer / d.maxTimer);
      ctx.fillStyle = d.bossEliminated ? UI_PALETTE.amber : '#42ff9e';
      ctx.fillRect(bx + 12, by + bannerH - 2.5, (bannerW - 24) * prog, 2.5);
      const roadmap = waveManager?.getUpcomingRoadmap?.(d.nextWave || 2, 3);
      if (roadmap && roadmap.length > 0) {
        this._drawWaveRoadmapStrip(ctx, roadmap, this.width / 2, by + bannerH + 14, Math.min(this.width - 24, 390));
      }
      ctx.restore();
    }

    // Contextual Interactive Tutorial / First-Time Bomb Callout Pill (margin-pinned & dismissible)
    const hudTipText = game.activeCombatTip || ((!game.tutorialCompleted || game.atomTutorialActive) ? game.activeTutorialHint : null);
    if (hudTipText && !game.waveCompleteBanner) {
      const isBombTip = Boolean(game.activeCombatTip);
      ctx.save();
      const tutW = Math.min(this.width - 20, 510);
      const tutX = (this.width - tutW) / 2;
      // H2: Anchor tutorial banner in safe upper lane cleanly below header, boss bar, and any active banner/toast
      const topSafeTut = domHud ? Math.max(88, (game._domHeaderHeight || 82) + 10) : 80;
      const bossClearTut = game.boss && game._bossHudClearanceY ? Math.max(topSafeTut, game._bossHudClearanceY + 10) : topSafeTut;
      let bannerClearTut = bossClearTut;
      if ((waveManager?.bannerTimer || 0) > 0) {
        const wRibbonH = waveManager.anomaly ? (isMobile ? 74 : 84) : (isMobile ? 58 : 66);
        bannerClearTut = Math.max(bannerClearTut, Math.floor(this.height * 0.28) + wRibbonH + 10);
      }
      if ((game._doomsdayBannerTimer || 0) > 0) {
        bannerClearTut = Math.max(bannerClearTut, Math.floor(this.height * 0.34) + 38);
      }
      if ((waveManager?.activeClimaxEvent?.timer || 0) > 0 || (game.eliteHerald?.timer || 0) > 0) {
        bannerClearTut = Math.max(bannerClearTut, Math.max(76, (game._domHeaderHeight || 68) + 8) + 38);
      }
      if ((game.activeToast?.timer || 0) > 0 || (game.arcadeCallout?.timer || 0) > 0) {
        bannerClearTut = Math.max(bannerClearTut, Math.floor(this.height * 0.22) + 46);
      }
      const tutY = Math.min(Math.max(80, this.height - 150), bannerClearTut);
      ctx.fillStyle = isBombTip ? 'rgba(34, 8, 22, 0.94)' : 'rgba(8, 16, 36, 0.92)';
      ctx.strokeStyle = isBombTip ? '#ffbe4d' : '#38f2ff';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      this._drawRoundedRect(ctx, tutX, tutY, tutW, 34, 8);
      ctx.fill();
      ctx.stroke();

      const btnW = isBombTip ? 0 : 68;
      const textMaxW = isBombTip ? tutW - 16 : tutW - btnW - 24;
      const textCx = isBombTip ? this.width / 2 : tutX + 12 + textMaxW / 2;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = isBombTip ? '#ffbe4d' : '#ffffff';
      const tipAlpha = !isBombTip && ((game.enemies?.length || 0) >= 6 || Boolean(game.boss)) ? 0.65 : 1.0;
      ctx.globalAlpha = tipAlpha;
      this._drawFittedText(
        ctx,
        isBombTip ? hudTipText : `💡 ${hudTipText}`,
        textCx,
        tutY + 17,
        textMaxW,
        { weight: 700, maxSize: tutW < 360 ? 8.8 : 10.2 }
      );
      ctx.restore();
      if (!isBombTip) {
        this._drawButton(ctx, 'dismiss_tutorial_tips', tutX + tutW - btnW - 6, tutY + 5, btnW, 24, 'GOT IT', UI_PALETTE.emerald, {
          variant: 'active',
          fontSize: 8.4,
          radius: 6,
          hitPad: 12,
        });
      }
    }

    // Start-of-run onboarding: animated hand-drag + virtual joystick gesture (offset cleanly below Wave Banner when active)
    if (
      game.state === 'PLAYING' &&
      (game.moveGestureHintTimer || 0) > 0 &&
      !game.waveChoiceOffer &&
      !waveManager?.waveClearedData
    ) {
      this._renderMoveGestureHint(ctx, game, isMobile, player);
    }

    // Controller Prompt Pill when Gamepad is connected, or Transient Desktop Controls Legend Pill
    if (game.input?.gamepadConnected) {
      ctx.save();
      const padHints = [
        { k: 'A/RT', lbl: 'Fire' },
        { k: 'B/LB', lbl: 'Dash' },
        { k: 'Y/LT', lbl: 'Atom' },
        { k: 'X/RB', lbl: 'Gun' },
        { k: 'START', lbl: 'Pause' },
      ];
      const legW = Math.min(this.width - 28, padHints.length * 102 + 20);
      const legX = (this.width - legW) / 2;
      const legY = this.height - 34;
      ctx.fillStyle = 'rgba(6, 12, 26, 0.78)';
      ctx.strokeStyle = 'rgba(66, 255, 158, 0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      this._drawRoundedRect(ctx, legX, legY, legW, 24, 7);
      ctx.fill();
      ctx.stroke();
      const slotW = legW / padHints.length;
      ctx.textBaseline = 'middle';
      for (let i = 0; i < padHints.length; i++) {
        const kh = padHints[i];
        const sx = legX + slotW * i + slotW / 2;
        ctx.font = `800 8.5px ${UI_FONTS.mono}`;
        ctx.textAlign = 'center';
        ctx.fillStyle = '#42ff9e';
        ctx.fillText(`[${kh.k}] ${kh.lbl}`, sx, legY + 12.5);
      }
      ctx.restore();
    } else if (game.desktopControlsTimer > 0 && (game.moveGestureHintTimer || 0) <= 0 && !isMobile && (waveManager?.wave || 1) <= 1) {
      ctx.save();
      const alpha = Math.min(1, game.desktopControlsTimer * 0.8);
      ctx.globalAlpha = alpha;
      const keyHints = [
        { k: 'WASD', lbl: 'Move' },
        { k: 'SHIFT', lbl: 'Dash' },
        { k: 'SPACE', lbl: 'Atom' },
        ...((player.tsarBombaCount || 0) > 0 ? [{ k: 'T', lbl: 'Tsar' }] : []),
        { k: 'Q', lbl: 'Gun' },
      ];
      const legW = Math.min(this.width - 320, keyHints.length * 102 + 20);
      if (legW >= 260) {
        const legX = (this.width - legW) / 2;
        const legY = this.height - 72;
        ctx.fillStyle = 'rgba(8, 16, 36, 0.84)';
        ctx.strokeStyle = 'rgba(56, 242, 255, 0.36)';
        ctx.lineWidth = 1.15;
        ctx.beginPath();
        this._drawRoundedRect(ctx, legX, legY, legW, 26, 9);
        ctx.fill();
        ctx.stroke();

        const itemW = (legW - 16) / keyHints.length;
        ctx.textBaseline = 'middle';
        for (let i = 0; i < keyHints.length; i++) {
          const kh = keyHints[i];
          const kx = legX + 8 + i * itemW + 6;
          ctx.font = `800 8.5px ${UI_FONTS.mono}`;
          const kw = Math.max(22, kh.k.length * 6.5 + 10);
          ctx.fillStyle = 'rgba(24, 42, 76, 0.95)';
          ctx.strokeStyle = 'rgba(186, 230, 253, 0.35)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          this._drawRoundedRect(ctx, kx, legY + 5, kw, 16, 4);
          ctx.fill();
          ctx.stroke();
          ctx.textAlign = 'center';
          ctx.fillStyle = '#f8fafc';
          ctx.fillText(kh.k, kx + kw / 2, legY + 13.5);
          ctx.textAlign = 'left';
          ctx.font = `600 9.5px ${UI_FONTS.display}`;
          ctx.fillStyle = '#cbd5e1';
          ctx.fillText(kh.lbl, kx + kw + 5, legY + 13.5);
        }
      }
      ctx.restore();
    }

    if ((game.input?.outerTouchPulseTimer || 0) > 0 && isMobile) {
      const pulseA = Math.min(0.24, (game.input.outerTouchPulseTimer / 0.22) * 0.22);
      ctx.save();
      ctx.strokeStyle = `rgba(56, 242, 255, ${pulseA})`;
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, this.width - 4, this.height - 4);
      ctx.restore();
    }

    // Milestone New Power Unlocked Banner (Waves 5, 10, 15, 20, 25, 30, 40)
    if (game.state === 'PLAYING' && game.milestoneUnlockBanner && (game.milestoneUnlockBanner.timer || 0) > 0 && !game.waveChoiceOffer) {
      const mb = game.milestoneUnlockBanner;
      const mAlpha = Math.min(1, mb.timer * 1.4);
      const mW = Math.min(this.width - 28, 376);
      const mH = 42;
      const mx = (this.width - mW) / 2;
      const my = Math.max(84, (game._domHeaderHeight || 72) + 12);
      ctx.save();
      ctx.globalAlpha = mAlpha;
      ctx.fillStyle = 'rgba(7, 17, 38, 0.94)';
      ctx.strokeStyle = mb.color || '#38f2ff';
      ctx.lineWidth = 1.6;
      this._drawChamferRect(ctx, mx, my, mW, mH, 9);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = mb.color || '#38f2ff';
      this._drawFittedText(ctx, `★ NEW POWER: ${mb.title} (W${mb.wave}) ★`, this.width / 2, my + 14, mW - 16, {
        weight: 900,
        maxSize: 11.2,
        fontType: 'display',
      });
      ctx.fillStyle = '#e2e8f0';
      this._drawFittedText(ctx, mb.desc || '', this.width / 2, my + 30, mW - 16, {
        weight: 600,
        maxSize: 9.2,
        fontType: 'body',
      });
      ctx.restore();
    }

    // Dramatic Vertical 3-Card Power Choice Showcase (slow-mo vignette + glowing ship silhouette + rarity cards)
    if (game.state === 'PLAYING' && game.waveChoiceOffer && Array.isArray(game.waveChoiceOffer.choices)) {
      const offer = game.waveChoiceOffer;
      const choices = offer.choices;
      const isShortDraft = this.height < 520;
      const offerAge = Math.max(0, offer.elapsed ?? ((offer.maxTimer || 8.5) - (offer.timer || 0)));
      const enterFrac = Math.min(1, Math.max(0.18, offerAge / 0.36));
      const easeEnter = 1 - Math.pow(1 - enterFrac, 3);
      const tProg = Math.max(0, Math.min(1, (offer.timer || 0) / Math.max(1, offer.maxTimer || 8.5)));

      ctx.save();
      // 1) Dark radial focus vignette over slowed battlefield
      if (typeof ctx.createRadialGradient === 'function') {
        const vg = ctx.createRadialGradient(
          this.width / 2,
          this.height * 0.28,
          28,
          this.width / 2,
          this.height * 0.5,
          Math.max(this.width, this.height) * 0.78
        );
        vg.addColorStop(0, `rgba(7, 15, 36, ${(0.72 * easeEnter).toFixed(2)})`);
        vg.addColorStop(1, `rgba(2, 5, 14, ${(0.92 * easeEnter).toFixed(2)})`);
        ctx.fillStyle = vg;
      } else {
        ctx.fillStyle = `rgba(3, 7, 19, ${(0.84 * easeEnter).toFixed(2)})`;
      }
      ctx.fillRect(0, 0, this.width, this.height);

      // 2) Glowing Hero Ship Silhouette (or Campaign Mission Clear Report) in Upper-Center Arena
      const shipCy = isShortDraft ? Math.max(78, this.height * 0.20) : Math.max(106, this.height * 0.22);
      if (game.gameMode === 'campaign' && game.lastMissionReport) {
        const report = game.lastMissionReport;
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#fbbf24';
        this._drawFittedText(
          ctx,
          '★'.repeat(report.stars) + '☆'.repeat(3 - report.stars),
          this.width / 2,
          shipCy - 12,
          this.width - 32,
          { weight: 900, maxSize: 25, fontType: 'display' }
        );
        ctx.fillStyle = '#e0f2fe';
        this._drawFittedText(
          ctx,
          `SCORE +${report.score.toLocaleString('en-IN')}  •  ${report.kills} KILLS`,
          this.width / 2,
          shipCy + 12,
          this.width - 32,
          { weight: 800, maxSize: 12, fontType: 'mono' }
        );
        ctx.restore();
      } else {
        const shipPal = SKIN_PALETTES[player?.skin] || SKIN_PALETTES.cyan || { main: '#38f2ff', wing: '#0284c7', core: '#ffffff' };
        const pulseAura = 0.75 + 0.25 * Math.sin(nowMs * 0.006);
        ctx.save();
        ctx.globalAlpha = easeEnter;
        if (typeof ctx.createRadialGradient === 'function') {
          const ag = ctx.createRadialGradient(this.width / 2, shipCy, 4, this.width / 2, shipCy, isShortDraft ? 36 : 52);
          ag.addColorStop(0, `rgba(56, 242, 255, ${(0.42 * pulseAura).toFixed(2)})`);
          ag.addColorStop(0.55, `rgba(168, 85, 247, ${(0.20 * pulseAura).toFixed(2)})`);
          ag.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.fillStyle = ag;
          ctx.beginPath();
          ctx.arc(this.width / 2, shipCy, isShortDraft ? 36 : 52, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.translate(this.width / 2, shipCy + Math.sin(nowMs * 0.004) * 3);
        const upgradeHeroSpan = isShortDraft ? 64 : 84;
        if (!this._drawCombatSprite(ctx, `hero-${player?.skin || 'cyan'}`, 0, 0, upgradeHeroSpan, upgradeHeroSpan, 0, false)) {
          ctx.rotate(-Math.PI / 2);
          this._drawArmoredFighter(ctx, shipPal.main || '#38f2ff', shipPal, isShortDraft ? 0.78 : 1.05, false, {
            roll: Math.sin(nowMs * 0.003) * 0.14,
            pitch: 0.12,
            shipClass: game.shipIdentityId || 'interceptor',
            bossStacks: player?.bossKillPowerStacks || 0,
          });
        }
        ctx.restore();
      }

      // 3) Header Title ("CHOOSE YOUR UPGRADE")
      const titleY = shipCy + (isShortDraft ? 30 : 44);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.globalAlpha = easeEnter;
      ctx.fillStyle = '#ffffff';
      this._drawFittedText(
        ctx,
        (game.gameMode === 'campaign' && game.lastMissionReport
          ? `L${game.lastMissionReport.level} CLEARED · ${'★'.repeat(game.lastMissionReport.stars)} · +${game.lastMissionReport.credits} CR`
          : (game.waveManager?.isBossWave ? '★ POWER SPIKE ★' : '⚡ CHOOSE YOUR UPGRADE')),
        this.width / 2,
        titleY,
        this.width - 24,
        { weight: 900, maxSize: isShortDraft ? 14 : 18, fontType: 'display' }
      );

      // 4) Three Tall Vertical Cards (Common Cyan / Rare Gold / Epic Hot Pink / Legendary White)
      const stripW = Math.min(this.width - 18, isShortDraft ? 540 : 520);
      const cardGap = isMobile ? 6 : 12;
      const cardW = Math.floor((stripW - cardGap * 2) / 3);
      const stripX = Math.floor((this.width - stripW) / 2);
      const cardTopBase = titleY + (isShortDraft ? 18 : 26);
      const bottomPad = isShortDraft ? 44 : 54;
      const cardH = isShortDraft
        ? Math.max(88, Math.min(144, this.height - cardTopBase - bottomPad))
        : Math.max(142, Math.min(186, this.height - cardTopBase - bottomPad));
      const rarityMap = {
        common: { label: 'COMMON', col: '#38f2ff' },
        rare: { label: 'RARE', col: '#ffd700' },
        epic: { label: 'EPIC', col: '#ff3df2' },
        legendary: { label: 'LEGENDARY', col: '#ffffff' },
      };

      for (let i = 0; i < 3 && i < choices.length; i++) {
        const ch = choices[i];
        const synUnlock = game.wouldUnlockSynergy?.(ch.id);
        const rarityKey = ch.rarity || (ch.category === 'risk' ? 'epic' : ch.category === 'offense' ? 'rare' : 'common');
        const rar = rarityMap[rarityKey] || rarityMap.common;
        const accent = synUnlock?.color || ch.color || rar.col;
        const cxCard = stripX + i * (cardW + cardGap);
        const slideY = Math.round((1 - easeEnter) * -(10 + i * 3));
        const cyCard = cardTopBase + slideY;
        const btnId = `wave_choice_${i}`;
        this.buttons.push({ id: btnId, x: cxCard, y: cyCard, w: cardW, h: cardH });
        const isHov = this.hoveredButtonId === btnId;
        const isKbdSel = (offer.selectedIndex ?? -1) === i;
        const isPr = this.isButtonPressed(btnId);
        const floatY = Math.sin(nowMs * 0.0045 + i * 1.4) * 2.0;

        ctx.save();
        if (isPr || isHov || isKbdSel) {
          const sc = isPr ? 0.96 : (isHov ? 1.04 : 1.025);
          ctx.translate(cxCard + cardW / 2, cyCard + cardH / 2);
          ctx.scale(sc, sc);
          ctx.translate(-(cxCard + cardW / 2), -(cyCard + cardH / 2));
        } else {
          ctx.translate(0, floatY);
        }

        if (typeof ctx.createLinearGradient === 'function') {
          const cg = ctx.createLinearGradient(cxCard, cyCard, cxCard, cyCard + cardH);
          cg.addColorStop(0, _hexToRgba(rar.col, isHov || isPr ? 0.28 : 0.16));
          cg.addColorStop(0.55, 'rgba(9, 17, 36, 0.94)');
          cg.addColorStop(1, 'rgba(5, 10, 24, 0.97)');
          ctx.fillStyle = cg;
        } else {
          ctx.fillStyle = isHov || isPr ? 'rgba(18, 44, 78, 0.96)' : 'rgba(9, 17, 36, 0.95)';
        }
        const legPulse = rarityKey === 'legendary' ? (0.65 + 0.35 * Math.sin(nowMs * 0.014)) : 1;
        ctx.strokeStyle = isHov || isPr || isKbdSel ? '#ffffff' : _hexToRgba(rar.col, (0.78 * legPulse));
        ctx.lineWidth = isHov || isPr ? 2.2 : isKbdSel ? 2.0 : rarityKey === 'legendary' ? 2.0 : 1.4;
        ctx.beginPath();
        this._drawRoundedRect(ctx, cxCard, cyCard, cardW, cardH, 12);
        ctx.fill();
        ctx.stroke();

        // Holographic light-sweep shimmer across Rare / Epic / Legendary cards
        if (rarityKey !== 'common') {
          const sweepProg = ((nowMs * 0.0008 + i * 0.33) % 1.8) - 0.4;
          if (sweepProg >= 0 && sweepProg <= 1) {
            ctx.save();
            this._drawRoundedRect(ctx, cxCard, cyCard, cardW, cardH, 12);
            ctx.clip();
            const sx = cxCard + cardW * sweepProg;
            ctx.fillStyle = _hexToRgba(rar.col, 0.15);
            ctx.beginPath();
            ctx.moveTo(sx - 14, cyCard);
            ctx.lineTo(sx + 10, cyCard);
            ctx.lineTo(sx - 18, cyCard + cardH);
            ctx.lineTo(sx - 42, cyCard + cardH);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
          }
        }
        this._drawCornerBrackets(ctx, cxCard + 4, cyCard + 4, cardW - 8, cardH - 8, 7, isHov || isPr ? '#ffffff' : _hexToRgba(rar.col, 0.72), 1.3);

        // Top rarity accent bar
        ctx.fillStyle = rar.col;
        ctx.beginPath();
        this._drawRoundedRect(ctx, cxCard + 8, cyCard + 6, cardW - 16, 4, 2);
        ctx.fill();

        // Explicit Synergy Combo Pill Badge (top-right inside card)
        if (synUnlock) {
          const badgeW = Math.min(cardW - 16, 68);
          const badgeX = cxCard + (cardW - badgeW) / 2;
          const badgeY = cyCard + 13;
          ctx.fillStyle = 'rgba(18, 22, 42, 0.94)';
          ctx.strokeStyle = synUnlock.color || '#ffd700';
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          this._drawRoundedRect(ctx, badgeX, badgeY, badgeW, 13, 6);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = synUnlock.color || '#ffd700';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.font = `900 7.2px ${UI_FONTS.mono}`;
          ctx.fillText('★ SYNERGY', cxCard + cardW / 2, badgeY + 6.5);
        }

        // Large centered Icon
        const iconTxt = ch.icon || (/shield|hull|heal|hp|leech|armor/i.test(`${ch.title} ${ch.desc}`)
          ? '🛡'
          : /dash|speed|magnet|cd|emp|cooldown|blade/i.test(`${ch.title} ${ch.desc}`)
            ? '⚡'
            : '⚔');
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = accent;
        ctx.font = `900 ${isShortDraft ? 21 : cardW < 115 ? 24 : 28}px ${UI_FONTS.display}`;
        ctx.fillText(iconTxt, cxCard + cardW / 2, cyCard + cardH * 0.28);

        // Bold Power Name
        ctx.fillStyle = '#ffffff';
        this._drawFittedText(ctx, ch.title, cxCard + cardW / 2, cyCard + cardH * 0.49, cardW - 10, {
          weight: 900,
          maxSize: cardW < 110 ? 9.5 : 11.4,
          fontType: 'display',
        });

        // Concrete 1-line description (wrapped cleanly onto up to 2 short lines if needed)
        ctx.fillStyle = '#cbd5e1';
        this._drawFittedText(ctx, ch.desc || '', cxCard + cardW / 2, cyCard + cardH * 0.65, cardW - 10, {
          weight: 600,
          maxSize: cardW < 110 ? 8.2 : 9.4,
          fontType: 'body',
        });

        // Optional Synergy hint with concrete recipe effect
        if (synUnlock) {
          const effMatch = String(synUnlock.label || '').match(/\(([^)]+)\)/);
          const synEff = effMatch ? effMatch[1] : '';
          const synLine = synEff ? `★ ${synUnlock.short}: ${synEff}` : `★ ${synUnlock.short || 'SYNERGY'}`;
          ctx.fillStyle = synUnlock.color || '#ffd700';
          this._drawFittedText(ctx, synLine, cxCard + cardW / 2, cyCard + cardH * 0.77, cardW - 10, {
            weight: 800,
            maxSize: 7.4,
            fontType: 'mono',
          });
        }

        // Bottom Rarity Tag Pill
        const tagW = Math.min(cardW - 16, 76);
        const tagH = isShortDraft ? 15 : 17;
        const tagY = cyCard + cardH - tagH - 7;
        ctx.fillStyle = _hexToRgba(rar.col, 0.18);
        ctx.strokeStyle = _hexToRgba(rar.col, 0.72);
        ctx.lineWidth = 1;
        ctx.beginPath();
        this._drawRoundedRect(ctx, cxCard + (cardW - tagW) / 2, tagY, tagW, tagH, 999);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = rar.col;
        this._drawFittedText(ctx, `[${i + 1}] ${rar.label}`, cxCard + cardW / 2, tagY + tagH / 2 + 0.5, tagW - 6, {
          weight: 800,
          maxSize: 7.4,
          fontType: 'mono',
        });
        ctx.restore();
      }

      // 5) Bottom prompt + prominent Reroll, Review Hold & High-Contrast Countdown
      const barW = Math.min(300, stripW);
      const barY = Math.min(this.height - 8, cardTopBase + cardH + 4);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
      this._drawRoundedRect(ctx, (this.width - barW) / 2, barY, barW, 4.5, 2.5);
      ctx.fill();
      ctx.fillStyle = offer.reviewPaused ? '#42ff9e' : (tProg < 0.3 ? '#ff385c' : UI_PALETTE.amber);
      this._drawRoundedRect(ctx, (this.width - barW) / 2, barY, Math.max(4, barW * tProg), 4.5, 2.5);
      ctx.fill();

      const footBaseY = cardTopBase + cardH + (isShortDraft ? 12 : 16);
      const btnH = isShortDraft ? 20 : 26;
      const secsLeft = Math.ceil(Math.max(0, offer.timer || 0));
      const holdLbl = offer.reviewPaused ? '▶ RESUME' : '⏸ HOLD';
      if (!offer.rerolled && footBaseY + btnH <= this.height - 2) {
        const rrW = isShortDraft ? 108 : 124;
        const hdW = isShortDraft ? 92 : 104;
        const gap = 8;
        const totalRowW = rrW + hdW + gap;
        const rowX0 = Math.floor(this.width / 2 - totalRowW / 2);
        this._drawButton(ctx, 'wave_choice_reroll', rowX0, footBaseY - 1, rrW, btnH, '🎲 REROLL', UI_PALETTE.amber, {
          variant: 'active',
          fontSize: isShortDraft ? 8.8 : 9.8,
          radius: 999,
        });
        this._drawButton(ctx, 'wave_choice_hold', rowX0 + rrW + gap, footBaseY - 1, hdW, btnH, holdLbl, offer.reviewPaused ? UI_PALETTE.emerald : UI_PALETTE.cyan, {
          variant: 'secondary',
          fontSize: isShortDraft ? 8.6 : 9.4,
          radius: 999,
        });
        if (!isShortDraft && footBaseY + btnH + 14 <= this.height - 2) {
          ctx.fillStyle = offer.reviewPaused ? '#86efac' : (secsLeft <= 3 ? '#fda4af' : '#e2e8f0');
          this._drawFittedText(
            ctx,
            offer.reviewPaused ? 'TIMER HELD — READ & PICK A CARD' : `TAP A CARD TO SELECT  •  ${secsLeft}s REMAINING`,
            this.width / 2,
            footBaseY + btnH + 9,
            stripW,
            { weight: 800, maxSize: 9.6, fontType: 'mono' }
          );
        }
      } else if (footBaseY + btnH <= this.height - 2) {
        const hdW = 104;
        this._drawButton(ctx, 'wave_choice_hold', Math.floor(this.width / 2 - hdW - 6), footBaseY - 1, hdW, btnH, holdLbl, offer.reviewPaused ? UI_PALETTE.emerald : UI_PALETTE.cyan, {
          variant: 'secondary',
          fontSize: 8.8,
          radius: 999,
        });
        ctx.fillStyle = offer.reviewPaused ? '#86efac' : (secsLeft <= 3 ? '#fda4af' : '#e2e8f0');
        ctx.textAlign = 'left';
        this._drawFittedText(
          ctx,
          offer.reviewPaused ? 'PAUSED • PICK CARD' : `SELECT CARD (${secsLeft}s)`,
          Math.floor(this.width / 2 + 4),
          footBaseY + btnH / 2,
          stripW * 0.48,
          { weight: 800, maxSize: 9.8, fontType: 'display' }
        );
      } else {
        ctx.fillStyle = offer.reviewPaused ? '#86efac' : '#e2e8f0';
        this._drawFittedText(
          ctx,
          offer.reviewPaused ? 'PAUSED — PICK CARD' : `TAP CARD (${secsLeft}s)`,
          this.width / 2,
          Math.min(this.height - 10, footBaseY + 4),
          stripW,
          { weight: 800, maxSize: 9.4, fontType: 'display' }
        );
      }
      ctx.restore();
    }

    // Bottom-Center Minimal Floating Glass Weapon Pill (desktop fallback when DOM footer dock is inactive)
    if (game.state === 'PLAYING' && !game.waveChoiceOffer && !game._touchFooterActive) {
      ctx.save();
      const isTouchEnv = this._isTouchPlatform();
      const touchReserve = isMobile ? (this.width < 380 ? 224 : 246) : (this.width < 760 ? 290 : 340);
      const plateW = Math.max(88, Math.min(240, this.width - touchReserve));
      const plateH = compactHud ? (isMobile ? 19 : 22) : (isMobile ? 22 : 26);
      const bottomLift = compactHud ? (isMobile ? 8 : 11) : (isMobile ? (this.width < 380 ? 10 : 14) : 16);
      const px = (this.width - plateW) / 2;
      const py = this.height - plateH - bottomLift;
      const isSwitcher = !game.boss;
      const isHovered = isSwitcher && this.hoveredButtonId === 'bottom_weapon_switch';
      const isPressed = isSwitcher && this.isButtonPressed('bottom_weapon_switch');
      const wModeKey = player.laserTimer > 0 ? 'laser' : (player.weaponMode || 'bullet');
      const wAccentMap = {
        bullet: '#ffbe4d',
        laser: '#00ffe5',
        shotgun: '#ff8822',
        seeker: '#c084fc',
      };
      const weaponAccent = game.boss ? '#ff5277' : (wAccentMap[wModeKey] || '#38f2ff');
      const heatRatio = Math.max(0, Math.min(1, (player.weaponHeat || 0) / 100));
      const hotGlow = player.isOverheated || heatRatio > 0.7;

      if (isSwitcher && game.state === 'PLAYING') {
        this.buttons.push({ id: 'bottom_weapon_switch', x: px, y: py, w: plateW, h: plateH });
      }

      const flashFrac = (game.weaponSwitchFlashTimer || 0) > 0
        ? Math.min(1, game.weaponSwitchFlashTimer / 0.36)
        : 0;
      if (isPressed || flashFrac > 0) {
        const sc = isPressed ? 0.96 : 1 + flashFrac * 0.055;
        ctx.translate(px + plateW / 2, py + plateH / 2);
        ctx.scale(sc, sc);
        ctx.translate(-(px + plateW / 2), -(py + plateH / 2));
      }

      ctx.fillStyle = hotGlow
        ? 'rgba(52, 14, 24, 0.85)'
        : flashFrac > 0
          ? _hexToRgba(weaponAccent, 0.32 * flashFrac)
          : isHovered || isPressed
            ? 'rgba(14, 46, 78, 0.9)'
            : 'rgba(6, 13, 28, 0.74)';
      ctx.strokeStyle = isHovered || isPressed || flashFrac > 0.3 ? '#ffffff' : hotGlow ? '#f59e0b' : `${weaponAccent}99`;
      ctx.lineWidth = isHovered || isPressed || flashFrac > 0 ? 1.7 : 1.15;
      ctx.beginPath();
      this._drawRoundedRect(ctx, px, py, plateW, plateH, 999);
      ctx.fill();
      ctx.stroke();

      // Custom mini weapon silhouette icon on left edge
      ctx.save();
      const ix = px + 13;
      const iy = py + plateH / 2 - 0.5;
      ctx.strokeStyle = weaponAccent;
      ctx.fillStyle = weaponAccent;
      ctx.lineWidth = 1.5;
      if (game.boss) {
        ctx.beginPath();
        ctx.arc(ix, iy, 3.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (wModeKey === 'laser') {
        ctx.beginPath();
        ctx.moveTo(ix + 1, iy - 5);
        ctx.lineTo(ix - 3, iy);
        ctx.lineTo(ix + 1, iy);
        ctx.lineTo(ix - 1, iy + 5);
        ctx.lineTo(ix + 3.5, iy - 0.5);
        ctx.lineTo(ix, iy - 0.5);
        ctx.closePath();
        ctx.fill();
      } else if (wModeKey === 'shotgun') {
        ctx.beginPath();
        ctx.moveTo(ix, iy + 4);
        ctx.lineTo(ix - 4, iy - 4);
        ctx.moveTo(ix, iy + 4);
        ctx.lineTo(ix, iy - 4.5);
        ctx.moveTo(ix, iy + 4);
        ctx.lineTo(ix + 4, iy - 4);
        ctx.stroke();
      } else if (wModeKey === 'seeker') {
        ctx.beginPath();
        ctx.moveTo(ix, iy - 4.5);
        ctx.lineTo(ix + 4.2, iy);
        ctx.lineTo(ix, iy + 4.5);
        ctx.lineTo(ix - 4.2, iy);
        ctx.closePath();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(ix, iy, 1.3, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.moveTo(ix, iy - 5);
        ctx.lineTo(ix + 2.5, iy + 1);
        ctx.lineTo(ix + 2.5, iy + 4.5);
        ctx.lineTo(ix - 2.5, iy + 4.5);
        ctx.lineTo(ix - 2.5, iy + 1);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      const weaponOrder = ['bullet', 'laser', 'shotgun', 'seeker'];
      const curIdxW = Math.max(0, weaponOrder.indexOf(player.weaponMode || 'bullet'));
      const prevWKey = weaponOrder[(curIdxW - 1 + weaponOrder.length) % weaponOrder.length];
      const nextWKey = weaponOrder[(curIdxW + 1) % weaponOrder.length];
      const shortNames = { bullet: 'BLT', laser: 'LSR', shotgun: 'SHT', seeker: 'SKR' };
      const weaponTag = (player.weaponMode || 'bullet').toUpperCase();
      const plateLabel = plateW >= 158 && !game.boss
        ? `${shortNames[prevWKey]} ◀ ${weaponTag}${isTouchEnv || isMobile ? '' : ' [Q]'} ▶ ${shortNames[nextWKey]}`
        : isTouchEnv || isMobile
          ? `◀ ${weaponTag} ▶`
          : `◀ ${weaponTag} [Q] ▶`;

      if (plateW >= 158 && !game.boss) {
        // Prev/Next weapon accent indicator dots on flanking edges
        ctx.fillStyle = wAccentMap[prevWKey] || '#94a3b8';
        ctx.beginPath();
        ctx.arc(px + 25, py + plateH / 2, 2.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = wAccentMap[nextWKey] || '#94a3b8';
        ctx.beginPath();
        ctx.arc(px + plateW - 12, py + plateH / 2, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = isHovered || isPressed || flashFrac > 0.4 ? '#ffffff' : weaponAccent;
      this._drawFittedText(ctx, plateLabel, this.width / 2 + 4, py + plateH / 2 - 0.5, plateW - (plateW >= 158 && !game.boss ? 46 : 30), {
        weight: 800,
        maxSize: plateW < 110 ? 8.5 : isMobile ? 9.5 : 10.5,
      });

      if (heatRatio > 0.03) {
        const trackW = plateW - 24;
        const hw = Math.max(4, trackW * heatRatio);
        const heatCol = player.isOverheated ? '#ff385c' : heatRatio > 0.7 ? '#f59e0b' : '#38bdf8';
        ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
        ctx.beginPath();
        this._drawRoundedRect(ctx, px + 12, py + plateH - 4.2, trackW, 2.6, 1.3);
        ctx.fill();
        ctx.fillStyle = heatCol;
        ctx.beginPath();
        this._drawRoundedRect(ctx, px + 12, py + plateH - 4.2, hw, 2.6, 1.3);
        ctx.fill();
        if (player.isOverheated || heatRatio >= 0.85) {
          const ovPulse = 0.45 + 0.55 * Math.sin(nowMs * 0.016);
          ctx.strokeStyle = `rgba(255, 56, 92, ${(0.78 * ovPulse).toFixed(2)})`;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          this._drawRoundedRect(ctx, px - 1.5, py - 1.5, plateW + 3, plateH + 3, 999);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // Campaign Major Boss Milestone Victory Screen (Levels 10, 20, 30, 40, 50)
    if (game.sectorClearModal && game.state === 'PLAYING') {
      const m = game.sectorClearModal;
      const panelW = Math.min(440, this.width - 28);
      const hasNextLog = Boolean(m.nextTransmission) && (this.height - 72) >= 260;
      const panelH = Math.min(hasNextLog ? 314 : 286, this.height - 72);
      const px = Math.floor(this.width / 2 - panelW / 2);
      const py = Math.floor(this.height / 2 - panelH / 2);
      const cxM = this.width / 2;

      ctx.save();
      ctx.fillStyle = 'rgba(4, 8, 20, 0.72)';
      ctx.fillRect(0, 0, this.width, this.height);
      const tSec = (typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.001;
      const ringPulseR = Math.max(panelW, panelH) * (0.48 + 0.08 * Math.sin(tSec * 2.4));
      ctx.strokeStyle = 'rgba(56, 242, 255, 0.24)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(cxM, this.height / 2, ringPulseR, 0, Math.PI * 2);
      ctx.stroke();
      this._drawGlassPanel(ctx, px, py, panelW, panelH, UI_PALETTE.amber);
      this._drawCornerBrackets(ctx, px + 8, py + 8, panelW - 16, panelH - 16, 12, UI_PALETTE.amber, 1.6);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // Golden Winged Crest + MISSION COMPLETE Ribbon + 3 Stars
      ctx.fillStyle = 'rgba(245, 158, 11, 0.24)';
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.4;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(cxM + side * 44, py + 24);
        ctx.lineTo(cxM + side * 124, py + 12);
        ctx.lineTo(cxM + side * 106, py + 32);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.fillStyle = UI_PALETTE.amber;
      this._drawFittedText(ctx, `🏆 SECTOR ${m.sector} MISSION COMPLETE`, cxM, py + 28, panelW - 84, {
        weight: 900,
        maxSize: isMobile ? 16.5 : 20,
        fontType: 'display',
      });
      const starsCount = Math.max(1, Math.min(3, m.stars || 3));
      const starLine = `${'★ '.repeat(starsCount)}${'☆ '.repeat(3 - starsCount)}`.trim();
      ctx.fillStyle = '#ffd700';
      ctx.font = `900 14px ${UI_FONTS.display}`;
      ctx.fillText(starLine, cxM, py + 48);

      // Left Telemetry Table + Right Glowing Golden Laurel Grade Medallion
      const tSecVal = Math.max(0, Math.round(m.elapsedSec || 0));
      const tFmt = `${Math.floor(tSecVal / 60)}:${String(tSecVal % 60).padStart(2, '0')}`;
      const rowsLeftX = px + 18;
      const rowsLeftW = Math.floor(panelW * 0.56);
      const medCx = px + panelW - Math.floor(panelW * 0.22);
      const medCy = py + 110;
      const rowData = [
        { k: 'LEVEL', v: String(m.level || 10), col: UI_PALETTE.textMain },
        { k: 'SCORE', v: Number(m.score || 0).toLocaleString('en-IN'), col: UI_PALETTE.cyanBright },
        { k: 'TIME', v: tFmt, col: UI_PALETTE.textSub },
        { k: 'BONUS', v: `+⬡${m.rewardCredits || 0}`, col: UI_PALETTE.amber },
      ];
      for (let r = 0; r < rowData.length; r++) {
        const ry = py + 72 + r * 20;
        ctx.fillStyle = rowData[r].k === 'SCORE' ? 'rgba(20, 66, 92, 0.90)' : 'rgba(10, 22, 46, 0.72)';
        ctx.beginPath();
        this._drawRoundedRect(ctx, rowsLeftX, ry - 8, rowsLeftW, 17, 5);
        ctx.fill();
        ctx.textAlign = 'left';
        ctx.font = `700 8.5px ${UI_FONTS.mono}`;
        ctx.fillStyle = UI_PALETTE.textMuted;
        ctx.fillText(rowData[r].k, rowsLeftX + 8, ry + 0.5);
        ctx.textAlign = 'right';
        ctx.fillStyle = rowData[r].col;
        ctx.font = `${rowData[r].k === 'SCORE' ? '900 11' : '700 8.5'}px ${UI_FONTS.mono}`;
        ctx.fillText(rowData[r].v, rowsLeftX + rowsLeftW - 8, ry + 0.5);
      }

      // Heraldic Winged Rank Shield Medallion on Right Side
      this._drawRankShield(ctx, medCx, medCy - 2, 28, m.grade || 'S');

      ctx.textAlign = 'center';
      ctx.fillStyle = UI_PALETTE.emerald;
      this._drawFittedText(ctx, `★ UNLOCKED: ${m.unlockText}`, cxM, py + 158, panelW - 28, {
        weight: 800,
        maxSize: 10.6,
        fontType: 'display',
      });

      if (hasNextLog) {
        ctx.fillStyle = '#7dd3fc';
        this._drawFittedText(
          ctx,
          `📡 NEXT (${(m.nextSectorName || '').toUpperCase()}): ${m.nextTransmission}`,
          cxM,
          py + 184,
          panelW - 30,
          { weight: 600, maxSize: 9.4, fontType: 'body' }
        );
      }

      const btnY = py + panelH - 48;
      this._drawFleetFooterBar(
        ctx,
        [
          { id: 'sector_next', label: 'NEXT SECTOR ▶', color: UI_PALETTE.cyan, variant: 'solid_cyan' },
          { id: 'sector_hangar', label: 'VISIT HANGAR', color: UI_PALETTE.amber, variant: 'gold' },
        ],
        cxM,
        btnY,
        panelW - 28,
        34
      );
      ctx.restore();
    }

    ctx.restore();
  }

  /**
   * Renders the persistent Top-Zone Combo / Multiplier Meter (Section 5 & 7 specs):
   * COMBO label -> spring-scaled tier multiplier -> rounded thin timer bar.
   */
  _drawComboMeter(ctx, game, cx, topY, meterW, isMobile, nowMs) {
    const combo = Math.max(1, game.combo || 1);
    const maxT = Math.max(0.5, game.comboMaxTime || 4.0);
    const timer = Math.max(0, game.comboTimer || 0);
    if (combo <= 1 || timer <= 0) return;

    const fadeAlpha = timer < 0.6 ? Math.max(0.05, timer / 0.6) : 1.0;
    const popFrac = Math.max(0, Math.min(1, (game.comboPopScaleTimer || 0) / 0.24));
    const springBoost = popFrac > 0 ? 1 + 0.16 * Math.sin(popFrac * Math.PI) : 1.0;
    const tierPulseFrac = Math.max(0, Math.min(1, (game.comboTierPulseTimer || 0) / 0.5));

    // Exact 4 PDF Tiers: x1-x2 Cyan, x3-x4 Gold, x5-x7 Hot Pink, x8+ White + Pink Edge
    let numCol = '#38f2ff';
    let barCol = '#38f2ff';
    let glowBlur = 0;
    let pinkEdge = false;
    if (combo >= 8) {
      numCol = '#ffffff';
      barCol = '#ff6bff';
      glowBlur = 14 + 6 * Math.sin(nowMs * 0.012);
      pinkEdge = true;
    } else if (combo >= 5) {
      numCol = '#ff3df2';
      barCol = '#ff3df2';
      glowBlur = 10 + 5 * Math.sin(nowMs * 0.01);
    } else if (combo >= 3) {
      numCol = '#ffd700';
      barCol = '#ffd700';
      glowBlur = tierPulseFrac > 0 ? 10 * tierPulseFrac : 4;
    }

    const barW = Math.max(84, Math.min(130, meterW));
    const barH = 3.6;
    const barX = Math.round(cx - barW / 2);

    ctx.save();
    ctx.globalAlpha = fadeAlpha;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Subtle dark backing capsule so numbers pop cleanly against bright particles/stars
    ctx.fillStyle = 'rgba(5, 11, 24, 0.56)';
    ctx.beginPath();
    this._drawRoundedRect(ctx, barX - 6, topY - 2, barW + 12, isMobile ? 35 : 39, 9);
    ctx.fill();

    // 1) Uppercase COMBO label (10-12px, 70% opacity)
    ctx.save();
    ctx.globalAlpha = fadeAlpha * 0.72;
    ctx.fillStyle = '#e2e8f0';
    ctx.font = `800 ${isMobile ? 9.5 : 11}px ${UI_FONTS.display}`;
    ctx.fillText('C O M B O', cx, topY + (isMobile ? 4.5 : 5));
    ctx.restore();

    // 2) Large Tier-Colored Multiplier Number (spring overshoot on kill / multiplier up)
    const numY = topY + (isMobile ? 18 : 20);
    const numSize = (isMobile ? 19.5 : 23.5) * (1 + (tierPulseFrac * 0.08));
    ctx.save();
    ctx.translate(cx, numY);
    ctx.scale(springBoost, springBoost);
    if (glowBlur > 0) {
      this._applyGlow(ctx, pinkEdge ? '#ff3df2' : numCol, glowBlur);
    }
    ctx.font = `900 ${numSize.toFixed(1)}px ${UI_FONTS.display}`;
    if (pinkEdge && typeof ctx.strokeText === 'function') {
      ctx.strokeStyle = '#ff3df2';
      ctx.lineWidth = 2.6;
      ctx.strokeText(`x${combo}`, 0, 0);
    }
    ctx.fillStyle = numCol;
    ctx.fillText(`x${combo}`, 0, 0);
    ctx.restore();

    // 3) Progress Timer Bar (4.6px tall, rounded caps, tier color + expiring pulse)
    const barY = topY + (isMobile ? 28.5 : 32);
    const barHReal = 4.6;
    const fillRatio = Math.max(0.04, Math.min(1, timer / maxT));
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.beginPath();
    this._drawRoundedRect(ctx, barX, barY, barW, barHReal, 2.3);
    ctx.fill();

    const expiringSoon = timer < 1.0 && Math.floor(nowMs * 0.014) % 2 === 0;
    ctx.fillStyle = expiringSoon ? '#ff9f1c' : barCol;
    ctx.beginPath();
    this._drawRoundedRect(ctx, barX, barY, Math.max(4, barW * fillRatio), barHReal, 2.3);
    ctx.fill();
    ctx.restore();
  }

  /**
   * Renders a compact 3-step horizontal Wave Roadmap bar (NOW/NEXT -> UPCOMING).
   */
  _drawWaveRoadmapStrip(ctx, roadmap, cx, centerY, maxW = 360) {
    if (!Array.isArray(roadmap) || roadmap.length === 0) return;
    const totalW = Math.min(maxW, this.width - 24);
    const arrowW = 14;
    const chipW = Math.max(66, Math.floor((totalW - arrowW * (roadmap.length - 1)) / roadmap.length));
    const chipH = 20;
    const stripW = chipW * roadmap.length + arrowW * (roadmap.length - 1);
    const startX = Math.round(cx - stripW / 2);

    ctx.save();
    ctx.textBaseline = 'middle';
    for (let i = 0; i < roadmap.length; i++) {
      const node = roadmap[i];
      const rx = startX + i * (chipW + arrowW);
      const ry = Math.round(centerY - chipH / 2);
      const col = node.accent || '#38f2ff';
      ctx.fillStyle = i === 0 ? _hexToRgba(col, 0.24) : 'rgba(8, 17, 36, 0.90)';
      ctx.strokeStyle = i === 0 ? col : _hexToRgba(col, 0.65);
      ctx.lineWidth = i === 0 ? 1.55 : 1.15;
      if (i === 0) this._applyGlow(ctx, _hexToRgba(col, 0.35), 7);
      this._drawChamferRect(ctx, rx, ry, chipW, chipH, 5);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.fillStyle = i === 0 ? '#ffffff' : col;
      this._drawFittedText(ctx, `W${node.wave} ${node.tag}`, rx + chipW / 2, centerY + 0.5, chipW - 8, {
        weight: 800,
        maxSize: chipW < 92 ? 7.6 : 8.6,
        fontType: 'mono',
      });

      if (i < roadmap.length - 1) {
        const nextCol = roadmap[i + 1]?.accent || '#94a3b8';
        ctx.fillStyle = _hexToRgba(nextCol, 0.85);
        ctx.font = `900 9.5px ${UI_FONTS.mono}`;
        ctx.fillText('→', rx + chipW + arrowW / 2, centerY + 0.5);
      }
    }
    ctx.restore();
  }

  /**
   * Draws a clean stylized pointing-hand icon centered near the index fingertip (0, 0).
   */
  _drawHandGestureIcon(ctx, x, y, scale = 1, tiltRad = -0.18) {
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.translate(x, y);
    ctx.rotate(tiltRad);
    ctx.scale(scale, scale);

    // Stylized gloved hand with pointing index finger (tip at 0, 0)
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(3.5, 1, 3.8, 6);
    ctx.lineTo(4.2, 13);
    // Tucked middle / ring / pinky knuckles
    ctx.quadraticCurveTo(8, 11.5, 9.5, 14.5);
    ctx.quadraticCurveTo(13, 13, 14.5, 16);
    ctx.quadraticCurveTo(17.5, 15, 18.5, 18.5);
    ctx.lineTo(17.8, 25.5);
    ctx.quadraticCurveTo(16.5, 31, 10, 32);
    ctx.lineTo(1, 32);
    ctx.quadraticCurveTo(-5, 31.5, -7.5, 25);
    ctx.lineTo(-10.5, 19.5);
    ctx.quadraticCurveTo(-12.5, 16, -9.5, 14.5);
    ctx.quadraticCurveTo(-7, 13.5, -4, 17);
    ctx.lineTo(-3.8, 6);
    ctx.quadraticCurveTo(-3.5, 1, 0, 0);
    ctx.closePath();

    ctx.fillStyle = 'rgba(240, 249, 255, 0.96)';
    ctx.fill();
    ctx.strokeStyle = '#38f2ff';
    ctx.lineWidth = 1.9;
    ctx.stroke();

    // Wrist cuff accent
    ctx.fillStyle = '#0891b2';
    ctx.beginPath();
    this._drawRoundedRect(ctx, -1, 29.5, 13, 4.2, 2);
    ctx.fill();
    ctx.restore();
  }

  /**
   * Renders an animated dual-input onboarding guide at run start showing players
   * can steer either by dragging anywhere with their hand or using the joystick.
   */
  _renderMoveGestureHint(ctx, game, isMobile, player) {
    if (game.input?.lastInputType === 'keyboard') return;
    const timer = Math.max(0, game.moveGestureHintTimer || 0);
    const maxT = Math.max(1, game.moveGestureMaxTimer || 6.5);
    const elapsed = Math.max(0, maxT - timer);
    const fadeIn = Math.min(1, Math.max(0.45, elapsed / 0.22));
    const fadeOut = Math.min(1, timer / 0.75);
    const alpha = Math.max(0, Math.min(1, fadeIn * fadeOut));
    if (alpha <= 0.02) return;

    const isTouchEnv = isMobile || this._isTouchPlatform();
    const isShortLandscape = this.width > this.height && this.height < 540;
    const nowSec = (typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.001;
    const wavePhase = nowSec * 2.9;
    const swayX = Math.sin(wavePhase);
    const swayY = Math.sin(wavePhase * 2) * 0.35;

    ctx.save();
    ctx.globalAlpha = alpha;

    // Single non-blocking Drag-To-Steer animated hint near player ship + 1-tap SKIP pill (no triple-stacked banners)
    const hdrBottom = Math.max(76, (game._domHeaderHeight || 68) + 8);
    const hideW = isMobile ? 74 : 84;
    const hideH = 22;
    const anchorX = player
      ? (isShortLandscape
        ? Math.min(this.width - 84, Math.max(84, player.x + 92))
        : Math.max(58, Math.min(this.width - 58, player.x)))
      : Math.floor(this.width * 0.5);
    const anchorY = player
      ? (isShortLandscape
        ? Math.max(hdrBottom + 22, Math.min(this.height - 96, player.y - 6))
        : Math.min(this.height - (isTouchEnv ? 168 : 96), Math.max(hdrBottom + 28, player.y + 32)))
      : Math.floor(this.height * 0.62);
    const dragSpan = isMobile ? 36 : 44;
    const tipX = anchorX + swayX * dragSpan;
    const tipY = anchorY + swayY * 9;

    ctx.save();
    ctx.strokeStyle = 'rgba(56, 242, 255, 0.55)';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(anchorX - dragSpan, anchorY);
    ctx.quadraticCurveTo(anchorX, anchorY - 12, anchorX + dragSpan, anchorY);
    ctx.stroke();
    ctx.setLineDash([]);

    const rippleCycle = (nowSec * 1.4) % 1;
    const rippleR = 7 + rippleCycle * 15;
    ctx.strokeStyle = `rgba(56, 242, 255, ${(0.88 * (1 - rippleCycle)).toFixed(2)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(tipX, tipY, rippleR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = 'rgba(56, 242, 255, 0.95)';
    ctx.beginPath();
    ctx.arc(tipX, tipY, 4.2, 0, Math.PI * 2);
    ctx.fill();

    this._drawHandGestureIcon(ctx, tipX, tipY + 2, isMobile ? 0.95 : 1.04, swayX * 0.12 - 0.14);

    // Single concise pill + docked SKIP button
    const pillW = 104;
    const pillX = anchorX - pillW * 0.5;
    const pillY = anchorY + 37;
    ctx.fillStyle = 'rgba(7, 15, 34, 0.92)';
    ctx.strokeStyle = 'rgba(56, 242, 255, 0.65)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    this._drawRoundedRect(ctx, pillX, pillY, pillW, 18, 9);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#e0f2fe';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 8.5px ${UI_FONTS.mono}`;
    ctx.fillText('DRAG TO STEER', anchorX, pillY + 9);
    ctx.restore();

    this._drawButton(ctx, 'dismiss_move_gesture', Math.min(this.width - hideW - 10, Math.max(10, pillX + pillW + 6)), pillY - 2, hideW, hideH, 'SKIP ✕', '#94a3b8', {
      variant: 'secondary',
      fontSize: 8.5,
      radius: 9,
      hitPad: 14,
    });

    ctx.restore();
  }

  _drawHexagonPath(ctx, cx, cy, r, rot = -Math.PI * 0.5) {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = rot + (i * Math.PI) / 3;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  _drawTitleDiorama(ctx, game) {
    const w = this.width;
    const h = this.height;
    const perfMode = Boolean(this.performanceMode);
    const cacheKey = `${w}x${h}|${perfMode ? 1 : 0}`;

    // Render cached offscreen diorama whenever available in browser DOM (zero per-frame planet/station rebuild)
    if (typeof document !== 'undefined' && typeof document.createElement === 'function' && typeof ctx.drawImage === 'function') {
      if (!this._titleDioramaCache || this._titleDioramaKey !== cacheKey) {
        try {
          const off = this._titleDioramaCache || document.createElement('canvas');
          off.width = w;
          off.height = h;
          const octx = off.getContext?.('2d');
          if (octx) {
            this._paintTitleDiorama(octx, w, h, perfMode);
            this._titleDioramaCache = off;
            this._titleDioramaKey = cacheKey;
          }
        } catch {
          this._titleDioramaCache = null;
        }
      }
      if (this._titleDioramaCache) {
        ctx.drawImage(this._titleDioramaCache, 0, 0, w, h);
        this._drawTitleAmbientFlyby(ctx, w, h, perfMode);
        return;
      }
    }
    this._paintTitleDiorama(ctx, w, h, perfMode);
    this._drawTitleAmbientFlyby(ctx, w, h, perfMode);
  }

  _drawTitleAmbientFlyby(ctx, w, h, perfMode) {
    if (perfMode || Storage.getReducedMotion?.()) return;
    const nowSec = (typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.001;
    ctx.save();
    // Subtle drifting starfield parallax motes (reduced density for clean card legibility)
    ctx.fillStyle = 'rgba(186, 230, 253, 0.42)';
    for (let s = 0; s < 6; s++) {
      const sp = 14 + (s % 4) * 9;
      const sx = ((s * 97.3 + nowSec * sp) % (w + 20)) - 10;
      const sy = ((s * 67.1) % Math.max(40, h * 0.88));
      const sz = s % 3 === 0 ? 1.8 : 1.2;
      ctx.globalAlpha = 0.16 + 0.22 * Math.sin(nowSec * 1.8 + s);
      ctx.fillRect(Math.round(sx), Math.round(sy), sz, sz);
    }
    // Gentle distant interceptor fly-by across upper nebula
    const flyFrac = (nowSec * 0.045) % 1;
    const fx = -40 + flyFrac * (w + 120);
    const fy = h * 0.16 + Math.sin(flyFrac * Math.PI * 2) * 14;
    ctx.globalAlpha = 0.42;
    ctx.translate(fx, fy);
    ctx.rotate(0.12);
    ctx.fillStyle = 'rgba(56, 242, 255, 0.45)';
    ctx.fillRect(-20, -1, 14, 2);
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(10, 0);
    ctx.lineTo(-4, -6);
    ctx.lineTo(-7, 0);
    ctx.lineTo(-4, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  _paintTitleDiorama(ctx, w, h, perfMode) {
    ctx.save();
    // 1. Deep space wash + diagonal violet-cyan galactic nebula rift behind stage
    if (typeof ctx.createRadialGradient === 'function') {
      const bg = ctx.createRadialGradient(w * 0.68, h * 0.44, 12, w * 0.62, h * 0.48, Math.max(w, h) * 0.85);
      bg.addColorStop(0, 'rgba(68, 36, 148, 0.34)');
      bg.addColorStop(0.42, 'rgba(18, 42, 108, 0.32)');
      bg.addColorStop(1, 'rgba(2, 6, 18, 0.56)');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
    } else {
      ctx.fillStyle = 'rgba(4, 10, 26, 0.48)';
      ctx.fillRect(0, 0, w, h);
    }

    if (!perfMode && typeof ctx.createLinearGradient === 'function') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.translate(w * 0.62, h * 0.52);
      ctx.rotate(-0.56);
      const neb = ctx.createLinearGradient(-w * 0.45, -h * 0.16, w * 0.45, h * 0.16);
      neb.addColorStop(0, 'rgba(14, 165, 233, 0)');
      neb.addColorStop(0.32, 'rgba(99, 102, 241, 0.18)');
      neb.addColorStop(0.55, 'rgba(168, 85, 247, 0.24)');
      neb.addColorStop(0.78, 'rgba(56, 189, 248, 0.15)');
      neb.addColorStop(1, 'rgba(14, 165, 233, 0)');
      ctx.fillStyle = neb;
      ctx.fillRect(-w * 0.55, -h * 0.22, w * 1.1, h * 0.44);
      ctx.restore();
    }

    // 2. Luminous Blue Exoplanet Horizon (centered lower edge on portrait, bottom-left on wide desktop)
    const isPortraitView = h > w;
    const planetR = Math.max(w * 0.48, h * 0.44);
    const planetX = isPortraitView ? w * 0.50 : w * 0.22;
    const planetY = h + planetR * (isPortraitView ? 0.72 : 0.64);
    ctx.save();
    ctx.beginPath();
    ctx.arc(planetX, planetY, planetR, 0, Math.PI * 2);
    if (typeof ctx.createRadialGradient === 'function') {
      const pg = ctx.createRadialGradient(planetX, planetY - planetR * 0.78, planetR * 0.12, planetX, planetY, planetR);
      pg.addColorStop(0, 'rgba(125, 211, 252, 0.68)');
      pg.addColorStop(0.32, 'rgba(29, 78, 168, 0.88)');
      pg.addColorStop(0.75, 'rgba(8, 26, 66, 0.95)');
      pg.addColorStop(1, 'rgba(3, 10, 28, 0.99)');
      ctx.fillStyle = pg;
    } else {
      ctx.fillStyle = 'rgba(10, 34, 82, 0.9)';
    }
    ctx.fill();
    ctx.strokeStyle = 'rgba(125, 249, 255, 0.62)';
    ctx.lineWidth = 3.0;
    ctx.stroke();

    // Subtle atmospheric cloud swirls inside planet horizon
    ctx.clip();
    ctx.strokeStyle = 'rgba(224, 247, 255, 0.18)';
    ctx.lineWidth = 4.5;
    for (let ci = 0; ci < 3; ci++) {
      ctx.beginPath();
      ctx.arc(planetX + (ci - 1) * 32, planetY + 18 + ci * 20, planetR * (0.94 - ci * 0.08), -Math.PI * 0.76, -Math.PI * 0.20);
      ctx.stroke();
    }
    ctx.restore();

    // 3. Cratered Violet Moon upper-right
    const moonR = Math.max(24, Math.min(w, h) * 0.105);
    const moonX = w * 0.72;
    const moonY = h * 0.25;
    ctx.save();
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonR, 0, Math.PI * 2);
    if (typeof ctx.createRadialGradient === 'function') {
      const mg = ctx.createRadialGradient(moonX - moonR * 0.36, moonY - moonR * 0.36, moonR * 0.08, moonX, moonY, moonR);
      mg.addColorStop(0, 'rgba(196, 181, 253, 0.58)');
      mg.addColorStop(0.45, 'rgba(67, 56, 118, 0.85)');
      mg.addColorStop(1, 'rgba(12, 16, 36, 0.96)');
      ctx.fillStyle = mg;
    } else {
      ctx.fillStyle = 'rgba(42, 36, 86, 0.9)';
    }
    ctx.fill();
    ctx.strokeStyle = 'rgba(167, 139, 250, 0.36)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.clip();
    const craters = [
      [-0.28, -0.18, 0.19],
      [0.14, 0.12, 0.24],
      [-0.08, 0.34, 0.13],
      [0.34, -0.22, 0.11],
    ];
    for (const [cxOff, cyOff, crFrac] of craters) {
      ctx.fillStyle = 'rgba(8, 12, 28, 0.42)';
      ctx.beginPath();
      ctx.arc(moonX + cxOff * moonR, moonY + cyOff * moonR, crFrac * moonR, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 4. Orbital Ring Space Station upper-right (Desktop & Landscape)
    if (w >= 540) {
      const stX = w * 0.89;
      const stY = h * 0.36;
      const stS = Math.max(0.55, Math.min(1.15, w / 1180));
      ctx.save();
      ctx.translate(stX, stY);
      ctx.scale(stS, stS);
      ctx.globalAlpha = 0.88;

      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-4, -56);
      ctx.lineTo(4, -56);
      ctx.lineTo(14, 18);
      ctx.lineTo(8, 44);
      ctx.lineTo(-8, 44);
      ctx.lineTo(-14, 18);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      if (typeof ctx.ellipse === 'function') {
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.45)';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.ellipse(0, 0, 74, 19, 0.08, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.ellipse(0, 0, 74, 19, 0.08, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = '#67e8f9';
      for (let wi = -3; wi <= 3; wi++) {
        if (wi === 0) continue;
        ctx.fillRect(wi * 16 - 2, -2 + wi * 1.1, 3, 2);
      }
      ctx.beginPath();
      ctx.arc(0, -58, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 5. Rim-lit sculpted asteroids + diagonal squadron wingmen flying toward upper crest
    if (!perfMode) {
      const rocks = [
        { x: w * 0.90, y: h * 0.80, r: Math.max(16, Math.min(w, h) * 0.048), rot: 0.4 },
        { x: w * 0.12, y: h * 0.78, r: Math.max(13, Math.min(w, h) * 0.036), rot: 2.6 },
        { x: w * 0.82, y: h * 0.92, r: Math.max(12, Math.min(w, h) * 0.032), rot: 1.2 },
        { x: w * 0.95, y: h * 0.93, r: Math.max(9, Math.min(w, h) * 0.024), rot: 2.1 },
      ];
      for (const rk of rocks) {
        ctx.save();
        ctx.translate(rk.x, rk.y);
        ctx.rotate(rk.rot);
        ctx.beginPath();
        const verts = [
          [-0.95, -0.25], [-0.45, -0.88], [0.38, -0.82],
          [0.92, -0.18], [0.68, 0.72], [-0.15, 0.92], [-0.82, 0.52],
        ];
        verts.forEach(([vx, vy], vi) => {
          if (vi === 0) ctx.moveTo(vx * rk.r, vy * rk.r);
          else ctx.lineTo(vx * rk.r, vy * rk.r);
        });
        ctx.closePath();
        ctx.fillStyle = '#18243b';
        ctx.fill();
        ctx.strokeStyle = 'rgba(147, 197, 253, 0.52)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.restore();
      }

      // Flanking escort wingman fighters soaring behind Title crest
      const escorts = [
        { x: w * 0.24, y: h * 0.18, s: Math.max(0.45, Math.min(0.85, w / 520)), a: -0.45 },
        { x: w * 0.40, y: h * 0.11, s: Math.max(0.32, Math.min(0.62, w / 680)), a: -0.40 },
      ];
      for (const es of escorts) {
        ctx.save();
        ctx.translate(es.x, es.y);
        ctx.rotate(es.a);
        ctx.scale(es.s, es.s);
        ctx.globalAlpha = 0.76;
        // Engine cyan wake trails
        ctx.fillStyle = 'rgba(56, 232, 255, 0.58)';
        ctx.fillRect(-18, -3, 10, 2);
        ctx.fillRect(-18, 1, 10, 2);
        // Sculpted fighter wing silhouette
        ctx.fillStyle = '#334155';
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(16, 0);
        ctx.lineTo(-4, -12);
        ctx.lineTo(-10, -5);
        ctx.lineTo(-10, 5);
        ctx.lineTo(-4, 12);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#38e8ff';
        ctx.fillRect(2, -1.6, 7, 3.2);
        ctx.restore();
      }
    }

    ctx.restore();
  }

  _drawHeroLogoWordmark(ctx, cx, cy, maxW, maxH) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // 0. Brushed-Silver & Cyan Multi-Blade Wing Crest flanking SOLDIER OF GALAXY wordmark
    ctx.save();
    const wingSpan = Math.min(maxW * 0.48, 146);
    for (const side of [-1, 1]) {
      for (let wIdx = 0; wIdx < 3; wIdx++) {
        const yOff = (wIdx - 1) * 5.2;
        const tipX = cx + side * (wingSpan - wIdx * 11);
        const rootX = cx + side * (wingSpan * 0.38);
        ctx.fillStyle = wIdx === 0 ? 'rgba(226, 232, 240, 0.88)' : wIdx === 1 ? 'rgba(148, 163, 184, 0.78)' : 'rgba(56, 232, 255, 0.65)';
        ctx.strokeStyle = wIdx === 2 ? '#7df9ff' : '#cbd5e1';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(rootX, cy - 3 + yOff);
        ctx.lineTo(tipX, cy - 8 + yOff * 0.85);
        ctx.lineTo(tipX - side * 7, cy - 4 + yOff * 0.85);
        ctx.lineTo(rootX, cy + 1 + yOff);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }
    // Faint orbital radar rings behind emblem
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.20)';
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 6]);
    ctx.beginPath();
    ctx.arc(cx, cy, Math.min(maxW * 0.30, 62), 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // 1. Orbital neon cyan-violet swoosh halo behind lettering
    const orbitRx = Math.min(maxW * 0.46, 152);
    const orbitRy = Math.min(maxH * 0.44, 42);
    if (typeof ctx.ellipse === 'function') {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-0.22);
      const swooshGrad = typeof ctx.createLinearGradient === 'function'
        ? (() => {
            const g = ctx.createLinearGradient(-orbitRx, -orbitRy, orbitRx, orbitRy);
            g.addColorStop(0, 'rgba(168, 85, 247, 0.85)');
            g.addColorStop(0.5, 'rgba(56, 242, 255, 0.95)');
            g.addColorStop(1, 'rgba(124, 58, 237, 0.85)');
            return g;
          })()
        : '#38f2ff';
      ctx.strokeStyle = swooshGrad;
      ctx.lineWidth = 6.2;
      ctx.globalAlpha = 0.25;
      ctx.beginPath();
      ctx.ellipse(0, 0, orbitRx, orbitRy, 0, Math.PI * 0.12, Math.PI * 1.92);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.lineWidth = 3.0;
      ctx.beginPath();
      ctx.ellipse(0, 0, orbitRx, orbitRy, 0, Math.PI * 0.12, Math.PI * 1.92);
      ctx.stroke();

      // Secondary inner trail arc
      ctx.lineWidth = 1.3;
      ctx.globalAlpha = 0.6;
      ctx.beginPath();
      ctx.ellipse(0, 0, orbitRx * 0.92, orbitRy * 0.86, 0, Math.PI * 0.95, Math.PI * 1.85);
      ctx.stroke();
      ctx.restore();

      // Lens flare star at top-right of arc
      const fx = cx + orbitRx * 0.42;
      const fy = cy - orbitRy * 0.72;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = '#e0faff';
      ctx.beginPath();
      ctx.arc(fx, fy, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(125, 249, 255, 0.85)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(fx - 12, fy);
      ctx.lineTo(fx + 12, fy);
      ctx.moveTo(fx, fy - 12);
      ctx.lineTo(fx, fy + 12);
      ctx.stroke();
      ctx.restore();
    }

    // 2. Metallic white-silver SOLDIER + neon cyan-violet OF GALAXY
    let sSize = Math.min(34, Math.max(18, Math.floor(maxH * 0.44)));
    let gSize = Math.min(28, Math.max(15, Math.floor(maxH * 0.36)));
    while (sSize > 14) {
      ctx.font = `italic 900 ${sSize}px ${UI_FONTS.display}`;
      const m1 = typeof ctx.measureText === 'function' ? ctx.measureText('SOLDIER').width : 190;
      ctx.font = `italic 900 ${gSize}px ${UI_FONTS.display}`;
      const m2 = typeof ctx.measureText === 'function' ? ctx.measureText('OF GALAXY').width : 210;
      if (m1 <= maxW * 0.92 && m2 <= maxW * 0.94) break;
      sSize -= 1;
      gSize = Math.max(12, Math.round(sSize * 0.82));
    }

    const lineGap = Math.max(sSize * 0.86, 17);
    const yTop = cy - lineGap * 0.46;
    const yBot = cy + lineGap * 0.56;

    // SOLDIER
    ctx.font = `italic 900 ${sSize}px ${UI_FONTS.display}`;
    if (typeof ctx.createLinearGradient === 'function') {
      const sg = ctx.createLinearGradient(0, yTop - sSize * 0.5, 0, yTop + sSize * 0.5);
      sg.addColorStop(0, '#ffffff');
      sg.addColorStop(0.5, '#dbeafe');
      sg.addColorStop(0.85, '#94a3b8');
      sg.addColorStop(1, '#e2e8f0');
      ctx.fillStyle = sg;
    } else {
      ctx.fillStyle = '#ffffff';
    }
    ctx.fillText('SOLDIER', cx, yTop);

    // OF GALAXY
    ctx.font = `italic 900 ${gSize}px ${UI_FONTS.display}`;
    if (typeof ctx.createLinearGradient === 'function') {
      const gg = ctx.createLinearGradient(cx - maxW * 0.42, yBot, cx + maxW * 0.42, yBot);
      gg.addColorStop(0, '#67e8f9');
      gg.addColorStop(0.35, '#e0f2fe');
      gg.addColorStop(0.68, '#c084fc');
      gg.addColorStop(1, '#a855f7');
      ctx.fillStyle = gg;
    } else {
      ctx.fillStyle = '#c084fc';
    }
    ctx.fillText('OF GALAXY', cx, yBot);

    ctx.restore();
  }

  _drawCornerBrackets(ctx, x, y, w, h, len = 8, color = UI_PALETTE.cyan, lineWidth = 1.5) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.beginPath();
    // Top-left
    ctx.moveTo(x, y + len);
    ctx.lineTo(x, y);
    ctx.lineTo(x + len, y);
    // Top-right
    ctx.moveTo(x + w - len, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w, y + len);
    // Bottom-left
    ctx.moveTo(x, y + h - len);
    ctx.lineTo(x, y + h);
    ctx.lineTo(x + len, y + h);
    // Bottom-right
    ctx.moveTo(x + w - len, y + h);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x + w, y + h - len);
    ctx.stroke();
    ctx.restore();
  }

  _drawGalaxyBackdrop(ctx, worldIdx, leftX, topY, panelW, panelH, worldMeta) {
    const accent = worldMeta?.accent || UI_PALETTE.cyan;
    const t = (typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.001;
    ctx.save();
    ctx.beginPath();
    this._drawRoundedRect(ctx, leftX, topY, panelW, panelH, 14);
    ctx.clip();

    if (typeof ctx.createRadialGradient === 'function') {
      const gx = leftX + panelW * (0.25 + worldIdx * 0.12);
      const gy = topY + panelH * 0.45;
      const g = ctx.createRadialGradient(gx, gy, 18, gx, gy, Math.max(panelW, panelH) * 0.72);
      g.addColorStop(0, _hexToRgba(accent, 0.22));
      g.addColorStop(0.5, _hexToRgba(worldMeta?.bgTint || '#0d2c48', 0.34));
      g.addColorStop(1, 'rgba(3, 7, 19, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(leftX, topY, panelW, panelH);
    }

    const rCx = leftX + panelW * 0.78;
    const rCy = topY + panelH * 0.44;
    if (worldIdx === 1) {
      // Galaxy 1: The Drift Plains — ringed ice giant & asteroid belt arc
      ctx.fillStyle = 'rgba(67, 234, 255, 0.14)';
      ctx.beginPath();
      ctx.arc(rCx, rCy, 66, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(182, 243, 255, 0.26)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(rCx, rCy, 108, 24, -0.26, 0, Math.PI * 2);
      ctx.stroke();
      for (let k = 0; k < 14; k++) {
        const ax = leftX + panelW * (0.12 + k * 0.065);
        const ay = topY + panelH * (0.76 - Math.sin(k * 0.9) * 0.08);
        ctx.fillStyle = 'rgba(148, 163, 184, 0.24)';
        ctx.beginPath();
        ctx.arc(ax, ay, 2 + (k % 3), 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (worldIdx === 2) {
      // Galaxy 2: The Void Spires — towering crystalline monoliths & indigo rift
      ctx.strokeStyle = 'rgba(129, 140, 248, 0.24)';
      ctx.lineWidth = 1.6;
      for (let s = 0; s < 5; s++) {
        const sx = leftX + panelW * (0.14 + s * 0.19);
        const sh = 70 + (s % 2) * 42;
        ctx.fillStyle = 'rgba(49, 46, 129, 0.24)';
        ctx.beginPath();
        ctx.moveTo(sx - 18, topY + panelH);
        ctx.lineTo(sx, topY + panelH - sh);
        ctx.lineTo(sx + 18, topY + panelH);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    } else if (worldIdx === 3) {
      // Galaxy 3: The Nebula Wastes — shattered crescent moon & magenta nebula blooms
      ctx.fillStyle = 'rgba(192, 132, 252, 0.16)';
      ctx.beginPath();
      ctx.arc(rCx - 20, rCy, 54, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(6, 11, 28, 0.88)';
      ctx.beginPath();
      ctx.arc(rCx - 4, rCy - 12, 46, 0, Math.PI * 2);
      ctx.fill();
      for (let f = 0; f < 6; f++) {
        ctx.fillStyle = 'rgba(216, 180, 254, 0.26)';
        ctx.fillRect(rCx + 24 + f * 12, rCy - 24 + (f % 3) * 18, 6, 4);
      }
    } else if (worldIdx === 4) {
      // Galaxy 4: The Chrono Expanse — solar corona & quantum chronos rings
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.26)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(rCx, rCy, 52 + Math.sin(t * 1.8) * 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.ellipse(rCx, rCy, 96, 36, t * 0.18, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(rCx, rCy, 96, 36, -t * 0.18 + 1.0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      // Galaxy 5: The Aether Core — crimson-magenta citadel singularity & lattice
      ctx.fillStyle = 'rgba(2, 6, 18, 0.92)';
      ctx.strokeStyle = 'rgba(255, 61, 242, 0.45)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(rCx, rCy, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 61, 242, 0.18)';
      ctx.lineWidth = 1.2;
      for (let h = 1; h <= 3; h++) {
        ctx.beginPath();
        ctx.arc(rCx, rCy, 34 + h * 24, t * (h % 2 === 0 ? 0.3 : -0.3), t * (h % 2 === 0 ? 0.3 : -0.3) + Math.PI * 1.65);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  _drawAmbientSceneLight(ctx, cx, cy, primaryCol = '#38e8ff', warmCol = '#fb923c', opts = {}) {
    if (typeof ctx.createRadialGradient !== 'function') return;
    const w = Math.max(1, this.width || 960);
    const h = Math.max(1, this.height || 640);
    const keyAlpha = Number.isFinite(opts.keyAlpha) ? opts.keyAlpha : 0.14;
    const warmAlpha = Number.isFinite(opts.warmAlpha) ? opts.warmAlpha : 0.10;
    const keyX = Math.round(w * 0.18);
    const keyY = Math.round(h * 0.14);
    const keyR = Math.round(Math.max(w, h) * 0.56);
    const horizonX = Math.round(cx || w * 0.72);
    const horizonY = Math.round(cy || h * 0.80);
    const horizonR = Math.round(Math.max(w, h) * 0.44);

    ctx.save();
    ctx.globalAlpha = keyAlpha;
    const gKey = ctx.createRadialGradient(keyX, keyY, 12, keyX, keyY, keyR);
    gKey.addColorStop(0, primaryCol);
    gKey.addColorStop(0.55, 'rgba(56, 232, 255, 0.22)');
    gKey.addColorStop(1, 'rgba(5, 10, 24, 0)');
    ctx.fillStyle = gKey;
    ctx.fillRect(0, 0, w, h);

    ctx.globalAlpha = warmAlpha;
    const gWarm = ctx.createRadialGradient(horizonX, horizonY, 8, horizonX, horizonY, horizonR);
    gWarm.addColorStop(0, warmCol);
    gWarm.addColorStop(0.55, 'rgba(245, 158, 11, 0.18)');
    gWarm.addColorStop(1, 'rgba(5, 10, 24, 0)');
    ctx.fillStyle = gWarm;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  _drawHeroShowcaseFighter(ctx, game, cx, cy, scale = 1.0, opts = {}) {
    const t = (typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.001;
    const hoverY = Math.sin(t * 2.1) * 5 * scale;
    const hoverRot = Math.sin(t * 1.4) * 0.025;
    const hoveredSkinKey = this.hoveredButtonId?.startsWith('skin_') ? this.hoveredButtonId.replace('skin_', '') : null;
    const activeSkinKey = (hoveredSkinKey && SKIN_PALETTES[hoveredSkinKey]) ? hoveredSkinKey : (game.player?.skin || 'cyan');
    const titlePal = SKIN_PALETTES[activeSkinKey] || SKIN_PALETTES.cyan;
    const trimCol = activeSkinKey === 'cyan' ? '#43d9ff' : (titlePal.main || '#43d9ff');
    const glowCol = activeSkinKey === 'void' ? '#c084fc' : activeSkinKey === 'gold' ? '#fbbf24' : activeSkinKey === 'crimson' ? '#fb7185' : '#43d9ff';

    ctx.save();
    if (opts.alpha !== undefined && opts.alpha < 1) {
      ctx.globalAlpha = opts.alpha;
    }

    // Soft orbital nebula halo & holographic telemetry rings behind Astra-X7 showcase
    if (typeof ctx.createRadialGradient === 'function') {
      const aura = ctx.createRadialGradient(cx, cy + hoverY, 12, cx, cy + hoverY, 200 * scale);
      aura.addColorStop(0, _hexToRgba(glowCol, 0.28));
      aura.addColorStop(0.55, 'rgba(99, 102, 241, 0.12)');
      aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(cx, cy + hoverY, 200 * scale, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.strokeStyle = _hexToRgba(glowCol, 0.26);
    ctx.lineWidth = 1.4;
    ctx.setLineDash([12, 8]);
    ctx.beginPath();
    ctx.arc(cx, cy + hoverY, 132 * scale, t * 0.25, t * 0.25 + Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(182, 243, 255, 0.18)';
    ctx.lineWidth = 1.1;
    ctx.setLineDash([4, 10]);
    ctx.beginPath();
    ctx.arc(cx, cy + hoverY, 108 * scale, -t * 0.38, -t * 0.38 + Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    ctx.translate(cx, cy + hoverY);
    ctx.scale(scale, scale);
    ctx.rotate(-0.32 + hoverRot); // Pitched dynamically toward upper-left battle vector

    // 1. Twin Plasma Engine Plumes streaking backward (+X)
    const flicker = 0.92 + 0.12 * Math.sin(t * 28);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const jets = [
      { x: 64, y: -33, len: 145 * flicker, w: 16 },
      { x: 64, y: 33, len: 145 * flicker, w: 16 },
    ];
    for (const j of jets) {
      if (typeof ctx.createLinearGradient === 'function') {
        const jg = ctx.createLinearGradient(j.x, j.y, j.x + j.len, j.y);
        jg.addColorStop(0, '#ffffff');
        jg.addColorStop(0.24, '#67e8f9');
        jg.addColorStop(0.62, _hexToRgba(glowCol, 0.48));
        jg.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = jg;
      } else {
        ctx.fillStyle = '#43d9ff';
      }
      ctx.beginPath();
      ctx.moveTo(j.x, j.y - j.w * 0.5);
      ctx.lineTo(j.x + j.len, j.y);
      ctx.lineTo(j.x, j.y + j.w * 0.5);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Render Astra-X7 transparent hero sprite rotated to nose-left (-PI/2) with isometric tilt
    ctx.save();
    ctx.scale(1.04, 1.12);
    if (this._isGlowEnabled() && 'shadowBlur' in ctx) {
      ctx.shadowColor = glowCol;
      ctx.shadowBlur = 22;
    }
    const drewShowcase = this._drawCombatSprite(ctx, `hero-${activeSkinKey}`, 0, 0, 224, 224, -Math.PI * 0.5, false);
    ctx.restore();

    if (drewShowcase) {
      ctx.restore();
      // Crisp holographic showcase caption beneath hero
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 9px ${UI_FONTS.mono}`;
      ctx.fillStyle = _hexToRgba(glowCol, 0.85);
      ctx.fillText(`ASTRA-X7 // ${activeSkinKey.toUpperCase()} FRAME`, cx, cy + 124 * scale);
      ctx.restore();
      return;
    }

    // 2. Far Wing & Intake Pod (top-left silhouette)
    ctx.fillStyle = '#475569';
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-48, -14);
    ctx.lineTo(-104, -52);
    ctx.lineTo(-42, -56);
    ctx.lineTo(28, -32);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Far wing crimson trim stripe
    ctx.fillStyle = trimCol;
    ctx.beginPath();
    ctx.moveTo(-98, -50);
    ctx.lineTo(-48, -52);
    ctx.lineTo(-32, -45);
    ctx.lineTo(-82, -44);
    ctx.closePath();
    ctx.fill();

    // 3. Engine Pods & Dorsal Twin Vertical Fins
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#64748b';
    ctx.beginPath();
    ctx.moveTo(14, -46);
    ctx.lineTo(66, -78);
    ctx.lineTo(54, -24);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = trimCol;
    ctx.beginPath();
    ctx.moveTo(42, -62);
    ctx.lineTo(66, -78);
    ctx.lineTo(60, -56);
    ctx.closePath();
    ctx.fill();

    // Rear engine cylinder housings
    for (const [ex, ey, er] of [[54, -26, 13], [60, 12, 16]]) {
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(ex - 26, ey - er, 30, er * 2, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#67e8f9';
      ctx.beginPath();
      ctx.arc(ex + 3, ey, er * 0.68, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4. Main Armored Center Fuselage (White-silver metallic facets)
    ctx.beginPath();
    ctx.moveTo(-132, 6);    // sharp prow nose
    ctx.lineTo(-68, -26);
    ctx.lineTo(18, -32);
    ctx.lineTo(66, -12);
    ctx.lineTo(62, 24);
    ctx.lineTo(-22, 34);
    ctx.lineTo(-96, 20);
    ctx.closePath();
    if (typeof ctx.createLinearGradient === 'function') {
      const hg = ctx.createLinearGradient(-120, -32, 50, 36);
      hg.addColorStop(0, '#f8fafc');
      hg.addColorStop(0.45, '#cbd5e1');
      hg.addColorStop(1, '#475569');
      ctx.fillStyle = hg;
    } else {
      ctx.fillStyle = '#cbd5e1';
    }
    ctx.fill();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Racing trim stripe along nose
    ctx.fillStyle = trimCol;
    ctx.beginPath();
    ctx.moveTo(-124, 5);
    ctx.lineTo(-56, -14);
    ctx.lineTo(-42, -10);
    ctx.lineTo(-108, 10);
    ctx.closePath();
    ctx.fill();

    // 5. Glowing Sapphire-Cyan Cockpit Canopy
    ctx.beginPath();
    ctx.moveTo(-78, -6);
    ctx.quadraticCurveTo(-40, -32, 4, -18);
    ctx.quadraticCurveTo(-18, 4, -78, -6);
    ctx.closePath();
    if (typeof ctx.createLinearGradient === 'function') {
      const cg = ctx.createLinearGradient(-74, -22, -4, 0);
      cg.addColorStop(0, '#e0faff');
      cg.addColorStop(0.4, '#38bdf8');
      cg.addColorStop(1, '#0284c7');
      ctx.fillStyle = cg;
    } else {
      ctx.fillStyle = '#38bdf8';
    }
    ctx.fill();
    ctx.strokeStyle = '#bae6fd';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // 6. Near Wing (swept down-right foreground armored delta wing)
    ctx.beginPath();
    ctx.moveTo(-26, 12);
    ctx.lineTo(138, 64);
    ctx.lineTo(116, 76);
    ctx.lineTo(-4, 48);
    ctx.lineTo(-46, 30);
    ctx.closePath();
    if (typeof ctx.createLinearGradient === 'function') {
      const wg = ctx.createLinearGradient(-32, 12, 124, 72);
      wg.addColorStop(0, '#e2e8f0');
      wg.addColorStop(0.55, '#94a3b8');
      wg.addColorStop(1, '#334155');
      ctx.fillStyle = wg;
    } else {
      ctx.fillStyle = '#94a3b8';
    }
    ctx.fill();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.3;
    ctx.stroke();

    // Near wing red accent + cyan leading edge vent glow
    ctx.fillStyle = trimCol;
    ctx.beginPath();
    ctx.moveTo(-16, 17);
    ctx.lineTo(94, 52);
    ctx.lineTo(80, 58);
    ctx.lineTo(-26, 25);
    ctx.closePath();
    ctx.fill();

    // Cyan leading-edge glowing vent slits
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = '#67e8f9';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(-88, 17);
    ctx.lineTo(-56, 24);
    ctx.moveTo(4, 38);
    ctx.lineTo(54, 54);
    ctx.stroke();
    ctx.restore();

    // Near dorsal vertical stabilizer fin
    ctx.fillStyle = '#cbd5e1';
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(22, -4);
    ctx.lineTo(76, -34);
    ctx.lineTo(64, 14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = trimCol;
    ctx.beginPath();
    ctx.moveTo(52, -21);
    ctx.lineTo(76, -34);
    ctx.lineTo(71, -16);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  /**
   * Draws a 5-sided metallic heraldic rank shield with winged laurel leaves & bottom star
   * matching the S/A/B/C/D tier emblem design.
   */
  _drawRankShield(ctx, cx, cy, radius = 20, grade = 'B') {
    const g = String(grade || 'B').toUpperCase();
    const palette = {
      S: { rim: '#fbbf24', dark: '#451a03', mid: '#92400e', text: '#fef08a', laurel: '#facc15' },
      A: { rim: '#c084fc', dark: '#2e1065', mid: '#6b21a8', text: '#f3e8ff', laurel: '#d8b4fe' },
      B: { rim: '#38bdf8', dark: '#0c2348', mid: '#1d4ed8', text: '#bae6fd', laurel: '#60a5fa' },
      C: { rim: '#4ade80', dark: '#052e16', mid: '#15803d', text: '#dcfce7', laurel: '#4ade80' },
      D: { rim: '#94a3b8', dark: '#0f172a', mid: '#334155', text: '#e2e8f0', laurel: '#94a3b8' },
    }[g] || { rim: '#38bdf8', dark: '#0c2348', mid: '#1d4ed8', text: '#bae6fd', laurel: '#60a5fa' };

    const r = Math.max(10, radius);
    ctx.save();
    ctx.translate(cx, cy);

    // Subtle laurel wreath arcs flanking lower base
    ctx.strokeStyle = palette.laurel;
    ctx.lineWidth = Math.max(1.5, r * 0.11);
    ctx.lineCap = 'round';
    for (const side of [-1, 1]) {
      for (let leaf = 0; leaf < 4; leaf++) {
        const a = (Math.PI * 0.58) + leaf * 0.24;
        const lx = side * Math.sin(a) * (r * 1.16);
        const ly = Math.cos(a) * (r * 1.05) + r * 0.12;
        ctx.beginPath();
        ctx.moveTo(lx, ly);
        ctx.lineTo(lx + side * r * 0.14, ly - r * 0.16);
        ctx.stroke();
      }
    }

    // Shield path
    const traceShield = (s) => {
      ctx.beginPath();
      ctx.moveTo(0, -s);
      ctx.lineTo(s * 0.88, -s * 0.58);
      ctx.lineTo(s * 0.78, s * 0.36);
      ctx.lineTo(0, s * 1.02);
      ctx.lineTo(-s * 0.78, s * 0.36);
      ctx.lineTo(-s * 0.88, -s * 0.58);
      ctx.closePath();
    };

    if (typeof ctx.createLinearGradient === 'function') {
      const sg = ctx.createLinearGradient(0, -r, 0, r);
      sg.addColorStop(0, palette.mid);
      sg.addColorStop(0.55, palette.dark);
      sg.addColorStop(1, '#020617');
      ctx.fillStyle = sg;
    } else {
      ctx.fillStyle = palette.dark;
    }
    ctx.strokeStyle = palette.rim;
    ctx.lineWidth = Math.max(1.4, r * 0.1);
    traceShield(r);
    ctx.fill();
    ctx.stroke();

    // Inner specular trim
    ctx.strokeStyle = _hexToRgba(palette.text, 0.38);
    ctx.lineWidth = 0.9;
    traceShield(r * 0.78);
    ctx.stroke();

    // Grade letter
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = palette.text;
    ctx.font = `900 ${Math.round(r * 1.02)}px ${UI_FONTS.display}`;
    ctx.fillText(g, 0, -r * 0.04);

    // Bottom laurel star apex
    ctx.fillStyle = palette.rim;
    ctx.beginPath();
    ctx.arc(0, r * 1.04, Math.max(1.8, r * 0.13), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /**
   * Draws vector metallic achievement medallions matched to each award identity.
   */
  _drawAchievementMedallion(ctx, cx, cy, r = 14, achId = '', unlocked = false) {
    const theme = achId.includes('boss') || achId.includes('frontier')
      ? { rim: '#ef4444', core: '#7f1d1d', icon: 'skull_horn', accent: '#fca5a5' }
      : achId.includes('first_blood')
        ? { rim: '#f87171', core: '#334155', icon: 'skull', accent: '#f8fafc' }
        : achId.includes('combo')
          ? { rim: '#38f2ff', core: '#1e3a8a', icon: 'bolt', accent: '#bae6fd' }
          : achId.includes('no_damage')
            ? { rim: '#60a5fa', core: '#0f172a', icon: 'shield', accent: '#38f2ff' }
            : achId.includes('atomic')
              ? { rim: '#22d3ee', core: '#083344', icon: 'atom', accent: '#67e8f9' }
              : achId.includes('campaign') || achId.includes('sector')
                ? { rim: '#fbbf24', core: '#78350f', icon: 'crown', accent: '#fef08a' }
                : { rim: '#facc15', core: '#713f12', icon: 'star', accent: '#fef08a' };

    const rim = unlocked ? theme.rim : '#475569';
    const core = unlocked ? theme.core : '#0f172a';
    const accent = unlocked ? theme.accent : '#64748b';

    ctx.save();
    ctx.translate(cx, cy);
    if (!unlocked) ctx.globalAlpha = 0.72;

    // Octagonal / shielded backing medallion
    ctx.fillStyle = core;
    ctx.strokeStyle = rim;
    ctx.lineWidth = Math.max(1.2, r * 0.12);
    this._drawHexagonPath(ctx, 0, 0, r);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = _hexToRgba(accent, 0.35);
    ctx.lineWidth = 0.85;
    this._drawHexagonPath(ctx, 0, 0, r * 0.76);
    ctx.stroke();

    ctx.fillStyle = accent;
    ctx.strokeStyle = accent;
    ctx.lineWidth = Math.max(1.1, r * 0.1);
    const ir = r * 0.52;
    if (theme.icon === 'bolt') {
      ctx.beginPath();
      ctx.moveTo(ir * 0.2, -ir);
      ctx.lineTo(-ir * 0.45, ir * 0.08);
      ctx.lineTo(ir * 0.05, ir * 0.08);
      ctx.lineTo(-ir * 0.2, ir);
      ctx.lineTo(ir * 0.48, -ir * 0.1);
      ctx.lineTo(-ir * 0.02, -ir * 0.1);
      ctx.closePath();
      ctx.fill();
    } else if (theme.icon === 'shield') {
      ctx.beginPath();
      ctx.moveTo(0, -ir * 0.9);
      ctx.lineTo(ir * 0.75, -ir * 0.45);
      ctx.lineTo(ir * 0.62, ir * 0.38);
      ctx.lineTo(0, ir * 0.92);
      ctx.lineTo(-ir * 0.62, ir * 0.38);
      ctx.lineTo(-ir * 0.75, -ir * 0.45);
      ctx.closePath();
      ctx.fill();
    } else if (theme.icon === 'crown') {
      ctx.beginPath();
      ctx.moveTo(-ir * 0.85, ir * 0.55);
      ctx.lineTo(-ir * 0.95, -ir * 0.35);
      ctx.lineTo(-ir * 0.4, ir * 0.1);
      ctx.lineTo(0, -ir * 0.72);
      ctx.lineTo(ir * 0.4, ir * 0.1);
      ctx.lineTo(ir * 0.95, -ir * 0.35);
      ctx.lineTo(ir * 0.85, ir * 0.55);
      ctx.closePath();
      ctx.fill();
    } else if (theme.icon === 'atom') {
      ctx.beginPath();
      ctx.arc(0, 0, ir * 0.32, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 0, ir * 0.78, 0, Math.PI * 2);
      ctx.stroke();
    } else if (theme.icon === 'skull' || theme.icon === 'skull_horn') {
      ctx.beginPath();
      ctx.arc(0, -ir * 0.12, ir * 0.62, Math.PI * 0.85, Math.PI * 2.15);
      ctx.lineTo(ir * 0.38, ir * 0.68);
      ctx.lineTo(-ir * 0.38, ir * 0.68);
      ctx.closePath();
      ctx.fill();
      if (theme.icon === 'skull_horn') {
        ctx.beginPath();
        ctx.moveTo(-ir * 0.45, -ir * 0.45);
        ctx.lineTo(-ir * 0.92, -ir * 0.95);
        ctx.moveTo(ir * 0.45, -ir * 0.45);
        ctx.lineTo(ir * 0.92, -ir * 0.95);
        ctx.stroke();
      }
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(-ir * 0.24, -ir * 0.08, Math.max(1.2, ir * 0.16), 0, Math.PI * 2);
      ctx.arc(ir * 0.24, -ir * 0.08, Math.max(1.2, ir * 0.16), 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      for (let p = 0; p < 10; p++) {
        const rad = p % 2 === 0 ? ir : ir * 0.45;
        const a = -Math.PI / 2 + (p * Math.PI) / 5;
        if (p === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
        else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  /**
   * Renders the glowing orbital ATOM core or crimson-armored TSAR target core emblem.
   */
  _drawWeaponCoreEmblem(ctx, cx, cy, r = 14, kind = 'atom', pulse = 0.5, active = true, timeSec = 0) {
    ctx.save();
    ctx.translate(cx, cy);
    if (!active) ctx.globalAlpha = 0.58;
    if (kind === 'atom') {
      const cyan = active ? '#38f2ff' : '#64748b';
      const glow = active ? '#a5f3fc' : '#94a3b8';
      if (typeof ctx.createRadialGradient === 'function') {
        const rg = ctx.createRadialGradient(0, 0, r * 0.08, 0, 0, r);
        rg.addColorStop(0, '#ffffff');
        rg.addColorStop(0.28, glow);
        rg.addColorStop(0.65, _hexToRgba(cyan, 0.35));
        rg.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = cyan;
      ctx.lineWidth = Math.max(1.2, r * 0.09);
      for (let i = 0; i < 3; i++) {
        ctx.save();
        ctx.rotate(i * (Math.PI / 3) + timeSec * 0.4);
        if (typeof ctx.ellipse === 'function') {
          ctx.beginPath();
          ctx.ellipse(0, 0, r * 0.92, r * 0.34, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }
      // Crosshair flare rays
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = Math.max(1, r * 0.07);
      ctx.beginPath();
      ctx.moveTo(-r * 0.72, 0);
      ctx.lineTo(r * 0.72, 0);
      ctx.moveTo(0, -r * 0.72);
      ctx.lineTo(0, r * 0.72);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.24, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // TSAR crimson/amber armored target core
      const fire = active ? (pulse > 0.5 ? '#fbbf24' : '#ff4d2e') : '#991b1b';
      const rim = active ? '#fb923c' : '#7f1d1d';
      if (typeof ctx.createRadialGradient === 'function') {
        const tg = ctx.createRadialGradient(0, 0, r * 0.08, 0, 0, r);
        tg.addColorStop(0, '#ffffff');
        tg.addColorStop(0.25, '#fde047');
        tg.addColorStop(0.62, _hexToRgba(fire, 0.72));
        tg.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = tg;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = rim;
      ctx.lineWidth = Math.max(1.4, r * 0.11);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.76, 0, Math.PI * 2);
      ctx.stroke();
      // 4 armored rim claws
      ctx.fillStyle = '#cbd5e1';
      for (let q = 0; q < 4; q++) {
        const ang = (q * Math.PI) / 2;
        ctx.save();
        ctx.rotate(ang);
        ctx.beginPath();
        ctx.moveTo(-r * 0.18, -r * 0.72);
        ctx.lineTo(r * 0.18, -r * 0.72);
        ctx.lineTo(r * 0.12, -r * 0.96);
        ctx.lineTo(-r * 0.12, -r * 0.96);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      // Inner tactical crosshair
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = Math.max(1, r * 0.075);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.40, 0, Math.PI * 2);
      ctx.moveTo(-r * 0.68, 0);
      ctx.lineTo(r * 0.68, 0);
      ctx.moveTo(0, -r * 0.68);
      ctx.lineTo(0, r * 0.68);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.18, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawAbilityShowcaseRow(ctx, game, centerX, centerY, hexR = 32) {
    const t = (typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.001;
    const items = [
      { id: 'open_atom_showcase', label: 'ATOM', color: '#a855f7' },
      { id: 'open_tsar_showcase', label: 'TSAR', color: '#ff5c38' },
      { id: 'open_dash_showcase', label: 'DASH', color: '#38f2ff' },
    ];
    const gap = Math.min(Math.max(hexR * 2.45, 72), hexR * 2.65);
    const startX = centerX - gap;

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${Math.max(7.5, Math.round(hexR * 0.25))}px ${UI_FONTS.mono}`;
    ctx.fillStyle = 'rgba(148, 163, 184, 0.86)';
    ctx.fillText('ABILITY PREVIEW · TAP FOR INFO', centerX, centerY - hexR - 11);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
    ctx.lineWidth = 1;
    const hdrLineHalf = Math.min(gap * 1.45, 110);
    ctx.beginPath();
    ctx.moveTo(centerX - hdrLineHalf, centerY - hexR - 11);
    ctx.lineTo(centerX - 78, centerY - hexR - 11);
    ctx.moveTo(centerX + 78, centerY - hexR - 11);
    ctx.lineTo(centerX + hdrLineHalf, centerY - hexR - 11);
    ctx.stroke();
    // Flanking decorative left/right chevron brackets around ability medallions
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.40)';
    ctx.lineWidth = 1.6;
    const brkX = gap + hexR + 18;
    ctx.beginPath();
    ctx.moveTo(centerX - brkX + 6, centerY - 8);
    ctx.lineTo(centerX - brkX, centerY);
    ctx.lineTo(centerX - brkX + 6, centerY + 8);
    ctx.moveTo(centerX + brkX - 6, centerY - 8);
    ctx.lineTo(centerX + brkX, centerY);
    ctx.lineTo(centerX + brkX - 6, centerY + 8);
    ctx.stroke();
    ctx.restore();

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const hx = startX + i * gap;
      const hy = centerY;
      const isHov = this.hoveredButtonId === it.id;
      const isPr = this.isButtonPressed(it.id);
      this.buttons.push({
        id: it.id,
        x: hx - hexR - 6,
        y: hy - hexR - 6,
        w: (hexR + 6) * 2,
        h: hexR * 2 + 22,
      });

      ctx.save();
      if (isPr) {
        ctx.translate(hx, hy);
        ctx.scale(0.95, 0.95);
        ctx.translate(-hx, -hy);
      }

      // Outer beveled hex frame
      if (typeof ctx.createRadialGradient === 'function') {
        const hg = ctx.createRadialGradient(hx, hy, 4, hx, hy, hexR);
        hg.addColorStop(0, _hexToRgba(it.color, isHov ? 0.34 : 0.22));
        hg.addColorStop(0.65, 'rgba(10, 22, 52, 0.94)');
        hg.addColorStop(1, 'rgba(4, 10, 26, 0.98)');
        ctx.fillStyle = hg;
      } else {
        ctx.fillStyle = 'rgba(8, 18, 42, 0.94)';
      }
      ctx.strokeStyle = isPr ? '#ffffff' : isHov ? '#bae6fd' : '#38bdf8';
      ctx.lineWidth = isHov || isPr ? 2.2 : 1.7;
      this._drawHexagonPath(ctx, hx, hy, hexR);
      ctx.fill();
      ctx.stroke();

      // Inner trim hex
      ctx.strokeStyle = _hexToRgba(it.color, 0.45);
      ctx.lineWidth = 1;
      this._drawHexagonPath(ctx, hx, hy, hexR * 0.84);
      ctx.stroke();

      if ((Storage.getCareerStats?.()?.totalRuns || 0) < 2) {
        const pulse = 0.35 + 0.45 * (0.5 + 0.5 * Math.sin(t * 3.4 + i * 1.1));
        ctx.save();
        ctx.strokeStyle = _hexToRgba(it.color, pulse);
        ctx.lineWidth = 1.6;
        ctx.setLineDash([4, 4]);
        this._drawHexagonPath(ctx, hx, hy, hexR + 3.5);
        ctx.stroke();
        ctx.restore();
      }

      // Custom ability icon artwork inside hex
      ctx.save();
      ctx.translate(hx, hy - 2);
      if (it.id === 'open_atom_showcase') {
        this._drawWeaponCoreEmblem(ctx, 0, 0, hexR * 0.56, 'atom', 0.8, true, t);
      } else if (it.id === 'open_tsar_showcase') {
        this._drawWeaponCoreEmblem(ctx, 0, 0, hexR * 0.55, 'tsar', (Math.sin(t * 2.2) + 1) * 0.5, true, t);
      } else {
        // Triple glowing speed chevrons >>>
        ctx.lineWidth = 3.2;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (let c = -1; c <= 1; c++) {
          const cxOff = c * (hexR * 0.25);
          ctx.strokeStyle = c === 1 ? '#ffffff' : '#38f2ff';
          ctx.beginPath();
          ctx.moveTo(cxOff - hexR * 0.13, -hexR * 0.24);
          ctx.lineTo(cxOff + hexR * 0.08, 0);
          ctx.lineTo(cxOff - hexR * 0.13, hexR * 0.24);
          ctx.stroke();
        }
      }
      ctx.restore();

      // Bottom chamfered nameplate pill (ATOM / TSAR / DASH)
      const pw = Math.max(52, hexR * 1.56);
      const ph = 18;
      const px = hx - pw * 0.5;
      const py = hy + hexR - ph * 0.45;
      ctx.fillStyle = '#071530';
      ctx.strokeStyle = isHov ? '#bae6fd' : '#38bdf8';
      ctx.lineWidth = 1.25;
      this._drawChamferRect(ctx, px, py, pw, ph, 5);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#f8fafc';
      this._drawFittedText(ctx, it.label, hx, py + ph * 0.52, pw - 8, {
        weight: 900,
        maxSize: Math.max(9.0, Math.round(hexR * 0.30)),
        minSize: 7.0,
        fontType: 'display',
      });

      // Clear READY badge pill on top rim of hex medallion (M2)
      const bW = Math.max(38, hexR * 1.15);
      const bH = 12;
      const bx = hx - bW * 0.5;
      const by = hy - hexR - 5;
      ctx.fillStyle = '#041224';
      ctx.strokeStyle = _hexToRgba(it.color, 0.85);
      ctx.lineWidth = 1;
      ctx.beginPath();
      this._drawRoundedRect(ctx, bx, by, bW, bH, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#bae6fd';
      this._drawFittedText(ctx, 'AVAILABLE', hx, by + bH * 0.52, bW - 6, {
        weight: 800,
        maxSize: 6.8,
        minSize: 5.8,
        fontType: 'mono',
      });

      ctx.restore();
    }
  }

  _drawCommandMenuItem(ctx, id, x, y, w, h, label, iconType, color, isHighlighted = false, subtitle = '') {
    this.buttons.push({ id, x, y, w, h });
    const isHov = this.hoveredButtonId === id;
    const isPr = this.isButtonPressed(id);
    const cut = Math.min(11, Math.max(6, Math.floor(h * 0.28)));

    ctx.save();
    if (isPr) {
      ctx.translate(x + w * 0.5, y + h * 0.5);
      ctx.scale(0.975, 0.975);
      ctx.translate(-(x + w * 0.5), -(y + h * 0.5));
    }

    if (typeof ctx.createLinearGradient === 'function') {
      const g = ctx.createLinearGradient(x, y, x + w, y + h);
      g.addColorStop(0, _hexToRgba(color, isHov || isPr ? 0.24 : isHighlighted ? 0.14 : 0.06));
      g.addColorStop(0.55, 'rgba(8, 18, 40, 0.86)');
      g.addColorStop(1, 'rgba(5, 11, 26, 0.90)');
      ctx.fillStyle = g;
    } else {
      ctx.fillStyle = 'rgba(7, 16, 36, 0.88)';
    }

    ctx.strokeStyle = isPr ? '#ffffff' : isHov ? '#bae6fd' : isHighlighted ? _hexToRgba(color, 0.72) : 'rgba(56, 189, 248, 0.28)';
    ctx.lineWidth = isHov || isPr ? 1.65 : 1.05;
    this._drawChamferRect(ctx, x, y, w, h, cut);
    ctx.fill();
    ctx.stroke();

    // Crisp left accent bar for clear hover / focus / section hierarchy (M4, L4)
    if (isHov || isPr || isHighlighted) {
      ctx.fillStyle = isPr ? '#ffffff' : color;
      ctx.fillRect(x + 2, y + 6, 3.5, Math.max(8, h - 12));
    }
    if (isHighlighted && this._kbFocusActive) {
      ctx.save();
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2.0;
      this._drawChamferRect(ctx, x - 3, y - 3, w + 6, h + 6, cut + 2);
      ctx.stroke();
      ctx.restore();
    }

    // Left neon vector icon (compact proportions on 3-column mobile cards so full labels never truncate)
    const narrowCard = w < 130;
    const ix = x + (narrowCard ? Math.min(18, Math.max(14, h * 0.36)) : Math.min(26, h * 0.62));
    const iy = y + h * 0.5;
    const ir = narrowCard
      ? Math.max(5.5, Math.min(7.5, h * 0.19))
      : Math.max(6, Math.min(9.5, h * 0.24));
    ctx.save();
    ctx.translate(ix, iy);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (iconType === 'hangar') {
      // Sleek fighter silhouette
      ctx.beginPath();
      ctx.moveTo(0, -ir);
      ctx.lineTo(ir * 0.35, -ir * 0.2);
      ctx.lineTo(ir * 1.05, ir * 0.45);
      ctx.lineTo(ir * 0.28, ir * 0.45);
      ctx.lineTo(0, ir * 0.9);
      ctx.lineTo(-ir * 0.28, ir * 0.45);
      ctx.lineTo(-ir * 1.05, ir * 0.45);
      ctx.lineTo(-ir * 0.35, -ir * 0.2);
      ctx.closePath();
      ctx.fill();
    } else if (iconType === 'missions') {
      // Target crosshair reticle
      ctx.beginPath();
      ctx.arc(0, 0, ir * 0.82, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, ir * 0.36, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-ir * 1.1, 0);
      ctx.lineTo(ir * 1.1, 0);
      ctx.moveTo(0, -ir * 1.1);
      ctx.lineTo(0, ir * 1.1);
      ctx.stroke();
    } else if (iconType === 'upgrades') {
      // Triple upward chevrons
      for (let k = -1; k <= 1; k++) {
        const ky = k * ir * 0.45;
        ctx.beginPath();
        ctx.moveTo(-ir * 0.72, ky + ir * 0.28);
        ctx.lineTo(0, ky - ir * 0.34);
        ctx.lineTo(ir * 0.72, ky + ir * 0.28);
        ctx.stroke();
      }
    } else {
      // Gear cog
      ctx.beginPath();
      ctx.arc(0, 0, ir * 0.45, 0, Math.PI * 2);
      ctx.stroke();
      for (let a = 0; a < 8; a++) {
        const ang = (a * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * ir * 0.62, Math.sin(ang) * ir * 0.62);
        ctx.lineTo(Math.cos(ang) * ir * 0.96, Math.sin(ang) * ir * 0.96);
        ctx.stroke();
      }
    }
    ctx.restore();

    // Label (+ optional tactical card subtitle when card height/width allows)
    const showSub = Boolean(subtitle) && h >= 34 && w >= 120;
    const textX = ix + ir + (narrowCard ? 7 : 12);
    const textMaxW = w - (ix - x + ir + (narrowCard ? 13 : 22));
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = isHov || isPr ? '#ffffff' : '#e2e8f0';
    this._drawFittedText(ctx, label, textX, showSub ? iy - Math.min(5.5, h * 0.14) : iy + 0.5, textMaxW, {
      weight: 800,
      maxSize: Math.min(narrowCard ? 11.2 : 13, Math.max(9.0, h * (showSub ? 0.28 : 0.32))),
      minSize: 6.0,
      fontType: 'display',
    });
    if (showSub) {
      ctx.fillStyle = isHov || isPr ? '#bae6fd' : 'rgba(148, 163, 184, 0.88)';
      this._drawFittedText(ctx, subtitle, textX, iy + Math.min(8.5, h * 0.21), textMaxW, {
        weight: 600,
        maxSize: Math.min(8.4, Math.max(7.0, h * 0.20)),
        fontType: 'mono',
      });
    }

    ctx.restore();
  }

  _renderTitleOverlay(ctx, game) {
    if (game.titleSubscreen === 'settings') {
      this._renderPausedOverlay(ctx, game, true);
      if (game.titlePatchNotesOpen) {
        this._renderPatchNotesModal(ctx, game);
      }
      return;
    }
    if (game.titleSubscreen === 'hangar') {
      this._renderHangarSubscreen(ctx, game);
      if (game.appUpdateModalOpen && game.appUpdateAvailable) this._renderAppUpdateModal(ctx, game);
      return;
    }
    if (game.titleSubscreen === 'campaign') {
      this._renderCampaignSubscreen(ctx, game);
      if (game.appUpdateModalOpen && game.appUpdateAvailable) this._renderAppUpdateModal(ctx, game);
      return;
    }
    if (game.titleSubscreen === 'badges' || game.titleSubscreen === 'bounties') {
      if (game.titleSubscreen === 'bounties') {
        game.badgesTab = 'bounties';
      }
      this._renderBadgesSubscreen(ctx, game);
      if (game.appUpdateModalOpen && game.appUpdateAvailable) this._renderAppUpdateModal(ctx, game);
      return;
    }
    if (game.titleSubscreen === 'scores') {
      this._renderScoresSubscreen(ctx, game);
      if (game.appUpdateModalOpen && game.appUpdateAvailable) this._renderAppUpdateModal(ctx, game);
      return;
    }

    const isLandscapePhone = this.width > this.height && this.height < 520;
    const isDesktopDeck = this.width >= 760 && this.height >= 520 && !(this.width < 820 && this.height > this.width);
    const rank = Storage.getPilotRank?.() || { badge: '⭐', name: 'CADET', currentXp: 0 };
    const scrap = Storage.getScrap?.() ?? 0;
    const loadout = Storage.getHangarLoadout?.() || { weapon: 'standard', dash: 'standard_phase', passives: [], atomCore: 'standard_atom' };
    const catalog = Storage.HANGAR_CATALOG || { weapons: [], dash: [], passives: [], atomCore: [] };
    const suggestion = Storage.getTacticalSuggestion?.({
      campaignLevel: game.campaignLevel || 1,
      gameMode: game.gameMode || 'standard',
    }) || {
      badge: 'SUGGESTION',
      headline: 'BUILD 8X COMBO',
      detail: 'COLLECT SCRAP TO UNLOCK HANGAR MODULES',
      cta: 'HANGAR ▶',
      color: '#ffbe4d',
    };
    const bestScore = game.highScores?.[0]?.score || 0;
    const career = Storage.getCareerStats?.() || { highestWave: 1 };
    const hasResume = Boolean(game.suspendedRun && game.suspendedRun.wave >= 1);
    const resumeWave = game.suspendedRun?.wave || 1;
    const bountiesState = Storage.getDailyBounties?.() || { items: [] };
    const claimableBounties = bountiesState.items.filter((b) => !b.claimed && b.progress >= b.target).length;
    const unlockedMods = new Set(Storage.getHangarUnlocks?.() || []);
    const allUpgradePool = [
      ...(catalog.weapons || []),
      ...(catalog.dash || []),
      ...(catalog.passives || []),
      ...(catalog.atomCore || []),
    ].filter((m) => (m.cost || 0) > 0 && !unlockedMods.has(m.id));
    allUpgradePool.sort((a, b) => (a.cost || 0) - (b.cost || 0));
    const affordableCount = allUpgradePool.filter((m) => scrap >= (m.cost || 0)).length;
    const nextGoalMod = allUpgradePool[0] || null;
    const drawAlertPip = (px, py, labelTxt = '!', pipCol = '#ff385c') => {
      const nowPulse = 0.72 + 0.28 * Math.sin((typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.008);
      ctx.save();
      ctx.fillStyle = pipCol;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(px, py, 7.2 * (0.94 + 0.06 * nowPulse), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `900 8px ${UI_FONTS.mono}`;
      ctx.fillText(String(labelTxt), px, py + 0.5);
      ctx.restore();
    };
    const menuItems = [
      { id: 'start', label: 'LAUNCH RUN', color: UI_PALETTE.cyan },
      { id: 'open_campaign', label: 'WORLD MAP (1-50)', color: UI_PALETTE.violet },
      { id: 'open_hangar', label: 'SHIP HANGAR', color: UI_PALETTE.amber },
      { id: 'open_scores', label: 'HIGHSCORES', color: '#60a5fa' },
      { id: 'open_howto', label: 'HOW TO PLAY', color: UI_PALETTE.emerald },
    ];

    ctx.save();
    ctx.textBaseline = 'middle';
    this._drawAmbientSceneLight(ctx, this.width * 0.68, this.height * 0.78, '#38e8ff', '#fb923c');

    const diffLabels = { cadet: 'DIFF: CADET', easy: 'DIFF: EASY', normal: 'DIFF: NORMAL', hard: 'DIFF: HARD', nightmare: 'DIFF: NIGHTMARE' };
    const diffColors = { cadet: '#38f2ff', easy: UI_PALETTE.emerald, normal: UI_PALETTE.cyan, hard: UI_PALETTE.amber, nightmare: UI_PALETTE.coral };
    const modeLabels = {
      standard: 'MODE: ARCADE',
      campaign: `MODE: CAMP L${game.campaignLevel || 1}`,
      endless: 'MODE: ENDLESS',
      survival: 'MODE: SURVIVAL',
      boss_rush: 'MODE: RUSH',
      daily: 'MODE: DAILY',
    };
    const curDiff = game.difficultyMode || 'normal';
    const curMode = game.gameMode || 'standard';
    const diffLabel = diffLabels[curDiff] || 'DIFF: NORMAL';
    const diffCol = diffColors[curDiff] || UI_PALETTE.cyan;
    const modeLabel = modeLabels[curMode] || 'MODE: ARCADE';

    const drawSuggestionCard = (sx, sy, sw, sh, compactCard = false) => {
      this.buttons.push({ id: 'open_suggestion', x: sx, y: sy, w: sw, h: sh });
      const isHov = this.hoveredButtonId === 'open_suggestion';
      const isPr = this.isButtonPressed('open_suggestion');
      const sugCol = suggestion.color || UI_PALETTE.amber;
      const nowPulse = 0.5 + 0.5 * Math.sin((typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.006);
      ctx.save();
      if (isPr) {
        ctx.translate(sx + sw / 2, sy + sh / 2);
        ctx.scale(0.975, 0.975);
        ctx.translate(-(sx + sw / 2), -(sy + sh / 2));
      }
      if (typeof ctx.createLinearGradient === 'function') {
        const g = ctx.createLinearGradient(sx, sy, sx + sw, sy + sh);
        g.addColorStop(0, _hexToRgba(sugCol, isHov || isPr ? 0.22 : 0.11));
        g.addColorStop(1, 'rgba(9, 17, 36, 0.92)');
        ctx.fillStyle = g;
      } else {
        ctx.fillStyle = isHov || isPr ? 'rgba(20, 42, 76, 0.94)' : 'rgba(9, 18, 38, 0.90)';
      }
      ctx.strokeStyle = isPr ? '#ffffff' : _hexToRgba(sugCol, isHov ? 0.85 : 0.45);
      ctx.lineWidth = isHov || isPr ? 1.5 : 1.1;
      ctx.beginPath();
      this._drawRoundedRect(ctx, sx, sy, sw, sh, 10);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = sugCol;
      ctx.beginPath();
      this._drawRoundedRect(ctx, sx + 5, sy + 7, 3.2, Math.max(8, sh - 14), 2);
      ctx.fill();

      ctx.textAlign = 'left';
      ctx.fillStyle = sugCol;
      this._drawFittedText(
        ctx,
        `💡 ${suggestion.badge}: ${suggestion.headline}`,
        sx + 14,
        sy + (compactCard ? sh * 0.34 : 16),
        sw - (compactCard ? 24 : 96),
        { weight: 800, maxSize: compactCard ? 8.5 : 9.8, fontType: 'display' }
      );

      ctx.fillStyle = UI_PALETTE.textSub;
      const detailY = compactCard ? sy + sh * 0.72 : sy + 36;
      this._drawFittedText(ctx, suggestion.detail, sx + 14, detailY, sw - 24, {
        weight: 600,
        maxSize: compactCard ? 7.8 : 9,
        fontType: 'body',
      });

      if (!compactCard) {
        ctx.textAlign = 'right';
        ctx.font = `800 9px ${UI_FONTS.display}`;
        ctx.fillStyle = sugCol;
        ctx.fillText(suggestion.cta || 'OPEN ▶', sx + sw - 12, sy + 16);
        ctx.globalAlpha = 0.45 + 0.55 * nowPulse;
        ctx.beginPath();
        ctx.arc(sx + sw - 62, sy + 16, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    };

    const campaignProg = Storage.getCampaignProgress?.() || { completedLevels: [], highestUnlockedLevel: 1 };
    const completedCount = Math.max(0, Array.isArray(campaignProg.completedLevels) ? campaignProg.completedLevels.length : 0);
    const totalModCount =
      (catalog.weapons?.length || 0) +
      (catalog.dash?.length || 0) +
      (catalog.passives?.length || 0) +
      (catalog.atomCore?.length || 0);
    const unlockedModCount = Math.min(totalModCount, unlockedMods.size || 0);

    // Rich Cosmic Space Diorama backdrop behind Title Hub
    this._drawTitleDiorama(ctx, game);

    const attractFade = Math.max(0, Math.min(1, game.titleAttractFade || 0));
    if (attractFade >= 0.85) {
      const blink = 0.5 + 0.5 * Math.sin((typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.0055);
      // Scripted action caption pill at top (M6)
      const capW = Math.min(this.width - 28, 420);
      const capH = 30;
      const capX = (this.width - capW) / 2;
      const capY = this._getSafeTopInset(18);
      ctx.save();
      ctx.fillStyle = 'rgba(5, 12, 28, 0.82)';
      ctx.strokeStyle = 'rgba(56, 242, 255, 0.55)';
      ctx.lineWidth = 1.2;
      this._drawChamferRect(ctx, capX, capY, capW, capH, 8);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#a5f3fc';
      this._drawFittedText(ctx, 'LIVE FLIGHT SHOWCASE · STEER [WASD/DRAG] • DASH [SHIFT] • ATOM [SPACE]', this.width / 2, capY + capH / 2, capW - 18, {
        weight: 800,
        maxSize: 9.2,
        fontType: 'mono',
      });

      // Big cabinet-style scrolling TOP PILOTS strip during Attract Mode
      const topBoard = (Storage.getDailyScores?.() || []).length > 0
        ? Storage.getDailyScores()
        : (Storage.getHighScores?.(game.difficultyMode || 'normal') || []);
      if (topBoard.length > 0) {
        const stripW = Math.min(this.width - 36, 420);
        const stripH = 26;
        const stripX = (this.width - stripW) / 2;
        const stripY = capY + capH + 10;
        const topLine = topBoard.slice(0, 3).map((e, i) => `#${i + 1} ${e.initials} ${Number(e.score || 0).toLocaleString('en-IN')}`).join('   •   ');
        ctx.fillStyle = 'rgba(7, 15, 34, 0.84)';
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.48)';
        ctx.lineWidth = 1;
        this._drawChamferRect(ctx, stripX, stripY, stripW, stripH, 7);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fbbf24';
        this._drawFittedText(ctx, `🏆 TOP PILOTS:  ${topLine}`, this.width / 2, stripY + stripH / 2, stripW - 18, {
          weight: 800,
          maxSize: 9.0,
          fontType: 'mono',
        });
      }

      // High-contrast unmistakable exit prompt banner (C2 + Arcade Attract coin prompt)
      const marqW = Math.min(this.width - 28, 410);
      const marqH = 58;
      const marqX = (this.width - marqW) / 2;
      const marqY = this.height - marqH - this._getSafeBottomInset(28);
      ctx.globalAlpha = 0.78 + 0.22 * blink;
      ctx.fillStyle = 'rgba(4, 10, 24, 0.92)';
      ctx.strokeStyle = '#38f2ff';
      ctx.lineWidth = 2.0;
      this._drawChamferRect(ctx, marqX, marqY, marqW, marqH, 12);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      this._drawFittedText(ctx, 'ATTRACT DEMO • PRESS PLAY / INSERT COIN', this.width / 2, marqY + 18, marqW - 24, {
        weight: 900,
        maxSize: 13.0,
        fontType: 'display',
        tracking: '1.2px',
      });
      ctx.fillStyle = '#ffffff';
      this._drawFittedText(ctx, 'PRESS ANY KEY OR TAP TO RETURN', this.width / 2, marqY + 40, marqW - 24, {
        weight: 800,
        maxSize: 11.2,
        fontType: 'mono',
      });
      ctx.restore();
      ctx.restore();
      return;
    }
    if (attractFade > 0.02) {
      ctx.globalAlpha = Math.max(0.14, 1 - attractFade);
    }

    this._kbFocusActive = Boolean(game.titleKeyboardFocusActive);
    const drawTopPilotBox = (px, py, pw, ph) => {
      this.buttons.push({ id: 'open_badges', x: px, y: py, w: pw, h: ph });
      this._setTooltip('open_badges', `Pilot Rank ${rank.name} (Lv.${rank.rank || 1}) — Next rank at ${(rank.nextXp || 3000).toLocaleString('en-IN')} XP (${Math.max(0, (rank.nextXp || 3000) - (rank.currentXp || 0)).toLocaleString('en-IN')} XP left).`);
      const isHov = this.hoveredButtonId === 'open_badges';
      const isPr = this.isButtonPressed('open_badges');
      ctx.save();
      if (isPr) {
        ctx.translate(px + pw * 0.5, py + ph * 0.5);
        ctx.scale(0.97, 0.97);
        ctx.translate(-(px + pw * 0.5), -(py + ph * 0.5));
      }
      ctx.fillStyle = isHov ? 'rgba(12, 28, 58, 0.94)' : 'rgba(6, 16, 36, 0.88)';
      ctx.strokeStyle = isPr ? '#ffffff' : isHov ? '#bae6fd' : 'rgba(56, 189, 248, 0.58)';
      ctx.lineWidth = isHov ? 1.7 : 1.3;
      this._drawChamferRect(ctx, px, py, pw, ph, 10);
      ctx.fill();
      ctx.stroke();

      // Hexagonal Pilot Helmet emblem
      const hx = px + ph * 0.52;
      const hy = py + ph * 0.5;
      const hr = ph * 0.39;
      ctx.fillStyle = 'rgba(12, 34, 68, 0.96)';
      ctx.strokeStyle = '#67e8f9';
      ctx.lineWidth = 1.6;
      this._drawHexagonPath(ctx, hx, hy, hr);
      ctx.fill();
      ctx.stroke();

      // Armored helmet dome & glowing cyan visor
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.arc(hx, hy - hr * 0.06, hr * 0.52, Math.PI, 0);
      ctx.lineTo(hx + hr * 0.44, hy + hr * 0.42);
      ctx.lineTo(hx - hr * 0.44, hy + hr * 0.42);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#38f2ff';
      ctx.beginPath();
      ctx.moveTo(hx - hr * 0.36, hy - hr * 0.02);
      ctx.lineTo(hx + hr * 0.36, hy - hr * 0.02);
      ctx.lineTo(hx + hr * 0.24, hy + hr * 0.22);
      ctx.lineTo(hx - hr * 0.24, hy + hr * 0.22);
      ctx.closePath();
      ctx.fill();

      // Pilot rank name, Lv. N, and XP bar
      const tx = hx + hr + 10;
      const tw = Math.max(40, pw - (tx - px) - 10);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#f8fafc';
      this._drawFittedText(ctx, `${rank.name}`, tx, py + ph * 0.28, tw, {
        weight: 800,
        maxSize: 10.5,
        fontType: 'display',
      });
      ctx.fillStyle = UI_PALETTE.amber;
      const lvLabel = `Lv. ${rank.rank || 1}`;
      this._drawFittedText(ctx, lvLabel, tx, py + ph * 0.66, 36, {
        weight: 800,
        maxSize: 9.2,
        fontType: 'mono',
      });
      const barX = tx + 38;
      const barW = Math.max(24, pw - (barX - px) - 12);
      const barY = py + ph * 0.66 - 3;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.fillRect(barX, barY, barW, 6);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(barX, barY, Math.max(4, barW * (rank.progress || 0.25)), 6);
      ctx.restore();
    };

    const drawTopPill = (id, px, py, pw, ph, iconKind, valTxt, accentCol, showPlus = false) => {
      this.buttons.push({ id, x: px, y: py, w: pw, h: ph });
      const isHov = this.hoveredButtonId === id;
      const isPr = this.isButtonPressed(id);
      ctx.save();
      if (isPr) {
        ctx.translate(px + pw * 0.5, py + ph * 0.5);
        ctx.scale(0.96, 0.96);
        ctx.translate(-(px + pw * 0.5), -(py + ph * 0.5));
      }
      ctx.fillStyle = isHov ? 'rgba(14, 30, 62, 0.95)' : 'rgba(6, 15, 34, 0.88)';
      ctx.strokeStyle = isPr ? '#ffffff' : isHov ? '#bae6fd' : _hexToRgba(accentCol, 0.5);
      ctx.lineWidth = isHov ? 1.6 : 1.2;
      this._drawChamferRect(ctx, px, py, pw, ph, 9);
      ctx.fill();
      ctx.stroke();

      const ix = px + ph * 0.5;
      const iy = py + ph * 0.5;
      const ir = Math.max(5.5, ph * 0.30);
      if (iconKind === 'coin') {
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(ix, iy, ir, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.fillStyle = '#78350f';
        ctx.textAlign = 'center';
        ctx.font = `900 ${Math.round(ir * 1.15)}px ${UI_FONTS.mono}`;
        ctx.fillText('$', ix, iy + 0.5);
      } else if (iconKind === 'crystal') {
        ctx.fillStyle = '#a855f7';
        ctx.strokeStyle = '#e9d5ff';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(ix, iy - ir);
        ctx.lineTo(ix + ir * 0.85, iy);
        ctx.lineTo(ix, iy + ir);
        ctx.lineTo(ix - ir * 0.85, iy);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (iconKind === 'trophy') {
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.moveTo(ix - ir * 0.72, iy - ir * 0.75);
        ctx.lineTo(ix + ir * 0.72, iy - ir * 0.75);
        ctx.lineTo(ix + ir * 0.42, iy + ir * 0.15);
        ctx.lineTo(ix - ir * 0.42, iy + ir * 0.15);
        ctx.closePath();
        ctx.fill();
        ctx.fillRect(ix - ir * 0.18, iy + ir * 0.15, ir * 0.36, ir * 0.48);
        ctx.fillRect(ix - ir * 0.5, iy + ir * 0.58, ir, ir * 0.22);
      } else if (iconKind === 'crown') {
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.moveTo(ix - ir * 0.82, iy + ir * 0.55);
        ctx.lineTo(ix - ir * 0.9, iy - ir * 0.45);
        ctx.lineTo(ix - ir * 0.35, iy + ir * 0.05);
        ctx.lineTo(ix, iy - ir * 0.65);
        ctx.lineTo(ix + ir * 0.35, iy + ir * 0.05);
        ctx.lineTo(ix + ir * 0.9, iy - ir * 0.45);
        ctx.lineTo(ix + ir * 0.82, iy + ir * 0.55);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillStyle = accentCol;
        ctx.beginPath();
        ctx.arc(ix, iy, ir * 0.68, 0, Math.PI * 2);
        ctx.fill();
      }

      if (valTxt) {
        const rightPad = showPlus ? 24 : 8;
        const tx = ix + ir + 8;
        const maxTw = Math.max(24, pw - (tx - px) - rightPad);
        ctx.textAlign = 'left';
        ctx.fillStyle = '#f8fafc';
        this._drawFittedText(ctx, valTxt, tx, iy + 0.5, maxTw, {
          weight: 800,
          maxSize: Math.min(11.5, ph * 0.36),
          fontType: 'mono',
        });
      }
      if (showPlus) {
        const shopHot = id === 'open_store' && (affordableCount > 0 || ((career.totalRuns || 0) >= 2 && scrap >= 500));
        if (shopHot) {
          ctx.fillStyle = 'rgba(16, 185, 129, 0.25)';
          ctx.beginPath();
          ctx.arc(px + pw - 12, iy, Math.max(7, ph * 0.28), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.textAlign = 'center';
        ctx.fillStyle = shopHot ? '#42ff9e' : '#93c5fd';
        ctx.font = `900 ${Math.round(ph * 0.48)}px ${UI_FONTS.display}`;
        ctx.fillText('+', px + pw - 12, iy + 0.5);
      }
      ctx.restore();
    };

    const drawPlayCta = (id, px, py, pw, ph, labelTxt, subAccent = '#38e8ff', opts = {}) => {
      this.buttons.push({ id, x: px, y: py, w: pw, h: ph, hitPad: 16 });
      const isHov = this.hoveredButtonId === id;
      const isPr = this.isButtonPressed(id);
      const isRes = id === 'resume_suspended';
      const isSec = Boolean(opts?.isSecondary);
      const cut = Math.min(14, Math.max(8, Math.floor(ph * 0.34)));

      ctx.save();
      if (isPr) {
        ctx.translate(px + pw * 0.5, py + ph * 0.5);
        ctx.scale(0.968, 0.968);
        ctx.translate(-(px + pw * 0.5), -(py + ph * 0.5));
      }
      if (isSec) {
        // Demoted peer CTA in Mid-glass outline style (enforces 1 unmistakable primary CTA per screen)
        ctx.fillStyle = isHov ? 'rgba(18, 36, 68, 0.90)' : 'rgba(8, 17, 36, 0.84)';
        ctx.strokeStyle = isPr ? '#ffffff' : (subAccent || '#38e8ff');
        ctx.lineWidth = isHov || isPr ? 2.0 : 1.5;
        this._drawChamferRect(ctx, px, py, pw, ph, cut);
        ctx.fill();
        ctx.stroke();
      } else {
        if (typeof ctx.createLinearGradient === 'function') {
          const g = ctx.createLinearGradient(px, py, px + pw, py + ph);
          if (isRes) {
            g.addColorStop(0, isHov ? '#6ee7b7' : '#10b981');
            g.addColorStop(1, '#047857');
          } else {
            // Fiery amber-gold primary PLAY CTA matching Main Menu concept board
            g.addColorStop(0, isHov ? '#fde047' : '#fbbf24');
            g.addColorStop(0.5, isHov ? '#f97316' : '#ea580c');
            g.addColorStop(1, '#b45309');
          }
          ctx.fillStyle = g;
        } else {
          ctx.fillStyle = isRes ? '#10b981' : '#ea580c';
        }
        ctx.strokeStyle = isPr ? '#ffffff' : isRes ? '#a7f3d0' : '#fde68a';
        ctx.lineWidth = isHov || isPr ? 2.4 : 2.0;
        this._drawChamferRect(ctx, px, py, pw, ph, cut);
        ctx.fill();
        ctx.stroke();
        ctx.save();
        ctx.globalAlpha = isHov ? 0.44 : 0.26;
        ctx.strokeStyle = isRes ? '#34d399' : '#f59e0b';
        ctx.lineWidth = isHov ? 6 : 4;
        ctx.stroke();
        ctx.restore();
      }

      // Animated specular sweep across Primary PLAY button only
      if (!isSec && pw > 50) {
        const tMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
        const sweep = ((tMs * 0.00072) % 2.1) - 0.55;
        if (sweep >= 0 && sweep <= 1) {
          const sx = px + pw * sweep;
          ctx.save();
          this._drawChamferRect(ctx, px, py, pw, ph, cut);
          ctx.clip();
          ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
          ctx.beginPath();
          ctx.moveTo(sx - 12, py);
          ctx.lineTo(sx + 10, py);
          ctx.lineTo(sx - 6, py + ph);
          ctx.lineTo(sx - 28, py + ph);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }

      // White Play triangle icon + bold italic label (strictly fitted & clipped inside chamfered bounds)
      const maxInnerW = Math.max(44, pw - cut * 1.35 - 12);
      let fSize = Math.min(20, Math.max(10.5, Math.floor(ph * 0.44)));
      let renderLbl = String(labelTxt || '');
      ctx.font = `italic 900 ${fSize}px ${UI_FONTS.display}`;
      let triSize = fSize * 0.40;
      let triGap = Math.max(5, Math.round(fSize * 0.42));
      let lblW = typeof ctx.measureText === 'function' ? ctx.measureText(renderLbl).width : renderLbl.length * fSize * 0.6;
      while (fSize > 9.6 && (triSize * 2 + triGap + lblW) > maxInnerW) {
        fSize = Math.max(9.6, +(fSize - 0.8).toFixed(1));
        ctx.font = `italic 900 ${fSize}px ${UI_FONTS.display}`;
        triSize = fSize * 0.40;
        triGap = Math.max(4, Math.round(fSize * 0.40));
        lblW = typeof ctx.measureText === 'function' ? ctx.measureText(renderLbl).width : renderLbl.length * fSize * 0.6;
      }
      const maxLblW = Math.max(24, maxInnerW - triSize * 2 - triGap);
      if (typeof ctx.measureText === 'function' && lblW > maxLblW && renderLbl.length > 3) {
        while (renderLbl.length > 3 && ctx.measureText(`${renderLbl}…`).width > maxLblW) {
          renderLbl = renderLbl.slice(0, -1).trimEnd();
        }
        renderLbl = `${renderLbl}…`;
        lblW = ctx.measureText(renderLbl).width;
      }
      const totalSpan = triSize * 2 + triGap + lblW;
      const triCx = Math.max(px + cut * 0.7 + triSize + 2, px + pw * 0.5 - totalSpan * 0.5 + triSize);
      const cyMid = py + ph * 0.5;
      ctx.save();
      this._drawChamferRect(ctx, px + 2, py + 2, pw - 4, ph - 4, Math.max(4, cut - 1));
      ctx.clip();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(triCx - triSize * 0.7, cyMid - triSize);
      ctx.lineTo(triCx + triSize * 1.1, cyMid);
      ctx.lineTo(triCx - triSize * 0.7, cyMid + triSize);
      ctx.closePath();
      ctx.fill();

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(renderLbl, triCx + triSize + triGap, cyMid + 1, maxLblW);
      ctx.restore();
      ctx.restore();
    };

    if (isDesktopDeck) {
      // Hero Hub Staging matching Soldier Of Galaxy concept:
      // Top Pilot/Resource Header | Left Logo + Chamfered Nav Stack | Center-Right 3/4 Starfighter + Ability Hex Row
      const topSafe = this._getSafeTopInset(14);
      let topRightClearX = this.width - 156;
      const hudRectD = this._getHudControlsRect();
      if (hudRectD && hudRectD.left > 240) topRightClearX = Math.min(topRightClearX, Math.floor(hudRectD.left) - 12);

      // 1. Top Bar: Pilot Box (Left) + Resource/Meta Pills (Right)
      const topH = 44;
      const pilotW = Math.min(224, Math.floor(this.width * 0.23));
      drawTopPilotBox(22, topSafe, pilotW, topH);

      const pillH = 34;
      const pillY = topSafe + Math.floor((topH - pillH) * 0.5);
      const pillGap = 8;
      const crownW = 38;
      const howW = 94;
      const bouW = claimableBounties > 0 ? 104 : 88;
      const troW = 92;
      const cryW = 112;
      const coinW = 116;

      let cursorX = topRightClearX;
      let leftmostRightPillX = topRightClearX;
      const placePillRight = (w) => {
        cursorX -= w;
        const x = cursorX;
        cursorX -= pillGap;
        return x;
      };

      const showTopInstallChip = Boolean(game.pwaInstallAvailable && !game.pwaInstallBannerDismissed && (Storage.shouldShowInstallChip?.() ?? !Storage.isInstallBannerDismissed?.()));
      const howX = placePillRight(howW);
      leftmostRightPillX = Math.min(leftmostRightPillX, howX);
      const isFreshUserH1 = !Storage.hasSeenTouchOverlay?.() && (career.totalRuns || 0) === 0;
      this._drawButton(ctx, 'open_howto', howX, pillY, howW, pillH, '? HOW TO', UI_PALETTE.emerald, {
        variant: 'active',
        fontSize: 10.5,
        radius: 9,
      });
      if (isFreshUserH1) {
        const pulseH1 = 0.45 + 0.55 * Math.abs(Math.sin((typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.004));
        ctx.save();
        ctx.strokeStyle = _hexToRgba('#42ff9e', pulseH1);
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        this._drawRoundedRect(ctx, howX - 3, pillY - 3, howW + 6, pillH + 6, 11);
        ctx.stroke();
        ctx.restore();
      }
      this._setTooltip('open_howto', 'Flight Manual: controls, weapons, Atom/Tsar abilities & boss guide.');
      this._setTooltip('open_scores', 'Hall of Fame: local & global leaderboard top scores.');

      if (game.isNativeApp && game.appUpdateAvailable) {
        const updX = placePillRight(92);
        leftmostRightPillX = Math.min(leftmostRightPillX, updX);
        this._drawButton(ctx, 'update_sog', updX, pillY, 92, pillH, '⬆ UPDATE', UI_PALETTE.emerald, {
          variant: 'active',
          fontSize: 9.8,
          radius: 9,
          hitPad: 12,
        });
        this._setTooltip('update_sog', `Update Ready (v${game.appUpdateVersion || 'NEW'}): tap to install latest Android build.`);
      }

      if (showTopInstallChip) {
        const instIconX = placePillRight(34);
        leftmostRightPillX = Math.min(leftmostRightPillX, instIconX);
        this._drawButton(ctx, 'install_pwa', instIconX, pillY, 34, pillH, '📲', UI_PALETTE.cyan, {
          variant: 'active',
          fontSize: 13,
          radius: 9,
          hitPad: 14,
        });
        this._setTooltip('install_pwa', 'Install App: add Soldier of Galaxy for offline fullscreen play.');
      }

      const crownX = placePillRight(crownW);
      leftmostRightPillX = Math.min(leftmostRightPillX, crownX);
      drawTopPill('open_scores', crownX, pillY, crownW, pillH, 'crown', '', UI_PALETTE.amber, false);

      const bouX = placePillRight(bouW);
      leftmostRightPillX = Math.min(leftmostRightPillX, bouX);
      drawTopPill(
        'open_bounties',
        bouX,
        pillY,
        bouW,
        pillH,
        'bounties',
        claimableBounties > 0 ? `BOUNTY ${claimableBounties}` : 'BOUNTIES',
        claimableBounties > 0 ? UI_PALETTE.emerald : UI_PALETTE.amber,
        false
      );
      if (claimableBounties > 0) {
        drawAlertPip(bouX + bouW - 3, pillY + 3, claimableBounties, '#ff385c');
      }

      const troX = placePillRight(troW);
      leftmostRightPillX = Math.min(leftmostRightPillX, troX);
      drawTopPill('open_campaign', troX, pillY, troW, pillH, 'trophy', `${completedCount} / 50`, UI_PALETTE.amber, false);

      const cryX = placePillRight(cryW);
      if (this.width >= 1060 && cryX > 22 + pilotW + 170) {
        leftmostRightPillX = Math.min(leftmostRightPillX, cryX);
        drawTopPill('open_hangar', cryX, pillY, cryW, pillH, 'crystal', `${unlockedModCount}/${Math.max(1, totalModCount)}`, '#a855f7', true);
      } else {
        cursorX += cryW + pillGap;
      }

      const coinX = placePillRight(coinW);
      const coinLbl = (career.totalRuns || 0) < 3 && scrap < 10000
        ? `${scrap.toLocaleString('en-IN')} CR`
        : scrap.toLocaleString('en-IN');
      if (coinX > 22 + pilotW + 12) {
        leftmostRightPillX = Math.min(leftmostRightPillX, coinX);
        drawTopPill('open_store', coinX, pillY, coinW, pillH, 'coin', coinLbl, '#fbbf24', true);
      }
      // Show clear sub-labels under top currency/gem/trophy icons during first 3 sessions on wide viewports (H5)
      if ((career.totalRuns || 0) < 3 && pillH >= 30 && this.width >= 1140) {
        ctx.save();
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(148, 163, 184, 0.85)';
        ctx.font = `800 6.8px ${UI_FONTS.mono}`;
        if (this.width >= 1060 && cryX > 22 + pilotW + 170) ctx.fillText('CORES', cryX + cryW * 0.5, pillY + pillH + 7);
        ctx.fillText('TROPHIES', troX + troW * 0.5, pillY + pillH + 7);
        ctx.restore();
      }
      this._setTooltip('open_store', 'Credits (CR): earn from kills & bounties to unlock Hangar upgrades.');
      this._setTooltip('open_hangar', 'Core Fragments — used for permanent Hangar upgrades.');
      this._setTooltip('open_bounties', 'Daily Bounties: complete rotating objectives for bonus Scrap.');
      this._setTooltip('open_campaign', 'Season Trophies — 50-sector rank progress.');
      this._setTooltip('cycle_difficulty', 'Difficulty Preset: Cadet (gentle intro) -> Easy -> Normal -> Hard -> Nightmare.');
      this._setTooltip('open_mode_select', 'Game Mode: Arcade, Campaign, Endless Survival, Boss Rush, or Daily Seed.');

      // Informational Daily Challenge badge (dismissible for session/day; collapses to compact ⚡ chip — M4)
      const dailyToday = Storage.getDailyChallenge?.();
      const totalKillsCareer = career.totalKills || 0;
      const totalRunsCareer = career.totalRuns || 0;
      const unlockedShipCount = (Storage.getUnlockedSkins?.() || []).filter((sk) => sk.unlocked).length || 1;
      const dailyDismissed = Boolean(Storage.getDailyBannerDismissedToday?.());
      const dailyAvailW = leftmostRightPillX - (22 + pilotW + 20);
      if (dailyToday && !dailyDismissed && dailyAvailW >= 224) {
        const dismissW = 20;
        const fullDailyW = Math.min(280, dailyAvailW);
        const bannerW = Math.max(168, fullDailyW - dismissW - 4);
        const bannerX = 22 + pilotW + 12;
        const dailyText = `⚡ DAILY OP: ${dailyToday.name} (+25% SCRAP)`;
        this.buttons.push({ id: 'title_daily_quick', x: bannerX, y: pillY, w: bannerW, h: pillH });
        const dHov = this.hoveredButtonId === 'title_daily_quick';
        ctx.save();
        ctx.fillStyle = dHov ? 'rgba(56, 28, 92, 0.88)' : 'rgba(28, 16, 54, 0.72)';
        ctx.strokeStyle = dHov ? '#e879f9' : 'rgba(192, 132, 252, 0.42)';
        ctx.lineWidth = dHov ? 1.4 : 1;
        ctx.beginPath();
        this._drawRoundedRect(ctx, bannerX, pillY, bannerW, pillH, 9);
        ctx.fill();
        ctx.stroke();
        ctx.clip();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#e9d5ff';
        this._drawFittedText(ctx, dailyText, bannerX + bannerW / 2, pillY + pillH / 2 + 0.5, bannerW - 18, {
          weight: 700,
          maxSize: 8.6,
          minSize: 6.5,
          fontType: 'mono',
        });
        ctx.restore();
        this._setTooltip('title_daily_quick', `Daily Mutator (${dailyToday.name}): ${dailyToday.desc} (+25% Bonus Scrap). Tap to select!`);
        this._drawButton(ctx, 'dismiss_daily_banner', bannerX + bannerW + 4, pillY + 4, dismissW, Math.max(18, pillH - 8), '×', '#c084fc', {
          variant: 'secondary',
          fontSize: 9.5,
          radius: 6,
          hitPad: 10,
        });
        this._setTooltip('dismiss_daily_banner', 'Hide Daily Op banner for today.');
      } else if (dailyToday && (dailyDismissed || dailyAvailW >= 42) && dailyAvailW >= 42) {
        const dMiniX = 22 + pilotW + 10;
        this._drawButton(ctx, 'title_daily_quick', dMiniX, pillY, 32, pillH, '⚡', '#c084fc', {
          variant: 'secondary',
          fontSize: 12,
          radius: 9,
          hitPad: 10,
        });
        this._setTooltip('title_daily_quick', `Daily Op: ${dailyToday.name} — ${dailyToday.desc} (+25% Scrap).`);
      }

      // 2. Left Column: Hero Wordmark + Mode Chips + PLAY CTA + 4 Stacked Menu Items + Tagline
      const leftX = Math.min(44, Math.max(24, Math.floor(this.width * 0.03)));
      const menuW = Math.min(312, Math.max(256, Math.floor(this.width * 0.28)));
      const bodyTop = topSafe + topH + 14;
      const availColH = this.height - bodyTop - 22;

      const logoH = Math.min(106, Math.max(70, Math.floor(availColH * 0.20)));
      const logoCy = bodyTop + logoH * 0.52;
      this._drawHeroLogoWordmark(ctx, leftX + menuW * 0.5, logoCy, menuW + 18, logoH);

      const campWorldObj = WORLDS?.[Math.min(4, Math.max(0, Math.ceil((game.campaignLevel || 1) / 10) - 1))];
      const modeDescs = {
        standard: 'ARCADE: Endless waves • boss milestones • score chase',
        campaign: `CAMPAIGN SECTOR ${game.campaignLevel || 1} • ${campWorldObj?.name || 'Frontier Awakening'} (50 Worlds)`,
        survival: 'SURVIVAL: Endurance timer • repair beacons every 45s',
        endless: 'ENDLESS DRIFT: Scaling void swarm (+25% score)',
        boss_rush: 'BOSS RUSH: Back-to-back Sector Boss fights (+50% score)',
        daily: 'DAILY OPS: Seeded mutator challenge (+25% Scrap)',
      };
      const curModeDesc = modeDescs[curMode] || modeDescs.standard;

      // Compact Mode / Difficulty / Loadout Profile strip cleanly bridging Wordmark and PLAY
      const chipY = bodyTop + logoH + 6;
      const chipGap = 6;
      const mChipW = Math.floor((menuW - chipGap * 2) * 0.41);
      const dChipW = Math.floor((menuW - chipGap * 2) * 0.28);
      const sChipW = menuW - mChipW - dChipW - chipGap * 2;
      const qSlotLabel = `LOADOUT ${(Storage.getActiveLoadoutSlot?.() ?? 0) + 1} ▾`;
      this._drawButton(ctx, 'open_mode_select', leftX, chipY, mChipW, 24, `${modeLabel.replace('MODE: ', '')} ▾`, UI_PALETTE.cyan, { variant: 'active', fontSize: 8.6, radius: 7, hitPad: 16 });
      this._drawButton(ctx, 'cycle_difficulty', leftX + mChipW + chipGap, chipY, dChipW, 24, `● ${diffLabel.replace('DIFF: ', '')}`, diffCol, { variant: 'gold', fontSize: 8.4, radius: 7, hitPad: 16 });
      this._drawButton(ctx, 'toggle_quick_loadout', leftX + mChipW + dChipW + chipGap * 2, chipY, sChipW, 24, qSlotLabel, UI_PALETTE.amber, { variant: game.titleQuickLoadoutOpen ? 'gold' : 'active', fontSize: 8.0, radius: 7, hitPad: 16 });
      this._setTooltip('toggle_quick_loadout', 'Loadout Profile: switch between 3 saved ship & weapon presets.');
      ctx.save();
      ctx.textAlign = 'center';
      ctx.fillStyle = UI_PALETTE.textSub;
      this._drawFittedText(ctx, curModeDesc, leftX + menuW * 0.5, chipY + 33, menuW - 8, { weight: 600, maxSize: 8.2, fontType: 'body' });
      ctx.restore();

      // Primary Hero PLAY CTA (Twin Resume + Play when suspended or campaign > L1)
      const playY = chipY + 42;
      const playH = Math.min(58, Math.max(44, Math.floor(availColH * 0.12)));
      const campHighest = Storage.getCampaignProgress?.().highestUnlockedLevel || 1;
      const primaryPlayLabel = curMode === 'standard' ? 'ARCADE RUN' : curMode === 'campaign' ? 'CAMPAIGN' : 'PLAY';
      if (hasResume) {
        const resW = Math.floor((menuW - 8) * 0.50);
        drawPlayCta('resume_suspended', leftX, playY, resW, playH, `RESUME W${resumeWave}`, UI_PALETTE.emerald);
        drawPlayCta('start', leftX + resW + 8, playY, menuW - resW - 8, playH, primaryPlayLabel, UI_PALETTE.cyan, { isSecondary: true });
      } else if (campHighest > 1 && curMode === 'campaign') {
        const resW = Math.floor((menuW - 8) * 0.52);
        drawPlayCta('start_campaign_level', leftX, playY, resW, playH, `CAMPAIGN L${game.campaignLevel || campHighest}`, UI_PALETTE.emerald);
        drawPlayCta('start', leftX + resW + 8, playY, menuW - resW - 8, playH, 'ARCADE RUN', UI_PALETTE.cyan, { isSecondary: true });
      } else if (campHighest > 1) {
        const resW = Math.floor((menuW - 8) * 0.52);
        drawPlayCta('start', leftX, playY, resW, playH, primaryPlayLabel, UI_PALETTE.cyan);
        drawPlayCta('start_campaign_level', leftX + resW + 8, playY, menuW - resW - 8, playH, `CAMPAIGN L${game.campaignLevel || campHighest}`, UI_PALETTE.emerald, { isSecondary: true });
      } else if ((career.totalRuns || 0) === 0) {
        const resW = Math.floor((menuW - 8) * 0.52);
        drawPlayCta('quick_start_campaign', leftX, playY, resW, playH, 'QUICK PLAY', UI_PALETTE.emerald);
        drawPlayCta('start', leftX + resW + 8, playY, menuW - resW - 8, playH, 'ARCADE RUN', UI_PALETTE.cyan, { isSecondary: true });
      } else {
        drawPlayCta('start', leftX, playY, menuW, playH, primaryPlayLabel, UI_PALETTE.cyan);
      }

      // Hide zero-score micro-stats noise until player earns a meaningful score (>= 500)
      const titleBest = Storage.getBestScore?.() || 0;
      if (titleBest >= 500) {
        const titleDaily = Storage.getDailyRankInfo?.(titleBest) || { rankPos: 0 };
        const titleGrade = titleBest >= 25000 ? 'S' : titleBest >= 12000 ? 'A' : titleBest >= 5000 ? 'B' : titleBest >= 1500 ? 'C' : 'D';
        const todayRankStr = titleDaily.rankPos > 0 ? `  •  #${titleDaily.rankPos} TODAY` : '';
        ctx.save();
        ctx.textAlign = 'center';
        ctx.fillStyle = '#7df9ff';
        this._drawFittedText(
          ctx,
          `BEST: ${titleBest.toLocaleString('en-IN')}  •  RANK ${titleGrade}${todayRankStr}`,
          leftX + menuW * 0.5,
          playY + playH + 7,
          menuW - 4,
          { weight: 700, maxSize: 7.5, fontType: 'mono' }
        );
        ctx.restore();
      }

      // Stacked 4 Dark-Glass Command Items: Progression (HANGAR | MISSIONS | UPGRADES) + System (SETTINGS)
      const stackTop = playY + playH + 18;
      const stackAvail = Math.max(140, this.height - stackTop - 44);
      const itemGap = Math.min(11, Math.max(6, Math.floor(stackAvail * 0.04)));
      const itemH = Math.min(44, Math.max(30, Math.floor((stackAvail - itemGap * 3) / 4)));
      const itemW = Math.floor(menuW * 0.92);
      const itemX = leftX + Math.floor((menuW - itemW) * 0.5);

      if (stackAvail >= 195) {
        ctx.save();
        ctx.textAlign = 'left';
        ctx.fillStyle = 'rgba(125, 211, 252, 0.72)';
        ctx.font = `800 7.4px ${UI_FONTS.mono}`;
        ctx.fillText('PROGRESSION', itemX + 4, stackTop - 5);
        ctx.restore();
      }

      const totalCampaignStars = Storage.getTotalCampaignStars?.() || 0;
      const hangarSub = (career.totalRuns || 0) === 0 ? 'EXPLORE HANGAR · SKINS & GUNS' : 'WEAPONS · SKINS · CORES';
      this._drawCommandMenuItem(ctx, 'open_hangar', itemX, stackTop, itemW, itemH, 'HANGAR', 'hangar', '#42ff9e', (game.menuSelectedIndex || 0) === 2 || this.hoveredButtonId === 'open_hangar', hangarSub);
      if (affordableCount > 0) {
        drawAlertPip(itemX + itemW - 6, stackTop + 6, '!', UI_PALETTE.emerald);
      }
      const missionsDeskSub = totalCampaignStars > 0 ? `50 SECTORS • ★${totalCampaignStars}` : '50 SECTORS';
      this._drawCommandMenuItem(ctx, 'open_campaign', itemX, stackTop + (itemH + itemGap), itemW, itemH, 'SECTORS', 'missions', '#38e8ff', (game.menuSelectedIndex || 0) === 1 || this.hoveredButtonId === 'open_campaign', missionsDeskSub);
      this._drawCommandMenuItem(ctx, 'open_upgrades', itemX, stackTop + (itemH + itemGap) * 2, itemW, itemH, 'UPGRADES', 'upgrades', '#38e8ff', this.hoveredButtonId === 'open_upgrades', 'PERKS & CORES');
      this._drawCommandMenuItem(ctx, 'open_settings', itemX, stackTop + (itemH + itemGap) * 3, itemW, itemH, 'SETTINGS', 'settings', '#94a3b8', this.hoveredButtonId === 'open_settings', 'SYSTEM · CONTROLS & VFX');

      // Bottom-left tagline shown only on first launch so returning menus stay crisp
      if ((career.totalRuns || 0) === 0) {
        const tagY = Math.min(this.height - 16, stackTop + (itemH + itemGap) * 4 + 10);
        ctx.save();
        ctx.textAlign = 'center';
        ctx.fillStyle = '#e2e8f0';
        ctx.font = `italic 700 10.5px ${UI_FONTS.display}`;
        ctx.fillText('DEFEND THE GALAXY', leftX + menuW * 0.5, tagY);
        ctx.restore();
      }

      if (!this._isTouchPlatform()) {
        // High-contrast Controls Legend pill + [? GUIDE] shortcut chip (H4)
        const legText = 'WASD / MOUSE: STEER  •  SHIFT: DASH  •  SPACE: ATOM  •  T: TSAR';
        const legW = Math.min(450, Math.max(320, Math.floor(this.width * 0.40)));
        const legH = 24;
        const legX = this.width - legW - 96;
        const legY = this.height - legH - 7;
        ctx.save();
        ctx.fillStyle = 'rgba(6, 15, 34, 0.88)';
        ctx.strokeStyle = 'rgba(56, 242, 255, 0.42)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        this._drawRoundedRect(ctx, legX, legY, legW, legH, 7);
        ctx.fill();
        ctx.stroke();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#e2e8f0';
        this._drawFittedText(ctx, legText, legX + legW * 0.5, legY + legH * 0.5, legW - 14, {
          weight: 800,
          maxSize: 9.8,
          fontType: 'mono',
        });
        ctx.restore();
        this._drawButton(ctx, 'open_howto', this.width - 90, legY, 76, legH, '? GUIDE', UI_PALETTE.emerald, {
          variant: 'active',
          fontSize: 8.8,
          radius: 7,
          hitPad: 12,
        });
      }

      const safeBottomD = this._getSafeBottomInset(12);
      // 3. Center-Right Stage: Dynamic 3/4 Interceptor + Bottom-Center Ability Hex Cards (ATOM | TSAR | DASH)
      const stageLeft = leftX + menuW + 24;
      const stageW = this.width - stageLeft - 24;
      if (stageW >= 220) {
        const stageCx = stageLeft + stageW * 0.52;
        const hexR = Math.min(36, Math.max(24, Math.floor(stageW * 0.06), Math.floor(this.height * 0.052)));
        const abilityY = this.height - hexR - Math.max(28, safeBottomD + 16);
        const heroAreaTop = topSafe + topH + 10;
        const shipCy = Math.floor(heroAreaTop + (abilityY - hexR - heroAreaTop) * 0.50);
        const shipScale = Math.min(1.65, Math.max(0.85, stageW / 460, this.height / 660));

        this._drawHeroShowcaseFighter(ctx, game, stageCx, shipCy, shipScale);

        // Compact Ship Class link near showcase (full switching lives inside Hangar — M7)
        const shipIdentity = SHIP_IDENTITIES[game.shipIdentityId || 'interceptor'] || SHIP_IDENTITIES.interceptor;
        const chipW = Math.min(188, stageW - 24);
        const chipYPos = Math.max(heroAreaTop + 6, abilityY - hexR - 46);
        this._drawButton(
          ctx,
          'cycle_ship',
          stageCx - chipW * 0.5,
          chipYPos,
          chipW,
          21,
          `${shipIdentity.name} CLASS • CHANGE`,
          shipIdentity.accent || UI_PALETTE.cyan,
          { variant: 'secondary', fontSize: 8.2, radius: 7 }
        );
        this._setTooltip('cycle_ship', 'CHANGE CLASS / LOADOUT — Open Hangar for full modules & skins.');
        if (shipIdentity.tradeoff) {
          ctx.save();
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = UI_PALETTE.textSub;
          this._drawFittedText(
            ctx,
            shipIdentity.tradeoff,
            stageCx,
            chipYPos + 28,
            Math.min(280, stageW - 12),
            { weight: 700, maxSize: 8.2, fontType: 'mono' }
          );
          ctx.restore();
        }

        // Clear "Next Unlock" progress bar directly below the ship showcase (Subway Surfers / Free Fire meta loop)
        const titleUnlockGoal = Storage.getNextUnlockGoal?.();
        if (titleUnlockGoal && abilityY - hexR - (chipYPos + 42) >= 26) {
          const uBarW = Math.min(248, stageW - 24);
          const uBarH = 18;
          const uBarX = stageCx - uBarW * 0.5;
          const uBarY = chipYPos + 42;
          const uPct = Math.round(Math.max(0, Math.min(1, titleUnlockGoal.pct || 0)) * 100);
          ctx.save();
          ctx.fillStyle = 'rgba(8, 16, 36, 0.84)';
          ctx.strokeStyle = _hexToRgba(titleUnlockGoal.color || '#fbbf24', 0.55);
          ctx.lineWidth = 1;
          ctx.beginPath();
          this._drawRoundedRect(ctx, uBarX, uBarY, uBarW, uBarH, 6);
          ctx.fill();
          ctx.stroke();

          const uFill = Math.max(4, Math.round((uBarW - 4) * Math.max(0.04, Math.min(1, titleUnlockGoal.pct || 0))));
          ctx.fillStyle = _hexToRgba(titleUnlockGoal.color || '#fbbf24', 0.28);
          ctx.beginPath();
          this._drawRoundedRect(ctx, uBarX + 2, uBarY + 2, uFill, uBarH - 4, 4);
          ctx.fill();

          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = '#f8fafc';
          this._drawFittedText(ctx, `NEXT: ${titleUnlockGoal.title}`, uBarX + 7, uBarY + uBarH * 0.5 + 0.5, uBarW * 0.68, {
            weight: 800,
            maxSize: 8.0,
            fontType: 'mono',
          });
          ctx.textAlign = 'right';
          ctx.fillStyle = titleUnlockGoal.color || '#fbbf24';
          ctx.font = `800 8px ${UI_FONTS.mono}`;
          ctx.fillText(`${uPct}%`, uBarX + uBarW - 7, uBarY + uBarH * 0.5 + 0.5);
          ctx.restore();
        }

        if (Storage.getShowMenuAbilityPreview?.(this._isTouchPlatform())) {
          this._drawAbilityShowcaseRow(ctx, game, stageCx, abilityY, hexR);
        }
      }
    } else if (isLandscapePhone) {
      // Responsive Landscape Phone Hero Hub
      const safeTop = this._getSafeTopInset(8);
      const safeBottomL = this._getSafeBottomInset(10);
      let topRightClearX = this.width - 140;
      const hudRectL = this._getHudControlsRect();
      if (hudRectL && hudRectL.left > 180) topRightClearX = Math.min(topRightClearX, Math.floor(hudRectL.left) - 8);

      // Slim Top Bar
      const compactLand = this.width < 640;
      const topH = 34;
      const pilotW = Math.min(compactLand ? 140 : 176, Math.floor(this.width * (compactLand ? 0.24 : 0.28)));
      drawTopPilotBox(14, safeTop, pilotW, topH);

      const pH = 28;
      const pY = safeTop + 3;
      const pillGapL = compactLand ? 4 : 5;
      let cxPos = topRightClearX;
      const pushPill = (w) => {
        cxPos -= w;
        const rx = cxPos;
        cxPos -= pillGapL;
        return rx;
      };
      const howW = compactLand ? 54 : 68;
      const scoW = compactLand ? 28 : 30;
      const bouW = compactLand ? 60 : 74;
      const camW = compactLand ? 58 : 72;
      if (game.isNativeApp && game.appUpdateAvailable) {
        const updW = compactLand ? 62 : 76;
        this._drawButton(ctx, 'update_sog', pushPill(updW), pY, updW, pH, '⬆ UPDATE', UI_PALETTE.emerald, { variant: 'active', fontSize: 8.6, radius: 7, hitPad: 12 });
      }
      this._drawButton(ctx, 'open_howto', pushPill(howW), pY, howW, pH, compactLand ? '? HELP' : '? HOW TO', UI_PALETTE.emerald, { variant: 'active', fontSize: compactLand ? 8.6 : 9.4, radius: 7 });
      drawTopPill('open_scores', pushPill(scoW), pY, scoW, pH, 'crown', '', UI_PALETTE.amber, false);
      const bX = pushPill(bouW);
      drawTopPill('open_bounties', bX, pY, bouW, pH, 'bounties', claimableBounties > 0 ? `${claimableBounties}★` : 'BOUNTY', claimableBounties > 0 ? UI_PALETTE.emerald : UI_PALETTE.amber, false);
      if (claimableBounties > 0) drawAlertPip(bX + bouW - 3, pY + 3, claimableBounties, '#ff385c');
      const camTopX = pushPill(camW);
      if (camTopX > 14 + pilotW + 6) {
        drawTopPill('open_campaign', camTopX, pY, camW, pH, 'trophy', `${completedCount}/50`, UI_PALETTE.amber, false);
      }
      const coinX = pushPill(88);
      if (coinX > 14 + pilotW + 6) {
        drawTopPill('open_store', coinX, pY, 88, pH, 'coin', scrap.toLocaleString('en-IN'), '#fbbf24', true);
      }

      // Left Menu Column (~44% width)
      const colX = 16;
      const colW = Math.min(286, Math.floor(this.width * 0.44));
      const bodyTop = safeTop + topH + 6;
      const availH = this.height - bodyTop - safeBottomL;
      const logoH = Math.min(60, Math.max(44, Math.floor(availH * 0.22)));
      this._drawHeroLogoWordmark(ctx, colX + colW * 0.5, bodyTop + logoH * 0.5, colW, logoH);

      const chipY = bodyTop + logoH + 3;
      const chipGap = 4;
      const mW = Math.floor((colW - chipGap * 2) * 0.41);
      const dW = Math.floor((colW - chipGap * 2) * 0.28);
      const sW = colW - mW - dW - chipGap * 2;
      this._drawButton(ctx, 'open_mode_select', colX, chipY, mW, 24, `${modeLabel.replace('MODE: ', '')} ▾`, UI_PALETTE.cyan, { variant: 'active', fontSize: 8.2, radius: 6, hitPad: 16 });
      this._drawButton(ctx, 'cycle_difficulty', colX + mW + chipGap, chipY, dW, 24, diffLabel.replace('DIFF: ', ''), diffCol, { variant: 'active', fontSize: 8.0, radius: 6, hitPad: 16 });
      this._drawButton(ctx, 'toggle_quick_loadout', colX + mW + dW + chipGap * 2, chipY, sW, 24, `LOADOUT ${(Storage.getActiveLoadoutSlot?.() ?? 0) + 1} ▾`, UI_PALETTE.amber, { variant: game.titleQuickLoadoutOpen ? 'gold' : 'active', fontSize: 7.4, radius: 6, hitPad: 16 });
      this._setTooltip('open_howto', 'Flight Manual: controls, weapons & ability guide.');
      this._setTooltip('open_scores', 'Hall of Fame: local & global leaderboard top scores.');
      this._setTooltip('open_bounties', 'Daily Bounties: complete objectives for bonus Scrap.');
      this._setTooltip('open_campaign', 'Season Trophies: 50-sector galaxy progression.');
      this._setTooltip('open_store', 'Scrap Credits: open Hangar Store to buy upgrades.');
      this._setTooltip('open_mode_select', 'Game Mode: choose Arcade, Campaign, Survival, Endless, Boss Rush, or Daily.');
      this._setTooltip('cycle_difficulty', 'Threat Level: Cadet -> Easy -> Normal -> Hard -> Nightmare.');
      this._setTooltip('toggle_quick_loadout', 'Loadout Profile: switch ship class, weapon preset & slot.');

      const playY = chipY + 28;
      const playH = Math.min(48, Math.max(38, Math.floor(availH * 0.17)));
      const campHighestL = Storage.getCampaignProgress?.().highestUnlockedLevel || 1;
      if (hasResume) {
        const rw = Math.floor((colW - 6) * 0.5);
        drawPlayCta('resume_suspended', colX, playY, rw, playH, `RESUME W${resumeWave}`, UI_PALETTE.emerald);
        drawPlayCta('start', colX + rw + 6, playY, colW - rw - 6, playH, 'PLAY', UI_PALETTE.cyan);
      } else if (campHighestL > 1 && curMode === 'campaign') {
        const rw = Math.floor((colW - 6) * 0.52);
        drawPlayCta('start_campaign_level', colX, playY, rw, playH, `RESUME L${game.campaignLevel || campHighestL}`, UI_PALETTE.emerald);
        drawPlayCta('start', colX + rw + 6, playY, colW - rw - 6, playH, 'PLAY', UI_PALETTE.cyan, { isSecondary: true });
      } else if (campHighestL > 1) {
        const rw = Math.floor((colW - 6) * 0.52);
        drawPlayCta('start', colX, playY, rw, playH, 'PLAY', UI_PALETTE.cyan);
        drawPlayCta('start_campaign_level', colX + rw + 6, playY, colW - rw - 6, playH, `CAMPAIGN L${game.campaignLevel || campHighestL}`, UI_PALETTE.emerald, { isSecondary: true });
      } else {
        drawPlayCta('start', colX, playY, colW, playH, 'PLAY', UI_PALETTE.cyan);
      }

      const gridTop = playY + playH + 6;
      const gGap = 5;
      const gBtnW = Math.floor((colW - gGap) / 2);
      const gBtnH = Math.min(44, Math.max(28, Math.floor((this.height - gridTop - safeBottomL - 10) / 2)));
      this._drawCommandMenuItem(ctx, 'open_hangar', colX, gridTop, gBtnW, gBtnH, 'HANGAR', 'hangar', '#42ff9e', this.hoveredButtonId === 'open_hangar', 'SKINS & WEAPONS');
      if (affordableCount > 0) drawAlertPip(colX + gBtnW - 4, gridTop + 4, '!', UI_PALETTE.emerald);
      this._drawCommandMenuItem(ctx, 'open_campaign', colX + gBtnW + gGap, gridTop, gBtnW, gBtnH, 'SECTORS', 'missions', '#38e8ff', this.hoveredButtonId === 'open_campaign', '50 SECTORS');
      this._drawCommandMenuItem(ctx, 'open_upgrades', colX, gridTop + gBtnH + gGap, gBtnW, gBtnH, 'UPGRADES', 'upgrades', '#38e8ff', this.hoveredButtonId === 'open_upgrades', 'PERKS & CORES');
      this._drawCommandMenuItem(ctx, 'open_settings', colX + gBtnW + gGap, gridTop + gBtnH + gGap, gBtnW, gBtnH, 'SETTINGS', 'settings', '#38e8ff', this.hoveredButtonId === 'open_settings', 'CONTROLS & VFX');

      // Right Hero Stage
      const rLeft = colX + colW + 14;
      const rW = this.width - rLeft - 14;
      const rCx = rLeft + rW * 0.52;
      const hexR = Math.min(26, Math.max(20, Math.floor(availH * 0.09)));
      const abY = this.height - hexR - Math.max(16, safeBottomL + 8);
      const shCy = bodyTop + (abY - hexR - bodyTop) * 0.48;
      this._drawHeroShowcaseFighter(ctx, game, rCx, shCy, Math.min(0.98, Math.max(0.62, rW / 380)));
      this._drawAbilityShowcaseRow(ctx, game, rCx, abY, hexR);
    } else {
      // Responsive Mobile Portrait Hero Hub (Winged Crest + Emerald/Orange Twin CTAs + Hangar + 3-Col + Hex Row)
      const cx = this.width / 2;
      const tallPortrait = this.height >= 700;
      const safeTopBase = this._getSafeTopInset(10);
      const safeTop = tallPortrait ? safeTopBase + 22 : safeTopBase;
      const safeBottomP = this._getSafeBottomInset(12);
      const colW = Math.min(392, this.width - 20);
      const colX = Math.floor(cx - colW * 0.5);
      const compact = this.height < 640;

      // Upper-Right Quick Audio Icon (and native Update chip) on tall portrait (Settings lives cleanly in grid below)
      if (tallPortrait) {
        const qY = safeTopBase;
        if (game.isNativeApp && game.appUpdateAvailable) {
          this._drawButton(ctx, 'update_sog', colX + colW - 104, qY, 72, 22, '⬆ UPDATE', UI_PALETTE.emerald, { variant: 'active', fontSize: 8.2, radius: 6, hitPad: 14 });
        }
        this._drawButton(ctx, 'toggle_sfx', colX + colW - 26, qY, 26, 22, game.sound?.muted ? '🔇' : '🔊', game.sound?.muted ? '#64748b' : UI_PALETTE.cyan, { variant: 'secondary', fontSize: 10.5, radius: 6, hitPad: 14 });
      } else if (game.isNativeApp && game.appUpdateAvailable) {
        this._drawButton(ctx, 'update_sog', colX, safeTopBase, 76, 22, '⬆ UPDATE', UI_PALETTE.emerald, { variant: 'active', fontSize: 8.2, radius: 6, hitPad: 14 });
      }

      // Top Slim Bar: Pilot Box + Gold Coin + Trophy + Crown
      const topH = compact ? 34 : 40;
      const crownW = colW < 312 ? 30 : 34;
      const troW = colW < 312 ? 56 : 68;
      const pilotW = Math.min(148, Math.floor(colW * 0.39));
      drawTopPilotBox(colX, safeTop, pilotW, topH);

      const pH = compact ? 28 : 32;
      const pY = safeTop + Math.floor((topH - pH) * 0.5);
      const pillGap = 4;
      const coinX = colX + pilotW + pillGap;
      const troX = colX + colW - crownW - pillGap - troW;
      const coinW = Math.max(48, troX - pillGap - coinX);
      drawTopPill('open_store', coinX, pY, coinW, pH, 'coin', scrap.toLocaleString('en-IN'), '#fbbf24', true);
      drawTopPill('open_campaign', troX, pY, troW, pH, 'trophy', `${completedCount}/50`, UI_PALETTE.amber, false);
      drawTopPill('open_scores', colX + colW - crownW, pY, crownW, pH, 'crown', '', UI_PALETTE.amber, false);
      this._setTooltip('open_badges', 'Pilot Rank & Badges: track XP rank, achievements & trails.');
      this._setTooltip('open_store', 'Scrap Credits: tap to open Hangar Store & unlock weapons.');
      this._setTooltip('open_campaign', '50-Sector Progress: view galaxy map, stars & practice mode.');
      this._setTooltip('open_scores', 'Local Top Pilots: view personal best scores saved on this device.');

      // Subtle Cosmic Sector Telemetry tag beneath right header bar on tall viewports
      if (tallPortrait) {
        ctx.save();
        ctx.textAlign = 'right';
        ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
        this._drawFittedText(ctx, `SECTOR ${String(game.campaignLevel || 1).padStart(2, '0')} • ${curMode.toUpperCase()}`, colX + colW - 2, safeTop + topH + 8, colW - 8, {
          weight: 700,
          maxSize: 7.8,
          fontType: 'mono',
        });
        ctx.restore();
      }

      const showPortraitInstallChip = Boolean(game.pwaInstallAvailable && !game.pwaInstallBannerDismissed && (Storage.shouldShowInstallChip?.() ?? !Storage.isInstallBannerDismissed?.()));
      const logoTop = safeTop + topH + (tallPortrait ? 14 : compact ? 6 : 10);
      const logoH = compact ? 50 : 66;
      // Portrait 3/4 Interceptor Showcase (tappable into Hangar; radial scrim keeps logo legible)
      this.buttons.push({ id: 'open_hangar', x: colX, y: logoTop, w: colW, h: logoH });
      this._drawHeroShowcaseFighter(ctx, game, cx + 32, logoTop + logoH * 0.48, compact ? 0.58 : 0.72, { alpha: 0.46 });
      ctx.save();
      ctx.fillStyle = 'rgba(5, 10, 22, 0.38)';
      this._drawChamferRect(ctx, colX, logoTop - 2, colW, logoH + 4, 12);
      ctx.fill();
      ctx.restore();
      this._drawHeroLogoWordmark(ctx, cx, logoTop + logoH * 0.5, colW - (showPortraitInstallChip ? 34 : 0), logoH);
      if (showPortraitInstallChip) {
        this._drawButton(ctx, 'install_pwa', colX + colW - 30, logoTop + 2, 30, 26, '📲', UI_PALETTE.cyan, { variant: 'active', fontSize: 12, radius: 8, hitPad: 14 });
        this._setTooltip('install_pwa', 'Install App for offline fullscreen play.');
      }

      // Primary Hero CTA Bar (Full-width 52px obvious Play/Continue) + calm outline Secondary below
      const playY = logoTop + logoH + (compact ? 6 : 8);
      const playH = 52;
      const secH = compact ? 32 : 34;
      const secY = playY + playH + 6;
      const campHighestP = Storage.getCampaignProgress?.().highestUnlockedLevel || 1;
      const sectorLvl = game.campaignLevel || campHighestP;
      if (hasResume) {
        drawPlayCta('resume_suspended', colX, playY, colW, playH, `CONTINUE W${resumeWave}`, UI_PALETTE.emerald);
        drawPlayCta('start', colX, secY, colW, secH, 'ARCADE RUN', UI_PALETTE.cyan, { isSecondary: true });
      } else if (campHighestP > 1) {
        drawPlayCta('start_campaign_level', colX, playY, colW, playH, `CONTINUE S${sectorLvl}`, UI_PALETTE.emerald);
        drawPlayCta('start', colX, secY, colW, secH, 'ARCADE RUN', UI_PALETTE.cyan, { isSecondary: true });
      } else if ((career.totalRuns || 0) === 0) {
        drawPlayCta('quick_start_campaign', colX, playY, colW, playH, 'QUICK PLAY', UI_PALETTE.emerald);
        drawPlayCta('start', colX, secY, colW, secH, 'ARCADE RUN', UI_PALETTE.cyan, { isSecondary: true });
      } else {
        const soloLbl = curMode === 'standard' ? 'ARCADE RUN' : curMode === 'campaign' ? 'CAMPAIGN' : 'PLAY';
        drawPlayCta('start', colX, playY, colW, playH, soloLbl, UI_PALETTE.cyan);
      }

      // Demoted Mode / Difficulty / Loadout strip below Play (10px clear separation)
      const hasSecRow = hasResume || campHighestP > 1 || (career.totalRuns || 0) === 0;
      const mpGap = 6;
      const mpW = Math.floor((colW - mpGap * 2) / 3);
      const mpH = compact ? 32 : 34;
      const mpY = playY + playH + (hasSecRow ? secH + (compact ? 14 : 16) : (compact ? 10 : 12));
      this._drawButton(ctx, 'open_mode_select', colX, mpY, mpW, mpH, `${modeLabel.replace('MODE: ', '')} ▾`, UI_PALETTE.cyan, { variant: 'active', fontSize: 8.6, radius: 7, hitPad: 14 });
      this._drawButton(ctx, 'cycle_difficulty', colX + mpW + mpGap, mpY, mpW, mpH, `${diffLabel.replace('DIFF: ', '')}`, diffCol, { variant: 'secondary', fontSize: 8.4, radius: 7, hitPad: 14 });
      this._drawButton(ctx, 'toggle_quick_loadout', colX + (mpW + mpGap) * 2, mpY, colW - (mpW + mpGap) * 2, mpH, `LOADOUT ${(Storage.getActiveLoadoutSlot?.() ?? 0) + 1}`, UI_PALETTE.amber, { variant: game.titleQuickLoadoutOpen ? 'gold' : 'secondary', fontSize: 7.8, radius: 7, hitPad: 14 });
      this._setTooltip('open_mode_select', 'Game Mode: choose Arcade, Campaign, Survival, Endless, Boss Rush, or Daily.');
      this._setTooltip('cycle_difficulty', 'Threat Level: Cadet -> Easy -> Normal -> Hard -> Nightmare.');
      this._setTooltip('toggle_quick_loadout', 'Loadout Profile: switch ship class, weapon preset & slot.');
      const pBest = Storage.getBestScore?.() || 0;
      ctx.save();
      ctx.textAlign = 'center';
      if (pBest >= 500) {
        const pDaily = Storage.getDailyRankInfo?.(pBest) || { rankPos: 0 };
        const pGrade = pBest >= 25000 ? 'S' : pBest >= 12000 ? 'A' : pBest >= 5000 ? 'B' : pBest >= 1500 ? 'C' : 'D';
        const pTodayStr = pDaily.rankPos > 0 ? ` • #${pDaily.rankPos} TODAY` : '';
        const streakSt = Storage.getDailyStreak?.();
        const streakTag = streakSt?.streak >= 1 ? ` • 🔥D${streakSt.streak}` : '';
        ctx.fillStyle = '#7df9ff';
        this._drawFittedText(ctx, `BEST: ${pBest.toLocaleString('en-IN')} • RANK ${pGrade}${pTodayStr}${streakTag}`, cx, mpY + mpH + 8, colW - 12, { weight: 700, maxSize: 7.5, fontType: 'mono' });
      } else {
        ctx.fillStyle = 'rgba(148, 163, 184, 0.78)';
        this._drawFittedText(ctx, 'PLAY TO SET YOUR FIRST BEST', cx, mpY + mpH + 8, colW - 12, { weight: 700, maxSize: 7.4, fontType: 'mono' });
      }
      ctx.restore();

      // Main Navigation Grid across Portrait Phones: Hangar + Sectors / Upgrades / Settings
      const gTop = mpY + mpH + (compact ? 14 : 18);
      const gGap = compact ? 5 : 7;
      const heroCardH = compact ? 42 : 44;
      const triW = Math.floor((colW - gGap * 2) / 3);
      const triH = compact ? 40 : 42;
      const titleNextGoalMob = Storage.getNextUnlockGoal?.();
      const hangarMobSub = titleNextGoalMob
        ? `NEXT: ${String(titleNextGoalMob.title || '').toUpperCase()} (${Math.round(Math.max(0, Math.min(1, titleNextGoalMob.pct || 0)) * 100)}%)`
        : ((career.totalRuns || 0) === 0 ? 'SHIPS · WEAPONS · PERKS' : 'WEAPONS · SKINS · CORES');
      this._drawCommandMenuItem(ctx, 'open_hangar', colX, gTop, colW, heroCardH, 'HANGAR', 'hangar', '#42ff9e', this.hoveredButtonId === 'open_hangar', hangarMobSub);
      if (titleNextGoalMob) {
        const mp = Math.max(0.04, Math.min(1, titleNextGoalMob.pct || 0));
        ctx.fillStyle = 'rgba(255, 255, 255, 0.10)';
        ctx.fillRect(colX + 12, gTop + heroCardH - 4, colW - 24, 2.2);
        ctx.fillStyle = titleNextGoalMob.ready ? UI_PALETTE.emerald : (titleNextGoalMob.color || '#fbbf24');
        ctx.fillRect(colX + 12, gTop + heroCardH - 4, Math.max(8, (colW - 24) * mp), 2.2);
      }
      if (affordableCount > 0) drawAlertPip(colX + colW - 6, gTop + 6, '!', UI_PALETTE.emerald);
      const row2Y = gTop + heroCardH + gGap;
      const portStars = Storage.getTotalCampaignStars?.() || 0;
      const isCadetCalmHome = (career.totalRuns || 0) === 0;
      if (isCadetCalmHome) {
        ctx.save();
        ctx.globalAlpha = 0.84;
      }
      this._drawCommandMenuItem(ctx, 'open_campaign', colX, row2Y, triW, triH, 'SECTORS', 'missions', '#38e8ff', this.hoveredButtonId === 'open_campaign', portStars > 0 ? `50 SEC • ★${portStars}` : '50 SECTORS');
      this._drawCommandMenuItem(ctx, 'open_upgrades', colX + triW + gGap, row2Y, triW, triH, 'UPGRADES', 'upgrades', '#38e8ff', this.hoveredButtonId === 'open_upgrades', 'PERKS');
      this._drawCommandMenuItem(ctx, 'open_settings', colX + (triW + gGap) * 2, row2Y, colW - (triW + gGap) * 2, triH, 'SETTINGS', 'settings', '#38e8ff', this.hoveredButtonId === 'open_settings', 'VFX & HUD');
      const cardsBottomY = row2Y + triH;

      const utilY = cardsBottomY + (compact ? 6 : 8);
      const utilH = 44;
      const utilSubW = Math.floor((colW - gGap) / 2);
      this._drawDeckMenuButton(
        ctx,
        'open_bounties',
        colX,
        utilY,
        utilSubW,
        utilH,
        claimableBounties > 0 ? `DAILY (${claimableBounties}★) ›` : 'DAILY ›',
        claimableBounties > 0 ? UI_PALETTE.emerald : UI_PALETTE.amber,
        claimableBounties > 0 || this.hoveredButtonId === 'open_bounties'
      );
      if (claimableBounties > 0) drawAlertPip(colX + utilSubW - 4, utilY + 4, claimableBounties, '#ff385c');
      this._drawDeckMenuButton(ctx, 'open_howto', colX + utilSubW + gGap, utilY, colW - utilSubW - gGap, utilH, '? HOW TO PLAY ›', UI_PALETTE.emerald, true);
      if (isCadetCalmHome) {
        ctx.restore();
      }

      // Keep first-launch footer quiet (single concise tagline only when space cleanly permits)
      const abTop = utilY + utilH + (compact ? 14 : 18);
      const hexR = compact ? 20 : 22;
      const footY = this.height - Math.max(14, safeBottomP + 4);
      if (Storage.getShowMenuAbilityPreview?.(false) && abTop + hexR * 2 + 22 <= footY - 14) {
        this._drawAbilityShowcaseRow(ctx, game, cx, abTop + hexR, hexR);
      }

      if ((career.totalRuns || 0) === 0) {
        ctx.save();
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
        this._drawFittedText(ctx, 'DEFEND THE GALAXY', cx, footY, Math.min(130, colW * 0.52), {
          weight: 700,
          maxSize: 9.0,
          fontType: 'display',
        });
        ctx.restore();
      }
    }

    // Clickable Main Menu Version & What's New pill (always shows compact vX.Y.Z as earlier)
    const verNum = String(game.appUpdateCurrentVersion || '1.2.54').replace(/^v/i, '');
    const seenVerNotes = Storage.getSeenPatchNotesVersion?.() === verNum;
    const verLabel = `v${verNum} • WHAT'S NEW`;
    const verW = 104;
    const verH = 18;
    const verCandidates = [
      { x: 8, y: this.height - verH - 4 },
      { x: this.width - verW - 8, y: this.height - verH - 4 },
    ];
    const hasCollision = (rx, ry, rw, rh) => this.buttons.some((b) => (
      rx - 4 < b.x + b.w &&
      rx + rw + 4 > b.x &&
      ry - 4 < b.y + b.h &&
      ry + rh + 4 > b.y
    ));
    const freeSpot = !seenVerNotes
      ? verCandidates.find((c) => c.x >= 4 && c.y >= 4 && !hasCollision(c.x, c.y, verW, verH))
      : null;
    if (freeSpot) {
      this.buttons.push({ id: 'open_patch_notes', x: freeSpot.x, y: freeSpot.y, w: verW, h: verH, hitPad: 10 });
      const verHov = this.hoveredButtonId === 'open_patch_notes';
      ctx.save();
      ctx.fillStyle = verHov ? 'rgba(18, 38, 72, 0.88)' : 'rgba(8, 16, 36, 0.64)';
      ctx.strokeStyle = verHov ? 'rgba(56, 242, 255, 0.72)' : 'rgba(148, 163, 184, 0.28)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      this._drawRoundedRect(ctx, freeSpot.x, freeSpot.y, verW, verH, 6);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `700 8px ${UI_FONTS.mono}`;
      ctx.fillStyle = verHov ? '#38f2ff' : 'rgba(186, 230, 253, 0.78)';
      ctx.fillText(verLabel, freeSpot.x + verW * 0.5, freeSpot.y + verH * 0.5);
      ctx.restore();
      this._setTooltip('open_patch_notes', `View v${verNum} release notes & gameplay clarity updates.`);
    } else {
      ctx.save();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = `700 8px ${UI_FONTS.mono}`;
      ctx.fillStyle = 'rgba(186, 230, 253, 0.72)';
      ctx.fillText(`v${verNum}`, 8, this.height - Math.max(9, (this._getSafeBottomInset?.(6) || 6)));
      ctx.restore();
    }

    // Non-blocking First-Launch Quick-Start Strip (H1) — hidden once skipped or any tutorial completed
    if (
      !game.titleSubscreen &&
      !game.titleQuickLoadoutOpen &&
      !game.titleModeSelectOpen &&
      !game.titleAbilityInfo &&
      !game._titleOnboardingDismissed &&
      !Storage.isTutorialCompleted?.() &&
      !Storage.getHideMoveGesture?.() &&
      !Storage.hasSeenTouchOverlay?.() &&
      (career.totalRuns || 0) === 0 &&
      this.height >= 420
    ) {
      const isWideTitle = this.width >= 820 && this.height >= 420;
      const wideMenuRight = Math.min(44, Math.max(24, Math.floor(this.width * 0.03))) + Math.min(288, Math.max(236, Math.floor(this.width * 0.25))) + 24;
      const wideStageW = this.width - wideMenuRight - 24;
      const obW = isWideTitle && wideStageW >= 260 ? Math.min(wideStageW - 12, 460) : Math.min(this.width - 24, 520);
      const obH = 30;
      const obX = isWideTitle && wideStageW >= 260
        ? Math.floor(wideMenuRight + (wideStageW - obW) * 0.52)
        : Math.floor((this.width - obW) * 0.5);
      const obY = isWideTitle && wideStageW >= 260
        ? Math.max(58, (this._getSafeTopInset?.(12) || 12) + 46)
        : (this._isTouchPlatform() ? this.height - obH - this._getSafeBottomInset(24) : this.height - 46);
      ctx.save();
      ctx.fillStyle = 'rgba(5, 16, 38, 0.94)';
      ctx.strokeStyle = UI_PALETTE.emerald;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      this._drawRoundedRect(ctx, obX, obY, obW, obH, 8);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#d1fae5';
      this._drawFittedText(ctx, '★ 1. STEER  •  2. AUTO-FIRE ON  •  3. DASH & ATOM  •  4. SURVIVE WAVES', obX + 10, obY + obH * 0.5, obW - 64, {
        weight: 800,
        maxSize: 9.0,
        fontType: 'mono',
      });
      ctx.restore();
      this._drawButton(ctx, 'dismiss_title_onboarding', obX + obW - 48, obY + 3, 44, obH - 6, 'SKIP', '#94a3b8', {
        variant: 'secondary',
        fontSize: 8.2,
        radius: 6,
        hitPad: 12,
      });
    }

    // Collapsible Pre-Launch Quick-Loadout Drawer
    if (game.titleQuickLoadoutOpen) {
      this.buttons = [];
      ctx.fillStyle = 'rgba(4, 7, 16, 0.78)';
      ctx.fillRect(0, 0, this.width, this.height);
      const qW = Math.min(360, this.width - 20);
      const qH = Math.min(256, this.height - 24);
      const qX = Math.floor((this.width - qW) / 2);
      const qY = Math.floor((this.height - qH) / 2);
      this.buttons.push({ id: 'quick_loadout_backdrop', x: 0, y: 0, w: this.width, h: this.height, hitPad: 0 });
      this.buttons.push({ id: 'quick_loadout_card', x: qX, y: qY, w: qW, h: qH, hitPad: 0 });
      this._drawGlassPanel(ctx, qX, qY, qW, qH, UI_PALETTE.amber);

      const qShip = SHIP_IDENTITIES[game.shipIdentityId || 'interceptor'] || SHIP_IDENTITIES.interceptor;
      const qLoadout = Storage.getHangarLoadout?.() || { weapon: 'standard' };
      const qCatWep = (Storage.HANGAR_CATALOG?.weapons || []).find((m) => m.id === qLoadout.weapon)?.name || 'STANDARD';
      const qSlot = Storage.getActiveLoadoutSlot?.() ?? 0;

      this._drawFleetDockHeader(ctx, qX, qY, qW, 40, {
        title: 'QUICK LOADOUT',
        subBadge: `◆ ${qShip.name.toUpperCase()} • ${qCatWep.toUpperCase()}`,
        rightText: '',
        rightAccent: UI_PALETTE.cyanBright,
        accent: UI_PALETTE.amber,
      });
      this._drawButton(ctx, 'close_quick_loadout', qX + qW - 36, qY + 7, 28, 26, '✕', '#94a3b8', {
        variant: 'secondary',
        fontSize: 11,
        radius: 7,
        hitPad: 12,
      });

      const inX = qX + 14;
      const inW = qW - 28;
      const slGap = 6;
      const slW = Math.floor((inW - slGap * 2) / 3);
      const row1Y = qY + 50;
      const slotIcons = ['weapons', 'dash', 'passives'];
      for (let s = 0; s < 3; s++) {
        const bx = inX + s * (slW + slGap);
        this._drawButton(ctx, `hangar_slot_${s}`, bx, row1Y, slW, 28, `SLOT ${s + 1}`, s === qSlot ? UI_PALETTE.cyan : '#64748b', {
          variant: s === qSlot ? 'active' : 'secondary',
          fontSize: 9.4,
          radius: 7,
        });
        this._drawTabGlyphIcon(ctx, slotIcons[s], bx + 13, row1Y + 14, 5.2, s === qSlot ? UI_PALETTE.cyanBright : '#94a3b8');
      }

      const archetypes = Storage.BUILD_ARCHETYPES || [];
      const prGap = 6;
      const prW = Math.floor((inW - prGap) / 2);
      const row2Y = row1Y + 36;
      for (let i = 0; i < archetypes.length && i < 4; i++) {
        const ar = archetypes[i];
        const px = inX + (i % 2) * (prW + prGap);
        const py = row2Y + Math.floor(i / 2) * 32;
        this._drawButton(ctx, `hangar_preset_${ar.id}`, px, py, prW, 27, ar.name, ar.accent || UI_PALETTE.amber, {
          variant: 'secondary',
          fontSize: 8.8,
          radius: 8,
        });
      }

      const botY = qY + qH - 42;
      const bHalfW = Math.floor((inW - 8) / 2);
      this._drawButton(ctx, 'cycle_ship', inX, botY, bHalfW, 30, `CLASS: ${qShip.name.slice(0, 7)}`, qShip.accent || UI_PALETTE.cyan, {
        variant: 'active',
        fontSize: 9.4,
        radius: 9,
      });
      this._drawButton(ctx, 'close_quick_loadout', inX + bHalfW + 8, botY, inW - bHalfW - 8, 30, '✓ READY', UI_PALETTE.emerald, {
        variant: 'solid_cyan',
        fontSize: 10.5,
        radius: 9,
      });
    }

    // Visual Mode & Difficulty Selector Modal (with backdrop dismiss, X close, Save + Confirm & Launch CTA)
    if (game.titleModeSelectOpen) {
      this.buttons = [];
      ctx.fillStyle = 'rgba(4, 7, 16, 0.84)';
      ctx.fillRect(0, 0, this.width, this.height);
      const mW = Math.min(540, this.width - 20);
      const isShortMode = this.height < 480;
      const mH = Math.min(isShortMode ? 330 : 420, this.height - 20);
      const mX = Math.floor((this.width - mW) / 2);
      const mY = Math.floor((this.height - mH) / 2);
      this.buttons.push({ id: 'mode_select_backdrop', x: 0, y: 0, w: this.width, h: this.height, hitPad: 0 });
      this.buttons.push({ id: 'mode_select_card', x: mX, y: mY, w: mW, h: mH, hitPad: 0 });
      this._drawGlassPanel(ctx, mX, mY, mW, mH, UI_PALETTE.cyan);

      this._drawFleetDockHeader(ctx, mX, mY, mW, isShortMode ? 36 : 44, {
        title: isShortMode ? 'MISSION MODE' : 'MISSION MODE & THREAT LEVEL',
        subBadge: '◆ DEPLOYMENT BRIEFING',
        rightText: '',
        rightAccent: diffCol,
        accent: UI_PALETTE.cyan,
      });
      this._drawButton(ctx, 'close_mode_select_x', mX + mW - 38, mY + (isShortMode ? 5 : 8), 28, 28, '✕', '#cbd5e1', {
        variant: 'secondary',
        fontSize: 12,
        radius: 7,
        hitPad: 12,
      });

      const modeCards = [
        { id: 'standard', name: 'ARCADE', sub: 'Classic endless arcade waves & bosses', mult: '100% PTS', col: UI_PALETTE.cyan },
        { id: 'campaign', name: `CAMPAIGN (LV ${game.campaignLevel || 1})`, sub: '50 sectors across 5 cosmic worlds', mult: 'STORY', col: UI_PALETTE.violet },
        { id: 'survival', name: 'SURVIVAL', sub: 'Endurance clock; repair beacons every 45s', mult: 'ENDURANCE', col: '#fb923c' },
        { id: 'endless', name: 'ENDLESS DRIFT', sub: 'Scaling void swarm endurance run', mult: '125% PTS', col: UI_PALETTE.emerald },
        { id: 'boss_rush', name: 'BOSS RUSH', sub: 'Back-to-back dreadnought encounters', mult: '150% PTS', col: UI_PALETTE.amber },
        { id: 'daily', name: 'DAILY OPS', sub: 'Seeded mutator challenge run', mult: 'DAILY ★', col: UI_PALETTE.magenta },
      ];
      const inX = mX + 14;
      const inW = mW - 28;
      const cols = mW >= 430 ? 3 : 2;
      const cGap = 7;
      const cardW = Math.floor((inW - cGap * (cols - 1)) / cols);
      const gridTop = mY + (isShortMode ? 38 : 48);
      const diffStripH = isShortMode ? 68 : 82;
      const gridH = Math.max(88, mH - (gridTop - mY) - diffStripH - 52);
      const rows = Math.ceil(modeCards.length / cols);
      const cardH = Math.min(82, Math.floor((gridH - cGap * (rows - 1)) / rows));

      for (let i = 0; i < modeCards.length; i++) {
        const mc = modeCards[i];
        const col = i % cols;
        const row = Math.floor(i / cols);
        const cxCard = inX + col * (cardW + cGap);
        const cyCard = gridTop + row * (cardH + cGap);
        const isSel = curMode === mc.id;
        const cid = `select_mode_${mc.id}`;
        this.buttons.push({ id: cid, x: cxCard, y: cyCard, w: cardW, h: cardH });
        const isHov = this.hoveredButtonId === cid;
        ctx.save();
        ctx.fillStyle = isSel ? _hexToRgba(mc.col, 0.24) : isHov ? 'rgba(20, 38, 72, 0.92)' : UI_PALETTE.cardBg;
        ctx.strokeStyle = isSel ? mc.col : isHov ? _hexToRgba(mc.col, 0.72) : UI_PALETTE.hairline;
        ctx.lineWidth = isSel ? 1.8 : 1.1;
        this._drawChamferRect(ctx, cxCard, cyCard, cardW, cardH, 8);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = mc.col;
        ctx.fillRect(cxCard + 6, cyCard + 8, 3, Math.max(8, cardH - 16));
        ctx.textAlign = 'left';
        ctx.fillStyle = isSel ? '#ffffff' : mc.col;
        this._drawFittedText(ctx, mc.name, cxCard + 14, cyCard + Math.max(12, cardH * 0.28), cardW - 56, {
          weight: 900,
          maxSize: isShortMode ? 9.2 : 10.6,
          fontType: 'display',
        });
        ctx.textAlign = 'right';
        ctx.fillStyle = isSel ? UI_PALETTE.emerald : UI_PALETTE.amber;
        this._drawFittedText(ctx, isSel ? '✓ ACTIVE' : mc.mult, cxCard + cardW - 8, cyCard + Math.max(12, cardH * 0.28), 46, {
          weight: 800,
          maxSize: 7.8,
          fontType: 'mono',
        });
        ctx.textAlign = 'left';
        ctx.fillStyle = UI_PALETTE.textSub;
        this._drawFittedText(ctx, mc.sub, cxCard + 14, cyCard + cardH * 0.68, cardW - 22, {
          weight: 600,
          maxSize: isShortMode ? 7.8 : 8.6,
          fontType: 'body',
        });
        ctx.restore();
      }

      // Difficulty Tier Selector Underline Strip
      const diffTop = mY + mH - diffStripH - 48;
      ctx.textAlign = 'left';
      ctx.fillStyle = UI_PALETTE.textMuted;
      ctx.font = `800 9px ${UI_FONTS.mono}`;
      ctx.fillText('THREAT DIFFICULTY:', inX, diffTop + 8);
      const diffs = [
        { id: 'easy', label: 'EASY (80%)', short: 'EASY', color: UI_PALETTE.emerald },
        { id: 'normal', label: 'NORMAL (100%)', short: 'NORMAL', color: UI_PALETTE.cyan },
        { id: 'hard', label: 'HARD (135%)', short: 'HARD', color: UI_PALETTE.amber },
        { id: 'nightmare', label: 'NIGHTMARE (175%)', short: 'NIGHTMARE', color: UI_PALETTE.coral },
      ];
      this._drawUnderlineTabs(ctx, diffs, inX, diffTop + 17, inW, isShortMode ? 26 : 32, curDiff, 'select_diff_', {
        fontSize: mW < 420 ? 8.2 : 9.2,
        compactLabels: mW < 400,
      });

      const footBtnY = mY + mH - 44;
      const saveW = Math.floor((inW - 8) * 0.42);
      this._drawButton(ctx, 'close_mode_select', inX, footBtnY, saveW, 34, '✓ APPLY', UI_PALETTE.cyan, {
        variant: 'active',
        fontSize: 10.5,
        radius: 9,
        hitPad: 16,
      });
      this._drawButton(ctx, 'confirm_mode_launch', inX + saveW + 8, footBtnY, inW - saveW - 8, 34, '▶ CONFIRM MISSION SETTINGS', UI_PALETTE.emerald, {
        variant: 'solid_cyan',
        fontSize: mW < 380 ? 9.5 : 11.2,
        radius: 9,
        hitPad: 16,
      });
    }

    if (game.titlePatchNotesOpen && !game.titleModeSelectOpen && !game.titleQuickLoadoutOpen) {
      this._renderPatchNotesModal(ctx, game);
    }

    if (game.titleAbilityInfo && !game.titleModeSelectOpen && !game.titleQuickLoadoutOpen) {
      this.buttons = [];
      ctx.fillStyle = 'rgba(4, 7, 16, 0.78)';
      ctx.fillRect(0, 0, this.width, this.height);
      const abDefs = {
        atom: {
          title: '⚛ ATOM WARHEAD',
          sub: 'SURVIVAL DOME & BULLET SWEEPER',
          col: '#a855f7',
          key: this._isTouchPlatform() ? 'BOTTOM-RIGHT ATOM BUTTON' : 'SPACE / E KEY',
          stats: '1 CHARGE W1-4  •  1.8s INVULN DOME  •  COUNTERS DOOMSDAY BOMB',
          tip: 'Detonates an electromagnetic pulse that erases nearby enemy bullets and protects your hull during boss super-attacks.',
        },
        tsar: {
          title: '☢ TSAR BOMBA',
          sub: 'KILL-CHARGED SUPERWEAPON',
          col: '#ff5c38',
          key: this._isTouchPlatform() ? 'TSAR BUTTON (WHEN CHARGED)' : 'T KEY',
          stats: 'CHARGED BY ENEMY KILLS  •  BREAKS BOSS ARMOR & SHIELDS',
          tip: 'Launches an orbital thermonuclear strike across the sector, shattering heavy elites and exposing boss cores.',
        },
        dash: {
          title: '💨 PHASE DASH',
          sub: 'EVASIVE WARP & BULLET CANCEL',
          col: '#38f2ff',
          key: this._isTouchPlatform() ? 'DOUBLE-TAP OR DASH BUTTON' : 'SHIFT / RIGHT-CLICK',
          stats: '2 CHARGES  •  BRIEF INVULNERABILITY  •  GRAZE BULLETS FOR SCORE',
          tip: 'Phase through dense bullet curtains without taking hull damage. Leaving wake upgrades boosts shockwave damage.',
        },
      };
      const info = abDefs[game.titleAbilityInfo] || abDefs.atom;
      const aW = Math.min(390, this.width - 24);
      const aH = Math.min(220, this.height - 28);
      const aX = Math.floor((this.width - aW) * 0.5);
      const aY = Math.floor((this.height - aH) * 0.5);
      this._drawGlassPanel(ctx, aX, aY, aW, aH, info.col);
      this._drawFleetDockHeader(ctx, aX, aY, aW, 42, {
        title: info.title,
        subBadge: `◆ ${info.sub}`,
        rightText: 'ABILITY INFO',
        rightAccent: info.col,
        accent: info.col,
      });
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fde68a';
      this._drawFittedText(ctx, `TRIGGER: ${info.key}`, aX + aW * 0.5, aY + 64, aW - 28, { weight: 800, maxSize: 10.2, fontType: 'mono' });
      ctx.fillStyle = '#67e8f9';
      this._drawFittedText(ctx, info.stats, aX + aW * 0.5, aY + 88, aW - 28, { weight: 700, maxSize: 8.6, fontType: 'mono' });
      ctx.fillStyle = '#cbd5e1';
      this._drawFittedText(ctx, info.tip, aX + aW * 0.5, aY + 124, aW - 32, { weight: 600, maxSize: 9.2, fontType: 'body' });
      ctx.restore();
      this._drawButton(ctx, 'close_ability_info', aX + 18, aY + aH - 44, aW - 36, 32, '✓ GOT IT', info.col, {
        variant: 'solid_cyan',
        fontSize: 11,
        radius: 9,
        hitPad: 14,
      });
    }

    if (game.appUpdateModalOpen && game.appUpdateAvailable) {
      this._renderAppUpdateModal(ctx, game);
    }

    ctx.restore();
  }

  _renderPatchNotesModal(ctx, game) {
    this.buttons = [];
    ctx.save();
    ctx.fillStyle = 'rgba(4, 7, 16, 0.84)';
    ctx.fillRect(0, 0, this.width, this.height);

    const pW = Math.min(460, this.width - 22);
    const pH = Math.min(340, this.height - 26);
    const pX = Math.floor((this.width - pW) * 0.5);
    const pY = Math.floor((this.height - pH) * 0.5);
    this._drawGlassPanel(ctx, pX, pY, pW, pH, UI_PALETTE.cyan);

    const curVer = String(game.appUpdateCurrentVersion || '1.2.54').replace(/^v/i, '');
    this._drawFleetDockHeader(ctx, pX, pY, pW, 42, {
      title: `★ WHAT'S NEW (v${curVer})`,
      subBadge: '◆ QA & COMBAT CLARITY RELEASE',
      rightText: 'PATCH NOTES',
      rightAccent: UI_PALETTE.emerald,
      accent: UI_PALETTE.cyan,
    });

    const notes = [
      { tag: 'JUICE TIERS', col: '#38f2ff', text: 'Priority popup queue (max 3), consolidated +CREDITS & Full/Balanced/Minimal/Off toggle.' },
      { tag: 'COMBAT CLARITY', col: '#42ff9e', text: 'Dismissible margin tutorials [GOT IT] & auto-hidden planet labels during active waves.' },
      { tag: 'CADET SHIELD', col: '#fbbf24', text: 'Advance pre-expiry warning before Wave 3 + stronger Perfect/Milestone clear callouts.' },
      { tag: 'QUICK CONTROLS', col: '#c084fc', text: 'Reset Controls directly in primary Controls tab & session auto-restore documented in Guide.' },
      { tag: 'DAILY OPS & HUD', col: '#f472b6', text: 'Clear +25% Scrap mutator badge, sharper Top HUD separation & >=44px touch targets.' },
    ];

    const listX = pX + 16;
    const listW = pW - 32;
    let rowY = pY + 54;
    const rowH = Math.floor((pH - 110) / notes.length);
    for (let i = 0; i < notes.length; i++) {
      const n = notes[i];
      ctx.fillStyle = 'rgba(11, 22, 46, 0.72)';
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      this._drawRoundedRect(ctx, listX, rowY, listW, rowH - 5, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = n.col;
      ctx.fillRect(listX + 4, rowY + 6, 3, Math.max(8, rowH - 17));
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = `800 8.5px ${UI_FONTS.mono}`;
      ctx.fillText(n.tag, listX + 13, rowY + 12);
      ctx.fillStyle = '#e2e8f0';
      this._drawFittedText(ctx, n.text, listX + 13, rowY + Math.max(25, (rowH - 5) * 0.68), listW - 22, {
        weight: 600,
        maxSize: 9.0,
        fontType: 'body',
      });
      rowY += rowH;
    }

    this._drawButton(ctx, 'close_patch_notes', pX + 16, pY + pH - 44, pW - 32, 32, '✓ GOT IT / CLOSE', UI_PALETTE.cyan, {
      variant: 'solid_cyan',
      fontSize: 11,
      radius: 9,
      hitPad: 16,
    });
    ctx.restore();
  }

  /**
   * Renders a Cyberpunk showcase update prompt (Option 1 aesthetic) with pulsing
   * radar crest, version comparison badge, changelog bullets, prominent UPDATE NOW CTA,
   * animated light-sweep shimmer, and optional LATER dismissal.
   */
  _renderAppUpdateModal(ctx, game) {
    this.buttons.length = 0;
    const cx = this.width / 2;
    const isShort = this.height < 480;
    const panelW = Math.min(410, this.width - 24);
    const notes = Array.isArray(game.appUpdateNotes) && game.appUpdateNotes.length > 0
      ? game.appUpdateNotes.slice(0, 3)
      : ['50 Unique Bosses + Pattern Engine', '5-Layer Weapon SFX & Danmaku Counterplay', 'Performance & HUD improvements'];
    const noteLines = isShort ? Math.min(2, notes.length) : notes.length;
    const isDownloading = game.appUpdateStage === 'downloading'
      || (game.appUpdateStage === 'ready' && (game.appUpdateProgress || 0) >= 1);
    const progressExtra = isDownloading ? (isShort ? 28 : 34) : 0;
    const panelH = Math.min(this.height - 24, (isShort ? 228 : 276) + noteLines * (isShort ? 18 : 22) + progressExtra);
    const px = Math.round(cx - panelW / 2);
    const py = Math.round((this.height - panelH) / 2);
    const nowSec = (typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.001;
    const ringPhase = nowSec % 1.8 / 1.8;

    ctx.save();
    ctx.fillStyle = 'rgba(2, 8, 20, 0.86)';
    ctx.fillRect(0, 0, this.width, this.height);

    // Cyberpunk frosted dark card (#071525 -> #0a1c33) with neon cyan border & glow
    const cardGrad = ctx.createLinearGradient(px, py, px + panelW, py + panelH);
    cardGrad.addColorStop(0, 'rgba(7, 21, 37, 0.97)');
    cardGrad.addColorStop(1, 'rgba(10, 28, 51, 0.97)');
    this._applyGlow(ctx, 'rgba(0, 229, 255, 0.28)', 28);
    ctx.fillStyle = cardGrad;
    ctx.beginPath();
    this._drawRoundedRect(ctx, px, py, panelW, panelH, 18);
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.strokeStyle = 'rgba(0, 229, 255, 0.48)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    this._drawRoundedRect(ctx, px, py, panelW, panelH, 18);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(0, 229, 255, 0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    this._drawRoundedRect(ctx, px + 3, py + 3, panelW - 6, panelH - 6, 15);
    ctx.stroke();

    // Pulsing neon cyan crest & shuttle rocket emblem
    const crestY = py + (isShort ? 26 : 36);
    const crestR = isShort ? 17 : 22;
    const pulseR = crestR + ringPhase * (isShort ? 11 : 15);
    ctx.strokeStyle = `rgba(0, 229, 255, ${(0.55 * (1 - ringPhase)).toFixed(2)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, crestY, pulseR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = 'rgba(0, 32, 56, 0.92)';
    ctx.strokeStyle = '#00e5ff';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(cx, crestY, crestR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Crisp vector rocket silhouette + thrust flame inside crest
    const bob = -Math.sin(nowSec * 4.5) * 1.8;
    ctx.fillStyle = '#00e5ff';
    ctx.beginPath();
    ctx.moveTo(cx, crestY - 10 + bob);
    ctx.lineTo(cx + 6, crestY + 1 + bob);
    ctx.lineTo(cx + 3, crestY + 6 + bob);
    ctx.lineTo(cx - 3, crestY + 6 + bob);
    ctx.lineTo(cx - 6, crestY + 1 + bob);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx, crestY - 2 + bob, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffbe4d';
    ctx.beginPath();
    ctx.moveTo(cx - 2.4, crestY + 6.5 + bob);
    ctx.lineTo(cx + 2.4, crestY + 6.5 + bob);
    ctx.lineTo(cx, crestY + 11.5 + Math.sin(nowSec * 18) * 1.5 + bob);
    ctx.closePath();
    ctx.fill();

    // Title ("SYSTEM UPDATE READY") + Subtitle ("New transmission from Command")
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#00e5ff';
    this._drawFittedText(ctx, 'SYSTEM UPDATE READY', cx, crestY + (isShort ? 26 : 36), panelW - 30, {
      weight: 900,
      maxSize: isShort ? 15.5 : 18.5,
      fontType: 'display',
      tracking: '1.2px',
      textShadow: 'rgba(0, 229, 255, 0.42)',
    });

    ctx.fillStyle = '#7eb8c9';
    this._drawFittedText(ctx, 'New transmission from Command', cx, crestY + (isShort ? 42 : 54), panelW - 30, {
      weight: 600,
      maxSize: isShort ? 9.5 : 10.8,
      fontType: 'body',
    });

    // Version & Changelog Container Card
    const curVer = game.appUpdateCurrentVersion ? `v${game.appUpdateCurrentVersion.replace(/^v/i, '')}` : 'CURRENT';
    const newVer = game.appUpdateVersion
      ? (/^[0-9]/.test(game.appUpdateVersion) ? `v${game.appUpdateVersion}` : game.appUpdateVersion.toUpperCase())
      : 'LATEST';
    const verLabel = curVer !== newVer ? `${curVer}  ▶  ${newVer}` : newVer;

    const boxX = px + 18;
    const boxW = panelW - 36;
    const boxY = crestY + (isShort ? 54 : 68);
    const rowH = isShort ? 17 : 21;
    const headerRowH = isShort ? 22 : 26;
    const boxH = headerRowH + 10 + noteLines * rowH;

    ctx.fillStyle = 'rgba(0, 20, 40, 0.56)';
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    this._drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 12);
    ctx.fill();
    ctx.stroke();

    // Version row
    ctx.textAlign = 'left';
    ctx.fillStyle = '#5a8a9a';
    ctx.font = `800 8.8px ${UI_FONTS.mono}`;
    ctx.fillText('VERSION', boxX + 12, boxY + headerRowH * 0.5 + 1);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#00e5ff';
    this._drawFittedText(ctx, verLabel, boxX + boxW - 12, boxY + headerRowH * 0.5 + 1, boxW - 90, {
      weight: 800,
      maxSize: isShort ? 10 : 11.2,
      fontType: 'mono',
    });

    // Divider line
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.16)';
    ctx.beginPath();
    ctx.moveTo(boxX + 10, boxY + headerRowH);
    ctx.lineTo(boxX + boxW - 10, boxY + headerRowH);
    ctx.stroke();

    // Changelog bullets with ▸ prefix
    ctx.textAlign = 'left';
    for (let i = 0; i < noteLines; i++) {
      const ny = boxY + headerRowH + 13 + i * rowH;
      ctx.fillStyle = '#00e5ff';
      ctx.font = `900 10px ${UI_FONTS.mono}`;
      ctx.fillText('▸', boxX + 12, ny);
      ctx.fillStyle = '#b0d4e0';
      this._drawFittedText(ctx, notes[i], boxX + 26, ny, boxW - 38, {
        weight: 600,
        maxSize: isShort ? 9.2 : 10.4,
        fontType: 'body',
      });
    }

    // Actions Row layout (computed ahead so progress bar sits cleanly above buttons)
    const btnH = isShort ? 35 : 42;
    const btnY = py + panelH - btnH - 16;

    // Download progress bar (native Play Store / SW download feedback)
    if (isDownloading) {
      const pct = Math.max(0, Math.min(1, Number(game.appUpdateProgress) || 0));
      const barX = boxX;
      const barW = boxW;
      const barH = isShort ? 8 : 10;
      const barY = btnY - (isShort ? 22 : 26);

      ctx.save();
      // Track
      ctx.fillStyle = 'rgba(0, 30, 55, 0.92)';
      ctx.beginPath();
      this._drawRoundedRect(ctx, barX, barY, barW, barH, barH / 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0, 229, 255, 0.28)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      this._drawRoundedRect(ctx, barX, barY, barW, barH, barH / 2);
      ctx.stroke();

      // Determinate Fill
      if (pct > 0.004) {
        const fw = Math.max(barH, barW * pct);
        const grad = ctx.createLinearGradient(barX, barY, barX + fw, barY);
        grad.addColorStop(0, '#006a88');
        grad.addColorStop(0.5, '#00d4f0');
        grad.addColorStop(1, '#a5f3fc');
        ctx.fillStyle = grad;
        ctx.beginPath();
        this._drawRoundedRect(ctx, barX, barY, fw, barH, barH / 2);
        ctx.fill();

        // Top gloss highlight
        ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
        ctx.beginPath();
        this._drawRoundedRect(ctx, barX + 2, barY + 1, Math.max(0, fw - 4), Math.max(2, barH * 0.32), 2);
        ctx.fill();
      }

      const loaded = game.appUpdateBytesLoaded || 0;
      const total = game.appUpdateBytesTotal || 0;

      // Indeterminate sliding pulse when byte total is unknown
      if (total === 0 && game.appUpdateStage === 'downloading') {
        const nowSec = (typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.001;
        const slide = ((nowSec * 0.55) % 1.4) - 0.2;
        const hx = barX + slide * barW;
        ctx.save();
        ctx.beginPath();
        this._drawRoundedRect(ctx, barX, barY, barW, barH, barH / 2);
        ctx.clip();
        const ig = ctx.createLinearGradient(hx - 40, 0, hx + 40, 0);
        ig.addColorStop(0, 'rgba(0, 229, 255, 0)');
        ig.addColorStop(0.5, 'rgba(0, 229, 255, 0.35)');
        ig.addColorStop(1, 'rgba(0, 229, 255, 0)');
        ctx.fillStyle = ig;
        ctx.fillRect(barX, barY, barW, barH);
        ctx.restore();
      }

      const fmtBytes = (b) => {
        if (b >= 1048576) return `${(b / 1048576).toFixed(1)} MB`;
        if (b >= 1024) return `${Math.round(b / 1024)} KB`;
        return `${b} B`;
      };
      const sizeTxt = total > 0
        ? `${fmtBytes(loaded)} / ${fmtBytes(total)}`
        : (pct > 0 ? 'Downloading…' : 'Fetching package…');

      ctx.font = `700 ${isShort ? 9 : 10}px ${UI_FONTS.mono}`;
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = '#7eb8c9';
      ctx.textAlign = 'left';
      ctx.fillText(sizeTxt, barX, barY - 4);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#00e5ff';
      ctx.fillText(`${Math.round(pct * 100)}%`, barX + barW, barY - 4);
      ctx.restore();
    }

    // Actions Row: LATER + Glowing UPDATE NOW with animated light-sweep shimmer
    const primaryLabel = game.appUpdateStage === 'ready'
      ? 'UPDATE NOW ▶'
      : game.appUpdateStage === 'downloading'
        ? (game.appUpdateVersion ? `DOWNLOADING ${game.appUpdateVersion}...` : 'DOWNLOADING UPDATE...')
        : 'UPDATE NOW ▶';

    const drawPrimaryGlowBtn = (bx, by, bw, bh) => {
      const pGrad = ctx.createLinearGradient(bx, by, bx + bw, by);
      pGrad.addColorStop(0, '#00c4e0');
      pGrad.addColorStop(1, '#00e5ff');
      ctx.save();
      this._applyGlow(ctx, 'rgba(0, 229, 255, 0.38)', 14);
      ctx.fillStyle = pGrad;
      ctx.beginPath();
      this._drawRoundedRect(ctx, bx, by, bw, bh, 11);
      ctx.fill();
      ctx.shadowBlur = 0;

      // Sweeping highlight band
      const sweepPos = ((nowSec * 0.75) % 1.6) - 0.3;
      const sx = bx + sweepPos * bw;
      ctx.beginPath();
      this._drawRoundedRect(ctx, bx, by, bw, bh, 11);
      ctx.clip();
      const sGrad = ctx.createLinearGradient(sx - 28, by, sx + 28, by);
      sGrad.addColorStop(0, 'rgba(255,255,255,0)');
      sGrad.addColorStop(0.5, 'rgba(255,255,255,0.28)');
      sGrad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = sGrad;
      ctx.fillRect(bx, by, bw, bh);

      ctx.fillStyle = '#031018';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      this._drawFittedText(ctx, primaryLabel, bx + bw / 2, by + bh / 2 + 0.5, bw - 18, {
        weight: 900,
        maxSize: isShort ? 11.4 : 12.8,
        fontType: 'display',
        tracking: '0.8px',
      });
      ctx.restore();
      this.buttons.push({ id: 'update_sog_confirm', x: bx, y: by, w: bw, h: bh });
    };

    if (game.appUpdateMandatory) {
      drawPrimaryGlowBtn(boxX, btnY, boxW, btnH);
    } else {
      const laterW = Math.min(104, Math.floor(boxW * 0.32));
      const gap = 10;
      const updW = boxW - laterW - gap;
      this._drawButton(ctx, 'update_sog_later', boxX, btnY, laterW, btnH, 'LATER', '#7eb8c9', {
        variant: 'off',
        fontSize: isShort ? 10.2 : 11.2,
        radius: 11,
      });
      drawPrimaryGlowBtn(boxX + laterW + gap, btnY, updW, btnH);
    }

    ctx.restore();
  }

  _renderAetherLogo(ctx, x, y, size, align = 'left', maxWidth = null, maxHeight = null) {
    if (this._logoLoaded && this._logoImg && typeof ctx.drawImage === 'function') {
      const iw = this._logoImg.naturalWidth || 1376;
      const ih = this._logoImg.naturalHeight || 768;
      // Crop comfortably around central emblem + SOG / SOLDIER OF GALAXY badge so artwork fills hero card cleanly
      const sx = iw * 0.12;
      const sw = iw * 0.76;
      const sy = ih * 0.03;
      const sh = ih * 0.94;
      const aspect = sw / sh;
      const targetH = maxHeight || Math.max(48, Math.round(size * 2.4));
      let drawH = targetH;
      let drawW = Math.round(drawH * aspect);
      if (maxWidth && drawW > maxWidth) {
        drawW = maxWidth;
        drawH = Math.round(drawW / aspect);
      }
      const dx = align === 'center' ? Math.round(x - drawW * 0.5) : Math.round(x);
      const dy = Math.round(y - drawH * 0.5);

      ctx.save();
      this._drawRoundedRect(ctx, dx, dy, drawW, drawH, 10);
      ctx.clip();
      ctx.drawImage(this._logoImg, sx, sy, sw, sh, dx, dy, drawW, drawH);
      ctx.restore();

      ctx.save();
      ctx.strokeStyle = 'rgba(56, 242, 255, 0.45)';
      ctx.lineWidth = 1.25;
      this._drawRoundedRect(ctx, dx, dy, drawW, drawH, 10);
      ctx.stroke();
      ctx.restore();
      return;
    }

    ctx.save();
    ctx.textBaseline = 'middle';
    this._drawAmbientSceneLight(ctx, this.width * 0.68, this.height * 0.78, '#38e8ff', '#fb923c');
    const partA = 'SOLDIER OF ';
    const partB = 'GALAXY';
    let effSize = size;
    let wA = 0;
    let wB = 0;
    let embSize = 0;
    let embGap = 0;
    let totalW = 0;
    while (effSize >= 12) {
      ctx.font = `900 ${effSize}px ${UI_FONTS.display}`;
      wA = typeof ctx.measureText === 'function' ? ctx.measureText(partA).width : partA.length * effSize * 0.6;
      wB = typeof ctx.measureText === 'function' ? ctx.measureText(partB).width : partB.length * effSize * 0.6;
      embSize = Math.round(effSize * 0.92);
      embGap = Math.max(5, Math.round(effSize * 0.24));
      totalW = embSize + embGap + wA + wB;
      if (!maxWidth || totalW <= maxWidth) break;
      effSize -= 1;
    }

    const startX = align === 'center' ? x - totalW / 2 : x;

    // Luminous triangular chevron warp emblem
    const ex = startX + embSize * 0.5;
    const ey = y - 1;
    const r = embSize * 0.52;
    const embGrad = ctx.createLinearGradient(ex - r, ey - r, ex + r, ey + r);
    embGrad.addColorStop(0, '#7df9ff');
    embGrad.addColorStop(0.55, '#38bdf8');
    embGrad.addColorStop(1, '#c084fc');
    this._applyGlow(ctx, 'rgba(56, 242, 255, 0.55)', 12);
    ctx.strokeStyle = embGrad;
    ctx.lineWidth = Math.max(2, effSize * 0.11);
    ctx.beginPath();
    ctx.moveTo(ex, ey - r);
    ctx.lineTo(ex + r * 0.92, ey + r * 0.85);
    ctx.lineTo(ex + r * 0.36, ey + r * 0.52);
    ctx.lineTo(ex, ey + r * 0.14);
    ctx.lineTo(ex - r * 0.36, ey + r * 0.52);
    ctx.lineTo(ex - r * 0.92, ey + r * 0.85);
    ctx.closePath();
    ctx.stroke();

    ctx.textAlign = 'left';
    const textX = startX + embSize + embGap;
    const aGrad = ctx.createLinearGradient(textX, y - effSize * 0.5, textX + wA, y + effSize * 0.5);
    aGrad.addColorStop(0, '#e0faff');
    aGrad.addColorStop(0.55, '#58d8ff');
    aGrad.addColorStop(1, '#38bdf8');
    ctx.fillStyle = aGrad;
    this._applyGlow(ctx, 'rgba(88, 216, 255, 0.45)', 14);
    ctx.fillText(partA, textX, y);

    const bX = textX + wA;
    const bGrad = ctx.createLinearGradient(bX, y - effSize * 0.5, bX + wB, y + effSize * 0.5);
    bGrad.addColorStop(0, '#67e8f9');
    bGrad.addColorStop(0.5, '#a855f7');
    bGrad.addColorStop(1, '#e879f9');
    ctx.fillStyle = bGrad;
    ctx.shadowColor = 'rgba(168, 85, 247, 0.45)';
    ctx.fillText(partB, bX, y);
    ctx.restore();
  }

  _renderCampaignSubscreen(ctx, game) {
    const cx = this.width / 2;
    const isDesktop = this.width >= 680 && this.height >= 480;
    const safeTop = this._getSafeTopInset(12);
    const panelW = Math.min(880, this.width - 14);
    const panelH = Math.min(this.height - safeTop - 12, isDesktop ? 560 : 620);
    const leftX = Math.floor(cx - panelW / 2);
    const topY = safeTop + Math.max(0, Math.floor((this.height - safeTop - 12 - panelH) / 2));
    const innerX = leftX + 12;
    const innerW = panelW - 24;
    const isTinyH = panelH < 300;

    const prog = Storage.getCampaignProgress?.() || {
      highestUnlockedLevel: 1,
      selectedLevel: 1,
      completedLevels: [],
      credits: 0,
    };
    const maxReached = Math.max(1, prog.highestUnlockedLevel || 1);
    const maxUnlocked = Math.min(50, maxReached + 10);
    const completedSet = new Set(prog.completedLevels || []);
    const levelStars = prog.levelStars || {};
    const selectedLevel = Math.max(1, Math.min(maxUnlocked, game.campaignPracticeLevel || game.campaignLevel || prog.selectedLevel || 1));
    const worldIdx = Math.max(1, Math.min(5, game.campaignWorldView || Math.ceil(selectedLevel / 10)));
    const worldMeta = WORLDS.find((w) => w.world === worldIdx) || WORLDS[0];
    const worldStarInfo = Storage.getWorldStarSummary?.(worldIdx) || { earned: 0, total: 30 };
    const shipId = game.shipIdentityId || 'interceptor';
    const shipCfg = SHIP_IDENTITIES[shipId] || SHIP_IDENTITIES.interceptor;

    ctx.save();
    ctx.fillStyle = 'rgba(5, 7, 17, 0.88)';
    ctx.fillRect(0, 0, this.width, this.height);
    this._drawGlassPanel(ctx, leftX, topY, panelW, panelH, worldMeta.accent || UI_PALETTE.cyan);
    this._drawGalaxyBackdrop(ctx, worldIdx, leftX, topY, panelW, panelH, worldMeta);

    // 1. Fleet Dock Header + 2. Underline World Tabs
    const headerH = isTinyH ? 30 : 44;
    const scrapCredits = Storage.getScrap?.() || 0;
    const prestigeNum = prog.prestigeCount || 0;
    const presHeaderTag = prestigeNum > 0 ? `P${prestigeNum}★ ` : '';
    this._drawFleetDockHeader(ctx, leftX, topY, panelW, headerH, {
      title: panelW < 380 ? 'CAMPAIGN' : 'CAMPAIGN SECTORS (5 WORLDS)',
      subBadge: `◆ SECTOR ${worldMeta.world} • REACHED L${maxReached}`,
      rightText: `${presHeaderTag}★ ${completedSet.size}/50  •  ⬡${scrapCredits.toLocaleString('en-IN')}`,
      rightAccent: UI_PALETTE.amber,
      accent: worldMeta.accent || UI_PALETTE.cyan,
    });

    const tabY = topY + headerH + (isTinyH ? 4 : 6);
    const tabH = isTinyH ? 24 : 30;
    const worldTabs = WORLDS.map((w) => ({
      id: String(w.world),
      label: panelW >= 720 ? `W${w.world} ${w.name.replace('THE ', '')}` : (panelW >= 440 ? `W${w.world} L${w.levels[0]}-${w.levels[1]}` : `W${w.world}`),
      short: `W${w.world}`,
      color: w.accent || UI_PALETTE.cyan,
    }));
    this._drawUnderlineTabs(ctx, worldTabs, innerX, tabY, innerW, tabH, String(worldIdx), 'campaign_world_', {
      fontSize: panelW < 380 ? 9.2 : 9.6,
      compactLabels: panelW < 440,
    });

    // 3. World Subtitle, Heroic Modifier & Ship Selector Strip
    const infoY = tabY + tabH + (isTinyH ? 4 : 7);
    const infoH = isTinyH ? 22 : 26;
    const activeHeroic = Storage.getHeroicModifier?.() || 'none';
    const heroicLabel = activeHeroic === 'glass_hull'
      ? '♦ GLASS HULL'
      : activeHeroic === 'hyper_swarm'
        ? '♦ HYPER SWARM'
        : '♦ HEROIC: OFF';
    const heroicBtnW = Math.min(116, Math.floor(innerW * (panelW < 380 ? 0.30 : 0.25)));
    const shipBtnW = Math.min(156, Math.floor(innerW * (panelW < 380 ? 0.34 : 0.28)));
    const infoTextMaxW = Math.max(72, innerW - shipBtnW - heroicBtnW - 14);
    const infoTitleStr = panelW >= 580
      ? `W${worldMeta.world}: ${worldMeta.name}  ★${worldStarInfo.earned}/30  •  ${worldMeta.subtitle}`
      : `W${worldMeta.world}: ${worldMeta.name}  ★${worldStarInfo.earned}/30`;
    ctx.textAlign = 'left';
    ctx.fillStyle = worldMeta.accent;
    this._drawFittedText(
      ctx,
      infoTitleStr,
      innerX,
      infoY + infoH / 2,
      infoTextMaxW,
      { weight: 800, maxSize: isTinyH || panelW < 380 ? 9.8 : 11.8, fontType: 'display' }
    );
    const shipX = leftX + panelW - 12 - shipBtnW;
    const heroicX = shipX - 6 - heroicBtnW;
    this._drawButton(ctx, 'campaign_heroic_toggle', heroicX, infoY, heroicBtnW, infoH, heroicLabel, activeHeroic === 'none' ? '#94a3b8' : '#fb7185', {
      variant: activeHeroic === 'none' ? 'secondary' : 'active',
      fontSize: isTinyH || panelW < 380 ? 7.8 : 8.8,
      radius: 10,
    });
    this._drawButton(ctx, 'cycle_ship', shipX, infoY, shipBtnW, infoH, `SHIP: ${shipCfg.name}`, shipCfg.accent || UI_PALETTE.cyan, {
      variant: 'active',
      fontSize: isTinyH || panelW < 380 ? 8.2 : 9.4,
      radius: 10,
    });

    // 4. Fleet Footer Actions (Practice | Badges & Codex | Back)
    const footBtnH = isTinyH ? 26 : 32;
    const footY = topY + panelH - footBtnH - 8;
    this._drawFleetFooterBar(
      ctx,
      [
        { id: 'practice_campaign_level', label: `PRACTICE L${selectedLevel}`, icon: 'play', color: UI_PALETTE.cyan, variant: 'solid_cyan' },
        { id: 'open_badges', label: panelW < 380 ? 'CODEX' : 'BADGES & CODEX', color: UI_PALETTE.violet, variant: 'secondary' },
        { id: 'close_settings', label: panelW < 380 ? '← BACK' : 'BACK TO TITLE', color: UI_PALETTE.textMuted, variant: 'secondary' },
      ],
      cx,
      footY,
      innerW,
      footBtnH
    );

    // 5. 2x5 Level Grid + Selected Level Preview
    const gridTop = infoY + infoH + (isTinyH ? 4 : 8);
    const availMidH = footY - gridTop - 6;
    const detailH = isTinyH ? 34 : (panelH > 440 ? 64 : 46);
    const gridAreaH = Math.max(66, availMidH - detailH - 6);
    const cellGap = isTinyH ? 4 : 7;
    const cellW = Math.floor((innerW - cellGap * 4) / 5);
    const cellH = Math.max(30, Math.min(92, Math.floor((gridAreaH - cellGap) / 2)));

    const startLvlId = worldMeta.levels[0];
    // Draw animated hyperspace route connectors behind 2x5 campaign level cards
    if (!isTinyH) {
      const routeDashOff = -((typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.032) % 16;
      ctx.save();
      for (let idx = 0; idx < 9; idx++) {
        const c1 = idx % 5;
        const r1 = Math.floor(idx / 5);
        const c2 = (idx + 1) % 5;
        const r2 = Math.floor((idx + 1) / 5);
        const x1 = innerX + c1 * (cellW + cellGap) + cellW / 2;
        const y1 = gridTop + r1 * (cellH + cellGap) + cellH / 2;
        const x2 = innerX + c2 * (cellW + cellGap) + cellW / 2;
        const y2 = gridTop + r2 * (cellH + cellGap) + cellH / 2;
        const nextUnlocked = startLvlId + idx + 1 <= maxUnlocked;
        ctx.strokeStyle = nextUnlocked ? _hexToRgba(worldMeta.accent || UI_PALETTE.cyan, 0.62) : 'rgba(100, 116, 139, 0.22)';
        ctx.lineWidth = nextUnlocked ? 2.2 : 1.2;
        if (nextUnlocked) {
          ctx.setLineDash([6, 4]);
          ctx.lineDashOffset = routeDashOff;
        } else {
          ctx.setLineDash([]);
        }
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.restore();
    }

    for (let idx = 0; idx < 10; idx++) {
      const col = idx % 5;
      const row = Math.floor(idx / 5);
      const lvlNum = startLvlId + idx;
      const lvlObj = CAMPAIGN_LEVELS[lvlNum - 1];
      const cx0 = innerX + col * (cellW + cellGap);
      const cy0 = gridTop + row * (cellH + cellGap);
      const cw = col === 4 ? innerW - cellW * 4 - cellGap * 4 : cellW;
      const isUnlocked = lvlNum <= maxUnlocked;
      const isPracticeWindow = lvlNum > maxReached && lvlNum <= maxUnlocked;
      const isStoryUnlocked = isUnlocked && !isPracticeWindow;
      const isDone = completedSet.has(lvlNum);
      const isSelected = lvlNum === selectedLevel;
      const isBoss = Boolean(lvlObj?.boss);
      const nodeId = `campaign_level_${lvlNum}`;
      const isPressedNode = this.isButtonPressed(nodeId);

      this.buttons.push({ id: nodeId, x: cx0, y: cy0, w: cw, h: cellH });

      ctx.save();
      if (isPressedNode) {
        ctx.translate(cx0 + cw / 2, cy0 + cellH / 2);
        ctx.scale(0.96, 0.96);
        ctx.translate(-(cx0 + cw / 2), -(cy0 + cellH / 2));
      }

      ctx.fillStyle = isSelected
        ? _hexToRgba(worldMeta.accent || UI_PALETTE.cyan, 0.24)
        : isBoss && isStoryUnlocked
          ? 'rgba(36, 12, 28, 0.72)'
          : (isUnlocked ? UI_PALETTE.cardBg : 'rgba(8, 13, 28, 0.56)');
      ctx.strokeStyle = isPressedNode || isSelected
        ? '#bae6fd'
        : (isDone ? UI_PALETTE.emerald : (isUnlocked ? (isPracticeWindow ? 'rgba(125, 249, 255, 0.45)' : isBoss ? 'rgba(244, 114, 182, 0.42)' : _hexToRgba(worldMeta.accent, 0.65)) : 'rgba(100, 116, 139, 0.28)'));
      ctx.lineWidth = isSelected || isPressedNode ? 2.2 : isBoss && isStoryUnlocked ? 1.3 : 1.15;
      ctx.beginPath();
      this._drawRoundedRect(ctx, cx0, cy0, cw, cellH, 9);
      ctx.fill();
      ctx.stroke();

      if (isSelected) {
        ctx.strokeStyle = 'rgba(186, 230, 253, 0.42)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        this._drawRoundedRect(ctx, cx0 + 2.5, cy0 + 2.5, cw - 5, cellH - 5, 7);
        ctx.stroke();
      }
      if (lvlNum === maxReached) {
        const fPulse = 0.45 + 0.55 * Math.sin((typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.008);
        ctx.strokeStyle = _hexToRgba('#ffd700', 0.45 + 0.45 * fPulse);
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        this._drawRoundedRect(ctx, cx0 - 2, cy0 - 2, cw + 4, cellH + 4, 10);
        ctx.stroke();
      }

      ctx.textAlign = 'center';
      ctx.fillStyle = isUnlocked ? UI_PALETTE.textMain : '#64748b';
      const numY = cy0 + cellH * (cellH < 44 ? 0.36 : 0.38);
      this._drawFittedText(ctx, `L${lvlNum}`, cx0 + cw / 2, numY, cw - 6, {
        weight: 800,
        maxSize: cellH < 44 ? 12.5 : 15.0,
        fontType: 'mono',
      });

      const subCellOpts = { weight: 700, maxSize: cellH < 44 ? 8.4 : 9.6, minSize: 6.4, fontType: 'display' };
      if (!isUnlocked) {
        ctx.fillStyle = '#64748b';
        this._drawFittedText(ctx, '🔒 LOCKED', cx0 + cw / 2, cy0 + cellH * 0.72, cw - 6, subCellOpts);
      } else if (isPracticeWindow) {
        ctx.fillStyle = isBoss ? '#f472b6' : '#7df9ff';
        this._drawFittedText(ctx, isBoss ? '☠ PRACTICE' : 'PRACTICE', cx0 + cw / 2, cy0 + cellH * 0.72, cw - 6, subCellOpts);
      } else if (isDone) {
        const lvlStars = Math.max(1, Math.min(3, Number(levelStars[String(lvlNum)] || 1)));
        const heroicCleared = (Storage.getHeroicLevels?.() || []).includes(lvlNum);
        const starsTxt = `${'★'.repeat(lvlStars)}${'☆'.repeat(3 - lvlStars)}${heroicCleared ? ' ♦' : ''}`;
        ctx.fillStyle = heroicCleared ? '#fb7185' : lvlStars >= 3 ? '#fbbf24' : UI_PALETTE.emerald;
        this._drawFittedText(ctx, isBoss ? `☠ ${starsTxt}` : starsTxt, cx0 + cw / 2, cy0 + cellH * 0.72, cw - 6, subCellOpts);
      } else if (isBoss) {
        ctx.fillStyle = '#f472b6';
        this._drawFittedText(ctx, '☠ BOSS', cx0 + cw / 2, cy0 + cellH * 0.72, cw - 6, subCellOpts);
      } else {
        ctx.fillStyle = worldMeta.accent;
        this._drawFittedText(ctx, 'READY', cx0 + cw / 2, cy0 + cellH * 0.72, cw - 6, subCellOpts);
      }

      // Surface 4 Campaign Mastery Medal pips (Clear, No-Dmg, Fast, Bomb-Defuse) on unlocked cards + hover tooltip
      if (isUnlocked) {
        const medals = Storage.getLevelMedals?.(lvlNum);
        this._setTooltip(`camp_lv_${lvlNum}`, `LV ${lvlNum}: Medals — ${medals?.clear ? '✓' : '○'}Clear • ${medals?.noDamage ? '✓' : '○'}No-Damage • ${medals?.fastClear ? '✓' : '○'}Fast Clear • ${medals?.bombCounter ? '✓' : '○'}Bomb Counter`);
        const pipColors = [
          medals?.clear ? '#38f2ff' : 'rgba(100,116,139,0.28)',
          medals?.noDamage ? '#fbbf24' : 'rgba(100,116,139,0.28)',
          medals?.fastClear ? '#42ff9e' : 'rgba(100,116,139,0.28)',
          medals?.bombCounter ? '#fb7185' : 'rgba(100,116,139,0.28)',
        ];
        const pipY = cy0 + cellH - 5.5;
        for (let mi = 0; mi < 4; mi++) {
          ctx.fillStyle = pipColors[mi];
          ctx.beginPath();
          ctx.arc(cx0 + cw / 2 + (mi - 1.5) * 7.5, pipY, 2.0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // 6. Selected Level Preview Box
    const detY = gridTop + cellH * 2 + cellGap + 6;
    const detH = Math.max(28, footY - detY - 6);
    const selObj = CAMPAIGN_LEVELS[selectedLevel - 1] || CAMPAIGN_LEVELS[0];
    const selBrief = getSectorBriefing(selectedLevel);
    const canPrestigeNow = Boolean(Storage.canPrestige?.());
    const presBtnW = canPrestigeNow ? Math.min(156, Math.floor(innerW * 0.42)) : 0;
    const detTextW = Math.max(80, innerW - 24 - (canPrestigeNow ? presBtnW + 8 : 0));
    ctx.fillStyle = 'rgba(10, 18, 38, 0.90)';
    ctx.strokeStyle = UI_PALETTE.hairline;
    ctx.lineWidth = 1;
    ctx.beginPath();
    this._drawRoundedRect(ctx, innerX, detY, innerW, detH, 10);
    ctx.fill();
    ctx.stroke();

    const showLogLine = detH >= 64;
    ctx.textAlign = 'left';
    ctx.fillStyle = UI_PALETTE.textMain;
    const bossTag = selObj.boss ? `  •  BOSS: ${String(selObj.boss).toUpperCase()}` : '';
    this._drawFittedText(
      ctx,
      `LV ${selObj.id}: ${selObj.name}${panelW >= 460 ? bossTag : ''}`,
      innerX + 12,
      detY + detH * (detH < 42 ? 0.5 : showLogLine ? 0.22 : 0.34),
      detTextW,
      { weight: 800, maxSize: isTinyH || panelW < 380 ? 10 : 12, fontType: 'display' }
    );
    if (showLogLine) {
      ctx.fillStyle = '#7dd3fc';
      this._drawFittedText(
        ctx,
        `📡 ${selBrief.sector.name.toUpperCase()}: ${selBrief.transmission}`,
        innerX + 12,
        detY + detH * 0.50,
        detTextW,
        { weight: 600, maxSize: panelW < 380 ? 8.6 : 9.6, fontType: 'body' }
      );
    }
    if (detH >= 42) {
      ctx.fillStyle = UI_PALETTE.amber;
      const rew = selObj.rewards || {};
      const nextUnlockLvl = !rew.milestone
        ? CAMPAIGN_LEVELS.find((l) => l.id > selObj.id && l.rewards?.milestone)
        : null;
      const milTag = rew.milestone
        ? `  •  UNLOCK: ${rew.milestone}`
        : nextUnlockLvl
          ? `  •  NEXT UNLOCK LV${nextUnlockLvl.id}: ${nextUnlockLvl.rewards.milestone}`
          : '';
      const totalStars = Storage.getTotalCampaignStars?.() || 0;
      const nextStarMs = (Storage.STAR_MILESTONES || []).find((m) => totalStars < m.stars);
      const starGoalTxt = nextStarMs
        ? `★${totalStars}/${nextStarMs.stars} → ${nextStarMs.name.split(' ')[0]}`
        : `★${totalStars}/150 MASTERED`;
      const selMed = Storage.getLevelMedals?.(selObj.id) || {};
      const medalTag = `  •  MEDALS: ${selMed.clear ? '●' : '○'}CLEAR ${selMed.noDamage ? '●' : '○'}NO-HIT ${selMed.fastClear ? '●' : '○'}FAST ${selMed.bombCounter ? '●' : '○'}BOMB`;
      this._drawFittedText(
        ctx,
        `REWARD: +${rew.firstClearCredits || 40} CR${milTag}  •  3★ NO DAMAGE  •  ${starGoalTxt}${panelW >= 480 ? medalTag : ''}`,
        innerX + 12,
        detY + detH * (showLogLine ? 0.78 : 0.72),
        detTextW,
        { weight: 600, maxSize: 10, fontType: 'body' }
      );
    }
    if (canPrestigeNow) {
      const nextP = (prog.prestigeCount || 0) + 1;
      const pH = Math.max(20, detH - 8);
      this._drawButton(
        ctx,
        'campaign_prestige',
        innerX + innerW - presBtnW - 6,
        detY + Math.floor((detH - pH) / 2),
        presBtnW,
        pH,
        panelW < 380 ? `★ P${nextP} (+1K)` : `★ PRESTIGE P${nextP} (+1,000⬡)`,
        UI_PALETTE.amber,
        { variant: 'gold', fontSize: panelW < 380 ? 8.8 : 9.6, radius: 8 }
      );
    }

    ctx.restore();
  }

  _renderBadgesSubscreen(ctx, game) {
    const cx = this.width / 2;
    const isDesktop = this.width >= 680 && this.height >= 480;
    const safeTop = this._getSafeTopInset(12);
    const panelW = Math.min(820, this.width - 14);
    const panelH = Math.min(this.height - safeTop - 12, isDesktop ? 550 : 600);
    const leftX = Math.floor(cx - panelW / 2);
    const topY = safeTop + Math.max(0, Math.floor((this.height - safeTop - 12 - panelH) / 2));
    const innerX = leftX + 12;
    const innerW = panelW - 24;
    const isTinyH = panelH < 300;

    const prog = Storage.getCampaignProgress?.() || { achievements: [], rewardUnlocks: [], completedLevels: [] };
    const achUnlocked = new Set(prog.achievements || []);
    const tokenSet = new Set(prog.rewardUnlocks || []);
    const rank = Storage.getPilotRank?.() || { badge: '⭐', name: 'CADET', currentXp: 0, nextXp: 1000, progress: 0 };
    const scrap = Storage.getScrap?.() || 0;
    const trails = Storage.SHIP_TRAILS || [];
    const unlockedTrails = new Set(Storage.getTrailUnlocks?.() || ['ion_cyan']);
    const activeTrailId = game.shipTrailId || Storage.getShipTrail?.() || 'ion_cyan';
    const activeTrail = trails.find((t) => t.id === activeTrailId) || trails[0];

    ctx.save();
    ctx.fillStyle = 'rgba(5, 7, 17, 0.88)';
    ctx.fillRect(0, 0, this.width, this.height);
    this._drawGlassPanel(ctx, leftX, topY, panelW, panelH);

    // 1. Fleet Dock Header + 2. Underline Archive Sub-Tabs
    const headerH = isTinyH ? 30 : 44;
    this._drawFleetDockHeader(ctx, leftX, topY, panelW, headerH, {
      title: panelW < 420 ? 'CODEX & BOUNTIES' : 'BADGES, TRAILS & BOUNTIES',
      subBadge: '◆ TACTICAL ARCHIVE',
      rightText: `🏆 ${achUnlocked.size}/${ACHIEVEMENTS.length}  •  ⬡ ${scrap.toLocaleString('en-IN')}`,
      rightAccent: UI_PALETTE.amber,
      accent: UI_PALETTE.violet,
    });

    const subTabY = topY + headerH + 6;
    const subTabH = isTinyH ? 23 : 28;
    const activeBadgesTab = game.badgesTab || 'roster';
    const bountiesState = Storage.getDailyBounties?.() || { items: [] };
    const claimableCount = bountiesState.items.filter((b) => !b.claimed && b.progress >= b.target).length;
    const badgeTabs = [
      { id: 'roster', label: 'TACTICAL CODEX', short: 'CODEX', color: UI_PALETTE.cyan, icon: 'passives' },
      { id: 'bosses', label: 'BOSS ARCHIVE (50)', short: '50 BOSSES', color: UI_PALETTE.amber, icon: 'weapons' },
      { id: 'ach', label: 'BADGES & TRAILS', short: 'BADGES', color: UI_PALETTE.violet, icon: 'dash' },
      {
        id: 'bounties',
        label: claimableCount > 0 ? `BOUNTIES (${claimableCount}★)` : 'DAILY BOUNTIES',
        short: claimableCount > 0 ? `BOUNTY (${claimableCount}★)` : 'BOUNTIES',
        color: claimableCount > 0 ? UI_PALETTE.emerald : UI_PALETTE.amber,
        icon: 'atomCore',
        badgeDot: claimableCount > 0,
      },
    ];
    this._drawUnderlineTabs(ctx, badgeTabs, innerX, subTabY, innerW, subTabH, activeBadgesTab, 'badges_tab_', {
      fontSize: panelW < 420 ? 8.2 : 9.4,
      compactLabels: panelW < 480,
    });

    // 3. Fleet Footer Navigation
    const footBtnH = isTinyH ? 26 : 32;
    const footY = topY + panelH - footBtnH - 8;
    this._drawFleetFooterBar(
      ctx,
      [
        { id: 'open_campaign', label: 'WORLD MAP', color: UI_PALETTE.cyan, variant: 'solid_cyan' },
        { id: 'close_settings', label: panelW < 380 ? '← BACK' : 'BACK TO TITLE', color: UI_PALETTE.textMuted, variant: 'secondary' },
      ],
      cx,
      footY,
      Math.min(innerW, 420),
      footBtnH
    );

    const contentTop = subTabY + subTabH + 8;
    const contentH = Math.max(80, footY - contentTop - 8);

    if (activeBadgesTab === 'roster') {
      // Interactive Tactical Codex (Enemies + Bosses + Lifetime Kills + Weak-Point Counter Intel)
      const nowT = (typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.002;
      const codexStats = Storage.getCodexStats?.() || { enemyKills: {}, bossKills: {} };
      const selectedId = game.selectedCodexId || CODEX_ENTRIES[0].id;
      const dossierH = isTinyH ? 42 : 56;
      const cardsH = Math.max(80, contentH - dossierH - 8);
      const sideBySide = panelW >= 620 && cardsH >= 150;
      const boxGap = 10;
      const leftBoxW = sideBySide ? Math.floor((innerW - boxGap) * 0.40) : innerW;
      const leftBoxH = sideBySide ? cardsH : Math.floor((cardsH - boxGap) * 0.46);
      const rightBoxX = sideBySide ? innerX + leftBoxW + boxGap : innerX;
      const rightBoxY = sideBySide ? contentTop : contentTop + leftBoxH + boxGap;
      const rightBoxW = sideBySide ? innerW - leftBoxW - boxGap : innerW;
      const rightBoxH = sideBySide ? cardsH : cardsH - leftBoxH - boxGap;

      const getKills = (entry) => {
        const bag = entry.category === 'boss' ? codexStats.bossKills : codexStats.enemyKills;
        return entry.statKeys.reduce((acc, k) => acc + (Number(bag?.[k]) || 0), 0);
      };

      // Left Card: Enemies
      ctx.fillStyle = UI_PALETTE.cardBg;
      ctx.strokeStyle = UI_PALETTE.hairline;
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      this._drawRoundedRect(ctx, innerX, contentTop, leftBoxW, leftBoxH, 12);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.fillStyle = UI_PALETTE.cyanBright;
      this._drawFittedText(ctx, 'Hostile Craft (Tap to Inspect)', innerX + 12, contentTop + 15, leftBoxW - 24, {
        weight: 800,
        maxSize: isTinyH ? 10.5 : 12.2,
        fontType: 'display',
      });

      const showcaseEnemies = CODEX_ENTRIES.filter((e) => e.category === 'enemy');
      const eSlotW = leftBoxW / showcaseEnemies.length;
      const eSpriteY = contentTop + Math.max(40, Math.round(leftBoxH * 0.44));
      const eScale = Math.max(0.58, Math.min(1.4, Math.min(eSlotW / 70, leftBoxH / 128)));
      for (let i = 0; i < showcaseEnemies.length; i++) {
        const it = showcaseEnemies[i];
        const sx = innerX + eSlotW * (i + 0.5);
        const slotX = innerX + eSlotW * i + 3;
        const slotY = contentTop + 26;
        const slotW = eSlotW - 6;
        const slotH = leftBoxH - 30;
        const isSel = selectedId === it.id;
        if (isSel) {
          ctx.fillStyle = 'rgba(56, 242, 255, 0.14)';
          ctx.strokeStyle = UI_PALETTE.cyanBright;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          this._drawRoundedRect(ctx, slotX, slotY, slotW, slotH, 8);
          ctx.fill();
          ctx.stroke();
        }
        this.buttons.push({ id: `codex_select_${it.id}`, x: slotX, y: slotY, w: slotW, h: slotH });

        this._drawArmoredVillainSprite(ctx, it.kind, sx, eSpriteY, eScale, nowT + i * 0.9, false);
        const kills = getKills(it);
        ctx.textAlign = 'center';
        ctx.fillStyle = isSel ? UI_PALETTE.cyanBright : UI_PALETTE.textMain;
        this._drawFittedText(ctx, it.name, sx, Math.min(contentTop + leftBoxH - 18, eSpriteY + 26 * eScale + 12), Math.max(30, slotW - 4), {
          weight: 700,
          maxSize: leftBoxW < 300 ? 8.2 : 9.8,
          minSize: 6.4,
          fontType: 'display',
        });
        ctx.fillStyle = kills > 0 ? UI_PALETTE.emerald : UI_PALETTE.textMuted;
        this._drawFittedText(ctx, `${kills} KILLED`, sx, Math.min(contentTop + leftBoxH - 7, eSpriteY + 26 * eScale + 23), Math.max(30, slotW - 4), {
          weight: 700,
          maxSize: leftBoxW < 300 ? 7.2 : 8.4,
          minSize: 6.0,
          fontType: 'mono',
        });
      }

      // Right Card: Bosses (5 Unique)
      ctx.fillStyle = UI_PALETTE.cardBg;
      ctx.strokeStyle = UI_PALETTE.hairline;
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      this._drawRoundedRect(ctx, rightBoxX, rightBoxY, rightBoxW, rightBoxH, 12);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.fillStyle = UI_PALETTE.amber;
      this._drawFittedText(ctx, 'Sector Bosses (Tap for Weak-Point Intel)', rightBoxX + 12, rightBoxY + 15, rightBoxW - 24, {
        weight: 800,
        maxSize: isTinyH ? 10.5 : 12.2,
        fontType: 'display',
      });

      const showcaseBosses = CODEX_ENTRIES.filter((e) => e.category === 'boss');
      const bSlotW = rightBoxW / showcaseBosses.length;
      const bSpriteY = rightBoxY + Math.max(40, Math.round(rightBoxH * 0.44));
      const bScale = Math.max(0.54, Math.min(1.38, Math.min(bSlotW / 66, rightBoxH / 128)));
      for (let i = 0; i < showcaseBosses.length; i++) {
        const b = showcaseBosses[i];
        const bx = rightBoxX + bSlotW * (i + 0.5);
        const slotX = rightBoxX + bSlotW * i + 2;
        const slotY = rightBoxY + 26;
        const slotW = bSlotW - 4;
        const slotH = rightBoxH - 30;
        const isSel = selectedId === b.id;
        if (isSel) {
          ctx.fillStyle = 'rgba(255, 190, 77, 0.14)';
          ctx.strokeStyle = UI_PALETTE.amber;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          this._drawRoundedRect(ctx, slotX, slotY, slotW, slotH, 8);
          ctx.fill();
          ctx.stroke();
        }
        this.buttons.push({ id: `codex_select_${b.id}`, x: slotX, y: slotY, w: slotW, h: slotH });

        this._drawArmoredVillainSprite(ctx, b.kind, bx, bSpriteY, bScale, nowT + i * 0.7, false);
        const bKills = getKills(b);
        ctx.textAlign = 'center';
        ctx.fillStyle = isSel ? UI_PALETTE.amber : UI_PALETTE.textMain;
        this._drawFittedText(ctx, b.name, bx, Math.min(rightBoxY + rightBoxH - 18, bSpriteY + 26 * bScale + 12), Math.max(28, slotW - 4), {
          weight: 700,
          maxSize: rightBoxW < 360 ? 7.6 : 9.2,
          minSize: 6.2,
          fontType: 'display',
        });
        ctx.fillStyle = bKills > 0 ? UI_PALETTE.emerald : UI_PALETTE.textMuted;
        this._drawFittedText(ctx, `${bKills} DEFEATED`, bx, Math.min(rightBoxY + rightBoxH - 7, bSpriteY + 26 * bScale + 23), Math.max(28, slotW - 4), {
          weight: 700,
          maxSize: rightBoxW < 360 ? 7.0 : 8.2,
          minSize: 5.8,
          fontType: 'mono',
        });
      }

      // Bottom Tactical Intel Dossier Strip
      const selEntry = CODEX_ENTRIES.find((e) => e.id === selectedId) || CODEX_ENTRIES[0];
      const dossierY = contentTop + cardsH + 8;
      const selKills = getKills(selEntry);
      const tokenUnlocked = !selEntry.token || tokenSet.has(selEntry.token) || selKills > 0;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.strokeStyle = tokenUnlocked ? UI_PALETTE.cyan : UI_PALETTE.hairline;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      this._drawRoundedRect(ctx, innerX, dossierY, innerW, dossierH, 10);
      ctx.fill();
      ctx.stroke();

      const isBossCodex = selEntry.category === 'boss';
      const dossierTextW = isBossCodex ? Math.max(110, innerW - 116) : innerW - 24;
      ctx.textAlign = 'left';
      ctx.fillStyle = UI_PALETTE.amber;
      this._drawFittedText(
        ctx,
        `${selEntry.name.toUpperCase()}  •  THREAT: ${selEntry.threat}  •  ${isBossCodex ? 'DEFEATED' : 'KILLS'}: ${selKills}`,
        innerX + 12,
        dossierY + (isTinyH ? 13 : 18),
        dossierTextW,
        { weight: 800, maxSize: isTinyH ? 9.2 : 11.2, fontType: 'display' }
      );
      ctx.fillStyle = tokenUnlocked ? UI_PALETTE.textMain : UI_PALETTE.textMuted;
      this._drawFittedText(
        ctx,
        tokenUnlocked ? selEntry.tactic : `Clear Campaign Sectors or destroy 1x ${selEntry.name} to decrypt counter-tactics.`,
        innerX + 12,
        dossierY + (isTinyH ? 29 : 39),
        dossierTextW,
        { weight: 600, maxSize: isTinyH ? 8.2 : 10, fontType: 'body' }
      );
      if (isBossCodex) {
        const pBtnW = Math.min(92, Math.floor(innerW * 0.25));
        const pBtnH = isTinyH ? 26 : 32;
        this._drawButton(
          ctx,
          'practice_codex_boss',
          innerX + innerW - pBtnW - 8,
          dossierY + Math.floor((dossierH - pBtnH) / 2),
          pBtnW,
          pBtnH,
          '⚡ PRACTICE',
          UI_PALETTE.amber,
          { variant: 'gold', fontSize: isTinyH ? 8.2 : 9.4, radius: 8 }
        );
      }

      ctx.restore();
      return;
    }

    if (activeBadgesTab === 'bosses') {
      // Full 50-Boss Collection Gallery + Direct Practice
      const codexStats = Storage.getCodexStats?.() || { enemyKills: {}, bossKills: {} };
      const encounteredSet = new Set((Storage.getEncounteredBosses?.() || []).map((k) => String(k)));
      const unlockedCount = BOSS_CATALOG_50.filter(
        (b) =>
          encounteredSet.has(b.id) ||
          encounteredSet.has(String(b.idNum)) ||
          (codexStats.bossKills?.[b.id] || 0) > 0 ||
          (codexStats.bossKills?.[String(b.idNum)] || 0) > 0
      ).length;

      const topBarH = isTinyH ? 26 : 32;
      const cols = panelW >= 620 ? 4 : 2;
      const perPage = cols === 4 ? 8 : 6;
      const totalPages = Math.max(1, Math.ceil(BOSS_CATALOG_50.length / perPage));
      const page = Math.max(0, Math.min(totalPages - 1, game.bossGalleryPage || 0));
      const slice = BOSS_CATALOG_50.slice(page * perPage, (page + 1) * perPage);

      // Summary + pagination header bar
      ctx.fillStyle = UI_PALETTE.cardBg;
      ctx.strokeStyle = UI_PALETTE.hairline;
      ctx.lineWidth = 1;
      ctx.beginPath();
      this._drawRoundedRect(ctx, innerX, contentTop, innerW, topBarH, 8);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = UI_PALETTE.amber;
      ctx.font = `800 ${isTinyH || panelW < 400 ? 9.2 : 10.5}px ${UI_FONTS.display}`;
      ctx.fillText(
        `GALACTIC ARCHIVE: ${unlockedCount}/50 ENCOUNTERED`,
        innerX + 10,
        contentTop + topBarH / 2
      );

      const navBtnW = isTinyH ? 50 : 62;
      const navBtnH = topBarH - 6;
      this._drawButton(
        ctx,
        'boss_gallery_prev',
        innerX + innerW - navBtnW * 2 - 48,
        contentTop + 3,
        navBtnW,
        navBtnH,
        '◀ PREV',
        UI_PALETTE.cyan,
        { variant: page > 0 ? 'secondary' : 'ghost', fontSize: 8.5, radius: 7 }
      );
      ctx.textAlign = 'center';
      ctx.fillStyle = UI_PALETTE.textSub;
      ctx.font = `700 9.5px ${UI_FONTS.mono}`;
      ctx.fillText(
        `${page + 1}/${totalPages}`,
        innerX + innerW - navBtnW - 24,
        contentTop + topBarH / 2
      );
      this._drawButton(
        ctx,
        'boss_gallery_next',
        innerX + innerW - navBtnW - 4,
        contentTop + 3,
        navBtnW,
        navBtnH,
        'NEXT ▶',
        UI_PALETTE.cyan,
        { variant: page < totalPages - 1 ? 'secondary' : 'ghost', fontSize: 8.5, radius: 7 }
      );

      // Paginated Boss Cards
      const gridTop = contentTop + topBarH + 8;
      const gridH = Math.max(70, contentH - topBarH - 8);
      const rows = Math.max(1, Math.ceil(slice.length / cols));
      const cGap = 8;
      const rGap = 8;
      const cW = Math.floor((innerW - cGap * (cols - 1)) / cols);
      const cH = Math.floor((gridH - rGap * (rows - 1)) / rows);

      slice.forEach((b, idx) => {
        const colIdx = idx % cols;
        const rowIdx = Math.floor(idx / cols);
        const bx = innerX + colIdx * (cW + cGap);
        const by = gridTop + rowIdx * (cH + rGap);
        const isUnlocked =
          encounteredSet.has(b.id) ||
          encounteredSet.has(String(b.idNum)) ||
          (codexStats.bossKills?.[b.id] || 0) > 0 ||
          (codexStats.bossKills?.[String(b.idNum)] || 0) > 0;
        const kills = (codexStats.bossKills?.[b.id] || 0) + (codexStats.bossKills?.[String(b.idNum)] || 0);
        const cardCol = isUnlocked ? b.accentColor || UI_PALETTE.amber : '#475569';

        ctx.fillStyle = isUnlocked ? 'rgba(13, 24, 48, 0.92)' : 'rgba(8, 13, 26, 0.72)';
        ctx.strokeStyle = isUnlocked ? _hexToRgba(cardCol, 0.65) : UI_PALETTE.hairline;
        ctx.lineWidth = isUnlocked ? 1.3 : 0.9;
        ctx.beginPath();
        this._drawRoundedRect(ctx, bx, by, cW, cH, 10);
        ctx.fill();
        ctx.stroke();

        // Top stripe & silhouette node
        ctx.fillStyle = isUnlocked ? _hexToRgba(cardCol, 0.85) : 'rgba(100, 116, 139, 0.35)';
        this._drawRoundedRect(ctx, bx + 8, by + 5, cW - 16, 3, 2);
        ctx.fill();

        const iconR = isTinyH ? 10 : 12;
        const ix = bx + 18;
        const iy = by + Math.min(28, cH * 0.34);
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = (Math.PI / 3) * k - Math.PI / 6;
          const px = ix + Math.cos(a) * iconR;
          const py = iy + Math.sin(a) * iconR;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fillStyle = isUnlocked ? _hexToRgba(cardCol, 0.25) : 'rgba(15, 23, 42, 0.95)';
        ctx.strokeStyle = isUnlocked ? cardCol : '#334155';
        ctx.lineWidth = 1.4;
        ctx.fill();
        ctx.stroke();

        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = isUnlocked ? '#f8fafc' : '#64748b';
        this._drawFittedText(
          ctx,
          isUnlocked ? `#${b.idNum} ${b.name}` : `#${b.idNum} CLASSIFIED`,
          bx + 34,
          by + 11,
          cW - 42,
          { weight: 800, maxSize: isTinyH ? 8.6 : 10.2, fontType: 'display' }
        );

        ctx.fillStyle = isUnlocked ? cardCol : '#475569';
        this._drawFittedText(
          ctx,
          `T${b.tier} • W${b.unlockWave} • P${b.phases}${kills > 0 ? ` • ${kills}K` : ''}`,
          bx + 34,
          by + 25,
          cW - 42,
          { weight: 700, maxSize: isTinyH ? 7.5 : 8.4, minSize: 6.2, fontType: 'mono' }
        );

        if (cH >= 64) {
          ctx.fillStyle = isUnlocked ? '#cbd5e1' : '#475569';
          this._drawFittedText(
            ctx,
            isUnlocked ? b.signatureMechanic : `REACH WAVE ${b.unlockWave} TO DECRYPT THREAT SIGNATURE`,
            bx + 10,
            by + 42,
            cW - 20,
            { weight: 500, maxSize: 8.2, fontType: 'body' }
          );
        }

        const btnH = isTinyH ? 18 : 22;
        const btnW = Math.min(cW - 16, 86);
        if (isUnlocked) {
          this._drawButton(
            ctx,
            `practice_boss_50_${b.idNum}`,
            bx + cW - btnW - 8,
            by + cH - btnH - 6,
            btnW,
            btnH,
            '⚡ PRACTICE',
            UI_PALETTE.amber,
            { variant: 'gold', fontSize: isTinyH ? 7.8 : 8.6, radius: 6 }
          );
        } else {
          ctx.textAlign = 'right';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = '#64748b';
          this._drawFittedText(ctx, `LOCKED // W${b.unlockWave}`, bx + cW - 10, by + cH - btnH / 2 - 4, cW - 20, {
            weight: 700,
            maxSize: 8.0,
            fontType: 'mono',
          });
        }
      });

      ctx.restore();
      return;
    }

    // 2b. Pilot XP Progress + Cosmetic Trail Cycle Strip (Badges & Trails Tab)
    if (activeBadgesTab !== 'bounties') {
    const xpY = contentTop;
    const xpH = isTinyH ? 28 : 40;
    const trailBtnW = Math.min(220, Math.floor(innerW * 0.44));
    const xpBoxW = innerW - trailBtnW - 8;

    ctx.fillStyle = UI_PALETTE.cardBg;
    ctx.strokeStyle = UI_PALETTE.hairline;
    ctx.lineWidth = 1;
    ctx.beginPath();
    this._drawRoundedRect(ctx, innerX, xpY, xpBoxW, xpH, 8);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = UI_PALETTE.emerald;
    this._drawFittedText(
      ctx,
      `${rank.badge} ${rank.name}  •  ${(rank.currentXp || 0).toLocaleString('en-IN')} XP`,
      innerX + 10,
      xpY + (isTinyH ? 10 : 13),
      Math.max(40, xpBoxW - 18),
      { weight: 700, maxSize: isTinyH || panelW < 380 ? 9.5 : 10.8, fontType: 'display' }
    );
    if (!isTinyH) {
      const barW = xpBoxW - 20;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
      this._drawRoundedRect(ctx, innerX + 10, xpY + 25, barW, 5, 3);
      ctx.fill();
      ctx.fillStyle = UI_PALETTE.cyan;
      this._drawRoundedRect(ctx, innerX + 10, xpY + 25, Math.max(6, barW * (rank.progress || 0)), 5, 3);
      ctx.fill();
    }

    this._drawButton(
      ctx,
      'cycle_trail',
      innerX + xpBoxW + 8,
      xpY,
      trailBtnW,
      xpH,
      `TRAIL: ${activeTrail?.name || 'ION CYAN'}`,
      activeTrail?.color || UI_PALETTE.cyan,
      { variant: 'active', fontSize: isTinyH || panelW < 380 ? 8.8 : 9.8, radius: 8 }
    );

    // 4. Achievements Grid + Selectable Trails Swatches
    const bodyTop = xpY + xpH + 6;
    const bodyH = footY - bodyTop - 6;
    const showTrailRow = !isTinyH && trails.length > 0;
    const trailRowH = showTrailRow ? 38 : 0;
    const achAreaH = bodyH - (showTrailRow ? trailRowH + 8 : 0);

    const cols = 2;
    const maxDisplay = (!isTinyH && achAreaH >= 170 && ACHIEVEMENTS.length >= 8) ? 8 : 6;
    const displayAch = ACHIEVEMENTS.slice(0, maxDisplay);
    const rows = Math.max(1, Math.ceil(displayAch.length / cols));
    const gap = isTinyH ? 4 : 6;
    const cardW = Math.floor((innerW - gap) / cols);
    const cardH = Math.max(24, Math.min(68, Math.floor((achAreaH - gap * (rows - 1)) / rows)));

    const maxClearedLvl = prog.completedLevels?.length ? Math.max(...prog.completedLevels) : 0;
    const careerForAch = Storage.getCareerStats?.() || {};
    const achProgMap = {
      first_blood: Math.min(1, (careerForAch.totalKills || 0) / 1),
      first_clear: Math.min(1, maxClearedLvl / 1),
      frontier_boss: Math.min(1, maxClearedLvl / 5),
      boss_hunter: Math.min(1, (careerForAch.totalBossKills || 0) / 5),
      atomic_expert: achUnlocked.has('atomic_expert') ? 1 : 0,
      sector_5_clear: Math.min(1, maxClearedLvl / 25),
      campaign_complete: Math.min(1, maxClearedLvl / 50),
      combo_12: Math.min(1, (careerForAch.highestCombo || 0) / 12),
      combo_20: Math.min(1, (careerForAch.highestCombo || 0) / 20),
      no_damage_level: 0,
    };

    for (let i = 0; i < displayAch.length; i++) {
      const ach = displayAch[i];
      const col = i % cols;
      const row = Math.floor(i / cols);
      const ax = innerX + col * (cardW + gap);
      const ay = bodyTop + row * (cardH + gap);
      const cw = col === 1 ? innerW - cardW - gap : cardW;
      const isDone = achUnlocked.has(ach.id);
      const achProg = isDone ? 1 : (achProgMap[ach.id] ?? 0);

      ctx.fillStyle = isDone ? 'rgba(16, 48, 40, 0.85)' : UI_PALETTE.cardBg;
      ctx.strokeStyle = isDone ? UI_PALETTE.emerald : UI_PALETTE.hairline;
      ctx.lineWidth = isDone ? 1.4 : 1;
      ctx.beginPath();
      this._drawRoundedRect(ctx, ax, ay, cw, cardH, 9);
      ctx.fill();
      ctx.stroke();

      const hasMedallion = cardH >= 32 && cw >= 120;
      const medR = hasMedallion ? Math.min(14, Math.max(10, Math.floor(cardH * 0.27))) : 0;
      if (hasMedallion) {
        this._drawAchievementMedallion(ctx, ax + 10 + medR, ay + cardH * 0.48, medR, ach.id, isDone);
      }
      const txtX = ax + (hasMedallion ? 18 + medR * 2 : 10);
      const txtW = Math.max(40, cw - (txtX - ax) - 8);

      ctx.textAlign = 'left';
      ctx.fillStyle = isDone ? UI_PALETTE.emerald : UI_PALETTE.textMain;
      this._drawFittedText(ctx, ach.name, txtX, ay + cardH * (cardH < 36 ? 0.5 : 0.30), txtW, {
        weight: 800,
        maxSize: cardH < 36 ? 9 : 10.6,
        fontType: 'display',
      });
      if (cardH >= 36) {
        ctx.fillStyle = isDone ? UI_PALETTE.textMuted : UI_PALETTE.amber;
        this._drawFittedText(
          ctx,
          `${panelW < 380 ? `+${ach.credits} CR` : `${ach.desc} (+${ach.credits} CR)`}`,
          txtX,
          ay + cardH * 0.63,
          txtW,
          { weight: 600, maxSize: panelW < 380 ? 8.0 : 9.0, fontType: 'body' }
        );
        if (cardH >= 46) {
          const barW = Math.max(36, txtW);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
          this._drawRoundedRect(ctx, txtX, ay + cardH - 8, barW, 3.2, 2);
          ctx.fill();
          if (achProg > 0) {
            ctx.fillStyle = isDone ? UI_PALETTE.emerald : UI_PALETTE.cyan;
            this._drawRoundedRect(ctx, txtX, ay + cardH - 8, Math.max(4, barW * achProg), 3.2, 2);
            ctx.fill();
          }
        }
      }
    }

    if (showTrailRow) {
      const tY = bodyTop + cardH * rows + gap * (rows - 1) + 8;
      const tGap = 5;
      const tW = Math.floor((innerW - tGap * (trails.length - 1)) / trails.length);
      for (let i = 0; i < trails.length; i++) {
        const tr = trails[i];
        const tx = innerX + i * (tW + tGap);
        const tw = i === trails.length - 1 ? innerW - tW * (trails.length - 1) - tGap * (trails.length - 1) : tW;
        const isUnl = unlockedTrails.has(tr.id);
        const isEq = tr.id === activeTrailId;
        const lbl = panelW < 420 ? tr.name.split(' ')[0] : tr.name;
        const tag = isEq ? `✓ ${lbl}` : (isUnl ? lbl : `${lbl} ⬡${tr.cost}`);
        this._drawButton(ctx, `badges_trail_${tr.id}`, tx, tY, tw, trailRowH, tag, tr.color, {
          variant: isEq ? 'active' : 'secondary',
          fontSize: panelW < 420 ? 8.2 : 9,
          radius: 8,
        });
        // Glowing trail color beam preview inside bottom of each swatch
        ctx.save();
        ctx.strokeStyle = tr.color || UI_PALETTE.cyan;
        this._applyGlow(ctx, tr.color || UI_PALETTE.cyan, isEq ? 9 : 4);
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(tx + 8, tY + trailRowH - 5.5);
        ctx.lineTo(tx + tw - 8, tY + trailRowH - 5.5);
        ctx.stroke();
        ctx.restore();
      }
      if (bodyH - (tY - bodyTop + trailRowH) >= 24) {
        ctx.textAlign = 'center';
        ctx.fillStyle = UI_PALETTE.textMuted;
        this._drawFittedText(ctx, `Blueprints & Codex Unlocked: ${tokenSet.size}  •  Equip modules inside Ship Hangar`, cx, footY - 12, innerW - 16, {
          weight: 600,
          maxSize: 9.2,
          fontType: 'body',
        });
      }
    }
    } else if (activeBadgesTab === 'bounties') {
      const items = bountiesState.items || [];
      const bGap = isTinyH ? 6 : 10;
      const headerStripH = isTinyH ? 18 : 24;
      const nowD = new Date();
      const minsLeft = Math.max(0, 24 * 60 - (nowD.getUTCHours() * 60 + nowD.getUTCMinutes()));
      const resetLbl = `${Math.floor(minsLeft / 60)}h ${String(minsLeft % 60).padStart(2, '0')}m`;
      const weeklyInfo = Storage.getWeeklyChallenge?.();
      const streakInfo = Storage.getRunStreak?.() || { count: 0, bonusPct: 0 };
      const streakTag = streakInfo.count >= 2 ? `  •  🔥 ${streakInfo.count}x (+${streakInfo.bonusPct}%)` : '';
      const weeklyTag = weeklyInfo ? `  •  WK: ${weeklyInfo.name}` : '';
      ctx.textAlign = 'center';
      ctx.fillStyle = UI_PALETTE.amber;
      this._drawFittedText(
        ctx,
        `DAILY BOUNTIES (${bountiesState.dateKey || 'TODAY'})  •  RESETS ${resetLbl}${weeklyTag}${streakTag}`,
        cx,
        contentTop + headerStripH * 0.5,
        innerW - 12,
        { weight: 700, maxSize: isTinyH ? 9.0 : 10.2, fontType: 'display' }
      );

      const listTop = contentTop + headerStripH + 4;
      const listH = Math.max(90, footY - listTop - 8);
      const cardH = Math.max(38, Math.floor((listH - bGap * 2) / 3));

      for (let i = 0; i < items.length && i < 3; i++) {
        const b = items[i];
        const by = listTop + i * (cardH + bGap);
        const isReady = !b.claimed && b.progress >= b.target;

        ctx.fillStyle = b.claimed
          ? 'rgba(15, 23, 42, 0.72)'
          : isReady
            ? 'rgba(12, 46, 36, 0.9)'
            : UI_PALETTE.cardBg;
        ctx.strokeStyle = b.claimed ? 'rgba(148, 163, 184, 0.22)' : isReady ? UI_PALETTE.emerald : 'rgba(251, 191, 36, 0.45)';
        ctx.lineWidth = isReady ? 1.6 : 1.1;
        ctx.beginPath();
        this._drawRoundedRect(ctx, innerX, by, innerW, cardH, 10);
        ctx.fill();
        ctx.stroke();

        const btnW = Math.min(120, Math.max(84, innerW * 0.25));
        const textMaxW = innerW - btnW - 26;
        ctx.textAlign = 'left';
        ctx.fillStyle = b.claimed ? UI_PALETTE.textMuted : isReady ? UI_PALETTE.emerald : UI_PALETTE.textMain;
        this._drawFittedText(ctx, b.title, innerX + 12, by + cardH * 0.28, textMaxW - 6, {
          weight: 800,
          maxSize: cardH < 52 ? 10.5 : 12.5,
          fontType: 'display',
        });

        ctx.fillStyle = UI_PALETTE.textSub;
        this._drawFittedText(ctx, `${b.desc} (${b.progress}/${b.target})`, innerX + 12, by + cardH * 0.56, textMaxW - 6, {
          weight: 600,
          maxSize: cardH < 52 ? 8.5 : 9.8,
          fontType: 'body',
        });

        // Progress bar inside card
        const progBarW = Math.max(80, textMaxW - 8);
        const progBarY = by + cardH * 0.78;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
        this._drawRoundedRect(ctx, innerX + 12, progBarY, progBarW, 4.5, 3);
        ctx.fill();
        ctx.fillStyle = b.claimed ? '#64748b' : isReady ? UI_PALETTE.emerald : UI_PALETTE.amber;
        this._drawRoundedRect(ctx, innerX + 12, progBarY, progBarW * Math.min(1, b.progress / Math.max(1, b.target)), 4.5, 3);
        ctx.fill();

        const cBtnX = innerX + innerW - btnW - 10;
        const cBtnH = Math.min(34, cardH - 12);
        const cBtnY = by + (cardH - cBtnH) / 2;
        const cLabel = b.claimed ? 'CLAIMED ✓' : isReady ? `CLAIM +⬡${b.rewardScrap}` : `+⬡${b.rewardScrap} CR`;
        this._drawButton(ctx, `claim_bounty_${b.id}`, cBtnX, cBtnY, btnW, cBtnH, cLabel, b.claimed ? '#64748b' : isReady ? UI_PALETTE.emerald : UI_PALETTE.amber, {
          variant: isReady ? 'active' : 'secondary',
          fontSize: panelW < 380 ? 8.5 : 9.5,
          radius: 8,
        });
      }
    }

    ctx.restore();
  }

  _drawDeckMenuButton(ctx, id, x, y, w, h, label, color, isHighlighted = false) {
    this.buttons.push({ id, x, y, w, h });
    const isPrimary = id === 'start';
    const isResume = id === 'resume_suspended';
    const isHovered = this.hoveredButtonId === id;
    const isPressed = this.isButtonPressed(id);
    const radius = 9;
    ctx.save();

    if (isPressed) {
      const mcx = x + w * 0.5;
      const mcy = y + h * 0.5;
      ctx.translate(mcx, mcy);
      ctx.scale(0.968, 0.968);
      ctx.translate(-mcx, -mcy);
    }

    if (isPrimary || isResume) {
      const topC = isResume ? (isHovered || isPressed ? '#a7f3d0' : '#34d399') : (isHovered || isPressed ? '#e0f9ff' : '#38e8ff');
      const botC = isResume ? '#10b981' : (isHovered ? '#38bdf8' : '#0284c7');
      if (typeof ctx.createLinearGradient === 'function') {
        const g = ctx.createLinearGradient(x, y, x, y + h);
        g.addColorStop(0, topC);
        g.addColorStop(1, botC);
        ctx.fillStyle = g;
      } else {
        ctx.fillStyle = topC;
      }
      ctx.strokeStyle = isPressed ? '#ffffff' : (isResume ? '#a7f3d0' : '#bae6fd');
      ctx.lineWidth = isPressed ? 2.0 : 1.6;
      this._applyGlow(ctx, _hexToRgba(isResume ? '#34d399' : '#38bdf8', isHovered || isPressed ? 0.6 : 0.35), isHovered || isPressed ? 18 : 12);
    } else {
      const isBountyBtn = id === 'open_bounties';
      const bountyPulse = isBountyBtn && isHighlighted
        ? 0.5 + 0.5 * Math.sin(((typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.005))
        : 0;
      const baseAlpha = isPressed ? 0.28 : isHovered ? 0.22 : isHighlighted ? (0.18 + bountyPulse * 0.14) : isBountyBtn ? 0.12 : 0.05;
      if (typeof ctx.createLinearGradient === 'function') {
        const g = ctx.createLinearGradient(x, y, x + w, y + h);
        g.addColorStop(0, _hexToRgba(color, baseAlpha));
        g.addColorStop(1, isHovered || isHighlighted ? 'rgba(10, 18, 36, 0.90)' : 'rgba(8, 14, 28, 0.72)');
        ctx.fillStyle = g;
      } else {
        ctx.fillStyle = isHovered || isPressed ? 'rgba(22, 38, 68, 0.94)' : 'rgba(9, 16, 34, 0.74)';
      }
      ctx.strokeStyle = isPressed
        ? '#ffffff'
        : isHovered
          ? _hexToRgba(color, 0.9)
          : isHighlighted
            ? _hexToRgba(color, 0.65 + bountyPulse * 0.3)
            : isBountyBtn
              ? _hexToRgba(color, 0.48)
              : 'rgba(148, 163, 184, 0.24)';
      ctx.lineWidth = isHovered || isPressed || (isBountyBtn && isHighlighted) ? 1.65 : 1.1;
      if (isHovered || isHighlighted || isPressed || isBountyBtn) {
        this._applyGlow(ctx, _hexToRgba(color, isBountyBtn && isHighlighted ? 0.38 + bountyPulse * 0.28 : 0.35), isBountyBtn && isHighlighted ? 14 : 10);
      }
    }

    const cut = Math.min(9, Math.max(5, Math.floor(h * 0.22)));
    this._drawChamferRect(ctx, x, y, w, h, cut);
    ctx.fill();
    ctx.stroke();
    if (!isPrimary && !isResume && (isHovered || isHighlighted)) {
      ctx.save();
      ctx.strokeStyle = _hexToRgba(color, 0.55);
      ctx.lineWidth = 2.0;
      this._drawChamferRect(ctx, x - 2, y - 2, w + 4, h + 4, Math.min(11, cut + 2));
      ctx.stroke();
      ctx.restore();
    }

    // Animated specular sweep across Hero CTA buttons
    if ((isPrimary || isResume) && w > 40) {
      const tMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const sweep = ((tMs * 0.00072) % 2.0) - 0.5;
      if (sweep >= 0 && sweep <= 1) {
        const sx = x + w * sweep;
        ctx.save();
        this._drawChamferRect(ctx, x, y, w, h, cut);
        ctx.clip();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
        ctx.beginPath();
        ctx.moveTo(sx - 12, y);
        ctx.lineTo(sx + 8, y);
        ctx.lineTo(sx - 6, y + h);
        ctx.lineTo(sx - 26, y + h);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    // Subtle top gloss rim inside button
    ctx.shadowBlur = 0;
    ctx.strokeStyle = (isPrimary || isResume) ? 'rgba(255, 255, 255, 0.48)' : 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + 8, y + 1.2);
    ctx.lineTo(x + w - 8, y + 1.2);
    ctx.stroke();

    if (!isPrimary && !isResume) {
      const barH = Math.max(8, h - 14);
      ctx.fillStyle = isHighlighted || isHovered ? color : _hexToRgba(color, 0.72);
      ctx.beginPath();
      this._drawRoundedRect(ctx, x + 5, y + (h - barH) / 2, 3.2, barH, 2);
      ctx.fill();
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const isHero = isPrimary || isResume;
    const fontSize = isHero ? (w < 170 ? 13.0 : 14.8) : (w < 170 ? 10.8 : 12.2);
    // Crisp dark top-shadow & bottom bevel for arcade deck depth
    ctx.shadowBlur = 0;
    ctx.strokeStyle = isHero ? 'rgba(0, 12, 26, 0.34)' : 'rgba(2, 6, 18, 0.55)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(x + 8, y + h - 1.3);
    ctx.lineTo(x + w - 8, y + h - 1.3);
    ctx.stroke();

    // Right micro-chevron indicator on hero/highlighted actions
    if (isHero && w >= 120) {
      ctx.fillStyle = 'rgba(4, 16, 31, 0.72)';
      ctx.beginPath();
      ctx.moveTo(x + w - 16, y + h * 0.5 - 4);
      ctx.lineTo(x + w - 10, y + h * 0.5);
      ctx.lineTo(x + w - 16, y + h * 0.5 + 4);
      ctx.closePath();
      ctx.fill();
    }

    ctx.fillStyle = isHero ? '#04101f' : (isHovered || isHighlighted ? '#ffffff' : '#e2e8f0');
    const dispLabel = !isHero && (isHovered || isHighlighted) && w >= 120 ? `${label} ›` : label;
    this._drawFittedText(ctx, dispLabel, x + w / 2 + (isHero ? -3 : 2), y + h / 2 + 0.5, w - 24, {
      weight: isHero ? 900 : 800,
      maxSize: fontSize,
      minSize: 6.2,
      fontType: 'display',
      tracking: isHero ? '1.3px' : '0.8px',
      textShadow: isHero ? null : 'rgba(2, 6, 18, 0.72)',
    });
    ctx.restore();
  }

  _renderHangarSubscreen(ctx, game) {
    const cx = this.width / 2;
    const isDesktop = this.width >= 680 && this.height >= 480;
    const isPortraitDock = !isDesktop && this.height >= 470;
    const isShort = this.height < 580;
    const safeTop = this._getSafeTopInset(12);
    const panelW = Math.min(900, this.width - 14);
    const panelH = Math.min(this.height - safeTop - 12, isDesktop ? 560 : 640);
    const leftX = Math.floor(cx - panelW / 2);
    const topY = safeTop + Math.max(0, Math.floor((this.height - safeTop - 12 - panelH) / 2));

    const catalog = Storage.HANGAR_CATALOG || { weapons: [], dash: [], passives: [], atomCore: [] };
    const unlocked = Storage.getHangarUnlocks?.() || ['standard', 'standard_phase', 'standard_atom'];
    const loadout = Storage.getHangarLoadout?.() || { weapon: 'standard', dash: 'standard_phase', passives: [], atomCore: 'standard_atom' };
    const scrap = Storage.getScrap?.() ?? 0;

    const tabs = [
      { id: 'weapons', label: 'WEAPONS', color: UI_PALETTE.cyan, short: 'WPN', icon: 'weapons' },
      { id: 'dash', label: 'DASH', color: UI_PALETTE.violet, short: 'DSH', icon: 'dash' },
      { id: 'passives', label: 'PASSIVES', color: '#60a5fa', short: 'PAS', icon: 'passives' },
      { id: 'atomCore', label: 'ATOM CORE', color: UI_PALETTE.magenta, short: 'ATM', icon: 'atomCore' },
      { id: 'store', label: 'STORE', color: UI_PALETTE.emerald, short: 'SHOP', icon: 'store' },
    ];
    const activeTab = game.hangarTab || 'weapons';
    const isStoreTab = activeTab === 'store';
    const tabColor = (tabs.find((t) => t.id === activeTab) || tabs[0]).color;
    const modules = isStoreTab
      ? (Storage.STORE_CATALOG || []).filter((m) => m.kind !== 'ad' || game.monetization?.isAdSupported?.())
      : (catalog[activeTab] || []);
    const selectedMod = modules.find((m) => m.id === game.hangarSelectedId) || modules[0];
    const hoveredMod = this.hoveredButtonId?.startsWith?.('hangar_card_')
      ? modules.find((m) => `hangar_card_${m.id}` === this.hoveredButtonId)
      : null;
    const detailMod = hoveredMod || selectedMod;
    const isHoverComparing = Boolean(hoveredMod && hoveredMod.id !== selectedMod?.id);
    const nextGoal = Storage.getNextUnlockGoal?.();
    const romanTier = (cost) => (!cost || cost <= 0 ? 'I' : cost < 1000 ? 'II' : cost < 2200 ? 'III' : 'IV');

    ctx.save();
    ctx.fillStyle = 'rgba(4, 7, 15, 0.90)';
    ctx.fillRect(0, 0, this.width, this.height);
    this._drawAmbientSceneLight(ctx, leftX + panelW * 0.72, topY + panelH * 0.25, tabColor, '#f59e0b', { keyAlpha: 0.12, warmAlpha: 0.08 });
    this._drawGlassPanel(ctx, leftX, topY, panelW, panelH, tabColor);

    // 1. FLEET DOCK HEADER (SHIP HANGAR + FLEET DOCK 04 + SCRAP + Audio/Settings icons)
    const headerH = panelH < 340 ? 34 : 46;
    const hangarSkin = Storage.getShipSkin?.() || 'cyan';
    const hangarMastery = Storage.getShipMastery?.(hangarSkin) || { level: 1 };
    const hangarSet = Storage.getHangarSetBonus?.(Storage.getHangarLoadout?.() || {}, hangarSkin);
    const dockBadge = hangarSet?.id
      ? `◆ MASTERY LV.${hangarMastery.level} · ${hangarSet.name}`
      : `◆ FLEET DOCK 04 · MASTERY LV.${hangarMastery.level}`;
    this._drawFleetDockHeader(ctx, leftX, topY, panelW, headerH, {
      title: 'SHIP HANGAR',
      subBadge: dockBadge,
      rightText: `⬡ ${scrap.toLocaleString('en-IN')} SCRAP`,
      rightAccent: UI_PALETTE.amber,
      accent: tabColor,
      compactIcons: panelW >= 360
        ? [
          { id: 'toggle_sfx', label: game.sound?.muted ? '🔇' : '🔊', color: game.sound?.muted ? '#64748b' : UI_PALETTE.cyan },
          { id: 'open_settings', label: '⚙', color: '#94a3b8' },
        ]
        : null,
    });

    // Footer Buttons ([✈ TEST FLIGHT] | [▶ LAUNCH RUN] | [← BACK / BACK TO TITLE])
    const footerH = panelH < 340 ? 34 : 42;
    const footY = topY + panelH - footerH + 3;
    const footBtnH = panelH < 340 ? 26 : 32;
    this._drawFleetFooterBar(
      ctx,
      [
        { id: 'hangar_test_flight', label: panelW < 420 ? '✈ TEST FLIGHT' : '✈ TEST FLIGHT (FREE)', color: UI_PALETTE.emerald, variant: 'secondary' },
        { id: 'hangar_launch', label: 'LAUNCH RUN', icon: 'play', color: UI_PALETTE.cyan, variant: 'solid_cyan' },
        { id: 'close_settings', label: panelW < 380 ? '← BACK' : 'BACK TO TITLE', color: UI_PALETTE.textMuted, variant: 'secondary' },
      ],
      cx,
      footY,
      panelW - 22,
      footBtnH
    );

    const bodyTop = topY + headerH + 6;
    const bodyH = footY - bodyTop - 6;

    const isEquippedMod = (cat, modId) => {
      if (cat === 'store') return modId === 'remove_ads_vip' && Boolean(Storage.isAdsRemoved?.());
      if (cat === 'weapons') return loadout.weapon === modId;
      if (cat === 'dash') return loadout.dash === modId;
      if (cat === 'atomCore') return loadout.atomCore === modId;
      return Array.isArray(loadout.passives) && loadout.passives.includes(modId);
    };

    if (isDesktop) {
      // DESKTOP 3-COLUMN HANGAR LAYOUT (Left Nav | Center Ship + Grid | Right Detail Panel)
      const navW = 128;
      const detailW = 212;
      const centerW = panelW - navW - detailW - 32;
      const navX = leftX + 10;
      const centerX = navX + navW + 8;
      const detailX = centerX + centerW + 8;

      // Left Vertical Tabs
      for (let i = 0; i < tabs.length; i++) {
        const t = tabs[i];
        const ty = bodyTop + i * 40;
        const isAct = t.id === activeTab;
        this._drawButton(ctx, `hangar_tab_${t.id}`, navX, ty, navW, 33, t.label, t.color, {
          variant: isAct ? 'active' : 'secondary',
          fontSize: 10.5,
          radius: 9,
        });
        const catItems = t.id === 'store' ? [] : (catalog[t.id] || []);
        const hasAfford = catItems.some((m) => (m.cost || 0) > 0 && !unlocked.includes(m.id) && scrap >= (m.cost || 0));
        if (hasAfford) {
          ctx.save();
          ctx.fillStyle = UI_PALETTE.emerald;
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(navX + navW - 7, ty + 7, 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }

      // Desktop Left Column Lower Deck: 3 Saved Loadout Slots + 4 One-Tap Build Archetypes
      const slotHdrY = bodyTop + tabs.length * 40 + 8;
      if (slotHdrY + 74 <= bodyTop + bodyH) {
        const activeSlot = Storage.getActiveLoadoutSlot?.() ?? 0;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.font = `800 8.5px ${UI_FONTS.mono}`;
        ctx.fillStyle = UI_PALETTE.textMuted;
        ctx.fillText('LOADOUT SLOTS', navX + 2, slotHdrY);
        const sGap = 4;
        const sW = Math.floor((navW - sGap * 2) / 3);
        for (let s = 0; s < 3; s++) {
          const sx = navX + s * (sW + sGap);
          this._drawButton(ctx, `hangar_slot_${s}`, sx, slotHdrY + 9, sW, 22, `S${s + 1}`, s === activeSlot ? UI_PALETTE.cyan : '#64748b', {
            variant: s === activeSlot ? 'active' : 'secondary',
            fontSize: 9,
            radius: 7,
          });
        }
        const preHdrY = slotHdrY + 42;
        const archetypes = Storage.BUILD_ARCHETYPES || [];
        if (preHdrY + 62 <= bodyTop + bodyH && archetypes.length > 0) {
          ctx.textAlign = 'left';
          ctx.font = `800 8.5px ${UI_FONTS.mono}`;
          ctx.fillStyle = UI_PALETTE.textMuted;
          ctx.fillText('BUILD PRESETS', navX + 2, preHdrY);
          const pGap = 4;
          const pW = Math.floor((navW - pGap) / 2);
          for (let p = 0; p < archetypes.length; p++) {
            const ar = archetypes[p];
            const px = navX + (p % 2) * (pW + pGap);
            const py = preHdrY + 9 + Math.floor(p / 2) * 26;
            if (py + 22 <= bodyTop + bodyH) {
              this._drawButton(ctx, `hangar_preset_${ar.id}`, px, py, pW, 22, ar.short, ar.accent || UI_PALETTE.amber, {
                variant: 'secondary',
                fontSize: 7.8,
                radius: 7,
              });
            }
          }
          const affY = preHdrY + 9 + Math.ceil(archetypes.length / 2) * 26 + 4;
          if (nextGoal?.kind === 'hangar' && nextGoal.ready && affY + 24 <= bodyTop + bodyH) {
            this._drawButton(ctx, 'hangar_next_affordable', navX, affY, navW, 22, `★ BUY: ${nextGoal.itemName.split(' ')[0]}`, UI_PALETTE.emerald, {
              variant: 'active',
              fontSize: 8.2,
              radius: 7,
            });
          }
        }
      }

      // Center Top: 3D-Style Holographic Orbital Drydock Preview + Perspective Floor Turntable
      const prevH = Math.min(162, Math.floor(bodyH * 0.38));
      ctx.save();
      if (typeof ctx.createRadialGradient === 'function') {
        const sg = ctx.createRadialGradient(centerX + centerW * 0.5, bodyTop + prevH * 0.44, 12, centerX + centerW * 0.5, bodyTop + prevH * 0.44, centerW * 0.7);
        sg.addColorStop(0, 'rgba(14, 49, 86, 0.92)');
        sg.addColorStop(0.55, '#091529');
        sg.addColorStop(1, '#040916');
        ctx.fillStyle = sg;
      } else {
        ctx.fillStyle = '#091529';
      }
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.38)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      this._drawRoundedRect(ctx, centerX, bodyTop, centerW, prevH, 10);
      ctx.fill();
      ctx.stroke();
      ctx.clip();

      // Subtle holographic studio gridlines
      ctx.strokeStyle = 'rgba(67, 217, 255, 0.08)';
      ctx.lineWidth = 0.8;
      for (let gx = centerX; gx < centerX + centerW; gx += 18) {
        ctx.beginPath();
        ctx.moveTo(gx, bodyTop);
        ctx.lineTo(gx, bodyTop + prevH);
        ctx.stroke();
      }
      for (let gy = bodyTop; gy < bodyTop + prevH; gy += 18) {
        ctx.beginPath();
        ctx.moveTo(centerX, gy);
        ctx.lineTo(centerX + centerW, gy);
        ctx.stroke();
      }

      const nowOrb = (typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.0012;
      const mxPrev = game.input?.mouseX ?? -1;
      const myPrev = game.input?.mouseY ?? -1;
      const isPreviewHovered = mxPrev >= centerX && mxPrev <= centerX + centerW && myPrev >= bodyTop && myPrev <= bodyTop + prevH;
      const hoverYaw = isPreviewHovered ? ((mxPrev - (centerX + centerW * 0.5)) / Math.max(40, centerW * 0.5)) * 0.35 : 0;
      const shipRot = -Math.PI * 0.34 + Math.sin(nowOrb) * 0.14 + hoverYaw;
      const hangarPal = SKIN_PALETTES[game.player?.skin] || SKIN_PALETTES.cyan;
      const skCol = hangarPal.main;
      const shipCx = centerX + centerW * 0.5;
      const shipCy = bodyTop + prevH * 0.42;

      // 3D Elliptical Holo-Turntable Plinth below Astra-X7
      ctx.save();
      const baseY = shipCy + 34;
      ctx.strokeStyle = _hexToRgba(skCol, isPreviewHovered ? 0.65 : 0.38);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(shipCx, baseY, 64, 15, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(182, 243, 255, 0.32)';
      ctx.setLineDash([7, 6]);
      ctx.beginPath();
      ctx.ellipse(shipCx, baseY, 46, 10, 0, nowOrb, nowOrb + Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      // Animated holographic scan beam across viewport
      const scanX = centerX + ((nowOrb * 72) % (centerW + 40)) - 20;
      ctx.strokeStyle = 'rgba(67, 217, 255, 0.16)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(scanX, bodyTop);
      ctx.lineTo(scanX - 18, bodyTop + prevH);
      ctx.stroke();
      ctx.restore();

      if ((game.hangarEquipPulseTimer || 0) > 0 && !Storage.getReducedMotion?.()) {
        const ep = 1 - Math.min(1, game.hangarEquipPulseTimer / 0.55);
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - ep);
        ctx.strokeStyle = skCol;
        ctx.lineWidth = 2.6 - ep * 1.4;
        ctx.beginPath();
        ctx.arc(shipCx, shipCy, 24 + ep * 58, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      // Subtle holo reflection below 3/4 isometric Astra-X7
      ctx.save();
      ctx.globalAlpha = 0.18;
      ctx.translate(shipCx, baseY - 2);
      ctx.scale(1.05, -0.32);
      ctx.rotate(shipRot);
      if (!this._drawCombatSprite(ctx, `hero-${game.player?.skin || 'cyan'}`, 0, 0, 114, 114, Math.PI * 0.5, false)) {
        this._drawArmoredFighter(ctx, skCol, hangarPal, 1.45, true, { roll: 0.25, pitch: 0.2, gearDown: true, shipClass: game.shipIdentityId || 'interceptor' });
      }
      ctx.restore();

      ctx.save();
      ctx.translate(shipCx, shipCy + Math.sin(nowOrb * 2.2) * 3);
      ctx.transform(1.16, -0.18, 0.24, 0.8 + Math.sin(nowOrb * 1.4) * 0.04, 0, 0); // 3/4 Isometric 3D Studio Render angle
      ctx.rotate(shipRot);
      if (this._isGlowEnabled() && 'shadowBlur' in ctx) {
        ctx.shadowColor = skCol;
        ctx.shadowBlur = 16;
      }
      const drewHangarSprite = this._drawCombatSprite(ctx, `hero-${game.player?.skin || 'cyan'}`, 0, 0, 118, 118, Math.PI * 0.5, false);
      if (!drewHangarSprite) {
        this._drawArmoredFighter(
          ctx,
          skCol,
          hangarPal,
          1.68,
          true,
          { roll: Math.sin(nowOrb * 1.3) * 0.32, pitch: 0.28 + Math.cos(nowOrb) * 0.1, gearDown: true, shipClass: game.shipIdentityId || 'interceptor', bossStacks: game.player?.bossKillPowerStacks || 0, weaponMod: loadout.weapon || 'standard' }
        );
      }
      ctx.restore();

      // Flanking < / > Skin-Cycle Arrow Buttons inside Hangar 3D Drydock (clear of top badges & bottom stats)
      if (centerW >= 220 && prevH >= 146) {
        const navBtnY = Math.max(bodyTop + 76, Math.min(bodyTop + prevH - 68, Math.round(shipCy + 4)));
        this._drawButton(ctx, 'hangar_prev_skin', centerX + 10, navBtnY, 24, 24, '◀', UI_PALETTE.cyan, { variant: 'active', fontSize: 9.5, radius: 7 });
        this._drawButton(ctx, 'hangar_next_skin', centerX + centerW - 34, navBtnY, 24, 24, '▶', UI_PALETTE.cyan, { variant: 'active', fontSize: 9.5, radius: 7 });
      }

      // Render animated Atom Core preview wave inside CAD Viewport when testing Atom Core tab
      if ((game.hangarAtomPreviewTimer || 0) > 0) {
        const aProg = Math.max(0, Math.min(1, 1 - game.hangarAtomPreviewTimer / 0.75));
        const activeCore = activeTab === 'atomCore' && selectedMod ? selectedMod.id : (loadout.atomCore || 'standard_atom');
        const coreR = (activeCore === 'wide_burst' ? 76 : activeCore === 'focused_singularity' ? 42 : 58) * (0.3 + aProg * 0.75);
        const coreCol = activeCore === 'fortress_core' ? '#38f2ff' : activeCore === 'overload_core' ? '#ff385c' : '#ff2d95';
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - aProg * 0.9);
        ctx.strokeStyle = coreCol;
        ctx.lineWidth = activeCore === 'fortress_core' ? 3 : 2;
        ctx.beginPath();
        ctx.arc(shipCx, shipCy, coreR, 0, Math.PI * 2);
        ctx.stroke();
        if (activeCore === 'chain_reaction') {
          for (let k = 0; k < 4; k++) {
            const ang = (k / 4) * Math.PI * 2 + aProg * 2;
            ctx.beginPath();
            ctx.arc(shipCx + Math.cos(ang) * coreR * 0.75, shipCy + Math.sin(ang) * coreR * 0.75, 10, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      // Hovering Live Target Drone + animated weapon preview bolts inside CAD Viewport
      {
        const droneT = (typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.001;
        const droneX = Math.min(centerX + centerW - 28, shipCx + 118);
        const droneY = shipCy + Math.sin(droneT * 2.6) * 10;
        const droneFlash = (game.hangarPreviewHitFlash || 0) > 0;
        ctx.save();
        ctx.translate(droneX, droneY);
        ctx.fillStyle = droneFlash ? '#ffffff' : 'rgba(255, 56, 92, 0.25)';
        ctx.strokeStyle = droneFlash ? '#fde047' : '#ff5277';
        ctx.lineWidth = 1.5;
        this._drawHexagonPath(ctx, 0, 0, 12);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = droneFlash ? '#ffffff' : '#ff385c';
        ctx.beginPath();
        ctx.arc(0, 0, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      if (Array.isArray(game.hangarPreviewHits) && game.hangarPreviewHits.length > 0) {
        ctx.save();
        for (const ph of game.hangarPreviewHits) {
          ctx.fillStyle = ph.color || '#fde047';
          ctx.globalAlpha = Math.max(0, Math.min(1, ph.life * 4));
          ctx.beginPath();
          ctx.arc(shipCx + ph.ox, shipCy + ph.oy, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      if (Array.isArray(game.hangarPreviewBolts) && game.hangarPreviewBolts.length > 0) {
        ctx.save();
        for (const pb of game.hangarPreviewBolts) {
          const bx = shipCx + pb.ox;
          const by = shipCy + pb.oy;
          ctx.fillStyle = pb.color || skCol;
          if (this._isGlowEnabled() && 'shadowBlur' in ctx) {
            ctx.shadowColor = pb.color || skCol;
            ctx.shadowBlur = 8;
          }
          ctx.beginPath();
          ctx.ellipse(bx, by, pb.w || 6, pb.h || 2.5, pb.angle || 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = 'rgba(245, 158, 11, 0.22)';
        ctx.strokeStyle = UI_PALETTE.amber;
        ctx.lineWidth = 1;
        ctx.beginPath();
        this._drawRoundedRect(ctx, centerX + centerW - 88, bodyTop + 34, 78, 16, 6);
        ctx.fill();
        ctx.stroke();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `800 7.5px ${UI_FONTS.display}`;
        ctx.fillStyle = '#fde68a';
        ctx.fillText('● LIVE TEST', centerX + centerW - 49, bodyTop + 42.5);
        ctx.restore();
      }

      // Power Score, Est DPS, Survivability Badge & Playstyle Recommendation inside CAD Preview
      const buildRatings = Storage.getBuildRatings?.(loadout, game.shipIdentityId || 'interceptor') || null;
      if (buildRatings) {
        ctx.save();
        ctx.fillStyle = 'rgba(7, 15, 32, 0.88)';
        ctx.strokeStyle = 'rgba(56, 242, 255, 0.38)';
        ctx.lineWidth = 1;
        this._drawRoundedRect(ctx, centerX + 8, bodyTop + 32, Math.min(208, centerW - 102), 18, 6);
        ctx.fill();
        ctx.stroke();
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = UI_PALETTE.cyanBright;
        this._drawFittedText(
          ctx,
          `PWR ${buildRatings.powerScore}  •  ${buildRatings.estDps} DPS  •  ${buildRatings.survivability} SURV`,
          centerX + 14,
          bodyTop + 41,
          Math.min(196, centerW - 114),
          { weight: 800, maxSize: 8.0, fontType: 'mono' }
        );
        ctx.restore();
      }

      // 3 compact visual stat bars (DMG / HULL / SPD) inside CAD Viewport
      const shipClassCfg = SHIP_IDENTITIES[game.shipIdentityId || 'interceptor'] || SHIP_IDENTITIES.interceptor;
      const bars = [
        { k: 'DMG', v: shipClassCfg.dmgMult || 1, col: UI_PALETTE.amber },
        { k: 'HULL', v: shipClassCfg.hpMult || 1, col: UI_PALETTE.emerald },
        { k: 'SPD', v: shipClassCfg.speedMult || 1, col: UI_PALETTE.cyan },
      ];
      const barAreaW = centerW - 20;
      const barColW = Math.floor((barAreaW - 12) / 3);
      const barRowY = bodyTop + prevH - 42;
      for (let b = 0; b < bars.length; b++) {
        const st = bars[b];
        const bx0 = centerX + 10 + b * (barColW + 6);
        const pct = Math.round(st.v * 100);
        const fillRatio = Math.max(0.15, Math.min(1, st.v / 1.5));
        ctx.textAlign = 'left';
        ctx.font = `700 7.5px ${UI_FONTS.mono}`;
        ctx.fillStyle = UI_PALETTE.textSub;
        ctx.fillText(st.k, bx0, barRowY);
        ctx.textAlign = 'right';
        ctx.fillStyle = st.col;
        ctx.fillText(`${pct}%`, bx0 + barColW, barRowY);

        ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
        ctx.beginPath();
        this._drawRoundedRect(ctx, bx0, barRowY + 4, barColW, 3.5, 2);
        ctx.fill();
        ctx.fillStyle = st.col;
        ctx.beginPath();
        this._drawRoundedRect(ctx, bx0, barRowY + 4, Math.max(4, barColW * fillRatio), 3.5, 2);
        ctx.fill();
      }
      ctx.restore();

      // Ship Class, Test Fire & Chassis Skin pills inside top of CAD Preview
      const topBtnGap = 6;
      const clsBtnW = Math.min(118, Math.floor((centerW - 24) * 0.36));
      const fireBtnW = Math.min(82, Math.floor((centerW - 24) * 0.25));
      const skinBtnW = Math.min(112, Math.floor((centerW - 24) * 0.34));
      this._drawButton(ctx, 'hangar_cycle_class', centerX + 8, bodyTop + 6, clsBtnW, 22, `CLASS:${shipClassCfg.name.slice(0, 6)}`, shipClassCfg.accent || skCol, { variant: 'active', fontSize: 8.5, radius: 9 });
      this._drawButton(ctx, 'hangar_preview_fire', centerX + 8 + clsBtnW + topBtnGap, bodyTop + 6, fireBtnW, 22, '⚡ TEST', UI_PALETTE.amber, { variant: 'gold', fontSize: 8.5, radius: 9 });
      this._drawButton(ctx, 'hangar_cycle_skin', centerX + centerW - skinBtnW - 8, bodyTop + 6, skinBtnW, 22, `SKIN:${(game.player.skin || 'cyan').toUpperCase()}`, skCol, { variant: 'active', fontSize: 8.5, radius: 9 });

      const recUp = Storage.getBuildRatings?.(loadout, game.shipIdentityId || 'interceptor')?.recommended;
      if (recUp && !isStoreTab && bodyTop + prevH - 58 >= bodyTop + 54) {
        const recW = Math.min(190, centerW - 20);
        this._drawButton(
          ctx,
          'hangar_select_recommended',
          centerX + centerW - recW - 10,
          bodyTop + 54,
          recW,
          19,
          `★ REC (${recUp.playstyle}): ${recUp.name}`,
          recUp.affordable ? UI_PALETTE.emerald : UI_PALETTE.amber,
          { variant: recUp.affordable ? 'active' : 'gold', fontSize: 7.5, radius: 6 }
        );
      }

      // Loadout strip directly under ship inside preview box
      const wName = (catalog.weapons.find((m) => m.id === loadout.weapon) || catalog.weapons[0])?.name || 'STANDARD';
      const dName = (catalog.dash.find((m) => m.id === loadout.dash) || catalog.dash[0])?.name || 'STANDARD';
      const aName = (catalog.atomCore.find((m) => m.id === loadout.atomCore) || catalog.atomCore[0])?.name || 'STANDARD';
      const p1Name = (catalog.passives.find((m) => m.id === loadout.passives?.[0]))?.name || 'EMPTY';
      const p2Name = (catalog.passives.find((m) => m.id === loadout.passives?.[1]))?.name || 'EMPTY';
      const slots = [
        { cat: 'weapons', label: wName.split(' ')[0], col: '#00f0ff' },
        { cat: 'dash', label: dName.split(' ')[0], col: '#bf5fff' },
        { cat: 'passives', label: p1Name.split(' ')[0], col: '#60a5fa' },
        { cat: 'passives', label: p2Name.split(' ')[0], col: '#60a5fa' },
        { cat: 'atomCore', label: aName.split(' ')[0], col: '#ff2d95' },
      ];
      const slotGap = 4;
      const slotW = Math.floor((centerW - 16 - slotGap * 4) / 5);
      const slotY = bodyTop + prevH - 28;
      for (let i = 0; i < slots.length; i++) {
        const sl = slots[i];
        const sx = centerX + 8 + i * (slotW + slotGap);
        const slotId = `hangar_loadout_${sl.cat}`;
        this.buttons.push({ id: slotId, x: sx, y: slotY, w: slotW, h: 22 });
        const slotPr = this.isButtonPressed(slotId);
        const slotHov = this.hoveredButtonId === slotId;
        ctx.fillStyle = slotHov || slotPr ? _hexToRgba(sl.col, 0.22) : 'rgba(10, 22, 44, 0.9)';
        ctx.strokeStyle = slotPr ? '#ffffff' : sl.col;
        ctx.lineWidth = slotHov || slotPr ? 1.4 : 1;
        ctx.beginPath();
        this._drawRoundedRect(ctx, sx, slotY, slotW, 22, 6);
        ctx.fill();
        ctx.stroke();
        ctx.textAlign = 'center';
        ctx.fillStyle = slotPr ? '#ffffff' : sl.col;
        this._drawFittedText(ctx, sl.label, sx + slotW / 2, slotY + 11.5, slotW - 6, {
          weight: 700,
          maxSize: 8.5,
          minSize: 6.4,
          fontType: 'display',
        });
      }

      // Center Bottom: Module Card Grid (2-3 columns) + Empty Slot Guidance
      const hasEmptySlot = p1Name === 'EMPTY' || p2Name === 'EMPTY';
      const slotHintH = hasEmptySlot ? 14 : 0;
      if (hasEmptySlot) {
        ctx.save();
        ctx.textAlign = 'center';
        ctx.fillStyle = '#93c5fd';
        const hintTxt = nextGoal?.kind === 'hangar'
          ? `EMPTY PASSIVES: EQUIP AFTER UNLOCK • NEXT: ${nextGoal.itemName} (${nextGoal.sub}) • TRY TEST FLIGHT`
          : 'EMPTY PASSIVE SLOTS: UNLOCK IN PASSIVES / ATOM CORE TAB TO EQUIP • TRY TEST FLIGHT';
        this._drawFittedText(ctx, hintTxt, centerX + centerW / 2, bodyTop + prevH + 8, centerW - 8, {
          weight: 700,
          maxSize: 7.8,
          fontType: 'mono',
        });
        ctx.restore();
      }
      const gridTop = bodyTop + prevH + 8 + slotHintH;
      const gridH = bodyH - prevH - 8 - slotHintH;
      const cols = modules.length <= 4 ? 2 : 3;
      const rows = Math.ceil(modules.length / cols);
      const cGap = 6;
      const cardW = Math.floor((centerW - cGap * (cols - 1)) / cols);
      const cardH = Math.min(96, Math.floor((gridH - cGap * (rows - 1)) / Math.max(1, rows)));

      for (let i = 0; i < modules.length; i++) {
        const mod = modules[i];
        const r = Math.floor(i / cols);
        const c = i % cols;
        const mx = centerX + c * (cardW + cGap);
        const my = gridTop + r * (cardH + cGap);
        const isUnl = isStoreTab
          ? (mod.sku === 'remove_ads_vip' && Boolean(Storage.isAdsRemoved?.()))
          : unlocked.includes(mod.id);
        const isEq = isEquippedMod(activeTab, mod.id);
        const isSel = selectedMod?.id === mod.id;
        const isNextTarget = !isUnl && !isStoreTab && nextGoal?.kind === 'hangar' && nextGoal.itemId === mod.id;

        const cardId = `hangar_card_${mod.id}`;
        this.buttons.push({ id: cardId, x: mx, y: my, w: cardW, h: cardH });
        const isPrCard = this.isButtonPressed(cardId);
        ctx.save();
        if (isPrCard) {
          ctx.translate(mx + cardW / 2, my + cardH / 2);
          ctx.scale(0.96, 0.96);
          ctx.translate(-(mx + cardW / 2), -(my + cardH / 2));
        }
        ctx.globalAlpha = (isStoreTab || isUnl || isNextTarget) ? 1 : 0.76;
        ctx.fillStyle = isSel ? _hexToRgba(tabColor, 0.16) : isNextTarget ? 'rgba(251, 191, 36, 0.08)' : UI_PALETTE.cardBg;
        ctx.strokeStyle = isPrCard ? '#ffffff' : isEq ? UI_PALETTE.emerald : isSel ? tabColor : isNextTarget ? UI_PALETTE.amber : UI_PALETTE.hairline;
        ctx.lineWidth = isEq || isSel || isPrCard || isNextTarget ? 1.6 : 1;
        this._drawChamferRect(ctx, mx, my, cardW, cardH, 8);
        ctx.fill();
        ctx.stroke();

        // Icon socket + Name + Benefit + Inset Action Pill
        const modCost = mod.cost || 0;
        const rarityCol = isStoreTab
          ? (mod.accent || UI_PALETTE.emerald)
          : modCost >= 2200
            ? UI_PALETTE.magenta
            : modCost >= 1000
              ? UI_PALETTE.amber
              : modCost > 0
                ? UI_PALETTE.violet
                : UI_PALETTE.cyan;
        if (isSel) {
          this._drawCornerBrackets(ctx, mx - 1, my - 1, cardW + 2, cardH + 2, 7, tabColor, 1.5);
        }
        const iconSz = Math.min(34, Math.max(24, Math.floor(cardH * 0.44)));
        const iconCx = mx + 10 + iconSz * 0.5;
        const iconCy = my + Math.max(22, Math.floor(cardH * 0.36));
        this._drawModuleVectorIcon(ctx, activeTab, mod.id, iconCx, iconCy, iconSz, isEq ? UI_PALETTE.emerald : rarityCol);

        const txtX = mx + 16 + iconSz;
        const txtW = Math.max(54, cardW - (txtX - mx) - 8);
        ctx.textAlign = 'left';
        ctx.fillStyle = isEq ? UI_PALETTE.emerald : (isStoreTab ? (mod.accent || tabColor) : UI_PALETTE.textMain);
        this._drawFittedText(ctx, mod.name, txtX, my + Math.max(15, Math.floor(cardH * 0.25)), txtW, {
          weight: 800,
          maxSize: 10.6,
          fontType: 'display',
        });

        ctx.fillStyle = UI_PALETTE.textMuted;
        this._drawFittedText(ctx, mod.benefit, txtX, my + Math.max(31, Math.floor(cardH * 0.46)), txtW, {
          weight: 600,
          maxSize: 8.6,
          fontType: 'body',
        });

        // Inset Pill Status / Action Box along bottom of card
        const pillH = Math.min(18, Math.max(14, Math.floor(cardH * 0.22)));
        const pillY = my + cardH - pillH - 6;
        const pillX = mx + 8;
        const pillW = cardW - 16;
        const pillBg = isEq
          ? 'rgba(6, 78, 59, 0.72)'
          : isSel
            ? 'rgba(14, 116, 144, 0.38)'
            : 'rgba(15, 23, 42, 0.88)';
        const pillStroke = isEq ? UI_PALETTE.emerald : isSel ? tabColor : isNextTarget ? UI_PALETTE.amber : 'rgba(148, 163, 184, 0.32)';
        ctx.fillStyle = pillBg;
        ctx.strokeStyle = pillStroke;
        ctx.lineWidth = 1;
        ctx.beginPath();
        this._drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 5);
        ctx.fill();
        ctx.stroke();

        ctx.textAlign = 'center';
        if (isStoreTab) {
          ctx.fillStyle = isEq ? '#86efac' : (mod.accent || UI_PALETTE.amber);
          this._drawFittedText(ctx, isEq ? '✓ ACTIVE' : (mod.priceLabel || 'UNLOCK'), pillX + pillW / 2, pillY + pillH / 2 + 0.5, pillW - 10, {
            weight: 800,
            maxSize: 8.8,
            minSize: 6.6,
            fontType: 'mono',
          });
        } else {
          ctx.fillStyle = isEq ? '#86efac' : isUnl ? (isSel ? '#ffffff' : UI_PALETTE.cyanBright) : UI_PALETTE.amber;
          const cadetRecId = Storage.getCadetPickModuleId?.() || 'orb_attractor';
          const runsNeed = Math.max(1, Math.ceil(Math.max(0, mod.cost - scrap) / 420));
          const cardBadge = isEq
            ? '✓ EQUIPPED'
            : isSel && isUnl
              ? 'SELECTED'
              : isUnl
                ? 'EQUIP'
                : mod.id === cadetRecId
                  ? `★ CADET · ⬡${mod.cost.toLocaleString('en-IN')}`
                  : isNextTarget
                    ? `★ NEXT · ⬡${mod.cost.toLocaleString('en-IN')}`
                    : `🔒 ⬡ ${mod.cost.toLocaleString('en-IN')}`;
          this._drawFittedText(ctx, cardBadge, pillX + pillW / 2, pillY + pillH / 2 + 0.5, pillW - 10, {
            weight: 800,
            maxSize: 8.6,
            minSize: 6.6,
            fontType: 'mono',
          });
        }
        ctx.restore();
      }

      // Right Module Detail Panel
      ctx.fillStyle = UI_PALETTE.cardBg;
      ctx.strokeStyle = _hexToRgba(tabColor, 0.45);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      this._drawRoundedRect(ctx, detailX, bodyTop, detailW, bodyH, 11);
      ctx.fill();
      ctx.stroke();

      if (detailMod) {
        const isUnl = isStoreTab
          ? (detailMod.sku === 'remove_ads_vip' && Boolean(Storage.isAdsRemoved?.()))
          : unlocked.includes(detailMod.id);
        const isEq = isEquippedMod(activeTab, detailMod.id);
        const comp = Storage.getModuleComparison?.(activeTab, detailMod.id, loadout) || {
          diffText: '',
          diffColor: '#38f2ff',
          synergyTip: '',
        };
        const buildDiff = !isStoreTab && !isEq
          ? Storage.getBuildComparison?.(loadout, game.shipIdentityId || 'interceptor', activeTab, detailMod.id)
          : null;
        if (isHoverComparing) {
          ctx.textAlign = 'center';
          ctx.fillStyle = UI_PALETTE.amber;
          ctx.font = `800 7.2px ${UI_FONTS.mono}`;
          ctx.fillText('QUICK COMPARE (HOVER)', detailX + detailW / 2, bodyTop + 9);
        }
        const titleTierSuffix = isStoreTab ? '' : ` [${romanTier(detailMod.cost)}]`;
        ctx.textAlign = 'center';
        ctx.fillStyle = tabColor;
        this._drawFittedText(ctx, `${detailMod.name}${titleTierSuffix}`, detailX + detailW / 2, bodyTop + 22, detailW - 20, {
          weight: 800,
          maxSize: 13.5,
          fontType: 'display',
        });

        ctx.fillStyle = UI_PALETTE.emerald;
        this._drawFittedText(ctx, detailMod.stats, detailX + detailW / 2, bodyTop + 44, detailW - 20, {
          weight: 700,
          maxSize: 10.2,
          fontType: 'mono',
        });

        if (comp.diffText) {
          ctx.fillStyle = comp.diffColor || UI_PALETTE.cyan;
          this._drawFittedText(ctx, comp.diffText, detailX + detailW / 2, bodyTop + 62, detailW - 18, {
            weight: 800,
            maxSize: 8.8,
            fontType: 'mono',
          });
        }

        ctx.fillStyle = UI_PALETTE.textMain;
        this._drawFittedText(ctx, detailMod.effect, detailX + detailW / 2, bodyTop + 80, detailW - 20, {
          weight: 600,
          maxSize: 9.6,
          fontType: 'body',
        });

        // Side-by-side Stat Comparison Bars (DMG / RATE / UTIL) when comparing non-equipped gear
        let nextDescY = bodyTop + 98;
        if (comp.curVec && comp.nextVec) {
          ctx.textAlign = 'center';
          ctx.font = `700 6.8px ${UI_FONTS.mono}`;
          ctx.fillStyle = UI_PALETTE.textMuted;
          ctx.fillText('BEFORE (GRAY)  →  AFTER (COLOR)', detailX + detailW / 2, nextDescY - 6);
          nextDescY += 4;
          const statKeys = [
            { k: 'DMG', c: comp.curVec.dmg, n: comp.nextVec.dmg },
            { k: 'RATE', c: comp.curVec.rate, n: comp.nextVec.rate },
            { k: 'UTIL', c: comp.curVec.util, n: comp.nextVec.util },
          ];
          const bX = detailX + 14;
          const bW = detailW - 28;
          for (const sk of statKeys) {
            ctx.textAlign = 'left';
            ctx.font = `700 7.6px ${UI_FONTS.mono}`;
            ctx.fillStyle = UI_PALETTE.textMuted;
            ctx.fillText(sk.k, bX, nextDescY);
            const barX = bX + 28;
            const barW = bW - 28;
            ctx.fillStyle = 'rgba(255,255,255,0.09)';
            ctx.fillRect(barX, nextDescY - 2, barW, 4);
            ctx.fillStyle = 'rgba(148,163,184,0.45)';
            ctx.fillRect(barX, nextDescY - 2, barW * Math.min(1, sk.c / 160), 2);
            ctx.fillStyle = sk.n >= sk.c ? UI_PALETTE.emerald : UI_PALETTE.amber;
            ctx.fillRect(barX, nextDescY, barW * Math.min(1, sk.n / 160), 2);
            nextDescY += 12;
          }
          nextDescY += 4;
        }

        if (buildDiff?.hasDelta) {
          const fmt = (n) => `${n >= 0 ? '+' : ''}${n}`;
          const dW = Math.floor((detailW - 24 - 8) / 3);
          const dY = nextDescY - 6;
          this._drawDeltaPillBadge(ctx, detailX + 12, dY, dW, 16, `${buildDiff.dDps >= 0 ? '▲' : '▼'} ${fmt(buildDiff.dDps)} DPS`, buildDiff.dDps >= 0 ? UI_PALETTE.emerald : UI_PALETTE.coral);
          this._drawDeltaPillBadge(ctx, detailX + 12 + dW + 4, dY, dW, 16, `${fmt(buildDiff.dSurv)} SURV`, buildDiff.dSurv > 0 ? UI_PALETTE.emerald : (buildDiff.dSurv < 0 ? UI_PALETTE.coral : '#94a3b8'));
          this._drawDeltaPillBadge(ctx, detailX + 12 + (dW + 4) * 2, dY, dW, 16, `⚡ ${fmt(buildDiff.dPwr)} PWR`, buildDiff.dPwr >= 0 ? UI_PALETTE.amber : UI_PALETTE.coral);
          nextDescY += 16;
        }
        if (comp.synergyTip && !isStoreTab) {
          ctx.fillStyle = UI_PALETTE.amber;
          ctx.textAlign = 'center';
          this._drawFittedText(ctx, `⚡ ${comp.synergyTip}`, detailX + detailW / 2, nextDescY + 4, detailW - 18, {
            weight: 700,
            maxSize: 8.6,
            fontType: 'body',
          });
          nextDescY += 20;
        }

        // Wrap flavor text using real measured pixel width cleanly without intruding on bottom action button
        const maxFlavY = bodyTop + bodyH - (isStoreTab || game.hangarReplacePassivePrompt === detailMod.id ? 88 : 54);
        const maxFlavW = Math.max(80, detailW - 24);
        ctx.textAlign = 'center';
        ctx.fillStyle = UI_PALETTE.textMuted;
        ctx.font = `500 9.0px ${UI_FONTS.body}`;
        const words = (detailMod.flavor || '').split(' ');
        let line = '';
        let ly = nextDescY + 4;
        for (const wd of words) {
          if (ly > maxFlavY) break;
          const testLine = (line + ' ' + wd).trim();
          const testW = typeof ctx.measureText === 'function' ? ctx.measureText(testLine).width : testLine.length * 5.2;
          if (testW > maxFlavW && line) {
            ctx.fillText(line.trim(), Math.round(detailX + detailW / 2), Math.round(ly));
            ly += 13;
            line = wd;
          } else {
            line = testLine;
          }
        }
        if (line && ly <= maxFlavY) {
          this._drawFittedText(ctx, line, detailX + detailW / 2, ly, maxFlavW, { weight: 500, maxSize: 9.0, fontType: 'body' });
        }

        if (game.hangarReplacePassivePrompt === detailMod.id) {
          ctx.fillStyle = UI_PALETTE.amber;
          ctx.font = `700 10px ${UI_FONTS.display}`;
          ctx.fillText('REPLACE PASSIVE SLOT:', detailX + detailW / 2, bodyTop + bodyH - 96);
          this._drawButton(ctx, 'hangar_replace_0', detailX + 12, bodyTop + bodyH - 80, detailW - 24, 24, 'REPLACE SLOT 1', '#60a5fa', { variant: 'active', radius: 8 });
          this._drawButton(ctx, 'hangar_replace_1', detailX + 12, bodyTop + bodyH - 52, detailW - 24, 24, 'REPLACE SLOT 2', '#60a5fa', { variant: 'active', radius: 8 });
          this._drawButton(ctx, 'hangar_replace_cancel', detailX + 12, bodyTop + bodyH - 24, detailW - 24, 20, 'CANCEL', UI_PALETTE.textMuted, { variant: 'secondary', radius: 7 });
        } else if (isStoreTab) {
          this._drawButton(ctx, 'iap_restore', detailX + 12, bodyTop + bodyH - 72, detailW - 24, 24, 'RESTORE PURCHASES', UI_PALETTE.textMuted, { variant: 'secondary', radius: 8 });
          const actLabel = isEq
            ? '✓ VIP ACTIVE'
            : detailMod.kind === 'ad'
              ? 'WATCH AD (+500)'
              : `BUY ${detailMod.priceLabel || ''}`;
          const actCol = isEq ? UI_PALETTE.emerald : (detailMod.accent || UI_PALETTE.amber);
          this._drawButton(ctx, `hangar_action_${detailMod.id}`, detailX + 12, bodyTop + bodyH - 42, detailW - 24, 32, actLabel, actCol, { variant: 'active', radius: 9 });
        } else {
          const nextLocked = modules.filter((m) => (m.cost || 0) > 0 && !unlocked.includes(m.id)).slice(0, 2);
          if (bodyTop + bodyH - 60 > ly + 10) {
            ctx.textAlign = 'center';
            ctx.fillStyle = !isUnl && scrap < (detailMod.cost || 0) ? UI_PALETTE.amber : UI_PALETTE.cyan;
            const detRunsNeed = Math.max(1, Math.ceil(Math.max(0, (detailMod.cost || 0) - scrap) / 420));
            const nextTxt = !isUnl && scrap < (detailMod.cost || 0)
              ? `NEED +⬡${((detailMod.cost || 0) - scrap).toLocaleString('en-IN')} (~${detRunsNeed}R) • TRY IN TEST FLIGHT`
              : nextLocked.length > 0
                ? `NEXT: ${nextLocked.map((m) => `${m.name.split(' ')[0]} ⬡${m.cost}`).join(' • ')}`
                : '';
            if (nextTxt) {
              this._drawFittedText(ctx, nextTxt, detailX + detailW / 2, bodyTop + bodyH - 54, detailW - 18, { weight: 700, maxSize: 7.8, fontType: 'mono' });
            }
          }
          const actLabel = isEq
            ? (activeTab === 'passives' ? 'UNEQUIP' : '✓ EQUIPPED')
            : isUnl
              ? 'EQUIP MODULE'
              : game.hangarConfirmId === detailMod.id
                ? `CONFIRM ⬡ ${detailMod.cost}?`
                : `UNLOCK ⬡ ${detailMod.cost.toLocaleString('en-IN')}`;
          const actCol = isEq ? UI_PALETTE.emerald : isUnl ? tabColor : (scrap >= detailMod.cost ? UI_PALETTE.amber : UI_PALETTE.coral);
          this._drawButton(ctx, `hangar_action_${detailMod.id}`, detailX + 12, bodyTop + bodyH - 42, detailW - 24, 32, actLabel, actCol, { variant: isUnl && !isEq ? 'primary' : 'active', radius: 9 });
        }
      }
    } else if (isPortraitDock) {
      // PORTRAIT MOBILE FLEET DOCK LAYOUT (Matches Orbital Bay Artwork Top-to-Bottom)
      const mobPal = SKIN_PALETTES[game.player?.skin] || SKIN_PALETTES.cyan;
      const skCol = mobPal.main;
      const shipClassCfg = SHIP_IDENTITIES[game.shipIdentityId || 'interceptor'] || SHIP_IDENTITIES.interceptor;
      const activeSlotMob = Storage.getActiveLoadoutSlot?.() ?? 0;

      // 1. Orbital Fleet Dock Viewport
      const dockH = Math.min(116, Math.max(76, Math.floor(bodyH * 0.22)));
      const dockX = leftX + 10;
      const dockW = panelW - 20;
      this._drawFleetDockBay(ctx, dockX, bodyTop, dockW, dockH, game, mobPal, skCol, shipClassCfg, loadout);
      if (dockW >= 240) {
        const arrowY = bodyTop + Math.floor((dockH - 22) / 2);
        this._drawButton(ctx, 'hangar_prev_skin', dockX + 6, arrowY, 22, 22, '◀', UI_PALETTE.cyan, { variant: 'secondary', fontSize: 9, radius: 6 });
        this._drawButton(ctx, 'hangar_next_skin', dockX + dockW - 28, arrowY, 22, 22, '▶', UI_PALETTE.cyan, { variant: 'secondary', fontSize: 9, radius: 6 });
      }

      // 2. Underline Category Tabs ([WPN] | [DSH] | [PAS] | [ATM] | [SHOP])
      const tabY = bodyTop + dockH + 5;
      const tabH = 29;
      this._drawUnderlineTabs(ctx, tabs, dockX, tabY, dockW, tabH, activeTab, 'hangar_tab_', {
        fontSize: 9.2,
        compactLabels: panelW < 450,
      });

      // 3. Framed Ship Class & Loadout Slot Strip
      const barY = tabY + tabH + 5;
      const barH = 50;
      ctx.fillStyle = 'rgba(11, 19, 36, 0.92)';
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      this._drawRoundedRect(ctx, dockX, barY, dockW, barH, 8);
      ctx.fill();
      ctx.stroke();

      const inX = dockX + 6;
      const inW = dockW - 12;
      const row1Y = barY + 4;
      const r1Gap = 4;
      const icoW = 22;
      const skinChipW = Math.min(72, Math.floor(inW * 0.24));
      const clsW = Math.max(90, inW - icoW * 2 - skinChipW - r1Gap * 3);
      this._drawButton(ctx, 'hangar_cycle_class', inX, row1Y, clsW, 20, `SHIP: ${shipClassCfg.name.toUpperCase()}`, shipClassCfg.accent || skCol, { variant: 'active', fontSize: 8.2, radius: 5 });
      this._drawButton(ctx, 'hangar_cycle_skin', inX + clsW + r1Gap, row1Y, skinChipW, 20, `${(game.player.skin || 'cyan').toUpperCase()}`, skCol, { variant: 'secondary', fontSize: 7.8, radius: 5 });
      this._drawButton(ctx, 'hangar_select_recommended', inX + clsW + skinChipW + r1Gap * 2, row1Y, icoW, 20, '★', UI_PALETTE.amber, { variant: 'secondary', fontSize: 9.5, radius: 5 });
      this._drawButton(ctx, 'hangar_preview_fire', inX + clsW + skinChipW + icoW + r1Gap * 3, row1Y, icoW, 20, '⚡', UI_PALETTE.amber, { variant: 'gold', fontSize: 9.5, radius: 5 });

      const row2Y = barY + 26;
      const sGap = 4;
      const sW = Math.floor((inW - sGap * 3) * 0.24);
      const pW = inW - sW * 3 - sGap * 3;
      for (let s = 0; s < 3; s++) {
        this._drawButton(ctx, `hangar_slot_${s}`, inX + s * (sW + sGap), row2Y, sW, 20, `SLOT ${s + 1}`, s === activeSlotMob ? UI_PALETTE.cyan : '#94a3b8', {
          variant: s === activeSlotMob ? 'active' : 'secondary',
          fontSize: 8.0,
          radius: 5,
        });
      }
      this._drawButton(ctx, 'hangar_preset_cycle', inX + (sW + sGap) * 3, row2Y, pW, 20, '★ PRESET', UI_PALETTE.amber, {
        variant: 'gold',
        fontSize: 8.0,
        radius: 5,
      });

      // 4. Bottom Inspector Reserve + 2-Column Tactile Module Cards
      const gridTop = barY + barH + 6;
      const detH = Math.min(82, Math.max(70, Math.floor(bodyH * 0.165)));
      const detY = footY - detH - 6;
      const availGridH = Math.max(72, detY - gridTop - 6);
      const cols = 2;
      const rows = Math.ceil(modules.length / cols);
      const cGap = 6;
      const cardW = Math.floor((dockW - cGap) / cols);
      const cardH = Math.max(40, Math.min(72, Math.floor((availGridH - cGap * (rows - 1)) / Math.max(1, rows))));

      for (let i = 0; i < modules.length; i++) {
        const mod = modules[i];
        const r = Math.floor(i / cols);
        const c = i % cols;
        const mx = dockX + c * (cardW + cGap);
        const my = gridTop + r * (cardH + cGap);
        const isUnl = isStoreTab
          ? (mod.sku === 'remove_ads_vip' && Boolean(Storage.isAdsRemoved?.()))
          : unlocked.includes(mod.id);
        const isEq = isEquippedMod(activeTab, mod.id);
        const isSel = selectedMod?.id === mod.id;
        const isNextMob = !isUnl && !isStoreTab && nextGoal?.kind === 'hangar' && nextGoal.itemId === mod.id;
        const mCardId = `hangar_card_${mod.id}`;
        this.buttons.push({ id: mCardId, x: mx, y: my, w: cardW, h: cardH });
        const isMPr = this.isButtonPressed(mCardId);

        ctx.fillStyle = isEq
          ? 'rgba(6, 78, 59, 0.24)'
          : isSel
            ? _hexToRgba(tabColor, 0.14)
            : isNextMob
              ? 'rgba(251, 191, 36, 0.08)'
              : 'rgba(13, 21, 38, 0.90)';
        ctx.strokeStyle = isMPr ? '#ffffff' : isEq ? UI_PALETTE.emerald : isSel ? tabColor : isNextMob ? UI_PALETTE.amber : 'rgba(148, 163, 184, 0.24)';
        ctx.lineWidth = isEq || isSel || isMPr ? 1.5 : 1;
        ctx.beginPath();
        this._drawRoundedRect(ctx, mx, my, cardW, cardH, 8);
        ctx.fill();
        ctx.stroke();

        if (isSel) {
          this._drawCornerBrackets(ctx, mx - 1, my - 1, cardW + 2, cardH + 2, 6, tabColor, 1.4);
        }

        const iconSz = Math.min(28, Math.max(20, Math.floor(cardH * 0.42)));
        const iconCx = mx + 7 + iconSz * 0.5;
        const iconCy = my + Math.floor(cardH * 0.34);
        this._drawModuleVectorIcon(ctx, activeTab, mod.id, iconCx, iconCy, iconSz, isEq ? UI_PALETTE.emerald : tabColor);

        const tx = mx + 12 + iconSz;
        const tw = Math.max(44, cardW - (tx - mx) - 6);
        ctx.textAlign = 'left';
        ctx.fillStyle = isEq ? UI_PALETTE.emerald : (isStoreTab ? (mod.accent || tabColor) : UI_PALETTE.textMain);
        this._drawFittedText(ctx, mod.name, tx, my + Math.floor(cardH * 0.24), tw, {
          weight: 800,
          maxSize: cardW < 150 ? 8.8 : 9.8,
          fontType: 'display',
        });
        if (cardH >= 48 && mod.benefit) {
          ctx.fillStyle = UI_PALETTE.textMuted;
          this._drawFittedText(ctx, mod.benefit, tx, my + Math.floor(cardH * 0.44), tw, {
            weight: 600,
            maxSize: 7.8,
            fontType: 'body',
          });
        }

        const pH = Math.min(16, Math.max(12, Math.floor(cardH * 0.25)));
        const pY = my + cardH - pH - 5;
        const pX = mx + 7;
        const pW = cardW - 14;
        ctx.fillStyle = isEq ? 'rgba(6, 78, 59, 0.72)' : isSel ? 'rgba(14, 116, 144, 0.38)' : 'rgba(15, 23, 42, 0.88)';
        ctx.strokeStyle = isEq ? UI_PALETTE.emerald : isSel ? tabColor : isNextMob ? UI_PALETTE.amber : 'rgba(148, 163, 184, 0.28)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        this._drawRoundedRect(ctx, pX, pY, pW, pH, 4);
        ctx.fill();
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.fillStyle = isEq ? '#86efac' : isUnl ? (isSel ? '#ffffff' : UI_PALETTE.cyanBright) : UI_PALETTE.amber;
        const mobRunsNeed = Math.max(1, Math.ceil(Math.max(0, (mod.cost || 0) - scrap) / 420));
        const cadetRecMob = Storage.getCadetPickModuleId?.() || 'orb_attractor';
        const badgeLbl = isStoreTab
          ? (isEq ? '✓ ACTIVE' : (mod.priceLabel || 'UNLOCK'))
          : (isEq ? '✓ EQUIPPED' : isSel && isUnl ? 'SELECTED' : isUnl ? 'EQUIP' : mod.id === cadetRecMob ? `★ CADET PICK · ~${mobRunsNeed}R` : isNextMob ? `★ NEXT · ⬡${mod.cost} (~${mobRunsNeed}R)` : `🔒 ⬡${mod.cost} (~${mobRunsNeed}R)`);
        this._drawFittedText(ctx, badgeLbl, pX + pW / 2, pY + pH / 2 + 0.5, pW - 8, {
          weight: 800,
          maxSize: 8.2,
          fontType: 'mono',
        });
      }

      // 5. Bottom Selected Module Inspector Dock (Roman Tier + Colored Delta Pills + Action CTA)
      ctx.fillStyle = 'rgba(11, 19, 36, 0.96)';
      ctx.strokeStyle = _hexToRgba(tabColor, 0.5);
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      this._drawRoundedRect(ctx, dockX, detY, dockW, detH, 9);
      ctx.fill();
      ctx.stroke();
      if (selectedMod) {
        const isUnl = isStoreTab
          ? (selectedMod.sku === 'remove_ads_vip' && Boolean(Storage.isAdsRemoved?.()))
          : unlocked.includes(selectedMod.id);
        const isEq = isEquippedMod(activeTab, selectedMod.id);
        const mobDiff = !isStoreTab && !isEq
          ? Storage.getBuildComparison?.(loadout, game.shipIdentityId || 'interceptor', activeTab, selectedMod.id)
          : null;

        const ctaW = Math.min(126, Math.floor(dockW * 0.34));
        const infoW = dockW - ctaW - 22;
        ctx.textAlign = 'left';
        ctx.fillStyle = '#e0f7ff';
        const modTier = isStoreTab ? '' : ` [${romanTier(selectedMod.cost)}]`;
        this._drawFittedText(ctx, `${selectedMod.name}${modTier}`, dockX + 10, detY + 15, infoW, {
          weight: 900,
          maxSize: 11.2,
          fontType: 'display',
        });
        ctx.fillStyle = '#cbd5e1';
        this._drawFittedText(ctx, selectedMod.stats, dockX + 10, detY + 34, infoW, {
          weight: 700,
          maxSize: 8.8,
          fontType: 'mono',
        });

        // Bottom left: 3 Colored Delta Badges (▲ DPS / SURV / PWR)
        const dY = detY + detH - 22;
        if (mobDiff) {
          const fmt = (n) => `${n >= 0 ? '+' : ''}${n}`;
          const bGap = 4;
          const bW = Math.floor((infoW - bGap * 2) / 3);
          this._drawDeltaPillBadge(ctx, dockX + 10, dY, bW, 16, `${mobDiff.dDps >= 0 ? '▲' : '▼'} ${fmt(mobDiff.dDps)} DPS`, mobDiff.dDps >= 0 ? UI_PALETTE.emerald : UI_PALETTE.coral);
          this._drawDeltaPillBadge(ctx, dockX + 10 + bW + bGap, dY, bW, 16, `${fmt(mobDiff.dSurv)} SURV`, mobDiff.dSurv > 0 ? UI_PALETTE.emerald : '#94a3b8');
          this._drawDeltaPillBadge(ctx, dockX + 10 + (bW + bGap) * 2, dY, bW, 16, `⚡ ${fmt(mobDiff.dPwr)} PWR`, mobDiff.dPwr >= 0 ? UI_PALETTE.amber : UI_PALETTE.coral);
        }

        if (isStoreTab) {
          this._drawButton(ctx, 'iap_restore', dockX + dockW - 84, detY + 6, 74, 18, 'RESTORE', UI_PALETTE.textMuted, { variant: 'secondary', fontSize: 7.8, radius: 6 });
          const actLabel = isEq ? '✓ ACTIVE' : (selectedMod.kind === 'ad' ? 'WATCH AD' : `BUY ${selectedMod.priceLabel || ''}`);
          const actCol = isEq ? UI_PALETTE.emerald : (selectedMod.accent || UI_PALETTE.amber);
          this._drawButton(ctx, `hangar_action_${selectedMod.id}`, dockX + dockW - ctaW - 10, detY + detH - 36, ctaW, 28, actLabel, actCol, { variant: 'active', fontSize: 9.2, radius: 7 });
        } else {
          if (nextGoal?.kind === 'hangar' && nextGoal.ready && selectedMod.id !== nextGoal.itemId) {
            this._drawButton(ctx, 'hangar_next_affordable', dockX + dockW - 94, detY + 6, 84, 18, '★ NEXT BUY', UI_PALETTE.amber, {
              variant: 'gold',
              fontSize: 7.6,
              radius: 5,
            });
          }
          const actLabel = isEq ? (activeTab === 'passives' ? 'UNEQUIP' : '✓ EQUIPPED') : isUnl ? 'EQUIP' : `UNLOCK ⬡${selectedMod.cost.toLocaleString('en-IN')}`;
          const actCol = isEq ? UI_PALETTE.emerald : isUnl ? tabColor : UI_PALETTE.amber;
          this._drawButton(
            ctx,
            `hangar_action_${selectedMod.id}`,
            dockX + dockW - ctaW - 10,
            detY + detH - 36,
            ctaW,
            28,
            actLabel,
            actCol,
            { variant: isUnl && !isEq ? 'solid_cyan' : 'active', fontSize: 9.6, radius: 7 }
          );
        }
      }
    } else {
      // SHORT LANDSCAPE / ULTRA-COMPACT HANGAR LAYOUT (e.g. 640x360, 667x375)
      this._drawUnderlineTabs(ctx, tabs, leftX + 10, bodyTop, panelW - 20, 26, activeTab, 'hangar_tab_', {
        fontSize: 9.0,
        compactLabels: panelW < 450,
      });

      const prevY = bodyTop + 30;
      const prevH = panelH < 340 ? 32 : 42;
      ctx.fillStyle = UI_PALETTE.cardBg;
      ctx.strokeStyle = UI_PALETTE.hairline;
      ctx.beginPath();
      this._drawRoundedRect(ctx, leftX + 10, prevY, panelW - 20, prevH, 8);
      ctx.fill();
      ctx.stroke();

      const mobPal = SKIN_PALETTES[game.player?.skin] || SKIN_PALETTES.cyan;
      const skCol = mobPal.main;
      const shipClassCfg = SHIP_IDENTITIES[game.shipIdentityId || 'interceptor'] || SHIP_IDENTITIES.interceptor;
      ctx.save();
      ctx.translate(leftX + 34, prevY + prevH / 2);
      ctx.rotate(-Math.PI / 2);
      this._drawArmoredFighter(ctx, skCol, mobPal, prevH < 40 ? 0.62 : 0.78, false, { shipClass: game.shipIdentityId || 'interceptor', bossStacks: game.player?.bossKillPowerStacks || 0 });
      ctx.restore();
      if (Array.isArray(game.hangarPreviewBolts) && game.hangarPreviewBolts.length > 0) {
        ctx.save();
        for (const pb of game.hangarPreviewBolts) {
          ctx.fillStyle = pb.color || skCol;
          ctx.beginPath();
          ctx.arc(leftX + 34 + Math.max(0, pb.ox * 0.45), prevY + prevH / 2 + pb.oy * 0.25, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      const mobGap = 4;
      const activeSlotMob = Storage.getActiveLoadoutSlot?.() ?? 0;
      if ((game.hangarEquipPulseTimer || 0) > 0 && !Storage.getReducedMotion?.()) {
        const ep = 1 - Math.min(1, game.hangarEquipPulseTimer / 0.55);
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - ep);
        ctx.strokeStyle = skCol;
        ctx.lineWidth = 2.2 - ep * 1.1;
        ctx.beginPath();
        ctx.arc(leftX + 34, prevY + prevH / 2, 14 + ep * 32, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      const mobLeftPad = 56;
      const mobRightAvail = Math.max(140, panelW - mobLeftPad - 18);
      const mobBtnW = Math.max(140, Math.min(panelW - mobLeftPad - 16, mobRightAvail));
      const clsW = Math.floor((mobBtnW - mobGap * 4) * 0.25);
      const tstW = Math.floor((mobBtnW - mobGap * 4) * 0.12);
      const sknW = Math.floor((mobBtnW - mobGap * 4) * 0.22);
      const slW = Math.floor((mobBtnW - mobGap * 4) * 0.18);
      const prW = mobBtnW - clsW - tstW - sknW - slW - mobGap * 4;
      const mobBtnX = leftX + panelW - mobBtnW - 14;
      const mobBtnY = prevY + (prevH - 22) / 2;
      this._drawButton(ctx, 'hangar_cycle_class', mobBtnX, mobBtnY, clsW, 22, `${shipClassCfg.name.slice(0, 6)}`, shipClassCfg.accent || skCol, { variant: 'active', fontSize: 8.0, radius: 9 });
      this._drawButton(ctx, 'hangar_preview_fire', mobBtnX + clsW + mobGap, mobBtnY, tstW, 22, '⚡', UI_PALETTE.amber, { variant: 'gold', fontSize: 9, radius: 9 });
      this._drawButton(ctx, 'hangar_cycle_skin', mobBtnX + clsW + tstW + mobGap * 2, mobBtnY, sknW, 22, `${(game.player.skin || 'cyan').toUpperCase()}`, skCol, { variant: 'active', fontSize: 8.0, radius: 9 });
      this._drawButton(ctx, 'hangar_slot_cycle', mobBtnX + clsW + tstW + sknW + mobGap * 3, mobBtnY, slW, 22, `SLOT ${activeSlotMob + 1}`, UI_PALETTE.cyan, { variant: 'active', fontSize: 8.0, radius: 9 });
      this._drawButton(ctx, 'hangar_preset_cycle', mobBtnX + clsW + tstW + sknW + slW + mobGap * 4, mobBtnY, prW, 22, '★ PRESET', UI_PALETTE.amber, { variant: 'gold', fontSize: 8.0, radius: 9 });

      // Responsive 2-Column Module Grid filling vertical space cleanly above Detail Sheet
      const gridTop = prevY + prevH + 6;
      const detailH = panelH >= 480 ? 96 : (panelH < 340 ? 52 : (isShort ? 62 : 78));
      const detY = footY - detailH - 6;
      const availGridH = Math.max(48, detY - gridTop - 6);
      const cols = 2;
      const rows = Math.ceil(modules.length / cols);
      const cGap = panelH >= 480 ? 6 : 4;
      const cardW = Math.floor((panelW - 20 - cGap) / cols);
      const cardH = Math.max(24, Math.min(76, Math.floor((availGridH - cGap * (rows - 1)) / Math.max(1, rows))));

      for (let i = 0; i < modules.length; i++) {
        const mod = modules[i];
        const r = Math.floor(i / cols);
        const c = i % cols;
        const mx = leftX + 10 + c * (cardW + cGap);
        const my = gridTop + r * (cardH + cGap);
        const isUnl = isStoreTab
          ? (mod.sku === 'remove_ads_vip' && Boolean(Storage.isAdsRemoved?.()))
          : unlocked.includes(mod.id);
        const isEq = isEquippedMod(activeTab, mod.id);
        const isSel = selectedMod?.id === mod.id;
        const isNextMob = !isUnl && !isStoreTab && nextGoal?.kind === 'hangar' && nextGoal.itemId === mod.id;
        const mCardId = `hangar_card_${mod.id}`;
        this.buttons.push({ id: mCardId, x: mx, y: my, w: cardW, h: cardH });
        const isMPr = this.isButtonPressed(mCardId);
        ctx.fillStyle = isSel ? _hexToRgba(tabColor, 0.18) : isNextMob ? 'rgba(251, 191, 36, 0.08)' : UI_PALETTE.cardBg;
        ctx.strokeStyle = isMPr ? '#ffffff' : isEq ? UI_PALETTE.emerald : isSel ? tabColor : isNextMob ? UI_PALETTE.amber : UI_PALETTE.hairline;
        ctx.lineWidth = isEq || isSel || isMPr || isNextMob ? 1.5 : 1;
        ctx.beginPath();
        this._drawRoundedRect(ctx, mx, my, cardW, cardH, 8);
        ctx.fill();
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.fillStyle = isEq ? UI_PALETTE.emerald : (isStoreTab ? (mod.accent || tabColor) : UI_PALETTE.textMain);
        this._drawFittedText(ctx, mod.name, mx + cardW / 2, my + (cardH >= 56 ? 14 : Math.max(9, Math.round(cardH * 0.32))), cardW - 10, {
          weight: 800,
          maxSize: cardH < 32 ? 8.2 : 9.8,
          fontType: 'display',
        });
        if (cardH >= 56 && mod.benefit) {
          ctx.fillStyle = UI_PALETTE.textMuted;
          this._drawFittedText(ctx, mod.benefit, mx + cardW / 2, my + cardH * 0.50, cardW - 12, {
            weight: 600,
            maxSize: 8.2,
            fontType: 'body',
          });
        }
        if (isStoreTab) {
          ctx.fillStyle = isEq ? UI_PALETTE.emerald : (mod.accent || UI_PALETTE.amber);
          this._drawFittedText(
            ctx,
            isEq ? '✓ ACTIVE' : (mod.priceLabel || 'UNLOCK'),
            mx + cardW / 2,
            my + cardH - Math.max(8, Math.round(cardH * 0.28)),
            cardW - 10,
            { weight: 700, maxSize: cardH < 32 ? 7.4 : 8.4, fontType: 'mono' }
          );
        } else {
          ctx.fillStyle = isEq ? UI_PALETTE.emerald : isUnl ? UI_PALETTE.cyan : UI_PALETTE.amber;
          this._drawFittedText(
            ctx,
            isEq ? '✓ EQUIPPED' : isUnl ? 'EQUIP' : `⬡ ${mod.cost}`,
            mx + cardW / 2,
            my + cardH - Math.max(8, Math.round(cardH * 0.28)),
            cardW - 10,
            { weight: 700, maxSize: cardH < 32 ? 7.4 : 8.4, fontType: 'mono' }
          );
        }
      }

      // Bottom Mobile Detail Sheet
      ctx.fillStyle = UI_PALETTE.cardBg;
      ctx.strokeStyle = _hexToRgba(tabColor, 0.45);
      ctx.beginPath();
      this._drawRoundedRect(ctx, leftX + 10, detY, panelW - 20, detailH, 9);
      ctx.fill();
      ctx.stroke();
      if (selectedMod) {
        const isUnl = isStoreTab
          ? (selectedMod.sku === 'remove_ads_vip' && Boolean(Storage.isAdsRemoved?.()))
          : unlocked.includes(selectedMod.id);
        const isEq = isEquippedMod(activeTab, selectedMod.id);
        const compMob = Storage.getModuleComparison?.(activeTab, selectedMod.id, loadout) || {};
        const mobDiff = !isStoreTab && !isEq
          ? Storage.getBuildComparison?.(loadout, game.shipIdentityId || 'interceptor', activeTab, selectedMod.id)
          : null;
        ctx.textAlign = 'left';
        ctx.fillStyle = tabColor;
        const detTextMaxW = Math.max(90, panelW - 152);
        this._drawFittedText(ctx, selectedMod.name, leftX + 18, detY + Math.min(15, detailH * 0.25), detTextMaxW, {
          weight: 800,
          maxSize: 10.5,
          fontType: 'display',
        });
        ctx.fillStyle = UI_PALETTE.textSub;
        this._drawFittedText(ctx, selectedMod.stats, leftX + 18, detY + Math.min(32, detailH * 0.52), detTextMaxW, {
          weight: 600,
          maxSize: 8.6,
          fontType: 'body',
        });
        if (detailH >= 60 && (mobDiff?.hasDelta || compMob.diffText || compMob.synergyTip)) {
          const fmt = (n) => `${n >= 0 ? '+' : ''}${n}`;
          const deltaStr = mobDiff?.hasDelta
            ? `Δ ${fmt(mobDiff.dDps)} DPS · ${fmt(mobDiff.dSurv)} SURV · ${fmt(mobDiff.dPwr)} PWR`
            : (compMob.diffText && !compMob.isEquipped ? compMob.diffText : `⚡ ${compMob.synergyTip}`);
          ctx.fillStyle = mobDiff?.hasDelta
            ? (mobDiff.dPwr >= 0 ? UI_PALETTE.emerald : UI_PALETTE.coral)
            : (compMob.diffText && !compMob.isEquipped ? (compMob.diffColor || UI_PALETTE.cyan) : UI_PALETTE.amber);
          this._drawFittedText(ctx, deltaStr, leftX + 18, detY + Math.min(50, detailH * 0.78), detTextMaxW, {
            weight: 700,
            maxSize: 7.8,
            fontType: 'mono',
          });
        }

        if (isStoreTab) {
          this._drawButton(ctx, 'iap_restore', leftX + panelW - 86, detY + 4, 70, 18, 'RESTORE', UI_PALETTE.textMuted, { variant: 'secondary', fontSize: 8, radius: 7 });
          const actLabel = isEq
            ? '✓ ACTIVE'
            : selectedMod.kind === 'ad'
              ? 'WATCH AD'
              : `BUY ${selectedMod.priceLabel || ''}`;
          const actCol = isEq ? UI_PALETTE.emerald : (selectedMod.accent || UI_PALETTE.amber);
          this._drawButton(ctx, `hangar_action_${selectedMod.id}`, leftX + panelW - 130, detY + detailH - 30, 112, 24, actLabel, actCol, { variant: 'active', radius: 8 });
        } else {
          if (detailH >= 58 && nextGoal?.kind === 'hangar' && nextGoal.ready && selectedMod.id !== nextGoal.itemId) {
            this._drawButton(ctx, 'hangar_next_affordable', leftX + panelW - 102, detY + 4, 86, 18, '★ NEXT BUY', UI_PALETTE.emerald, {
              variant: 'active',
              fontSize: 7.6,
              radius: 7,
            });
          }
          const mobLockRuns = Math.max(1, Math.ceil(Math.max(0, (selectedMod.cost || 0) - scrap) / 420));
          const actLabel = isEq ? (activeTab === 'passives' ? 'UNEQUIP' : 'EQUIPPED') : isUnl ? 'EQUIP' : `⬡${selectedMod.cost.toLocaleString('en-IN')} (~${mobLockRuns}R)`;
          const actCol = isEq ? UI_PALETTE.emerald : isUnl ? tabColor : UI_PALETTE.amber;
          this._drawButton(ctx, `hangar_action_${selectedMod.id}`, leftX + panelW - 130, detY + detailH - 30, 112, 24, actLabel, actCol, { variant: isUnl && !isEq ? 'primary' : 'active', radius: 8 });
        }
      }
    }

    ctx.restore();
  }

  _renderScoresSubscreen(ctx, game) {
    const cx = this.width / 2;
    const isShort = this.height < 520;
    const safeTop = this._getSafeTopInset(16);
    const panelW = Math.min(508, this.width - 16);
    const panelH = Math.min(this.height - safeTop - 14, 448);
    const topY = safeTop + Math.max(0, Math.floor((this.height - safeTop - 14 - panelH) / 2));

    ctx.save();
    ctx.fillStyle = 'rgba(5, 7, 17, 0.78)';
    ctx.fillRect(0, 0, this.width, this.height);
    this._drawGlassPanel(ctx, cx - panelW / 2, topY, panelW, panelH, UI_PALETTE.violet);

    const rank = Storage.getPilotRank?.() || { badge: '⭐', name: 'CADET', currentXp: 0, nextXp: 3000 };
    const career = Storage.getCareerStats?.() || { totalRuns: 0, totalKills: 0, highestWave: 1, bossesDefeated: 0 };
    const tele = Storage.getBalanceTelemetry?.() || {};
    const activeDiff = game.scoresDifficultyTab || game.difficultyMode || 'normal';
    const isGlobalTab = activeDiff === 'global';
    const isDailyTab = activeDiff === 'daily';
    const diffScores = isGlobalTab
      ? game.globalLeaderboard || Storage.getHighScores?.('normal') || []
      : isDailyTab
        ? Storage.getDailyScores?.() || []
        : Storage.getHighScores?.(activeDiff) || game.highScores || [];

    const avgSurv = tele.runs > 0 ? Math.round(tele.totalSurvivalSeconds / tele.runs) : 0;
    const bossWinPct = tele.bossAttempts > 0 ? Math.round((tele.bossCompletions / tele.bossAttempts) * 100) : 0;

    const scrHdrH = isShort ? 34 : 44;
    const weeklyBest = Math.max(0, ...(diffScores || []).map((s) => Number(s?.score) || 0), Storage.getBestScore?.() || 0);
    const weeklyBracket = Storage.getWeeklyRankBracket?.(weeklyBest) || { tier: 'BRONZE', badge: '🥉' };
    this._drawFleetDockHeader(ctx, cx - panelW / 2, topY, panelW, scrHdrH, {
      title: 'PILOT RECORDS',
      subBadge: `◆ ${weeklyBracket.badge} ${weeklyBracket.tier} BRACKET`,
      rightText: `${rank.badge} ${rank.name}  •  W${career.highestWave}`,
      rightAccent: UI_PALETTE.emerald,
      accent: UI_PALETTE.violet,
    });

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = UI_PALETTE.textSub;
    this._drawFittedText(
      ctx,
      `BEST SURV: ${Math.round(tele.bestSurvivalSeconds || 0)}s  •  AVG: ${avgSurv}s  •  BOSS WIN: ${bossWinPct}%  •  DODGES: ${tele.totalPerfectDodges || 0}`,
      cx,
      topY + scrHdrH + (isShort ? 10 : 13),
      panelW - 24,
      { weight: 700, maxSize: panelW < 360 ? 8.2 : 9.4, fontType: 'mono' }
    );

    // Difficulty, Daily & Global Leaderboard Underline Tabs
    const tabY = topY + scrHdrH + (isShort ? 22 : 28);
    const tabH = isShort ? 24 : 28;
    const diffTabs = [
      { id: 'daily', label: 'TODAY', color: UI_PALETTE.emerald },
      { id: 'normal', label: 'NORMAL', color: UI_PALETTE.cyan },
      { id: 'hard', label: 'HARD', color: UI_PALETTE.amber },
      { id: 'nightmare', label: 'NIGHTMARE', color: UI_PALETTE.coral },
      { id: 'global', label: 'GLOBAL', color: UI_PALETTE.violet },
    ];
    this._drawUnderlineTabs(ctx, diffTabs, cx - panelW / 2 + 10, tabY, panelW - 20, tabH, activeDiff, 'scores_tab_', {
      fontSize: panelW < 380 ? 7.8 : 9.0,
    });

    const maxRows = isDailyTab ? (panelH < 280 ? 4 : panelH < 360 ? 6 : 10) : (panelH < 250 ? 2 : panelH < 320 ? 3 : 5);
    const listTitle = isGlobalTab
      ? game.globalLeaderboardStatus === 'loading'
        ? 'GLOBAL TOP PILOTS (SYNCING...)'
        : game.globalLeaderboardStatus === 'live'
          ? 'GLOBAL TOP PILOTS (LIVE)'
          : 'GLOBAL TOP PILOTS (LOCAL FALLBACK)'
      : isDailyTab
        ? 'TODAY TOP-10 PILOTS (LOCAL)'
        : 'TOP PILOTS';
    this._renderLeaderboard(ctx, cx, tabY + tabH + (isShort ? 10 : 14), diffScores, maxRows, listTitle);
    const backW = Math.min(240, panelW - 36);
    this._drawButton(ctx, 'close_settings', cx - backW / 2, topY + panelH - (isShort ? 38 : 44), backW, isShort ? 27 : 32, 'BACK TO MAIN MENU', UI_PALETTE.cyan, {
      variant: 'primary',
      radius: 9,
    });
    ctx.restore();
  }

  _drawChassisCard(ctx, s, bx, by, w, h, isEquipped, isUnlocked = true) {
    const accent = isUnlocked ? UI_PALETTE.cyanBright : '#64748b';
    const shipAccent = s.palette?.main || accent;
    const isPressed = this.isButtonPressed(s.id);
    const isHovered = this.hoveredButtonId === s.id;
    const titleCol = !isUnlocked ? '#94a3b8' : '#ffffff';
    const subCol = !isUnlocked ? '#cbd5e1' : shipAccent;

    this.buttons.push({ id: s.id, x: bx, y: by, w, h });
    ctx.save();
    if (isEquipped || isPressed) {
      this._applyGlow(ctx, _hexToRgba(shipAccent, 0.48), 11);
    }
    if (typeof ctx.createLinearGradient === 'function') {
      const bg = ctx.createLinearGradient(bx, by, bx, by + h);
      bg.addColorStop(0, _hexToRgba(shipAccent, isEquipped ? 0.24 : isHovered ? 0.19 : 0.13));
      bg.addColorStop(1, 'rgba(8, 15, 32, 0.94)');
      ctx.fillStyle = bg;
    } else {
      ctx.fillStyle = isEquipped ? 'rgba(18, 36, 62, 0.94)' : 'rgba(10, 20, 42, 0.90)';
    }
    ctx.strokeStyle = isPressed ? '#ffffff' : isEquipped ? shipAccent : isUnlocked ? _hexToRgba(shipAccent, 0.72) : 'rgba(100, 116, 139, 0.36)';
    ctx.lineWidth = isEquipped || isPressed ? 2.0 : 1.35;
    this._drawChamferRect(ctx, bx, by, w, h, 8);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.stroke();

    // Subtle internal HUD blueprint grid lines inside card
    ctx.save();
    this._drawChamferRect(ctx, bx, by, w, h, 8);
    ctx.clip();
    ctx.strokeStyle = _hexToRgba(shipAccent, 0.08);
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    for (let gx = bx + 16; gx < bx + w; gx += 18) {
      ctx.moveTo(gx, by);
      ctx.lineTo(gx, by + h);
    }
    ctx.stroke();
    ctx.restore();

    // Dual tiny telemetry accent bars top-left (per cockpit card artwork)
    if (h >= 38) {
      ctx.fillStyle = _hexToRgba(shipAccent, 0.95);
      ctx.fillRect(bx + 7, by + 6, 14, 2.4);
      ctx.fillStyle = 'rgba(226, 232, 240, 0.62)';
      ctx.fillRect(bx + 7, by + 10.5, 9, 1.8);
    }

    // Crisp top-right checkmark badge in ship's signature color when active
    if (isEquipped && w >= 64) {
      ctx.save();
      ctx.strokeStyle = shipAccent;
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const ckX = bx + w - 13;
      const ckY = by + 10;
      ctx.beginPath();
      ctx.moveTo(ckX - 4, ckY);
      ctx.lineTo(ckX - 1, ckY + 3.5);
      ctx.lineTo(ckX + 4.5, ckY - 3.5);
      ctx.stroke();
      ctx.restore();
    }

    // Miniature Astra-X7 Hero Sprite centered cleanly in upper card zone (clear of text below & pills above)
    ctx.save();
    const shipCx = bx + w / 2;
    const shipCy = by + Math.round(h * 0.30);
    ctx.translate(shipCx, shipCy);
    if (!isUnlocked) ctx.globalAlpha = 0.45;
    const miniScale = Math.min(0.52, Math.max(0.36, h / 108));
    const cardSpriteSpan = Math.min(w * 0.44, h * 0.42);
    if (!this._drawCombatSprite(ctx, `hero-${s.key || 'cyan'}`, 0, 0, cardSpriteSpan, cardSpriteSpan, -Math.PI * 0.14, false)) {
      this._drawArmoredFighter(ctx, s.palette.main, s.palette, miniScale, false, { roll: 0.24, pitch: 0.14 });
    }
    ctx.restore();

    // Ship Name + Clean Trait Sub-label
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const titleLabel = isUnlocked ? s.name : `🔒 ${s.name}`;
    ctx.fillStyle = titleCol;
    this._drawFittedText(ctx, titleLabel, bx + w / 2, by + h - (h < 50 ? 18 : 20), w - 12, {
      weight: 900,
      maxSize: h < 50 ? 9.6 : 11.0,
      minSize: 7.4,
      fontType: 'display',
      tracking: '0.5px',
    });

    const curXpVal = typeof Storage.getPilotXp === 'function' ? (Storage.getPilotXp() || 0) : 0;
    const xpGoals = { crimson: 3000, gold: 10000, void: 25000 };
    const xpGoal = xpGoals[s.key] || 10000;
    const fmtK = (n) => (n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, '')}K` : String(Math.round(n)));
    const lockProgText = `${fmtK(Math.min(xpGoal, curXpVal))} / ${fmtK(xpGoal)} XP`;
    const subText = isUnlocked ? s.trait : (w >= 130 ? `${lockProgText} · ${s.unlockReq}` : lockProgText);
    ctx.fillStyle = subCol;
    this._drawFittedText(ctx, subText, bx + w / 2, by + h - (h < 50 ? 7.5 : 8.5), w - 12, {
      weight: 700,
      maxSize: h < 50 ? 7.4 : 8.2,
      minSize: 6.6,
      fontType: 'mono',
    });

    if (!isUnlocked && w >= 86 && h >= 44) {
      const lockBadgeW = Math.min(36, Math.floor(w * 0.34));
      ctx.fillStyle = 'rgba(251, 191, 36, 0.20)';
      this._drawRoundedRect(ctx, bx + w - lockBadgeW - 5, by + 5, lockBadgeW, 12, 4);
      ctx.fill();
      ctx.fillStyle = '#fde68a';
      ctx.textAlign = 'center';
      this._drawFittedText(ctx, 'LOCKED', bx + w - lockBadgeW * 0.5 - 5, by + 11.2, lockBadgeW - 4, {
        weight: 800,
        maxSize: 6.6,
        minSize: 5.8,
        fontType: 'mono',
      });
    }
    if (!isUnlocked && typeof Storage.getPilotXp === 'function') {
      const xpRatio = Math.max(0.06, Math.min(1, curXpVal / xpGoal));
      ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.fillRect(bx + 8, by + h - 3.5, w - 16, 2.5);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(bx + 8, by + h - 3.5, Math.max(5, (w - 16) * xpRatio), 2.5);
    }
    ctx.restore();
  }

  _renderPausedOverlay(ctx, game, isTitleSettings = false) {
    const cx = this.width / 2;
    ctx.save();
    ctx.fillStyle = 'rgba(4, 7, 18, 0.86)';
    ctx.fillRect(0, 0, this.width, this.height);

    const isNarrow = this.width < 600;
    const isShort = this.height < 580;
    const isLandscapeShort = this.height < 500 && this.width >= 500;
    const useSplitPane = this.width >= 660 && this.height >= 440 && !isLandscapeShort;
    const isTouchEnv = this._isTouchPlatform();
    const activeTab = game.pauseTab || (isTitleSettings ? 'controls' : 'loadout');

    const safeTop = this._getSafeTopInset(10);
    const safeBottomPause = this._getSafeBottomInset(Math.max(10, game._domPauseHeight || 10));
    const panelW = useSplitPane
      ? Math.min(720, this.width - 24)
      : Math.min(isLandscapeShort ? 640 : 476, this.width - 16);
    const maxAvailPauseH = Math.max(240, this.height - safeTop - safeBottomPause - 8);
    const panelH = useSplitPane
      ? Math.min(590, maxAvailPauseH)
      : Math.min(maxAvailPauseH, isLandscapeShort ? 335 : isShort ? 448 : (this.width < 540 && this.height >= 640 ? 640 : 540));
    const panelX = cx - panelW / 2;
    const topY = safeTop + Math.max(0, Math.floor((this.height - safeTop - safeBottomPause - panelH) / 2));
    this._drawGlassPanel(ctx, panelX, topY, panelW, panelH, '#38bdf8');
    ctx.save();
    ctx.strokeStyle = 'rgba(67, 234, 255, 0.55)';
    ctx.lineWidth = 1.25;
    this._drawChamferRect(ctx, panelX + 5, topY + 5, panelW - 10, panelH - 10, 12);
    ctx.stroke();
    this._drawCornerBrackets(ctx, panelX + 8, topY + 8, panelW - 16, panelH - 16, 11, '#43eaff', 1.6);
    ctx.restore();

    // Pre-compute bottom footer anchor: 3 quick toggles row + RESUME MISSION + 4-button footer row
    const showQuickTogglesRow = !isTitleSettings && !game.pauseSimpleMode && panelH >= 380;
    const quickTogH = showQuickTogglesRow ? (isShort ? 26 : 31) : 0;
    const quickTogGap = showQuickTogglesRow ? 7 : 0;
    const footerResH = isTitleSettings ? (isShort ? 36 : 42) : (panelH < 280 ? 28 : isShort ? 34 : 44);
    const footerTriH = panelH < 280 ? 24 : (isShort ? 28 : 30);
    const footerH = isTitleSettings ? footerResH : (quickTogH + quickTogGap + footerResH + footerTriH + 8);
    const footerY = topY + panelH - footerH - 8;
    const bodyMaxY = footerY - 6;

    // Clean Integrated Chamfer Cockpit Header matching artwork
    const showTouchPauseCopy = isTouchEnv || this.width < 640;
    const curVerTxt = `v${String(game.appUpdateCurrentVersion || '1.2.54').replace(/^v/i, '')}`;
    const marqBottomY = this._drawCockpitCrownHeader(
      ctx,
      panelX,
      topY,
      panelW,
      isTitleSettings ? `SYSTEM SETTINGS  •  ${curVerTxt}` : 'TACTICAL PAUSE',
      isTitleSettings || isLandscapeShort
        ? ''
        : (showTouchPauseCopy ? '★ MISSION PAUSED • TAP RESUME TO CONTINUE ★' : '★ MISSION PAUSED • PRESS [P] TO CONTINUE ★'),
      {
        marqW: Math.min(panelW - 24, 340),
        marqH: isLandscapeShort ? 28 : isShort ? 36 : 42,
        accent: '#43eaff',
        protrude: 4,
      }
    );

    const career = Storage.getCareerStats?.() || { totalRuns: 0, totalKills: 0, highestWave: 1 };
    const rank = Storage.getPilotRank?.() || { rank: 1, name: 'CADET', badge: '⭐', currentXp: 0 };
    const daily = Storage.getDailyChallenge?.();
    const totalScrapPause = Math.max(0, Math.round((Storage.getScrap?.() || 0) + (game.coinsEarnedThisRun || 0)));
    const hiScorePause = Math.max(Math.round(game.score || 0), game.highScores?.[0]?.score || 0, Storage.getBestScore?.() || 0);

    let curY = marqBottomY + (isLandscapeShort ? 6 : 8);
    if (!isLandscapeShort) {
      // Clean borderless 2-line centered Meta Strip matching mockup screenshot
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#e2e8f0';
      this._drawFittedText(
        ctx,
        `PILOT: ${rank.name}  •  HI-SCORE: ${hiScorePause.toLocaleString('en-IN')}  •  SCRAP: ⬡${totalScrapPause.toLocaleString('en-IN')}`,
        cx,
        curY + 6,
        panelW - 24,
        { weight: 700, maxSize: panelW < 350 ? 7.8 : 9.0, fontType: 'mono' }
      );
      ctx.fillStyle = UI_PALETTE.cyanBright;
      const pauseSector = Math.max(1, Math.ceil((game.waveManager.wave || 1) / 10));
      this._drawFittedText(
        ctx,
        isTitleSettings
          ? `CAREER: ${career.totalRuns || 0} RUNS  •  BEST: W${career.highestWave || 1}  •  KILLS: ${(career.totalKills || 0).toLocaleString('en-IN')}`
          : `S${pauseSector} • W${game.waveManager.wave} (${game.waveManager.getWaveShortLabel()})  •  SCORE: ${game.score.toLocaleString('en-IN')}  •  KILLS: ${game.enemiesKilledThisRun || 0}`,
        cx,
        curY + 19,
        panelW - 24,
        { weight: 800, maxSize: panelW < 350 ? 8.4 : 9.6, fontType: 'mono' }
      );
      ctx.restore();
      curY += 27;
      if (!isTitleSettings && game.state === 'PAUSED' && panelH >= 400 && game.waveManager?.getUpcomingRoadmap) {
        this._drawWaveRoadmapStrip(ctx, game.waveManager.getUpcomingRoadmap(game.waveManager.wave, 3), cx, curY + 8, panelW - 28);
        curY += 22;
      } else if (daily && panelH >= 380) {
        ctx.textAlign = 'center';
        ctx.fillStyle = UI_PALETTE.amber;
        this._drawFittedText(ctx, `★ DAILY: ${daily.name} — ${daily.desc}`, cx, curY + 6, panelW - 24, {
          weight: 700,
          maxSize: panelW < 350 ? 8.0 : 9.0,
          fontType: 'body',
        });
        curY += 16;
      }
    } else {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = UI_PALETTE.textMain;
      this._drawFittedText(
        ctx,
        `W${game.waveManager.wave}  •  SCORE: ${game.score.toLocaleString('en-IN')}  •  HI: ${hiScorePause.toLocaleString('en-IN')}  •  SCRAP: ⬡${totalScrapPause.toLocaleString('en-IN')}`,
        cx,
        curY + 3,
        panelW - 24,
        { weight: 700, maxSize: 9.2, fontType: 'mono' }
      );
      curY += 13;
    }

    let contentX = cx - (panelW - 32) / 2;
    let contentW = panelW - 32;
    let rightPaneCx = cx;

    // Simplified default Pause view for newcomers (Auto-Fire + Speed + Aim + How to Play + Advanced toggle)
    if (!isTitleSettings && game.pauseSimpleMode) {
      const simW = Math.min(panelW - 36, 340);
      const simX = cx - simW / 2;
      const simY = curY + 4;
      const simH = isShort ? 30 : 36;
      const simGap = isShort ? 7 : 10;
      const autoFireSim = Boolean(game.input.autoFire);
      const spdRemSim = Math.max(0, game.tacticalSpeedBoostTimer || 0);
      const spdCdSim = Math.max(0, game.tacticalSpeedCooldown || 0);
      const spdLblSim = spdRemSim > 0
        ? `SPEED: 1.35X (${Math.ceil(spdRemSim)}s)`
        : spdCdSim > 0
          ? `SPEED: CD ${Math.ceil(spdCdSim)}s`
          : game._pendingSpeedBoostArm
            ? 'SPEED: ARMED'
            : 'SPEED: 1.0X ▶';
      const halfSimW = Math.floor((simW - simGap) / 2);

      this._drawButton(ctx, 'toggle_autofire', simX, simY, halfSimW, simH, autoFireSim ? 'AUTO-FIRE: ON' : 'AUTO-FIRE: OFF', autoFireSim ? UI_PALETTE.emerald : '#64748b', {
        variant: autoFireSim ? 'active' : 'off', fontSize: 10, radius: 8, hitPad: 12,
      });
      this._drawButton(ctx, 'toggle_speed_boost', simX + halfSimW + simGap, simY, simW - halfSimW - simGap, simH, spdLblSim, (spdRemSim > 0 || game._pendingSpeedBoostArm) ? UI_PALETTE.emerald : UI_PALETTE.cyan, {
        variant: (spdRemSim > 0 || game._pendingSpeedBoostArm) ? 'active' : 'secondary', fontSize: 9.8, radius: 8, hitPad: 12,
      });
      this._drawButton(ctx, 'open_howto', simX, simY + simH + simGap, simW, simH, '❓ HOW TO PLAY & ABILITIES', UI_PALETTE.cyan, {
        variant: 'secondary', fontSize: 9.8, radius: 8, hitPad: 12,
      });
      const advBtnY = Math.min(bodyMaxY - simH - 2, simY + (simH + simGap) * 2);
      this._drawButton(ctx, 'expand_pause_advanced', simX, advBtnY, simW, simH, '⚙ ADVANCED SETTINGS & LOADOUT', UI_PALETTE.amber, {
        variant: 'gold', fontSize: 9.8, radius: 8, hitPad: 12,
      });
    } else {
    // Navigation Tabs: PUBG Vertical Left Sidebar on wide desktop, clean framed header on mobile/loadout
    const showTopUnderlineTabs = !useSplitPane && (isTitleSettings || activeTab !== 'loadout');
    curY += isLandscapeShort ? 8 : 11;
    const tabs = [
      { id: 'pause_tab_loadout', key: 'loadout', label: 'LOADOUT', col: UI_PALETTE.cyan },
      { id: 'pause_tab_controls', key: 'controls', label: 'CONTROLS', col: UI_PALETTE.amber },
      { id: 'pause_tab_audiovfx', key: 'audiovfx', label: 'AUDIO / VFX', col: UI_PALETTE.magenta },
    ];

    if (useSplitPane) {
      const railW = 148;
      const railX = cx - panelW / 2 + 14;
      const railTop = curY;
      const railH = Math.max(120, footerY - railTop - 6);
      ctx.save();
      ctx.fillStyle = 'rgba(7, 14, 30, 0.82)';
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
      ctx.lineWidth = 1.1;
      this._drawChamferRect(ctx, railX, railTop, railW, railH, 8);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.fillStyle = UI_PALETTE.textMuted;
      this._drawFittedText(ctx, 'CATEGORIES', railX + 10, railTop + 12, railW - 20, { weight: 800, maxSize: 8.2, fontType: 'mono' });
      ctx.restore();

      for (let i = 0; i < tabs.length; i++) {
        const t = tabs[i];
        const isAct = activeTab === t.key;
        const ty = railTop + 22 + i * 40;
        this._drawButton(ctx, t.id, railX + 8, ty, railW - 16, 33, t.label, isAct ? t.col : '#64748b', {
          variant: isAct ? 'active' : 'secondary',
          fontSize: 10.5,
          radius: 7,
        });
        if (isAct) {
          ctx.fillStyle = t.col;
          ctx.fillRect(railX + 3, ty + 5, 3, 23);
        }
      }

      // Live Telemetry & Next Goal Card pinned to bottom of Left Rail
      if (railH >= 200) {
        const curVfxLbl = Storage.getVfxTier?.() || 'MED';
        const nextGoal = Storage.getNextUnlockGoal?.();
        const showGoal = Boolean(nextGoal && railH >= 235);
        const teleH = showGoal ? 58 : 46;
        const teleBoxY = railTop + railH - teleH - 6;
        ctx.save();
        ctx.fillStyle = 'rgba(11, 22, 46, 0.85)';
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
        ctx.beginPath();
        this._drawRoundedRect(ctx, railX + 8, teleBoxY, railW - 16, teleH, 7);
        ctx.fill();
        ctx.stroke();
        ctx.textAlign = 'left';
        ctx.fillStyle = UI_PALETTE.cyanBright;
        this._drawFittedText(ctx, 'SYSTEM STATUS', railX + 15, teleBoxY + 12, railW - 28, { weight: 800, maxSize: 8.2, fontType: 'mono' });
        ctx.fillStyle = UI_PALETTE.textSub;
        this._drawFittedText(
          ctx,
          isTitleSettings ? `${this.lastFps ?? 60} FPS • VFX ${curVfxLbl}` : `PAUSED (${this.lastFps ?? 60}) • ${curVfxLbl}`,
          railX + 15,
          teleBoxY + 25,
          railW - 28,
          { weight: 700, maxSize: 8.5, fontType: 'mono' }
        );
        ctx.fillStyle = UI_PALETTE.amber;
        this._drawFittedText(ctx, `BEST: WAVE ${career.highestWave || 1}`, railX + 15, teleBoxY + 38, railW - 28, { weight: 700, maxSize: 8.5, fontType: 'mono' });
        if (showGoal) {
          ctx.fillStyle = nextGoal.color || '#38f2ff';
          this._drawFittedText(ctx, `NEXT: ${nextGoal.title}`, railX + 15, teleBoxY + 50, railW - 28, {
            weight: 700,
            maxSize: 7.8,
            fontType: 'mono',
          });
        }
        ctx.restore();
      }

      contentX = railX + railW + 14;
      contentW = panelW - railW - 42;
      rightPaneCx = contentX + contentW / 2;

      const secTitles = {
        loadout: 'LOADOUT & SHIP SELECT',
        controls: 'FLIGHT STEERING & TOUCH LAYOUT',
        audiovfx: 'GRAPHICS, AUDIO & SYSTEM OPTIONS',
      };
      ctx.save();
      ctx.textAlign = 'left';
      ctx.fillStyle = UI_PALETTE.cyanBright;
      this._drawFittedText(ctx, secTitles[activeTab] || 'SETTINGS', contentX, curY + 8, contentW - 8, { weight: 800, maxSize: 13.5, fontType: 'display' });
      ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
      ctx.fillRect(contentX, curY + 18, contentW, 1.2);
      ctx.restore();
      curY += 24;
    } else if (showTopUnderlineTabs) {
      const tabH = isLandscapeShort ? 24 : 28;
      const pauseTabs = [
        { id: 'loadout', label: 'LOADOUT', color: UI_PALETTE.cyan, icon: 'passives' },
        { id: 'controls', label: 'CONTROLS', color: UI_PALETTE.amber, icon: 'dash' },
        { id: 'audiovfx', label: 'AUDIO / VFX', color: UI_PALETTE.magenta, icon: 'atomCore' },
      ];
      this._drawUnderlineTabs(ctx, pauseTabs, contentX, curY, contentW, tabH, activeTab, 'pause_tab_', {
        fontSize: isNarrow ? 9.4 : 10.6,
      });
      curY += tabH + (isLandscapeShort ? 7 : 10);
    }

    if (Math.abs(this._pauseTabSlide || 0) > 0.6) {
      this._pauseTabSlide *= 0.62;
    } else {
      this._pauseTabSlide = 0;
    }
    this._pauseScrollBounds = null;
    const pauseWeaponInfo = getWeaponDisplayInfo(game.player.weaponMode, (game.player.laserTimer || 0) > 0);
    const gunText = `GUN: ${pauseWeaponInfo.code} • ${pauseWeaponInfo.name}${isTouchEnv ? ' (TAP BAR)' : ' [Q/E]'}`;
    const autoFireLoadoutOn = Boolean(game.input.autoFire);
    const autoFireLoadoutText = autoFireLoadoutOn ? 'AUTO-FIRE: ON' : 'AUTO-FIRE: OFF';
    const bodyAvail = Math.max(96, bodyMaxY - curY);

    if (activeTab === 'loadout') {
      // Outer Framed LOADOUT & SHIP SELECT Container (matches reference screenshot cleanly)
      const outerBoxTop = curY + 4;
      const outerBoxH = Math.max(96, bodyMaxY - outerBoxTop - 2);
      const innerPadX = isLandscapeShort ? 6 : 10;
      const innerX = contentX + innerPadX;
      const innerW = Math.max(120, contentW - innerPadX * 2);
      const showFramedSection = !useSplitPane && !isLandscapeShort && outerBoxH >= 140;
      if (showFramedSection) {
        ctx.save();
        ctx.fillStyle = 'rgba(6, 15, 34, 0.68)';
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.44)';
        ctx.lineWidth = 1.15;
        this._drawChamferRect(ctx, contentX, outerBoxTop, contentW, outerBoxH, 10);
        ctx.fill();
        ctx.stroke();

        // Centered header badge straddling top edge: LOADOUT & SHIP SELECT
        const hdrPillW = Math.min(contentW - 24, 178);
        const hdrPillH = 20;
        const hdrPillX = rightPaneCx - hdrPillW / 2;
        const hdrPillY = outerBoxTop - hdrPillH / 2;
        ctx.fillStyle = '#0c1c36';
        ctx.strokeStyle = 'rgba(67, 234, 255, 0.68)';
        ctx.lineWidth = 1.15;
        this._drawChamferRect(ctx, hdrPillX, hdrPillY, hdrPillW, hdrPillH, 6);
        ctx.fill();
        ctx.stroke();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#f8fafc';
        this._drawFittedText(ctx, 'LOADOUT & SHIP SELECT', rightPaneCx, outerBoxTop + 0.5, hdrPillW - 14, {
          weight: 900,
          maxSize: 9.8,
          fontType: 'display',
          tracking: '0.6px',
        });
        ctx.restore();
        this.buttons.push({ id: 'pause_tab_loadout', x: hdrPillX, y: hdrPillY, w: hdrPillW, h: hdrPillH });
        curY = outerBoxTop + 16;
      }

      // Ordered strictly monotonically by unlock XP cost: Cyan (Free) -> Crimson (3K) -> Gold (10K) -> Void (25K)
      const skins = [
        {
          id: 'skin_cyan',
          name: 'CYAN',
          key: 'cyan',
          trait: 'BALANCED',
          unlockReq: '',
          palette: { skin: 'cyan', main: '#38bdf8', armor: '#13161d', plate: '#1d222c', dark: '#090b10', metal: '#94a3b8', highlight: '#475569' },
        },
        {
          id: 'skin_crimson',
          name: 'CRIMSON',
          key: 'crimson',
          trait: '+15 SHIELD',
          unlockReq: 'W3 / 3K XP',
          palette: { skin: 'crimson', main: '#fb7185', armor: '#1a1115', plate: '#2d161f', dark: '#0c0709', metal: '#fb7185', highlight: '#881337' },
        },
        {
          id: 'skin_gold',
          name: 'GOLD',
          key: 'gold',
          trait: '+15% SCRAP',
          unlockReq: 'W6 / 10K XP',
          palette: { skin: 'gold', main: '#fbbf24', armor: '#191612', plate: '#292216', dark: '#0b0907', metal: '#eab308', highlight: '#a16207' },
        },
        {
          id: 'skin_void',
          name: 'VOID',
          key: 'void',
          trait: '+20% DASH',
          unlockReq: 'W10 / 25K XP',
          palette: { skin: 'void', main: '#a78bfa', armor: '#141122', plate: '#231b3d', dark: '#090712', metal: '#c4b5fd', highlight: '#5b21b6' },
        },
      ];
      const unlockedList = Storage.getUnlockedSkins?.() || [];
      const loadoutContentX = showFramedSection ? innerX : contentX;
      const loadoutContentW = showFramedSection ? innerW : contentW;
      const loadoutAvail = Math.max(88, (showFramedSection ? outerBoxTop + outerBoxH - 8 : bodyMaxY) - curY);
      const rowH = Math.max(22, Math.min(30, Math.floor(loadoutAvail * 0.16)));
      const infoSpace = panelH < 290 ? 44 : 84;
      const cardsSpace = Math.max(52, loadoutAvail - rowH - infoSpace - 14);

      if (!isLandscapeShort && (isNarrow || showFramedSection)) {
        const cardGap = 7;
        const cardW = Math.floor((loadoutContentW - cardGap) / 2);
        const cardH = Math.max(46, Math.min(72, Math.floor((cardsSpace - cardGap) / 2)));
        for (let i = 0; i < skins.length; i++) {
          const s = skins[i];
          const unl = unlockedList.find((u) => u.id === s.key);
          const isUnlocked = unl ? unl.unlocked : true;
          const col = i % 2;
          const row = Math.floor(i / 2);
          const bx = loadoutContentX + col * (cardW + cardGap);
          const by = curY + row * (cardH + cardGap);
          this._setTooltip(s.id, `${s.name} Astra-X7 (${s.trait})${isUnlocked ? ' — Unlocked' : ` — Unlock at ${s.unlockReq}`}`);
          this._drawChassisCard(ctx, s, bx, by, cardW, cardH, game.player.skin === s.key, isUnlocked);
        }
        curY += (cardH + cardGap) * 2 + 6;
      } else {
        const cardGap = 6;
        const cardW = Math.floor((loadoutContentW - cardGap * 3) / 4);
        const cardH = Math.max(40, Math.min(62, cardsSpace));
        for (let i = 0; i < skins.length; i++) {
          const s = skins[i];
          const unl = unlockedList.find((u) => u.id === s.key);
          const isUnlocked = unl ? unl.unlocked : true;
          const bx = loadoutContentX + i * (cardW + cardGap);
          this._setTooltip(s.id, `${s.name} Astra-X7 (${s.trait})${isUnlocked ? ' — Unlocked' : ` — Unlock at ${s.unlockReq}`}`);
          this._drawChassisCard(ctx, s, bx, curY, cardW, cardH, game.player.skin === s.key, isUnlocked);
        }
        curY += cardH + 6;
      }

      // Passive + Run Loadout summary strip
      const perkLabels = {
        split_shot: '🔥SURGE',
        dash_emp: '⚡EMP',
        shield_leech: '🛡LEECH',
        nano_repair: '✚REPAIR',
        overcharge: '🔥OVR',
        piercing_core: '➔PIERCE',
        crit_matrix: '✦CRIT',
      };
      const perksList = (game.player.perks && game.player.perks.length > 0)
        ? game.player.perks.map((p) => perkLabels[p] || p.toUpperCase()).join(' ')
        : 'NONE';
      const wMode = (game.player.weaponMode || 'bullet').toUpperCase();
      const pwrPct = Math.round((game.player.powerMultiplier || 1) * (game.player.getBossPowerScale?.() || 1) * 100);
      const atomCnt = game.player.nukeCount || 0;
      const tsarCnt = game.player.tsarBombaCount || 0;
      const passives = {
        cyan: 'Balanced Interceptor • Standard Agility',
        gold: 'High-Roller • +15% Scrap & Magnet Range',
        crimson: 'Titan Armor • +15 Shield & 10% Armor',
        void: 'Phantom Jets • +20% Dash & Faster Recharge',
        emerald: 'Tank Heavy • +35% Max Shield & Heavy Armor',
      };
      const isUnlSkinHover = (id) => {
        const k = id.replace('skin_', '');
        const entry = unlockedList.find((u) => u.id === k);
        return entry ? entry.unlocked : true;
      };
      const hoverTips = {
        skin_cyan: 'Cyan Interceptor: Balanced thrust, fast recovery & nimble profile.',
        skin_crimson: isUnlSkinHover('skin_crimson')
          ? 'Crimson Titan: +15 Max Shield & reinforced collision plating.'
          : 'Locked — Unlocks at 3,000 Pilot XP or Wave 3. Earn XP by completing waves & bosses.',
        skin_gold: isUnlSkinHover('skin_gold')
          ? 'Apex Gold: +15% Scrap yield and expanded orb magnet pull.'
          : 'Locked — Unlocks at 10,000 Pilot XP or Wave 6. Earn XP by completing waves & bosses.',
        skin_void: isUnlSkinHover('skin_void')
          ? 'Void Phantom: +20% Dash distance with faster phase cooldown.'
          : 'Locked — Unlocks at 25,000 Pilot XP or Wave 10. Earn XP by completing waves & bosses.',
        toggle_gun: 'Swap primary weapon core cleanly between TYPE A–D.',
        toggle_autofire: 'Toggle continuous automatic cannon engagement.',
        toggle_speed_boost: 'Activate or arm 6s Thruster Overdrive (1.35x flight speed).',
      };
      const hoveredTip = hoverTips[this.hoveredButtonId];
      const eq = game.player.skin || 'cyan';
      // Framed CURRENT BUILD STATS Sub-Card matching mockup screenshot
      const teleBoxX = loadoutContentX;
      const teleBoxW = loadoutContentW;
      const teleStartY = curY + 4;
      const subBoxBottomLimit = showFramedSection ? (outerBoxTop + outerBoxH - 6) : bodyMaxY;
      const safeBtnY = Math.min(subBoxBottomLimit - rowH - 4, Math.max(curY + 56, subBoxBottomLimit - rowH - 4));
      const showBombResupplyRow = !isTitleSettings && (atomCnt === 0 || tsarCnt === 0);
      const resupplyH = showBombResupplyRow ? Math.max(20, Math.min(24, rowH - 1)) : 0;
      const resupplyY = safeBtnY - resupplyH - 4;
      const teleBottomY = showBombResupplyRow ? (resupplyY - 4) : (safeBtnY - 6);
      const teleBoxH = Math.max(24, (showFramedSection ? subBoxBottomLimit : teleBottomY) - teleStartY);
      if (teleBoxH >= 28) {
        ctx.save();
        ctx.fillStyle = 'rgba(7, 17, 36, 0.88)';
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.42)';
        ctx.lineWidth = 1.1;
        this._drawChamferRect(ctx, teleBoxX, teleStartY, teleBoxW, teleBoxH, 7);
        ctx.fill();
        ctx.stroke();

        // Centered header pill: CURRENT BUILD STATS
        if (!isLandscapeShort && teleBoxH >= 74) {
          const statsPillW = Math.min(teleBoxW - 24, 152);
          const statsPillH = 16;
          const statsPillX = rightPaneCx - statsPillW / 2;
          ctx.fillStyle = '#0c1c36';
          ctx.strokeStyle = 'rgba(67, 234, 255, 0.52)';
          ctx.lineWidth = 1;
          this._drawChamferRect(ctx, statsPillX, teleStartY - statsPillH / 2, statsPillW, statsPillH, 5);
          ctx.fill();
          ctx.stroke();
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = '#f8fafc';
          this._drawFittedText(ctx, 'CURRENT BUILD STATS', rightPaneCx, teleStartY + 0.5, statsPillW - 10, {
            weight: 900,
            maxSize: 8.6,
            fontType: 'display',
          });
          this.buttons.push({ id: 'pause_tab_audiovfx', x: statsPillX, y: teleStartY - statsPillH / 2, w: statsPillW, h: statsPillH });
        }
        ctx.restore();
        curY = teleStartY + (teleBoxH >= 74 && !isLandscapeShort ? 14 : 6);
      }
      const equipSplit = String(passives[eq] || passives.cyan).split('•');
      const equipName = (equipSplit[0] || eq.toUpperCase()).trim().toUpperCase();
      const equipTrait = (equipSplit[1] || 'Balanced').trim();
      if (curY + 14 < teleBottomY) {
        if (hoveredTip) {
          ctx.textAlign = 'center';
          ctx.fillStyle = UI_PALETTE.amber;
          this._drawFittedText(ctx, hoveredTip, rightPaneCx, curY + 6, teleBoxW - 16, {
            weight: 800,
            maxSize: panelW < 360 ? 9.2 : 10.2,
            fontType: 'body',
          });
        } else if (teleBoxW >= 250) {
          const leftLabel = `✓ EQUIPPED: ${equipName}`;
          const padIn = 10;
          const badgeW = Math.min(Math.floor(teleBoxW * 0.48), Math.max(88, equipTrait.length * 5.4 + 16));
          const leftMaxW = Math.max(60, teleBoxW - padIn * 2 - badgeW - 8);
          ctx.textAlign = 'left';
          ctx.fillStyle = '#e2e8f0';
          this._drawFittedText(ctx, leftLabel, teleBoxX + padIn, curY + 6, leftMaxW, {
            weight: 800,
            maxSize: 9.6,
            fontType: 'display',
          });
          const bxPill = Math.round(teleBoxX + teleBoxW - padIn - badgeW);
          ctx.save();
          ctx.fillStyle = 'rgba(20, 83, 98, 0.55)';
          ctx.strokeStyle = 'rgba(67, 234, 255, 0.45)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          this._drawRoundedRect(ctx, bxPill, curY - 1, badgeW, 14, 7);
          ctx.fill();
          ctx.stroke();
          ctx.textAlign = 'center';
          ctx.fillStyle = '#7df9ff';
          this._drawFittedText(ctx, equipTrait, bxPill + badgeW / 2, curY + 6.2, badgeW - 10, {
            weight: 700,
            maxSize: 8.2,
            fontType: 'body',
          });
          ctx.restore();
        } else {
          ctx.textAlign = 'center';
          ctx.fillStyle = UI_PALETTE.cyanBright;
          this._drawFittedText(ctx, `✓ ${equipName} • ${equipTrait}`, rightPaneCx, curY + 6, teleBoxW - 14, {
            weight: 800,
            maxSize: 9.0,
            fontType: 'body',
          });
        }
        curY += 17;
      }

      const synNames = [];
      if (game.activeSynergies?.has('TESLA_ESCORT')) synNames.push('⚡TESLA ESCORT');
      if (game.activeSynergies?.has('PHASE_WAKE')) synNames.push('🌀PHASE WAKE');
      if (game.activeSynergies?.has('MAGNETIC_HARVEST')) synNames.push('🧲MAG HARVEST');
      const bossPct = (game.player.bossKillPowerStacks || 0) * 2;
      const bossTag = bossPct > 0 ? ` (+${bossPct}% BOSS)` : '';

      const curW = game.waveManager?.wave || 1;
      const tsarTarget = game.player.getTsarChargeTarget?.(curW) || 100;
      const tsarKills = Math.max(0, Math.min(tsarTarget, game.tsarChargeKills || 0));
      const tsarMeter = tsarCnt > 0 ? `☢ TSAR: x${tsarCnt}` : `☢ TSAR: ${tsarKills}/${tsarTarget}`;
      if (curY + 10 < teleBottomY) {
        ctx.textAlign = 'center';
        ctx.fillStyle = UI_PALETTE.textSub;
        this._drawFittedText(
          ctx,
          `WEAPON: ${wMode}  •  ⚛ ATOM: ${atomCnt}  •  ${tsarMeter}`,
          rightPaneCx,
          curY + 4,
          teleBoxW - 16,
          { weight: 700, maxSize: panelW < 360 ? 8.2 : 9.0, fontType: 'mono' }
        );
        curY += 13;
      }

      if (curY + 10 < teleBottomY) {
        ctx.textAlign = 'center';
        ctx.fillStyle = synNames.length > 0 ? UI_PALETTE.emerald : UI_PALETTE.amber;
        const secLine = synNames.length > 0
          ? `PWR: ${pwrPct}%${bossTag}  •  SYNERGY: ${synNames.join(' ')}`
          : `PWR: ${pwrPct}%${bossTag}  •  PERKS: ${perksList}`;
        this._drawFittedText(ctx, secLine, rightPaneCx, curY + 4, teleBoxW - 16, {
          weight: 700,
          maxSize: panelW < 360 ? 8.2 : 9.0,
          fontType: 'mono',
        });
        curY += 13;
      }

      if (!isTitleSettings && curY + 11 < teleBottomY) {
        const shotsFired = game.shotsFiredThisRun || 0;
        const accPct = shotsFired > 0 ? Math.min(100, Math.round(((game.shotsHitThisRun || 0) / shotsFired) * 100)) : 100;
        const dashCnt = game.dashUsesThisRun || 0;
        const dmgTaken = Math.round(game.damageTakenThisRun || 0);
        ctx.textAlign = 'center';
        ctx.fillStyle = UI_PALETTE.cyan;
        this._drawFittedText(
          ctx,
          `RUN TELEMETRY: ACC ${accPct}%  •  DASHES: ${dashCnt}  •  DMG: ${dmgTaken}`,
          rightPaneCx,
          curY + 4,
          teleBoxW - 16,
          { weight: 700, maxSize: panelW < 360 ? 8.0 : 8.8, fontType: 'mono' }
        );
        curY += 13;
      }

      const lastDeath = !isTitleSettings ? Storage.getLastDeathInfo?.() : null;
      if (lastDeath?.tip && curY + 12 < teleBottomY) {
        ctx.save();
        ctx.fillStyle = 'rgba(251, 191, 36, 0.72)';
        ctx.fillRect(teleBoxX + 10, curY, teleBoxW - 20, 1.2);
        ctx.restore();
        ctx.textAlign = 'center';
        ctx.fillStyle = UI_PALETTE.amber;
        this._drawFittedText(ctx, `TACTICAL INTEL: ${lastDeath.tip}`, rightPaneCx, curY + 8, teleBoxW - 16, {
          weight: 600,
          maxSize: panelW < 360 ? 7.8 : 8.6,
          fontType: 'body',
        });
      }

      // Inline ATOM / TSAR Scrap Resupply buttons (only for empty bombs during active run)
      const gunBtnPad = showFramedSection ? 8 : 0;
      if (showBombResupplyRow && resupplyY > teleStartY + 12) {
        const showAtomBuy = atomCnt === 0;
        const showTsarBuy = tsarCnt === 0;
        const canBuyAtom = Boolean(game.canBuyAtom?.());
        const canBuyTsar = Boolean(game.canBuyTsar?.());
        const rBoxX = teleBoxX + gunBtnPad;
        const rBoxW = teleBoxW - gunBtnPad * 2;
        if (showAtomBuy && showTsarBuy) {
          const rGap = 6;
          const rEachW = Math.floor((rBoxW - rGap) / 2);
          this._drawButton(ctx, 'buy_atom', rBoxX, resupplyY, rEachW, resupplyH, canBuyAtom ? 'ATOM BUY 2000' : 'ATOM NEED 2000', canBuyAtom ? UI_PALETTE.amber : '#64748b', {
            variant: canBuyAtom ? 'gold' : 'off',
            fontSize: panelW < 360 ? 8.6 : 9.4,
            radius: 7,
          });
          this._drawButton(ctx, 'buy_tsar', rBoxX + rEachW + rGap, resupplyY, rBoxW - rEachW - rGap, resupplyH, canBuyTsar ? 'TSAR BUY 3000' : 'TSAR NEED 3000', canBuyTsar ? UI_PALETTE.amber : '#64748b', {
            variant: canBuyTsar ? 'gold' : 'off',
            fontSize: panelW < 360 ? 8.6 : 9.4,
            radius: 7,
          });
        } else if (showAtomBuy) {
          this._drawButton(ctx, 'buy_atom', rBoxX, resupplyY, rBoxW, resupplyH, canBuyAtom ? 'ATOM BUY 2000' : 'ATOM NEED 2000', canBuyAtom ? UI_PALETTE.amber : '#64748b', {
            variant: canBuyAtom ? 'gold' : 'off',
            fontSize: 9.6,
            radius: 7,
          });
        } else if (showTsarBuy) {
          this._drawButton(ctx, 'buy_tsar', rBoxX, resupplyY, rBoxW, resupplyH, canBuyTsar ? 'TSAR BUY 3000' : 'TSAR NEED 3000', canBuyTsar ? UI_PALETTE.amber : '#64748b', {
            variant: canBuyTsar ? 'gold' : 'off',
            fontSize: 9.6,
            radius: 7,
          });
        }
      }

      // Single crisp Primary Weapon Switcher inside Build Stats card
      this._drawButton(ctx, 'toggle_gun', teleBoxX + gunBtnPad, safeBtnY, teleBoxW - gunBtnPad * 2, rowH, gunText, '#4ade80', {
        variant: 'solid_green',
        fontSize: 10.2,
        radius: 8,
      });
    } else if (activeTab === 'controls') {
      const tiltOn = Boolean(game.input.tiltEnabled);
      const tiltText = tiltOn ? 'TILT: ON' : 'TILT: OFF';
      const sensText = `TILT SENS: ${game.input.tiltSensitivity.toFixed(1)}x`;
      const curHand = Storage.getHandedness?.() || 'normal';
      const handText = curHand === 'mirrored' ? 'HAND: LEFT (MIRRORED)' : 'HAND: RIGHT';
      const compactOn = Boolean(Storage.getCompactControls?.());
      const compactText = compactOn ? 'COMPACT: ON' : 'COMPACT: OFF';
      const hudModeVal = String(Storage.getHudMode?.() || (Storage.getCompactHud?.() ? 'compact' : 'auto')).toUpperCase();
      const compactHudOn = hudModeVal !== 'FULL';
      const compactHudText = `HUD: ${hudModeVal}`;
      const autoFireOn = Boolean(game.input.autoFire);
      const autoFireText = autoFireOn ? 'AUTO-FIRE: ON' : 'AUTO-FIRE: OFF';
      const btnSize = Storage.getTouchButtonSize?.() || 'M';
      const btnSizeText = `BTN SIZE: ${btnSize}`;
      const joySens = (Storage.getJoystickSensitivity?.() ?? 1.15).toFixed(2).replace(/0$/, '');
      const joySensText = `JOY SENS: ${joySens}x`;
      const joyDz = Storage.getJoystickDeadzone?.() ?? 5;
      const joyDzText = `DEADZONE: ${joyDz}PX`;
      const stickMode = Storage.getJoystickMode?.() || 'fixed';
      const stickText = `STICK: ${stickMode.toUpperCase()}`;
      const touchOp = Math.round((Storage.getTouchOpacity?.() ?? 1.0) * 100);
      const touchOpText = `CTRL OPACITY: ${touchOp}%`;
      const touchOff = Storage.getTouchOffset?.() || 'std';
      const touchOffText = `TOUCH POS: ${touchOff.toUpperCase()}`;
      const hapProfCtrl = Storage.getHapticProfile?.() || (Storage.getHapticsEnabled?.() !== false ? 'full' : 'off');
      const hapticsOn = hapProfCtrl !== 'off';
      const hapticsText = `HAPTICS: ${hapProfCtrl.toUpperCase()}`;
      const expHitboxOn = Boolean(Storage.getExpandedHitbox?.());
      const hitboxText = expHitboxOn ? 'HITBOX: WIDE' : 'HITBOX: STD';
      const dashMode = Storage.getDashInputMode?.() || 'tap';
      const dashModeLabel = dashMode === 'button_only' ? 'BTN ONLY' : dashMode.toUpperCase();
      const dashModeText = `DASH: ${dashModeLabel}`;
      const absHpOn = Boolean(Storage.getShowAbsoluteHp?.());
      const absHpText = absHpOn ? 'HP: % + EXACT' : 'HP: % ONLY';
      const oneThumbOn = Boolean(Storage.getOneThumbMode?.());
      const oneThumbText = oneThumbOn ? 'ONE-THUMB: ON' : 'ONE-THUMB: OFF';
      const aimMode = game.input.aimMode === 'classic' ? 'CLASSIC' : '360°';
      const aimText = `AIM: ${aimMode}${isTouchEnv ? '' : ' [C]'}`;
      const guideVisible = !Storage.getHideMoveGesture?.();
      const guideText = guideVisible ? 'LAUNCH GUIDE: ON' : 'LAUNCH GUIDE: OFF';

      const portraitFitMode = Storage.getPortraitFitMode?.() || 'optimized';
      const portraitFitText = `VIEW: ${portraitFitMode === 'optimized' ? 'PORTRAIT OPT' : 'WIDE ARENA'}`;
      const orientLock = Storage.getOrientationLock?.() || 'auto';
      const orientText = `SCREEN: ${orientLock.toUpperCase()}`;
      const twoFingerOn = Storage.getTwoFingerAtom?.() ?? true;
      const twoFingerText = `2-FINGER ATOM: ${twoFingerOn ? 'ON' : 'OFF'}`;
      const advOpen = Boolean(game.pauseAdvancedOpen);
      const spdRemCtrl = Math.max(0, game.tacticalSpeedBoostTimer || 0);
      const spdCdCtrl = Math.max(0, game.tacticalSpeedCooldown || 0);
      const spdLockedCtrl = game.gameMode === 'daily' || game.gameMode === 'boss_rush';
      const speedTextCtrl = spdLockedCtrl
        ? 'SPEED: LOCKED'
        : spdRemCtrl > 0
          ? `SPEED: 1.35X (${Math.ceil(spdRemCtrl)}s)`
          : spdCdCtrl > 0
            ? `SPEED: CD ${Math.ceil(spdCdCtrl)}s`
            : game._pendingSpeedBoostArm
              ? 'SPEED: ARMED'
              : 'SPEED: 1.0X';
      const quickCtrlItems = [
        ...(isTouchEnv
          ? [
            { id: 'open_touch_customizer', label: '🎮 TOUCH HUD', color: UI_PALETTE.amber, variant: 'gold' },
            { id: 'cycle_btn_size', label: btnSizeText, color: UI_PALETTE.cyan, variant: 'active' },
          ]
          : [{ id: 'open_touch_customizer', label: 'CUSTOMIZE STICK POS', color: UI_PALETTE.amber, variant: 'active' }]),
        { id: 'toggle_autofire', label: autoFireText, color: autoFireOn ? UI_PALETTE.emerald : '#64748b', variant: autoFireOn ? 'active' : 'off' },
        ...(!isTitleSettings
          ? [{ id: 'toggle_speed_boost', label: speedTextCtrl, color: spdLockedCtrl ? '#64748b' : (spdRemCtrl > 0 || game._pendingSpeedBoostArm) ? UI_PALETTE.emerald : UI_PALETTE.cyan, variant: spdLockedCtrl ? 'off' : (spdRemCtrl > 0 || game._pendingSpeedBoostArm) ? 'active' : 'secondary' }]
          : []),
        { id: 'toggle_aim_mode', label: aimText, color: UI_PALETTE.cyan, variant: 'active' },
        { id: 'toggle_hand', label: handText, color: curHand === 'mirrored' ? UI_PALETTE.cyan : '#94a3b8', variant: curHand === 'mirrored' ? 'active' : 'off' },
        { id: 'toggle_compact', label: compactText, color: compactOn ? UI_PALETTE.cyan : '#64748b', variant: compactOn ? 'active' : 'off' },
        ...(!isTouchEnv
          ? [{ id: 'cycle_btn_size', label: btnSizeText, color: UI_PALETTE.cyan, variant: 'active' }]
          : []),
        { id: 'cycle_joy_sens', label: joySensText, color: UI_PALETTE.cyan, variant: 'active' },
        { id: 'cycle_deadzone', label: joyDzText, color: UI_PALETTE.cyan, variant: 'active' },
        { id: 'toggle_stick_mode', label: stickText, color: UI_PALETTE.cyan, variant: 'active' },
        { id: 'cycle_touch_opacity', label: touchOpText, color: UI_PALETTE.cyan, variant: 'active' },
        { id: 'toggle_tilt', label: tiltText, color: tiltOn ? UI_PALETTE.cyan : '#64748b', variant: tiltOn ? 'active' : 'off' },
        ...(tiltOn
          ? [
            { id: 'cycle_sens', label: sensText, color: UI_PALETTE.cyan, variant: 'active' },
            { id: 'recalibrate_tilt', label: 'RECALIBRATE TILT', color: UI_PALETTE.cyan, variant: 'active' },
          ]
          : []),
        { id: 'toggle_move_guide', label: guideText, color: guideVisible ? UI_PALETTE.cyan : '#64748b', variant: guideVisible ? 'active' : 'off' },
        { id: 'reset_hud_controls', label: '↺ RESET CONTROLS', color: UI_PALETTE.amber, variant: 'secondary' },
      ];
      const advCtrlItems = [
        { id: 'toggle_one_thumb', label: oneThumbText, color: oneThumbOn ? UI_PALETTE.emerald : '#64748b', variant: oneThumbOn ? 'active' : 'off' },
        ...(isTouchEnv
          ? [{ id: 'toggle_portrait_fit', label: portraitFitText, color: portraitFitMode === 'optimized' ? UI_PALETTE.emerald : '#64748b', variant: portraitFitMode === 'optimized' ? 'active' : 'off' }]
          : []),
        { id: 'toggle_compact_hud', label: compactHudText, color: compactHudOn ? UI_PALETTE.cyan : '#64748b', variant: compactHudOn ? 'active' : 'off' },
        { id: 'toggle_expanded_hitbox', label: hitboxText, color: expHitboxOn ? UI_PALETTE.emerald : '#64748b', variant: expHitboxOn ? 'active' : 'off' },
        { id: 'toggle_dash_mode', label: dashModeText, color: dashMode !== 'tap' ? UI_PALETTE.cyan : '#64748b', variant: dashMode !== 'tap' ? 'active' : 'off' },
        { id: 'toggle_abs_hp', label: absHpText, color: absHpOn ? UI_PALETTE.emerald : '#64748b', variant: absHpOn ? 'active' : 'off' },
        { id: 'cycle_touch_offset', label: touchOffText, color: UI_PALETTE.cyan, variant: 'active' },
        { id: 'cycle_orientation_lock', label: orientText, color: orientLock !== 'auto' ? UI_PALETTE.cyan : '#64748b', variant: orientLock !== 'auto' ? 'active' : 'off' },
        ...(isTouchEnv
          ? [{ id: 'toggle_two_finger_atom', label: twoFingerText, color: twoFingerOn ? UI_PALETTE.emerald : '#64748b', variant: twoFingerOn ? 'active' : 'off' }]
          : []),
        { id: 'toggle_haptics', label: hapticsText, color: hapticsOn ? UI_PALETTE.emerald : '#64748b', variant: hapticsOn ? 'active' : 'off' },
        ...(!isTouchEnv || game.input?.keyboardSessionDetected
          ? [{ id: 'cycle_key_preset', label: `KEYS: ${(Storage.getKeyBindings?.()?.label || 'WASD + SHIFT')}`, color: UI_PALETTE.cyan, variant: 'active' }]
          : []),
        { id: 'replay_tutorial', label: 'REPLAY BRIEFING', color: UI_PALETTE.cyan, variant: 'active' },
      ];
      const ctrlItems = [
        ...quickCtrlItems,
        {
          id: 'toggle_pause_advanced',
          label: advOpen ? '▲ HIDE ADVANCED TUNING' : `▼ MORE CONTROLS (+${advCtrlItems.length})`,
          color: advOpen ? UI_PALETTE.amber : UI_PALETTE.cyan,
          variant: advOpen ? 'gold' : 'secondary',
        },
        ...(advOpen ? advCtrlItems : []),
      ];

      this._renderPauseButtonGrid(ctx, ctrlItems, contentX, curY, contentW, bodyAvail, {
        isLandscapeShort,
        rowGap: panelW <= 340 || panelH < 300 ? 4 : 6,
        minBtnH: panelW <= 340 ? 19 : 22,
        maxBtnH: isLandscapeShort ? 26 : 32,
        tightFont: true,
        scrollY: game.pauseScrollY || 0,
        game,
      });
    } else {
      // AUDIO / VFX Tab
      const curVfx = Storage.getVfxTier?.() || 'MED';
      const presetMap = { LOW: 'PERFORMANCE', MED: 'BALANCED', ULTRA: 'QUALITY' };
      const perfText = `GFX: ${presetMap[curVfx] || 'BALANCED'}`;
      const vfxActive = curVfx !== 'LOW';
      const adaptiveOn = Storage.getAdaptiveVfx?.() !== false;
      const adaptiveText = adaptiveOn ? 'ADAPTIVE VFX: ON' : 'ADAPTIVE VFX: OFF';
      const sfxOn = !game.sound.muted;
      const sfxText = sfxOn ? 'SFX: ON' : 'SFX: MUTED';
      const sfxPct = Math.round((game.sound.sfxVolume ?? 1.0) * 100);
      const sfxVolText = `SFX VOL: ${sfxPct}%`;
      const musicPct = Math.round((game.sound.musicVolume ?? 1.0) * 100);
      const musicText = `MUSIC: ${musicPct}%`;
      const shakeVal = Math.round((Storage.getScreenShake?.() ?? 1.0) * 100);
      const shakeText = `SHAKE: ${shakeVal}%`;
      const reducedMotion = Storage.getReducedMotion?.() || false;
      const motionText = reducedMotion ? 'REDUCED MOTION: ON' : 'REDUCED MOTION: OFF';
      const cleanUiOn = Storage.getCleanUi?.() || false;
      const cleanUiText = cleanUiOn ? 'CLEAN UI: ON' : 'CLEAN UI: OFF';
      const juiceLevel = String(Storage.getJuiceLevel?.() || 'minimal').toUpperCase();
      const juiceText = `JUICE: ${juiceLevel}`;
      const mapLabelsOn = Boolean(Storage.getShowMapLabels?.());
      const mapLabelsText = mapLabelsOn ? 'MAP LABELS: ON' : 'MAP LABELS: OFF';
      const batterySaver = Storage.getBatterySaver?.() || false;
      const fpsCapText = batterySaver ? 'FPS: 30 (SAVER)' : 'FPS: 60 (STD)';
      const hcShots = Storage.getHighContrastShots?.() || false;
      const hcText = hcShots ? 'HI-CONTRAST: ON' : 'HI-CONTRAST: OFF';
      const cbMode = Storage.getColorblindMode?.() || 'off';
      const cbShort = cbMode === 'deuteranopia' ? 'DEUTER' : cbMode === 'protanopia' ? 'PROT' : cbMode === 'tritanopia' ? 'TRIT' : 'OFF';
      const cbText = `VISION: ${cbShort}`;
      const hapProfVfx = Storage.getHapticProfile?.() || (Storage.getHapticsEnabled?.() ?? true ? 'full' : 'off');
      const hapticsOn = hapProfVfx !== 'off';
      const hapticsText = `HAPTICS: ${hapProfVfx.toUpperCase()}`;
      const largeTextOn = Boolean(Storage.getLargeText?.());
      const textScaleText = largeTextOn ? 'TEXT: LARGE' : 'TEXT: STD';
      const monoOn = Boolean(Storage.getMonoAudio?.());
      const monoText = monoOn ? 'AUDIO: MONO' : 'AUDIO: STEREO';
      const assist = Storage.getAssistPrefs?.() || { enemyProjSpeedMult: 1.0, damageTakenMult: 1.0, visualAudioCues: false };
      const assistProjText = `SHOT SPD: ${Math.round(assist.enemyProjSpeedMult * 100)}%`;
      const assistDmgText = `DMG TAKEN: ${Math.round(assist.damageTakenMult * 100)}%`;
      const cuePillsText = assist.visualAudioCues ? 'AUDIO CUES: ON' : 'AUDIO CUES: OFF';
      const autoPick = Storage.getAutoPickPerks?.() || false;
      const autoPickText = autoPick ? 'AUTO-DRAFT: ON' : 'AUTO-DRAFT: OFF';
      const showFps = Boolean(Storage.getShowFps?.());
      const hitFlashMode = Storage.getHitFlashMode?.() || 'full';
      const dmgNumMode = Storage.getDamageNumberMode?.() || 'full';
      const edgeWarnOn = Storage.getScreenEdgeWarnings?.() !== false;
      const hudScaleMode = Storage.getHudScale?.() || 'normal';
      const heartbeatOn = Storage.getHeartbeatAudioEnabled?.() !== false;
      const slowMoOn = Storage.getSlowMotionEnabled?.() !== false;
      const crtMode = Storage.getCrtMode?.() || 'off';
      const crtLabel = crtMode === 'cabinet' ? 'CRT: CABINET' : crtMode === 'scanlines' ? 'CRT: SCANLINES' : 'CRT: OFF';
      const showMenuAb = Boolean(Storage.getShowMenuAbilityPreview?.(isTouchEnv));

      const advOpen = Boolean(game.pauseAdvancedOpen);
      const quickAvItems = [
        ...(this.autoPerfReduced
          ? [{ id: 'restore_auto_perf', label: '↻ RESTORE FULL QUALITY', color: UI_PALETTE.amber, variant: 'gold' }]
          : []),
        { id: 'toggle_sfx', label: sfxText, color: sfxOn ? UI_PALETTE.cyan : '#64748b', variant: sfxOn ? 'active' : 'off' },
        { id: 'cycle_sfx_vol', label: sfxVolText, color: sfxPct > 0 ? UI_PALETTE.emerald : '#64748b', variant: 'active' },
        { id: 'cycle_music_vol', label: musicText, color: musicPct > 0 ? UI_PALETTE.cyan : '#64748b', variant: musicPct > 0 ? 'active' : 'off' },
        { id: 'toggle_mono_audio', label: monoText, color: monoOn ? UI_PALETTE.cyan : '#64748b', variant: monoOn ? 'active' : 'off' },
        { id: 'toggle_perf', label: perfText, color: vfxActive ? UI_PALETTE.cyan : '#64748b', variant: vfxActive ? 'active' : 'off' },
        { id: 'cycle_juice_level', label: juiceText, color: juiceLevel === 'OFF' ? '#64748b' : UI_PALETTE.amber, variant: juiceLevel === 'OFF' ? 'off' : 'active' },
        { id: 'toggle_clean_ui', label: cleanUiText, color: cleanUiOn ? UI_PALETTE.emerald : '#64748b', variant: cleanUiOn ? 'active' : 'off' },
        { id: 'cycle_dmg_numbers', label: `DMG NUM: ${dmgNumMode.toUpperCase()}`, color: dmgNumMode !== 'off' ? UI_PALETTE.cyan : '#64748b', variant: dmgNumMode !== 'off' ? 'active' : 'off' },
        { id: 'toggle_hit_flash', label: `HIT FLASH: ${hitFlashMode.toUpperCase()}`, color: hitFlashMode !== 'off' ? UI_PALETTE.cyan : '#64748b', variant: hitFlashMode !== 'off' ? 'active' : 'off' },
        { id: 'cycle_shake', label: shakeText, color: shakeVal > 0 ? UI_PALETTE.cyan : '#64748b', variant: shakeVal > 0 ? 'active' : 'off' },
        { id: 'toggle_crt_mode', label: crtLabel, color: crtMode !== 'off' ? UI_PALETTE.cyan : '#64748b', variant: crtMode !== 'off' ? 'active' : 'off' },
        { id: 'toggle_map_labels', label: mapLabelsText, color: mapLabelsOn ? UI_PALETTE.emerald : '#64748b', variant: mapLabelsOn ? 'active' : 'off' },
        { id: 'toggle_reduced_motion', label: motionText, color: reducedMotion ? UI_PALETTE.cyan : '#64748b', variant: reducedMotion ? 'active' : 'off' },
        { id: 'sound_test_cycle', label: `JUKEBOX: ${(game.sound?.constructor?.SOUND_TEST_TRACKS?.[game._soundTestIdx ?? 0] || 'TEST SFX')}`, color: UI_PALETTE.cyan, variant: 'active' },
        { id: 'open_patch_notes', label: "★ WHAT'S NEW", color: UI_PALETTE.cyan, variant: 'active' },
        { id: 'open_save_privacy', label: 'SAVE BACKUP & PRIVACY', color: UI_PALETTE.emerald, variant: 'active' },
        ...(game.isNativeApp || game.monetization?.isBillingSupported?.()
          ? [{ id: 'iap_restore', label: '↻ RESTORE PURCHASES', color: UI_PALETTE.amber, variant: 'active' }]
          : []),
        ...(game.isNativeApp
          ? [
            game.appUpdateAvailable
              ? { id: 'update_sog', label: `⬆ INSTALL UPDATE (v${game.appUpdateVersion || 'NEW'})`, color: UI_PALETTE.emerald, variant: 'active' }
              : { id: 'check_app_update', label: '⬆ CHECK APP UPDATES', color: UI_PALETTE.cyan, variant: 'active' },
          ]
          : []),
        ...(game.pwaInstallAvailable
          ? [{ id: 'install_pwa', label: '📲 INSTALL APP (PWA)', color: UI_PALETTE.cyan, variant: 'active' }]
          : []),
      ];
      const advAvItems = [
        { id: 'toggle_text_scale', label: textScaleText, color: largeTextOn ? UI_PALETTE.emerald : '#64748b', variant: largeTextOn ? 'active' : 'off' },
        { id: 'toggle_high_contrast', label: hcText, color: hcShots ? UI_PALETTE.emerald : '#64748b', variant: hcShots ? 'active' : 'off' },
        { id: 'toggle_battery_saver', label: fpsCapText, color: batterySaver ? UI_PALETTE.emerald : UI_PALETTE.cyan, variant: batterySaver ? 'active' : 'off' },
        { id: 'toggle_adaptive_vfx', label: adaptiveText, color: adaptiveOn ? UI_PALETTE.emerald : '#64748b', variant: adaptiveOn ? 'active' : 'off' },
        { id: 'toggle_edge_warnings', label: edgeWarnOn ? 'EDGE WARN: ON' : 'EDGE WARN: OFF', color: edgeWarnOn ? UI_PALETTE.emerald : '#64748b', variant: edgeWarnOn ? 'active' : 'off' },
        { id: 'cycle_hud_scale', label: `HUD SCALE: ${hudScaleMode.toUpperCase()}`, color: hudScaleMode !== 'normal' ? UI_PALETTE.cyan : '#94a3b8', variant: hudScaleMode !== 'normal' ? 'active' : 'off' },
        { id: 'toggle_heartbeat', label: heartbeatOn ? 'HEARTBEAT: ON' : 'HEARTBEAT: OFF', color: heartbeatOn ? UI_PALETTE.emerald : '#64748b', variant: heartbeatOn ? 'active' : 'off' },
        { id: 'toggle_slow_motion', label: slowMoOn ? 'SLOW-MO: ON' : 'SLOW-MO: OFF', color: slowMoOn ? UI_PALETTE.cyan : '#64748b', variant: slowMoOn ? 'active' : 'off' },
        { id: 'toggle_show_fps', label: showFps ? 'FPS HUD: ON' : 'FPS HUD: OFF', color: showFps ? UI_PALETTE.emerald : '#64748b', variant: showFps ? 'active' : 'off' },
        { id: 'toggle_menu_ability_preview', label: showMenuAb ? 'MENU ABILITIES: ON' : 'MENU ABILITIES: OFF', color: showMenuAb ? UI_PALETTE.cyan : '#64748b', variant: showMenuAb ? 'active' : 'off' },
        { id: 'cycle_colorblind', label: cbText, color: cbMode !== 'off' ? UI_PALETTE.cyan : '#64748b', variant: cbMode !== 'off' ? 'active' : 'off' },
        { id: 'cycle_assist_proj', label: assistProjText, color: assist.enemyProjSpeedMult < 0.99 ? UI_PALETTE.emerald : '#94a3b8', variant: assist.enemyProjSpeedMult < 0.99 ? 'active' : 'off' },
        { id: 'cycle_assist_dmg', label: assistDmgText, color: assist.damageTakenMult < 0.99 ? UI_PALETTE.emerald : '#94a3b8', variant: assist.damageTakenMult < 0.99 ? 'active' : 'off' },
        { id: 'toggle_visual_cues', label: cuePillsText, color: assist.visualAudioCues ? UI_PALETTE.cyan : '#64748b', variant: assist.visualAudioCues ? 'active' : 'off' },
        { id: 'toggle_autopick', label: autoPickText, color: autoPick ? UI_PALETTE.cyan : UI_PALETTE.amber, variant: 'active' },
        { id: 'reset_all_settings', label: '↺ RESET SETTINGS', color: UI_PALETTE.amber, variant: 'secondary' },
        { id: 'report_feedback', label: 'REPORT BUG / FEEDBACK', color: UI_PALETTE.amber, variant: 'off' },
      ];
      const avItems = [
        ...quickAvItems,
        {
          id: 'toggle_pause_advanced',
          label: advOpen ? '▲ HIDE ADVANCED & ASSIST' : `▼ ACCESSIBILITY & ASSIST (+${advAvItems.length})`,
          color: advOpen ? UI_PALETTE.amber : UI_PALETTE.cyan,
          variant: advOpen ? 'gold' : 'secondary',
        },
        ...(advOpen ? advAvItems : []),
      ];

      const rowGap = panelH < 300 ? 4 : 6;
      const teleH = bodyAvail > 152 ? 14 : 0;
      const { rows, btnH, rowGap: usedGap } = this._renderPauseButtonGrid(ctx, avItems, contentX, curY, contentW, bodyAvail - teleH, {
        isLandscapeShort,
        rowGap,
        minBtnH: 22,
        maxBtnH: isLandscapeShort ? 26 : 32,
        tightFont: false,
        scrollY: game.pauseScrollY || 0,
        game,
      });
      if (teleH > 0) {
        const gridBot = Math.min(curY + (bodyAvail - teleH), curY + rows * btnH + Math.max(0, rows - 1) * (usedGap ?? rowGap));
        const teleY = Math.min(bodyMaxY - 5, gridBot + 7);
        if (teleY >= gridBot + 3 && teleY <= bodyMaxY - 4) {
          const isOfflineNow = typeof navigator !== 'undefined' && navigator.onLine === false;
          const isStandalonePwa = Boolean(
            typeof window !== 'undefined' &&
            ((window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator?.standalone)
          );
          const statusStr = `${isOfflineNow ? 'OFFLINE' : 'ONLINE'} · ${isStandalonePwa ? 'PWA INSTALLED' : 'WEB'}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = UI_PALETTE.textMuted;
          const gf = this.graphics?.featureFlags;
          const gfxTag = gf && (!gf.volumetricLight || !gf.planarReflections || !gf.motionBlur)
            ? 'VOL/REFL/BLUR: AUTO-OFF'
            : 'VOL/REFL/BLUR: ON';
          this._drawFittedText(
            ctx,
            isTitleSettings
              ? `TELEMETRY: ${this.lastFps ?? 60} FPS • VFX ${curVfx} • ${gfxTag} • ${statusStr}`
              : `TELEMETRY: ${this.lastFps ?? 60} FPS (PAUSED) • VFX ${curVfx} • ${gfxTag}`,
            rightPaneCx,
            teleY,
            Math.max(120, contentW - 12),
            { weight: 600, maxSize: 9.2, minSize: 6.2, fontType: 'mono' }
          );
        }
      }
    }
    } // end full vs simplified Pause

    // Bottom Action Footer anchored cleanly inside panel
    const footerBtnX = useSplitPane ? (panelX + 14) : contentX;
    const footerBtnW = useSplitPane ? (panelW - 28) : contentW;
    const footerCenterX = footerBtnX + footerBtnW * 0.5;
    if (isTitleSettings) {
      this._drawButton(ctx, 'close_settings', footerBtnX, footerY, footerBtnW, footerResH, 'BACK TO MAIN MENU', UI_PALETTE.cyan, {
        variant: 'solid_cyan',
        radius: 9,
        chevrons: true,
      });
    } else {
      const confirmAbandon = (game._abandonConfirmUntil || 0) > Date.now();
      const confirmRestart = (game._restartConfirmUntil || 0) > Date.now();
      const hasProg = typeof game.hasActiveRunProgress === 'function'
        ? game.hasActiveRunProgress()
        : ((game.score || 0) > 0 || (game.enemiesKilledThisRun || 0) > 0 || (game.waveManager?.wave || 1) > 1);
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (confirmAbandon || confirmRestart) {
        ctx.fillStyle = (confirmRestart || hasProg) ? '#fbbf24' : '#7dd3fc';
        this._drawFittedText(
          ctx,
          confirmRestart
            ? 'Restart run? Current progress will be lost.'
            : (hasProg ? 'Exit run? Progress will be lost.' : 'Return to Main Menu? Loadout changes will be kept.'),
          footerCenterX,
          footerY - 6,
          footerBtnW - 8,
          { weight: 800, maxSize: 9.2, fontType: 'display' }
        );
      } else if (activeTab === 'controls') {
        ctx.fillStyle = UI_PALETTE.textMuted;
        const hintLine = (!isTouchEnv && this.width >= 640) || game.input?.keyboardSessionDetected
          ? 'WASD: Move • Shift: Dash • Space: Atom • T: Tsar • Q/E: Gun • ?: Help'
          : '2× Tap: Dash • Tap Bottom Bar: Switch Weapon • Tap ATOM: Boss Bomb';
        this._drawFittedText(ctx, hintLine, footerCenterX, footerY - 6, footerBtnW - 8, {
          weight: 600,
          maxSize: panelW < 380 ? 7.6 : 8.4,
          minSize: 6.2,
          fontType: 'mono',
        });
      }
      ctx.restore();

      let curFootY = footerY;
      if (showQuickTogglesRow) {
        const qtGap = 7;
        const qtW = Math.floor((footerBtnW - qtGap * 2) / 3);
        const qtAfOn = Boolean(game.input.autoFire);
        const spdRemFt = Math.max(0, game.tacticalSpeedBoostTimer || 0);
        const spdCdFt = Math.max(0, game.tacticalSpeedCooldown || 0);
        const spdLblFt = spdRemFt > 0
          ? `SPEED: 1.35X`
          : spdCdFt > 0
            ? `SPEED: ${Math.ceil(spdCdFt)}s`
            : game._pendingSpeedBoostArm
              ? 'SPEED: ARMED'
              : 'SPEED: 1.0X';
        const hudModeFt = String(Storage.getHudMode?.() || (Storage.getCompactHud?.() ? 'compact' : 'auto')).toUpperCase();
        const hudLblFt = hudModeFt === 'SIMPLE' ? 'HUD: SIMP' : hudModeFt === 'COMPACT' ? 'HUD: CMP' : 'HUD: ON';
        this._drawButton(ctx, 'toggle_autofire', footerBtnX, curFootY, qtW, quickTogH, qtAfOn ? 'AUTO: ON' : 'AUTO: OFF', qtAfOn ? UI_PALETTE.emerald : '#64748b', {
          variant: qtAfOn ? 'active' : 'off',
          fontSize: 9.8,
          radius: 8,
          hitPad: 10,
        });
        this._drawButton(ctx, 'toggle_speed_boost', footerBtnX + qtW + qtGap, curFootY, qtW, quickTogH, spdLblFt, (spdRemFt > 0 || game._pendingSpeedBoostArm) ? UI_PALETTE.emerald : UI_PALETTE.cyan, {
          variant: (spdRemFt > 0 || game._pendingSpeedBoostArm) ? 'active' : 'secondary',
          fontSize: 9.8,
          radius: 8,
          hitPad: 10,
        });
        this._drawButton(ctx, 'toggle_compact_hud', footerBtnX + (qtW + qtGap) * 2, curFootY, footerBtnW - (qtW + qtGap) * 2, quickTogH, hudLblFt, hudModeFt !== 'COMPACT' ? UI_PALETTE.emerald : UI_PALETTE.cyan, {
          variant: hudModeFt !== 'COMPACT' ? 'active' : 'secondary',
          fontSize: 9.8,
          radius: 8,
          hitPad: 10,
        });
        curFootY += quickTogH + quickTogGap;
      }

      const resumeLabel = 'RESUME MISSION';
      this._drawButton(ctx, 'resume', footerBtnX, curFootY, footerBtnW, footerResH, resumeLabel, UI_PALETTE.cyanBright, {
        variant: 'solid_cyan',
        fontSize: footerResH <= 32 ? 13.8 : 16.0,
        radius: 9,
        hitPad: 14,
        chevrons: true,
      });

      // Exact 4-button Bottom Footer Row matching mockup: HOW TO PLAY | RESTART | SETTINGS | MAIN MENU
      const quadGap = 6;
      const quadW = Math.floor((footerBtnW - quadGap * 3) / 4);
      const quadY = curFootY + footerResH + 6;
      const smallBtnFs = panelW < 380 ? 8.2 : 8.8;
      const howToFooterLbl = quadW < 88 ? '? GUIDE' : '? HOW TO PLAY';
      this._drawButton(ctx, 'open_howto', footerBtnX, quadY, quadW, footerTriH, howToFooterLbl, '#94a3b8', {
        variant: 'secondary', fontSize: smallBtnFs, radius: 8, hitPad: 14,
      });
      this._drawButton(
        ctx,
        'restart',
        footerBtnX + quadW + quadGap,
        quadY,
        quadW,
        footerTriH,
        confirmRestart ? 'CONFIRM RESTART' : '↻ RESTART',
        confirmRestart ? '#ff385c' : UI_PALETTE.amber,
        { variant: confirmRestart ? 'solid_red' : 'gold', fontSize: smallBtnFs, radius: 8, hitPad: 14 }
      );
      const settingsToggleId = activeTab === 'loadout' ? 'pause_tab_controls' : 'pause_tab_loadout';
      const settingsToggleLbl = activeTab === 'loadout' ? '⚙ SETTINGS' : '◀ LOADOUT';
      this._drawButton(
        ctx,
        settingsToggleId,
        footerBtnX + (quadW + quadGap) * 2,
        quadY,
        quadW,
        footerTriH,
        settingsToggleLbl,
        activeTab === 'loadout' ? '#38bdf8' : UI_PALETTE.cyanBright,
        { variant: activeTab === 'loadout' ? 'secondary' : 'active', fontSize: smallBtnFs, radius: 8, hitPad: 14 }
      );
      this._drawButton(
        ctx,
        'title',
        footerBtnX + (quadW + quadGap) * 3,
        quadY,
        footerBtnW - (quadW + quadGap) * 3,
        footerTriH,
        confirmAbandon ? 'CONFIRM' : '⌂ MAIN MENU',
        confirmAbandon ? (hasProg ? '#ff385c' : UI_PALETTE.cyanBright) : '#94a3b8',
        { variant: confirmAbandon ? (hasProg ? 'solid_red' : 'active') : 'secondary', fontSize: smallBtnFs, radius: 8, hitPad: 14 }
      );

      // 1-step ATOM / TSAR Resupply Confirmation Modal (prevents accidental clicks & clears underlying pause hits)
      if (game._pendingBombBuy === 'atom' || game._pendingBombBuy === 'tsar') {
        const isTsarBuy = game._pendingBombBuy === 'tsar';
        const costBuy = isTsarBuy ? 3000 : 2000;
        const curScrap = Math.max(0, Math.round(Storage.getScrap?.() || 0));
        this.buttons = [];
        ctx.save();
        ctx.fillStyle = 'rgba(2, 6, 16, 0.78)';
        ctx.fillRect(0, 0, this.width, this.height);
        const dlgW = Math.min(340, this.width - 28);
        const dlgH = 152;
        const dlgX = Math.round((this.width - dlgW) / 2);
        const dlgY = Math.round((this.height - dlgH) / 2);
        ctx.fillStyle = 'rgba(6, 14, 30, 0.96)';
        ctx.strokeStyle = isTsarBuy ? '#ff5c38' : UI_PALETTE.amber;
        ctx.lineWidth = 1.8;
        ctx.shadowColor = isTsarBuy ? 'rgba(255, 92, 56, 0.45)' : 'rgba(251, 191, 36, 0.45)';
        ctx.shadowBlur = 18;
        this._drawChamferRect(ctx, dlgX, dlgY, dlgW, dlgH, 12);
        ctx.fill();
        ctx.stroke();
        ctx.shadowBlur = 0;

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = isTsarBuy ? '#fca5a5' : UI_PALETTE.amber;
        this._drawFittedText(ctx, isTsarBuy ? 'RESUPPLY TSAR' : 'RESUPPLY ATOM', this.width / 2, dlgY + 26, dlgW - 28, {
          weight: 900,
          maxSize: 15.5,
          fontType: 'display',
        });
        ctx.fillStyle = UI_PALETTE.textMain;
        this._drawFittedText(
          ctx,
          isTsarBuy ? `Spend ${costBuy} scrap for 1 TSAR Bomba?` : `Spend ${costBuy} scrap for 1 ATOM charge?`,
          this.width / 2,
          dlgY + 56,
          dlgW - 28,
          { weight: 700, maxSize: 12.2, fontType: 'body' }
        );
        ctx.fillStyle = UI_PALETTE.textSub;
        this._drawFittedText(ctx, `You have: ${curScrap.toLocaleString()} scrap`, this.width / 2, dlgY + 78, dlgW - 28, {
          weight: 700,
          maxSize: 11.0,
          fontType: 'mono',
        });

        const dBtnGap = 10;
        const dBtnW = Math.floor((dlgW - 32 - dBtnGap) / 2);
        const dBtnY = dlgY + dlgH - 46;
        this._drawButton(ctx, 'cancel_buy_bomb', dlgX + 16, dBtnY, dBtnW, 34, 'CANCEL', '#94a3b8', {
          variant: 'secondary',
          fontSize: 11.5,
          radius: 8,
        });
        this._drawButton(ctx, 'confirm_buy_bomb', dlgX + 16 + dBtnW + dBtnGap, dBtnY, dBtnW, 34, 'CONFIRM', '#4ade80', {
          variant: 'solid_green',
          fontSize: 11.5,
          radius: 8,
        });
        ctx.restore();
      }
    }

    if (game.titleAbilityInfo && !game.titleModeSelectOpen && !game.titleQuickLoadoutOpen) {
      this.buttons = [];
      ctx.fillStyle = 'rgba(4, 7, 16, 0.78)';
      ctx.fillRect(0, 0, this.width, this.height);
      const abDefs = {
        atom: {
          title: '⚛ ATOM WARHEAD',
          sub: 'SURVIVAL DOME & BULLET SWEEPER',
          col: '#a855f7',
          key: this._isTouchPlatform() ? 'BOTTOM-RIGHT ATOM BUTTON' : 'SPACE / E KEY',
          stats: '1 CHARGE W1-4  •  1.8s INVULN DOME  •  COUNTERS DOOMSDAY BOMB',
          tip: 'Detonates an electromagnetic pulse that erases nearby enemy bullets and protects your hull during boss super-attacks.',
        },
        tsar: {
          title: '☢ TSAR BOMBA',
          sub: 'KILL-CHARGED SUPERWEAPON',
          col: '#ff5c38',
          key: this._isTouchPlatform() ? 'TSAR BUTTON (WHEN CHARGED)' : 'T KEY',
          stats: 'CHARGED BY ENEMY KILLS  •  BREAKS BOSS ARMOR & SHIELDS',
          tip: 'Launches an orbital thermonuclear strike across the sector, shattering heavy elites and exposing boss cores.',
        },
        dash: {
          title: '💨 PHASE DASH',
          sub: 'EVASIVE WARP & BULLET CANCEL',
          col: '#38f2ff',
          key: this._isTouchPlatform() ? 'DOUBLE-TAP OR DASH BUTTON' : 'SHIFT / RIGHT-CLICK',
          stats: '2 CHARGES  •  BRIEF INVULNERABILITY  •  GRAZE BULLETS FOR SCORE',
          tip: 'Phase through dense bullet curtains without taking hull damage. Leaving wake upgrades boosts shockwave damage.',
        },
      };
      const info = abDefs[game.titleAbilityInfo] || abDefs.atom;
      const aW = Math.min(390, this.width - 24);
      const aH = Math.min(220, this.height - 28);
      const aX = Math.floor((this.width - aW) * 0.5);
      const aY = Math.floor((this.height - aH) * 0.5);
      this._drawGlassPanel(ctx, aX, aY, aW, aH, info.col);
      this._drawFleetDockHeader(ctx, aX, aY, aW, 42, {
        title: info.title,
        subBadge: `◆ ${info.sub}`,
        rightText: 'ABILITY INFO',
        rightAccent: info.col,
        accent: info.col,
      });
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fde68a';
      this._drawFittedText(ctx, `TRIGGER: ${info.key}`, aX + aW * 0.5, aY + 64, aW - 28, { weight: 800, maxSize: 10.2, fontType: 'mono' });
      ctx.fillStyle = '#67e8f9';
      this._drawFittedText(ctx, info.stats, aX + aW * 0.5, aY + 88, aW - 28, { weight: 700, maxSize: 8.6, fontType: 'mono' });
      ctx.fillStyle = '#cbd5e1';
      this._drawFittedText(ctx, info.tip, aX + aW * 0.5, aY + 124, aW - 32, { weight: 600, maxSize: 9.2, fontType: 'body' });
      ctx.restore();
      this._drawButton(ctx, 'close_ability_info', aX + 18, aY + aH - 44, aW - 36, 32, '✓ GOT IT', info.col, {
        variant: 'solid_cyan',
        fontSize: 11,
        radius: 9,
        hitPad: 14,
      });
    }

    if (game.titlePatchNotesOpen) {
      this._renderPatchNotesModal(ctx, game);
    }

    if (game.appUpdateModalOpen && game.appUpdateAvailable) {
      this._renderAppUpdateModal(ctx, game);
    }

    ctx.restore();
  }

  _renderPauseButtonGrid(
    ctx,
    items,
    contentX,
    curY,
    contentW,
    availH,
    { isLandscapeShort = false, rowGap = 5, minBtnH = 26, maxBtnH = 32, tightFont = false, scrollY = 0, game = null } = {}
  ) {
    let cols = isLandscapeShort && contentW >= 440 && items.length > 14
      ? 4
      : isLandscapeShort && contentW >= 380 && items.length > 8
        ? 3
        : 2;
    let rows = Math.ceil(items.length / cols);
    let effRowGap = rowGap;
    let fitH = Math.floor((availH - effRowGap * (rows - 1)) / Math.max(1, rows));
    if (cols === 2 && fitH < minBtnH && contentW >= 250 && items.length >= 16) {
      cols = 3;
      rows = Math.ceil(items.length / cols);
      effRowGap = Math.min(rowGap, 4);
      fitH = Math.floor((availH - effRowGap * (rows - 1)) / Math.max(1, rows));
    }
    const btnH = Math.min(maxBtnH, Math.max(minBtnH, fitH));
    const totalContentH = rows * btnH + Math.max(0, rows - 1) * effRowGap;
    const maxScroll = Math.max(0, totalContentH - availH);
    const clampedScroll = Math.max(0, Math.min(maxScroll, scrollY || 0));
    if (game) game.pauseScrollY = clampedScroll;
    this._pauseScrollBounds = {
      x: contentX,
      y: curY,
      w: contentW,
      h: availH,
      maxScroll,
    };

    const gridW = maxScroll > 0 ? contentW - 8 : contentW;
    const colGap = cols >= 3 ? 4 : 6;
    const colW = Math.floor((gridW - colGap * (cols - 1)) / cols);

    ctx.save();
    ctx.beginPath();
    ctx.rect(contentX - 2, curY - 1, contentW + 4, availH + 2);
    ctx.clip();

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const col = i % cols;
      const row = Math.floor(i / cols);
      const remOnRow = row === rows - 1 ? items.length - row * cols : cols;
      const isFullLast = remOnRow === 1;
      const bx = isFullLast ? contentX : contentX + col * (colW + colGap);
      const bw = isFullLast ? gridW : colW;
      const by = curY + row * (btnH + effRowGap) - clampedScroll;
      if (by + btnH < curY - 2 || by > curY + availH + 2) continue;
      const skipHit = by < curY - 1 || by + btnH > curY + availH + 1;
      const hasSwitchPill = btnH >= 18 && bw >= 110 && (it.label.endsWith(': ON') || it.label.endsWith(': OFF'));
      this._drawButton(ctx, it.id, bx, by, bw, btnH, it.label, it.color, {
        variant: it.variant,
        fontSize: (tightFont || cols >= 3) && btnH <= 24 ? 9.8 : (btnH >= 28 ? 11.2 : 10.4),
        radius: 8,
        skipHit,
        ...(hasSwitchPill ? { labelMaxW: Math.max(40, bw - 34), textOffsetX: -11 } : {}),
      });
      // Visual pill toggle thumb for Settings ON/OFF controls
      if (hasSwitchPill) {
        const isOn = it.label.endsWith(': ON');
        const swW = 20;
        const swH = 10;
        const swX = bx + bw - swW - 6;
        const swY = by + (btnH - swH) / 2;
        ctx.save();
        ctx.fillStyle = isOn ? 'rgba(6, 78, 59, 0.92)' : 'rgba(15, 23, 42, 0.9)';
        ctx.strokeStyle = isOn ? '#34d399' : '#64748b';
        ctx.lineWidth = 1;
        ctx.beginPath();
        this._drawRoundedRect(ctx, swX, swY, swW, swH, 999);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = isOn ? '#4adeb5' : '#94a3b8';
        ctx.beginPath();
        ctx.arc(isOn ? swX + swW - 5 : swX + 5, swY + swH / 2, 3.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.restore();

    if (maxScroll > 0) {
      const trackX = contentX + contentW - 4;
      const trackY = curY + 2;
      const trackH = Math.max(24, availH - 4);
      const thumbH = Math.max(20, Math.round((availH / totalContentH) * trackH));
      const thumbY = trackY + Math.round((clampedScroll / maxScroll) * (trackH - thumbH));
      ctx.save();
      ctx.fillStyle = 'rgba(148, 163, 184, 0.18)';
      ctx.beginPath();
      this._drawRoundedRect(ctx, trackX, trackY, 3, trackH, 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(56, 242, 255, 0.85)';
      ctx.beginPath();
      this._drawRoundedRect(ctx, trackX, thumbY, 3, thumbH, 2);
      ctx.fill();
      ctx.restore();
    }
    return { rows, btnH, rowGap: effRowGap, maxScroll };
  }

  _renderGameOverOverlay(ctx, game) {
    if ((game.deathSeqTimer || 0) > 0) {
      const ratio = Math.min(1, game.deathSeqTimer / (game.deathSeqMax || 1.2));
      ctx.save();
      ctx.strokeStyle = `rgba(255, 56, 92, ${0.25 + 0.45 * ratio})`;
      ctx.lineWidth = 4 + ratio * 4;
      ctx.strokeRect(2, 2, this.width - 4, this.height - 4);
      // 0.6s Full-Screen Arcade Rank Letter Flash before Mission Report (Section 4)
      if (game.deathSeqTimer <= 0.65) {
        const flashRank = game.getRunPerformanceRank?.() || { grade: 'C', color: '#ffbe4d', label: 'CADET' };
        const rfProg = Math.min(1, (0.65 - game.deathSeqTimer) / 0.25);
        const rfScale = 0.85 + 0.25 * Math.sin(rfProg * Math.PI * 0.5);
        ctx.save();
        ctx.translate(this.width / 2, this.height * 0.44);
        ctx.scale(rfScale, rfScale);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        this._applyGlow(ctx, flashRank.color, 26);
        ctx.fillStyle = flashRank.color;
        ctx.font = `900 ${Math.min(118, Math.floor(this.width * 0.24))}px ${UI_FONTS.display}`;
        ctx.fillText(flashRank.grade, 0, 0);
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#e2e8f0';
        ctx.font = `800 12px ${UI_FONTS.mono}`;
        ctx.fillText(`RANK ${flashRank.grade} // ${flashRank.label}`, 0, 62);
        ctx.restore();
      }
      const retryWave = Math.max(1, game.waveManager?.wave || game.campaignLevel || 1);
      const retryCost = game.getInstantRetryCost?.(retryWave) || 1000;
      const canAffordRetry = (Storage.getScrap?.() || 0) >= retryCost;
      const skipW = Math.min(246, this.width - 28);
      const skipH = 32;
      const skipX = (this.width - skipW) / 2;
      const skipY = Math.max(40, this.height - 64);
      this._drawButton(
        ctx,
        'instant_retry',
        skipX,
        skipY,
        skipW,
        skipH,
        `⚡ INSTANT RETRY · ${retryCost.toLocaleString()} ⬡`,
        canAffordRetry ? UI_PALETTE.cyan : '#fb7185',
        { variant: canAffordRetry ? 'active' : 'secondary', fontSize: 10.0, radius: 9 }
      );
      ctx.restore();
      return;
    }

    const cx = this.width / 2;
    const cy = this.height / 2;
    ctx.save();
    ctx.fillStyle = 'rgba(5, 6, 15, 0.78)';
    ctx.fillRect(0, 0, this.width, this.height);
    if (typeof ctx.createRadialGradient === 'function') {
      const goVig = ctx.createRadialGradient(
        cx, cy, Math.min(this.width, this.height) * 0.18,
        cx, cy, Math.max(this.width, this.height) * 0.72
      );
      goVig.addColorStop(0, 'rgba(0, 0, 0, 0)');
      goVig.addColorStop(1, 'rgba(159, 18, 57, 0.38)');
      ctx.fillStyle = goVig;
      ctx.fillRect(0, 0, this.width, this.height);
    }

    const isNarrow = this.width < 440;
    const isShort = this.height < 520;
    const panelW = Math.min(468, this.width - 24);
    const panelH = Math.min(isShort ? 330 : (this.width < 540 && this.height >= 720 ? 556 : 478), this.height - 24);
    const panelX = cx - panelW / 2;
    const topY = cy - panelH / 2;

    // Outer Sci-Fi Cyan-Steel Hull Frame + Tactical Shoulder Hatch Ticks + Glowing Nodes
    this._drawGlassPanel(ctx, panelX, topY, panelW, panelH, '#38bdf8');
    ctx.save();
    ctx.strokeStyle = 'rgba(56, 242, 255, 0.42)';
    ctx.lineWidth = 1.15;
    this._drawChamferRect(ctx, panelX + 5, topY + 5, panelW - 10, panelH - 10, 11);
    ctx.stroke();
    this._drawCornerBrackets(ctx, panelX + 8, topY + 8, panelW - 16, panelH - 16, 10, '#38f2ff', 1.45);
    // Subtle shoulder hatch ticks on top armor rails
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.34)';
    ctx.lineWidth = 1.25;
    for (let t = 0; t < 5; t++) {
      const lx = panelX + 26 + t * 6;
      const rxTick = panelX + panelW - 26 - t * 6;
      ctx.beginPath();
      ctx.moveTo(lx, topY + 8);
      ctx.lineTo(lx - 4, topY + 13);
      ctx.moveTo(rxTick, topY + 8);
      ctx.lineTo(rxTick + 4, topY + 13);
      ctx.stroke();
    }
    // Glowing cyan bottom armor rail nodes
    ctx.fillStyle = '#38f2ff';
    for (const dotX of [panelX + 18, panelX + panelW - 18]) {
      ctx.beginPath();
      ctx.arc(dotX, topY + panelH - 7, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (!isShort) {
      // Multi-blade Crimson & Silver Winged Crest above SIGNAL LOST header
      ctx.save();
      for (const side of [-1, 1]) {
        for (let wIdx = 0; wIdx < 3; wIdx++) {
          const yOff = (wIdx - 1) * 4.2;
          ctx.fillStyle = wIdx === 0 ? 'rgba(226, 232, 240, 0.72)' : 'rgba(239, 68, 68, 0.42)';
          ctx.strokeStyle = wIdx === 0 ? '#e2e8f0' : '#ff7893';
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          ctx.moveTo(cx + side * 14, topY + 17 + yOff);
          ctx.lineTo(cx + side * (62 - wIdx * 10), topY + 11 + yOff * 0.8);
          ctx.lineTo(cx + side * (50 - wIdx * 9), topY + 19 + yOff * 0.8);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      }
      ctx.fillStyle = '#ff385c';
      ctx.beginPath();
      ctx.arc(cx, topY + 18, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#090d1a';
      ctx.fillRect(cx - 3.2, topY + 16.5, 2.2, 2.2);
      ctx.fillRect(cx + 1.0, topY + 16.5, 2.2, 2.2);
      ctx.restore();
    }

    // 0. Hexagonal Chamfered MISSION REPORT Metallic Badge on top frame seam
    ctx.save();
    const reportTag = game.isPracticeMode ? 'PRACTICE REPORT' : 'MISSION REPORT';
    const repW = isShort ? 116 : 138;
    const repH = isShort ? 17 : 20;
    ctx.fillStyle = '#0e2240';
    ctx.strokeStyle = game.isPracticeMode ? '#38f2ff' : '#7dd3fc';
    ctx.lineWidth = 1.3;
    this._drawChamferRect(ctx, cx - repW / 2, topY - repH / 2 + 1, repW, repH, 7);
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${isShort ? 8.2 : 9.2}px ${UI_FONTS.mono}`;
    ctx.fillStyle = '#e0f2fe';
    ctx.fillText(reportTag, cx, topY + 1.5);
    ctx.restore();

    // 1. >> SIGNAL LOST << Header with triple cyber-chevrons & layered crimson glow
    const titleSize = isNarrow ? 25 : 32;
    const titleY = topY + (isShort ? 24 : 38);
    ctx.save();
    ctx.fillStyle = '#ff5277';
    this._applyGlow(ctx, 'rgba(255, 45, 85, 0.62)', 16);
    this._drawFittedText(ctx, 'SIGNAL LOST', cx, titleY, panelW - 84, {
      weight: 900,
      maxSize: titleSize,
      fontType: 'display',
      tracking: '2.0px',
      textShadow: 'rgba(2, 6, 18, 0.85)',
    });
    ctx.shadowBlur = 0;
    if (!isShort) {
      const chevOff = Math.min(panelW * 0.36, isNarrow ? 114 : 134);
      ctx.strokeStyle = 'rgba(255, 68, 108, 0.82)';
      ctx.lineWidth = 2.0;
      for (let c = 0; c < 3; c++) {
        const dxL = cx - chevOff - c * 7;
        const dxR = cx + chevOff + c * 7;
        ctx.globalAlpha = 0.9 - c * 0.24;
        ctx.beginPath();
        ctx.moveTo(dxL - 5, titleY - 7);
        ctx.lineTo(dxL + 1, titleY);
        ctx.lineTo(dxL - 5, titleY + 7);
        ctx.moveTo(dxR + 5, titleY - 7);
        ctx.lineTo(dxR - 1, titleY);
        ctx.lineTo(dxR + 5, titleY + 7);
        ctx.stroke();
      }
    }
    ctx.restore();

    // 2. Terminated by summary + icon + 1-sentence tactical tip
    const deathTipInfo = game.getDeathTacticalTip?.(game.terminatedBy) || { icon: '🛸', tip: '' };
    let curY = topY + (isShort ? 43 : 60);
    ctx.fillStyle = '#fda4af';
    this._drawFittedText(ctx, `${deathTipInfo.icon} TERMINATED BY: ${game.terminatedBy || 'HOSTILE COMBAT'}`, cx, curY, panelW - 26, {
      weight: 700,
      maxSize: 10.6,
      fontType: 'display',
    });
    if (!isShort && deathTipInfo.tip) {
      curY += 15;
      ctx.fillStyle = '#7df9ff';
      this._drawFittedText(ctx, deathTipInfo.tip, cx, curY, panelW - 30, {
        weight: 600,
        maxSize: 9.0,
        fontType: 'body',
      });
    }

    // 3. Chamfered FINAL SCORE Telemetry Module + Heraldic Rank Shield + NEW PERSONAL BEST Ribbon
    const topRecord = game.highScores?.[0]?.score || 0;
    const bestScore = Math.max(game.score || 0, topRecord);
    const isNewBest = game.score > 0 && game.score >= bestScore;
    curY += isShort ? 16 : 18;
    if (isNewBest && !isShort) {
      ctx.save();
      ctx.fillStyle = 'rgba(16, 185, 129, 0.24)';
      ctx.strokeStyle = '#ffd700';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      this._drawRoundedRect(ctx, cx - 96, curY - 9, 192, 16, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = UI_PALETTE.emerald;
      ctx.font = `900 9.0px ${UI_FONTS.display}`;
      ctx.fillText('★ NEW GALACTIC RECORD! ★', cx, curY - 0.5);
      ctx.restore();
      curY += 16;
    }

    const scoreBoxW = panelW - 28;
    const scoreBoxX = cx - scoreBoxW / 2;
    const scoreBoxY = curY - 9;
    const scoreBoxH = isShort ? 44 : 62;
    ctx.save();
    ctx.fillStyle = 'rgba(7, 17, 36, 0.90)';
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.52)';
    ctx.lineWidth = 1.2;
    this._drawChamferRect(ctx, scoreBoxX, scoreBoxY, scoreBoxW, scoreBoxH, 9);
    ctx.fill();
    ctx.stroke();
    this._drawCornerBrackets(ctx, scoreBoxX + 3, scoreBoxY + 3, scoreBoxW - 6, scoreBoxH - 6, 6, 'rgba(125, 211, 252, 0.58)', 1.1);
    const divY = scoreBoxY + scoreBoxH - (isShort ? 14 : 18);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(scoreBoxX + 10, divY);
    ctx.lineTo(scoreBoxX + scoreBoxW - 10, divY);
    ctx.stroke();
    ctx.restore();

    const perfRank = game.getRunPerformanceRank?.() || { grade: 'B', color: '#42ff9e', label: 'VETERAN' };
    const rankBoxSize = isShort ? 28 : 38;
    const rankBx = scoreBoxX + scoreBoxW - rankBoxSize - 14;
    const rankBy = scoreBoxY + (divY - scoreBoxY - rankBoxSize) / 2 + 1;
    this._drawRankShield(ctx, rankBx + rankBoxSize / 2, rankBy + rankBoxSize * 0.48, rankBoxSize * 0.48, perfRank.grade);

    // Compact Coin-Op Arcade Medal Stamps with hover full-name tooltips (1CC / GRAZE ACE / NO-HIT BOSS)
    if (!isShort) {
      const goMedals = [];
      if (!game.continueUsedThisRun && !game.revivedThisRun && (game.waveManager?.wave || 1) >= 3) {
        goMedals.push({ id: 'medal_1cc', label: '1CC', full: 'One-Credit Clear: survived Wave 3+ without using Continue', col: '#38f2ff' });
      }
      if ((game.nearMissCount || 0) >= 8) {
        goMedals.push({ id: 'medal_graze', label: 'GRAZE ACE', full: 'Graze Ace: 8+ near-miss bullet dodges in one sortie', col: '#fbbf24' });
      } else if ((game.bossKillsThisRun || 0) >= 1 && (game.damageTakenThisRun || 0) === 0) {
        goMedals.push({ id: 'medal_nohit', label: 'NO-HIT', full: 'Untouchable: defeated Boss with zero hull damage taken', col: '#42ff9e' });
      }
      if (goMedals.length > 0) {
        ctx.save();
        let mx = scoreBoxX + 12;
        const my = scoreBoxY + 12;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `900 7.2px ${UI_FONTS.mono}`;
        for (const md of goMedals.slice(0, 2)) {
          const mw = md.label.length * 5.2 + 10;
          this.buttons.push({ id: md.id, x: mx, y: my - 7, w: mw, h: 14 });
          this._setTooltip(md.id, md.full);
          ctx.fillStyle = _hexToRgba(md.col, 0.16);
          ctx.strokeStyle = _hexToRgba(md.col, 0.72);
          ctx.lineWidth = 1;
          this._drawRoundedRect(ctx, mx, my - 7, mw, 14, 4);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = md.col;
          ctx.fillText(md.label, mx + mw / 2, my + 0.5);
          mx += mw + 5;
        }
        ctx.restore();
      }
    }

    const survTotal = Math.max(0, Math.floor(game.runSurvivalSeconds || 0));
    const survMm = String(Math.floor(survTotal / 60)).padStart(2, '0');
    const survSs = String(survTotal % 60).padStart(2, '0');
    const scoreTextX = isShort ? cx - 12 : cx - 16;
    const scoreTextMaxW = Math.max(120, scoreBoxW - rankBoxSize - 44);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#91a4bd';
    this._drawFittedText(ctx, 'FINAL SCORE', scoreTextX, scoreBoxY + (isShort ? 7 : 10), scoreTextMaxW, {
      weight: 700, maxSize: isShort ? 7.6 : 8.8, fontType: 'mono',
    });
    ctx.fillStyle = isNewBest ? UI_PALETTE.emerald : '#e0f2fe';
    this._drawFittedText(ctx, Number(game.score || 0).toLocaleString('en-IN'), scoreTextX, scoreBoxY + (isShort ? 20 : 28), scoreTextMaxW, {
      weight: 900, maxSize: isShort ? 18 : 25, fontType: 'mono',
    });
    const bestGap = !isNewBest && bestScore > (game.score || 0)
      ? ` (+${(bestScore - (game.score || 0)).toLocaleString('en-IN')} TO BEAT)`
      : '';
    const dailyTag = game.dailyRankInfo?.rankPos ? `  •  #${game.dailyRankInfo.rankPos} TODAY` : '';
    ctx.fillStyle = '#cbd5e1';
    this._drawFittedText(ctx, `BEST: ${bestScore.toLocaleString('en-IN')}${bestGap}${dailyTag}  •  W${game.waveManager.wave}  •  ${survMm}:${survSs}  •  x${game.maxCombo || 1}`, cx, divY + (isShort ? 7 : 9), scoreBoxW - 18, {
      weight: 700, maxSize: isShort ? 7.4 : 8.6, fontType: 'mono',
    });
    curY = scoreBoxY + scoreBoxH + (isShort ? 8 : 11);

    // Compact Symmetrical 2-Card Run Telemetry Strip + MVK/Bomb Highlight & Optional 2.5s Mini-Replay
    const tallyRatio = game.goTally && !game.goTally.skipped
      ? Math.min(1, (game.goTally.timer || 0) / Math.max(0.1, game.goTally.duration || 1.4))
      : 1;
    const scrapProg = game.goTally
      ? tallyRatio
      : ((game.deathSeqMax || 0) > 0 ? Math.min(1, (game.scrapCountAnimTimer || 0) / 0.85) : 1);
    const shownScrap = Math.round((game.lastScrapEarned || 0) * scrapProg);
    const hasReplay = !isShort && Array.isArray(game.deathReplayFrames) && game.deathReplayFrames.length >= 2;
    const replayW = hasReplay ? Math.min(panelW < 360 ? 54 : 82, Math.floor((panelW - 32) * 0.20)) : 0;
    const statRowW = panelW - 28 - (hasReplay ? replayW + 5 : 0);
    const statGap = panelW < 360 ? 4 : 6;
    const statCellW = Math.floor((statRowW - statGap) / 2);
    const statCellH = isShort ? 20 : (hasReplay ? 36 : 24);
    const statX0 = cx - (panelW - 28) / 2;
    const statY0 = curY - 4;

    const bombTag = (game.biggestBombKills || 0) > 0
      ? ` • BOMB:${game.biggestBombKills}`
      : game.mostValuableKillName
        ? ` • MVK:${game.mostValuableKillName.slice(0, 8)}`
        : '';
    const atomDisc = game.getAtomDisciplineSummary?.() || { grade: 'A', label: 'EFFICIENT', used: game.atomUsesThisRun || 0, neutralized: 0 };
    const shotsFired = game.shotsFiredThisRun || 0;
    const shotsHit = Math.min(shotsFired, game.shotsHitThisRun || 0);
    const accPct = shotsFired > 0 ? Math.round((shotsHit / shotsFired) * 100) : 100;
    const shownKills = Math.round((game.enemiesKilledThisRun || 0) * Math.min(1, tallyRatio * 1.4));
    const shownAcc = Math.round(accPct * Math.min(1, Math.max(0.2, (tallyRatio - 0.1) * 1.5)));
    const shownGraze = Math.round((game.nearMissCount || 0) * Math.min(1, Math.max(0.2, (tallyRatio - 0.2) * 1.5)));
    const dashCount = game.dashUsesThisRun || 0;
    const isCompactGoCard = statCellW < 168 || panelW < 440;
    const goCards = [
      {
        label: shownScrap > 0
          ? `KILLS:${shownKills} • +⬡${shownScrap.toLocaleString('en-IN')}`
          : `KILLS:${shownKills}${bombTag}`,
        sub: hasReplay
          ? (isCompactGoCard ? `ATOM:${atomDisc.grade} • ACC:${shownAcc}%` : `ATOM:${atomDisc.grade} (${atomDisc.used}U/${atomDisc.neutralized}B) · ACC:${shownAcc}%`)
          : `ACC:${shownAcc}% · DASH:${dashCount}`,
        col: shownScrap > 0 ? UI_PALETTE.amber : UI_PALETTE.cyan,
      },
      {
        label: isCompactGoCard
          ? `GRAZE:${shownGraze} • DMG:${game.damageTakenThisRun || 0}`
          : `NEAR MISS: ${shownGraze}  •  DMG: ${game.damageTakenThisRun || 0}`,
        sub: hasReplay && !isCompactGoCard
          ? `DASH:${dashCount} · BEST COMBO: x${game.maxCombo || 1}`
          : `BEST COMBO: x${game.maxCombo || 1}`,
        col: UI_PALETTE.cyan,
      },
    ];
    for (let sIdx = 0; sIdx < goCards.length; sIdx++) {
      const gc = goCards[sIdx];
      const sx = statX0 + sIdx * (statCellW + statGap);
      ctx.fillStyle = 'rgba(10, 18, 38, 0.82)';
      ctx.strokeStyle = _hexToRgba(gc.col, 0.38);
      ctx.lineWidth = 1;
      ctx.beginPath();
      this._drawRoundedRect(ctx, sx, statY0, statCellW, statCellH, 7);
      ctx.fill();
      ctx.stroke();
      this._drawCornerBrackets(ctx, sx + 2, statY0 + 2, statCellW - 4, statCellH - 4, 5, _hexToRgba(gc.col, 0.72), 1.1);
      ctx.fillStyle = gc.col;
      const subTextMaxW = statCellW - (isCompactGoCard ? 6 : 8);
      this._drawFittedText(
        ctx,
        gc.label,
        sx + statCellW / 2,
        statY0 + (gc.sub ? statCellH * 0.34 : statCellH * 0.5 + 0.5),
        subTextMaxW,
        { weight: 700, maxSize: isShort ? 8.6 : 9.4, minSize: 6.4, fontType: 'mono' }
      );
      if (gc.sub) {
        ctx.fillStyle = UI_PALETTE.emerald;
        this._drawFittedText(ctx, gc.sub, sx + statCellW / 2, statY0 + statCellH * 0.72, subTextMaxW, {
          weight: 700,
          maxSize: isCompactGoCard ? 8.6 : 8.4,
          minSize: 6.2,
          fontType: 'display',
        });
      }
    }

    if (hasReplay) {
      const rx = statX0 + statRowW + 6;
      const frames = game.deathReplayFrames;
      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const playIdx = Math.floor(nowMs * 0.008) % frames.length;
      const curF = frames[playIdx];

      ctx.save();
      ctx.fillStyle = 'rgba(8, 12, 26, 0.92)';
      ctx.strokeStyle = 'rgba(255, 56, 92, 0.52)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      this._drawRoundedRect(ctx, rx, statY0, replayW, statCellH, 7);
      ctx.fill();
      ctx.stroke();

      // Normalized mini-arena projection for animated 2.5s Kill-Cam replay
      const mapX = (wx) => rx + 6 + Math.max(0, Math.min(1, (wx || 0) / Math.max(1, this.width))) * (replayW - 12);
      const mapY = (wy) => statY0 + 10 + Math.max(0, Math.min(1, (wy || 0) / Math.max(1, this.height))) * (statCellH - 14);

      // Flight path up to active replay frame
      ctx.strokeStyle = 'rgba(56, 242, 255, 0.45)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      for (let f = 0; f <= playIdx; f++) {
        const fr = frames[f];
        if (f === 0) ctx.moveTo(mapX(fr.px), mapY(fr.py));
        else ctx.lineTo(mapX(fr.px), mapY(fr.py));
      }
      ctx.stroke();

      // Threat & nearby bullets on active replay frame
      if (typeof curF.tx === 'number' && typeof curF.ty === 'number') {
        ctx.fillStyle = '#ff385c';
        ctx.beginPath();
        ctx.arc(mapX(curF.tx), mapY(curF.ty), 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
      if (Array.isArray(curF.bullets)) {
        ctx.fillStyle = '#ff9f1c';
        for (const [bx, by] of curF.bullets) {
          ctx.beginPath();
          ctx.arc(mapX(bx), mapY(by), 1.4, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Active hero dot (or red impact X on final frame)
      const cxP = mapX(curF.px);
      const cyP = mapY(curF.py);
      if (playIdx >= frames.length - 1) {
        ctx.strokeStyle = '#ff385c';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(cxP - 3.5, cyP - 3.5);
        ctx.lineTo(cxP + 3.5, cyP + 3.5);
        ctx.moveTo(cxP + 3.5, cyP - 3.5);
        ctx.lineTo(cxP - 3.5, cyP + 3.5);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#38f2ff';
        ctx.beginPath();
        ctx.arc(cxP, cyP, 2.3, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = '#fda4af';
      ctx.font = `700 6.5px ${UI_FONTS.mono}`;
      ctx.textAlign = 'center';
      ctx.fillText('▶ REPLAY 2.5s', rx + replayW / 2, statY0 + 5.5);
      ctx.restore();
      this.buttons.push({ id: 'toggle_death_replay', x: rx, y: statY0, w: replayW, h: statCellH });
    }
    curY += statCellH + (isShort ? 4 : 6);

    const highlightText = game.getRunHighlight?.();
    const goScrapTotal = Storage.getScrap?.() || 0;
    const goCat = Storage.HANGAR_CATALOG || {};
    const goUnlocked = new Set(Storage.getHangarUnlocks?.() || []);
    const goAffordable = [
      ...(goCat.weapons || []),
      ...(goCat.dash || []),
      ...(goCat.passives || []),
      ...(goCat.atomCore || []),
    ].filter((m) => (m.cost || 0) > 0 && !goUnlocked.has(m.id) && goScrapTotal >= (m.cost || 0)).length;
    if (highlightText) {
      ctx.fillStyle = goAffordable > 0 ? UI_PALETTE.emerald : UI_PALETTE.amber;
      const scrapNote = goAffordable > 0
        ? (shownScrap > 0 ? `  •  +⬡${shownScrap.toLocaleString('en-IN')} SCRAP · UPGRADE READY!` : `  •  ⬡ UPGRADE READY IN HANGAR!`)
        : (shownScrap > 0 ? `  •  +⬡${shownScrap.toLocaleString('en-IN')} SCRAP EARNED` : '');
      this._drawFittedText(ctx, `${highlightText}${scrapNote}`, cx, curY, panelW - 24, { weight: 700, maxSize: 10.0, fontType: 'display' });
      curY += isShort ? 14 : 16;
    }
    if (!isShort) {
      const remAtoms = game.player?.nukeCount || 0;
      const unusedAtomNote = remAtoms > 0 && (game.atomUsesThisRun || 0) === 0;
      if (unusedAtomNote) {
        ctx.fillStyle = UI_PALETTE.amber;
        this._drawFittedText(
          ctx,
          `⚛ YOU HAD ${remAtoms} UNUSED ATOM CHARGE${remAtoms > 1 ? 'S' : ''} — SAVE FOR DENSE WAVES OR BOSS BOMBS!`,
          cx,
          curY - 2,
          panelW - 28,
          { weight: 700, maxSize: 8.6, fontType: 'mono' }
        );
        curY += 12;
      } else if (atomDisc?.tip) {
        const soCloseMsg = !game.enteringInitials ? game.getSoCloseGoal?.() : null;
        const coachMsg = soCloseMsg || game.getCoachTip?.() || `⚛ ${atomDisc.label}: ${atomDisc.tip}`;
        ctx.fillStyle = soCloseMsg ? UI_PALETTE.amber : (atomDisc.color || '#7dd3fc');
        this._drawFittedText(ctx, soCloseMsg ? coachMsg : `💡 ${coachMsg}`, cx, curY - 2, panelW - 28, { weight: 700, maxSize: 8.6, fontType: 'body' });
        curY += 12;
      }
    }

    // 4. Interactive Buttons ("PLAY AGAIN" ALWAYS FIRST & DOMINANT — tag editing optional & non-blocking!)
    if (game.enteringInitials) {
      const isTouchEnv = this._isTouchPlatform();
      const chars = (game.playerInitials || 'ACE').toUpperCase().padEnd(3, 'A').slice(0, 3).split('');
      const rowW = Math.min(312, panelW - 28);
      const saveH = isShort ? 22 : 25;
      const retryH = isShort ? 32 : 38;
      // 1) Pure 1-click PLAY AGAIN right at top (auto-saves with current/last pilot tag!)
      this._drawButton(
        ctx,
        'retry',
        cx - rowW / 2,
        curY - 2,
        rowW,
        retryH,
        isTouchEnv ? '▶ PLAY AGAIN' : '▶ PLAY AGAIN (ENTER / R)',
        UI_PALETTE.cyan,
        { variant: 'solid_cyan', fontSize: isShort ? 12.2 : 13.8, radius: 10, hitPad: 10 }
      );
      curY += retryH + (isShort ? 4 : 6);

      // 2) Optional Top-5 Tag header + 1-click Tag Presets
      ctx.font = `700 ${isShort ? 8.4 : 9.4}px ${UI_FONTS.display}`;
      ctx.fillStyle = UI_PALETTE.emerald;
      ctx.fillText(`★ TOP-5 RECORD · PILOT TAG [${chars.join('')}] (OPTIONAL):`, cx, curY + 2);
      curY += isShort ? 10 : 12;

      if (!isShort) {
        const preTags = ['ACE', 'SOG', 'PRO'];
        const pGap = 6;
        const pBtnW = Math.floor((rowW - pGap * 2) / 3);
        for (let pt = 0; pt < preTags.length; pt++) {
          const tg = preTags[pt];
          const isCur = chars.join('') === tg;
          this._drawButton(ctx, `init_preset_${tg}`, cx - rowW / 2 + pt * (pBtnW + pGap), curY, pBtnW, 18, `TAG: ${tg}`, isCur ? UI_PALETTE.emerald : '#94a3b8', {
            variant: isCur ? 'active' : 'secondary', fontSize: 7.8, radius: 5, hitPad: 8,
          });
        }
        curY += 21;
      }

      // 3) Compact Optional Initials Tumbler (below Play Again so it never blocks quick restart)
      const slotW = isShort ? 32 : 36;
      const slotGap = isShort ? 6 : 8;
      const arrowH = isShort ? 13 : 15;
      const charH = isShort ? 18 : 21;
      const tumblerW = slotW * 3 + slotGap * 2;
      const tumblerX0 = cx - tumblerW / 2;
      for (let idx = 0; idx < 3; idx++) {
        const sx = tumblerX0 + idx * (slotW + slotGap);
        this._drawButton(ctx, `init_up_${idx}`, sx, curY, slotW, arrowH, '▲', UI_PALETTE.cyan, {
          variant: 'secondary',
          fontSize: isShort ? 7.5 : 8.2,
          radius: 4,
          hitPad: 4,
        });
        const boxY = curY + arrowH + 1;
        this._drawButton(ctx, `init_slot_${idx}`, sx, boxY, slotW, charH, chars[idx], '#ffffff', {
          variant: 'active',
          fontSize: isShort ? 12 : 14,
          radius: 5,
          hitPad: 2,
        });
        this._drawButton(ctx, `init_dn_${idx}`, sx, boxY + charH + 1, slotW, arrowH, '▼', UI_PALETTE.cyan, {
          variant: 'secondary',
          fontSize: isShort ? 7.5 : 8.2,
          radius: 4,
          hitPad: 4,
        });
      }
      curY += arrowH * 2 + charH + (isShort ? 5 : 7);
      const triSecGap = 6;
      const saveW3 = Math.floor((rowW - triSecGap * 2) * 0.42);
      const skipW3 = Math.floor((rowW - triSecGap * 2) * 0.30);
      const shareW3 = rowW - saveW3 - skipW3 - triSecGap * 2;
      this._drawButton(
        ctx,
        'saveScore',
        cx - rowW / 2,
        curY,
        saveW3,
        saveH,
        'SAVE RECORD',
        UI_PALETTE.emerald,
        { variant: 'active', fontSize: 9.2, radius: 8, hitPad: 10 }
      );
      this._drawButton(
        ctx,
        'skip_initials',
        cx - rowW / 2 + saveW3 + triSecGap,
        curY,
        skipW3,
        saveH,
        `USE ${chars.join('')}`,
        UI_PALETTE.amber,
        { variant: 'secondary', fontSize: 8.8, radius: 8, hitPad: 10 }
      );
      this._drawButton(
        ctx,
        'shareIntel',
        cx - rowW / 2 + saveW3 + skipW3 + triSecGap * 2,
        curY,
        shareW3,
        saveH,
        'SHARE',
        UI_PALETTE.cyan,
        { variant: 'secondary', fontSize: 9.2, radius: 8, hitPad: 10 }
      );
      curY += saveH + (isShort ? 6 : 10);
    } else {
      const isTouchEnv = this._isTouchPlatform();
      const ctaW = Math.min(312, panelW - 28);
      const canContinueScrap = Boolean((game.continueOfferTimer || 0) > 0 && !game.continueUsedThisRun && !game.isPracticeMode && (Storage.getScrap?.() || 0) >= 150);
      const canReviveAd = Boolean(game.monetization?.canShowRewarded?.('revive') && !game.revivedThisRun);
      const canDoubleAd = Boolean(game.monetization?.canShowRewarded?.('double_scrap') && !game.scrapDoubledThisRun && (game.lastScrapEarned || 0) > 0);
      const hasExtraTopCta = canContinueScrap || canReviveAd || canDoubleAd;
      if (hasExtraTopCta) {
        const adH = isShort ? 26 : 29;
        const adGap = 8;
        const contSec = Math.max(1, Math.ceil(game.continueOfferTimer || 0));
        const contProg = Math.max(0, Math.min(1, (game.continueOfferTimer || 0) / 10.0));
        if (canContinueScrap) {
          if (canDoubleAd || canReviveAd) {
            const halfW = Math.floor((ctaW - adGap) / 2);
            this._drawButton(ctx, 'continue_scrap', cx - ctaW / 2, curY, halfW, adH, `CONTINUE? ${contSec}s (150⬡)`, UI_PALETTE.amber, { variant: 'gold', fontSize: 9.2, radius: 9 });
            ctx.fillStyle = 'rgba(253, 224, 71, 0.78)';
            ctx.fillRect(cx - ctaW / 2 + 8, curY + adH - 3.5, Math.max(4, (halfW - 16) * contProg), 2.2);
            if (canReviveAd) {
              this._drawButton(ctx, 'ad_revive', cx - ctaW / 2 + halfW + adGap, curY, halfW, adH, 'REVIVE (AD)', UI_PALETTE.emerald, { variant: 'active', fontSize: 9.6, radius: 9 });
            } else {
              this._drawButton(ctx, 'ad_double_scrap', cx - ctaW / 2 + halfW + adGap, curY, halfW, adH, '2× SCRAP (AD)', UI_PALETTE.emerald, { variant: 'active', fontSize: 9.6, radius: 9 });
            }
          } else {
            this._drawButton(ctx, 'continue_scrap', cx - ctaW / 2, curY, ctaW, adH, `⚡ CONTINUE? ${contSec}s (INSERT 150 ⬡)`, UI_PALETTE.amber, { variant: 'gold', fontSize: 10.6, radius: 9 });
            ctx.fillStyle = 'rgba(253, 224, 71, 0.82)';
            ctx.fillRect(cx - ctaW / 2 + 10, curY + adH - 3.5, Math.max(4, (ctaW - 20) * contProg), 2.2);
          }
        } else if (canReviveAd && canDoubleAd) {
          const halfW = Math.floor((ctaW - adGap) / 2);
          this._drawButton(ctx, 'ad_revive', cx - ctaW / 2, curY, halfW, adH, 'REVIVE (AD)', UI_PALETTE.emerald, { variant: 'active', fontSize: 10, radius: 9 });
          this._drawButton(ctx, 'ad_double_scrap', cx - ctaW / 2 + halfW + adGap, curY, halfW, adH, '2× SCRAP (AD)', UI_PALETTE.amber, { variant: 'gold', fontSize: 10, radius: 9 });
        } else if (canReviveAd) {
          this._drawButton(ctx, 'ad_revive', cx - ctaW / 2, curY, ctaW, adH, 'REVIVE · SECOND CHANCE (AD)', UI_PALETTE.emerald, { variant: 'active', fontSize: 11, radius: 9 });
        } else {
          this._drawButton(ctx, 'ad_double_scrap', cx - ctaW / 2, curY, ctaW, adH, '2× SALVAGE SCRAP (AD)', UI_PALETTE.amber, { variant: 'gold', fontSize: 11, radius: 9 });
        }
        curY += adH + 6;
      }

      const retryH = isShort ? (hasExtraTopCta ? 34 : 40) : (hasExtraTopCta ? 42 : 48);
      const retryLabel = game.isPracticeMode
        ? `RETRY PRACTICE L${game.campaignLevel || 1}`
        : game.gameMode === 'campaign'
          ? `RETRY CAMPAIGN L${game.campaignLevel || 1}`
          : (isTouchEnv ? '⚡ PLAY AGAIN' : '⚡ PLAY AGAIN (ENTER / R)');

      this._drawButton(
        ctx,
        'retry',
        cx - ctaW / 2,
        curY,
        ctaW,
        retryH,
        retryLabel,
        UI_PALETTE.coral,
        { variant: 'solid_red', fontSize: 15, radius: 11, chevrons: true }
      );
      // Armored tactical edge hatch ribs inside RETRY button
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 228, 230, 0.24)';
      ctx.lineWidth = 1.5;
      const rBtnX = cx - ctaW / 2;
      for (let hb = 0; hb < 4; hb++) {
        const hxL = rBtnX + 14 + hb * 5;
        const hxR = rBtnX + ctaW - 14 - hb * 5;
        ctx.beginPath();
        ctx.moveTo(hxL, curY + retryH - 4);
        ctx.lineTo(hxL + 4, curY + retryH - 9);
        ctx.moveTo(hxR, curY + retryH - 4);
        ctx.lineTo(hxR - 4, curY + retryH - 9);
        ctx.stroke();
      }
      ctx.restore();
      curY += retryH + (isShort ? 8 : 10);

      const subW = panelW < 360 ? ctaW : Math.min(284, ctaW - 8);
      const subGap = 6;
      const shareW = Math.floor((subW - subGap * 2) * 0.29);
      const hangarW = Math.floor((subW - subGap * 2) * 0.43);
      const menuWGo = subW - shareW - hangarW - subGap * 2;
      const subH = isTouchEnv ? (isShort ? 30 : 34) : (isShort ? 28 : 31);
      const subX0 = cx - subW / 2;
      const compactGoBtns = isTouchEnv || isNarrow;
      this._drawButton(
        ctx,
        'shareIntel',
        subX0,
        curY,
        shareW,
        subH,
        compactGoBtns ? 'SHARE' : 'SHARE SCORE',
        UI_PALETTE.cyan,
        { variant: 'active', fontSize: compactGoBtns ? 9.0 : 10, radius: 8 }
      );
      this._drawButton(
        ctx,
        'go_hangar',
        subX0 + shareW + subGap,
        curY,
        hangarW,
        subH,
        goAffordable > 0
          ? (compactGoBtns ? `HANGAR (${goAffordable}★)` : `HANGAR (${goAffordable}★) [H]`)
          : (compactGoBtns ? 'HANGAR' : 'HANGAR [H]'),
        goAffordable > 0 ? UI_PALETTE.emerald : UI_PALETTE.amber,
        { variant: 'active', fontSize: compactGoBtns ? 9.0 : 9.6, radius: 8 }
      );
      this._drawButton(
        ctx,
        'title',
        subX0 + shareW + hangarW + subGap * 2,
        curY,
        menuWGo,
        subH,
        'MENU',
        '#64748b',
        { variant: 'off', fontSize: compactGoBtns ? 9.0 : 10, radius: 8 }
      );
      curY += subH + (isShort ? 6 : 8);
      if (!game.isPracticeMode && curY + 25 < topY + panelH - 18) {
        const goRetryWave = Math.max(1, game.waveManager?.wave || game.campaignLevel || 1);
        const goRetryCost = game.getInstantRetryCost?.(goRetryWave) || 1000;
        const canAffordGoRetry = (Storage.getScrap?.() || 0) >= goRetryCost;
        this._drawButton(
          ctx,
          'instant_retry',
          cx - Math.floor(subW * 0.49),
          curY,
          Math.floor(subW * 0.98),
          isShort ? 22 : 25,
          `⚡ INSTANT RETRY W${goRetryWave} · ${goRetryCost.toLocaleString()} ⬡`,
          canAffordGoRetry ? UI_PALETTE.cyan : '#fb7185',
          { variant: canAffordGoRetry ? 'active' : 'secondary', fontSize: 8.8, radius: 8, hitPad: 10 }
        );
        curY += isShort ? 25 : 28;
      }
      if (!game.isPracticeMode && !isShort && curY + 24 < topY + panelH - 18) {
        this._drawButton(
          ctx,
          'go_practice_wave',
          cx - Math.floor(subW * 0.48),
          curY,
          Math.floor(subW * 0.96),
          22,
          `🎯 PRACTICE WAVE ${game.waveManager?.wave || 1} (SAME LOADOUT)`,
          UI_PALETTE.emerald,
          { variant: 'secondary', fontSize: 8.2, radius: 8, hitPad: 10 }
        );
        curY += 26;
      }
    }

    // 4. Striped Next Unlock / Pilot Goal Progress Bar + Framed TOP PILOTS Leaderboard
    const unlockGoal = Storage.getNextUnlockGoal?.();
    const recUpgrade = Storage.getBuildRatings?.(Storage.getLoadout?.(), game.shipIdentityId || 'interceptor')?.recommended;
    let remainingH = topY + panelH - 18 - curY;
    if (unlockGoal && remainingH >= 28) {
      const barW = Math.min(368, panelW - 28);
      const barX = cx - barW / 2;
      const barH = 24;
      this.buttons.push({ id: 'go_hangar', x: barX, y: curY, w: barW, h: barH });
      ctx.save();
      ctx.fillStyle = 'rgba(8, 17, 36, 0.92)';
      ctx.strokeStyle = _hexToRgba(unlockGoal.color, 0.68);
      ctx.lineWidth = 1.25;
      this._drawChamferRect(ctx, barX, curY, barW, barH, 7);
      ctx.fill();
      ctx.stroke();

      const innerW = barW - 8;
      const trackY = curY + barH - 8;
      const trackH = 5;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.95)';
      ctx.fillRect(barX + 4, trackY, innerW, trackH);
      const fillW = Math.max(8, Math.round(innerW * Math.max(0.05, Math.min(1, unlockGoal.pct || 0))));
      ctx.fillStyle = _hexToRgba(unlockGoal.color, 0.85);
      ctx.fillRect(barX + 4, trackY, fillW, trackH);
      // Clipped diagonal tactical stripes across progress fill
      ctx.save();
      ctx.beginPath();
      ctx.rect(barX + 4, trackY, fillW, trackH);
      ctx.clip();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
      ctx.lineWidth = 1.4;
      for (let sx = barX; sx < barX + 4 + fillW + 8; sx += 7) {
        ctx.beginPath();
        ctx.moveTo(sx, trackY + trackH);
        ctx.lineTo(sx + 4, trackY);
        ctx.stroke();
      }
      ctx.restore();

      ctx.textAlign = 'left';
      ctx.fillStyle = unlockGoal.ready ? '#86efac' : '#f8fafc';
      const goGoalTitle = unlockGoal.ready
        ? (recUpgrade ? `✓ HANGAR READY: ${recUpgrade.name}` : `✓ UNLOCK READY: ${unlockGoal.itemName}`)
        : (recUpgrade ? `REC: ${recUpgrade.name} (${recUpgrade.cost}⬡)` : unlockGoal.title);
      this._drawFittedText(ctx, goGoalTitle, barX + 8, curY + 8, barW * 0.62, { weight: 800, maxSize: 8.6, fontType: 'display' });
      ctx.textAlign = 'right';
      ctx.fillStyle = unlockGoal.ready ? '#42ff9e' : unlockGoal.color;
      const pctInt = Math.round((unlockGoal.pct || 0) * 100);
      const rightGoalTxt = unlockGoal.ready ? (barW < 320 ? 'HANGAR →' : 'BUY IN HANGAR →') : `${pctInt}% · ${unlockGoal.sub}`;
      this._drawFittedText(ctx, rightGoalTxt, barX + barW - 8, curY + 8, barW * 0.36, { weight: 800, maxSize: 8.2, fontType: 'mono' });
      ctx.restore();
      curY += barH + (isShort ? 5 : 8);
      remainingH = topY + panelH - 18 - curY;
    }
    if (remainingH >= 56) {
      const maxRows = remainingH >= 134 ? 5 : remainingH >= 92 ? 3 : 2;
      this._renderLeaderboard(ctx, cx, curY, game.highScores, maxRows, 'LOCAL TOP PILOTS · THIS DEVICE', {
        framed: true,
        width: panelW - 28,
      });
    }

    // 5. Mobile tap hint with responsive flanking lines
    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#94a3b8';
    const tapHintMaxW = Math.max(120, panelW - 56);
    this._drawFittedText(ctx, 'TAP ANYWHERE TO PLAY AGAIN', cx, topY + panelH - 10, tapHintMaxW, {
      weight: 700,
      maxSize: 9.2,
      fontType: 'mono',
    });
    const flankGap = Math.min(88, Math.floor(panelW * 0.30));
    if (panelX + 20 < cx - flankGap - 4) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(panelX + 20, topY + panelH - 10);
      ctx.lineTo(cx - flankGap, topY + panelH - 10);
      ctx.moveTo(cx + flankGap, topY + panelH - 10);
      ctx.lineTo(panelX + panelW - 20, topY + panelH - 10);
      ctx.stroke();
    }
    ctx.restore();

    // Expanded Interactive Kill-Cam Replay Modal (toggled by tapping mini-replay box)
    if (game.deathReplayExpanded && hasReplay) {
      const repW = Math.min(360, panelW - 20);
      const repH = Math.min(280, panelH - 24);
      const repX = cx - repW / 2;
      const repY = cy - repH / 2;
      ctx.fillStyle = 'rgba(5, 8, 20, 0.96)';
      ctx.strokeStyle = '#ff385c';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      this._drawRoundedRect(ctx, repX, repY, repW, repH, 12);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#fda4af';
      ctx.font = `800 11px ${UI_FONTS.display}`;
      ctx.textAlign = 'center';
      ctx.fillText('▶ TACTICAL KILL-CAM (LAST 2.5s)', cx, repY + 18);

      const arenaX = repX + 14;
      const arenaY = repY + 32;
      const arenaW = repW - 28;
      const arenaH = repH - 78;
      ctx.fillStyle = 'rgba(10, 16, 34, 0.92)';
      ctx.strokeStyle = 'rgba(56, 242, 255, 0.28)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      this._drawRoundedRect(ctx, arenaX, arenaY, arenaW, arenaH, 8);
      ctx.fill();
      ctx.stroke();

      const frames = game.deathReplayFrames;
      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const playIdx = Math.floor(nowMs * 0.008) % frames.length;
      const curF = frames[playIdx];
      const mapX = (wx) => arenaX + 10 + Math.max(0, Math.min(1, (wx || 0) / Math.max(1, this.width))) * (arenaW - 20);
      const mapY = (wy) => arenaY + 10 + Math.max(0, Math.min(1, (wy || 0) / Math.max(1, this.height))) * (arenaH - 20);

      ctx.strokeStyle = 'rgba(56, 242, 255, 0.65)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let f = 0; f <= playIdx; f++) {
        const fr = frames[f];
        if (f === 0) ctx.moveTo(mapX(fr.px), mapY(fr.py));
        else ctx.lineTo(mapX(fr.px), mapY(fr.py));
      }
      ctx.stroke();

      if (typeof curF.tx === 'number' && typeof curF.ty === 'number') {
        ctx.fillStyle = '#ff385c';
        ctx.beginPath();
        ctx.arc(mapX(curF.tx), mapY(curF.ty), 5, 0, Math.PI * 2);
        ctx.fill();
      }
      if (Array.isArray(curF.bullets)) {
        ctx.fillStyle = '#ff9f1c';
        for (const [bx, by] of curF.bullets) {
          ctx.beginPath();
          ctx.arc(mapX(bx), mapY(by), 2.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      const cxP = mapX(curF.px);
      const cyP = mapY(curF.py);
      if (playIdx >= frames.length - 1) {
        ctx.strokeStyle = '#ff385c';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(cxP - 6, cyP - 6);
        ctx.lineTo(cxP + 6, cyP + 6);
        ctx.moveTo(cxP + 6, cyP - 6);
        ctx.lineTo(cxP - 6, cyP + 6);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#38f2ff';
        ctx.beginPath();
        ctx.arc(cxP, cyP, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }

      this._drawButton(ctx, 'toggle_death_replay', cx - 72, repY + repH - 36, 144, 26, 'CLOSE REPLAY', UI_PALETTE.cyan, {
        variant: 'active',
        fontSize: 10,
        radius: 8,
      });
    }

    if (game.titleAbilityInfo && !game.titleModeSelectOpen && !game.titleQuickLoadoutOpen) {
      this.buttons = [];
      ctx.fillStyle = 'rgba(4, 7, 16, 0.78)';
      ctx.fillRect(0, 0, this.width, this.height);
      const abDefs = {
        atom: {
          title: '⚛ ATOM WARHEAD',
          sub: 'SURVIVAL DOME & BULLET SWEEPER',
          col: '#a855f7',
          key: this._isTouchPlatform() ? 'BOTTOM-RIGHT ATOM BUTTON' : 'SPACE / E KEY',
          stats: '1 CHARGE W1-4  •  1.8s INVULN DOME  •  COUNTERS DOOMSDAY BOMB',
          tip: 'Detonates an electromagnetic pulse that erases nearby enemy bullets and protects your hull during boss super-attacks.',
        },
        tsar: {
          title: '☢ TSAR BOMBA',
          sub: 'KILL-CHARGED SUPERWEAPON',
          col: '#ff5c38',
          key: this._isTouchPlatform() ? 'TSAR BUTTON (WHEN CHARGED)' : 'T KEY',
          stats: 'CHARGED BY ENEMY KILLS  •  BREAKS BOSS ARMOR & SHIELDS',
          tip: 'Launches an orbital thermonuclear strike across the sector, shattering heavy elites and exposing boss cores.',
        },
        dash: {
          title: '💨 PHASE DASH',
          sub: 'EVASIVE WARP & BULLET CANCEL',
          col: '#38f2ff',
          key: this._isTouchPlatform() ? 'DOUBLE-TAP OR DASH BUTTON' : 'SHIFT / RIGHT-CLICK',
          stats: '2 CHARGES  •  BRIEF INVULNERABILITY  •  GRAZE BULLETS FOR SCORE',
          tip: 'Phase through dense bullet curtains without taking hull damage. Leaving wake upgrades boosts shockwave damage.',
        },
      };
      const info = abDefs[game.titleAbilityInfo] || abDefs.atom;
      const aW = Math.min(390, this.width - 24);
      const aH = Math.min(220, this.height - 28);
      const aX = Math.floor((this.width - aW) * 0.5);
      const aY = Math.floor((this.height - aH) * 0.5);
      this._drawGlassPanel(ctx, aX, aY, aW, aH, info.col);
      this._drawFleetDockHeader(ctx, aX, aY, aW, 42, {
        title: info.title,
        subBadge: `◆ ${info.sub}`,
        rightText: 'ABILITY INFO',
        rightAccent: info.col,
        accent: info.col,
      });
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fde68a';
      this._drawFittedText(ctx, `TRIGGER: ${info.key}`, aX + aW * 0.5, aY + 64, aW - 28, { weight: 800, maxSize: 10.2, fontType: 'mono' });
      ctx.fillStyle = '#67e8f9';
      this._drawFittedText(ctx, info.stats, aX + aW * 0.5, aY + 88, aW - 28, { weight: 700, maxSize: 8.6, fontType: 'mono' });
      ctx.fillStyle = '#cbd5e1';
      this._drawFittedText(ctx, info.tip, aX + aW * 0.5, aY + 124, aW - 32, { weight: 600, maxSize: 9.2, fontType: 'body' });
      ctx.restore();
      this._drawButton(ctx, 'close_ability_info', aX + 18, aY + aH - 44, aW - 36, 32, '✓ GOT IT', info.col, {
        variant: 'solid_cyan',
        fontSize: 11,
        radius: 9,
        hitPad: 14,
      });
    }

    if (game.appUpdateModalOpen && game.appUpdateAvailable) {
      this._renderAppUpdateModal(ctx, game);
    }

    ctx.restore();
  }

  _renderLeaderboard(ctx, cx, startY, scores, maxRows = 5, heading = 'TOP PILOTS', opts = {}) {
    const tableW = opts.width || Math.max(210, Math.min(430, this.width - 42));
    const tableX = cx - tableW / 2;
    const isCompact = maxRows < 5;
    const rowH = isCompact ? 17 : 21;
    const rankColors = [UI_PALETTE.cyanBright, '#fde68a', '#e2e8f0'];

    if (opts.framed) {
      const shownCount = Math.min(maxRows, Math.max(1, (scores || []).length));
      const boxH = 22 + shownCount * rowH + 6;
      ctx.save();
      ctx.fillStyle = 'rgba(7, 17, 36, 0.88)';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
      ctx.lineWidth = 1.15;
      this._drawChamferRect(ctx, tableX, startY, tableW, boxH, 8);
      ctx.fill();
      ctx.stroke();
      const tabW = Math.min(130, tableW * 0.45);
      ctx.fillStyle = '#0f2444';
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.55)';
      this._drawChamferRect(ctx, cx - tabW / 2, startY - 4, tabW, 15, 5);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = opts.framed ? '#e0f2fe' : UI_PALETTE.amber;
    this._drawFittedText(ctx, heading, cx, startY + (opts.framed ? 4 : 5), tableW, {
      weight: 800,
      maxSize: opts.framed ? 10 : 12,
      fontType: 'display',
    });

    for (let i = 0; i < maxRows; i++) {
      const entry = scores[i];
      if (!entry) continue;
      const y = startY + 23 + i * rowH;
      if (i % 2 === 0 || i < 3) {
        ctx.fillStyle = i === 0 ? 'rgba(56, 242, 255, 0.08)' : i % 2 === 0 ? 'rgba(255, 255, 255, 0.035)' : 'rgba(255, 255, 255, 0.015)';
        ctx.beginPath();
        this._drawRoundedRect(ctx, tableX, y - rowH / 2 + 1, tableW, rowH - 2, 5);
        ctx.fill();
      }
      const rowCol = rankColors[i] || UI_PALETTE.textSub;
      const rankTag = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i + 1}.`;
      const rowMaxFont = isCompact ? 10.2 : 11.2;
      const leftColW = Math.max(44, Math.floor(tableW * 0.34));
      const midColW = Math.max(54, Math.floor(tableW * 0.38));
      const rightColW = Math.max(32, Math.floor(tableW * 0.22));
      ctx.fillStyle = rowCol;
      ctx.textAlign = 'left';
      this._drawFittedText(ctx, `${rankTag} ${String(entry.initials || 'ACE').padEnd(3, ' ')}`, tableX + 10, y + 0.5, leftColW, {
        weight: 700,
        maxSize: rowMaxFont,
        fontType: 'mono',
      });

      ctx.textAlign = 'center';
      ctx.fillStyle = rowCol;
      this._drawFittedText(ctx, Number(entry.score || 0).toLocaleString('en-IN'), cx + 8, y + 0.5, midColW, {
        weight: 700,
        maxSize: rowMaxFont,
        fontType: 'mono',
      });

      ctx.textAlign = 'right';
      ctx.fillStyle = UI_PALETTE.textMuted;
      this._drawFittedText(ctx, `W${entry.wave || 1}`, tableX + tableW - 10, y + 0.5, rightColW, {
        weight: 700,
        maxSize: rowMaxFont,
        fontType: 'mono',
      });
    }
    ctx.textAlign = 'center';
  }

  /**
   * Draw single-line text strictly fitted inside `maxWidth` by scaling font down
   * to `minSize` cleanly before hard-clamping via Canvas `maxWidth`.
   */
  _drawMenuHeaderBar(ctx, x, y, w, h, title, titleCol, rightText, maxTitleSize = 18, centerText = '') {
    ctx.save();
    ctx.fillStyle = _hexToRgba(titleCol || UI_PALETTE.cyan, 0.08);
    ctx.beginPath();
    this._drawRoundedRect(ctx, x + 6, y + 4, w - 12, h - 5, 10);
    ctx.fill();

    const padX = 14;
    const rightMaxW = rightText ? Math.min(w * 0.44, 210) : 0;
    const titleMaxW = Math.max(80, w - padX * 2 - rightMaxW - (centerText ? 80 : 10));

    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = titleCol || UI_PALETTE.cyanBright;
    this._drawFittedText(ctx, title, x + padX, y + h / 2 + 1, titleMaxW, {
      weight: 900,
      maxSize: w < 380 ? Math.min(14, maxTitleSize) : maxTitleSize,
      minSize: 9.5,
      fontType: 'display',
      tracking: '1px',
    });

    if (centerText && w >= 460) {
      ctx.textAlign = 'center';
      ctx.fillStyle = UI_PALETTE.textMuted;
      this._drawFittedText(ctx, centerText, x + w * 0.5, y + h / 2 + 1, 130, {
        weight: 700,
        maxSize: 10.8,
        fontType: 'display',
        tracking: '0.8px',
      });
    }

    if (rightText) {
      ctx.textAlign = 'right';
      ctx.fillStyle = UI_PALETTE.amber;
      this._drawFittedText(ctx, rightText, x + w - padX, y + h / 2 + 1, rightMaxW, {
        weight: 800,
        maxSize: w < 400 ? 10.5 : 12.2,
        minSize: 8.0,
        fontType: 'mono',
      });
    }

    ctx.strokeStyle = _hexToRgba(titleCol || UI_PALETTE.cyan, 0.35);
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(x + 12, y + h);
    ctx.lineTo(x + w - 12, y + h);
    ctx.stroke();
    ctx.restore();
  }

  _drawTabGlyphIcon(ctx, kind, cx, cy, s, col) {
    ctx.save();
    ctx.strokeStyle = col;
    ctx.fillStyle = col;
    ctx.lineWidth = 1.35;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (kind === 'weapons') {
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.65, cy + s * 0.15);
      ctx.lineTo(cx + s * 0.65, cy + s * 0.15);
      ctx.moveTo(cx - s * 0.4, cy - s * 0.25);
      ctx.lineTo(cx + s * 0.35, cy - s * 0.25);
      ctx.moveTo(cx - s * 0.5, cy + s * 0.15);
      ctx.lineTo(cx - s * 0.65, cy + s * 0.55);
      ctx.stroke();
    } else if (kind === 'dash') {
      ctx.beginPath();
      ctx.moveTo(cx, cy - s * 0.65);
      ctx.lineTo(cx + s * 0.55, cy - s * 0.28);
      ctx.lineTo(cx + s * 0.42, cy + s * 0.35);
      ctx.lineTo(cx, cy + s * 0.68);
      ctx.lineTo(cx - s * 0.42, cy + s * 0.35);
      ctx.lineTo(cx - s * 0.55, cy - s * 0.28);
      ctx.closePath();
      ctx.stroke();
    } else if (kind === 'passives') {
      ctx.beginPath();
      ctx.rect(cx - s * 0.42, cy - s * 0.42, s * 0.84, s * 0.84);
      ctx.stroke();
      ctx.fillRect(cx - s * 0.16, cy - s * 0.16, s * 0.32, s * 0.32);
    } else if (kind === 'atomCore') {
      ctx.beginPath();
      ctx.arc(cx, cy, s * 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(cx, cy, s * 0.7, s * 0.26, 0.55, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(cx, cy, s * 0.7, s * 0.26, -0.55, 0, Math.PI * 2);
      ctx.stroke();
    } else if (kind === 'store') {
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.65, cy - s * 0.38);
      ctx.lineTo(cx - s * 0.38, cy - s * 0.38);
      ctx.lineTo(cx - s * 0.18, cy + s * 0.32);
      ctx.lineTo(cx + s * 0.56, cy + s * 0.32);
      ctx.lineTo(cx + s * 0.68, cy - s * 0.15);
      ctx.lineTo(cx - s * 0.3, cy - s * 0.15);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(cx, cy, s * 0.45, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * Draws an elevated trapezoidal sci-fi marquee crown with magenta/amber diagonal
   * shoulder hazard stripes and multi-spectrum side cabinet rails matching Tactical Pause.
   */
  _drawCockpitCrownHeader(ctx, panelX, topY, panelW, title, subTitle = '', opts = {}) {
    const cx = panelX + panelW / 2;
    const accent = opts.accent || '#38bdf8';
    const marqW = Math.min(panelW - 44, opts.marqW || 344);
    const marqH = opts.marqH || 38;
    const marqX = Math.round(cx - marqW / 2);
    const marqY = Math.round(topY - (opts.protrude ?? 5));

    const hdrY = Math.round(topY + 6);
    ctx.save();
    // Integrated sleek cockpit top header glow + crisp hairline divider (no protruding shoulder blocks)
    if (typeof ctx.createLinearGradient === 'function') {
      const hg = ctx.createLinearGradient(marqX, hdrY, marqX, hdrY + marqH);
      hg.addColorStop(0, 'rgba(18, 48, 84, 0.42)');
      hg.addColorStop(1, 'rgba(8, 18, 38, 0.08)');
      ctx.fillStyle = hg;
      this._drawChamferRect(ctx, marqX, hdrY, marqW, marqH, 8);
      ctx.fill();
    }
    ctx.strokeStyle = _hexToRgba(accent, 0.34);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(marqX + 8, hdrY + marqH);
    ctx.lineTo(marqX + marqW - 8, hdrY + marqH);
    ctx.stroke();

    // Main Glowing Cyan Title
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = opts.titleColor || '#e0f7ff';
    this._applyGlow(ctx, _hexToRgba(accent, 0.65), 12);
    this._drawFittedText(
      ctx,
      title,
      cx,
      hdrY + (subTitle ? marqH * 0.38 : marqH * 0.52),
      marqW - 24,
      {
        weight: 900,
        maxSize: opts.maxTitleSize || (marqH <= 28 ? 16 : 21),
        fontType: 'display',
        tracking: '1.8px',
        textShadow: 'rgba(2, 6, 18, 0.9)',
      }
    );
    ctx.shadowBlur = 0;

    if (subTitle) {
      ctx.fillStyle = opts.subColor || '#fbbf24';
      this._drawFittedText(ctx, subTitle, cx, hdrY + marqH - 9, marqW - 22, {
        weight: 800,
        maxSize: 7.8,
        fontType: 'mono',
      });
    }
    ctx.restore();
    return hdrY + marqH;
  }

  _drawFleetDockHeader(
    ctx,
    x,
    y,
    w,
    h,
    {
      title = 'SHIP HANGAR',
      subBadge = '◆ FLEET DOCK 04',
      rightText = '',
      rightAccent = UI_PALETTE.amber,
      accent = UI_PALETTE.cyanBright,
      compactIcons = null,
    } = {}
  ) {
    ctx.save();
    if (typeof ctx.createLinearGradient === 'function') {
      const hg = ctx.createLinearGradient(x, y, x, y + h);
      hg.addColorStop(0, 'rgba(20, 32, 54, 0.96)');
      hg.addColorStop(1, 'rgba(10, 17, 32, 0.94)');
      ctx.fillStyle = hg;
    } else {
      ctx.fillStyle = 'rgba(13, 22, 40, 0.96)';
    }
    ctx.beginPath();
    this._drawRoundedRect(ctx, x + 2, y + 2, w - 4, h - 2, 10);
    ctx.fill();

    ctx.strokeStyle = _hexToRgba(accent, 0.48);
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(x + 10, y + h);
    ctx.lineTo(x + w - 10, y + h);
    ctx.stroke();
    // Clean luminous cockpit top rim highlight across subscreens
    ctx.fillStyle = _hexToRgba(accent, 0.52);
    ctx.fillRect(x + 18, y + 2, Math.max(24, w - 36), 1.4);

    const padX = 12;
    const iconSlotW = Array.isArray(compactIcons) && compactIcons.length > 0 && w >= 340
      ? compactIcons.length * 26 + 4
      : 0;
    let cursorR = x + w - padX;
    if (iconSlotW > 0) {
      for (let i = compactIcons.length - 1; i >= 0; i--) {
        const ic = compactIcons[i];
        const bx = cursorR - 22;
        const by = y + Math.floor((h - 22) / 2);
        this._drawButton(ctx, ic.id, bx, by, 22, 22, ic.label, ic.color || '#94a3b8', {
          variant: ic.variant || 'secondary',
          fontSize: 10.5,
          radius: 6,
        });
        cursorR -= 26;
      }
      cursorR -= 2;
    }

    let badgeMaxW = 0;
    if (rightText) {
      const pillW = Math.min(Math.floor(w * 0.46), Math.max(96, rightText.length * 7.2 + 20));
      const pillH = h >= 42 ? 24 : 20;
      const pillX = cursorR - pillW;
      const pillY = y + Math.floor((h - pillH) / 2);
      ctx.fillStyle = 'rgba(26, 20, 10, 0.92)';
      ctx.strokeStyle = _hexToRgba(rightAccent, 0.72);
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      this._drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 6);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = rightAccent;
      this._drawFittedText(ctx, rightText, pillX + pillW / 2, pillY + pillH / 2 + 0.5, pillW - 10, {
        weight: 800,
        maxSize: w < 380 ? 9.6 : 11.2,
        minSize: 7.4,
        fontType: 'mono',
      });
      badgeMaxW = pillW + 8;
    }

    const titleAvail = Math.max(88, cursorR - (x + padX) - badgeMaxW);
    const hasSub = Boolean(subBadge && h >= 40);
    const titleY = hasSub ? y + Math.round(h * 0.36) : y + h / 2 + 0.5;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#e0f7ff';
    this._drawFittedText(ctx, title, x + padX, titleY, titleAvail, {
      weight: 900,
      maxSize: w < 380 ? 14.5 : 17.5,
      minSize: 9.5,
      fontType: 'display',
      tracking: '0.8px',
    });

    if (hasSub) {
      const subW = Math.min(titleAvail, Math.max(84, subBadge.length * 6.0 + 14));
      const subY = y + Math.round(h * 0.62);
      ctx.fillStyle = 'rgba(15, 29, 48, 0.9)';
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.25)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      this._drawRoundedRect(ctx, x + padX, subY, subW, 13, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#93c5fd';
      this._drawFittedText(ctx, subBadge, x + padX + subW / 2, subY + 6.8, subW - 8, {
        weight: 800,
        maxSize: 7.6,
        fontType: 'mono',
      });
    }
    ctx.restore();
  }

  _drawUnderlineTabs(ctx, tabs, x, y, w, h, activeId, idPrefix, { fontSize = 9.4, compactLabels = false } = {}) {
    ctx.save();
    // Unified outer cockpit tab frame strip
    ctx.fillStyle = 'rgba(7, 15, 32, 0.88)';
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
    ctx.lineWidth = 1;
    this._drawChamferRect(ctx, x, y, w, h, 7);
    ctx.fill();
    ctx.stroke();

    const count = Math.max(1, tabs.length);
    const gap = count <= 4 ? 3 : 2;
    const tabW = (w - gap * (count - 1)) / count;
    for (let i = 0; i < count; i++) {
      const t = tabs[i];
      const tx = Math.round(x + i * (tabW + gap));
      const tw = i === count - 1 ? Math.round(x + w - tx) : Math.round(tabW);
      const btnId = `${idPrefix}${t.id}`;
      const isAct = t.id === activeId;
      this.buttons.push({ id: btnId, x: tx, y, w: tw, h });
      const isPr = this.isButtonPressed(btnId);
      const isHov = this.hoveredButtonId === btnId;
      const tabCol = t.color || UI_PALETTE.cyan;

      ctx.save();
      if (isAct || isPr) {
        this._applyGlow(ctx, _hexToRgba(tabCol, 0.42), 10);
      }
      if (typeof ctx.createLinearGradient === 'function') {
        const tg = ctx.createLinearGradient(tx, y, tx, y + h);
        tg.addColorStop(0, _hexToRgba(tabCol, isAct ? 0.30 : isHov ? 0.14 : 0.08));
        tg.addColorStop(1, isAct ? 'rgba(10, 22, 44, 0.96)' : 'rgba(8, 15, 30, 0.92)');
        ctx.fillStyle = tg;
      } else {
        ctx.fillStyle = isAct ? _hexToRgba(tabCol, 0.22) : 'rgba(10, 17, 32, 0.90)';
      }
      ctx.strokeStyle = isAct || isPr ? tabCol : _hexToRgba(tabCol, isHov ? 0.65 : 0.38);
      ctx.lineWidth = isAct || isPr ? 1.7 : 1.1;
      this._drawChamferRect(ctx, tx, y, tw, h, Math.min(7, Math.floor(h * 0.24)));
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.stroke();

      // Subtle top inner rim highlight on active tab
      if (isAct) {
        ctx.fillStyle = tabCol;
        ctx.fillRect(tx + 8, y + h - 2.5, tw - 16, 2);
      }

      const lbl = compactLabels && t.short ? t.short : (t.label || t.short || '');
      const textCol = isAct || isPr ? '#ffffff' : _hexToRgba(tabCol, 0.92);
      const showIcon = tw >= 58 && t.icon;
      const centerX = tx + tw / 2;
      if (showIcon) {
        this._drawTabGlyphIcon(ctx, t.icon, tx + Math.min(16, tw * 0.18), y + h / 2, Math.min(6.6, h * 0.24), isAct ? '#ffffff' : tabCol);
      }
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = textCol;
      this._drawFittedText(
        ctx,
        lbl,
        showIcon ? centerX + 7 : centerX,
        y + h / 2 + 0.5,
        tw - (showIcon ? 24 : 8),
        { weight: isAct ? 900 : 800, maxSize: fontSize, minSize: 7.0, fontType: 'display' }
      );

      if (t.badgeDot) {
        ctx.fillStyle = UI_PALETTE.emerald;
        ctx.beginPath();
        ctx.arc(tx + tw - 8, y + 7, 3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  _drawDeltaPillBadge(ctx, x, y, w, h, text, col = UI_PALETTE.emerald) {
    ctx.save();
    ctx.fillStyle = _hexToRgba(col, 0.16);
    ctx.strokeStyle = _hexToRgba(col, 0.65);
    ctx.lineWidth = 1;
    ctx.beginPath();
    this._drawRoundedRect(ctx, x, y, w, h, 4);
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = col;
    this._drawFittedText(ctx, text, x + w / 2, y + h / 2 + 0.5, w - 6, {
      weight: 800,
      maxSize: Math.max(7.2, h * 0.54),
      minSize: 6.2,
      fontType: 'mono',
    });
    ctx.restore();
  }

  _drawModuleVectorIcon(ctx, cat, modId, cx, cy, size, accent = UI_PALETTE.cyan) {
    const s = Math.max(10, size * 0.44);
    ctx.save();
    // Dark chamfered steel module socket box
    const boxR = Math.round(size * 0.48);
    if (typeof ctx.createLinearGradient === 'function') {
      const bg = ctx.createLinearGradient(cx - boxR, cy - boxR, cx + boxR, cy + boxR);
      bg.addColorStop(0, 'rgba(20, 32, 54, 0.96)');
      bg.addColorStop(1, 'rgba(7, 13, 25, 0.96)');
      ctx.fillStyle = bg;
    } else {
      ctx.fillStyle = 'rgba(11, 20, 38, 0.96)';
    }
    ctx.strokeStyle = _hexToRgba(accent, 0.42);
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    this._drawRoundedRect(ctx, cx - boxR, cy - boxR, boxR * 2, boxR * 2, 6);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = '#94a3b8';
    ctx.fillStyle = '#334155';
    ctx.lineWidth = 1.3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (cat === 'weapons') {
      if (modId === 'heavy_cannon') {
        // Chunky Plasma Barrel + glowing cyan bore
        ctx.fillStyle = '#475569';
        ctx.fillRect(cx - s * 0.8, cy - s * 0.34, s * 1.15, s * 0.68);
        ctx.strokeRect(cx - s * 0.8, cy - s * 0.34, s * 1.15, s * 0.68);
        ctx.fillStyle = '#38e8ff';
        ctx.beginPath();
        ctx.arc(cx + s * 0.48, cy, s * 0.34, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#e0f7ff';
        ctx.beginPath();
        ctx.arc(cx + s * 0.48, cy, s * 0.16, 0, Math.PI * 2);
        ctx.fill();
      } else if (modId === 'twin_linked') {
        // Twin parallel cyan plasma barrels
        for (const oy of [-s * 0.3, s * 0.3]) {
          ctx.fillStyle = '#334155';
          ctx.fillRect(cx - s * 0.78, cy + oy - s * 0.17, s * 1.1, s * 0.34);
          ctx.fillStyle = '#38f2ff';
          ctx.fillRect(cx + s * 0.28, cy + oy - s * 0.13, s * 0.5, s * 0.26);
        }
      } else if (modId === 'spread_shot') {
        // Tri-barrel rotary vulcan fan
        for (const ang of [-0.28, 0, 0.28]) {
          ctx.save();
          ctx.translate(cx - s * 0.25, cy);
          ctx.rotate(ang);
          ctx.fillStyle = '#475569';
          ctx.fillRect(0, -s * 0.14, s * 1.05, s * 0.28);
          ctx.fillStyle = '#cbd5e1';
          ctx.fillRect(s * 0.88, -s * 0.14, s * 0.18, s * 0.28);
          ctx.restore();
        }
      } else if (modId === 'rail_lance') {
        // Charged blue railgun emitter with glowing energy core
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(cx - s * 0.85, cy - s * 0.36, s * 0.9, s * 0.72);
        ctx.strokeStyle = '#60a5fa';
        ctx.strokeRect(cx - s * 0.85, cy - s * 0.36, s * 0.9, s * 0.72);
        ctx.fillStyle = '#38e8ff';
        ctx.fillRect(cx - s * 0.05, cy - s * 0.14, s * 0.92, s * 0.28);
        ctx.strokeStyle = '#bae6fd';
        ctx.beginPath();
        ctx.moveTo(cx + s * 0.05, cy - s * 0.42);
        ctx.lineTo(cx + s * 0.82, cy - s * 0.42);
        ctx.moveTo(cx + s * 0.05, cy + s * 0.42);
        ctx.lineTo(cx + s * 0.82, cy + s * 0.42);
        ctx.stroke();
      } else {
        // Twin Vulcan auto-cannons
        ctx.fillStyle = '#475569';
        ctx.fillRect(cx - s * 0.8, cy - s * 0.34, s * 0.75, s * 0.68);
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(cx - s * 0.05, cy - s * 0.26, s * 0.85, s * 0.18);
        ctx.fillRect(cx - s * 0.05, cy + s * 0.08, s * 0.85, s * 0.18);
      }
    } else if (cat === 'dash') {
      // Twin thruster / warp chevrons
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2;
      for (const ox of [-s * 0.28, s * 0.24]) {
        ctx.beginPath();
        ctx.moveTo(cx + ox - s * 0.22, cy - s * 0.42);
        ctx.lineTo(cx + ox + s * 0.22, cy);
        ctx.lineTo(cx + ox - s * 0.22, cy + s * 0.42);
        ctx.stroke();
      }
    } else if (cat === 'passives') {
      // Microchip / armor core motif
      ctx.strokeStyle = accent;
      ctx.strokeRect(cx - s * 0.5, cy - s * 0.5, s, s);
      ctx.fillStyle = _hexToRgba(accent, 0.45);
      ctx.fillRect(cx - s * 0.26, cy - s * 0.26, s * 0.52, s * 0.52);
    } else if (cat === 'atomCore') {
      // Glowing orbital atom reactor
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(cx, cy, s * 0.24, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = accent;
      ctx.beginPath();
      ctx.ellipse(cx, cy, s * 0.78, s * 0.28, 0.55, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(cx, cy, s * 0.78, s * 0.28, -0.55, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      // Store crate / gem
      ctx.strokeStyle = accent;
      ctx.fillStyle = _hexToRgba(accent, 0.28);
      ctx.beginPath();
      ctx.moveTo(cx, cy - s * 0.7);
      ctx.lineTo(cx + s * 0.65, cy);
      ctx.lineTo(cx, cy + s * 0.7);
      ctx.lineTo(cx - s * 0.65, cy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawFleetDockBay(ctx, x, y, w, h, game, pal, shipCol, shipClassCfg, loadout) {
    const nowOrb = (typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.001;
    ctx.save();
    // Clip strictly to Hangar Dock Viewport
    ctx.beginPath();
    this._drawRoundedRect(ctx, x, y, w, h, 8);
    ctx.clip();

    // 1. Industrial steel bay walls + star-viewport window backdrop
    if (typeof ctx.createLinearGradient === 'function') {
      const bg = ctx.createLinearGradient(x, y, x, y + h);
      bg.addColorStop(0, '#0a1220');
      bg.addColorStop(0.58, '#101d32');
      bg.addColorStop(1, '#080e1a');
      ctx.fillStyle = bg;
    } else {
      ctx.fillStyle = '#0e1829';
    }
    ctx.fillRect(x, y, w, h);

    // Open orbital window center-right revealing starfield
    const winW = w * 0.56;
    const winH = h * 0.58;
    const winX = x + (w - winW) * 0.5;
    const winY = y + 6;
    ctx.fillStyle = '#030814';
    ctx.fillRect(winX, winY, winW, winH);
    ctx.fillStyle = 'rgba(226, 244, 255, 0.75)';
    for (let sIdx = 0; sIdx < 14; sIdx++) {
      const sx = winX + ((sIdx * 53 + 17) % Math.max(20, Math.floor(winW)));
      const sy = winY + ((sIdx * 31 + 9) % Math.max(16, Math.floor(winH * 0.75)));
      ctx.fillRect(sx, sy, (sIdx % 3 === 0 ? 2 : 1), (sIdx % 3 === 0 ? 2 : 1));
    }

    // Steel bulkhead girders flanking window + robotic dock gantry arm
    ctx.fillStyle = '#182438';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w * 0.24, y);
    ctx.lineTo(x + w * 0.16, y + h * 0.65);
    ctx.lineTo(x, y + h * 0.65);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x + w, y);
    ctx.lineTo(x + w * 0.76, y);
    ctx.lineTo(x + w * 0.84, y + h * 0.65);
    ctx.lineTo(x + w, y + h * 0.65);
    ctx.closePath();
    ctx.fill();

    // Overhead crane & robotic arm silhouette
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
    ctx.lineWidth = Math.max(2, h * 0.032);
    ctx.beginPath();
    ctx.moveTo(x + w * 0.12, y + h * 0.56);
    ctx.lineTo(x + w * 0.18, y + h * 0.28);
    ctx.lineTo(x + w * 0.27, y + h * 0.36);
    ctx.moveTo(x + w * 0.92, y + h * 0.16);
    ctx.lineTo(x + w * 0.82, y + h * 0.16);
    ctx.lineTo(x + w * 0.82, y + h * 0.38);
    ctx.stroke();

    // Holographic blue CAD wireframe screens beside ship
    ctx.strokeStyle = 'rgba(56, 232, 255, 0.32)';
    ctx.fillStyle = 'rgba(14, 116, 144, 0.14)';
    ctx.lineWidth = 1;
    const hW = Math.min(54, w * 0.16);
    const hH = Math.min(24, h * 0.24);
    ctx.fillRect(x + w * 0.26, y + h * 0.16, hW, hH);
    ctx.strokeRect(x + w * 0.26, y + h * 0.16, hW, hH);
    ctx.fillRect(x + w * 0.68, y + h * 0.2, hW * 0.85, hH * 0.82);
    ctx.strokeRect(x + w * 0.68, y + h * 0.2, hW * 0.85, hH * 0.82);

    // 2. Perspective steel floorplates & illuminated circular landing dock ring
    const floorY = y + h * 0.64;
    ctx.fillStyle = '#0f1726';
    ctx.fillRect(x, floorY, w, h - (floorY - y));
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.22)';
    ctx.lineWidth = 1;
    for (let g = -2; g <= 2; g++) {
      ctx.beginPath();
      ctx.moveTo(x + w * 0.5 + g * (w * 0.12), floorY);
      ctx.lineTo(x + w * 0.5 + g * (w * 0.28), y + h);
      ctx.stroke();
    }

    const shipCx = x + w * 0.5;
    const padY = y + h * 0.77;
    const ringRx = Math.min(w * 0.32, 116);
    const ringRy = Math.max(10, h * 0.14);
    ctx.strokeStyle = _hexToRgba(shipCol || '#38e8ff', 0.45);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(shipCx, padY, ringRx, ringRy, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.28)';
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.ellipse(shipCx, padY, ringRx * 0.72, ringRy * 0.68, 0, nowOrb * 0.5, nowOrb * 0.5 + Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Soft exhaust glow behind docked craft
    if (typeof ctx.createRadialGradient === 'function') {
      const eg = ctx.createRadialGradient(shipCx + ringRx * 0.38, y + h * 0.48, 2, shipCx + ringRx * 0.38, y + h * 0.48, 36);
      eg.addColorStop(0, _hexToRgba(shipCol || '#38e8ff', 0.55));
      eg.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = eg;
      ctx.beginPath();
      ctx.arc(shipCx + ringRx * 0.38, y + h * 0.48, 36, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3. Docked Player Ship in 3/4 Isometric Dock View
    const shipCy = y + h * 0.48;
    const spriteSpan = Math.min(w * 0.36, h * 0.76, 116);
    ctx.save();
    ctx.globalAlpha = 0.18;
    ctx.translate(shipCx, padY - 2);
    ctx.scale(1.04, -0.28);
    if (!this._drawCombatSprite(ctx, `hero-${game.player?.skin || 'cyan'}`, 0, 0, spriteSpan, spriteSpan, Math.PI * 0.48, false)) {
      this._drawArmoredFighter(ctx, shipCol, pal, spriteSpan / 70, true, { roll: 0.22, pitch: 0.2, gearDown: true, shipClass: game.shipIdentityId || 'interceptor' });
    }
    ctx.restore();

    ctx.save();
    ctx.translate(shipCx, shipCy + Math.sin(nowOrb * 2.1) * 2.2);
    ctx.transform(1.12, -0.14, 0.2, 0.82, 0, 0);
    if (!this._drawCombatSprite(ctx, `hero-${game.player?.skin || 'cyan'}`, 0, 0, spriteSpan, spriteSpan, Math.PI * 0.48, false)) {
      this._drawArmoredFighter(ctx, shipCol, pal, spriteSpan / 66, true, {
        roll: Math.sin(nowOrb * 1.1) * 0.22,
        pitch: 0.24,
        gearDown: true,
        shipClass: game.shipIdentityId || 'interceptor',
        bossStacks: game.player?.bossKillPowerStacks || 0,
        weaponMod: loadout?.weapon || 'standard',
      });
    }
    ctx.restore();

    // Hovering Target Drone + Test-fire bolts & live DPS readout inside Dock Bay
    const droneT = nowOrb;
    const droneX = Math.min(x + w - 26, shipCx + Math.min(110, w * 0.30));
    const droneY = shipCy + Math.sin(droneT * 2.5) * 8;
    const droneFlash = (game.hangarPreviewHitFlash || 0) > 0;
    ctx.save();
    ctx.translate(droneX, droneY);
    ctx.fillStyle = droneFlash ? '#ffffff' : 'rgba(255, 56, 92, 0.24)';
    ctx.strokeStyle = droneFlash ? '#fde047' : '#ff5277';
    ctx.lineWidth = 1.4;
    this._drawHexagonPath(ctx, 0, 0, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = droneFlash ? '#ffffff' : '#ff385c';
    ctx.beginPath();
    ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (Array.isArray(game.hangarPreviewHits) && game.hangarPreviewHits.length > 0) {
      ctx.save();
      for (const ph of game.hangarPreviewHits) {
        const hx = shipCx + Math.min(w * 0.36, ph.ox || 0);
        const hy = shipCy + (ph.oy || 0) * 0.5;
        ctx.globalAlpha = Math.max(0, Math.min(1, ph.life * 3.6));
        ctx.fillStyle = ph.color || '#fde047';
        ctx.beginPath();
        ctx.arc(hx, hy, 2.2, 0, Math.PI * 2);
        ctx.fill();
        if (ph.dmgLabel) {
          ctx.font = `900 9.5px ${UI_FONTS.mono}`;
          ctx.textAlign = 'center';
          ctx.fillStyle = '#fde047';
          ctx.fillText(ph.dmgLabel, hx, hy - 12);
        }
      }
      ctx.restore();
    }

    if (Array.isArray(game.hangarPreviewBolts) && game.hangarPreviewBolts.length > 0) {
      ctx.save();
      for (const pb of game.hangarPreviewBolts) {
        ctx.fillStyle = pb.color || '#38e8ff';
        ctx.beginPath();
        ctx.arc(shipCx + (pb.ox || 0), shipCy + (pb.oy || 0) * 0.5, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  _drawFleetFooterBar(ctx, items, cx, y, maxW, h) {
    const gap = maxW < 380 ? 5 : 8;
    const count = Math.max(1, items.length);
    const btnW = Math.min(180, Math.floor((maxW - gap * (count - 1)) / count));
    const totalW = btnW * count + gap * (count - 1);
    const x0 = Math.floor(cx - totalW / 2);
    const fSize = maxW < 360 ? 8.8 : (h <= 28 ? 9.5 : 10.6);
    for (let i = 0; i < count; i++) {
      const it = items[i];
      const bx = x0 + i * (btnW + gap);
      this._drawButton(ctx, it.id, bx, y, btnW, h, it.label, it.color || UI_PALETTE.cyan, {
        variant: it.variant || 'secondary',
        fontSize: fSize,
        radius: 8,
      });
      if (it.icon === 'play' && btnW >= 96) {
        ctx.save();
        ctx.fillStyle = it.variant === 'solid_cyan' || it.variant === 'primary' ? '#04101f' : '#ffffff';
        const px = bx + 11;
        const py = y + h * 0.5;
        ctx.beginPath();
        ctx.moveTo(px - 3, py - 4);
        ctx.lineTo(px + 4, py);
        ctx.lineTo(px - 3, py + 4);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }
  }

  _drawFittedText(
    ctx,
    text,
    x,
    y,
    maxWidth,
    {
      weight = 700,
      maxSize = 12,
      minSize = 6.8,
      fontType = 'display',
      fontFamily = null,
      tracking = null,
      textShadow = null,
    } = {}
  ) {
    let str = String(text ?? '');
    const safeMaxW = Math.max(16, Number(maxWidth) || 100);
    const resolvedFamily = fontFamily || UI_FONTS[fontType] || UI_FONTS.display;
    const effectiveTracking = tracking || (fontType === 'display' && weight >= 800 ? '0.45px' : null);
    const hasLetterSpacing = typeof ctx.letterSpacing === 'string';
    if (hasLetterSpacing && effectiveTracking) {
      ctx.letterSpacing = effectiveTracking;
    }
    const largeScale = Storage.getLargeText?.() ? 1.22 : 1.0;
    const isMinExplicitSmall = minSize <= 6.8;
    const readableFloor = isMinExplicitSmall ? minSize : (safeMaxW >= 140 ? 9.5 : 8.2);
    const effectiveMinSize = Math.max(minSize, largeScale > 1 ? 10.2 : readableFloor);
    const startSize = Math.max(effectiveMinSize, Math.round(maxSize * largeScale * 10) / 10);
    let size = startSize;
    ctx.font = `${weight} ${size}px ${resolvedFamily}`;
    if (typeof ctx.measureText === 'function') {
      const measured = ctx.measureText(str).width;
      if (measured > safeMaxW && measured > 0) {
        size = Math.max(effectiveMinSize, Math.floor(size * (safeMaxW / measured) * 10) / 10);
        ctx.font = `${weight} ${size}px ${resolvedFamily}`;
        const afterShrinkW = ctx.measureText(str).width;
        const isFontAwareMeasure = afterShrinkW < measured * 0.99;
        const estAtMinW = isFontAwareMeasure ? afterShrinkW : measured * (size / Math.max(1, startSize));
        // Avoid horizontal fillText compression blur when text still exceeds container at minSize
        if (estAtMinW > safeMaxW && str.length > 3) {
          let lo = 1;
          let hi = str.length;
          let best = str.slice(0, 1) + '…';
          while (lo <= hi) {
            const mid = (lo + hi) >> 1;
            const cand = `${str.slice(0, mid).trimEnd()}…`;
            const rawCandW = ctx.measureText(cand).width;
            const candW = isFontAwareMeasure ? rawCandW : rawCandW * (size / Math.max(1, startSize));
            if (candW <= safeMaxW) {
              best = cand;
              lo = mid + 1;
            } else {
              hi = mid - 1;
            }
          }
          str = best;
        }
      }
    }
    const rx = Math.round(x);
    const ry = Math.round(y);
    const prevBlur = ctx.shadowBlur || 0;
    if (prevBlur > 0) ctx.shadowBlur = 0;
    if (textShadow) {
      const prevStyle = ctx.fillStyle;
      ctx.fillStyle = textShadow;
      ctx.fillText(str, rx, ry + 1, safeMaxW);
      ctx.fillStyle = prevStyle;
    }
    ctx.fillText(str, rx, ry, safeMaxW);
    if (prevBlur > 0) ctx.shadowBlur = prevBlur;
    if (hasLetterSpacing && effectiveTracking) {
      ctx.letterSpacing = '0px';
    }
  }

  _drawChamferRect(ctx, x, y, w, h, cut = 8) {
    const c = Math.max(0, Math.min(cut, Math.abs(w) * 0.28, Math.abs(h) * 0.44));
    ctx.beginPath();
    ctx.moveTo(x + c, y);
    ctx.lineTo(x + w - c, y);
    ctx.lineTo(x + w, y + c);
    ctx.lineTo(x + w, y + h - c);
    ctx.lineTo(x + w - c, y + h);
    ctx.lineTo(x + c, y + h);
    ctx.lineTo(x, y + h - c);
    ctx.lineTo(x, y + c);
    ctx.closePath();
  }

  _drawRoundedRect(ctx, x, y, w, h, r = 0) {
    if (typeof ctx.beginPath === 'function') {
      ctx.beginPath();
    }
    if (typeof ctx.roundRect === 'function') {
      try {
        ctx.roundRect(x, y, w, h, r);
        return;
      } catch (_) { }
    }
    const radius = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }

  _getSafeTopInset(desktopDefault = 12) {
    if (this.width >= 760 && this.height >= 520) return desktopDefault;
    let inset = this.height < 420 ? 46 : 54;
    const rect = this._getHudControlsRect();
    if (rect && rect.height > 0 && rect.bottom > 0 && rect.bottom <= 96) {
      inset = Math.max(inset, Math.ceil(rect.bottom) + 6);
    }
    return inset;
  }

  _getSafeBottomInset(desktopDefault = 10) {
    let inset = desktopDefault;
    if (typeof document !== 'undefined' && typeof getComputedStyle === 'function') {
      try {
        const raw = getComputedStyle(document.documentElement)?.getPropertyValue('--ad-safe-bottom');
        const parsed = parseFloat(raw);
        if (Number.isFinite(parsed) && parsed > 0) {
          inset = Math.max(inset, Math.ceil(parsed));
        }
      } catch (_) { }
    }
    if (this._isTouchPlatform() && this.height >= 500) {
      inset = Math.max(inset, 16);
    }
    return inset;
  }

  _drawShipHologramStage(ctx, game, stageCx, stageCy, ringR, opts = {}) {
    const nowOrb = (typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.0014;
    const loadout = Storage.getHangarLoadout?.() || { weapon: 'standard', dash: 'standard_phase', passives: [], atomCore: 'standard_atom' };
    const catalog = Storage.HANGAR_CATALOG || { weapons: [], dash: [], passives: [], atomCore: [] };
    const hoveredSkinKey = this.hoveredButtonId?.startsWith('skin_') ? this.hoveredButtonId.replace('skin_', '') : null;
    const activeSkinKey = (hoveredSkinKey && SKIN_PALETTES[hoveredSkinKey]) ? hoveredSkinKey : (game.player?.skin || 'cyan');
    const titlePal = SKIN_PALETTES[activeSkinKey] || SKIN_PALETTES.cyan;
    const skCol = titlePal.main;
    const shipIdentity = SHIP_IDENTITIES[game.shipIdentityId || 'interceptor'] || SHIP_IDENTITIES.interceptor;
    const rankLevel = Storage.getPilotRank?.()?.rank || 1;
    const rankPulse = 0.5 + 0.5 * Math.sin(nowOrb * (1.5 + rankLevel * 0.25));

    ctx.save();
    if (opts.alpha !== undefined && opts.alpha < 1) {
      ctx.globalAlpha = opts.alpha;
    }
    if (typeof ctx.createRadialGradient === 'function') {
      const pg = ctx.createRadialGradient(stageCx, stageCy, 8, stageCx, stageCy, ringR);
      pg.addColorStop(0, _hexToRgba(skCol, 0.28 + 0.06 * rankPulse));
      pg.addColorStop(0.55, 'rgba(56, 189, 248, 0.12)');
      pg.addColorStop(1, 'rgba(10, 14, 34, 0)');
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.arc(stageCx, stageCy, ringR, 0, Math.PI * 2);
      ctx.fill();
    }
    // Outer orbital scanner ring (pulses subtly with Pilot Rank) + inner counter-rotating tactical arc
    ctx.strokeStyle = _hexToRgba(skCol, 0.26 + 0.18 * rankPulse);
    ctx.lineWidth = 1.4 + rankLevel * 0.2;
    ctx.beginPath();
    ctx.arc(stageCx, stageCy, ringR, 0, Math.PI * 2);
    ctx.stroke();

    // Subtle idle engine particles drifting below the ship
    if (!this.performanceMode) {
      for (let ep = 0; ep < 4; ep++) {
        const epProg = ((nowOrb * 1.4 + ep * 0.25) % 1);
        const epY = stageCy + 18 + epProg * 34;
        const epX = stageCx + Math.sin(nowOrb * 3 + ep * 1.7) * 5;
        ctx.fillStyle = _hexToRgba(skCol, (1 - epProg) * 0.55);
        ctx.beginPath();
        ctx.arc(epX, epY, Math.max(1.2, 3.2 * (1 - epProg)), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.strokeStyle = _hexToRgba(skCol, 0.45);
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(stageCx, stageCy, ringR * 0.90, -nowOrb * 0.7, -nowOrb * 0.7 + Math.PI * 0.85);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(251, 191, 36, 0.48)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(stageCx, stageCy, ringR * 0.76, nowOrb, nowOrb + Math.PI * 1.35);
    ctx.stroke();

    ctx.strokeStyle = _hexToRgba(skCol, 0.55);
    ctx.lineWidth = 1.4;
    for (let t = 0; t < 4; t++) {
      const ta = t * Math.PI * 0.5 + nowOrb * 0.25;
      ctx.beginPath();
      ctx.moveTo(stageCx + Math.cos(ta) * (ringR - 4), stageCy + Math.sin(ta) * (ringR - 4));
      ctx.lineTo(stageCx + Math.cos(ta) * (ringR + 5), stageCy + Math.sin(ta) * (ringR + 5));
      ctx.stroke();
    }

    if (opts.showLabel) {
      const wName = (catalog.weapons?.find((m) => m.id === loadout.weapon) || catalog.weapons?.[0])?.name || 'STANDARD BURST';
      const aName = (catalog.atomCore?.find((m) => m.id === loadout.atomCore) || catalog.atomCore?.[0])?.name || 'STANDARD CORE';
      ctx.textAlign = 'center';
      ctx.fillStyle = shipIdentity.accent || UI_PALETTE.emerald;
      this._drawFittedText(
        ctx,
        `${shipIdentity.name} CLASS  •  ${wName}  •  ${aName}`,
        stageCx,
        stageCy - ringR - 18,
        opts.labelMaxW || 240,
        { weight: 800, maxSize: 10.5, fontType: 'display' }
      );
    }

    ctx.translate(stageCx, stageCy + Math.sin(nowOrb * 1.6) * 5);
    ctx.rotate(-Math.PI * 0.5);
    this._drawArmoredFighter(
      ctx,
      skCol,
      titlePal,
      opts.shipScale || 1.4,
      false,
      { roll: Math.sin(nowOrb) * 0.22, pitch: 0.14, shipClass: game.shipIdentityId || 'interceptor', bossStacks: game.player?.bossKillPowerStacks || 0 }
    );
    ctx.restore();
  }

  _drawGlassPanel(ctx, x, y, w, h, accent = UI_PALETTE.cyan) {
    const hcUi = Boolean(Storage.getHighContrastShots?.());
    ctx.save();
    if (this._isGlowEnabled() && !hcUi) {
      ctx.shadowColor = 'rgba(2, 6, 23, 0.72)';
      ctx.shadowBlur = 24;
      ctx.shadowOffsetY = 8;
    }
    if (hcUi) {
      ctx.fillStyle = 'rgba(2, 6, 18, 0.98)';
    } else if (typeof ctx.createLinearGradient === 'function') {
      const grad = ctx.createLinearGradient(x, y, x, y + h);
      grad.addColorStop(0, UI_PALETTE.panelTop);
      grad.addColorStop(0.55, UI_PALETTE.panelMid);
      grad.addColorStop(1, UI_PALETTE.panelBot);
      ctx.fillStyle = grad;
    } else {
      ctx.fillStyle = UI_PALETTE.panelMid;
    }
    ctx.strokeStyle = hcUi ? '#e2e8f0' : _hexToRgba(accent, 0.32);
    ctx.lineWidth = hcUi ? 1.85 : 1.35;
    this._drawChamferRect(ctx, x, y, w, h, 14);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.stroke();

    // Subtle sci-fi horizontal micro-scan texture inside command panels
    if (!hcUi && h >= 120) {
      ctx.save();
      this._drawChamferRect(ctx, x + 2, y + 2, w - 4, h - 4, 12);
      ctx.clip();
      ctx.fillStyle = 'rgba(125, 211, 252, 0.024)';
      for (let sy = y + 8; sy < y + h - 8; sy += 6) {
        ctx.fillRect(x + 4, sy, w - 8, 1);
      }
      // Faint inner recessed hairline bevel
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
      ctx.lineWidth = 1;
      this._drawChamferRect(ctx, x + 3.5, y + 3.5, w - 7, h - 7, 11);
      ctx.stroke();
      ctx.restore();
    }

    // Multi-spectrum cabinet side-rail accents matching Tactical Pause & Hangar docks
    if (!hcUi && h >= 140) {
      const railH = Math.max(24, Math.floor(h * 0.16));
      ctx.fillStyle = 'rgba(56, 242, 255, 0.72)';
      ctx.fillRect(x + 1.8, y + 48, 2.4, railH);
      ctx.fillStyle = 'rgba(232, 121, 249, 0.64)';
      ctx.fillRect(x + w - 4.2, y + 48, 2.4, railH);
      ctx.fillStyle = 'rgba(66, 255, 158, 0.48)';
      ctx.fillRect(x + 1.8, y + h - 48 - railH * 0.6, 2.4, railH * 0.6);
      ctx.fillRect(x + w - 4.2, y + h - 48 - railH * 0.6, 2.4, railH * 0.6);
    }

    // Subtle top glass specular rim + luminous aerospace crown bar
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + 18, y + 1.2);
    ctx.lineTo(x + w - 18, y + 1.2);
    ctx.stroke();
    ctx.fillStyle = _hexToRgba(accent, 0.65);
    ctx.fillRect(x + Math.floor(w * 0.5) - 28, y + 2, 56, 2.2);

    // Clean crisp chamfered accent corner brackets
    const bl = 11;
    ctx.strokeStyle = _hexToRgba(accent, 0.72);
    ctx.lineWidth = 1.65;
    ctx.beginPath();
    // Top-left
    ctx.moveTo(x + 1.5, y + 14 + bl);
    ctx.lineTo(x + 1.5, y + 14);
    ctx.lineTo(x + 14, y + 1.5);
    ctx.lineTo(x + 14 + bl, y + 1.5);
    // Top-right
    ctx.moveTo(x + w - 14 - bl, y + 1.5);
    ctx.lineTo(x + w - 14, y + 1.5);
    ctx.lineTo(x + w - 1.5, y + 14);
    ctx.lineTo(x + w - 1.5, y + 14 + bl);
    // Bottom-left
    ctx.moveTo(x + 1.5, y + h - 14 - bl);
    ctx.lineTo(x + 1.5, y + h - 14);
    ctx.lineTo(x + 14, y + h - 1.5);
    ctx.lineTo(x + 14 + bl, y + h - 1.5);
    // Bottom-right
    ctx.moveTo(x + w - 14 - bl, y + h - 1.5);
    ctx.lineTo(x + w - 14, y + h - 1.5);
    ctx.lineTo(x + w - 1.5, y + h - 14);
    ctx.lineTo(x + w - 1.5, y + h - 14 - bl);
    ctx.stroke();
    ctx.restore();
  }

  triggerPauseTabSlide(nextTab, prevTab) {
    if (Storage.getReducedMotion?.()) {
      this._pauseTabSlide = 0;
      return;
    }
    const order = ['loadout', 'controls', 'audiovfx'];
    const ni = order.indexOf(nextTab);
    const pi = order.indexOf(prevTab);
    const dir = (ni >= 0 && pi >= 0 && ni !== pi) ? (ni > pi ? 1 : -1) : 1;
    this._pauseTabSlide = dir * 16;
  }

  getResponsiveTier() {
    const w = Math.max(320, this.width || 1280);
    const h = Math.max(240, this.height || 720);
    if (w <= 410) return 'phone-sm';
    if (w <= 768) return 'phone';
    if (w <= 1024) return 'tablet';
    return 'desktop';
  }

  _isTouchPlatform() {
    return (
      typeof window !== 'undefined' &&
      (('ontouchstart' in window) ||
        (typeof navigator !== 'undefined' && (navigator.maxTouchPoints || 0) > 0))
    );
  }

  _drawButton(ctx, id, x, y, w, h, label, color, opts = {}) {
    if (!opts.skipHit) {
      this.buttons.push({ id, x, y, w, h, ...(opts.hitPad != null ? { hitPad: opts.hitPad } : {}) });
    }
    const isHovered = this.hoveredButtonId === id;
    const isPressed = this.isButtonPressed(id);
    const isDisabled = Boolean(opts.disabled);
    const variant = opts.variant || 'default';
    const accent = color || UI_PALETTE.cyan;
    const radius = opts.radius ?? 9;
    ctx.save();

    if (isDisabled) {
      ctx.globalAlpha = 0.52;
    } else if (isPressed) {
      const mcx = x + w * 0.5;
      const mcy = y + h * 0.5;
      ctx.translate(mcx, mcy);
      ctx.scale(0.968, 0.968);
      ctx.translate(-mcx, -mcy);
    }

    let fillCol = isHovered || isPressed ? 'rgba(24, 42, 78, 0.96)' : 'rgba(13, 23, 46, 0.90)';
    let strokeCol = isPressed ? '#ffffff' : _hexToRgba(accent, isHovered ? 0.92 : 0.62);
    let textCol = isHovered || isPressed ? '#ffffff' : UI_PALETTE.textMain;
    let lineW = isHovered || isPressed ? 1.8 : 1.25;

    if (variant === 'solid_red') {
      if (typeof ctx.createLinearGradient === 'function') {
        const g = ctx.createLinearGradient(x, y, x, y + h);
        g.addColorStop(0, isHovered || isPressed ? '#fb7185' : '#ef4444');
        g.addColorStop(1, isHovered || isPressed ? '#dc2626' : '#991b1b');
        fillCol = g;
      } else {
        fillCol = isHovered || isPressed ? '#fb7185' : '#dc2626';
      }
      strokeCol = isPressed ? '#ffffff' : '#fca5a5';
      textCol = '#ffffff';
      lineW = isHovered || isPressed ? 2.0 : 1.5;
      this._applyGlow(ctx, 'rgba(239, 68, 68, 0.45)', isHovered || isPressed ? 16 : 9);
    } else if (variant === 'solid_cyan' || variant === 'primary') {
      if (typeof ctx.createLinearGradient === 'function') {
        const g = ctx.createLinearGradient(x, y, x, y + h);
        g.addColorStop(0, isHovered || isPressed ? '#7df9ff' : '#38e8ff');
        g.addColorStop(1, isHovered || isPressed ? '#38bdf8' : '#0284c7');
        fillCol = g;
      } else {
        fillCol = isHovered || isPressed ? '#7df9ff' : '#38e8ff';
      }
      strokeCol = isPressed ? '#ffffff' : '#bae6fd';
      textCol = '#04101f';
      lineW = isHovered || isPressed ? 1.9 : 1.4;
      this._applyGlow(ctx, 'rgba(56, 189, 248, 0.45)', isHovered || isPressed ? 16 : 9);
    } else if (variant === 'active' || variant === 'tab_active') {
      if (typeof ctx.createLinearGradient === 'function') {
        const g = ctx.createLinearGradient(x, y, x, y + h);
        g.addColorStop(0, _hexToRgba(accent, isHovered || isPressed ? 0.34 : 0.25));
        g.addColorStop(1, _hexToRgba(accent, isHovered || isPressed ? 0.18 : 0.11));
        fillCol = g;
      } else {
        fillCol = _hexToRgba(accent, 0.22);
      }
      strokeCol = isPressed ? '#ffffff' : accent;
      textCol = '#ffffff';
      lineW = isHovered || isPressed ? 1.9 : 1.5;
      this._applyGlow(ctx, _hexToRgba(accent, 0.35), isHovered || isPressed ? 12 : 6);
    } else if (variant === 'off' || variant === 'tab_inactive' || variant === 'secondary') {
      const hcBtn = Boolean(Storage.getHighContrastShots?.());
      fillCol = isHovered || isPressed ? 'rgba(26, 38, 62, 0.92)' : (hcBtn ? 'rgba(8, 14, 28, 0.95)' : 'rgba(12, 20, 38, 0.78)');
      strokeCol = isPressed ? '#bae6fd' : hcBtn ? '#cbd5e1' : isHovered ? 'rgba(148, 163, 184, 0.55)' : 'rgba(148, 163, 184, 0.22)';
      textCol = isHovered || isPressed || hcBtn ? '#f8fafc' : '#cbd5e1';
      lineW = hcBtn ? 1.5 : 1.1;
    } else if (variant === 'solid_green') {
      if (typeof ctx.createLinearGradient === 'function') {
        const g = ctx.createLinearGradient(x, y, x, y + h);
        g.addColorStop(0, isHovered || isPressed ? '#34d399' : '#16a34a');
        g.addColorStop(1, isHovered || isPressed ? '#059669' : '#064e3b');
        fillCol = g;
      } else {
        fillCol = '#15803d';
      }
      strokeCol = isPressed ? '#ffffff' : '#4ade80';
      textCol = '#ecfdf5';
      lineW = isHovered || isPressed ? 2.0 : 1.5;
      this._applyGlow(ctx, 'rgba(74, 222, 128, 0.35)', isHovered || isPressed ? 12 : 7);
    } else if (variant === 'solid_blue') {
      if (typeof ctx.createLinearGradient === 'function') {
        const g = ctx.createLinearGradient(x, y, x, y + h);
        g.addColorStop(0, isHovered || isPressed ? '#38bdf8' : '#0284c7');
        g.addColorStop(1, isHovered || isPressed ? '#0369a1' : '#0c2d5c');
        fillCol = g;
      } else {
        fillCol = '#0369a1';
      }
      strokeCol = isPressed ? '#ffffff' : '#38bdf8';
      textCol = '#f0f9ff';
      lineW = isHovered || isPressed ? 2.0 : 1.5;
      this._applyGlow(ctx, 'rgba(56, 189, 248, 0.35)', isHovered || isPressed ? 12 : 7);
    } else if (variant === 'solid_amber') {
      if (typeof ctx.createLinearGradient === 'function') {
        const g = ctx.createLinearGradient(x, y, x, y + h);
        g.addColorStop(0, isHovered || isPressed ? '#fb923c' : '#d97706');
        g.addColorStop(1, isHovered || isPressed ? '#b45309' : '#7c2d12');
        fillCol = g;
      } else {
        fillCol = '#c2410c';
      }
      strokeCol = isPressed ? '#ffffff' : '#fbbf24';
      textCol = '#fffbeb';
      lineW = isHovered || isPressed ? 2.0 : 1.5;
      this._applyGlow(ctx, 'rgba(251, 146, 60, 0.35)', isHovered || isPressed ? 12 : 7);
    } else if (variant === 'gold') {
      if (typeof ctx.createLinearGradient === 'function') {
        const g = ctx.createLinearGradient(x, y, x, y + h);
        g.addColorStop(0, isHovered || isPressed ? 'rgba(245, 158, 11, 0.34)' : 'rgba(245, 158, 11, 0.22)');
        g.addColorStop(1, 'rgba(69, 39, 6, 0.86)');
        fillCol = g;
      } else {
        fillCol = isHovered || isPressed ? 'rgba(68, 44, 12, 0.92)' : 'rgba(40, 26, 8, 0.84)';
      }
      strokeCol = isPressed ? '#ffffff' : '#fbbf24';
      textCol = isHovered || isPressed ? '#fef08a' : '#fde68a';
      lineW = isHovered || isPressed ? 1.8 : 1.4;
    } else if (isHovered || isPressed) {
      ctx.shadowColor = _hexToRgba(accent, 0.35);
      ctx.shadowBlur = 10;
    }

    ctx.fillStyle = fillCol;
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = lineW;
    if (isDisabled && typeof ctx.setLineDash === 'function') {
      ctx.setLineDash([4, 3]);
    }
    const useChamfer = w >= 72 && h >= 26 && radius < h * 0.42;
    const drawShape = () => {
      if (useChamfer) {
        this._drawChamferRect(ctx, x, y, w, h, Math.min(8, Math.max(5, Math.floor(h * 0.22))));
      } else {
        ctx.beginPath();
        this._drawRoundedRect(ctx, x, y, w, h, radius);
      }
    };
    drawShape();
    ctx.fill();
    ctx.stroke();
    if (!isDisabled && (isHovered || isPressed)) {
      ctx.save();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = isPressed ? '#ffffff' : _hexToRgba(accent, 0.55);
      ctx.lineWidth = isPressed ? 2.0 : 1.6;
      const expand = isPressed ? 3 : 2;
      if (useChamfer) {
        this._drawChamferRect(ctx, x - expand, y - expand, w + expand * 2, h + expand * 2, Math.min(10, Math.max(5, Math.floor(h * 0.22)) + expand));
      } else {
        ctx.beginPath();
        this._drawRoundedRect(ctx, x - expand, y - expand, w + expand * 2, h + expand * 2, radius + expand);
      }
      ctx.stroke();
      ctx.restore();
    }
    if (isDisabled && typeof ctx.setLineDash === 'function') {
      ctx.setLineDash([]);
    }

    // Tactile bottom 3D shadow lip for recessed depth
    if (!isDisabled && h >= 24) {
      ctx.shadowBlur = 0;
      ctx.strokeStyle = (variant === 'solid_cyan' || variant === 'primary')
        ? 'rgba(3, 18, 34, 0.36)'
        : 'rgba(2, 6, 18, 0.55)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(x + 8, y + h - 1.3);
      ctx.lineTo(x + w - 8, y + h - 1.3);
      ctx.stroke();
    }

    // Active tab bottom accent underline for clear section hierarchy
    if (variant === 'tab_active' && w > 24) {
      ctx.fillStyle = accent;
      ctx.beginPath();
      this._drawRoundedRect(ctx, x + 8, y + h - 3, w - 16, 2.5, 1.5);
      ctx.fill();
    }

    // Subtle inner top rim highlight for depth
    ctx.shadowBlur = 0;
    ctx.strokeStyle = (variant === 'solid_cyan' || variant === 'primary')
      ? 'rgba(255, 255, 255, 0.52)'
      : 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(x + Math.min(8, radius), y + 1);
    ctx.lineTo(x + w - Math.min(8, radius), y + 1);
    ctx.stroke();

    // Animated diagonal specular sheen across primary / gold CTAs
    if ((variant === 'solid_cyan' || variant === 'primary' || variant === 'gold') && w > 40) {
      const tMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const sweep = ((tMs * 0.00075) % 1.8) - 0.4;
      if (sweep >= 0 && sweep <= 1) {
        const sx = x + w * sweep;
        ctx.save();
        drawShape();
        ctx.clip();
        ctx.fillStyle = variant === 'gold' ? 'rgba(254, 240, 138, 0.20)' : 'rgba(255, 255, 255, 0.26)';
        ctx.beginPath();
        ctx.moveTo(sx - 12, y);
        ctx.lineTo(sx + 8, y);
        ctx.lineTo(sx - 6, y + h);
        ctx.lineTo(sx - 26, y + h);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.restore();

    const fontSize = opts.fontSize || ((w < 175 || h <= 24) ? 10.8 : 13.0);
    const isSolidHero = variant === 'solid_cyan' || variant === 'primary';
    const subLabel = opts.subLabel ? String(opts.subLabel) : '';
    const chevrons = Boolean(opts.chevrons && w >= 160);
    ctx.save();
    if (isDisabled) ctx.globalAlpha = 0.58;
    if (chevrons) {
      const chevCol = variant === 'gold' ? '#38f2ff' : '#bae6fd';
      ctx.strokeStyle = chevCol;
      ctx.lineWidth = 2.0;
      const cyBtn = y + h * 0.5;
      for (let c = 0; c < 3; c++) {
        ctx.globalAlpha = (isDisabled ? 0.45 : 0.92) - c * 0.22;
        const lx = x + 14 + c * 6;
        const rx = x + w - 14 - c * 6;
        ctx.beginPath();
        ctx.moveTo(lx - 3, cyBtn - 5);
        ctx.lineTo(lx + 2.5, cyBtn);
        ctx.lineTo(lx - 3, cyBtn + 5);
        ctx.moveTo(rx + 3, cyBtn - 5);
        ctx.lineTo(rx - 2.5, cyBtn);
        ctx.lineTo(rx + 3, cyBtn + 5);
        ctx.stroke();
      }
      ctx.globalAlpha = isDisabled ? 0.58 : 1;
    }
    ctx.fillStyle = textCol;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const maxTxtW = opts.labelMaxW || (chevrons ? Math.max(80, w - 68) : (w - 12));
    const txtCenterX = x + w / 2 + (opts.textOffsetX || 0);
    const btnMinSize = opts.minSize ?? (w < 110 ? 7.2 : 9.2);
    if (subLabel && h >= 28) {
      this._drawFittedText(ctx, label, txtCenterX, y + h * 0.38, maxTxtW, {
        weight: 800,
        maxSize: fontSize,
        minSize: 7.4,
        fontType: opts.fontType || 'display',
        tracking: opts.tracking || '0.7px',
        textShadow: isSolidHero || isDisabled ? null : 'rgba(2, 6, 18, 0.72)',
      });
      ctx.fillStyle = opts.subLabelColor || '#bae6fd';
      this._drawFittedText(ctx, subLabel, txtCenterX, y + h - 7, maxTxtW, {
        weight: 700,
        maxSize: 7.6,
        minSize: 6.2,
        fontType: 'mono',
      });
    } else {
      this._drawFittedText(ctx, label, txtCenterX, y + h / 2 + 0.5, maxTxtW, {
        weight: isSolidHero ? 800 : 700,
        maxSize: fontSize,
        minSize: btnMinSize,
        fontType: opts.fontType || 'display',
        tracking: opts.tracking || (isSolidHero ? '0.8px' : '0.4px'),
        textShadow: isSolidHero || isDisabled ? null : 'rgba(2, 6, 18, 0.65)',
      });
    }
    ctx.restore();
  }

  _drawKeyBadge(ctx, x, y, key, label, color, ratio = 1) {
    ctx.save();
    const pillW = 125;
    const pillH = 24;
    const px = x - 10;
    const py = y - pillH / 2;

    ctx.fillStyle = 'rgba(8, 16, 36, 0.85)';
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    this._drawRoundedRect(ctx, px, py, pillW, pillH, 5);
    ctx.fill();
    ctx.stroke();

    const keyBoxW = Math.max(22, key.length * 8 + 8);
    const keyBoxH = 16;
    const kx = px + 4;
    const ky = py + (pillH - keyBoxH) / 2;
    ctx.fillStyle = 'rgba(20, 32, 64, 0.95)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    this._drawRoundedRect(ctx, kx, ky, keyBoxW, keyBoxH, 3);
    ctx.fill();
    ctx.stroke();

    ctx.font = `800 9px ${UI_FONTS.mono}`;
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(key, kx + keyBoxW / 2, ky + keyBoxH / 2 + 0.5);

    ctx.textAlign = 'left';
    ctx.font = `700 9px ${UI_FONTS.display}`;
    ctx.fillStyle = color;
    ctx.fillText(label, kx + keyBoxW + 6, py + pillH / 2 + 0.5);

    if (ratio < 1) {
      ctx.fillStyle = color;
      ctx.fillRect(px + 4, py + pillH - 2.5, (pillW - 8) * ratio, 2.5);
    }
    ctx.restore();
  }

  _renderToast(ctx, game) {
    if (game.state === 'GAME_OVER' || game.state === 'PAUSED') return;
    if (game.state === 'PLAYING' && ((game.waveManager?.bannerTimer || 0) > 0 || game.waveCompleteBanner || (game._doomsdayBannerTimer || 0) > 0 || (game.waveManager?.activeClimaxEvent?.timer || 0) > 0 || (game.eliteHerald?.timer || 0) > 0 || (game.boss && game.bossArrivalTimer > 0))) return;
    const toast = game.activeToast;
    if (!toast || toast.timer <= 0) return;

    ctx.save();
    const fadeOut = Math.min(1, toast.timer * 2.5);
    const toastAge = Math.max(0, (toast.maxTimer || 1.6) - toast.timer);
    const enterFrac = Math.min(1, toastAge / 0.18);
    const easeEnter = 1 - Math.pow(1 - enterFrac, 3);
    ctx.globalAlpha = fadeOut * Math.min(1, 0.25 + 0.75 * easeEnter);

    ctx.font = `800 12px ${UI_FONTS.display}`;
    const textWidth = typeof ctx.measureText === 'function' ? ctx.measureText(toast.text).width : (toast.text.length * 8);
    const isMenuState = game.state !== 'PLAYING';
    const bannerW = Math.min(this.width - 20, Math.max(240, textWidth + (isMenuState ? 62 : 46)));
    const bannerH = isMenuState ? 31 : 36;
    const bx = (this.width - bannerW) / 2;
    const basePlayY = Math.max(
      game._bossHudClearanceY || 0,
      game.boss ? Math.max(152, this.height * 0.25) : Math.max(96, this.height * 0.19)
    );
    const commOffset = game.state === 'PLAYING' && game.wingmanComms ? 24 : 0;
    const menuSafeY = this._getSafeTopInset(6) + 46;
    const byTarget = game.state === 'PLAYING'
      ? Math.min(this.height * 0.36, basePlayY + commOffset)
      : menuSafeY;
    const by = Math.max(4, byTarget - Math.round((1 - easeEnter) * 14));
    if (isMenuState) {
      this.buttons.push({ id: 'dismiss_toast', x: bx, y: by, w: bannerW, h: bannerH });
    }
    const toastCol = toast.color || '#ffd700';
    const isGoldToast = toastCol === '#ffd700' || toastCol === '#fbbf24' || toastCol === '#fde68a';

    ctx.shadowColor = _hexToRgba(toastCol, 0.38);
    ctx.shadowBlur = 14;
    ctx.fillStyle = !isMenuState && isGoldToast ? 'rgba(42, 28, 7, 0.88)' : 'rgba(7, 14, 32, 0.94)';
    ctx.strokeStyle = toastCol;
    ctx.lineWidth = 1.5;
    if (!isMenuState) {
      this._drawChamferRect(ctx, bx, by, bannerW, bannerH, 6);
    } else {
      ctx.beginPath();
      this._drawRoundedRect(ctx, bx, by, bannerW, bannerH, 10);
    }
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.stroke();

    // Accent pill strip + subtle corner brackets
    ctx.fillStyle = toastCol;
    ctx.beginPath();
    this._drawRoundedRect(ctx, bx + 7, by + 7, 3.2, bannerH - 14, 2);
    ctx.fill();
    if (!isMenuState) {
      this._drawCornerBrackets(ctx, bx + 2, by + 2, bannerW - 4, bannerH - 4, 5, _hexToRgba(toastCol, 0.72), 1.1);
    }

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(bx + 14, by + 1.5);
    ctx.lineTo(bx + bannerW - 14, by + 1.5);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = toastCol;
    this._drawFittedText(ctx, toast.text, this.width / 2 + (isMenuState ? -6 : 2), by + bannerH / 2 + 0.5, bannerW - (isMenuState ? 38 : 26), {
      weight: 800,
      maxSize: 12.0,
      minSize: 6.5,
      fontType: 'display',
    });
    if (isMenuState) {
      ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
      ctx.font = `800 10px ${UI_FONTS.mono}`;
      ctx.fillText('✕', bx + bannerW - 14, by + bannerH / 2 + 0.5);
    }

    ctx.restore();
  }

  _renderWrappedText(ctx, text, x, y, maxW, lineH, align = 'center') {
    const words = text.split(' ');
    let line = '';
    let curY = y;
    ctx.textAlign = align;

    for (let n = 0; n < words.length; n++) {
      const testLine = line + words[n] + ' ';
      const metrics = typeof ctx.measureText === 'function' ? ctx.measureText(testLine) : { width: testLine.length * 7 };
      if (metrics.width > maxW && n > 0) {
        ctx.fillText(line.trim(), x, curY);
        line = words[n] + ' ';
        curY += lineH;
      } else {
        line = testLine;
      }
    }
    ctx.fillText(line.trim(), x, curY);
  }

  /**
   * Shared stylized cyber-armored vector sprite renderer for the 3 Enemies & 5 Unique Bosses
   * (used both in live combat and in the Codex Showcase).
   */
  _drawArmoredVillainSprite(ctx, kind, cx, cy, scale = 1, age = 0, isFlashing = false, flashColor = '#ffffff') {
    const specs = {
      drift_scout: {
        armor: '#1e293b', trim: '#f97316', eye: '#38f2ff', aura: 'rgba(249, 115, 22, 0.28)',
        horn: '#ea580c', shoulderW: 13, torsoW: 11, crest: true, swords: false, pedestal: false, wings: false, starHead: false,
      },
      void_turret: {
        armor: '#2e1065', trim: '#c084fc', eye: '#ffffff', aura: 'rgba(192, 132, 252, 0.45)',
        horn: '#9333ea', shoulderW: 14, torsoW: 12, crest: false, swords: false, pedestal: true, wings: false, starHead: false,
      },
      aether_brute: {
        armor: '#4c1d95', trim: '#f59e0b', eye: '#fb923c', aura: 'rgba(245, 158, 11, 0.28)',
        horn: '#a855f7', shoulderW: 20, torsoW: 16, crest: false, swords: false, pedestal: false, wings: false, starHead: false,
      },
      rift_sentinel: {
        armor: '#0c4a6e', trim: '#38bdf8', eye: '#e0f2fe', aura: 'rgba(56, 189, 248, 0.42)',
        horn: '#7dd3fc', shoulderW: 17, torsoW: 13, crest: true, swords: false, pedestal: false, wings: true, starHead: false,
      },
      chrono_warden: {
        armor: '#155e75', trim: '#fbbf24', eye: '#38f2ff', aura: 'rgba(251, 191, 36, 0.34)',
        horn: '#f59e0b', shoulderW: 16, torsoW: 13, crest: true, swords: false, pedestal: false, wings: false, starHead: false,
      },
      nebula_colossus: {
        armor: '#581c87', trim: '#f97316', eye: '#f472b6', aura: 'rgba(217, 70, 239, 0.48)',
        horn: '#c084fc', shoulderW: 21, torsoW: 17, crest: false, swords: false, pedestal: false, wings: false, starHead: false,
      },
      aether_devourer: {
        armor: '#172554', trim: '#6366f1', eye: '#ff2d95', aura: 'rgba(236, 72, 153, 0.48)',
        horn: '#818cf8', shoulderW: 17, torsoW: 13, crest: false, swords: false, pedestal: false, wings: false, starHead: true,
      },
      drift_overseer: {
        armor: '#1e1b4b', trim: '#8b5cf6', eye: '#c084fc', aura: 'rgba(244, 63, 94, 0.34)',
        horn: '#a855f7', shoulderW: 18, torsoW: 14, crest: false, swords: true, pedestal: false, wings: false, starHead: false,
      },
    };
    const cfg = specs[kind] || specs.drift_scout;
    const pulse = 0.5 + 0.5 * Math.sin(age * 4);
    const fCol = flashColor || '#ffffff';
    const fillArmor = isFlashing ? fCol : cfg.armor;
    const strokeTrim = isFlashing ? fCol : cfg.trim;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);

    // 1. Background aura / plasma halo (or Void Turret base vortex ring)
    if (!isFlashing && typeof ctx.createRadialGradient === 'function') {
      const ag = ctx.createRadialGradient(0, cfg.pedestal ? 14 : -2, 2, 0, cfg.pedestal ? 14 : -2, 28);
      ag.addColorStop(0, cfg.aura);
      ag.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = ag;
      ctx.beginPath();
      ctx.arc(0, cfg.pedestal ? 12 : -2, 28, 0, Math.PI * 2);
      ctx.fill();
    }

    if (cfg.pedestal) {
      ctx.strokeStyle = strokeTrim;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.ellipse(0, 17, 18 + pulse * 2, 5.5, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 2. Rift Sentinel crystalline azure energy wings
    if (cfg.wings) {
      ctx.fillStyle = isFlashing ? '#ffffff' : 'rgba(56, 242, 255, 0.32)';
      ctx.strokeStyle = isFlashing ? '#ffffff' : '#7dd3fc';
      ctx.lineWidth = 1.6;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(side * 8, -10);
        ctx.lineTo(side * 28, -24 - pulse * 2);
        ctx.lineTo(side * 22, -8);
        ctx.lineTo(side * 26, 2);
        ctx.lineTo(side * 10, 4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }

    // 3. Drift Overseer dual blazing crimson-orange energy swords
    if (cfg.swords) {
      ctx.strokeStyle = isFlashing ? '#ffffff' : '#ff385c';
      ctx.lineWidth = 2.6;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(side * 15, 2);
        ctx.lineTo(side * 27, 22 + pulse * 1.5);
        ctx.stroke();
        ctx.strokeStyle = isFlashing ? '#ffffff' : '#fb923c';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.lineWidth = 2.6;
        ctx.strokeStyle = isFlashing ? '#ffffff' : '#ff385c';
      }
    }

    // 4. Lower legs / armored gauntlets
    ctx.fillStyle = fillArmor;
    ctx.strokeStyle = strokeTrim;
    ctx.lineWidth = 1.4;
    if (!cfg.pedestal) {
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.rect(side > 0 ? 3 : -9, 9, 6, 13);
        ctx.fill();
        ctx.stroke();
      }
    }

    // 5. Armored torso & glowing chest core
    const tw = cfg.torsoW;
    ctx.beginPath();
    ctx.moveTo(-tw * 0.65, -8);
    ctx.lineTo(tw * 0.65, -8);
    ctx.lineTo(tw * 0.45, 11);
    ctx.lineTo(-tw * 0.45, 11);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = isFlashing ? '#ffffff' : cfg.eye;
    ctx.beginPath();
    ctx.arc(0, 0, cfg.starHead ? 4.2 : 3.0, 0, Math.PI * 2);
    ctx.fill();

    // 6. Broad spiked shoulder pauldrons & outer gauntlets
    const sw = cfg.shoulderW;
    for (const side of [-1, 1]) {
      ctx.fillStyle = fillArmor;
      ctx.strokeStyle = strokeTrim;
      ctx.beginPath();
      ctx.moveTo(side * (tw * 0.55), -10);
      ctx.lineTo(side * sw, -13);
      ctx.lineTo(side * (sw + 3), -3);
      ctx.lineTo(side * (tw * 0.6), 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Gauntlet forearm glow
      ctx.fillStyle = isFlashing ? '#ffffff' : cfg.trim;
      ctx.beginPath();
      ctx.arc(side * (sw - 2), 6, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // 7. Helmet / Crest / Horns / Star-Head Optic
    if (cfg.starHead) {
      // Aether Devourer blazing crimson-magenta star head
      ctx.fillStyle = isFlashing ? '#ffffff' : '#ff2d95';
      ctx.beginPath();
      ctx.arc(0, -14, 7.2 + pulse * 1.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, -14, 3.4, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = fillArmor;
      ctx.strokeStyle = strokeTrim;
      ctx.beginPath();
      ctx.arc(0, -14, 6.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Glowing visor eyes / cyclops core
      ctx.fillStyle = isFlashing ? '#ffffff' : cfg.eye;
      if (cfg.pedestal) {
        ctx.beginPath();
        ctx.arc(0, -14, 3.4, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillRect(-3.6, -15, 2.5, 1.8);
        ctx.fillRect(1.1, -15, 2.5, 1.8);
      }
    }

    // Horns / swept crest
    ctx.strokeStyle = isFlashing ? '#ffffff' : cfg.horn;
    ctx.lineWidth = cfg.crest ? 2.1 : 1.7;
    ctx.beginPath();
    if (cfg.crest && kind === 'drift_scout') {
      ctx.moveTo(0, -19);
      ctx.lineTo(-5, -27);
      ctx.moveTo(0, -19);
      ctx.lineTo(3, -26);
    } else {
      ctx.moveTo(-4, -18);
      ctx.lineTo(-9, -26);
      ctx.moveTo(4, -18);
      ctx.lineTo(9, -26);
    }
    ctx.stroke();

    ctx.restore();
  }
}
