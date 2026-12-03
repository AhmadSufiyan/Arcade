import { StarField } from './StarField.js';
import { NebulaRenderer } from './NebulaRenderer.js';
import { PlanetRenderer } from './PlanetRenderer.js';
import { AsteroidField } from './AsteroidField.js';
import { EnvironmentEffects } from './EnvironmentEffects.js';

const WAVE_THEMES = [
  // Sector 1: Deep Cyber Cyan & Indigo
  {
    bg: [5, 7, 14],
    nebulaPrimary: [0, 180, 216],
    nebulaSecondary: [114, 9, 183],
    vignette: [0, 243, 255],
  },
  // Sector 2: Solar Amber & Deep Violet
  {
    bg: [12, 7, 16],
    nebulaPrimary: [255, 158, 0],
    nebulaSecondary: [131, 56, 236],
    vignette: [255, 190, 11],
  },
  // Sector 3: Crimson Breach & Magenta
  {
    bg: [16, 5, 10],
    nebulaPrimary: [255, 42, 109],
    nebulaSecondary: [157, 2, 8],
    vignette: [255, 42, 109],
  },
  // Sector 4: Emerald Nebula & Teal
  {
    bg: [4, 14, 12],
    nebulaPrimary: [6, 214, 160],
    nebulaSecondary: [17, 138, 178],
    vignette: [6, 214, 160],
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
    this.flightSpeed = 1.0;
    this.targetFlightSpeed = 1.0;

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

  setWave(waveNumber) {
    const idx = Math.max(0, (Math.floor(waveNumber || 1) - 1) % this.waveThemes.length);
    this.nebula.setTargetTheme(this.waveThemes[idx]);
  }

  setBossMode(active, accentColor = null) {
    this.effects.setBossMode(active, accentColor);
  }

  triggerDash(duration = 0.25) {
    this.effects.triggerDash(duration);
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
    const targetWarp = isBoosting ? 1 : 0;
    this.warpFactor += (targetWarp - this.warpFactor) * Math.min(1, dt * 6);
    this.flightSpeed += (this.targetFlightSpeed - this.flightSpeed) * Math.min(1, 3.6 * dt);
    const fs = this.flightSpeed;

    const baseCruise = (165 + this.warpFactor * 680) * fs;
    const targetVelX = -shipVx * 0.55;
    const targetVelY = Math.max(125 * fs, baseCruise - shipVy * 0.38);

    this.velX += (targetVelX - this.velX) * Math.min(1, dt * 8);
    this.velY += (targetVelY - this.velY) * Math.min(1, dt * 8);

    this.nebula.update(dt, this.velX, this.velY, fs);
    this.planets.update(dt, this.velX, this.velY, fs);
    this.asteroids.update(dt, this.velX, this.velY, fs);
    this.starField.update(dt, this.velX, this.velY, fs, this.warpFactor);
    this.effects.update(dt, this.velX, this.velY, fs, this.warpFactor, isBoosting);
  }

  render(ctx) {
    this.draw(ctx);
  }

  draw(ctx) {
    const theme = this.nebula.currentTheme;
    const bossDark = this.effects.bossFactor || 0;

    this.nebula.render(ctx, bossDark);
    this.planets.render(ctx, theme, bossDark);
    this.asteroids.render(ctx, theme, bossDark);
    this.effects.renderPreStars(ctx, theme);
    this.starField.render(ctx, this.velX, this.velY, this.flightSpeed, this.warpFactor, bossDark);
    this.effects.renderPostStars(ctx, theme);
  }
}
