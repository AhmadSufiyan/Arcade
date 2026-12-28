import { StarField } from './StarField.js';
import { NebulaRenderer } from './NebulaRenderer.js';
import { PlanetRenderer } from './PlanetRenderer.js';
import { AsteroidField } from './AsteroidField.js';
import { EnvironmentEffects } from './EnvironmentEffects.js';

const WAVE_THEMES = [
  // World 1 (L1-10): The Drift Plains — Abyssal Deep Teal-Slate & Luminous Cyan Nebula
  {
    bg: [6, 24, 34],
    nebulaPrimary: [22, 206, 226],
    nebulaSecondary: [16, 185, 162],
    vignette: [34, 211, 238],
  },
  // World 2 (L11-20): The Void Spires — Deep Indigo & Sapphire Ruins
  {
    bg: [10, 8, 26],
    nebulaPrimary: [99, 102, 241],
    nebulaSecondary: [56, 189, 248],
    vignette: [129, 140, 248],
  },
  // World 3 (L21-30): The Nebula Wastes — Magenta & Deep Purple Rift
  {
    bg: [18, 6, 26],
    nebulaPrimary: [192, 132, 252],
    nebulaSecondary: [236, 72, 153],
    vignette: [244, 114, 182],
  },
  // World 4 (L31-40): The Chrono Expanse — Solar Amber & Golden Forge
  {
    bg: [18, 10, 8],
    nebulaPrimary: [251, 191, 36],
    nebulaSecondary: [234, 88, 12],
    vignette: [251, 191, 36],
  },
  // World 5 (L41-50): The Aether Core — Radiant Violet & Ice Cyan Finale
  {
    bg: [10, 6, 28],
    nebulaPrimary: [56, 242, 255],
    nebulaSecondary: [255, 61, 242],
    vignette: [168, 85, 247],
  },
];

/**
 * Orchestrates the multi-layered deep-space background:
 * NebulaRenderer -> PlanetRenderer -> AsteroidField -> StarField -> EnvironmentEffects.
 */
export class SpaceBackground {
  constructor(width, height) {
    this.width = Math.max(1, width || 1280);
    this.height = Math.max(1, height || 720);
    this.performanceMode = false;

    this.velX = 0;
    this.velY = 120;
    this.warpFactor = 0;
    this.warpSurgeTimer = 0;
    this.flightSpeed = 1.0;
    this.targetFlightSpeed = 1.0;
    this.sectorIndex = 0;

    this.waveThemes = WAVE_THEMES;
    this.starField = new StarField(this.width, this.height);
    this.nebula = new NebulaRenderer(this.width, this.height, WAVE_THEMES[0]);
    this.planets = new PlanetRenderer(this.width, this.height);
    this.asteroids = new AsteroidField(this.width, this.height);
    this.effects = new EnvironmentEffects(this.width, this.height);
  }

  get stars() {
    return this.starField.stars;
  }

  get layerConfigs() {
    return this.starField.layerConfigs;
  }

  get dust() {
    return this.effects.dust;
  }

  get speedLines() {
    return this.effects.speedLines;
  }

  get invasionShips() {
    return this.effects.invasionShips;
  }

  get landmarks() {
    return [...this.planets.planets, ...this.asteroids.asteroids];
  }

  setPerformanceMode(enabled) {
    this.performanceMode = Boolean(enabled);
    this.starField.setPerformanceMode(this.performanceMode);
    this.nebula.setPerformanceMode(this.performanceMode);
    this.planets.setPerformanceMode(this.performanceMode);
    this.asteroids.setPerformanceMode(this.performanceMode);
    this.effects.setPerformanceMode(this.performanceMode);
  }

  setFlightSpeed(speed, immediate = false) {
    this.targetFlightSpeed = Math.max(0.4, speed);
    if (immediate) this.flightSpeed = this.targetFlightSpeed;
  }

  setWave(waveNumber, identity = null) {
    const w = Math.max(1, Math.floor(waveNumber || 1));
    // Map Levels 1..50 cleanly onto Worlds 1..5 (10 levels per World) and 10 Sectors (5 levels per Sector)
    const worldIdx = Math.min(this.waveThemes.length - 1, Math.floor((w - 1) / 10));
    this.sectorIndex = Math.min(9, Math.floor((w - 1) / 5));
    this.nebula.setTargetTheme(this.waveThemes[worldIdx]);
    this.effects.setSector?.(this.sectorIndex);
    if (identity) {
      this.effects.setWaveIdentity?.(identity);
    }
    this.triggerWarpSurge(0.95);
  }

  setWaveIdentity(identity) {
    this.effects.setWaveIdentity?.(identity);
  }

  setBossMode(active, accentColor = null) {
    this.effects.setBossMode(active, accentColor);
  }

  triggerDash(duration = 0.25) {
    this.effects.triggerDash(duration);
  }

  triggerWarpSurge(duration = 1.4) {
    this.warpSurgeTimer = Math.max(this.warpSurgeTimer || 0, Number(duration) || 1.4);
  }

  spawnSpeedLine() {
    this.effects.spawnSpeedLine(this.flightSpeed >= 1.3);
  }

  resize(width, height) {
    if (width <= 0 || height <= 0) return;
    this.width = width;
    this.height = height;
    this.starField.resize(width, height);
    this.nebula.resize(width, height);
    this.planets.resize(width, height);
    this.asteroids.resize(width, height);
    this.effects.resize(width, height);
  }

  update(dt, shipVx = 0, shipVy = 0, isBoosting = false) {
    if ((this.warpSurgeTimer || 0) > 0) {
      this.warpSurgeTimer = Math.max(0, this.warpSurgeTimer - dt);
    }
    const targetWarp = (isBoosting || this.warpSurgeTimer > 0) ? 1 : 0;
    this.warpFactor += (targetWarp - this.warpFactor) * Math.min(1, dt * 6);
    this.flightSpeed += (this.targetFlightSpeed - this.flightSpeed) * Math.min(1, 3.6 * dt);
    const fs = this.flightSpeed;

    const baseCruise = (165 + this.warpFactor * 680) * fs;
    const targetVelX = -shipVx * 0.55;
    const targetVelY = Math.max(125 * fs, baseCruise - shipVy * 0.38);

    this.velX += (targetVelX - this.velX) * Math.min(1, dt * 8);
    this.velY += (targetVelY - this.velY) * Math.min(1, dt * 8);

    this.nebula.update(dt, this.velX, this.velY, fs);
    this.planets.update(dt, this.velX, this.velY, fs, this.warpFactor);
    this.asteroids.update(dt, this.velX, this.velY, fs);
    this.starField.update(dt, this.velX, this.velY, fs, this.warpFactor);
    this.effects.update(dt, this.velX, this.velY, fs, this.warpFactor, isBoosting);
  }

  render(ctx, nameplateAlpha = 1.0) {
    this.draw(ctx, nameplateAlpha);
  }

  draw(ctx, nameplateAlpha = 1.0) {
    const theme = this.nebula.currentTheme;
    const bossDark = this.effects.bossFactor || 0;

    this.nebula.render(ctx, bossDark);
    this.planets.render(ctx, theme, bossDark, nameplateAlpha);
    this.asteroids.render(ctx, theme, bossDark);
    this.effects.renderPreStars(ctx, theme);
    this.starField.render(ctx, this.velX, this.velY, this.flightSpeed, this.warpFactor, bossDark);
    this.effects.renderPostStars(ctx, theme);
  }
}
