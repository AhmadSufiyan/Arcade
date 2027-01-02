/**
 * Fixed-timestep 60 Hz simulation loop decoupled from the variable-rate
 * requestAnimationFrame render loop. Supports micro hit-stop freeze frames.
 */
export class GameLoop {
  static FIXED_DT = 1 / 60;
  static MAX_FRAME_DT = 0.05; // Cap catch-up to max 3 fixed ticks per frame to prevent stutter cascades

  /**
   * @param {(dt: number) => void} onFixedUpdate
   * @param {(alpha: number, fps: number) => void} onRender
   */
  constructor(onFixedUpdate, onRender) {
    this.onFixedUpdate = onFixedUpdate;
    this.onRender = onRender;

    this._rafId = 0;
    this._running = false;
    this._backgrounded = false;
    this._lastTime = 0;
    this._accumulator = 0;
    this._hitStopFrames = 0;

    this._fpsFrames = 0;
    this._fpsTimer = 0;
    this.fps = 60;
    this.targetFps = 60;
    this.frameMs = 16.7;
    this.longFrames = 0;
    this._lowFpsStreak = 0;
    this._highFpsStreak = 0;
    this.autoPerfActive = false;
    this.onAutoPerfChange = null;
    this.vfxBudgetScale = 1.0;
    this.onVfxBudgetChange = null;
    this.reducedMotion = false;
    this.lastHealthyRenderAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.consecutiveRenderErrors = 0;
    this.onRenderHealthy = null;
    this.onRenderWatchdogStall = null;

    this._tick = this._tick.bind(this);
  }

  /**
   * Freeze simulation updates for `frames` fixed ticks while keeping rendering live.
   * @param {number} frames
   */
  triggerHitStop(frames) {
    if (this.reducedMotion) return;
    if (frames > this._hitStopFrames) {
      this._hitStopFrames = frames;
    }
  }

  setTargetFps(fps = 60) {
    this.targetFps = fps <= 30 ? 30 : 60;
  }

  start() {
    if (this._running) {
      this.ensureRunning();
      return;
    }
    this._running = true;
    this._lastTime = performance.now();
    this._accumulator = 0;
    // Render initial frame synchronously so Desktop/WebGL never shows a blank canvas before first rAF
    try {
      const initOk = this.onRender?.(0, this.fps);
      if (initOk !== false) {
        this.lastHealthyRenderAt = performance.now();
        this.consecutiveRenderErrors = 0;
        this.onRenderHealthy?.();
      }
    } catch (err) {
      this.consecutiveRenderErrors += 1;
      console.error('Initial frame render error:', err);
    }
    if (typeof requestAnimationFrame === 'function') {
      this._rafId = requestAnimationFrame(this._tick);
    }
  }

  resetTiming() {
    this._lastTime = performance.now();
    this._accumulator = 0;
    this._hitStopFrames = 0;
    this._fpsFrames = 0;
    this._fpsTimer = 0;
    this._lowFpsStreak = 0;
  }

  setBackgrounded(hidden) {
    const next = Boolean(hidden);
    if (this._backgrounded === next) return;
    this._backgrounded = next;
    if (next) {
      if (this._rafId) {
        if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(this._rafId);
        this._rafId = 0;
      }
      this._accumulator = 0;
      this._hitStopFrames = 0;
    } else if (this._running) {
      this.resetTiming();
      this.ensureRunning();
    }
  }

  ensureRunning() {
    if (this._backgrounded) return;
    if (!this._running) {
      this.start();
      return;
    }
    if (!this._rafId) {
      this._lastTime = performance.now();
      if (typeof requestAnimationFrame === 'function') {
        this._rafId = requestAnimationFrame(this._tick);
      }
    }
  }

  stop() {
    this._running = false;
    if (this._rafId) {
      if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(this._rafId);
      this._rafId = 0;
    }
  }

  _tick(now) {
    if (!this._running || this._backgrounded) {
      this._rafId = 0;
      return;
    }
    this._rafId = 0;

    const rawDt = Math.max(0, (now - this._lastTime) / 1000);
    if (this.targetFps <= 30 && rawDt < 1 / 32) {
      if (typeof requestAnimationFrame === 'function') {
        this._rafId = requestAnimationFrame(this._tick);
      }
      return;
    }
    this._lastTime = now;
    if (rawDt > 0 && rawDt <= 0.25) {
      this.frameMs = Math.round(rawDt * 10000) / 10;
      if (rawDt > 0.05) {
        this.longFrames += 1;
      }
    }
    // Reset stale timing & FPS windows cleanly after phone calls or background pauses
    if (rawDt > 0.25) {
      this._accumulator = 0;
      this._hitStopFrames = 0;
      this._fpsFrames = 0;
      this._fpsTimer = 0;
      this._lowFpsStreak = 0;
    }
    const frameDt = Math.min(rawDt, GameLoop.MAX_FRAME_DT);

    this._accumulator += frameDt;

    // Update FPS readout every 0.5s using clamped frameDt so call/background pauses never report 0 FPS
    this._fpsFrames += 1;
    this._fpsTimer += frameDt;
    if (this._fpsTimer >= 0.5) {
      this.fps = Math.round(this._fpsFrames / this._fpsTimer);
      this._fpsFrames = 0;
      this._fpsTimer = 0;
      if (this.targetFps >= 60) {
        let nextBudget = this.vfxBudgetScale;
        if (this.fps < 42) {
          nextBudget = Math.max(0.25, nextBudget - 0.22);
        } else if (this.fps < 52) {
          nextBudget = Math.max(0.35, nextBudget - 0.14);
        } else if (this.fps >= 56 && nextBudget < 1.0) {
          nextBudget = Math.min(1.0, nextBudget + 0.12);
        }
        nextBudget = Math.round(nextBudget * 100) / 100;
        if (Math.abs(nextBudget - this.vfxBudgetScale) >= 0.05) {
          this.vfxBudgetScale = nextBudget;
          this.onVfxBudgetChange?.(this.vfxBudgetScale);
        }
        if (this.fps < 48) {
          this._lowFpsStreak += 1;
          this._highFpsStreak = 0;
          if (!this.autoPerfActive && ((this.fps < 42 && this._lowFpsStreak >= 2) || this._lowFpsStreak >= 3)) {
            this.autoPerfActive = true;
            this.onAutoPerfChange?.(true);
          }
        } else if (this.fps >= 56) {
          this._highFpsStreak += 1;
          this._lowFpsStreak = 0;
          if (this.autoPerfActive && this._highFpsStreak >= 6) {
            this.autoPerfActive = false;
            this.onAutoPerfChange?.(false);
          }
        }
      }
    }

    const fixedDt = GameLoop.FIXED_DT;
    const maxSteps = (this.autoPerfActive || this.fps < 44) ? 2 : 4;
    let steps = 0;
    while (this._accumulator >= fixedDt && steps < maxSteps) {
      steps += 1;
      try {
        if (this._hitStopFrames > 0) {
          this._hitStopFrames -= 1;
        } else {
          this.onFixedUpdate(fixedDt);
        }
        this._accumulator -= fixedDt;
      } catch (err) {
        console.error('Runtime error in game fixed update:', err);
        this._accumulator = 0;
        this._hitStopFrames = 0;
        break;
      }
    }
    if (steps >= maxSteps) {
      this._accumulator = Math.min(this._accumulator, fixedDt);
    }

    try {
      const alpha = Math.max(0, Math.min(1, this._accumulator / fixedDt));
      const renderOk = this.onRender(alpha, this.fps);
      if (renderOk === false) {
        this.consecutiveRenderErrors += 1;
        if (this.consecutiveRenderErrors >= 3) {
          this.consecutiveRenderErrors = 0;
          try {
            this.onRenderWatchdogStall?.('render_error', new Error('Renderer returned unhealthy state'));
          } catch (_) { }
        }
      } else {
        this.lastHealthyRenderAt = performance.now();
        this.consecutiveRenderErrors = 0;
        this.onRenderHealthy?.();
      }
    } catch (err) {
      this.consecutiveRenderErrors += 1;
      console.error('Runtime error in game render:', err);
      if (this.consecutiveRenderErrors >= 3) {
        this.consecutiveRenderErrors = 0;
        try {
          this.onRenderWatchdogStall?.('render_error', err);
        } catch (_) { }
      }
    }

    if (this._running && typeof requestAnimationFrame === 'function') {
      this._rafId = requestAnimationFrame(this._tick);
    }
  }
}
