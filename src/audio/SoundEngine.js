/**
 * Self-contained procedural Web Audio API synthesizer.
 * Unlocks AudioContext cleanly on the first user gesture and synthesizes:
 * - Laser Shot (frequency-swept square/sawtooth)
 * - Explosion (filtered noise buffer with low-pass envelope sweep)
 * - Phase Dash (high-pass whoosh + pitch-shifted chime)
 * - Power-up & Combo (ascending arpeggio notes scaled to combo pitch)
 * - Dynamic Pulse Bassline (synthwave pulse that accelerates on boss waves)
 */
export class SoundEngine {
  constructor(initialMuted = false, initialVolume = 0.75, initialSfxVolume = 1.0, initialMusicVolume = 1.0) {
    this.ctx = null;
    this.masterGain = null;
    this.musicGain = null;
    this.compressor = null;
    this.noiseBuffer = null;

    this.muted = initialMuted;
    this.volume = initialVolume;
    this.sfxVolume = Math.max(0, Math.min(1, Number(initialSfxVolume)));
    this.musicVolume = Math.max(0, Math.min(1, Number(initialMusicVolume)));
    this.hapticsEnabled = true;
    this.monoAudio = false;
    this.muteMusicOnly = false;
    this.importantSfxOnly = false;

    this._bossMode = false;
    this._pausedMode = false;
    this._titleMode = true;
    this._comboMode = 1;
    this._waveMode = 1;
    this._worldMode = 1;
    this._lowHpMode = false;
    this._bassStep = 0;
    this._menuGrooveStep = 0;
    this._launchFanfarePlayed = false;
    this._splashSoundPlayed = false;
    this._splashSoundQueued = false;
    this._unlockCallbacks = [];
    this._nextBassTime = 0;
    this._bassTimerId = 0;
    this.musicFilter = null;
    this._hitVoices = [];
    this._activeNodeCount = 0;

    // Jet Fighter Thruster Engine Sound state
    this._jetTurbineOsc = null;
    this._jetTurbineGain = null;
    this._jetExhaustSrc = null;
    this._jetExhaustFilter = null;
    this._jetExhaustGain = null;
    this._jetStarted = false;
  }

  /**
   * Initialize and resume AudioContext on first user interaction.
   * Resolves to true when AudioContext reaches the 'running' state.
   */
  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return Promise.resolve(false);
      this.ctx = new AudioCtx();
      this.ctx.onstatechange = () => {
        if (this.ctx?.state === 'running') {
          this._nextBassTime = this.ctx.currentTime + 0.05;
          this._flushUnlockCallbacks();
        }
      };

      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -16;
      this.compressor.knee.value = 14;
      this.compressor.ratio.value = 6.5;
      this.compressor.attack.value = 0.002;
      this.compressor.release.value = 0.12;

      this.masterGain = this.ctx.createGain();
      this.arcadeSparkle = typeof this.ctx.createBiquadFilter === 'function' ? this.ctx.createBiquadFilter() : null;
      if (this.arcadeSparkle && this.arcadeSparkle.gain) {
        this.arcadeSparkle.type = 'highshelf';
        if (this.arcadeSparkle.frequency) this.arcadeSparkle.frequency.value = 3800;
        this.arcadeSparkle.gain.value = 2.2;
      } else {
        this.arcadeSparkle = null;
      }
      this.musicGain = this.ctx.createGain();
      this.musicFilter = this.ctx.createBiquadFilter();
      this.musicFilter.type = 'lowpass';
      this.musicFilter.frequency.value = 18000;
      this.musicFilter.Q.value = 0.85;
      this._applyGain();

      if (this.arcadeSparkle) {
        this.masterGain.connect(this.arcadeSparkle);
        this.arcadeSparkle.connect(this.compressor);
      } else {
        this.masterGain.connect(this.compressor);
      }
      this.musicGain.connect(this.musicFilter);
      this.musicFilter.connect(this.compressor);
      this.compressor.connect(this.ctx.destination);
      this.setMonoAudio(this.monoAudio);

      this.noiseBuffer = this._createNoiseBuffer(8.5);
      this._nextBassTime = this.ctx.currentTime + 0.05;
      this._startBassScheduler();
    }

    if (this.ctx && (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted')) {
      return this.ctx.resume()
        .then(() => {
          if (this.ctx?.state === 'running') {
            this._nextBassTime = this.ctx.currentTime + 0.05;
            this._flushUnlockCallbacks();
            return true;
          }
          return false;
        })
        .catch(() => false);
    }

    if (this.ctx?.state === 'running') {
      this._flushUnlockCallbacks();
      return Promise.resolve(true);
    }
    return Promise.resolve(false);
  }

  /**
   * Queue a sound callback to run immediately if audio is ready, or on first AudioContext unlock.
   */
  whenReady(cb) {
    if (typeof cb !== 'function' || this.muted) return;
    if (this._ready()) {
      try { cb(); } catch (_) {}
      return;
    }
    if (this._unlockCallbacks.length < 16) {
      this._unlockCallbacks.push(cb);
    }
  }

  _flushUnlockCallbacks() {
    if (!this._ready() || !this._unlockCallbacks.length) return;
    const queue = this._unlockCallbacks.splice(0, this._unlockCallbacks.length);
    for (const cb of queue) {
      try { cb(); } catch (_) {}
    }
  }

  suspend() {
    if (this.ctx && this.ctx.state === 'running') {
      this.ctx.suspend().catch(() => {});
    }
  }

  resume() {
    if (this.ctx && (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted') && !this.muted) {
      this.ctx.resume().then(() => {
        if (this.ctx?.state === 'running') {
          this._nextBassTime = this.ctx.currentTime + 0.05;
        }
      }).catch(() => {});
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    this._applyGain();
  }

  setVolume(vol) {
    this.volume = Math.max(0, Math.min(1, Number(vol)));
    this._applyGain();
  }

  setSfxVolume(vol) {
    this.sfxVolume = Math.max(0, Math.min(1, Number(vol)));
    this._applyGain();
  }

  setMusicVolume(vol) {
    this.musicVolume = Math.max(0, Math.min(1, Number(vol)));
    this._applyGain();
  }

  setMuteMusicOnly(enabled) {
    this.muteMusicOnly = Boolean(enabled);
    this._applyGain();
  }

  setImportantSfxOnly(enabled) {
    this.importantSfxOnly = Boolean(enabled);
  }

  setMusicState({ isBoss, isPaused, isTitle, combo = 1, wave = 1, lowHp = false, world = null, bulletTime = false, bossPhase = 1, hyperOverdrive = false }) {
    this._bossMode = Boolean(isBoss);
    this._bossPhaseMode = Math.max(1, Number(bossPhase) || 1);
    this._hyperMode = Boolean(hyperOverdrive);
    this._pausedMode = Boolean(isPaused);
    this._titleMode = Boolean(isTitle);
    this._comboMode = combo || 1;
    this._waveMode = wave || 1;
    this._worldMode = world ? Math.max(1, Math.min(5, Number(world))) : 1 + (Math.floor((this._waveMode - 1) / 10) % 5);
    this._lowHpMode = Boolean(lowHp);
    this._bulletTimeMode = Boolean(bulletTime);
    if (this.ctx && this.musicFilter) {
      const targetFreq = this._pausedMode
        ? 520
        : this._lowHpMode && !this._titleMode
          ? 460
          : this._bulletTimeMode && !this._titleMode
            ? 680
            : 18000;
      const targetQ = this._pausedMode ? 1.4 : this._lowHpMode ? 2.1 : this._bulletTimeMode ? 1.65 : 0.85;
      this.musicFilter.frequency.setTargetAtTime(targetFreq, this.ctx.currentTime, 0.14);
      this.musicFilter.Q.setTargetAtTime(targetQ, this.ctx.currentTime, 0.14);
    }
  }

  _applyGain() {
    if (!this.ctx) return;
    if (this.masterGain) {
      const targetSfx = this.muted ? 0 : this.volume * this.sfxVolume * 0.92;
      this.masterGain.gain.setTargetAtTime(targetSfx, this.ctx.currentTime, 0.02);
    }
    if (this.musicGain) {
      const targetMusic = (this.muted || this.muteMusicOnly) ? 0 : this.volume * this.musicVolume * 0.7;
      this.musicGain.gain.setTargetAtTime(targetMusic, this.ctx.currentTime, 0.02);
    }
  }

  /**
   * Smoothly duck background music during superweapon detonations (ATOM / TSAR)
   * so explosive arcade SFX punch through clearly on phone speakers.
   */
  duckMusic(durationSec = 1.25, floorFactor = 0.25) {
    if (!this.ctx || !this.musicGain || this.muted || this.muteMusicOnly) return;
    const baseGain = this.volume * this.musicVolume * 0.7;
    if (baseGain <= 0.001) return;
    const now = this.ctx.currentTime;
    const dur = Math.max(0.25, Math.min(3.0, Number(durationSec) || 1.25));
    const ducked = Math.max(0.01, baseGain * Math.max(0.1, Math.min(0.85, Number(floorFactor) || 0.25)));
    try {
      this.musicGain.gain.cancelScheduledValues(now);
      this.musicGain.gain.setTargetAtTime(ducked, now, 0.03);
      this.musicGain.gain.setTargetAtTime(baseGain, now + dur * 0.45, dur * 0.35);
    } catch (_) { }
  }

  setMonoAudio(enabled) {
    this.monoAudio = Boolean(enabled);
    try {
      const ch = this.monoAudio ? 1 : 2;
      for (const node of [this.compressor, this.masterGain, this.musicGain]) {
        if (!node) continue;
        node.channelCountMode = this.monoAudio ? 'explicit' : 'max';
        node.channelInterpretation = 'speakers';
        node.channelCount = ch;
      }
    } catch (_) {}
  }

  stopHaptics() {
    if (this._tsarVibTimer) {
      clearInterval(this._tsarVibTimer);
      this._tsarVibTimer = 0;
    }
    try {
      if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(0);
    } catch (_) {}
  }

  setHapticsEnabled(enabled) {
    this.hapticsEnabled = Boolean(enabled);
    if (!this.hapticsEnabled) {
      this.stopHaptics();
    }
  }

  /**
   * Device tactile haptic feedback with graceful fallback for non-mobile browsers.
   * Throttled to prevent Android WebView vibrator IPC stalls during multi-kill bombs.
   * @param {'light'|'medium'|'heavy'|'nuke'|'tsar'} type
   */
  triggerHaptic(type = 'light') {
    if (!this.hapticsEnabled || typeof navigator === 'undefined' || !navigator.vibrate) return;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const isPriority = type === 'nuke' || type === 'tsar' || type === 'heavy';
    if (!isPriority && nowMs - (this._lastHapticMs || 0) < 65) return;
    if (isPriority && nowMs - (this._lastPriorityHapticMs || 0) < 120) return;
    this._lastHapticMs = nowMs;
    if (isPriority) this._lastPriorityHapticMs = nowMs;
    try {
      if (type === 'light') navigator.vibrate(12);
      else if (type === 'medium') navigator.vibrate([24, 18, 24]);
      else if (type === 'heavy') navigator.vibrate([45, 25, 45]);
      else if (type === 'nuke') navigator.vibrate([70, 35, 140]);
      else if (type === 'tsar') {
        if (this._tsarVibTimer) {
          clearInterval(this._tsarVibTimer);
          this._tsarVibTimer = 0;
        }
        navigator.vibrate([120, 40, 220, 40, 140]);
      }
    } catch (_) {}
  }

  _createNoiseBuffer(durationSec) {
    const length = Math.floor(this.ctx.sampleRate * durationSec);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // Slightly warm pink-ish noise blend
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.35) * 0.55;
    }
    return buffer;
  }

  _ready() {
    return this.ctx && this.ctx.state === 'running' && !this.muted;
  }

  _canSpawnVoice(limit = 24) {
    return (this._activeNodeCount || 0) < limit;
  }

  _trackAudioNode(node, cleanupNodes = null) {
    if (!node) return;
    this._activeNodeCount = (this._activeNodeCount || 0) + 1;
    let cleaned = false;
    const finish = () => {
      if (cleaned) return;
      cleaned = true;
      this._activeNodeCount = Math.max(0, (this._activeNodeCount || 1) - 1);
      try { node.disconnect?.(); } catch (_) {}
      if (Array.isArray(cleanupNodes)) {
        for (const extra of cleanupNodes) {
          try { extra?.disconnect?.(); } catch (_) {}
        }
      }
    };
    try { node.onended = finish; } catch (_) {}
  }

  /**
   * Connect an audio node to masterGain with optional subtle stereo panning when stereo mode is active.
   */
  _connectSfx(node, pan = 0) {
    if (!node || !this.masterGain) return;
    if (
      !this.monoAudio &&
      Math.abs(pan) > 0.02 &&
      typeof this.ctx?.createStereoPanner === 'function'
    ) {
      try {
        const panner = this.ctx.createStereoPanner();
        panner.pan.setValueAtTime(Math.max(-0.6, Math.min(0.6, pan)), this.ctx.currentTime);
        node.connect(panner);
        panner.connect(this.masterGain);
        return;
      } catch (_) {}
    }
    node.connect(this.masterGain);
  }

  /**
   * Duck background music briefly so heavy explosions & bombs cut cleanly through the mix.
   */
  _duckMusic(duckFactor = 0.34, durationSec = 0.9) {
    if (!this.ctx || !this.musicGain || this.muted || this.muteMusicOnly) return;
    try {
      const t = this.ctx.currentTime;
      const baseMusic = this.volume * this.musicVolume * 0.7;
      if (baseMusic <= 0.002) return;
      const ducked = Math.max(0.001, baseMusic * duckFactor);
      this.musicGain.gain.cancelScheduledValues?.(t);
      this.musicGain.gain.setTargetAtTime(ducked, t, 0.02);
      this.musicGain.gain.setTargetAtTime(baseMusic, t + Math.max(0.15, durationSec * 0.45), Math.max(0.18, durationSec * 0.55));
    } catch (_) {}
  }

  duckMusic(duckFactor = 0.42, durationSec = 0.55) {
    this._duckMusic(duckFactor, durationSec);
  }

  /**
   * Route combat & UI SFX through a priority-aware mixer helper:
   * priority 0 = ambient/player fire, 1 = power-ups/UI, 2 = hits/blasts, 3 = boss/wave stingers.
   */
  playPrioritySfx(fn, { duck = 0.18, priority = 1 } = {}) {
    if (this.muted || !this.ctx || typeof fn !== 'function') return;
    if (this.importantSfxOnly && priority < 1) return;
    if (priority >= 2) {
      this.duckMusic?.(priority >= 3 ? 0.45 : 0.65, Math.max(0.12, Math.min(0.45, duck)));
    }
    try {
      fn();
    } catch (_) {}
  }

  _nextShotPitchMult() {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - (this._lastShotLadderMs || 0) > 260) {
      this._shotLadderStep = 0;
    } else {
      this._shotLadderStep = ((this._shotLadderStep || 0) + 1) % 4;
    }
    this._lastShotLadderMs = now;
    return Math.pow(2, (this._shotLadderStep * 0.5) / 12);
  }

  /**
   * Initializes the continuous jet fighter thruster sound engine:
   * - High turbine compressor whine (Oscillator)
   * - Deep afterburner jet exhaust roar (Resonant filtered noise loop)
   */
  _startJetEngine() {
    // Movement sound removed per user request
  }

  /**
   * Modulate jet fighter thruster sound dynamically based on ship movement.
   * Kept as a safe no-op.
   */
  updateJetEngine() {
    // Movement sound removed per user request
  }

  /**
   * LMG (Light Machine Gun) ballistic shot sound:
   * - Punchy low-end gunpowder report & chamber pressure (80 Hz - 220 Hz)
   * - Supersonic ballistic crack through bandpass filter (2,400 Hz - 5,200 Hz)
   * - Metallic bolt/breech cycling snap
   * - Scales in cadence, velocity, and bite with overdriveTier
   */
  /**
   * LMG (Light Machine Gun) 5-layer ballistic shot sound:
   * 1. Crisp mono transient click (4.2kHz -> 480Hz) ahead of body by 2ms
   * 2. First-shot burst mechanical latch sweetener (only on burst start)
   * 3. Punchy low-end gunpowder thump (210Hz -> 55Hz)
   * 4. Supersonic ballistic crack (bandpass 3.6kHz)
   * 5. Short dry high-air sizzle (8kHz+, subtle stereo width) + ±6% pitch/gain randomization
   */
  playMachineGun(overdriveTier = 0, { isFirstShot = false, pan = 0 } = {}) {
    if (!this._ready()) return;
    try {
      const t = this.ctx.currentTime;
      const pitchMult = (0.94 + Math.random() * 0.12) * this._nextShotPitchMult();
      const volMult = 1.0 + Math.random() * 0.14;          // subtle punch while staying mobile-safe

      // 1. Sharp transient (louder + shorter)
      const boltOsc = this.ctx.createOscillator();
      const boltGain = this.ctx.createGain();
      boltOsc.type = 'triangle';
      boltOsc.frequency.setValueAtTime((1650 + overdriveTier * 110) * pitchMult, t);
      boltOsc.frequency.exponentialRampToValueAtTime(280, t + 0.016);
      boltGain.gain.setValueAtTime(0.28 * volMult, t);
      boltGain.gain.exponentialRampToValueAtTime(0.001, t + 0.018);
      boltOsc.connect(boltGain);
      this._connectSfx(boltGain, pan * 0.3);
      boltOsc.start(t);
      boltOsc.stop(t + 0.02);

      // 2. First-shot metallic click
      if (isFirstShot) {
        const sw = this.ctx.createOscillator();
        const swGain = this.ctx.createGain();
        sw.type = 'sine';
        sw.frequency.setValueAtTime(4800 * pitchMult, t);
        sw.frequency.exponentialRampToValueAtTime(1400, t + 0.012);
        swGain.gain.setValueAtTime(0.16, t);
        swGain.gain.exponentialRampToValueAtTime(0.001, t + 0.014);
        sw.connect(swGain);
        this._connectSfx(swGain, pan * 0.5);
        sw.start(t);
        sw.stop(t + 0.015);
      }

      // 3. Body thump (stronger low end)
      const tBody = t + 0.0015;
      const thumpOsc = this.ctx.createOscillator();
      const thumpGain = this.ctx.createGain();
      thumpOsc.type = overdriveTier >= 2 ? 'sawtooth' : 'sine';
      thumpOsc.frequency.setValueAtTime((190 + overdriveTier * 18) * pitchMult, tBody);
      thumpOsc.frequency.exponentialRampToValueAtTime(45, tBody + 0.06);
      thumpGain.gain.setValueAtTime((isFirstShot ? 0.32 : 0.26) * volMult, tBody);
      thumpGain.gain.exponentialRampToValueAtTime(0.001, tBody + 0.065);
      thumpOsc.connect(thumpGain);
      this._connectSfx(thumpGain, 0);                       // keep low end centered
      thumpOsc.start(tBody);
      thumpOsc.stop(tBody + 0.07);

      // 4 + 5. Crack + high air (wider stereo)
      if (this.noiseBuffer) {
        // ballistic crack
        const crackSrc = this.ctx.createBufferSource();
        crackSrc.buffer = this.noiseBuffer;
        const crackFilter = this.ctx.createBiquadFilter();
        crackFilter.type = 'bandpass';
        crackFilter.frequency.setValueAtTime((4200 + overdriveTier * 280) * pitchMult, t);
        crackFilter.Q.value = 2.6;
        const crackGain = this.ctx.createGain();
        crackGain.gain.setValueAtTime(0.28 * volMult, t);
        crackGain.gain.exponentialRampToValueAtTime(0.001, t + 0.038);
        crackSrc.connect(crackFilter);
        crackFilter.connect(crackGain);
        this._connectSfx(crackGain, pan * 0.55);
        crackSrc.start(t);
        crackSrc.stop(t + 0.042);

        // high air
        const airSrc = this.ctx.createBufferSource();
        airSrc.buffer = this.noiseBuffer;
        const airHp = this.ctx.createBiquadFilter();
        airHp.type = 'highpass';
        airHp.frequency.setValueAtTime(8500, t);
        const airGain = this.ctx.createGain();
        airGain.gain.setValueAtTime(0.11 * volMult, t);
        airGain.gain.exponentialRampToValueAtTime(0.001, t + 0.02);
        airSrc.connect(airHp);
        airHp.connect(airGain);
        this._connectSfx(airGain, pan * 0.8);
        airSrc.start(t);
        airSrc.stop(t + 0.024);
      }
    } catch (_) {}
  }

  /**
   * 4-Layer Sci-Fi Plasma Laser sound with ±6% pitch jitter, bright electric snap,
   * dual detuned oscillator body through bandpass filter, high ionization air whistle, and compact sub punch.
   */
  playLaser(overdriveTier = 0, { isFirstShot = false, pan = 0 } = {}) {
    if (!this._ready()) return;
    try {
      const t = this.ctx.currentTime;
      const pitchMult = (0.95 + Math.random() * 0.10) * this._nextShotPitchMult();
      const dur = 0.14;
      const baseFreq = (2400 + overdriveTier * 320) * pitchMult;

      // 1. Electric snap (brighter, with distinct burst-start accent)
      const snap = this.ctx.createOscillator();
      const snapGain = this.ctx.createGain();
      snap.type = 'square';
      snap.frequency.setValueAtTime(baseFreq * (isFirstShot ? 2.05 : 1.8), t);
      snap.frequency.exponentialRampToValueAtTime(baseFreq * 0.6, t + 0.012);
      snapGain.gain.setValueAtTime(isFirstShot ? 0.3 : 0.21, t);
      snapGain.gain.exponentialRampToValueAtTime(0.001, t + 0.014);
      snap.connect(snapGain);
      this._connectSfx(snapGain, pan * 0.4);
      snap.start(t);
      snap.stop(t + 0.016);

      if (isFirstShot) {
        const prime = this.ctx.createOscillator();
        const primeGain = this.ctx.createGain();
        prime.type = 'sine';
        prime.frequency.setValueAtTime(5400 * pitchMult, t);
        prime.frequency.exponentialRampToValueAtTime(2200, t + 0.015);
        primeGain.gain.setValueAtTime(0.14, t);
        primeGain.gain.exponentialRampToValueAtTime(0.001, t + 0.016);
        prime.connect(primeGain);
        this._connectSfx(primeGain, pan * 0.5);
        prime.start(t);
        prime.stop(t + 0.018);
      }

      // 2. Main body (two detuned oscillators for thickness)
      const body1 = this.ctx.createOscillator();
      const body2 = this.ctx.createOscillator();
      const bodyGain = this.ctx.createGain();
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(baseFreq, t);
      bp.frequency.exponentialRampToValueAtTime(baseFreq * 0.55, t + dur);
      bp.Q.value = 1.8;

      body1.type = 'sawtooth';
      body2.type = 'square';
      body1.frequency.setValueAtTime(baseFreq, t);
      body2.frequency.setValueAtTime(baseFreq * 1.015, t);
      body1.frequency.exponentialRampToValueAtTime(baseFreq * 0.5, t + dur);
      body2.frequency.exponentialRampToValueAtTime(baseFreq * 0.5 * 1.015, t + dur);

      bodyGain.gain.setValueAtTime(0.18, t);
      bodyGain.gain.exponentialRampToValueAtTime(0.001, t + dur);

      body1.connect(bp);
      body2.connect(bp);
      bp.connect(bodyGain);
      this._connectSfx(bodyGain, pan * 0.35);
      body1.start(t);
      body2.start(t);
      body1.stop(t + dur + 0.01);
      body2.stop(t + dur + 0.01);

      // 3. High ionization whistle + short noise tail
      if (this.noiseBuffer) {
        const air = this.ctx.createBufferSource();
        air.buffer = this.noiseBuffer;
        const hp = this.ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 7000;
        const airGain = this.ctx.createGain();
        airGain.gain.setValueAtTime(0.09, t);
        airGain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
        air.connect(hp);
        hp.connect(airGain);
        this._connectSfx(airGain, pan * 0.7);
        air.start(t);
        air.stop(t + 0.1);
      }

      // 4. Tiny sub punch so lasers feel "impactful"
      const sub = this.ctx.createOscillator();
      const subGain = this.ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(110 + overdriveTier * 15, t);
      sub.frequency.exponentialRampToValueAtTime(55, t + 0.05);
      subGain.gain.setValueAtTime(0.12, t);
      subGain.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
      sub.connect(subGain);
      this._connectSfx(subGain, 0);
      sub.start(t);
      sub.stop(t + 0.06);
    } catch (_) {}
  }

  /**
   * Continuous Mega Laser beam sizzle & energy discharge tick.
   */
  playLaserBeam() {
    if (!this._ready()) return;
    try {
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(380 + Math.random() * 80, t);
      osc.frequency.linearRampToValueAtTime(1400, t + 0.08);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1800, t);
      filter.Q.value = 3.5;

      gain.gain.setValueAtTime(0.08, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.09);
    } catch (_) {}
  }

  /**
   * Filtered noise burst with sweeping low-pass filter + punchy sub-bass detonation thump.
   */
  playExplosion(size = 1) {
    if (!this._ready() || !this.noiseBuffer) return;
    if (!this._canSpawnVoice(28) && size < 1.8) return;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (size < 1.6 && nowMs - (this._lastExplosionMs || 0) < 48) {
      return;
    }
    this._lastExplosionMs = nowMs;
    this.triggerHaptic(size >= 2 ? 'heavy' : 'light');
    const t = this.ctx.currentTime;
    const dur = Math.min(0.88, 0.24 + size * 0.17);

    // 1. Sub-bass chest punch drop
    try {
      const sub = this.ctx.createOscillator();
      const subGain = this.ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(Math.min(165, 98 + size * 24), t);
      sub.frequency.exponentialRampToValueAtTime(30, t + Math.min(0.32, dur * 0.65));
      subGain.gain.setValueAtTime(Math.min(0.32, 0.18 * Math.sqrt(size)), t);
      subGain.gain.exponentialRampToValueAtTime(0.001, t + Math.min(0.34, dur * 0.7));
      sub.connect(subGain);
      subGain.connect(this.masterGain);
      this._trackAudioNode(sub, [subGain]);
      sub.start(t);
      sub.stop(t + Math.min(0.36, dur * 0.72));
    } catch (_) {}

    // 2. Sweeping low-pass detonation roar
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 1.8;
    filter.frequency.setValueAtTime(Math.min(2800, 1300 * size), t);
    filter.frequency.exponentialRampToValueAtTime(68, t + dur);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(Math.min(0.45, 0.22 * Math.sqrt(size)), t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    this._trackAudioNode(src, [filter, gain]);
    src.start(t);
    src.stop(t + dur + 0.02);

    // 3. Sharp mid crack transient + high metallic debris tail on larger blasts
    if (size >= 1.2) {
      const debris = this.ctx.createBufferSource();
      debris.buffer = this.noiseBuffer;
      const dFilt = this.ctx.createBiquadFilter();
      dFilt.type = 'highpass';
      dFilt.frequency.setValueAtTime(2800, t + 0.02);
      const dGain = this.ctx.createGain();
      dGain.gain.setValueAtTime(Math.min(0.16, 0.08 * size), t + 0.02);
      dGain.gain.exponentialRampToValueAtTime(0.001, t + Math.min(0.42, dur * 0.6));
      debris.connect(dFilt);
      dFilt.connect(dGain);
      this._connectSfx(dGain, (Math.random() - 0.5) * 0.6);
      debris.start(t + 0.02);
      debris.stop(t + Math.min(0.45, dur * 0.64));
    }
    if (size >= 1.8) {
      this._duckMusic(0.55, 0.55);
    } else if (size >= 1.1) {
      // Soft 1-2 dB duck for 80-120 ms on big explosions so blasts punch through the mix
      this._duckMusic(0.82, 0.11);
    }
  }

  /**
   * High-pass noise whoosh + sub-bass thump + pitch-shifted harmonic chime for Phase Dash.
   */
  playDash() {
    if (!this._ready()) return;
    this.triggerHaptic('medium');
    const t = this.ctx.currentTime;
    // Brief spatial filter dip on music during Phase Dash invulnerability window (Sound 4.2)
    if (this.musicFilter && !this.muted && !this.muteMusicOnly) {
      try {
        this.musicFilter.frequency.cancelScheduledValues?.(t);
        this.musicFilter.frequency.setTargetAtTime(720, t, 0.02);
        this.musicFilter.frequency.setTargetAtTime(18000, t + 0.16, 0.14);
      } catch (_) {}
    }

    // 1. Sub-bass thump
    try {
      const subOsc = this.ctx.createOscillator();
      const subGain = this.ctx.createGain();
      subOsc.type = 'sine';
      subOsc.frequency.setValueAtTime(130, t);
      subOsc.frequency.exponentialRampToValueAtTime(38, t + 0.16);
      subGain.gain.setValueAtTime(0.28, t);
      subGain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      subOsc.connect(subGain);
      subGain.connect(this.masterGain);
      subOsc.start(t);
      subOsc.stop(t + 0.19);
    } catch (_) {}

    // 2. High-pass noise whoosh
    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(900, t);
      hp.frequency.exponentialRampToValueAtTime(3400, t + 0.18);

      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.22, t);
      nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);

      src.connect(hp);
      hp.connect(nGain);
      nGain.connect(this.masterGain);
      src.start(t);
      src.stop(t + 0.22);
    }

    // 3. Phase chime
    const osc = this.ctx.createOscillator();
    const oGain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(420, t);
    osc.frequency.exponentialRampToValueAtTime(980, t + 0.14);
    oGain.gain.setValueAtTime(0.14, t);
    oGain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    osc.connect(oGain);
    oGain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.19);
  }

  /**
   * Subtle high-pitched chirp when Phase Dash recharges to 100%.
   */
  playDashRecharge() {
    if (!this._ready()) return;
    try {
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1400, t);
      osc.frequency.exponentialRampToValueAtTime(2200, t + 0.06);
      gain.gain.setValueAtTime(0.08, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.09);
    } catch (_) {}
  }

  /**
   * Bright ascending crystalline chime when Atom special comes off cooldown.
   */
  playAtomReady() {
    if (!this._ready()) return;
    try {
      const t = this.ctx.currentTime;
      const notes = [880, 1318.5];
      notes.forEach((freq, idx) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        const st = t + idx * 0.055;
        osc.frequency.setValueAtTime(freq, st);
        osc.frequency.exponentialRampToValueAtTime(freq * 1.12, st + 0.09);
        gain.gain.setValueAtTime(0.085, st);
        gain.gain.exponentialRampToValueAtTime(0.001, st + 0.12);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(st);
        osc.stop(st + 0.13);
      });
    } catch (_) {}
  }

  /**
   * Layered Flak / Scatter Shotgun blast (heavy crack + sub punch + wide cone air blast).
   */
  playShotgun(overdriveTier = 0, { pan = 0 } = {}) {
    if (!this._ready()) return;
    try {
      const t = this.ctx.currentTime;
      const pitchMult = (0.95 + Math.random() * 0.10) * this._nextShotPitchMult();

      // 1. Sharp metallic transient crack
      const snap = this.ctx.createOscillator();
      const snapGain = this.ctx.createGain();
      snap.type = 'triangle';
      snap.frequency.setValueAtTime(1950 * pitchMult, t);
      snap.frequency.exponentialRampToValueAtTime(420, t + 0.022);
      snapGain.gain.setValueAtTime(0.22, t);
      snapGain.gain.exponentialRampToValueAtTime(0.001, t + 0.026);
      snap.connect(snapGain);
      snapGain.connect(this.masterGain);
      snap.start(t);
      snap.stop(t + 0.028);

      // 2. Heavy low-end scatter thump (+3ms micro-offset)
      const sub = this.ctx.createOscillator();
      const sGain = this.ctx.createGain();
      sub.type = 'sawtooth';
      sub.frequency.setValueAtTime((175 + overdriveTier * 20) * pitchMult, t + 0.003);
      sub.frequency.exponentialRampToValueAtTime(38, t + 0.12);
      sGain.gain.setValueAtTime(0.32, t + 0.003);
      sGain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      sub.connect(sGain);
      sGain.connect(this.masterGain);
      sub.start(t + 0.003);
      sub.stop(t + 0.15);

      // 3. Conical pellet noise burst + high air sizzle
      if (this.noiseBuffer) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime((1900 + overdriveTier * 200) * pitchMult, t);
        filter.frequency.exponentialRampToValueAtTime(420, t + 0.11);
        filter.Q.value = 1.4;
        const nGain = this.ctx.createGain();
        nGain.gain.setValueAtTime(0.34, t);
        nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
        src.connect(filter);
        filter.connect(nGain);
        this._connectSfx(nGain, pan);
        src.start(t);
        src.stop(t + 0.13);
      }
    } catch (_) {}
  }

  /**
   * Layered Arc Rail Lance discharge (transient crack + coil kick + magnetic sweep + air tail).
   */
  playRailShot(overdriveTier = 0, { pan = 0 } = {}) {
    if (!this._ready()) return;
    try {
      const t = this.ctx.currentTime;
      const pitchMult = 0.96 + Math.random() * 0.08;

      // 1. Arc Crack Transient
      const snap = this.ctx.createOscillator();
      const snapGain = this.ctx.createGain();
      snap.type = 'square';
      snap.frequency.setValueAtTime(5200 * pitchMult, t);
      snap.frequency.exponentialRampToValueAtTime(980, t + 0.02);
      snapGain.gain.setValueAtTime(0.16, t);
      snapGain.gain.exponentialRampToValueAtTime(0.001, t + 0.022);
      snap.connect(snapGain);
      snapGain.connect(this.masterGain);
      snap.start(t);
      snap.stop(t + 0.025);

      // 2. Capacitor Coil Sub Kick
      const kick = this.ctx.createOscillator();
      const kGain = this.ctx.createGain();
      kick.type = 'sine';
      kick.frequency.setValueAtTime(140, t + 0.003);
      kick.frequency.exponentialRampToValueAtTime(42, t + 0.10);
      kGain.gain.setValueAtTime(0.22, t + 0.003);
      kGain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      kick.connect(kGain);
      kGain.connect(this.masterGain);
      kick.start(t + 0.003);
      kick.stop(t + 0.12);

      // 3. Resonant Sawtooth Magnetic Sweep
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime((3200 + overdriveTier * 300) * pitchMult, t);
      osc.frequency.exponentialRampToValueAtTime(160, t + 0.18);
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(2800 * pitchMult, t);
      filter.frequency.exponentialRampToValueAtTime(360, t + 0.18);
      filter.Q.value = 5.5;
      gain.gain.setValueAtTime(0.28, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      osc.connect(filter);
      filter.connect(gain);
      this._connectSfx(gain, pan * 0.5);
      osc.start(t);
      osc.stop(t + 0.21);

      // 4. High Electric Air Tail
      if (this.noiseBuffer) {
        const air = this.ctx.createBufferSource();
        air.buffer = this.noiseBuffer;
        const hp = this.ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(5600, t);
        const aGain = this.ctx.createGain();
        aGain.gain.setValueAtTime(0.11, t);
        aGain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
        air.connect(hp);
        hp.connect(aGain);
        this._connectSfx(aGain, pan);
        air.start(t);
        air.stop(t + 0.12);
      }
    } catch (_) {}
  }

  /**
   * Plasma Seeker twin-harmonic locking chirp + micro servo transient.
   */
  playSeekerShot(overdriveTier = 0, { pan = 0 } = {}) {
    if (!this._ready()) return;
    try {
      const t = this.ctx.currentTime;
      const pitchMult = 0.95 + Math.random() * 0.10;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime((980 + overdriveTier * 90) * pitchMult, t);
      osc.frequency.exponentialRampToValueAtTime(520, t + 0.1);
      gain.gain.setValueAtTime(0.15, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      osc.connect(gain);
      this._connectSfx(gain, pan * 0.4);
      osc.start(t);
      osc.stop(t + 0.12);

      const lockTick = this.ctx.createOscillator();
      const ltGain = this.ctx.createGain();
      lockTick.type = 'triangle';
      lockTick.frequency.setValueAtTime(2100 * pitchMult, t);
      lockTick.frequency.exponentialRampToValueAtTime(1400, t + 0.025);
      ltGain.gain.setValueAtTime(0.075, t);
      ltGain.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
      lockTick.connect(ltGain);
      ltGain.connect(this.masterGain);
      lockTick.start(t);
      lockTick.stop(t + 0.032);
    } catch (_) {}
  }

  /**
   * Smart Micro-Missile launch dart.
   */
  playMicroMissile() {
    if (!this._ready()) return;
    try {
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(600, t);
      osc.frequency.exponentialRampToValueAtTime(1800, t + 0.08);
      gain.gain.setValueAtTime(0.12, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.1);
    } catch (_) {}
  }

  /**
   * Ascending arpeggio synth chime scaled to current combo pitch.
   */
  playComboChime(combo = 1) {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    const baseHz = 330 * Math.pow(1.045, Math.min(20, combo));
    const ratios = combo >= 10 ? [1, 1.25, 1.5, 2.0] : [1, 1.25, 1.5];

    for (let i = 0; i < ratios.length; i++) {
      const start = t + i * 0.032;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseHz * ratios[i], start);
      gain.gain.setValueAtTime(0.075, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.12);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(start);
      osc.stop(start + 0.13);
    }
  }

  playPowerUp(combo = 1) {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    const baseHz = 440 * Math.pow(1.03, Math.min(12, combo));
    const notes = [1, 1.25, 1.5, 2];

    for (let i = 0; i < notes.length; i++) {
      const start = t + i * 0.052;
      const freq = baseHz * notes[i];
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.135, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.19);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(start);
      osc.stop(start + 0.2);

      // Subtle high-octave crystal shimmer on final two steps
      if (i >= 2) {
        const shim = this.ctx.createOscillator();
        const sGain = this.ctx.createGain();
        shim.type = 'sine';
        shim.frequency.setValueAtTime(freq * 2, start);
        sGain.gain.setValueAtTime(0.05, start);
        sGain.gain.exponentialRampToValueAtTime(0.001, start + 0.22);
        shim.connect(sGain);
        sGain.connect(this.masterGain);
        shim.start(start);
        shim.stop(start + 0.24);
      }
    }
  }

  playPlayerHit(pan = 0) {
    if (!this._ready()) return;
    this._claimHitVoice(100, 180);
    const t = this.ctx.currentTime;

    // Layer 1: Tearing hull puncture sawtooth
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, t);
    osc.frequency.exponentialRampToValueAtTime(45, t + 0.28);
    gain.gain.setValueAtTime(0.28, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.30);
    osc.connect(gain);
    this._connectSfx(gain, pan);
    osc.start(t);
    osc.stop(t + 0.31);

    // Layer 2: Visceral low-end sub-thud (punchy 140Hz -> 38Hz impact kick)
    const kick = this.ctx.createOscillator();
    const kickGain = this.ctx.createGain();
    kick.type = 'sine';
    kick.frequency.setValueAtTime(140, t);
    kick.frequency.exponentialRampToValueAtTime(38, t + 0.22);
    kickGain.gain.setValueAtTime(0.35, t);
    kickGain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    kick.connect(kickGain);
    this._connectSfx(kickGain, pan);
    kick.start(t);
    kick.stop(t + 0.25);
  }

  playShieldDeflect(pan = 0) {
    if (!this._ready()) return;
    if (!this._claimHitVoice(80, 95)) return;
    try {
      const t = this.ctx.currentTime;
      const jitter = 0.96 + Math.random() * 0.08;
      // Metallic bell dual-tone clang + electric deflection snap
      for (const [freq, amp, dur] of [[1420 * jitter, 0.18, 0.14], [2180 * jitter, 0.09, 0.09]]) {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.56, t + dur);
        gain.gain.setValueAtTime(amp, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + dur + 0.02);
        osc.connect(gain);
        this._connectSfx(gain, pan * 0.5);
        osc.start(t);
        osc.stop(t + dur + 0.03);
      }
    } catch (_) {}
  }

  playAtomShieldActivate() {
    if (!this._ready()) return;
    try {
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(180, t);
      osc.frequency.exponentialRampToValueAtTime(840, t + 0.35);
      gain.gain.setValueAtTime(0.28, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.45);
    } catch (_) {}
  }

  playGraze(pan = 0) {
    if (!this._ready()) return;
    if (!this._claimHitVoice(10, 45)) return;
    try {
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(2200, t);
      osc.frequency.exponentialRampToValueAtTime(3400, t + 0.045);
      gain.gain.setValueAtTime(0.095, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
      osc.connect(gain);
      this._connectSfx(gain, pan || (Math.random() - 0.5) * 0.4);
      osc.start(t);
      osc.stop(t + 0.06);

      // High crystal sparkle overtone
      const chime = this.ctx.createOscillator();
      const cGain = this.ctx.createGain();
      chime.type = 'sine';
      chime.frequency.setValueAtTime(4400, t + 0.01);
      chime.frequency.exponentialRampToValueAtTime(5600, t + 0.06);
      cGain.gain.setValueAtTime(0.055, t + 0.01);
      cGain.gain.exponentialRampToValueAtTime(0.001, t + 0.068);
      chime.connect(cGain);
      this._connectSfx(cGain, (Math.random() - 0.5) * 0.6);
      chime.start(t + 0.01);
      chime.stop(t + 0.07);
    } catch (_) {}
  }

  playPhaseBreak() {
    if (!this._ready()) return;
    try {
      const t = this.ctx.currentTime;
      this._duckMusic(0.55, 0.35);

      const sub = this.ctx.createOscillator();
      const subGain = this.ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(140, t);
      sub.frequency.exponentialRampToValueAtTime(32, t + 0.36);
      subGain.gain.setValueAtTime(0.32, t);
      subGain.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
      sub.connect(subGain);
      subGain.connect(this.masterGain);
      sub.start(t);
      sub.stop(t + 0.4);

      const sweep = this.ctx.createOscillator();
      const swGain = this.ctx.createGain();
      sweep.type = 'sawtooth';
      sweep.frequency.setValueAtTime(280, t + 0.03);
      sweep.frequency.exponentialRampToValueAtTime(1180, t + 0.28);
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(900, t);
      bp.Q.value = 2.0;
      swGain.gain.setValueAtTime(0.18, t + 0.03);
      swGain.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
      sweep.connect(bp);
      bp.connect(swGain);
      this._connectSfx(swGain, 0);
      sweep.start(t + 0.03);
      sweep.stop(t + 0.34);
    } catch (_) {}
  }

  playNewBest() {
    if (!this._ready()) return;
    try {
      const t = this.ctx.currentTime;
      const notes = [587.33, 739.99, 880.0, 1174.66]; // D5 F#5 A5 D6
      for (let i = 0; i < notes.length; i++) {
        const start = t + i * 0.07;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(notes[i], start);
        gain.gain.setValueAtTime(0.16, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.28);
        osc.connect(gain);
        this._connectSfx(gain, (i - 1.5) * 0.2);
        osc.start(start);
        osc.stop(start + 0.3);
      }
    } catch (_) {}
  }

  playWaveCleared(actIndex = 1) {
    if (!this._ready()) return;
    try {
      // Leave a brief near-silence breather (~160 ms) so the clear fanfare punches cleanly
      this._duckMusic(0.20, 0.22);
      const t = this.ctx.currentTime + 0.06;
      const semitones = Math.max(0, Math.min(4, (Number(actIndex) || 1) - 1)) * 2;
      const pitchMult = Math.pow(2, semitones / 12);
      const notes = [523.25, 659.25, 783.99, 1046.5].map((f) => f * pitchMult); // Act-shifted major fanfare
      for (let i = 0; i < notes.length; i++) {
        const start = t + i * 0.068;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(notes[i], start);
        gain.gain.setValueAtTime(0.17, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.30);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(start);
        osc.stop(start + 0.32);

        if (i === notes.length - 1) {
          const fifth = this.ctx.createOscillator();
          const fGain = this.ctx.createGain();
          fifth.type = 'sine';
          fifth.frequency.setValueAtTime(1567.98, start);
          fGain.gain.setValueAtTime(0.085, start);
          fGain.gain.exponentialRampToValueAtTime(0.001, start + 0.42);
          fifth.connect(fGain);
          fGain.connect(this.masterGain);
          fifth.start(start);
          fifth.stop(start + 0.44);
        }
      }
    } catch (_) {}
  }

  playHyperOverdrive() {
    if (!this._ready()) return;
    try {
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(280, t);
      osc.frequency.exponentialRampToValueAtTime(980, t + 0.32);
      gain.gain.setValueAtTime(0.26, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.36);
    } catch (_) {}
  }

  playMissileLaunch() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(280, t);
    osc.frequency.exponentialRampToValueAtTime(640, t + 0.14);
    gain.gain.setValueAtTime(0.11, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.17);
  }

  /**
   * Pre-loads optional nuclear buffer (unused — procedural 4-layer nuke synth handles all blasts cleanly).
   */
  _loadNuclearAudio() {}

  /**
   * Sound of weapon mode switch click + harmonic tone.
   */
  playWeaponSwitch(mode = 'bullet') {
    if (!this._ready()) return;
    try {
      const t = this.ctx.currentTime;
      const baseFreq = mode === 'laser' ? 880 : mode === 'seeker' ? 660 : mode === 'shotgun' ? 420 : 540;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(baseFreq * 0.78, t);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.18, t + 0.08);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.14, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.12);
    } catch (_) {}
  }

  /**
   * 0.22s high-pitched crystalline capacitor charge before Atom detonation.
   */
  playAtomCharge() {
    if (!this._ready()) return;
    try {
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const harmonic = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(360, t);
      osc.frequency.exponentialRampToValueAtTime(1600, t + 0.21);

      harmonic.type = 'triangle';
      harmonic.frequency.setValueAtTime(720, t);
      harmonic.frequency.exponentialRampToValueAtTime(2400, t + 0.21);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.24, t + 0.04);
      gain.gain.linearRampToValueAtTime(0.32, t + 0.18);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);

      osc.connect(gain);
      harmonic.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      harmonic.start(t);
      osc.stop(t + 0.24);
      harmonic.stop(t + 0.24);
    } catch (_) {}
  }

  /**
   * Crisp harmonic confirmation chime when Atom or TSAR intercepts a Boss Doomsday Bomb mid-air.
   */
  playBombDefusalChime() {
    if (!this._ready()) return;
    try {
      const t = this.ctx.currentTime;
      const notes = [880, 1174.66, 1760];
      notes.forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const st = t + i * 0.045;
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, st);
        gain.gain.setValueAtTime(0.001, st);
        gain.gain.linearRampToValueAtTime(0.18, st + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, st + 0.22);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(st);
        osc.stop(st + 0.24);
      });
    } catch (_) {}
  }

  /**
   * Sound of nuclear missile rocket ignition, booster whistle, and exhaust roar from spaceship.
   * @param {number} [flightDuration]
   */
  playNukeLaunch(flightDuration = 0.42) {
    if (!this._ready()) return;
    try {
      const t = this.ctx.currentTime;
      const dur = Math.max(0.28, Math.min(1.4, Number(flightDuration) || 0.42));

      // 1. Deep rocket thruster motor roar (sawtooth/triangle ascending sweep)
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const filter = this.ctx.createBiquadFilter();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(68, t);
      osc.frequency.exponentialRampToValueAtTime(240, t + dur);

      // 2. Crisp booster whistle / supersonic ascent sweep
      const whistle = this.ctx.createOscillator();
      const whistleGain = this.ctx.createGain();
      whistle.type = 'sine';
      whistle.frequency.setValueAtTime(320, t);
      whistle.frequency.exponentialRampToValueAtTime(980, t + dur);
      whistleGain.gain.setValueAtTime(0.001, t);
      whistleGain.gain.linearRampToValueAtTime(0.18, t + 0.05);
      whistleGain.gain.exponentialRampToValueAtTime(0.001, t + dur + 0.08);
      whistle.connect(whistleGain);
      whistleGain.connect(this.masterGain);
      whistle.start(t);
      whistle.stop(t + dur + 0.1);

      // 3. Sub punch thump on ignition
      const thump = this.ctx.createOscillator();
      const thumpGain = this.ctx.createGain();
      thump.type = 'sine';
      thump.frequency.setValueAtTime(135, t);
      thump.frequency.exponentialRampToValueAtTime(36, t + 0.22);
      thumpGain.gain.setValueAtTime(0.45, t);
      thumpGain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      thump.connect(thumpGain);
      thumpGain.connect(this.masterGain);
      thump.start(t);
      thump.stop(t + 0.26);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(260, t);
      filter.frequency.linearRampToValueAtTime(920, t + dur);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.44, t + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur + 0.14);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + dur + 0.16);

      // 4. High-pressure rocket nozzle exhaust whoosh
      if (this.noiseBuffer) {
        const noise = this.ctx.createBufferSource();
        noise.buffer = this.noiseBuffer;
        const nFilter = this.ctx.createBiquadFilter();
        const nGain = this.ctx.createGain();

        nFilter.type = 'bandpass';
        nFilter.frequency.setValueAtTime(480, t);
        nFilter.frequency.linearRampToValueAtTime(1450, t + dur);
        nFilter.Q.value = 1.2;

        nGain.gain.setValueAtTime(0.001, t);
        nGain.gain.linearRampToValueAtTime(0.38, t + 0.04);
        nGain.gain.exponentialRampToValueAtTime(0.001, t + dur + 0.12);

        noise.connect(nFilter);
        nFilter.connect(nGain);
        nGain.connect(this.masterGain);
        noise.start(t);
        noise.stop(t + dur + 0.14);
      }
    } catch (_) {}
  }

  /**
   * Synthesize heavy, subterranean room-shaking sub-bass infrasound (24 Hz – 55 Hz).
   * Shakes the floor and speakers during atomic detonation.
   * @param {number} tShock
   */
  _playNuclearSubBass(tShock) {
    if (!this.ctx) return;
    try {
      // Dual ultra-low sub-bass infrasound oscillators
      const subSine = this.ctx.createOscillator();
      const subTri = this.ctx.createOscillator();
      const subGain = this.ctx.createGain();
      const subFilter = this.ctx.createBiquadFilter();
      const bassEQ = this.ctx.createBiquadFilter();

      subSine.type = 'sine';
      subSine.frequency.setValueAtTime(54, tShock);
      subSine.frequency.exponentialRampToValueAtTime(24, tShock + 3.2);

      subTri.type = 'triangle';
      subTri.frequency.setValueAtTime(72, tShock);
      subTri.frequency.exponentialRampToValueAtTime(30, tShock + 2.8);

      subFilter.type = 'lowpass';
      subFilter.frequency.setValueAtTime(85, tShock);
      subFilter.Q.value = 3.6; // High resonance for deep chest thump

      bassEQ.type = 'lowshelf';
      bassEQ.frequency.setValueAtTime(70, tShock);
      bassEQ.gain.setValueAtTime(14, tShock); // +14 dB sub-bass boost

      subGain.gain.setValueAtTime(0.001, tShock);
      subGain.gain.linearRampToValueAtTime(1.35, tShock + 0.04);
      subGain.gain.exponentialRampToValueAtTime(0.001, tShock + 3.6);

      subSine.connect(subFilter);
      subTri.connect(subFilter);
      subFilter.connect(bassEQ);
      bassEQ.connect(subGain);
      subGain.connect(this.masterGain);

      subSine.start(tShock);
      subTri.start(tShock);
      subSine.stop(tShock + 3.8);
      subTri.stop(tShock + 3.8);
    } catch (_) {}
  }

  /**
   * Simulates the acoustic signature of a ~21-kiloton atmospheric airburst
   * (Fat Man detonation) observed from medium-range distance (~1 km).
   *
   * 1. Ground-Coupled Seismic Wave (15 Hz – 60 Hz) - Arrives at t + 2.0s
   * 2. Primary Atmospheric Shock Wave (20 Hz – 12,000 Hz) - Arrives at t + 3.0s (Friedlander crack)
   * 3. Terrain & Mach Stem Reflection (80 Hz – 1,500 Hz) - Arrives at t + 3.16s (Double-boom echo)
   * 4. Prolonged Acoustic Rumble & Infrasound Tail (20 Hz – 250 Hz) - Sustained rolling roar
   *
   * @param {number} delaySec Delay before airborne shockwave arrives (default: 0s when called at shock time)
   */
  playAtomicBomb(delaySec = 0, { skipHaptic = false } = {}) {
    if (!this._ready()) return;
    if (!skipHaptic) {
      this.triggerHaptic('nuke');
    }
    this._duckMusic(0.28, 1.45);
    try {
      const t = this.ctx.currentTime;
      const tShock = t + Math.max(0, delaySec);

      // Layer the massive room-shaking subterranean sub-bass & 100% procedural 4-layer atmospheric airburst synth!
      this._playNuclearSubBass(tShock);

      // 2. Procedural 4-layer acoustic synthesizer fallback
      const hasPreShockWindow = delaySec >= 1.1;
      const tSeismic = hasPreShockWindow ? t + (delaySec - 1.0) : t;
      const tMach = tShock + 0.16;
      const tailDuration = 3.2;

      // Distortion curve for acoustic shockwave non-linear steepening
      if (!this._subDistortionCurve) {
        const n_samples = 2048;
        const curve = new Float32Array(n_samples);
        const k = 16;
        for (let i = 0; i < n_samples; ++i) {
          const x = (i * 2) / n_samples - 1;
          curve[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
        }
        this._subDistortionCurve = curve;
      }

      // =========================================================================
      // 1. Ground-Coupled Seismic Wave (Pre-Shock Rumble: 15 Hz – 60 Hz)
      // =========================================================================
      const seismicOsc = this.ctx.createOscillator();
      const seismicGain = this.ctx.createGain();
      const seismicFilter = this.ctx.createBiquadFilter();

      seismicOsc.type = 'sine';
      seismicOsc.frequency.setValueAtTime(22, tSeismic);
      if (hasPreShockWindow) {
        seismicOsc.frequency.linearRampToValueAtTime(54, tSeismic + 0.6);
        seismicOsc.frequency.linearRampToValueAtTime(32, tShock);
      } else {
        seismicOsc.frequency.linearRampToValueAtTime(52, tShock + 0.08);
        seismicOsc.frequency.linearRampToValueAtTime(28, tShock + 0.28);
      }

      seismicFilter.type = 'lowpass';
      seismicFilter.frequency.setValueAtTime(60, tSeismic);
      seismicFilter.Q.value = 2.4;

      const sPeakT = hasPreShockWindow ? Math.max(tSeismic + 0.05, tShock - 0.05) : tShock + 0.05;
      const sEndT = Math.max(sPeakT + 0.15, tShock + 0.24);
      seismicGain.gain.setValueAtTime(0.0001, tSeismic);
      seismicGain.gain.linearRampToValueAtTime(0.44, sPeakT);
      seismicGain.gain.exponentialRampToValueAtTime(0.001, sEndT);

      seismicOsc.connect(seismicFilter);
      seismicFilter.connect(seismicGain);
      seismicGain.connect(this.masterGain);

      seismicOsc.start(tSeismic);
      seismicOsc.stop(sEndT + 0.05);

    // =========================================================================
    // 2. Primary Atmospheric Shock Wave (Initial Crack: 20 Hz – 12,000 Hz)
    //    Friedlander waveform: Abrupt rise to peak overpressure + suction phase
    // =========================================================================
    if (this.noiseBuffer) {
      const crackSrc = this.ctx.createBufferSource();
      crackSrc.buffer = this.noiseBuffer;

      const crackFilter = this.ctx.createBiquadFilter();
      crackFilter.type = 'highpass';
      crackFilter.frequency.setValueAtTime(320, tShock);
      crackFilter.frequency.exponentialRampToValueAtTime(45, tShock + 0.08);

      const crackGain = this.ctx.createGain();
      // Friedlander peak: instantaneous rise (< 2 ms)
      crackGain.gain.setValueAtTime(0.0001, tShock);
      crackGain.gain.linearRampToValueAtTime(0.95, tShock + 0.0018);
      crackGain.gain.exponentialRampToValueAtTime(0.001, tShock + 0.065);

      crackSrc.connect(crackFilter);
      crackFilter.connect(crackGain);
      crackGain.connect(this.masterGain);

      crackSrc.start(tShock);
      crackSrc.stop(tShock + 0.08);
    }

    // Heavy low-end impulse for the primary crack
    const crackSub = this.ctx.createOscillator();
    const crackSubGain = this.ctx.createGain();
    const shaper = this.ctx.createWaveShaper();
    shaper.curve = this._subDistortionCurve;

    crackSub.type = 'sine';
    crackSub.frequency.setValueAtTime(140, tShock);
    crackSub.frequency.exponentialRampToValueAtTime(42, tShock + 0.04);
    crackSub.frequency.linearRampToValueAtTime(26, tShock + 0.35);

    crackSubGain.gain.setValueAtTime(0.0001, tShock);
    crackSubGain.gain.linearRampToValueAtTime(0.88, tShock + 0.002);
    crackSubGain.gain.exponentialRampToValueAtTime(0.48, tShock + 0.12);
    crackSubGain.gain.exponentialRampToValueAtTime(0.001, tShock + 0.4);

    crackSub.connect(shaper);
    shaper.connect(crackSubGain);
    crackSubGain.connect(this.masterGain);

    crackSub.start(tShock);
    crackSub.stop(tShock + 0.45);

    // =========================================================================
    // 3. Terrain & Mach Stem Reflection (Double-Boom Echo: 80 Hz – 1,500 Hz)
    //    Delayed by ~160ms after initial crack
    // =========================================================================
    const machOsc = this.ctx.createOscillator();
    const machGain = this.ctx.createGain();
    const machFilter = this.ctx.createBiquadFilter();

    machOsc.type = 'triangle';
    machOsc.frequency.setValueAtTime(110, tMach);
    machOsc.frequency.exponentialRampToValueAtTime(52, tMach + 0.14);

    machFilter.type = 'bandpass';
    machFilter.frequency.setValueAtTime(240, tMach);
    machFilter.Q.value = 1.8;

    machGain.gain.setValueAtTime(0.0001, tMach);
    machGain.gain.linearRampToValueAtTime(0.72, tMach + 0.006);
    machGain.gain.exponentialRampToValueAtTime(0.001, tMach + 0.22);

    machOsc.connect(machFilter);
    machFilter.connect(machGain);
    machGain.connect(this.masterGain);

    machOsc.start(tMach);
    machOsc.stop(tMach + 0.25);

    if (this.noiseBuffer) {
      const machNoise = this.ctx.createBufferSource();
      machNoise.buffer = this.noiseBuffer;

      const machLp = this.ctx.createBiquadFilter();
      machLp.type = 'lowpass';
      machLp.frequency.setValueAtTime(1200, tMach);
      machLp.frequency.exponentialRampToValueAtTime(180, tMach + 0.18);
      machLp.Q.value = 2.2;

      const machNoiseGain = this.ctx.createGain();
      machNoiseGain.gain.setValueAtTime(0.0001, tMach);
      machNoiseGain.gain.linearRampToValueAtTime(0.58, tMach + 0.008);
      machNoiseGain.gain.exponentialRampToValueAtTime(0.001, tMach + 0.2);

      machNoise.connect(machLp);
      machLp.connect(machNoiseGain);
      machNoiseGain.connect(this.masterGain);

      machNoise.start(tMach);
      machNoise.stop(tMach + 0.22);
    }

    // =========================================================================
    // 4. Prolonged Acoustic Rumble & Infrasound Tail (20 Hz – 250 Hz)
    //    Rolling thunder decaying across several seconds
    // =========================================================================
    const tailSub = this.ctx.createOscillator();
    const tailSubHarmonic = this.ctx.createOscillator();
    const tailGain = this.ctx.createGain();
    const tailLfo = this.ctx.createOscillator();
    const tailLfoGain = this.ctx.createGain();

    tailSub.type = 'sine';
    tailSub.frequency.setValueAtTime(48, tShock);
    tailSub.frequency.exponentialRampToValueAtTime(28, tShock + 1.2);
    tailSub.frequency.linearRampToValueAtTime(20, tShock + tailDuration);

    tailSubHarmonic.type = 'triangle';
    tailSubHarmonic.frequency.setValueAtTime(58, tShock);
    tailSubHarmonic.frequency.exponentialRampToValueAtTime(32, tShock + 1.5);
    tailSubHarmonic.frequency.linearRampToValueAtTime(24, tShock + tailDuration);

    // LFO tremolo simulating rolling atmospheric pressure displacement
    tailLfo.type = 'sine';
    tailLfo.frequency.setValueAtTime(3.8, tShock);
    tailLfo.frequency.linearRampToValueAtTime(1.4, tShock + tailDuration);
    tailLfoGain.gain.value = 0.16;

    tailLfo.connect(tailLfoGain);
    tailLfoGain.connect(tailGain.gain);

    tailGain.gain.setValueAtTime(0.0001, tShock);
    tailGain.gain.linearRampToValueAtTime(0.62, tShock + 0.18);
    tailGain.gain.exponentialRampToValueAtTime(0.38, tShock + 1.5);
    tailGain.gain.exponentialRampToValueAtTime(0.18, tShock + 3.0);
    tailGain.gain.exponentialRampToValueAtTime(0.0001, tShock + tailDuration);

    tailSub.connect(tailGain);
    tailSubHarmonic.connect(tailGain);
    tailGain.connect(this.masterGain);

    tailSub.start(tShock);
    tailSubHarmonic.start(tShock);
    tailLfo.start(tShock);
    tailSub.stop(tShock + tailDuration);
    tailSubHarmonic.stop(tShock + tailDuration);
    tailLfo.stop(tShock + tailDuration);

    // Rolling atmospheric roar noise buffer
    if (this.noiseBuffer) {
      const roarSrc = this.ctx.createBufferSource();
      roarSrc.buffer = this.noiseBuffer;

      const roarFilter = this.ctx.createBiquadFilter();
      roarFilter.type = 'lowpass';
      roarFilter.frequency.setValueAtTime(250, tShock);
      roarFilter.frequency.exponentialRampToValueAtTime(120, tShock + 1.0);
      roarFilter.frequency.exponentialRampToValueAtTime(35, tShock + tailDuration);
      roarFilter.Q.value = 3.8;

      const roarGain = this.ctx.createGain();
      roarGain.gain.setValueAtTime(0.0001, tShock);
      roarGain.gain.linearRampToValueAtTime(0.52, tShock + 0.15);
      roarGain.gain.exponentialRampToValueAtTime(0.32, tShock + 1.4);
      roarGain.gain.exponentialRampToValueAtTime(0.14, tShock + 2.8);
      roarGain.gain.exponentialRampToValueAtTime(0.0001, tShock + tailDuration);

      roarSrc.connect(roarFilter);
      roarFilter.connect(roarGain);
      roarGain.connect(this.masterGain);

      roarSrc.start(tShock);
      roarSrc.stop(tShock + tailDuration);
    }
    } catch (_) {}
  }

  /**
   * Deep seismic sub-bass build-up rumble during TSAR BOMBA charge (0.35s).
   */
  playTsarCharge() {
    if (!this._ready()) return;
    try {
      const t = this.ctx.currentTime;
      const sub = this.ctx.createOscillator();
      const siren = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const lp = this.ctx.createBiquadFilter();

      sub.type = 'sawtooth';
      sub.frequency.setValueAtTime(38, t);
      sub.frequency.exponentialRampToValueAtTime(86, t + 0.34);

      siren.type = 'sine';
      siren.frequency.setValueAtTime(150, t);
      siren.frequency.exponentialRampToValueAtTime(480, t + 0.34);

      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(160, t);
      lp.frequency.linearRampToValueAtTime(520, t + 0.34);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.45, t + 0.08);
      gain.gain.linearRampToValueAtTime(0.55, t + 0.31);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.36);

      sub.connect(lp);
      siren.connect(lp);
      lp.connect(gain);
      gain.connect(this.masterGain);
      sub.start(t);
      siren.start(t);
      sub.stop(t + 0.38);
      siren.stop(t + 0.38);
    } catch (_) {}
  }

  /**
   * Snappy B-2 bomb bay release & AN602 Tsar Bomba arming drop (0.35s).
   */
  playTsarRelease() {
    if (!this._ready()) return;
    try {
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const filter = this.ctx.createBiquadFilter();

      // Deep hydraulic bay unlatch + fast falling bomb turbine pitch
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(210, t);
      osc.frequency.exponentialRampToValueAtTime(64, t + 0.34);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(620, t);
      filter.frequency.exponentialRampToValueAtTime(180, t + 0.34);
      filter.Q.value = 3.2;

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.40, t + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.36);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.38);
    } catch (_) {}
  }

  /**
   * Tsar Bomba Heavy Thermonuclear Detonation (~1.8s tail synced with 2.10s mobile sequence).
   */
  playTsarBomba() {
    if (!this._ready()) {
      this.triggerHaptic('tsar');
    this._duckMusic(0.18, 2.2);
      return;
    }
    this.triggerHaptic('tsar');
    this._duckMusic(0.18, 2.2);
    const t = this.ctx.currentTime;
    const totalTail = 1.9;

    try {
      // 1. Primary Nuclear Airburst Core (single pass to avoid mobile WebAudio node overload)
      this.playAtomicBomb(0, { skipHaptic: true });

      // 2. Heavy Subterranean Infrasound Engine (16 Hz - 44 Hz across blast)
      const subGain = this.ctx.createGain();
      const bassShelf = this.ctx.createBiquadFilter();
      const subLP = this.ctx.createBiquadFilter();

      bassShelf.type = 'lowshelf';
      bassShelf.frequency.setValueAtTime(85, t);
      bassShelf.gain.setValueAtTime(18, t);

      subLP.type = 'lowpass';
      subLP.frequency.setValueAtTime(145, t);
      subLP.frequency.exponentialRampToValueAtTime(42, t + totalTail);
      subLP.Q.value = 3.6;

      subGain.gain.setValueAtTime(0.001, t);
      subGain.gain.linearRampToValueAtTime(2.4, t + 0.03);
      subGain.gain.exponentialRampToValueAtTime(0.85, t + 0.85);
      subGain.gain.exponentialRampToValueAtTime(0.0001, t + totalTail);

      subLP.connect(bassShelf);
      bassShelf.connect(subGain);
      subGain.connect(this.masterGain);

      for (const [type, fStart, fEnd] of [
        ['sine', 46, 18],
        ['triangle', 68, 24],
        ['sawtooth', 38, 18],
      ]) {
        const osc = this.ctx.createOscillator();
        osc.type = type;
        osc.frequency.setValueAtTime(fStart, t);
        osc.frequency.exponentialRampToValueAtTime(fEnd, t + totalTail);
        osc.connect(subLP);
        osc.start(t);
        osc.stop(t + totalTail + 0.08);
      }

      // 3. Compact Rolling Thermonuclear Pressure Roar
      if (this.noiseBuffer) {
        const roarSrc = this.ctx.createBufferSource();
        roarSrc.buffer = this.noiseBuffer;
        roarSrc.loop = true;

        const roarLP = this.ctx.createBiquadFilter();
        roarLP.type = 'lowpass';
        roarLP.frequency.setValueAtTime(520, t);
        roarLP.frequency.exponentialRampToValueAtTime(90, t + totalTail);
        roarLP.Q.value = 2.6;

        const roarGain = this.ctx.createGain();
        roarGain.gain.setValueAtTime(0.001, t);
        roarGain.gain.linearRampToValueAtTime(1.25, t + 0.06);
        roarGain.gain.exponentialRampToValueAtTime(0.35, t + 1.0);
        roarGain.gain.exponentialRampToValueAtTime(0.0001, t + totalTail);

        roarSrc.connect(roarLP);
        roarLP.connect(roarGain);
        roarGain.connect(this.masterGain);
        roarSrc.start(t);
        roarSrc.stop(t + totalTail + 0.08);
      }
    } catch (_) {}
  }

  _startBassScheduler() {
    if (this._bassTimerId) return;
    const worldPatterns = {
      1: [55, 55, 65.41, 55, 73.42, 55, 65.41, 82.41],       // Drift Plains: A-minor synthwave
      2: [73.42, 73.42, 87.31, 73.42, 98.0, 73.42, 87.31, 110.0], // Void Spires: D-dorian rift
      3: [46.25, 49.0, 61.74, 46.25, 69.3, 49.0, 73.42, 61.74],   // Nebula Wastes: F# phrygian
      4: [69.3, 69.3, 82.41, 103.83, 69.3, 92.5, 103.83, 123.47], // Chrono Expanse: C# harmonic
      5: [41.2, 41.2, 49.0, 55.0, 41.2, 61.74, 65.41, 77.78],     // Aether Core: E industrial
    };

    this._bassTimerId = window.setInterval(() => {
      if (!this.ctx || this.ctx.state !== 'running') return;
      if (this.muted || (this._pausedMode && !this._titleMode)) {
        this._nextBassTime = this.ctx.currentTime + 0.08;
        return;
      }
      const lookahead = 0.12;
      const pattern = worldPatterns[this._worldMode] || worldPatterns[1];

      if (this._nextBassTime < this.ctx.currentTime) {
        this._nextBassTime = this.ctx.currentTime;
      }

      while (this._nextBassTime < this.ctx.currentTime + lookahead) {
        if (!this.muted) {
          if (this._titleMode) {
            if (!this._pausedMode) {
              this._scheduleMenuBeat(this._nextBassTime, this._menuGrooveStep);
            }
          } else {
            const freq = pattern[this._bassStep % pattern.length];
            this._scheduleBassNote(this._nextBassTime, freq);
            if (this._bossMode && !this._pausedMode) {
              this._scheduleBossLead(this._nextBassTime, this._bassStep, pattern);
            }
          }
        }
        const waveBpmBoost = Math.min(20, Math.max(0, (this._waveMode || 1) - 1) * 1.1);
        const comboBpmBoost = Math.min(14, Math.max(0, (this._comboMode || 1) - 1) * 1.0);
        const phaseBpmBoost = this._bossMode && (this._bossPhaseMode || 1) >= 2
          ? ((this._bossPhaseMode || 1) >= 3 ? 13 : 7)
          : 0;
        const hyperBpmBoost = this._hyperMode ? 6 : 0;
        const bpm = this._bossMode
          ? Math.min(172, 140 + comboBpmBoost * 0.7 + phaseBpmBoost + hyperBpmBoost)
          : this._titleMode
            ? 134
            : 118 + waveBpmBoost + comboBpmBoost + hyperBpmBoost;
        const eighthStep = 60 / bpm / 2;
        this._nextBassTime += eighthStep;
        this._bassStep = (this._bassStep + 1) % pattern.length;
        this._menuGrooveStep = (this._menuGrooveStep + 1) % 16;
      }
    }, 35);
  }

  _scheduleBossLead(time, step, pattern) {
    try {
      const targetOut = this.musicGain || this.masterGain;
      const s = step % pattern.length;
      // Driving boss octave arp + punchy kick accent on downbeats
      if (s % 2 === 1) {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const leadMult = s % 4 === 3 ? 4 : 3;
        osc.type = 'square';
        osc.frequency.setValueAtTime(pattern[s] * leadMult, time);
        gain.gain.setValueAtTime(0.032, time);
        gain.gain.exponentialRampToValueAtTime(0.001, time + 0.11);
        osc.connect(gain);
        gain.connect(targetOut);
        osc.start(time);
        osc.stop(time + 0.12);
      }
      if (s % 4 === 0) {
        const kick = this.ctx.createOscillator();
        const kGain = this.ctx.createGain();
        kick.type = 'sine';
        kick.frequency.setValueAtTime(118, time);
        kick.frequency.exponentialRampToValueAtTime(38, time + 0.08);
        kGain.gain.setValueAtTime(0.095, time);
        kGain.gain.exponentialRampToValueAtTime(0.001, time + 0.09);
        kick.connect(kGain);
        kGain.connect(targetOut);
        kick.start(time);
        kick.stop(time + 0.1);
      }
    } catch (_) {}
  }

  /**
   * Upbeat, bouncy arcade menu groove (synth bass + catchy plucked lead + crisp kick/hat pulse).
   */
  _scheduleMenuBeat(time, step) {
    try {
      const targetOut = this.musicGain || this.masterGain;
      const s = step % 16;

      // 1. Syncopated bouncy electro bassline (A2-C3-D3-E3 / G2 / F2)
      const bassNotes = [110, 0, 130.81, 146.83, 110, 0, 164.81, 146.83, 98, 0, 110, 130.81, 87.31, 98, 130.81, 0];
      const bassFreq = bassNotes[s];
      if (bassFreq > 0) {
        const osc = this.ctx.createOscillator();
        const filt = this.ctx.createBiquadFilter();
        const g = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(bassFreq, time);
        filt.type = 'lowpass';
        filt.frequency.setValueAtTime(620, time);
        filt.frequency.exponentialRampToValueAtTime(160, time + 0.14);
        g.gain.setValueAtTime(0.082, time);
        g.gain.exponentialRampToValueAtTime(0.001, time + 0.16);
        osc.connect(filt);
        filt.connect(g);
        g.connect(targetOut);
        osc.start(time);
        osc.stop(time + 0.17);
      }

      // 2. Catchy upbeat menu pluck melody (C5 pentatonic/major hook)
      const leadNotes = [523.25, 0, 659.25, 783.99, 0, 880, 783.99, 659.25, 587.33, 0, 659.25, 783.99, 659.25, 587.33, 523.25, 0];
      const leadFreq = leadNotes[s];
      if (leadFreq > 0) {
        const lOsc = this.ctx.createOscillator();
        const lGain = this.ctx.createGain();
        lOsc.type = 'triangle';
        lOsc.frequency.setValueAtTime(leadFreq, time);
        lGain.gain.setValueAtTime(0.001, time);
        lGain.gain.linearRampToValueAtTime(0.068, time + 0.01);
        lGain.gain.exponentialRampToValueAtTime(0.001, time + 0.19);
        lOsc.connect(lGain);
        lGain.connect(targetOut);
        lOsc.start(time);
        lOsc.stop(time + 0.21);
      }

      // 3. Four-on-the-floor arcade kick on beats (0, 4, 8, 12) + crisp off-beat hi-hat
      if (s % 4 === 0) {
        const kOsc = this.ctx.createOscillator();
        const kGain = this.ctx.createGain();
        kOsc.type = 'sine';
        kOsc.frequency.setValueAtTime(132, time);
        kOsc.frequency.exponentialRampToValueAtTime(44, time + 0.09);
        kGain.gain.setValueAtTime(0.11, time);
        kGain.gain.exponentialRampToValueAtTime(0.001, time + 0.1);
        kOsc.connect(kGain);
        kGain.connect(targetOut);
        kOsc.start(time);
        kOsc.stop(time + 0.11);
      } else if (s % 2 === 1 && this.noiseBuffer) {
        const hat = this.ctx.createBufferSource();
        hat.buffer = this.noiseBuffer;
        const hFilt = this.ctx.createBiquadFilter();
        const hGain = this.ctx.createGain();
        hFilt.type = 'highpass';
        hFilt.frequency.value = 6800;
        hGain.gain.setValueAtTime(0.022, time);
        hGain.gain.exponentialRampToValueAtTime(0.001, time + 0.035);
        hat.connect(hFilt);
        hFilt.connect(hGain);
        hGain.connect(targetOut);
        hat.start(time, 0, 0.04);
      }
    } catch (_) {}
  }

  /**
   * Futuristic sci-fi reactor power-up, telemetry loading ticks & crystalline chord lock for the launch splash screen.
   */
  playSplashSound({ once = false, queueIfSuspended = false } = {}) {
    if (once && this._splashSoundPlayed) return;
    if (this.muted) return;
    if (!this._ready()) {
      if (queueIfSuspended && !this._splashSoundQueued) {
        this._splashSoundQueued = true;
        this.whenReady(() => {
          this._splashSoundQueued = false;
          this.playSplashSound({ once, queueIfSuspended: false });
        });
      }
      return;
    }
    this._splashSoundPlayed = true;
    this._splashSoundQueued = false;
    this._lastSplashAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
    try {
      const t = this.ctx.currentTime;

      // 1. Sub-reactor turbine spool-up sweep (72 Hz -> 340 Hz)
      const subOsc = this.ctx.createOscillator();
      const subGain = this.ctx.createGain();
      subOsc.type = 'sine';
      subOsc.frequency.setValueAtTime(72, t);
      subOsc.frequency.exponentialRampToValueAtTime(340, t + 0.42);
      subGain.gain.setValueAtTime(0.001, t);
      subGain.gain.linearRampToValueAtTime(0.15, t + 0.08);
      subGain.gain.exponentialRampToValueAtTime(0.001, t + 0.52);
      subOsc.connect(subGain);
      subGain.connect(this.masterGain);
      subOsc.start(t);
      subOsc.stop(t + 0.54);

      // Warm filtered harmonic rise layered beneath telemetry pulses
      const harmOsc = this.ctx.createOscillator();
      const harmFilter = this.ctx.createBiquadFilter();
      const harmGain = this.ctx.createGain();
      harmOsc.type = 'sawtooth';
      harmOsc.frequency.setValueAtTime(108, t);
      harmOsc.frequency.exponentialRampToValueAtTime(440, t + 0.44);
      harmFilter.type = 'lowpass';
      harmFilter.frequency.setValueAtTime(680, t);
      harmFilter.frequency.exponentialRampToValueAtTime(2400, t + 0.44);
      harmGain.gain.setValueAtTime(0.001, t);
      harmGain.gain.linearRampToValueAtTime(0.055, t + 0.12);
      harmGain.gain.exponentialRampToValueAtTime(0.001, t + 0.50);
      harmOsc.connect(harmFilter);
      harmFilter.connect(harmGain);
      harmGain.connect(this.masterGain);
      harmOsc.start(t);
      harmOsc.stop(t + 0.52);

      // 2. Tactical telemetry loading pulses synced to boot progress bar
      [880, 1174.66, 1567.98].forEach((freq, idx) => {
        const pt = t + 0.07 + idx * 0.12;
        const pOsc = this.ctx.createOscillator();
        const pGain = this.ctx.createGain();
        pOsc.type = 'triangle';
        pOsc.frequency.setValueAtTime(freq, pt);
        pGain.gain.setValueAtTime(0.001, pt);
        pGain.gain.linearRampToValueAtTime(0.085, pt + 0.008);
        pGain.gain.exponentialRampToValueAtTime(0.001, pt + 0.065);
        pOsc.connect(pGain);
        pGain.connect(this.masterGain);
        pOsc.start(pt);
        pOsc.stop(pt + 0.075);
      });

      // 3. Crystalline splash lock arpeggio + cosmic air shimmer
      if (this.noiseBuffer) {
        const whoosh = this.ctx.createBufferSource();
        whoosh.buffer = this.noiseBuffer;
        const wFilt = this.ctx.createBiquadFilter();
        wFilt.type = 'bandpass';
        wFilt.Q.value = 1.6;
        wFilt.frequency.setValueAtTime(750, t + 0.12);
        wFilt.frequency.exponentialRampToValueAtTime(3800, t + 0.52);
        const wGain = this.ctx.createGain();
        wGain.gain.setValueAtTime(0.001, t + 0.12);
        wGain.gain.linearRampToValueAtTime(0.08, t + 0.34);
        wGain.gain.exponentialRampToValueAtTime(0.001, t + 0.62);
        whoosh.connect(wFilt);
        wFilt.connect(wGain);
        wGain.connect(this.masterGain);
        whoosh.start(t + 0.12, 0, 0.52);
      }

      [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
        const nt = t + 0.38 + idx * 0.07;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = idx === 3 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, nt);
        const dur = idx === 3 ? 0.42 : 0.18;
        gain.gain.setValueAtTime(0.001, nt);
        gain.gain.linearRampToValueAtTime(idx === 3 ? 0.14 : 0.095, nt + 0.014);
        gain.gain.exponentialRampToValueAtTime(0.001, nt + dur);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(nt);
        osc.stop(nt + dur + 0.02);
      });
    } catch (_) {}
  }

  /**
   * Warp drive spool-up + cockpit ignition chime when loading a mission or resuming gameplay.
   */
  playLoadingTransition({ resume = false, queueIfSuspended = false } = {}) {
    if (this.muted) return;
    if (!this._ready()) {
      if (queueIfSuspended) {
        this.whenReady(() => this.playLoadingTransition({ resume, queueIfSuspended: false }));
      }
      return;
    }
    try {
      const t = this.ctx.currentTime;

      // 1. Warp turbine spool whoosh
      if (this.noiseBuffer) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const filt = this.ctx.createBiquadFilter();
        filt.type = 'bandpass';
        filt.Q.value = 1.9;
        filt.frequency.setValueAtTime(resume ? 420 : 320, t);
        filt.frequency.exponentialRampToValueAtTime(2600, t + 0.30);
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.11, t + 0.12);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
        src.connect(filt);
        filt.connect(gain);
        gain.connect(this.masterGain);
        src.start(t, 0, 0.38);
      }

      // 2. Cockpit ignition sub-thump
      const thump = this.ctx.createOscillator();
      const thumpGain = this.ctx.createGain();
      thump.type = 'sine';
      thump.frequency.setValueAtTime(145, t + 0.06);
      thump.frequency.exponentialRampToValueAtTime(42, t + 0.28);
      thumpGain.gain.setValueAtTime(0.16, t + 0.06);
      thumpGain.gain.exponentialRampToValueAtTime(0.001, t + 0.30);
      thump.connect(thumpGain);
      thumpGain.connect(this.masterGain);
      thump.start(t + 0.06);
      thump.stop(t + 0.32);

      // 3. Three-step mission lock chime
      const chord = resume ? [392.0, 587.33, 783.99] : [440.0, 659.25, 880.0];
      chord.forEach((freq, idx) => {
        const nt = t + idx * 0.065;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, nt);
        const dur = idx === chord.length - 1 ? 0.26 : 0.11;
        gain.gain.setValueAtTime(0.001, nt);
        gain.gain.linearRampToValueAtTime(idx === chord.length - 1 ? 0.13 : 0.085, nt + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, nt + dur);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(nt);
        osc.stop(nt + dur + 0.02);
      });
    } catch (_) {}
  }

  /**
   * Energetic Subway-Surfers-inspired splash/start fanfare chime on launch or first tap.
   */
  playLaunchFanfare({ once = false, queueIfSuspended = false } = {}) {
    if (once && this._launchFanfarePlayed) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (once && this._lastSplashAt && (now - this._lastSplashAt) < 950) {
      this._launchFanfarePlayed = true;
      return;
    }
    if (this.muted) return;
    if (!this._ready()) {
      if (queueIfSuspended) {
        this.whenReady(() => this.playLaunchFanfare({ once, queueIfSuspended: false }));
      }
      return;
    }
    this._launchFanfarePlayed = true;
    try {
      const t = this.ctx.currentTime;
      // Quick upward whoosh + bright 4-note major arpeggio fanfare
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, idx) => {
        const nt = t + idx * 0.075;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = idx === notes.length - 1 ? 'triangle' : 'square';
        osc.frequency.setValueAtTime(freq, nt);
        const dur = idx === notes.length - 1 ? 0.34 : 0.12;
        gain.gain.setValueAtTime(0.001, nt);
        gain.gain.linearRampToValueAtTime(idx === notes.length - 1 ? 0.14 : 0.085, nt + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.001, nt + dur);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(nt);
        osc.stop(nt + dur + 0.02);
      });
    } catch (_) {}
  }

  /**
   * Subtle crystalline hover tick when gliding across menu controls.
   */
  playMenuHover() {
    if (!this._ready()) return;
    try {
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(980, t);
      osc.frequency.exponentialRampToValueAtTime(1320, t + 0.025);
      gain.gain.setValueAtTime(0.024, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.032);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.036);
    } catch (_) {}
  }

  /**
   * Crisp layered sci-fi console lock pop/chime for Start Menu & Hangar navigation.
   */
  playMenuClick(isPrimary = false) {
    if (!this._ready()) return;
    try {
      const t = this.ctx.currentTime;
      // 1. Tactile mechanical snap
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(isPrimary ? 620 : 500, t);
      osc.frequency.exponentialRampToValueAtTime(isPrimary ? 1120 : 820, t + 0.068);
      gain.gain.setValueAtTime(isPrimary ? 0.13 : 0.088, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.09);

      // 2. Warm fifth shimmer + subtle tactile low click on primary buttons
      if (isPrimary) {
        const chime = this.ctx.createOscillator();
        const cGain = this.ctx.createGain();
        chime.type = 'sine';
        chime.frequency.setValueAtTime(1560, t + 0.015);
        cGain.gain.setValueAtTime(0.075, t + 0.015);
        cGain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
        chime.connect(cGain);
        cGain.connect(this.masterGain);
        chime.start(t + 0.015);
        chime.stop(t + 0.15);
      }
    } catch (_) {}
  }

  _scheduleBassNote(time, freq) {
    try {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, time);

      const isHighCombo = (this._comboMode || 1) >= 5;
      const comboBoost = Math.min(180, Math.max(0, (this._comboMode || 1) - 1) * 14);
      const waveBoost = Math.min(110, Math.max(0, (this._waveMode || 1) - 1) * 6);
      const cutoff = (this._bossMode ? 420 : isHighCombo ? 360 : 270) + comboBoost + waveBoost;
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(cutoff, time);
      filter.frequency.exponentialRampToValueAtTime(110, time + 0.15);

      const amp = this._titleMode ? 0.055 : this._bossMode ? 0.105 : isHighCombo ? 0.092 : 0.075;
      gain.gain.setValueAtTime(amp, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.17);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.musicGain || this.masterGain);

      osc.start(time);
      osc.stop(time + 0.18);
    } catch (_) {}
  }

  /**
   * Dramatic synthwave brass + sub-bass arrival sting for Boss / Mini-Boss encounters.
   */
  playBossSting(isMini = false) {
    if (!this._ready()) return;
    try {
      const t = this.ctx.currentTime;
      const root = isMini ? 110 : 82.41;
      const freqs = isMini ? [root, root * 1.5, root * 2] : [root, root * 1.189, root * 1.5, root * 2];
      for (const f of freqs) {
        const osc = this.ctx.createOscillator();
        const filt = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(f * 1.04, t);
        osc.frequency.exponentialRampToValueAtTime(f, t + 0.35);
        filt.type = 'lowpass';
        filt.frequency.setValueAtTime(1400, t);
        filt.frequency.exponentialRampToValueAtTime(320, t + 0.85);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.14, t + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
        osc.connect(filt);
        filt.connect(gain);
        gain.connect(this.musicGain || this.masterGain);
        osc.start(t);
        osc.stop(t + 0.95);
      }
    } catch (_) {}
  }

  /**
   * Urgent low-health cardiac / alarm pulse (lub-dub rhythm).
   * @param {number} urgency 1.0 = warning (<30% HP), 1.5 = critical (<15% HP)
   */
  playHeartbeat(urgency = 1.0) {
    if (!this.ctx || this.muted) return;
    try {
      const t = this.ctx.currentTime;
      // Lub (primary beat)
      const osc1 = this.ctx.createOscillator();
      const gain1 = this.ctx.createGain();
      const filter1 = this.ctx.createBiquadFilter();

      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(urgency > 1.2 ? 68 : 55, t);
      osc1.frequency.exponentialRampToValueAtTime(32, t + 0.12);

      filter1.type = 'lowpass';
      filter1.frequency.value = 110;

      gain1.gain.setValueAtTime(0.001, t);
      gain1.gain.linearRampToValueAtTime(0.38 * Math.min(1.4, urgency), t + 0.02);
      gain1.gain.exponentialRampToValueAtTime(0.001, t + 0.16);

      osc1.connect(filter1);
      filter1.connect(gain1);
      gain1.connect(this.masterGain);

      osc1.start(t);
      osc1.stop(t + 0.18);

      // Dub (secondary beat, slightly softer, 0.14s later)
      const tDub = t + 0.13;
      const osc2 = this.ctx.createOscillator();
      const gain2 = this.ctx.createGain();
      const filter2 = this.ctx.createBiquadFilter();

      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(urgency > 1.2 ? 78 : 62, tDub);
      osc2.frequency.exponentialRampToValueAtTime(36, tDub + 0.1);

      filter2.type = 'lowpass';
      filter2.frequency.value = 120;

      gain2.gain.setValueAtTime(0.001, tDub);
      gain2.gain.linearRampToValueAtTime(0.24 * Math.min(1.4, urgency), tDub + 0.02);
      gain2.gain.exponentialRampToValueAtTime(0.001, tDub + 0.14);

      osc2.connect(filter2);
      filter2.connect(gain2);
      gain2.connect(this.masterGain);

      osc2.start(tDub);
      osc2.stop(tDub + 0.16);
    } catch (_) {}
  }

  /**
   * High-contrast audio telegraph chirp when Charger or Sniper locks on.
   */
  playTelegraphWarning(type = 'charger') {
    if (!this.ctx || this.muted) return;
    try {
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const filter = this.ctx.createBiquadFilter();

      osc.type = type === 'sniper' ? 'sawtooth' : 'triangle';
      const startFreq = type === 'sniper' ? 520 : 380;
      const endFreq = type === 'sniper' ? 1650 : 1200;

      osc.frequency.setValueAtTime(startFreq, t);
      osc.frequency.exponentialRampToValueAtTime(endFreq, t + 0.22);

      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(startFreq * 1.2, t);
      filter.frequency.exponentialRampToValueAtTime(endFreq * 1.1, t + 0.22);
      filter.Q.value = 4.0;

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.22, t + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);

      osc.start(t);
      osc.stop(t + 0.25);
    } catch (_) {}
  }

  /**
   * Enforces max 6 concurrent hit feedback voices using priority voice stealing
   * (player_damage=100 > shield_break=90 > ability=80 > crit=60 > hit=40 > near_miss=10).
   */
  _claimHitVoice(priority = 40, durationMs = 75, maxVoices = 6) {
    const normPrio = priority <= 4 ? priority * 25 : priority;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (!Array.isArray(this._hitVoices)) this._hitVoices = [];
    this._hitVoices = this._hitVoices.filter((v) => v.expiresAt > now);
    if (this._hitVoices.length >= maxVoices) {
      let lowestIdx = -1;
      let lowestPrio = Infinity;
      for (let i = 0; i < this._hitVoices.length; i++) {
        if (this._hitVoices[i].priority < lowestPrio) {
          lowestPrio = this._hitVoices[i].priority;
          lowestIdx = i;
        }
      }
      if (lowestIdx >= 0 && normPrio > lowestPrio) {
        this._hitVoices.splice(lowestIdx, 1);
      } else {
        return false;
      }
    }
    this._hitVoices.push({ priority: normPrio, expiresAt: now + durationMs });
    return true;
  }

  /**
   * Layered, spatially-panned hit confirmation sound differentiated by material & combo pitch:
   * shield (crisp metallic ping), hull (heavy thud/crunch), and crit (sharp crack).
   */
  playHitConfirm({ type = 'hull', isCrit = false, isWeakPoint = false, pan = 0, combo = 1 } = {}) {
    if (!this.ctx || this.muted) return;
    if (isCrit) {
      this.playCritHit(isWeakPoint, pan, combo);
      return;
    }
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - (this._lastHitTickMs || 0) < 38) return;
    const priority = type === 'shield' ? 50 : 40;
    if (!this._claimHitVoice(priority, 55)) return;
    this._lastHitTickMs = now;
    try {
      const t = this.ctx.currentTime;
      const comboPitch = 1 + Math.min(0.24, Math.max(0, (combo || 1) - 1) * 0.015);
      const jitter = (0.93 + Math.random() * 0.14) * comboPitch;
      if (type === 'shield') {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(1280 * jitter, t);
        osc.frequency.exponentialRampToValueAtTime(720 * comboPitch, t + 0.045);
        gain.gain.setValueAtTime(0.085, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.048);
        osc.connect(gain);
        this._connectSfx(gain, pan);
        osc.start(t);
        osc.stop(t + 0.052);

        const ping = this.ctx.createOscillator();
        const pGain = this.ctx.createGain();
        ping.type = 'triangle';
        ping.frequency.setValueAtTime(1920 * jitter, t);
        ping.frequency.exponentialRampToValueAtTime(1180 * comboPitch, t + 0.036);
        pGain.gain.setValueAtTime(0.045, t);
        pGain.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
        ping.connect(pGain);
        this._connectSfx(pGain, pan);
        ping.start(t);
        ping.stop(t + 0.044);
        return;
      }

      // Hull hit: crisp transient + meaty arcade sub punch + combo shimmer on streaks
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(920 * jitter, t);
      osc.frequency.exponentialRampToValueAtTime(270 * comboPitch, t + 0.038);
      gain.gain.setValueAtTime(0.088, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.044);
      osc.connect(gain);
      this._connectSfx(gain, pan);
      osc.start(t);
      osc.stop(t + 0.05);

      const body = this.ctx.createOscillator();
      const bGain = this.ctx.createGain();
      body.type = 'sine';
      body.frequency.setValueAtTime(195 * jitter, t);
      body.frequency.exponentialRampToValueAtTime(55, t + 0.04);
      bGain.gain.setValueAtTime(0.095, t);
      bGain.gain.exponentialRampToValueAtTime(0.001, t + 0.044);
      body.connect(bGain);
      this._connectSfx(bGain, pan);
      body.start(t);
      body.stop(t + 0.048);

      if ((combo || 1) >= 5) {
        const snap = this.ctx.createOscillator();
        const sGain = this.ctx.createGain();
        snap.type = 'sine';
        snap.frequency.setValueAtTime(1560 * comboPitch, t);
        snap.frequency.exponentialRampToValueAtTime(2080 * comboPitch, t + 0.025);
        sGain.gain.setValueAtTime(0.032, t);
        sGain.gain.exponentialRampToValueAtTime(0.001, t + 0.028);
        snap.connect(sGain);
        this._connectSfx(sGain, pan);
        snap.start(t);
        snap.stop(t + 0.032);
      }
    } catch (_) {}
  }

  /**
   * Short, rate-limited meaty hit tick for enemy hull impacts with ±7% pitch variation.
   */
  playHitTick(pan = 0) {
    this.playHitConfirm({ type: 'hull', pan });
  }

  /**
   * Sparkly crystalline confirmation chime for Critical Hits & Weak-Point strikes.
   */
  playCritHit(isWeakPoint = false, pan = 0, combo = 1) {
    if (!this._ready()) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - (this._lastCritHitMs || 0) < 70) return;
    if (!this._claimHitVoice(60, 85)) return;
    this._lastCritHitMs = now;
    try {
      const t = this.ctx.currentTime;
      const comboPitch = 1 + Math.min(0.18, Math.max(0, (combo || 1) - 1) * 0.01);
      const notes = isWeakPoint ? [1480 * comboPitch, 2220 * comboPitch] : [1320 * comboPitch, 1760 * comboPitch];
      notes.forEach((f, idx) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = idx === 0 ? 'triangle' : 'sine';
        const st = t + idx * 0.014;
        osc.frequency.setValueAtTime(f, st);
        osc.frequency.exponentialRampToValueAtTime(f * 1.12, st + 0.075);
        g.gain.setValueAtTime(isWeakPoint ? 0.12 : 0.095, st);
        g.gain.exponentialRampToValueAtTime(0.001, st + 0.085);
        osc.connect(g);
        this._connectSfx(g, pan);
        osc.start(st);
        osc.stop(st + 0.09);
      });
    } catch (_) {}
  }

  /**
   * Distinct breaking energy / crystal shatter stinger when a shield breaks.
   */
  playShieldBreak(pan = 0) {
    if (!this._ready()) return;
    this._claimHitVoice(90, 150);
    try {
      const t = this.ctx.currentTime;
      const sweep = this.ctx.createOscillator();
      const sub = this.ctx.createOscillator();
      const sGain = this.ctx.createGain();
      sweep.type = 'sawtooth';
      sub.type = 'sine';
      sweep.frequency.setValueAtTime(1850, t);
      sweep.frequency.exponentialRampToValueAtTime(220, t + 0.17);
      sub.frequency.setValueAtTime(220, t);
      sub.frequency.exponentialRampToValueAtTime(64, t + 0.22);
      sGain.gain.setValueAtTime(0.14, t);
      sGain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      sweep.connect(sGain);
      sub.connect(sGain);
      this._connectSfx(sGain, pan);
      sweep.start(t);
      sub.start(t);
      sweep.stop(t + 0.23);
      sub.stop(t + 0.23);

      if (this.noiseBuffer) {
        const nSrc = this.ctx.createBufferSource();
        nSrc.buffer = this.noiseBuffer;
        const hp = this.ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(2400, t);
        const nGain = this.ctx.createGain();
        nGain.gain.setValueAtTime(0.13, t);
        nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
        nSrc.connect(hp);
        hp.connect(nGain);
        this._connectSfx(nGain, pan);
        nSrc.start(t);
        nSrc.stop(t + 0.15);
      }
    } catch (_) {}
  }

  /**
   * Dry click cue when player triggers an empty or recharging ability (e.g. Atom == 0).
   */
  playEmptyClick() {
    if (!this._ready()) return;
    try {
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(420, t);
      osc.frequency.exponentialRampToValueAtTime(140, t + 0.024);
      g.gain.setValueAtTime(0.075, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.028);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.032);
    } catch (_) {}
  }

  /**
   * Soft non-intrusive ready tick when Dash finishes recharging.
   */
  playDashReady() {
    if (!this._ready()) return;
    try {
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(680, t);
      osc.frequency.exponentialRampToValueAtTime(960, t + 0.048);
      g.gain.setValueAtTime(0.06, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.06);
    } catch (_) {}
  }

  /**
   * Distinct darker, low-priority hostile shot family differentiated by enemy archetype & shot kind.
   */
  playEnemyShot(kind = 'plasma', pan = 0, enemyType = 'scout') {
    if (!this._ready() || !this._canSpawnVoice(20)) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - (this._lastEnemyShotMs || 0) < 90) return;
    this._lastEnemyShotMs = now;
    try {
      const t = this.ctx.currentTime;
      const jitter = 0.92 + Math.random() * 0.16;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      const isHeavy = enemyType === 'heavy' || enemyType === 'shielded' || enemyType === 'artillery' || kind === 'homing_enemy';
      const isRail = kind === 'rail' || enemyType === 'sniper';
      osc.type = isRail ? 'sawtooth' : isHeavy ? 'triangle' : 'square';
      const baseFreq = isRail ? 560 : isHeavy ? 220 : kind === 'orb' ? 285 : enemyType === 'scout' ? 390 : 330;
      const startF = baseFreq * jitter;
      osc.frequency.setValueAtTime(startF, t);
      osc.frequency.exponentialRampToValueAtTime(Math.max(75, startF * (isHeavy ? 0.30 : 0.42)), t + (isRail ? 0.11 : 0.075));

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(isRail ? 1850 : isHeavy ? 950 : 1320, t);
      filter.Q.value = 1.9;

      gain.gain.setValueAtTime(isRail ? 0.068 : 0.052, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + (isRail ? 0.115 : 0.082));

      osc.connect(filter);
      filter.connect(gain);
      this._connectSfx(gain, pan * 0.75);
      this._trackAudioNode(osc, [filter, gain]);
      osc.start(t);
      osc.stop(t + 0.125);
    } catch (_) {}
  }

  /**
   * Subtle rate-limited proximity warning beep when a boss bomb approaches the player.
   */
  playBombApproachBeep(urgency = 0.5) {
    if (!this._ready()) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const interval = Math.max(160, Math.round(380 - urgency * 200));
    if (now - (this._lastBombBeepMs || 0) < interval) return;
    this._lastBombBeepMs = now;
    try {
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      const f = 620 + Math.max(0, Math.min(1, urgency)) * 520;
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 1.15, t + 0.055);
      gain.gain.setValueAtTime(0.075, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
      osc.connect(gain);
      this._connectSfx(gain, 0);
      osc.start(t);
      osc.stop(t + 0.07);
    } catch (_) {}
  }

  /**
   * Punchy, resonant hit confirmation for Elite enemies.
   */
  playEliteHit() {
    if (!this.ctx || this.muted) return;
    try {
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(140, t);
      osc.frequency.exponentialRampToValueAtTime(45, t + 0.08);

      gain.gain.setValueAtTime(0.28, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);

      osc.connect(gain);
      gain.connect(this.masterGain);

      osc.start(t);
      osc.stop(t + 0.1);
    } catch (_) {}
  }

  /**
   * Compact 2-note tactical wingman radio squelch chime.
   * @param {boolean} urgent
   */
  playRadioChirp(urgent = false) {
    if (!this.ctx || this.muted) return;
    try {
      const t = this.ctx.currentTime;
      const notes = urgent ? [1480, 1960] : [1180, 1560];
      notes.forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        const st = t + i * 0.042;
        osc.frequency.setValueAtTime(freq, st);
        gain.gain.setValueAtTime(0.06, st);
        gain.gain.exponentialRampToValueAtTime(0.001, st + 0.04);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(st);
        osc.stop(st + 0.045);
      });
    } catch (_) {}
  }

  /**
   * Tactile bullet-time exit snap cue when Flow State / Dash slow-motion finishes returning to 1.0x.
   */
  playTimeSnap() {
    if (!this.ctx || this.muted) return;
    try {
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(260, t);
      osc.frequency.exponentialRampToValueAtTime(920, t + 0.085);
      gain.gain.setValueAtTime(0.085, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.095);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.1);

      const ping = this.ctx.createOscillator();
      const pGain = this.ctx.createGain();
      ping.type = 'triangle';
      ping.frequency.setValueAtTime(1320, t + 0.035);
      ping.frequency.exponentialRampToValueAtTime(1980, t + 0.09);
      pGain.gain.setValueAtTime(0.045, t + 0.035);
      pGain.gain.exponentialRampToValueAtTime(0.001, t + 0.095);
      ping.connect(pGain);
      pGain.connect(this.masterGain);
      ping.start(t + 0.035);
      ping.stop(t + 0.105);
    } catch (_) {}
  }

  /**
   * Iconic arcade twin-tone Boss Warning Klaxon siren (3 rising pulses).
   */
  playBossWarningKlaxon() {
    if (this.muted || !this.ctx || !this.masterGain) return;
    try {
      const t0 = this.ctx.currentTime;
      for (let i = 0; i < 3; i++) {
        const st = t0 + i * 0.42;
        const osc = this.ctx.createOscillator();
        const sub = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sawtooth';
        sub.type = 'triangle';
        osc.frequency.setValueAtTime(220, st);
        osc.frequency.exponentialRampToValueAtTime(520, st + 0.28);
        sub.frequency.setValueAtTime(110, st);
        sub.frequency.exponentialRampToValueAtTime(260, st + 0.28);
        gain.gain.setValueAtTime(0.001, st);
        gain.gain.linearRampToValueAtTime(0.11, st + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.001, st + 0.36);
        osc.connect(gain);
        sub.connect(gain);
        gain.connect(this.masterGain);
        osc.start(st);
        sub.start(st);
        osc.stop(st + 0.37);
        sub.stop(st + 0.37);
      }
    } catch (_) {}
  }

  /**
   * Per-encounter wave start audio stinger mapped to identity.stinger.
   */
  playWaveStinger(stingerKind = 'standard_ping') {
    if (this.muted || !this._ready() || !this.masterGain) return;
    try {
      const bank = {
        standard_ping:   { type: 'triangle', notes: [523.25, 659.25, 783.99], step: 0.08, gain: 0.065 },
        ambush_sting:    { type: 'sawtooth', notes: [311.13, 466.16, 622.25], step: 0.07, gain: 0.068 },
        swarm_rise:      { type: 'square',   notes: [392.0, 493.88, 587.33, 783.99], step: 0.055, gain: 0.052 },
        armored_thud:    { type: 'triangle', notes: [146.83, 196.0, 293.66], step: 0.11, gain: 0.095 },
        sniper_lock:     { type: 'sine',     notes: [880.0, 1174.66, 880.0], step: 0.075, gain: 0.075 },
        elite_fanfare:   { type: 'triangle', notes: [587.33, 739.99, 880.0, 1174.66], step: 0.075, gain: 0.085 },
        hazard_klaxon:   { type: 'sawtooth', notes: [349.23, 277.18, 349.23], step: 0.095, gain: 0.065 },
        reinforce_drop:  { type: 'square',   notes: [261.63, 392.0, 523.25], step: 0.085, gain: 0.058 },
        survival_pulse:  { type: 'sine',     notes: [440.0, 554.37, 659.25], step: 0.09, gain: 0.072 },
        boss_horn:       { type: 'sawtooth', notes: [110.0, 146.83, 164.81, 220.0], step: 0.14, gain: 0.095 },
        breather_calm:   { type: 'sine',     notes: [392.0, 493.88, 587.33], step: 0.12, gain: 0.055 },
      };
      const cfg = bank[stingerKind] || bank.standard_ping;
      const t0 = this.ctx.currentTime;
      cfg.notes.forEach((freq, idx) => {
        const st = t0 + idx * cfg.step;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = cfg.type;
        osc.frequency.setValueAtTime(freq, st);
        g.gain.setValueAtTime(cfg.gain, st);
        g.gain.exponentialRampToValueAtTime(0.001, st + cfg.step * 1.8);
        osc.connect(g);
        g.connect(this.masterGain);
        osc.start(st);
        osc.stop(st + cfg.step * 1.9);
      });
    } catch (_) {}
  }

  /**
   * Classic arcade micro-stingers ('weapon_max' | 'shield_recovered' | 'warning' | 'challenge_perfect' | 'launch' | 'new_record' | 'stage_clear' | 'perfect_wave').
   */
  playArcadeStinger(kind = 'weapon_max', { gainScale = 1.0 } = {}) {
    if (this.muted || !this.ctx || !this.masterGain) return;
    try {
      const presets = {
        weapon_max:          { type: 'square',   notes: [523.25, 659.25, 783.99, 1046.5], step: 0.065, gain: 0.075, shimmer: true },
        multi_fire_activate: { type: 'sawtooth', notes: [440.0, 554.37, 659.25, 880.0], step: 0.052, gain: 0.072, shimmer: true },
        multi_fire_expire:   { type: 'sine',     notes: [466.16, 311.13], step: 0.095, gain: 0.062 },
        shield_recovered:    { type: 'sine',     notes: [440, 587.33, 880], step: 0.06, gain: 0.075 },
        warning:             { type: 'sawtooth', notes: [311.13, 233.08, 311.13], step: 0.085, gain: 0.068 },
        challenge_perfect:   { type: 'triangle', notes: [587.33, 739.99, 880, 1174.66, 1479.98], step: 0.065, gain: 0.09, shimmer: true },
        launch:              { type: 'triangle', notes: [392.0, 523.25, 659.25, 783.99], step: 0.055, gain: 0.085, shimmer: true },
        new_record:          { type: 'triangle', notes: [659.25, 783.99, 987.77, 1318.51, 1567.98], step: 0.058, gain: 0.095, shimmer: true },
        stage_clear:         { type: 'triangle', notes: [523.25, 659.25, 783.99, 1046.5], step: 0.06, gain: 0.085, shimmer: true },
        perfect_wave:        { type: 'sine',     notes: [659.25, 880.0, 1046.5, 1318.51, 1567.98], step: 0.055, gain: 0.095, shimmer: true },
      };
      const cfg = presets[kind] || presets.weapon_max;
      const gScale = Math.max(0.2, Math.min(1.25, Number(gainScale) || 1.0));
      const t0 = this.ctx.currentTime;
      cfg.notes.forEach((freq, idx) => {
        const st = t0 + idx * cfg.step;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = cfg.type;
        osc.frequency.setValueAtTime(freq, st);
        g.gain.setValueAtTime(Math.min(0.115, cfg.gain * gScale), st);
        g.gain.exponentialRampToValueAtTime(0.001, st + Math.min(0.18, cfg.step * 1.45));
        osc.connect(g);
        g.connect(this.masterGain);
        osc.start(st);
        osc.stop(st + Math.min(0.20, cfg.step * 1.55));

        if (cfg.shimmer && idx === cfg.notes.length - 1) {
          const oct = this.ctx.createOscillator();
          const og = this.ctx.createGain();
          oct.type = 'sine';
          oct.frequency.setValueAtTime(freq * 2, st);
          og.gain.setValueAtTime(Math.min(0.06, cfg.gain * 0.55 * gScale), st);
          og.gain.exponentialRampToValueAtTime(0.001, st + 0.24);
          oct.connect(og);
          og.connect(this.masterGain);
          oct.start(st);
          oct.stop(st + 0.26);
        }
      });
    } catch (_) {}
  }

  /**
   * Short crisp arcade tick for rolling score / Game Over bonus tally.
   */
  playScoreTick(pitchStep = 0) {
    if (this.muted || !this.ctx || !this.masterGain) return;
    try {
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'square';
      const freq = 760 + Math.min(12, Math.max(0, pitchStep)) * 45;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.032, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.028);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.032);
    } catch (_) {}
  }

  /**
   * Ascending coin-op chime when a Game Over bonus line finishes counting.
   */
  playTallyChime(step = 0) {
    if (this.muted || !this.ctx || !this.masterGain) return;
    try {
      const scale = [659.25, 783.99, 987.77, 1318.51];
      const freq = scale[Math.max(0, Math.min(scale.length - 1, Math.floor(step)))];
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.075, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.15);
    } catch (_) {}
  }

  /**
   * Urgent coin-op Continue? countdown pulse (higher pitch in final 3 seconds).
   */
  playContinueTick(sec = 9) {
    if (this.muted || !this.ctx || !this.masterGain) return;
    try {
      const t = this.ctx.currentTime;
      const urgent = sec <= 3;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = urgent ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(urgent ? 880 : 523.25, t);
      osc.frequency.exponentialRampToValueAtTime(urgent ? 660 : 440, t + 0.09);
      gain.gain.setValueAtTime(urgent ? 0.07 : 0.045, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.12);
    } catch (_) {}
  }

  /**
   * Slot-machine ascending tick cascade when rerolling between-wave perk cards.
   */
  playRerollSpin() {
    if (!this._ready()) return;
    try {
      const t = this.ctx.currentTime;
      const freqs = [520, 660, 780, 940, 1180];
      for (let i = 0; i < freqs.length; i++) {
        const st = t + i * 0.032;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freqs[i], st);
        g.gain.setValueAtTime(0.055, st);
        g.gain.exponentialRampToValueAtTime(0.001, st + 0.055);
        osc.connect(g);
        g.connect(this.masterGain);
        osc.start(st);
        osc.stop(st + 0.06);
      }
    } catch (_) {}
  }

  /**
   * Arcade Jukebox / Sound Test sample trigger.
   */
  static SOUND_TEST_TRACKS = ['BOSS KLAXON', 'WEAPON MAX', 'SHIELD FULL', 'PHASE DASH', 'BONUS PERFECT', 'HYPER SURGE'];

  playSoundTestSample(index = 0) {
    const safeIdx = ((Math.floor(Number(index) || 0) % 6) + 6) % 6;
    const label = SoundEngine.SOUND_TEST_TRACKS[safeIdx];
    this.ensureReady?.();
    if (safeIdx === 0) this.playBossWarningKlaxon();
    else if (safeIdx === 1) this.playArcadeStinger('weapon_max');
    else if (safeIdx === 2) this.playArcadeStinger('shield_recovered');
    else if (safeIdx === 3) this.playDash?.();
    else if (safeIdx === 4) this.playArcadeStinger('challenge_perfect');
    else this.playHyperOverdrive?.();
    return label;
  }

  /**
   * Layered victory chord + sub thud for Elite eliminations.
   */
  playEliteKill() {
    if (this.muted || !this._ready() || !this.masterGain) return;
    try {
      this._duckMusic(0.58, 0.38);
      const t = this.ctx.currentTime;
      [440, 554.37, 659.25, 880].forEach((freq, idx) => {
        const st = t + idx * 0.036;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, st);
        g.gain.setValueAtTime(0.075, st);
        g.gain.exponentialRampToValueAtTime(0.001, st + 0.19);
        osc.connect(g);
        g.connect(this.masterGain);
        osc.start(st);
        osc.stop(st + 0.21);
      });
    } catch (_) {}
  }

  /**
   * Crisp ready chime stinger when Atom or Tsar super-weapon finishes charging.
   */
  playAbilityReady(kind = 'atom') {
    if (this.muted || !this._ready() || !this.masterGain) return;
    try {
      const notes = kind === 'tsar' ? [523.25, 783.99, 1046.5] : [659.25, 987.77];
      const t = this.ctx.currentTime;
      notes.forEach((freq, i) => {
        const st = t + i * 0.055;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, st);
        g.gain.setValueAtTime(0.068, st);
        g.gain.exponentialRampToValueAtTime(0.001, st + 0.16);
        osc.connect(g);
        g.connect(this.masterGain);
        osc.start(st);
        osc.stop(st + 0.18);
      });
    } catch (_) {}
  }

  /**
   * Spatial stereo-panned hazard audio cue ('meteor' | 'crystal_meteor' | 'scan_beam' | 'gravity_pulse').
   */
  playHazardCue(kind = 'meteor', pan = 0) {
    if (this.muted || !this._ready() || !this.masterGain) return;
    try {
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      if (kind === 'scan_beam') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(240, t);
        osc.frequency.exponentialRampToValueAtTime(740, t + 0.22);
        g.gain.setValueAtTime(0.048, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      } else if (kind === 'gravity_pulse') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(145, t);
        osc.frequency.exponentialRampToValueAtTime(58, t + 0.34);
        g.gain.setValueAtTime(0.082, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
      } else {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(420, t);
        osc.frequency.exponentialRampToValueAtTime(120, t + 0.28);
        g.gain.setValueAtTime(0.06, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
      }
      this._connectSfx(g, pan);
      osc.connect(g);
      osc.start(t);
      osc.stop(t + 0.38);
    } catch (_) {}
  }

  dispose() {
    if (this._bassTimerId) {
      clearInterval(this._bassTimerId);
      this._bassTimerId = 0;
    }
    if (this._tsarVibTimer) {
      clearInterval(this._tsarVibTimer);
      this._tsarVibTimer = 0;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
