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
  constructor(initialMuted = false, initialVolume = 0.65) {
    this.ctx = null;
    this.masterGain = null;
    this.compressor = null;
    this.noiseBuffer = null;

    this.muted = initialMuted;
    this.volume = initialVolume;

    this._bossMode = false;
    this._pausedMode = false;
    this._titleMode = true;
    this._bassStep = 0;
    this._nextBassTime = 0;
    this._bassTimerId = 0;
  }

  /**
   * Initialize and resume AudioContext on first user interaction.
   */
  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -14;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 6;
      this.compressor.attack.value = 0.004;
      this.compressor.release.value = 0.12;

      this.masterGain = this.ctx.createGain();
      this._applyGain();

      this.masterGain.connect(this.compressor);
      this.compressor.connect(this.ctx.destination);

      this.noiseBuffer = this._createNoiseBuffer(5.2);
      this._nextBassTime = this.ctx.currentTime + 0.05;
      this._startBassScheduler();
    }

    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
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

  setMusicState({ isBoss, isPaused, isTitle }) {
    this._bossMode = Boolean(isBoss);
    this._pausedMode = Boolean(isPaused);
    this._titleMode = Boolean(isTitle);
  }

  _applyGain() {
    if (!this.masterGain || !this.ctx) return;
    const target = this.muted ? 0 : this.volume * 0.7;
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.02);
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

  /**
   * Frequency-swept square/sawtooth laser shot with crisp short decay.
   */
  playLaser(overdriveTier = 0) {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = overdriveTier >= 2 ? 'sawtooth' : 'square';

    const startFreq = 760 + overdriveTier * 70 + Math.random() * 45;
    osc.frequency.setValueAtTime(startFreq, t);
    osc.frequency.exponentialRampToValueAtTime(190, t + 0.075);

    gain.gain.setValueAtTime(0.11, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.085);
  }

  /**
   * Filtered noise burst with sweeping low-pass filter, scaled by explosion size.
   */
  playExplosion(size = 1) {
    if (!this._ready() || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const dur = Math.min(0.85, 0.22 + size * 0.16);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 1.6;
    filter.frequency.setValueAtTime(Math.min(2600, 1200 * size), t);
    filter.frequency.exponentialRampToValueAtTime(75, t + dur);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(Math.min(0.45, 0.22 * Math.sqrt(size)), t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  /**
   * High-pass noise whoosh + pitch-shifted harmonic chime for Phase Dash.
   */
  playDash() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;

    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(900, t);
      hp.frequency.exponentialRampToValueAtTime(3400, t + 0.18);

      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.18, t);
      nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);

      src.connect(hp);
      hp.connect(nGain);
      nGain.connect(this.masterGain);
      src.start(t);
      src.stop(t + 0.22);
    }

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
   * Ascending arpeggio synth chime scaled to current combo pitch.
   */
  playComboChime(combo = 1) {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    const baseHz = 330 * Math.pow(1.045, Math.min(16, combo));
    const ratios = [1, 1.25, 1.5];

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
      const start = t + i * 0.055;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(baseHz * notes[i], start);
      gain.gain.setValueAtTime(0.14, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.18);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(start);
      osc.stop(start + 0.19);
    }
  }

  playPlayerHit() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(190, t);
    osc.frequency.exponentialRampToValueAtTime(48, t + 0.26);
    gain.gain.setValueAtTime(0.24, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.29);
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

  playAtomicBomb() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    const duration = 5.2;

    // 1. Soft-saturation waveshaper for thunderous, deep sub-bass harmonics
    if (!this._subDistortionCurve) {
      const n_samples = 2048;
      const curve = new Float32Array(n_samples);
      const k = 14;
      for (let i = 0; i < n_samples; ++i) {
        const x = (i * 2) / n_samples - 1;
        curve[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
      }
      this._subDistortionCurve = curve;
    }

    const shaper = this.ctx.createWaveShaper();
    shaper.curve = this._subDistortionCurve;
    shaper.oversample = '2x';

    // 2. Sub-Bass Fundamental Infrasound (110Hz drop -> 30Hz seismic rumble across 5 seconds)
    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(110, t);
    sub.frequency.exponentialRampToValueAtTime(44, t + 0.35); // Initial heavy slam
    sub.frequency.exponentialRampToValueAtTime(29, t + 2.0);  // Deep subterranean rumble
    sub.frequency.linearRampToValueAtTime(22, t + duration);  // Infrasound tail

    subGain.gain.setValueAtTime(0.001, t);
    subGain.gain.linearRampToValueAtTime(0.78, t + 0.04);     // Massive initial punch
    subGain.gain.exponentialRampToValueAtTime(0.52, t + 0.8);  // Sustained high-bass body
    subGain.gain.exponentialRampToValueAtTime(0.35, t + 3.2);  // Slow-motion rumble
    subGain.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    // 3. Sub-Bass Saturated Harmonic Layer (Triangle wave through waveshaper + lowpass)
    const subHarmonic = this.ctx.createOscillator();
    const harmFilter = this.ctx.createBiquadFilter();
    const harmGain = this.ctx.createGain();

    subHarmonic.type = 'triangle';
    subHarmonic.frequency.setValueAtTime(62, t);
    subHarmonic.frequency.exponentialRampToValueAtTime(34, t + 0.5);
    subHarmonic.frequency.linearRampToValueAtTime(24, t + duration);

    harmFilter.type = 'lowpass';
    harmFilter.frequency.setValueAtTime(150, t);
    harmFilter.frequency.exponentialRampToValueAtTime(68, t + 2.5);
    harmFilter.Q.value = 3.6; // High resonant bass warmth

    harmGain.gain.setValueAtTime(0.001, t);
    harmGain.gain.linearRampToValueAtTime(0.58, t + 0.06);
    harmGain.gain.exponentialRampToValueAtTime(0.32, t + 1.2);
    harmGain.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    // 4. Slow-motion Sub-Bass Tremolo LFO (Undulating atmospheric pressure shockwave)
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(5.8, t); // Starts at 5.8Hz
    lfo.frequency.exponentialRampToValueAtTime(1.8, t + 3.2); // Slows down in slow-motion!
    lfoGain.gain.value = 0.14;

    lfo.connect(lfoGain);
    lfoGain.connect(subGain.gain);

    // Connect Sub Bass layers through distortion and master
    sub.connect(shaper);
    shaper.connect(subGain);
    subGain.connect(this.masterGain);

    subHarmonic.connect(harmFilter);
    harmFilter.connect(harmGain);
    harmGain.connect(this.masterGain);

    sub.start(t);
    subHarmonic.start(t);
    lfo.start(t);
    sub.stop(t + duration);
    subHarmonic.stop(t + duration);
    lfo.stop(t + duration);

    // 5. Firestorm Noise & Atmospheric Shockwave Roar (Full 5-second duration)
    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      // Resonant 2-stage lowpass filter sweeping downward
      const lpFilter = this.ctx.createBiquadFilter();
      lpFilter.type = 'lowpass';
      lpFilter.frequency.setValueAtTime(3200, t);
      lpFilter.frequency.exponentialRampToValueAtTime(680, t + 0.35); // Rapid crack dissipation
      lpFilter.frequency.exponentialRampToValueAtTime(180, t + 1.8);  // Slow-motion roar
      lpFilter.frequency.exponentialRampToValueAtTime(45, t + duration); // Distant rumble
      lpFilter.Q.value = 4.2; // Resonant thunder peak

      const noiseGain = this.ctx.createGain();
      noiseGain.gain.setValueAtTime(0.001, t);
      noiseGain.gain.linearRampToValueAtTime(0.7, t + 0.03); // Supersonic blast crack
      noiseGain.gain.exponentialRampToValueAtTime(0.45, t + 0.7); // Sustained firestorm
      noiseGain.gain.exponentialRampToValueAtTime(0.24, t + 3.2); // Rolling slow-motion rumble
      noiseGain.gain.exponentialRampToValueAtTime(0.0001, t + duration);

      src.connect(lpFilter);
      lpFilter.connect(noiseGain);
      noiseGain.connect(this.masterGain);

      src.start(t);
      src.stop(t + duration);
    }
  }

  _startBassScheduler() {
    if (this._bassTimerId) return;
    const pattern = [55, 55, 65.41, 55, 73.42, 55, 65.41, 82.41]; // A1-C2-D2-E2 synthwave groove

    this._bassTimerId = window.setInterval(() => {
      if (!this.ctx || this.ctx.state !== 'running') return;
      const lookahead = 0.12;

      while (this._nextBassTime < this.ctx.currentTime + lookahead) {
        if (!this.muted && !this._pausedMode) {
          const freq = pattern[this._bassStep % pattern.length];
          this._scheduleBassNote(this._nextBassTime, freq);
        }
        const bpm = this._bossMode ? 142 : this._titleMode ? 98 : 118;
        const eighthStep = 60 / bpm / 2;
        this._nextBassTime += eighthStep;
        this._bassStep = (this._bassStep + 1) % pattern.length;
      }
    }, 35);
  }

  _scheduleBassNote(time, freq) {
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(this._bossMode ? 390 : 270, time);
    filter.frequency.exponentialRampToValueAtTime(110, time + 0.15);

    const amp = this._titleMode ? 0.055 : this._bossMode ? 0.095 : 0.075;
    gain.gain.setValueAtTime(amp, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.17);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    osc.start(time);
    osc.stop(time + 0.18);
  }

  dispose() {
    if (this._bassTimerId) {
      clearInterval(this._bassTimerId);
      this._bassTimerId = 0;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
