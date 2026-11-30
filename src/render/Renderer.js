import { PowerUp } from '../entities/PowerUp.js';
import { Storage } from '../engine/Storage.js';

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
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.dpr = 1;

    // Directional screen shake state
    this._shakeTime = 0;
    this._shakeMaxTime = 0.2;
    this._shakeMag = 0;
    this._shakeDirX = 0;
    this._shakeDirY = 0;

    // Clickable UI hitboxes in logical pixels for Canvas buttons
    this.buttons = [];

    // Cached gradients for zero-allocation 60-120fps rendering
    this._tracerGrad = null;
  }

  resize() {
    const winW = (typeof window !== 'undefined' && (window.innerWidth || document.documentElement?.clientWidth)) || 320;
    const winH = (typeof window !== 'undefined' && (window.innerHeight || document.documentElement?.clientHeight)) || 240;
    this.width = Math.max(320, winW);
    this.height = Math.max(240, winH);

    // Adaptive DPR: Mobile viewports (< 860px) or touch screens use DPR 1.0 to eliminate fill-rate lag
    const isMobileDevice = this.width <= 860 || (typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0));
    this.dpr = typeof window !== 'undefined'
      ? (isMobileDevice ? 1.0 : Math.min(window.devicePixelRatio || 1, 2))
      : 1;

    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
  }

  setVfxTier(tier) {
    this.vfxTier = tier;
    if (tier === 'LOW') {
      this.dpr = 1.0;
    } else if (tier === 'MED') {
      this.dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 1.4) : 1;
    } else {
      this.dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2.0) : 1;
    }
    if (this.canvas) {
      this.canvas.width = Math.floor(this.width * this.dpr);
      this.canvas.height = Math.floor(this.height * this.dpr);
    }
  }

  /**
   * Trigger directional camera impulse scaled by impact magnitude.
   */
  addShake(dirX, dirY, magnitude) {
    const shakeScale = Storage.getScreenShake?.() ?? 1.0;
    if (shakeScale <= 0) return;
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
    this._shakeMag = Math.min(24, Math.max(this._shakeMag, effMag));
    this._shakeMaxTime = 0.18 + Math.min(0.25, effMag * 0.012);
    this._shakeTime = this._shakeMaxTime;
  }

  updateShake(dt) {
    if (this._shakeTime > 0) {
      this._shakeTime = Math.max(0, this._shakeTime - dt);
      if (this._shakeTime === 0) this._shakeMag = 0;
    }
  }

  /**
   * Hit-test Canvas overlay buttons on pointer click.
   * @param {number} x
   * @param {number} y
   * @returns {string|null} button id if hit
   */
  hitTestButton(x, y) {
    for (const btn of this.buttons) {
      if (
        x >= btn.x &&
        x <= btn.x + btn.w &&
        y >= btn.y &&
        y <= btn.y + btn.h
      ) {
        return btn.id;
      }
    }
    return null;
  }

  render(game, fps) {
    const ctx = this.ctx;
    this.buttons.length = 0;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // 1. Background parallax starfield & nebula
    game.background.render(ctx);

    // 2. Apply directional screen shake for world entities
    ctx.save();
    if (this._shakeTime > 0) {
      const decay = this._shakeTime / this._shakeMaxTime;
      const mag = this._shakeMag * decay;
      const bias = Math.sin(performance.now() * 0.09) * mag * 0.65;
      const jitterX = (Math.random() - 0.5) * mag * 0.8 + this._shakeDirX * bias;
      const jitterY = (Math.random() - 0.5) * mag * 0.8 + this._shakeDirY * bias;
      ctx.translate(jitterX, jitterY);
    }

    // 3. World Entities
    if (game.nuclearMissile) {
      this._renderNuclearMissile(ctx, game.nuclearMissile);
    }
    if (game.mushroomBlast) {
      this._renderMushroomBlast(ctx, game.mushroomBlast);
    }
    this._renderSpawnPortals(ctx, game.spawnPortals);
    this._renderPowerUps(ctx, game.powerUps);
    if (game.state === 'PLAYING' && game.player.laserActive) {
      this._renderMegaLaser(ctx, game.player);
    }
    this._renderProjectiles(ctx, game.projectiles.active);
    this._renderEnemies(ctx, game.enemies);
    if (game.boss) {
      this._renderBoss(ctx, game.boss);
    }
    if (game.state !== 'GAME_OVER') {
      this._renderPlayer(ctx, game.player, game.state === 'TITLE');
      this._renderAtomShield(ctx, game.player, game);
    }
    game.particles.render(ctx);

    // Aim reticle during active play
    if (game.state === 'PLAYING') {
      if (game.input.useMouseAim) {
        this._renderReticle(ctx, game.input.mouseX, game.input.mouseY);
      } else if (game.player.isAiming) {
        const reticleDist = 180;
        const rx = game.player.x + Math.cos(game.player.angle) * reticleDist;
        const ry = game.player.y + Math.sin(game.player.angle) * reticleDist;
        this._renderReticle(ctx, rx, ry);
      }
    }

    ctx.restore();

    // Atomic bomb blinding actinic flash
    if (game.nukeFlashTimer > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.88, (game.nukeFlashTimer / 0.65) * 0.88);
      ctx.fillStyle = '#f2f7ff';
      ctx.fillRect(0, 0, this.width, this.height);
      ctx.restore();
    }

    // 4. Low-Health Danger Vignette (screen-space)
    this._renderLowHealthVignette(ctx, game);

    // 5. Diegetic HUD & State Overlays (screen-space)
    if (game.state === 'PLAYING' || game.state === 'PAUSED' || game.state === 'PERK_DRAFT') {
      this._renderOffscreenThreats(ctx, game);
      this._renderHUD(ctx, game, fps);
    }

    if (game.state === 'TITLE') {
      this._renderTitleOverlay(ctx, game);
    } else if (game.state === 'PAUSED') {
      this._renderPausedOverlay(ctx, game);
    } else if (game.state === 'PERK_DRAFT') {
      this._renderPerkDraftOverlay(ctx, game);
    } else if (game.state === 'GAME_OVER') {
      this._renderGameOverOverlay(ctx, game);
    }

    // Always render active Toast banner on top (diegetic centered glass pill)
    this._renderToast(ctx, game);
  }

  _renderOffscreenThreats(ctx, game) {
    if (game.state !== 'PLAYING' || !game.player) return;
    const pad = 18;
    const threats = [...(game.enemies || [])];
    if (game.boss && game.boss.hp > 0) threats.push(game.boss);

    for (let i = 0; i < threats.length; i++) {
      const t = threats[i];
      if (!t || t.hp <= 0) continue;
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

      const col = t.isBoss ? '#ff385c' : t.isElite ? '#facc15' : t.color || '#ff385c';

      ctx.save();
      ctx.translate(edgeX, edgeY);
      ctx.rotate(angle);
      ctx.globalCompositeOperation = 'lighter';

      const pulse = 0.7 + 0.3 * Math.sin(Date.now() * 0.012);
      ctx.strokeStyle = col;
      ctx.fillStyle = col;
      ctx.globalAlpha = pulse;
      ctx.lineWidth = 1.8;

      ctx.beginPath();
      ctx.moveTo(8, 0);
      ctx.lineTo(-4, -6);
      ctx.lineTo(-1, 0);
      ctx.lineTo(-4, 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    }
  }

  _renderLowHealthVignette(ctx, game) {
    if (game.state !== 'PLAYING') return;
    const player = game.player;
    if (!player || player.hp <= 0 || player.hp > 35) return;

    ctx.save();
    const dangerRatio = (35 - player.hp) / 35; // 0..1
    const isCritical = player.hp <= 15;
    const pulseSpeed = isCritical ? 0.012 : 0.007;
    const pulse = 0.45 + 0.55 * Math.sin(performance.now() * pulseSpeed);
    const maxAlpha = (0.28 + dangerRatio * 0.45) * (0.65 + 0.35 * pulse);

    const cx = this.width / 2;
    const cy = this.height / 2;
    const innerR = Math.min(this.width, this.height) * (0.35 - dangerRatio * 0.12);
    const outerR = Math.hypot(cx, cy);

    const grad = ctx.createRadialGradient(cx, cy, innerR, cx, cy, outerR);
    grad.addColorStop(0, 'rgba(220, 20, 40, 0)');
    grad.addColorStop(0.5, `rgba(220, 20, 40, ${maxAlpha * 0.4})`);
    grad.addColorStop(1, `rgba(235, 10, 30, ${maxAlpha})`);

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.width, this.height);

    // Critical Warning Alarm Banner in top-center when HP <= 15
    if (isCritical && pulse > 0.3) {
      ctx.textAlign = 'center';
      ctx.font = '900 12px "JetBrains Mono", Consolas, monospace';
      ctx.fillStyle = '#ff2b4c';
      ctx.fillText('⚠ CRITICAL SHIELD INTEGRITY ⚠', cx, this.height * 0.14);
    }
    ctx.restore();
  }

  _renderPlayer(ctx, player, isDemo) {
    if (!isDemo) {
      ctx.save();
      const ringRadius = 24;
      const ready = player.dashReadyRatio;

      // 1. Diegetic Under-Ship Dash Readiness Ring
      ctx.lineWidth = 2.0;
      ctx.strokeStyle = 'rgba(56, 242, 255, 0.16)';
      ctx.beginPath();
      ctx.arc(player.x, player.y, ringRadius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = ready >= 1 ? '#42ff9e' : '#38f2ff';
      ctx.globalAlpha = ready >= 1 ? 0.6 : 0.85;
      ctx.beginPath();
      ctx.arc(
        player.x,
        player.y,
        ringRadius,
        -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * ready
      );
      ctx.stroke();

      // 2. Diegetic Left Arc: Shield HP (pulses red when < 25%)
      const hpRatio = Math.max(0, Math.min(1, player.hp / (player.maxHp || 100)));
      const isLowHp = player.hp <= 25;
      const gaugeR = 32;
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.beginPath();
      ctx.arc(player.x, player.y, gaugeR, Math.PI * 0.65, Math.PI * 1.35);
      ctx.stroke();

      const pulseAlpha = isLowHp ? 0.35 + 0.65 * Math.sin(Date.now() * 0.015) : 0.9;
      ctx.strokeStyle = isLowHp ? `rgba(255, 56, 92, ${pulseAlpha})` : hpRatio > 0.45 ? '#42ff9e' : '#ffe638';
      ctx.beginPath();
      ctx.arc(player.x, player.y, gaugeR, Math.PI * 1.35 - (Math.PI * 0.7 * hpRatio), Math.PI * 1.35);
      ctx.stroke();

      // 3. Diegetic Right Arc: Weapon Heat / Overdrive
      const odRatio = Math.min(1, (player.overdriveTier + (player.overchargeTimer > 0 ? 1 : 0)) / 5);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.beginPath();
      ctx.arc(player.x, player.y, gaugeR, -Math.PI * 0.35, Math.PI * 0.35);
      ctx.stroke();

      if (odRatio > 0) {
        ctx.strokeStyle = player.overchargeTimer > 0 ? '#ff3df2' : '#ffd700';
        ctx.beginPath();
        ctx.arc(player.x, player.y, gaugeR, -Math.PI * 0.35, -Math.PI * 0.35 + Math.PI * 0.7 * odRatio);
        ctx.stroke();
      }

      // 4. Precision Focus Mode Core Hitbox Reticle
      if (player.isFocused) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(player.x, player.y, player.hitboxRadius || 5.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#38f2ff';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(player.x, player.y, (player.hitboxRadius || 5.5) + 3.5, 0, Math.PI * 2);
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
    ctx.rotate(player.angle);
    if (player.bankAngle && typeof ctx.transform === 'function') {
      ctx.transform(1, 0, Math.sin(player.bankAngle) * 0.35, 1, 0, 0);
    }
    ctx.globalCompositeOperation = 'lighter';

    // Dynamic Thrusters (Main plume + Lateral/Retro RCS jets when strafing or backpedaling)
    const hasMove = Boolean(player.isMoving);
    const relAngle = hasMove ? (player.moveAngle - player.angle) : 0;
    const forwardFactor = hasMove ? Math.cos(relAngle) : 0;
    const lateralFactor = hasMove ? Math.sin(relAngle) : 0;

    // Main rear thruster
    if (player.dashTimer > 0 || forwardFactor > -0.25 || !hasMove) {
      const plumeIntensity = player.dashTimer > 0 ? 1.5 : Math.max(0.18, forwardFactor * player.thrustIntensity);
      const plumeLen = 9 + plumeIntensity * 16 + Math.random() * 4;
      const plumeGrad = ctx.createLinearGradient(-10, 0, -10 - plumeLen, 0);
      plumeGrad.addColorStop(0, '#ffffff');
      plumeGrad.addColorStop(0.35, player.dashTimer > 0 ? '#ff3df2' : '#38f2ff');
      plumeGrad.addColorStop(1, 'rgba(56, 242, 255, 0)');
      ctx.fillStyle = plumeGrad;
      ctx.beginPath();
      ctx.moveTo(-9, -5);
      ctx.lineTo(-10 - plumeLen, 0);
      ctx.lineTo(-9, 5);
      ctx.closePath();
      ctx.fill();
    }

    // Flank RCS and Retro thrusters
    if (hasMove) {
      // Reverse retro thrusters (when reversing/backpedaling while firing forward)
      if (forwardFactor < -0.2) {
        const retroLen = Math.min(12, Math.abs(forwardFactor) * 11 + Math.random() * 3);
        ctx.fillStyle = 'rgba(56, 242, 255, 0.72)';
        ctx.beginPath();
        ctx.moveTo(8, -6);
        ctx.lineTo(8 + retroLen, -6);
        ctx.lineTo(6, -4);
        ctx.closePath();
        ctx.moveTo(8, 6);
        ctx.lineTo(8 + retroLen, 6);
        ctx.lineTo(6, 4);
        ctx.closePath();
        ctx.fill();
      }
      // Lateral RCS thrusters (when strafing sideways)
      if (Math.abs(lateralFactor) > 0.22) {
        const sideY = lateralFactor > 0 ? -1 : 1;
        const sideLen = Math.min(10, Math.abs(lateralFactor) * 8 + Math.random() * 3);
        ctx.fillStyle = 'rgba(255, 61, 242, 0.65)';
        ctx.beginPath();
        ctx.moveTo(-4, sideY * 8);
        ctx.lineTo(-4, sideY * (8 + sideLen));
        ctx.lineTo(-1, sideY * 8);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Skin palettes & Hyper Overdrive styling
    const skinPalettes = {
      cyan: { main: '#38f2ff', fill: 'rgba(56, 242, 255, 0.16)', glow: '#38f2ff' },
      gold: { main: '#ffd700', fill: 'rgba(255, 215, 0, 0.18)', glow: '#ffa500' },
      crimson: { main: '#ff385c', fill: 'rgba(255, 56, 92, 0.18)', glow: '#ff1144' },
      void: { main: '#a855f7', fill: 'rgba(168, 85, 247, 0.18)', glow: '#9333ea' },
    };
    const currentSkin = skinPalettes[player.skin] || skinPalettes.cyan;

    // Ship hull glow
    const mainColor =
      player.hitFlashTimer > 0
        ? '#ffffff'
        : player.dashTimer > 0
          ? '#ff3df2'
          : player.isHyperOverdrive
            ? '#ffd700'
            : currentSkin.main;

    ctx.strokeStyle = mainColor;
    ctx.fillStyle = currentSkin.fill;
    ctx.lineWidth = 2.2;

    ctx.beginPath();
    ctx.moveTo(18, 0);
    ctx.lineTo(-12, -11);
    ctx.lineTo(-7, 0);
    ctx.lineTo(-12, 11);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Hyper Overdrive dynamic energy aura
    if (player.isHyperOverdrive && !isDemo) {
      ctx.strokeStyle = 'rgba(255, 215, 0, 0.75)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, 20 + Math.sin(Date.now() * 0.015) * 2.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Cockpit core accent
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(8, 0);
    ctx.lineTo(-2, -3.5);
    ctx.lineTo(-2, 3.5);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  _renderEnemies(ctx, enemies) {
    for (const e of enemies) {
      // Charger laser sight telegraph line (0.8s warning before dash)
      if (e.type === 'charger' && e.state === 'telegraph') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const pulse = 0.5 + 0.5 * Math.sin(e.age * 36);
        const warnProg = Math.max(0, 1 - e.stateTimer / (e.telegraphDuration || 0.8));

        // Expanding concentric charging warning rings at muzzle
        const ringR = 8 + warnProg * 26;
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

        // Locked laser core in final 0.35s
        if (e.stateTimer <= 0.35) {
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.6;
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.moveTo(e.x, e.y);
          ctx.lineTo(ex, ey);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Sniper laser sight telegraph line (1.2s warning before rail shot)
      if (e.type === 'sniper' && e.state === 'telegraph') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const pulse = 0.5 + 0.5 * Math.sin(e.age * 38);
        const warnProg = Math.max(0, 1 - e.stateTimer / (e.telegraphDuration || 1.0));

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

      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.rotate(e.angle);
      ctx.globalCompositeOperation = 'lighter';

      const color = e.hitFlash > 0 ? '#ffffff' : e.color;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.2;

      if (e.type === 'scout') {
        // Easy Scout Target Drone: neon green chevron with central targeting optic
        ctx.fillStyle = 'rgba(66, 255, 158, 0.18)';
        ctx.beginPath();
        ctx.moveTo(13, 0);
        ctx.lineTo(-8, -10);
        ctx.lineTo(-3, 0);
        ctx.lineTo(-8, 10);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Target Reticle Ring
        ctx.strokeStyle = 'rgba(66, 255, 158, 0.65)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(0, 0, 7.5, 0, Math.PI * 2);
        ctx.stroke();

        // Pulsing Optic Sensor Core
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (e.type === 'swarmer') {
        ctx.fillStyle = 'rgba(255, 79, 216, 0.16)';
        ctx.beginPath();
        ctx.moveTo(14, 0);
        ctx.lineTo(-10, -9);
        ctx.lineTo(-5, 0);
        ctx.lineTo(-10, 9);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (e.type === 'charger') {
        ctx.fillStyle = 'rgba(255, 56, 92, 0.18)';
        ctx.beginPath();
        ctx.moveTo(19, 0);
        ctx.lineTo(-13, -13);
        ctx.lineTo(-6, -4);
        ctx.lineTo(-15, 0);
        ctx.lineTo(-6, 4);
        ctx.lineTo(-13, 13);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (e.type === 'heavy') {
        // Armored Heavy Dread Cruiser: Hexagonal armor plate + twin wing cannons
        ctx.fillStyle = 'rgba(192, 132, 252, 0.22)';
        ctx.beginPath();
        ctx.moveTo(22, 0);
        ctx.lineTo(8, -18);
        ctx.lineTo(-14, -18);
        ctx.lineTo(-20, -8);
        ctx.lineTo(-14, 0);
        ctx.lineTo(-20, 8);
        ctx.lineTo(-14, 18);
        ctx.lineTo(8, 18);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Twin wing plasma nacelles
        ctx.fillStyle = '#c084fc';
        ctx.fillRect(4, -16, 8, 3);
        ctx.fillRect(4, 13, 8, 3);

        // Core Reactor
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(-2, 0, 4.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (e.type === 'artillery') {
        // Artillery Node: Rotating Diamond Turret with satellite ring
        ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
        ctx.beginPath();
        ctx.moveTo(18, 0);
        ctx.lineTo(0, -18);
        ctx.lineTo(-18, 0);
        ctx.lineTo(0, 18);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.save();
        ctx.rotate(e.ringRot || 0);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, 13, 0, Math.PI * 2);
        ctx.stroke();

        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI * 2;
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(Math.cos(a) * 13, Math.sin(a) * 13, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      } else if (e.type === 'carrier' || e.type === 'mine') {
        // Volatile Carrier Mine: Pulsing amber orb with warning spikes
        const pulse = 1 + 0.14 * Math.sin(e.pulsePhase || (e.age * 4));
        ctx.fillStyle = 'rgba(245, 158, 11, 0.28)';
        ctx.beginPath();
        ctx.arc(0, 0, 13 * pulse, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2.0;
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2 + (e.age * 1.5);
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * 11, Math.sin(a) * 11);
          ctx.lineTo(Math.cos(a) * (17 * pulse), Math.sin(a) * (17 * pulse));
          ctx.stroke();
        }
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, 4, 0, Math.PI * 2);
        ctx.fill();
      } else if (e.type === 'splitter') {
        // Crystalline Splitter: twin-pod violet hull with central crackling energy core
        ctx.fillStyle = 'rgba(168, 85, 247, 0.22)';
        ctx.beginPath();
        ctx.ellipse(0, -9, 14, 6.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(0, 9, 14, 6.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = '#c084fc';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(-4, -9);
        ctx.lineTo(2, 0);
        ctx.lineTo(-4, 9);
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, 3, 0, Math.PI * 2);
        ctx.fill();
      } else if (e.type === 'sniper') {
        // Long-range Rail Sniper: elongated needle dart with targeting rail lens
        ctx.fillStyle = 'rgba(239, 68, 68, 0.22)';
        ctx.beginPath();
        ctx.moveTo(22, 0);
        ctx.lineTo(-12, -7);
        ctx.lineTo(-5, 0);
        ctx.lineTo(-12, 7);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = '#ff385c';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(4, 0);
        ctx.lineTo(24, 0);
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(2, 0, 2.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (e.type === 'asteroid') {
        // Destructible Asteroid Cover Hazard
        ctx.fillStyle = 'rgba(148, 163, 184, 0.26)';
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

        ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(-e.radius * 0.32, -e.radius * 0.22, e.radius * 0.24, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(e.radius * 0.26, e.radius * 0.28, e.radius * 0.18, 0, Math.PI * 2);
        ctx.stroke();
      } else if (e.type === 'shielded') {
        // Shielded Vanguard: Heavy cyan wedge hull + forward projected energy barrier arc
        ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
        ctx.beginPath();
        ctx.moveTo(18, 0);
        ctx.lineTo(-12, -15);
        ctx.lineTo(-8, 0);
        ctx.lineTo(-12, 15);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Core power generator
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(-2, 0, 4, 0, Math.PI * 2);
        ctx.fill();

        // Frontal active shield arc
        if (e.shieldHp > 0) {
          const shieldAlpha = Math.min(1.0, 0.35 + (e.shieldHp / (e.shieldMaxHp || 70)) * 0.65);
          ctx.save();
          ctx.strokeStyle = `rgba(56, 189, 248, ${shieldAlpha})`;
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.arc(0, 0, e.radius + 8, -Math.PI * 0.42, Math.PI * 0.42);
          ctx.stroke();

          // Outer shimmer glow
          ctx.strokeStyle = `rgba(125, 211, 252, ${shieldAlpha * 0.5})`;
          ctx.lineWidth = 7.0;
          ctx.stroke();
          ctx.restore();
        }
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

      // Elite Mini-Boss visual indicator: Hexagonal energy shield + golden crown & title badge
      if (e.isElite) {
        ctx.save();
        const pulse = 0.5 + 0.5 * Math.sin(e.age * 6);

        // 1. Glowing outer energy corona / aura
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

        // 2. Corner diamond spurs
        ctx.fillStyle = '#fde047';
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3 + e.age * 1.5;
          const hx = Math.cos(a) * hexR;
          const hy = Math.sin(a) * hexR;
          ctx.beginPath();
          ctx.arc(hx, hy, 2.2, 0, Math.PI * 2);
          ctx.fill();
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

        // 4. Elite title badge
        ctx.fillStyle = '#fde047';
        ctx.font = 'bold 9px "JetBrains Mono", Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`★ ${e.eliteTitle || 'ELITE'} ★`, 0, barY - 4);
        ctx.restore();
      }
      ctx.restore();
    }
  }

  _renderBoss(ctx, boss) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // 0. Boss Rotating Energy Beams (Clock-hand sweeps in Phase 1, Cross lasers in Phase 2)
    if (boss.activeBeams && boss.activeBeams.length > 0) {
      for (const beam of boss.activeBeams) {
        ctx.save();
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
        ctx.restore();
      }
    }

    // 0b. Boss Charge Rush Telegraph line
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

    // 1. Shield tether ring when any shield node is alive
    if (boss.activeShieldCount > 0) {
      ctx.strokeStyle = 'rgba(56, 242, 255, 0.25)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.arc(boss.x, boss.y, boss.shieldOrbitRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 2. Destructible orbiting shield nodes
    for (const node of boss.shieldNodes) {
      if (!node.alive) continue;
      const color = node.hitFlash > 0 ? '#ffffff' : '#38f2ff';
      ctx.save();
      ctx.translate(node.x, node.y);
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

    // 3. Dispatch to Specific Boss Archetype Hull Renderer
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

    ctx.restore();
  }

  _renderBossFractalWarden(ctx, boss) {
    const isFlashing = boss.hitFlash > 0;
    const isRaging = boss.rageTimer > 0;
    const coreColor = isFlashing ? '#ffffff' : isRaging ? '#ff9f1c' : '#00ffe5';

    // 1. Shard laser tether beams
    for (const node of boss.shieldNodes) {
      if (!node.alive) continue;
      ctx.save();
      ctx.strokeStyle = 'rgba(0, 255, 229, 0.45)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(boss.x, boss.y);
      ctx.lineTo(node.x, node.y);
      ctx.stroke();
      ctx.restore();
    }

    // 2. Self-destruct expanding warning ring
    if (boss.isSelfDestructing) {
      const prog = Math.max(0, 1 - boss.selfDestructTimer / 1.4);
      ctx.save();
      ctx.strokeStyle = `rgba(255, 56, 92, ${0.4 + 0.6 * prog})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(boss.x, boss.y, 20 + prog * 160, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#ff385c';
      ctx.font = 'bold 10px "JetBrains Mono", Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('⚠ CRITICAL SELF-DESTRUCT ⚠', boss.x, boss.y - boss.radius - 16);
      ctx.restore();
    }

    // 3. Central Prismatic Octagon Crystal
    ctx.save();
    ctx.translate(boss.x, boss.y);
    ctx.rotate(boss.age * (isRaging ? 3.0 : 1.2));

    ctx.fillStyle = isFlashing ? '#ffffff' : 'rgba(0, 255, 229, 0.18)';
    ctx.strokeStyle = coreColor;
    ctx.lineWidth = 2.5;
    const r = boss.radius;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Inner refraction facets
    ctx.rotate(-boss.age * 2.0);
    ctx.strokeStyle = isRaging ? '#ffd700' : 'rgba(255, 255, 255, 0.6)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const px = Math.cos(a) * (r * 0.55);
      const py = Math.sin(a) * (r * 0.55);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  _renderBossVesper(ctx, boss) {
    const isFlashing = boss.hitFlash > 0;
    const isPhased = boss.isPhased;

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

    // 2. Phase Mines
    if (boss.phaseMines && boss.phaseMines.length > 0) {
      for (const m of boss.phaseMines) {
        ctx.save();
        ctx.translate(m.x, m.y);
        ctx.rotate(boss.age * 4);
        ctx.strokeStyle = '#c084fc';
        ctx.lineWidth = 1.8;
        ctx.strokeRect(-8, -8, 16, 16);

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, 3, 0, Math.PI * 2);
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
    this._drawVesperHull(ctx, boss.radius, isFlashing, false);
    ctx.restore();
  }

  _drawVesperHull(ctx, r, isFlashing, isClone) {
    const color = isFlashing ? '#ffffff' : isClone ? '#c084fc' : '#a855f7';
    ctx.fillStyle = isFlashing ? '#ffffff' : 'rgba(15, 10, 30, 0.85)';
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.2;

    // Needle stealth dart hull
    ctx.beginPath();
    ctx.moveTo(0, r);
    ctx.lineTo(-r * 0.85, -r * 0.4);
    ctx.lineTo(-r * 0.35, -r * 0.1);
    ctx.lineTo(0, -r);
    ctx.lineTo(r * 0.35, -r * 0.1);
    ctx.lineTo(r * 0.85, -r * 0.4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Twin forward sniper pylons
    ctx.strokeStyle = isClone ? '#c084fc' : '#00ffe5';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-r * 0.4, 0);
    ctx.lineTo(-r * 0.4, r * 0.8);
    ctx.moveTo(r * 0.4, 0);
    ctx.lineTo(r * 0.4, r * 0.8);
    ctx.stroke();

    // Incandescent Optic Core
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

    // 2. Homing Plasma Orb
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
      ctx.restore();
    }

    // 3. Central Hive Biomechanical Sphere
    ctx.save();
    ctx.translate(boss.x, boss.y);
    ctx.rotate(boss.age * 0.8);

    ctx.fillStyle = isFlashing ? '#ffffff' : '#1a1005';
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

    // 1. Mortar Targets on Arena Ground
    if (boss.mortarTargets && boss.mortarTargets.length > 0) {
      for (const mt of boss.mortarTargets) {
        ctx.save();
        const prog = Math.max(0, mt.timer / 1.2);
        ctx.strokeStyle = `rgba(255, 159, 28, ${0.4 + 0.6 * (1 - prog)})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(mt.x, mt.y, mt.radius * prog, 0, Math.PI * 2);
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

    // 3. Main Rectangular Dreadnought Fortress
    ctx.save();
    ctx.translate(boss.x, boss.y);

    const halfW = (boss.rectW || 180) / 2;
    const halfH = (boss.rectH || 76) / 2;

    ctx.fillStyle = isFlashing ? '#ffffff' : '#090d16';
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 2.5;

    ctx.beginPath();
    ctx.moveTo(-halfW, -halfH);
    ctx.lineTo(halfW, -halfH);
    ctx.lineTo(halfW - 20, halfH);
    ctx.lineTo(-halfW + 20, halfH);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Hazard chevrons on armor wings
    ctx.strokeStyle = 'rgba(255, 56, 92, 0.5)';
    ctx.lineWidth = 2;
    for (const side of [-1, 1]) {
      const bx = side * (halfW - 35);
      ctx.beginPath();
      ctx.moveTo(bx, -halfH + 8);
      ctx.lineTo(bx + side * 15, 0);
      ctx.lineTo(bx, halfH - 8);
      ctx.stroke();
    }

    // Exposed Reactor Core when Emergency Protocol is active
    if (boss.emergencyProtocol) {
      const pulse = 0.5 + 0.5 * Math.sin(boss.age * 12);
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
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(-22, -14, 44, 28);
      ctx.strokeStyle = '#475569';
      ctx.strokeRect(-22, -14, 44, 28);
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
    const shieldR = 36 + Math.sin(time * 6) * 1.6;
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

    // 3. Primary Glowing Outer Barrier Perimeter
    ctx.strokeStyle = isDetonating ? '#ffffff' : '#00ffff';
    ctx.lineWidth = 2.4 + pulse * 1.2;
    ctx.beginPath();
    ctx.arc(0, 0, shieldR, 0, Math.PI * 2);
    ctx.stroke();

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
    const tagText = '⚛ ATOM SHIELD // PROTECTED ⚛';
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const tagW = (ctx.measureText ? ctx.measureText(tagText).width : tagText.length * 7) + 16;
    const tagH = 18;
    const tagX = player.x - tagW / 2;
    const tagY = player.y - shieldR - 16;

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
    ctx.save();
    ctx.translate(m.x, m.y);

    const wobble = Math.sin(m.age * 16) * 0.03;
    ctx.rotate(wobble);

    const w = 15;
    const halfW = w / 2;
    const nozzleY = 17;

    // 1. Orange-Yellow Rocket Flame & Exhaust Plume
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const flameLen = 26 + Math.sin(m.age * 45) * 6 + Math.random() * 4;
    const flameGrad = ctx.createLinearGradient(0, nozzleY, 0, nozzleY + flameLen);
    flameGrad.addColorStop(0, '#ffffff');
    flameGrad.addColorStop(0.24, '#ffe600'); // Radiant Yellow
    flameGrad.addColorStop(0.68, '#ff6a00'); // Incandescent Orange
    flameGrad.addColorStop(1, 'rgba(255, 60, 0, 0)');

    ctx.fillStyle = flameGrad;
    ctx.beginPath();
    ctx.moveTo(-halfW * 0.75, nozzleY);
    ctx.quadraticCurveTo(-halfW * 1.15, nozzleY + flameLen * 0.45, 0, nozzleY + flameLen);
    ctx.quadraticCurveTo(halfW * 1.15, nozzleY + flameLen * 0.45, halfW * 0.75, nozzleY);
    ctx.closePath();
    ctx.fill();

    // Inner White-Yellow Rocket Core
    ctx.fillStyle = '#fffbc7';
    ctx.beginPath();
    ctx.moveTo(-halfW * 0.45, nozzleY);
    ctx.lineTo(0, nozzleY + flameLen * 0.52);
    ctx.lineTo(halfW * 0.45, nozzleY);
    ctx.closePath();
    ctx.fill();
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

    // Highlight contour on nose cone
    ctx.strokeStyle = '#3a3a3a';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.restore();
  }

  _renderMushroomBlast(ctx, blast) {
    const t = Math.min(1, Math.max(0, blast.age / blast.duration));
    const fadeIn = Math.min(1, t / 0.05);
    const fadeOut = t > 0.76 ? Math.max(0, (1 - t) / 0.24) : 1;
    const alpha = fadeIn * fadeOut;
    if (alpha <= 0.01) return;

    const w = this.width;
    const h = this.height;
    const slowTime = blast.simAge ?? blast.age * 0.25;

    // Massive screen-spanning mushroom rise & rolling expansion
    const rise = 1 - Math.pow(1 - Math.min(1, t * 1.25), 2.2);
    const expand = 0.34 + 0.68 * (1 - Math.pow(1 - t, 1.65));
    const bx = blast.x;
    const by = blast.y;

    const totalH = blast.maxHeight * rise;
    const capW = blast.maxCapRadius * expand; // Rolls across entire screen width
    const capH = Math.min(h * 0.54, capW * 0.52);
    const capCenterY = by - totalH + capH * 0.28;
    const neckY = capCenterY + capH * 0.36;
    const stemBaseW = Math.min(w * 0.34, capW * 0.38);
    const stemWaistW = Math.min(w * 0.14, capW * 0.14);
    const stemNeckW = Math.min(w * 0.22, capW * 0.2);

    ctx.save();
    ctx.globalAlpha = alpha;

    // 1. Whole-screen fiery atmospheric inferno wash + soft thermal wave sweep
    const infernoWash = ctx.createLinearGradient(0, h, 0, 0);
    infernoWash.addColorStop(0, `rgba(255, 78, 8, ${0.46 * (1 - t * 0.35)})`);
    infernoWash.addColorStop(0.45, `rgba(215, 32, 6, ${0.32 * (1 - t * 0.35)})`);
    infernoWash.addColorStop(1, `rgba(90, 10, 2, ${0.18 * (1 - t * 0.4)})`);
    ctx.fillStyle = infernoWash;
    ctx.fillRect(0, 0, w, h);

    if (blast.waveRadius < blast.maxWaveRadius * 0.94) {
      const waveAlpha = Math.max(0, 1 - blast.waveRadius / blast.maxWaveRadius);
      const wr = blast.waveRadius;
      const innerR = Math.max(1, wr - 95);
      const waveGrad = ctx.createRadialGradient(bx, by, innerR, bx, by, wr + 28);
      waveGrad.addColorStop(0, 'rgba(255, 110, 20, 0)');
      waveGrad.addColorStop(0.6, `rgba(255, 90, 12, ${0.32 * waveAlpha})`);
      waveGrad.addColorStop(0.84, `rgba(255, 210, 75, ${0.42 * waveAlpha})`);
      waveGrad.addColorStop(1, 'rgba(255, 40, 6, 0)');
      ctx.fillStyle = waveGrad;
      ctx.fillRect(0, 0, w, h);

      // Supersonic Condensation Shockwave Ring (Wilson Cloud effect)
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineWidth = 3.6 + (1 - waveAlpha) * 3.5;
      ctx.strokeStyle = `rgba(255, 252, 230, ${0.88 * waveAlpha})`;
      ctx.beginPath();
      ctx.arc(bx, by, wr, 0, Math.PI * 2);
      ctx.stroke();

      if (wr > 75) {
        ctx.lineWidth = 2.2;
        ctx.strokeStyle = `rgba(255, 170, 50, ${0.48 * waveAlpha})`;
        ctx.beginPath();
        ctx.arc(bx, by, wr - 36, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 2. Full-width Ground Fire Bed
    const groundW = Math.max(w * 0.8, capW * 1.1);
    ctx.save();
    ctx.translate(bx, by);
    ctx.scale(1, 0.24);
    const gGrad = ctx.createRadialGradient(0, 0, groundW * 0.04, 0, 0, groundW);
    gGrad.addColorStop(0, 'rgba(255, 248, 190, 0.96)');
    gGrad.addColorStop(0.28, 'rgba(255, 155, 22, 0.82)');
    gGrad.addColorStop(0.62, 'rgba(205, 36, 8, 0.54)');
    gGrad.addColorStop(1, 'rgba(40, 4, 2, 0)');
    ctx.fillStyle = gGrad;
    ctx.fillRect(-groundW, -groundW, groundW * 2, groundW * 2);
    ctx.restore();

    // 3. Unified Proportional Mushroom Silhouette (head rolls across the whole screen)
    const wobble = Math.sin(slowTime * 2.1) * 10;
    const drawCloudSilhouette = () => {
      ctx.beginPath();
      ctx.moveTo(bx - stemBaseW, by + 16);
      ctx.bezierCurveTo(
        bx - stemBaseW * 0.72,
        by - totalH * 0.14,
        bx - stemWaistW * 1.15,
        by - totalH * 0.35,
        bx - stemWaistW,
        by - totalH * 0.52
      );
      ctx.bezierCurveTo(
        bx - stemWaistW * 0.95,
        by - totalH * 0.68,
        bx - stemNeckW,
        neckY + capH * 0.14,
        bx - stemNeckW * 1.15,
        neckY
      );
      ctx.bezierCurveTo(
        bx - capW * 0.58,
        neckY + capH * 0.18,
        bx - capW * 1.04,
        capCenterY + capH * 0.48,
        bx - capW * 0.98,
        capCenterY + capH * 0.04
      );
      ctx.bezierCurveTo(
        bx - capW * 0.94,
        capCenterY - capH * 0.48,
        bx - capW * 0.56,
        capCenterY - capH * 0.8,
        bx - capW * 0.25,
        capCenterY - capH * 0.84 + wobble * 0.35
      );
      ctx.bezierCurveTo(
        bx - capW * 0.08,
        capCenterY - capH * 1.0,
        bx + capW * 0.14,
        capCenterY - capH * 1.0,
        bx + capW * 0.3,
        capCenterY - capH * 0.82 - wobble * 0.35
      );
      ctx.bezierCurveTo(
        bx + capW * 0.6,
        capCenterY - capH * 0.78,
        bx + capW * 0.95,
        capCenterY - capH * 0.44,
        bx + capW * 0.98,
        capCenterY + capH * 0.06
      );
      ctx.bezierCurveTo(
        bx + capW * 1.04,
        capCenterY + capH * 0.48,
        bx + capW * 0.58,
        neckY + capH * 0.18,
        bx + stemNeckW * 1.15,
        neckY
      );
      ctx.bezierCurveTo(
        bx + stemNeckW,
        neckY + capH * 0.14,
        bx + stemWaistW * 0.95,
        by - totalH * 0.68,
        bx + stemWaistW,
        by - totalH * 0.52
      );
      ctx.bezierCurveTo(
        bx + stemWaistW * 1.15,
        by - totalH * 0.35,
        bx + stemBaseW * 0.72,
        by - totalH * 0.14,
        bx + stemBaseW,
        by + 16
      );
      ctx.closePath();
    };

    // Clip to unified mushroom silhouette for cohesive 3D fire & smoke volume
    ctx.save();
    drawCloudSilhouette();
    ctx.clip();

    // Base red/orange/yellow fire body inside silhouette
    const bodyGrad = ctx.createLinearGradient(bx - capW, capCenterY - capH, bx + capW * 0.8, by);
    bodyGrad.addColorStop(0, '#ffba24');
    bodyGrad.addColorStop(0.28, '#ff5908');
    bodyGrad.addColorStop(0.62, '#b81408');
    bodyGrad.addColorStop(1, '#260302');
    ctx.fillStyle = bodyGrad;
    ctx.fillRect(0, 0, w, h);

    // Massive rolling nuclear core inside the screen-wide mushroom head
    const capCore = ctx.createRadialGradient(
      bx - capW * 0.14,
      capCenterY - capH * 0.12,
      capW * 0.04,
      bx,
      capCenterY,
      capW * 0.92
    );
    capCore.addColorStop(0, 'rgba(255, 252, 212, 0.96)');
    capCore.addColorStop(0.24, 'rgba(255, 206, 42, 0.9)');
    capCore.addColorStop(0.55, 'rgba(255, 82, 8, 0.66)');
    capCore.addColorStop(0.85, 'rgba(145, 14, 6, 0.35)');
    capCore.addColorStop(1, 'rgba(30, 4, 2, 0)');
    ctx.fillStyle = capCore;
    ctx.fillRect(0, 0, w, h);

    // Rolling toroidal fire billows inside the mushroom head moving outward left & right
    const rollShift = (t * 0.65) % 1;
    for (const dir of [-1, 1]) {
      for (let k = 0; k < 4; k++) {
        const p = (rollShift + k / 4) % 1;
        const rx = bx + dir * capW * (0.08 + p * 0.84);
        const ry = capCenterY - capH * (0.34 - p * 0.52) + Math.sin(slowTime * 2.2 + k) * 6;
        this._drawFeatheredFirePlume(
          ctx,
          rx,
          ry,
          capW * (0.24 + p * 0.18),
          'rgba(255, 238, 140, 0.78)',
          'rgba(255, 68, 4, 0.4)',
          1 - p * 0.42
        );
        // Outer curled rim vortex (curling downwards at the periphery)
        if (p > 0.55) {
          const curlX = bx + dir * capW * (0.72 + (p - 0.55) * 0.55);
          const curlY = capCenterY + capH * (0.1 + (p - 0.55) * 0.5);
          this._drawFeatheredFirePlume(
            ctx,
            curlX,
            curlY,
            capW * 0.19,
            'rgba(255, 165, 26, 0.65)',
            'rgba(185, 22, 4, 0.38)',
            (1 - p) * 1.6
          );
        }
      }
    }

    // Rising turbulent fire column inside the stem
    const stemGlow = ctx.createLinearGradient(bx - stemBaseW * 0.5, by, bx + stemBaseW * 0.5, capCenterY);
    stemGlow.addColorStop(0, 'rgba(255, 240, 160, 0.92)');
    stemGlow.addColorStop(0.35, 'rgba(255, 138, 22, 0.78)');
    stemGlow.addColorStop(0.75, 'rgba(212, 36, 8, 0.45)');
    stemGlow.addColorStop(1, 'rgba(50, 6, 2, 0)');
    ctx.fillStyle = stemGlow;
    ctx.fillRect(0, capCenterY, w, totalH + 24);

    // Soft dark scorched underside shadow beneath the rolling mushroom head
    const underShadow = ctx.createRadialGradient(
      bx,
      neckY + capH * 0.24,
      capW * 0.06,
      bx,
      neckY + capH * 0.12,
      capW * 0.95
    );
    underShadow.addColorStop(0, 'rgba(26, 3, 2, 0.74)');
    underShadow.addColorStop(0.55, 'rgba(95, 10, 4, 0.34)');
    underShadow.addColorStop(1, 'rgba(26, 3, 2, 0)');
    ctx.fillStyle = underShadow;
    ctx.fillRect(0, capCenterY, w, h - capCenterY);

    ctx.restore(); // End silhouette clip

    // 4. Whole-Screen Slow-Motion Flames across the entire viewport
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    const flameCount = 22;
    for (let i = 0; i < flameCount; i++) {
      const xFrac = (i + 0.5) / flameCount;
      const fx = xFrac * w + Math.sin(slowTime * 2.8 + i * 1.3) * 18;
      const wavePhase = (slowTime * 0.65 + i * 0.17) % 1;
      const fyBase = h + 20 - wavePhase * h * 0.28;
      const distCenter = Math.abs(xFrac - 0.5) * 2;
      const flameH = h * (0.45 + (1 - distCenter) * 0.48 + 0.12 * Math.sin(i * 2.1 + slowTime * 3));
      const flameW = (w / flameCount) * (1.25 + 0.35 * Math.sin(i + slowTime * 2.4));

      const fGrad = ctx.createLinearGradient(fx, fyBase, fx, fyBase - flameH);
      fGrad.addColorStop(0, 'rgba(200, 22, 4, 0.48)');
      fGrad.addColorStop(0.32, 'rgba(255, 86, 8, 0.52)');
      fGrad.addColorStop(0.68, 'rgba(255, 205, 45, 0.42)');
      fGrad.addColorStop(1, 'rgba(255, 248, 175, 0)');
      ctx.fillStyle = fGrad;

      const tipX = fx + Math.sin(slowTime * 3.4 + i * 1.9) * 32;
      ctx.beginPath();
      ctx.moveTo(fx - flameW, fyBase);
      ctx.quadraticCurveTo(fx - flameW * 0.45, fyBase - flameH * 0.58, tipX, fyBase - flameH);
      ctx.quadraticCurveTo(fx + flameW * 0.45, fyBase - flameH * 0.58, fx + flameW, fyBase);
      ctx.closePath();
      ctx.fill();
    }

    // Full-screen slow-motion drifting fire embers
    for (let i = 0; i < 42; i++) {
      const phase = (slowTime * 0.42 + i * 0.13) % 1;
      const ex = ((i * 97) % w) + Math.sin(i * 2.1 + slowTime * 1.8) * 45;
      const ey = h * (1.02 - phase * 1.12);
      const er = (1 - phase) * 3.6 + 1.0;
      ctx.fillStyle = i % 3 === 0 ? '#fff4b0' : i % 3 === 1 ? '#ff9114' : '#ff2d08';
      ctx.globalAlpha = alpha * (1 - phase) * 0.78;
      ctx.beginPath();
      ctx.arc(ex, ey, er, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    ctx.restore();
  }

  _drawFeatheredFirePlume(ctx, cx, cy, r, innerColor, midColor, opacity) {
    if (r <= 1) return;
    const grad = ctx.createRadialGradient(cx, cy, r * 0.05, cx, cy, r);
    grad.addColorStop(0, innerColor);
    grad.addColorStop(0.45, midColor);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.save();
    ctx.globalAlpha *= opacity;
    ctx.fillStyle = grad;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    ctx.restore();
  }

  _renderMegaLaser(ctx, player) {
    const startX = player.x + Math.cos(player.angle) * 20;
    const startY = player.y + Math.sin(player.angle) * 20;
    const beamLen = 1200;
    const endX = startX + Math.cos(player.angle) * beamLen;
    const endY = startY + Math.sin(player.angle) * beamLen;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';

    ctx.strokeStyle = 'rgba(0, 255, 229, 0.45)';
    ctx.lineWidth = 18 + Math.sin(performance.now() * 0.04) * 4;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(endX, endY);
    ctx.stroke();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(endX, endY);
    ctx.stroke();
    ctx.restore();
  }

  _renderProjectiles(ctx, projectiles) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Lazy initialize cached tracer gradient for maximum performance
    if (!this._tracerGrad) {
      this._tracerGrad = ctx.createLinearGradient(-26, 0, 0, 0);
      this._tracerGrad.addColorStop(0, 'rgba(255, 90, 0, 0)');
      this._tracerGrad.addColorStop(0.5, 'rgba(255, 170, 20, 0.45)');
      this._tracerGrad.addColorStop(1, 'rgba(255, 230, 80, 0.95)');
    }

    for (const p of projectiles) {
      ctx.strokeStyle = p.color;
      ctx.fillStyle = p.color;
      if (p.kind === 'missile') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.fillStyle = '#ff7b29';
        ctx.beginPath();
        ctx.moveTo(10, 0);
        ctx.lineTo(-7, -4.5);
        ctx.lineTo(-4, 0);
        ctx.lineTo(-7, 4.5);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-2, -1.5, 6, 3);
        ctx.restore();
      } else if (p.isPlayer && p.kind === 'laser') {
        // High-Energy Sci-Fi Laser Bolt (Additive Halo - Zero shadowBlur lag)
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);

        // Glowing outer plasma envelope
        ctx.fillStyle = p.color === '#ff3df2' ? 'rgba(255, 61, 242, 0.35)' : 'rgba(56, 242, 255, 0.35)';
        ctx.beginPath();
        this._drawRoundedRect(ctx, -16, -4.5, 30, 9, 4.5);
        ctx.fill();

        // High-density plasma core
        ctx.fillStyle = p.color;
        ctx.beginPath();
        this._drawRoundedRect(ctx, -14, -2.8, 26, 5.6, 2.8);
        ctx.fill();

        // Incandescent inner beam core
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        this._drawRoundedRect(ctx, -11, -1.2, 22, 2.4, 1.2);
        ctx.fill();

        // Forward ionization tip
        ctx.beginPath();
        ctx.arc(12, 0, 1.8, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      } else if (p.isPlayer && p.kind === 'shotgun') {
        // High-Impact Heavy Scatter Pellet
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        // Outer fiery spread glow
        ctx.fillStyle = 'rgba(255, 120, 20, 0.4)';
        ctx.beginPath();
        ctx.arc(0, 0, 7.5, 0, Math.PI * 2);
        ctx.fill();
        // Inner dense molten slug
        ctx.fillStyle = '#ff7b00';
        ctx.beginPath();
        ctx.ellipse(0, 0, 6, 3.2, 0, 0, Math.PI * 2);
        ctx.fill();
        // White-hot core
        ctx.fillStyle = '#fff4cc';
        ctx.beginPath();
        ctx.ellipse(1, 0, 3.5, 1.6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (p.isPlayer && p.kind === 'seeker') {
        // High-Tech Micro-Seeker Dart with Ion Plasma Trail
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        // Ion exhaust flare
        ctx.fillStyle = 'rgba(168, 85, 247, 0.55)';
        ctx.beginPath();
        ctx.moveTo(-16, 0);
        ctx.lineTo(-4, -2.5);
        ctx.lineTo(-4, 2.5);
        ctx.closePath();
        ctx.fill();
        // Sleek dart hull
        ctx.fillStyle = '#c084fc';
        ctx.beginPath();
        ctx.moveTo(9, 0);
        ctx.lineTo(-5, -4);
        ctx.lineTo(-2, 0);
        ctx.lineTo(-5, 4);
        ctx.closePath();
        ctx.fill();
        // Glowing cyan guidance optic
        ctx.fillStyle = '#38f2ff';
        ctx.fillRect(1, -1.2, 4, 2.4);
        ctx.restore();
      } else if (p.isPlayer) {
        // Kinetic High-Caliber Machine Gun Bullet with Tracer Wake (Optimized for 60-120fps)
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);

        // 1. Aerodynamic Luminous Tracer Trail (Hot gas/smoke wake behind bullet)
        ctx.fillStyle = this._tracerGrad;
        ctx.beginPath();
        ctx.moveTo(-26, 0);
        ctx.lineTo(-4, -2.6);
        ctx.lineTo(-4, 2.6);
        ctx.closePath();
        ctx.fill();

        // 2. High-speed projectile additive glow halo
        ctx.fillStyle = 'rgba(255, 160, 28, 0.32)';
        ctx.beginPath();
        ctx.moveTo(-6, -4);
        ctx.lineTo(4, -4);
        ctx.quadraticCurveTo(13, -2.5, 15, 0);
        ctx.quadraticCurveTo(13, 2.5, 4, 4);
        ctx.lineTo(-6, 4);
        ctx.closePath();
        ctx.fill();

        // 3. Metallic Bullet Slug / Casing (Copper/Brass ogive head)
        ctx.fillStyle = p.color || '#ffb703';
        ctx.beginPath();
        ctx.moveTo(-4, -2.6);
        ctx.lineTo(4, -2.6);
        ctx.quadraticCurveTo(11, -1.8, 13, 0); // Pointed ogive bullet nose
        ctx.quadraticCurveTo(11, 1.8, 4, 2.6);
        ctx.lineTo(-4, 2.6);
        ctx.closePath();
        ctx.fill();

        // 4. White-hot Incandescent Core Highlight
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(-2, -0.9);
        ctx.lineTo(6, -0.9);
        ctx.quadraticCurveTo(10, -0.4, 11.5, 0);
        ctx.quadraticCurveTo(10, 0.4, 6, 0.9);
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
        // Standard Enemy Plasma Pellets (Swarmers / Splitters / Shielded)
        ctx.save();
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = 'rgba(10, 14, 26, 0.92)';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius + 1.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = p.color || '#ff385c';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius * 0.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.restore();
  }

  _renderSpawnPortals(ctx, spawnPortals) {
    if (!spawnPortals || spawnPortals.length === 0) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const p of spawnPortals) {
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

  _renderPowerUps(ctx, powerUps) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 9px "JetBrains Mono", Consolas, monospace';

    for (const pu of powerUps) {
      if (pu.life < 3 && Math.floor(pu.life * 10) % 2 === 0) continue;
      const cfg = PowerUp.CONFIG[pu.type];
      const scale = 1 + Math.sin(pu.pulse) * 0.1;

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

  _drawRadioactiveIcon(ctx, radius, color) {
    // Outer hazard ring
    ctx.fillStyle = 'rgba(255, 56, 92, 0.18)';
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 3 symmetrical trefoil radiation blades
    const innerR = radius * 0.34;
    const outerR = radius * 0.78;
    ctx.fillStyle = '#ffe638';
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
    ctx.save();
    ctx.strokeStyle = 'rgba(56, 242, 255, 0.75)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, y, 9, 0, Math.PI * 2);
    ctx.moveTo(x - 14, y);
    ctx.lineTo(x - 5, y);
    ctx.moveTo(x + 5, y);
    ctx.lineTo(x + 14, y);
    ctx.moveTo(x, y - 14);
    ctx.lineTo(x, y - 5);
    ctx.moveTo(x, y + 5);
    ctx.lineTo(x, y + 14);
    ctx.stroke();
    ctx.restore();
  }

  _renderHUD(ctx, game, fps) {
    const { player, waveManager } = game;
    ctx.save();

    // Low-HP Desperation Vignette (pulsing red warning border when HP <= 30)
    if (player && player.hp <= 30 && game.state === 'PLAYING') {
      const pulse = 0.22 + Math.sin(Date.now() * 0.009) * 0.12;
      const grad = ctx.createRadialGradient(
        this.width / 2,
        this.height / 2,
        Math.min(this.width, this.height) * 0.42,
        this.width / 2,
        this.height / 2,
        Math.hypot(this.width / 2, this.height / 2)
      );
      grad.addColorStop(0, 'rgba(239, 68, 68, 0)');
      grad.addColorStop(1, `rgba(239, 68, 68, ${pulse})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, this.width, this.height);
    }

    // Top-Left: Transparent Holographic Glass ScoreCard Panel
    // Safe-area aware offset to prevent notch / Dynamic Island clipping
    let hudTop = 10;
    let hudLeft = this.width - 95;
    if (typeof document !== 'undefined') {
      const hudEl = document.getElementById('hudControls');
      if (hudEl) {
        const rect = hudEl.getBoundingClientRect();
        if (rect && rect.top > 0) hudTop = rect.top;
        if (rect && rect.left > 0) hudLeft = rect.left;
      }
    }
    const isMobile = this.width < 640;
    const cardX = isMobile ? 10 : 14;
    const cardY = Math.max(isMobile ? 10 : 14, Math.floor(hudTop));
    const cardW = isMobile ? Math.min(210, Math.max(140, hudLeft - cardX - 12)) : 250;
    const cardH = isMobile ? 64 : 70;

    // 1. Transparent Glass ScoreCard Base
    ctx.fillStyle = 'rgba(8, 14, 32, 0.48)';
    ctx.strokeStyle = 'rgba(56, 242, 255, 0.32)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    this._drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 8);
    ctx.fill();
    ctx.stroke();

    // 2. Score Readout
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = isMobile
      ? '800 17px "JetBrains Mono", Consolas, monospace'
      : '800 21px "JetBrains Mono", Consolas, monospace';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(game.score.toLocaleString(), cardX + 8, cardY + (isMobile ? 6 : 7));

    // 3. Mini Threat / Wave Tag inside the ScoreCard
    ctx.textAlign = 'right';
    ctx.font = '700 10.5px "JetBrains Mono", Consolas, monospace';
    ctx.fillStyle = waveManager.isBossWave ? '#ff385c' : '#38f2ff';
    ctx.fillText(`W${waveManager.wave}`, cardX + cardW - 8, cardY + (isMobile ? 9 : 11));

    // 4. Shield / Health Bar inside ScoreCard
    const hpX = cardX + 8;
    const hpY = cardY + (isMobile ? 29 : 34);
    const hpW = cardW - 16;
    const hpH = isMobile ? 6.5 : 7.5;
    const hpRatio = Math.max(0, Math.min(1, player.hp / player.maxHp));

    ctx.fillStyle = 'rgba(15, 25, 48, 0.85)';
    ctx.fillRect(hpX, hpY, hpW, hpH);
    ctx.fillStyle =
      hpRatio > 0.45 ? '#42ff9e' : hpRatio > 0.22 ? '#ffb838' : '#ff385c';
    ctx.fillRect(hpX, hpY, hpW * hpRatio, hpH);
    ctx.strokeStyle = (player.storedHp > 0) ? '#42ff9e' : 'rgba(56, 242, 255, 0.4)';
    ctx.lineWidth = (player.storedHp > 0) ? 1.4 : 1;
    ctx.strokeRect(hpX, hpY, hpW, hpH);

    // 5. Shield, Power & Upgrade Indicators in ScoreCard footer
    ctx.textAlign = 'left';
    ctx.font = '700 9px "JetBrains Mono", Consolas, monospace';
    ctx.fillStyle = (player.storedHp > 0) ? '#42ff9e' : '#9bb8d8';
    const storedTxt = (player.storedHp > 0) ? ` [+${Math.ceil(player.storedHp)} HOLD]` : '';
    ctx.fillText(`SHD ${Math.ceil(player.hp)}%${storedTxt}`, hpX, hpY + (isMobile ? 10 : 12));

    ctx.fillStyle = '#ffe638';
    ctx.fillText(
      `PWR ${Math.round(player.powerMultiplier * 100)}%`,
      hpX + Math.floor(hpW * (player.storedHp > 0 ? 0.60 : 0.46)),
      hpY + (isMobile ? 10 : 12)
    );

    const totalUpgrades = player.spreadTier + player.overdriveTier;
    if (totalUpgrades > 0 && !player.storedHp && cardW >= 175) {
      ctx.textAlign = 'right';
      ctx.fillStyle = '#ff3df2';
      ctx.fillText(
        `UPG L${totalUpgrades + 1}`,
        hpX + hpW,
        hpY + (isMobile ? 10 : 12)
      );
    }

    // Active Bonus Timers (2X Bullets, Homing Missiles, Mega Laser)
    let bonusY = cardY + cardH + 8;
    const isWarning = Math.floor(performance.now() * 0.008) % 2 === 0;

    // Stored Atomic Bomb Badge
    if (player.nukeCount > 0) {
      const nukePulse = (Math.sin(performance.now() * 0.009) + 1) * 0.5;
      ctx.font = '800 10.5px "JetBrains Mono", Consolas, monospace';
      ctx.fillStyle = nukePulse > 0.4 ? '#ff385c' : '#ffe638';
      ctx.fillText(`⚛ ATOM x${player.nukeCount}`, hpX, bonusY);
      bonusY += 16;
    }

    // Active Roguelite In-Run Perks Readout
    if (player.perks && player.perks.length > 0) {
      ctx.font = '700 9.5px "JetBrains Mono", Consolas, monospace';
      ctx.fillStyle = '#38f2ff';
      const perkLabels = {
        split_shot: '⑂ SPLIT',
        dash_emp: '⚡ EMP',
        shield_leech: '🛡 LEECH',
        nano_repair: '✚ REPAIR',
        overcharge: '🔥 OVERCHARGE',
        piercing_core: '➔ PIERCE',
        crit_matrix: '✦ CRIT',
      };
      const text = player.perks.map((p) => perkLabels[p] || p.toUpperCase()).join(' • ');
      ctx.fillText(`PERKS: ${text}`, hpX, bonusY);
      bonusY += 15;
    }

    const miniBarW = Math.min(100, hpW);
    if (player.doubleFireTimer > 0) {
      const warn = player.doubleFireTimer < 1.5;
      ctx.font = '800 10px "JetBrains Mono", Consolas, monospace';
      ctx.fillStyle = warn && isWarning ? '#ff385c' : '#ffe638';
      ctx.fillText(`2X BULLETS ${player.doubleFireTimer.toFixed(1)}s`, hpX, bonusY);
      const ratio = Math.max(0, player.doubleFireTimer / 5.0);
      ctx.fillStyle = 'rgba(255, 230, 56, 0.2)';
      ctx.fillRect(hpX, bonusY + 13, miniBarW, 3);
      ctx.fillStyle = warn && isWarning ? '#ff385c' : '#ffe638';
      ctx.fillRect(hpX, bonusY + 13, miniBarW * ratio, 3);
      bonusY += 19;
    } else if (!player.missileTimer && !player.laserTimer) {
      ctx.font = '700 8.5px "JetBrains Mono", Consolas, monospace';
      ctx.fillStyle = 'rgba(255, 230, 56, 0.72)';
      ctx.fillText(`2X BONUS IN ${Math.max(0, game.doubleBonusTimer).toFixed(1)}s`, hpX, bonusY);
      bonusY += 14;
    }

    if (player.missileTimer > 0) {
      const warn = player.missileTimer < 1.5;
      ctx.font = '800 10px "JetBrains Mono", Consolas, monospace';
      ctx.fillStyle = warn && isWarning ? '#ff385c' : '#ff7b29';
      ctx.fillText(`MISSILES ${player.missileTimer.toFixed(1)}s`, hpX, bonusY);
      const ratio = Math.max(0, player.missileTimer / 8.0);
      ctx.fillStyle = 'rgba(255, 123, 41, 0.2)';
      ctx.fillRect(hpX, bonusY + 13, miniBarW, 3);
      ctx.fillStyle = warn && isWarning ? '#ff385c' : '#ff7b29';
      ctx.fillRect(hpX, bonusY + 13, miniBarW * ratio, 3);
      bonusY += 19;
    }

    if (player.laserTimer > 0) {
      const warn = player.laserTimer < 1.5;
      ctx.font = '800 10px "JetBrains Mono", Consolas, monospace';
      ctx.fillStyle = warn && isWarning ? '#ff385c' : '#00ffe5';
      ctx.fillText(`MEGA LASER ${player.laserTimer.toFixed(1)}s`, hpX, bonusY);
      const ratio = Math.max(0, player.laserTimer / 6.0);
      ctx.fillStyle = 'rgba(0, 255, 229, 0.2)';
      ctx.fillRect(hpX, bonusY + 13, miniBarW, 3);
      ctx.fillStyle = warn && isWarning ? '#ff385c' : '#00ffe5';
      ctx.fillRect(hpX, bonusY + 13, miniBarW * ratio, 3);
      bonusY += 19;
    }

    // Combo Multiplier Meter
    if (game.combo > 1) {
      ctx.font = '800 13px "JetBrains Mono", Consolas, monospace';
      ctx.fillStyle = game.combo >= 8 ? '#ff3df2' : '#ffb838';
      ctx.fillText(`COMBO x${game.combo}`, hpX, bonusY);
      const decayRatio = Math.max(0, game.comboTimer / game.comboMaxTime);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
      ctx.fillRect(hpX, bonusY + 14, Math.min(90, hpW), 3);
      ctx.fillStyle = game.combo >= 8 ? '#ff3df2' : '#ffb838';
      ctx.fillRect(hpX, bonusY + 14, Math.min(90, hpW) * decayRatio, 3);
    }

    // Top-Center: Wave Indicator & Dynamic Threat Readout (Safe Area aware)
    ctx.textAlign = 'center';
    ctx.font = '800 13px "JetBrains Mono", Consolas, monospace';
    const bossTitle = game.boss ? game.boss.name : 'DREADNOUGHT';
    const waveHeader = waveManager.isBossWave
      ? `WAVE ${waveManager.wave} — ${bossTitle}`
      : `WAVE ${waveManager.wave} [${waveManager.getWaveShortLabel()}]`;
    ctx.fillStyle = waveManager.isBossWave ? '#ff385c' : '#38f2ff';
    ctx.fillText(waveHeader, this.width / 2, isMobile ? 36 : 18);

    // Sector Anomaly Alert Subtitle
    if (waveManager.anomaly && (waveManager.anomalyAlertTimer > 0 || waveManager.bannerTimer > 0)) {
      ctx.font = '700 9.5px "JetBrains Mono", Consolas, monospace';
      ctx.fillStyle = waveManager.anomaly.color || '#38f2ff';
      ctx.fillText(`⚡ ${waveManager.anomaly.name}: ${waveManager.anomaly.desc}`, this.width / 2, (isMobile ? 36 : 18) + 15);
    }

    if (game.boss) {
      const bw = Math.min(360, this.width * 0.45);
      const bx = (this.width - bw) / 2;
      const by = isMobile ? 54 : 38;
      const ratio = Math.max(0, game.boss.hp / game.boss.maxHp);
      ctx.fillStyle = 'rgba(25, 10, 24, 0.85)';
      ctx.fillRect(bx, by, bw, 10);
      ctx.fillStyle = game.boss.phase === 2 ? '#ff385c' : '#ff3df2';
      ctx.fillRect(bx, by, bw * ratio, 10);
      ctx.strokeStyle = 'rgba(255, 61, 242, 0.6)';
      ctx.strokeRect(bx, by, bw, 10);

      // Slow-motion arrival focus-fire countdown indicator
      if (game.bossArrivalTimer > 0) {
        ctx.font = '700 10px "JetBrains Mono", Consolas, monospace';
        ctx.fillStyle = '#ffd700';
        ctx.fillText(
          `⏱ SLOW-MO FOCUS FIRE: ${game.bossArrivalTimer.toFixed(1)}s`,
          this.width / 2,
          by + 24
        );
      }
    }

    // Wave Alert Banner
    if (waveManager.bannerTimer > 0) {
      const alpha = Math.min(1, waveManager.bannerTimer * 1.5);
      const bannerSize = Math.min(26, Math.max(16, Math.floor(this.width * 0.042)));
      ctx.globalAlpha = alpha;
      ctx.font = `900 ${bannerSize}px "JetBrains Mono", Consolas, monospace`;
      ctx.fillStyle = waveManager.isBossWave ? '#ff385c' : '#38f2ff';
      ctx.fillText(
        `WAVE ${waveManager.wave}`,
        this.width / 2,
        this.height * 0.31
      );
      ctx.font = `700 ${Math.max(11, bannerSize * 0.56)}px "JetBrains Mono", Consolas, monospace`;
      ctx.fillStyle = waveManager.isBossWave ? '#ff9f1c' : '#42ff9e';
      ctx.fillText(
        waveManager.getWaveSubtitle(),
        this.width / 2,
        this.height * 0.31 + 25
      );
      ctx.globalAlpha = 1;
    }

    // Mid-Wave Sudden Pressure Spike Alert Banner
    if (waveManager.pressureSpikeAlert > 0) {
      const spikeAlpha = Math.min(1, waveManager.pressureSpikeAlert * 1.5);
      ctx.save();
      ctx.globalAlpha = spikeAlpha;
      ctx.textAlign = 'center';
      const spikeSize = Math.min(22, Math.max(13, Math.floor(this.width * 0.036)));
      ctx.font = `900 ${spikeSize}px "JetBrains Mono", Consolas, monospace`;
      ctx.fillStyle = '#ef4444';
      ctx.fillText(
        '⚠ PRESSURE SPIKE // AMBUSH DETECTED ⚠',
        this.width / 2,
        this.height * 0.24
      );
      ctx.restore();
    }

    // Sleek Non-Blocking Wave Cleared Center-Arena Banner
    if (waveManager.waveClearedData) {
      ctx.save();
      const d = waveManager.waveClearedData;
      const bannerW = Math.min(this.width - 32, 420);
      const bannerH = 44;
      const bx = (this.width - bannerW) / 2;
      const by = Math.floor(this.height * 0.36);

      ctx.fillStyle = 'rgba(8, 20, 38, 0.94)';
      ctx.strokeStyle = '#42ff9e';
      ctx.lineWidth = 1.6;
      this._drawRoundedRect(ctx, bx, by, bannerW, bannerH, 8);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 13px "JetBrains Mono", Consolas, monospace';
      ctx.fillStyle = '#42ff9e';
      const isHpFull = player.hp >= player.maxHp;
      const bonusText = isHpFull ? `+${d.healBonus} RESERVE LIFE` : `+${d.healBonus} HP REPAIR`;
      ctx.fillText(`WAVE ${d.wave} CLEARED  //  ${bonusText}`, this.width / 2, by + 15);

      ctx.font = '700 10.5px "JetBrains Mono", Consolas, monospace';
      ctx.fillStyle = '#ffb838';
      ctx.fillText(`NEXT: ${d.nextSubtitle}`, this.width / 2, by + 31);

      // Compact Countdown timer line
      const prog = Math.max(0, d.timer / d.maxTimer);
      ctx.fillStyle = '#42ff9e';
      ctx.fillRect(bx + 12, by + bannerH - 2.5, (bannerW - 24) * prog, 2.5);
      ctx.restore();
    }

    // Contextual Interactive Tutorial Pill on Wave 1
    if (!game.tutorialCompleted && game.activeTutorialHint) {
      ctx.save();
      const tutW = Math.min(this.width - 36, 480);
      const tutX = (this.width - tutW) / 2;
      const tutY = this.height * 0.74;
      ctx.fillStyle = 'rgba(8, 16, 36, 0.92)';
      ctx.strokeStyle = '#38f2ff';
      ctx.lineWidth = 1.6;
      this._drawRoundedRect(ctx, tutX, tutY, tutW, 34, 8);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '700 11px "JetBrains Mono", Consolas, monospace';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(`💡 ${game.activeTutorialHint}`, this.width / 2, tutY + 17);
      ctx.restore();
    }

    // Transient Desktop Controls Legend Pill (appears on launch / wave 1 for keyboard users)
    if (game.desktopControlsTimer > 0 && !isMobile) {
      ctx.save();
      const alpha = Math.min(1, game.desktopControlsTimer * 0.8);
      ctx.globalAlpha = alpha;
      const legW = Math.min(this.width - 32, 570);
      const legX = (this.width - legW) / 2;
      const legY = this.height - 48;
      ctx.fillStyle = 'rgba(10, 18, 38, 0.88)';
      ctx.strokeStyle = 'rgba(56, 242, 255, 0.45)';
      ctx.lineWidth = 1.2;
      this._drawRoundedRect(ctx, legX, legY, legW, 28, 6);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '700 11px "JetBrains Mono", Consolas, monospace';
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText(
        '[WASD / ARROWS] Move   •   [SHIFT / R-CLICK] Dash   •   [SPACE] Atom   •   [Q] Switch Gun',
        this.width / 2,
        legY + 14
      );
      ctx.restore();
    }

    // PC Weapon & Ability Keycap Feedback Badges ([Q], [SHIFT], [SPACE])
    if (!isMobile && game.state === 'PLAYING') {
      const badgeY = this.height - 24;
      const isLaser = player.weaponMode === 'laser' || player.laserTimer > 0;
      const gunText = isLaser ? 'GUN: LASER' : 'GUN: BULLET';
      const gunCol = isLaser ? '#ff3df2' : '#38f2ff';
      this._drawKeyBadge(ctx, 105, badgeY, 'Q', gunText, gunCol, 1);

      const dashReady = player.dashCooldown <= 0;
      const dashRatio = player.dashReadyRatio;
      const dashText = dashReady ? 'DASH READY' : `DASH ${player.dashCooldown.toFixed(1)}s`;
      const dashCol = dashReady ? '#42ff9e' : '#94a3b8';
      this._drawKeyBadge(ctx, 245, badgeY, 'SHIFT', dashText, dashCol, dashRatio);

      const atomCount = player.nukeCount || 0;
      const atomText = atomCount > 0 ? `ATOM x${atomCount}` : 'ATOM: 0';
      const atomCol = atomCount > 0 ? '#ffd700' : '#64748b';
      this._drawKeyBadge(ctx, 395, badgeY, 'SPACE', atomText, atomCol, atomCount > 0 ? 1 : 0);
    }

    // Bottom-Left subtle FPS readout
    ctx.textAlign = 'left';
    ctx.font = '600 11px "JetBrains Mono", Consolas, monospace';
    ctx.fillStyle = 'rgba(126, 150, 184, 0.6)';
    ctx.fillText(`${fps} FPS`, 14, this.height - 24);

    ctx.restore();
  }

  _renderTitleOverlay(ctx, game) {
    const cx = this.width / 2;
    const cy = this.height / 2;
    const isNarrow = this.width < 560;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Dimmed backing panel
    const panelW = Math.min(540, this.width - 24);
    const panelH = Math.min(440, this.height - 32);
    this._drawGlassPanel(ctx, cx - panelW / 2, cy - panelH / 2, panelW, panelH);

    // Title
    const titleSize = Math.min(44, Math.max(26, Math.floor(panelW * 0.095)));
    ctx.font = `900 ${titleSize}px "JetBrains Mono", Consolas, monospace`;
    ctx.fillStyle = '#38f2ff';
    ctx.fillText('AETHER DRIFT', cx, cy - panelH / 2 + 54);

    ctx.font = `600 ${isNarrow ? 9.5 : 12}px "JetBrains Mono", Consolas, monospace`;
    ctx.fillStyle = '#9bb8d8';
    ctx.fillText(
      isNarrow
        ? 'TOUCH & DRAG TO FLY  •  AUTO-FIRE BULLETS  •  SPACE / ⚛: ATOM'
        : 'WASD / TOUCH: FLY  •  AUTO-FIRE BULLETS  •  SPACE: ATOM  •  Q: WEAPON',
      cx,
      cy - panelH / 2 + 92
    );
    ctx.fillText(
      isNarrow
        ? 'DOUBLE-TAP: DASH  •  Q: WEAPON  •  P: PAUSE'
        : 'DOUBLE-TAP / SHIFT: DASH   •   P / ESC: PAUSE   •   M: MUTE',
      cx,
      cy - panelH / 2 + 110
    );

    // Start Mission Button
    const btnW = Math.min(220, panelW - 48);
    const btnH = 44;
    this._drawButton(
      ctx,
      'start',
      cx - btnW / 2,
      cy - 54,
      btnW,
      btnH,
      'LAUNCH MISSION',
      '#38f2ff'
    );

    ctx.font = '600 11px "JetBrains Mono", Consolas, monospace';
    ctx.fillStyle = '#7e96b8';
    ctx.fillText(
      isNarrow ? 'TAP LAUNCH TO START' : 'OR PRESS ENTER / SPACE TO START',
      cx,
      cy + 4
    );

    // Top-5 High Scores
    this._renderLeaderboard(ctx, cx, cy + 34, game.highScores);

    ctx.restore();
  }

  _renderPausedOverlay(ctx, game) {
    const cx = this.width / 2;
    const cy = this.height / 2;
    ctx.save();
    ctx.fillStyle = 'rgba(5, 6, 15, 0.76)';
    ctx.fillRect(0, 0, this.width, this.height);

    const isNarrow = this.width < 600;
    const isShort = this.height < 580;
    const panelW = Math.min(500, this.width - 20);
    const panelH = Math.min(this.height - 20, isNarrow ? (isShort ? 540 : 640) : (isShort ? 470 : 560));
    const topY = cy - panelH / 2;
    this._drawGlassPanel(ctx, cx - panelW / 2, topY, panelW, panelH);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 24px "JetBrains Mono", Consolas, monospace';
    ctx.fillStyle = '#38f2ff';
    ctx.fillText('TACTICAL PAUSE', cx, topY + (isShort ? 18 : 26));

    let curY = topY + (isShort ? 40 : 52);
    ctx.font = '700 11px "JetBrains Mono", Consolas, monospace';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(
      `SCORE: ${game.score.toLocaleString()}  •  WAVE: ${game.waveManager.wave}  •  KILLS: ${game.enemiesKilledThisRun || 0}`,
      cx,
      curY
    );

    // Career Stats & Pilot Rank Readout
    curY += isShort ? 15 : 18;
    const career = Storage.getCareerStats?.() || { totalRuns: 0, totalKills: 0, highestWave: 1 };
    const rank = Storage.getPilotRank?.() || { rank: 1, name: 'CADET', badge: '⭐', currentXp: 0 };
    const daily = Storage.getDailyChallenge?.();

    ctx.fillStyle = '#42ff9e';
    ctx.font = '700 10px "JetBrains Mono", Consolas, monospace';
    ctx.fillText(
      `PILOT: ${rank.badge} ${rank.name} (${rank.currentXp.toLocaleString()} XP)  •  BEST W${career.highestWave || 1}  •  ${career.totalKills || 0} KILLS`,
      cx,
      curY
    );

    if (daily) {
      curY += 12;
      ctx.fillStyle = '#facc15';
      ctx.font = '700 9px "JetBrains Mono", Consolas, monospace';
      ctx.fillText(`DAILY OPERATION: ${daily.name} — ${daily.desc}`, cx, curY);
    }

    // Ship Skin Selector Header
    curY += isShort ? 14 : 18;
    ctx.font = '800 10px "JetBrains Mono", Consolas, monospace';
    ctx.fillStyle = '#ffd700';
    ctx.fillText('SELECT SHIP CHASSIS / SKIN:', cx, curY);

    curY += 14;
    const skins = [
      { id: 'skin_cyan', name: 'CYAN', color: '#38f2ff', key: 'cyan' },
      { id: 'skin_gold', name: 'GOLD', color: '#ffd700', key: 'gold' },
      { id: 'skin_crimson', name: 'CRIMSON', color: '#ff385c', key: 'crimson' },
      { id: 'skin_void', name: 'VOID', color: '#a855f7', key: 'void' },
    ];
    const unlockedList = Storage.getUnlockedSkins?.() || [];

    if (isNarrow) {
      // 2x2 Responsive Grid on portrait / narrow screens
      const skinBtnW = Math.floor((panelW - 44) / 2);
      const skinStartX = cx - (panelW - 44) / 2;
      for (let i = 0; i < skins.length; i++) {
        const s = skins[i];
        const unl = unlockedList.find((u) => u.id === s.key);
        const isUnlocked = unl ? unl.unlocked : true;
        const col = i % 2;
        const row = Math.floor(i / 2);
        const bx = skinStartX + col * (skinBtnW + 4);
        const by = curY + row * 28;
        const isEquipped = game.player.skin === s.key;
        const label = isEquipped ? `✓ ${s.name}` : isUnlocked ? s.name : `🔒 ${s.name}`;
        this._drawButton(ctx, s.id, bx, by, skinBtnW, 24, label, isUnlocked ? s.color : '#64748b');
      }
      curY += 56;
    } else {
      // 4-column row on standard/desktop viewport
      const skinBtnW = Math.floor((panelW - 44) / 4);
      const skinStartX = cx - (panelW - 44) / 2;
      for (let i = 0; i < skins.length; i++) {
        const s = skins[i];
        const unl = unlockedList.find((u) => u.id === s.key);
        const isUnlocked = unl ? unl.unlocked : true;
        const bx = skinStartX + i * skinBtnW + 2;
        const bw = skinBtnW - 4;
        const isEquipped = game.player.skin === s.key;
        const label = isEquipped ? `✓ ${s.name}` : isUnlocked ? s.name : `🔒 ${s.name}`;
        this._drawButton(ctx, s.id, bx, curY, bw, 26, label, isUnlocked ? s.color : '#64748b');
      }
      curY += 26;
    }

    // 16px bottom margin under chassis buttons before passive text
    curY += 16;
    ctx.textAlign = 'center';
    ctx.font = '700 9px "JetBrains Mono", Consolas, monospace';
    const passives = {
      cyan: 'PASSIVE: BALANCED INTERCEPTOR // STANDARD AGILITY',
      gold: 'PASSIVE: HIGH-ROLLER // +15% SCORE MULTIPLIER & EXTENDED MAGNET REACH',
      crimson: 'PASSIVE: TITAN ARMOR // +15 MAX SHIELD & 10% KINETIC RESISTANCE',
      void: 'PASSIVE: PHANTOM JETS // +20% DASH SPEED & 15% FASTER DASH RECHARGE',
    };
    const equippedChassis = game.player.skin || 'cyan';
    ctx.fillStyle = skins.find((s) => s.key === equippedChassis)?.color || '#38f2ff';
    ctx.fillText(passives[equippedChassis] || passives.cyan, cx, curY);

    // Tactical Settings Section
    curY += isShort ? 24 : 30;
    ctx.font = '800 10.5px "JetBrains Mono", Consolas, monospace';
    ctx.fillStyle = '#38f2ff';
    ctx.fillText('TACTICAL SETTINGS:', cx, curY);

    curY += 14;
    const tiltText = game.input.tiltEnabled ? 'TILT: ON' : 'TILT: OFF';
    const sensText = `SENS: ${game.input.tiltSensitivity.toFixed(1)}x`;
    const curHand = Storage.getHandedness?.() || 'normal';
    const handText = curHand === 'mirrored' ? 'HAND: LEFT' : 'HAND: RIGHT';
    const curVfx = Storage.getVfxTier?.() || 'MED';
    const perfText = `VFX: ${curVfx}`;
    const sfxText = game.sound.muted ? 'SFX: MUTED' : 'SFX: ON';
    const aimMode = game.input.aimMode === 'classic' ? 'CLASSIC' : '360°';
    const aimText = `AIM: ${aimMode} [C]`;
    const shakeVal = Math.round((Storage.getScreenShake?.() ?? 1.0) * 100);
    const shakeText = `SHAKE: ${shakeVal}%`;
    const gunText = `GUN: ${game.player.weaponModeLabel || 'KINETIC VULCAN'} [Q/E]`;

    if (isNarrow) {
      // 1-column stack below 600px viewport width
      const setW = panelW - 44;
      const setX = cx - setW / 2;
      const setH = 22;
      const gap = 4;

      this._drawButton(ctx, 'toggle_tilt', setX, curY, setW, setH, tiltText, game.input.tiltEnabled ? '#42ff9e' : '#94a3b8');
      curY += setH + gap;
      this._drawButton(ctx, 'cycle_sens', setX, curY, setW, setH, sensText, '#ffe638');
      curY += setH + gap;
      this._drawButton(ctx, 'recalibrate_tilt', setX, curY, setW, setH, 'RECALIBRATE TILT', '#38f2ff');
      curY += setH + gap;
      this._drawButton(ctx, 'toggle_hand', setX, curY, setW, setH, handText, curHand === 'mirrored' ? '#ff3df2' : '#38f2ff');
      curY += setH + gap;
      this._drawButton(ctx, 'toggle_perf', setX, curY, setW, setH, perfText, curVfx === 'ULTRA' ? '#42ff9e' : curVfx === 'MED' ? '#ffe638' : '#ff9f1c');
      curY += setH + gap;
      this._drawButton(ctx, 'toggle_sfx', setX, curY, setW, setH, sfxText, game.sound.muted ? '#ff385c' : '#42ff9e');
      curY += setH + gap;
      this._drawButton(ctx, 'toggle_aim_mode', setX, curY, setW, setH, aimText, game.input.aimMode === 'classic' ? '#ff3df2' : '#38f2ff');
      curY += setH + gap;
      this._drawButton(ctx, 'cycle_shake', setX, curY, setW, setH, shakeText, shakeVal > 0 ? '#42ff9e' : '#ff385c');
      curY += setH + gap;
      this._drawButton(ctx, 'toggle_gun', setX, curY, setW, setH, gunText, '#ffd700');
      curY += setH + gap;
    } else {
      // 2-column grid on standard viewport
      const setW = Math.floor((panelW - 44) / 2);
      const setLeftX = cx - (panelW - 44) / 2;
      const setRightX = cx + 4;
      const setH = 26;

      // Row 1: Tilt / Sens
      this._drawButton(ctx, 'toggle_tilt', setLeftX, curY, setW, setH, tiltText, game.input.tiltEnabled ? '#42ff9e' : '#94a3b8');
      this._drawButton(ctx, 'cycle_sens', setRightX, curY, setW, setH, sensText, '#ffe638');

      // Row 2: Recalibrate / Hand
      curY += setH + 6;
      this._drawButton(ctx, 'recalibrate_tilt', setLeftX, curY, setW, setH, 'RECALIBRATE TILT', '#38f2ff');
      this._drawButton(ctx, 'toggle_hand', setRightX, curY, setW, setH, handText, curHand === 'mirrored' ? '#ff3df2' : '#38f2ff');

      // Row 3: VFX / SFX
      curY += setH + 6;
      this._drawButton(ctx, 'toggle_perf', setLeftX, curY, setW, setH, perfText, curVfx === 'ULTRA' ? '#42ff9e' : curVfx === 'MED' ? '#ffe638' : '#ff9f1c');
      this._drawButton(ctx, 'toggle_sfx', setRightX, curY, setW, setH, sfxText, game.sound.muted ? '#ff385c' : '#42ff9e');

      // Row 4: Aim Mode / Screen Shake
      curY += setH + 6;
      this._drawButton(ctx, 'toggle_aim_mode', setLeftX, curY, setW, setH, aimText, game.input.aimMode === 'classic' ? '#ff3df2' : '#38f2ff');
      this._drawButton(ctx, 'cycle_shake', setRightX, curY, setW, setH, shakeText, shakeVal > 0 ? '#42ff9e' : '#ff385c');

      // Row 5: Gun Mode
      curY += setH + 6;
      this._drawButton(ctx, 'toggle_gun', setLeftX, curY, setW * 2 + 8, setH, gunText, '#ffd700');
      curY += setH;
    }

    // Action buttons
    curY += isShort ? 12 : 16;
    const btnW = Math.min(230, panelW - 40);
    this._drawButton(ctx, 'resume', cx - btnW / 2, curY, btnW, 32, 'RESUME (P)', '#38f2ff');
    curY += 38;
    this._drawButton(ctx, 'restart', cx - btnW / 2, curY, btnW, 30, 'RESTART MISSION', '#ff3df2');

    ctx.restore();
  }

  _renderGameOverOverlay(ctx, game) {
    const cx = this.width / 2;
    const cy = this.height / 2;
    ctx.save();
    ctx.fillStyle = 'rgba(5, 6, 15, 0.78)';
    ctx.fillRect(0, 0, this.width, this.height);

    const isNarrow = this.width < 440;
    const isShort = this.height < 520;
    const panelW = Math.min(460, this.width - 24);
    const panelH = Math.min(isShort ? 330 : 460, this.height - 24);
    const topY = cy - panelH / 2;

    this._drawGlassPanel(ctx, cx - panelW / 2, topY, panelW, panelH);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // 1. SIGNAL LOST Header (Responsive font sizing)
    const titleSize = isNarrow ? 22 : 30;
    ctx.font = `900 ${titleSize}px "JetBrains Mono", Consolas, monospace`;
    ctx.fillStyle = '#ff385c';
    ctx.fillText('SIGNAL LOST', cx, topY + (isShort ? 24 : 34));

    // 2. Terminated by summary
    let curY = topY + (isShort ? 46 : 60);
    ctx.font = '800 11.5px "JetBrains Mono", Consolas, monospace';
    ctx.fillStyle = '#ff6b81';
    ctx.fillText(`TERMINATED BY: ${game.terminatedBy || 'HOSTILE COMBAT'}`, cx, curY);

    // 3. Score Readout
    curY += isShort ? 20 : 26;
    if (panelW < 360) {
      ctx.font = '800 16px "JetBrains Mono", Consolas, monospace';
      ctx.fillStyle = '#38f2ff';
      ctx.fillText(`SCORE: ${game.score.toLocaleString()}`, cx, curY);
      curY += 18;
      ctx.font = '700 11px "JetBrains Mono", Consolas, monospace';
      ctx.fillStyle = '#d8ebff';
      ctx.fillText(`WAVE ${game.waveManager.wave}   •   MAX x${game.maxCombo}`, cx, curY);
      curY += 20;
    } else {
      ctx.font = '700 13.5px "JetBrains Mono", Consolas, monospace';
      ctx.fillStyle = '#e8f7ff';
      ctx.fillText(
        `SCORE: ${game.score.toLocaleString()}   •   WAVE ${game.waveManager.wave}   •   MAX x${game.maxCombo}`,
        cx,
        curY
      );
      curY += isShort ? 22 : 28;
    }

    // 4. Interactive Buttons or Record Input
    if (game.enteringInitials) {
      ctx.font = '700 11.5px "JetBrains Mono", Consolas, monospace';
      ctx.fillStyle = '#42ff9e';
      ctx.fillText('NEW TOP-5 RECORD! TAP SAVE RECORD:', cx, curY);
      curY += 22;

      ctx.font = '800 24px "JetBrains Mono", Consolas, monospace';
      ctx.fillStyle = '#ffffff';
      const display = (game.playerInitials || 'ACE').padEnd(3, '_').split('').join(' ');
      ctx.fillText(display, cx, curY);
      curY += 26;

      const saveW = Math.min(190, panelW - 40);
      const saveH = isShort ? 32 : 36;
      this._drawButton(
        ctx,
        'saveScore',
        cx - saveW / 2,
        curY,
        saveW,
        saveH,
        'SAVE RECORD',
        '#42ff9e'
      );
      curY += saveH + (isShort ? 12 : 18);
    } else {
      const btnW = Math.min(230, panelW - 40);
      const btnH = isShort ? 32 : 36;

      // Copy Intel / Share Score button
      this._drawButton(
        ctx,
        'shareIntel',
        cx - btnW / 2,
        curY,
        btnW,
        btnH,
        '📋 COPY INTEL / SHARE SCORE',
        '#42ff9e'
      );
      curY += btnH + (isShort ? 8 : 10);

      this._drawButton(
        ctx,
        'retry',
        cx - btnW / 2,
        curY,
        btnW,
        btnH,
        'PLAY AGAIN (ENTER)',
        '#38f2ff'
      );
      curY += btnH + (isShort ? 8 : 10);

      const titleH = isShort ? 26 : 30;
      this._drawButton(
        ctx,
        'title',
        cx - btnW / 2,
        curY,
        btnW,
        titleH,
        'TITLE SCREEN',
        '#9bb8d8'
      );
      curY += titleH + (isShort ? 10 : 16);
    }

    // 4. Responsive Leaderboard: compute how many rows fit in remaining height
    const remainingH = topY + panelH - curY;
    if (remainingH >= 56) {
      const maxRows = remainingH >= 140 ? 5 : remainingH >= 95 ? 3 : 2;
      this._renderLeaderboard(ctx, cx, curY, game.highScores, maxRows);
    }

    // 5. Mobile tap hint
    ctx.font = '600 10px "JetBrains Mono", Consolas, monospace';
    ctx.fillStyle = '#7e96b8';
    ctx.fillText('TAP ANYWHERE TO PLAY AGAIN', cx, topY + panelH - 10);

    ctx.restore();
  }

  _renderLeaderboard(ctx, cx, startY, scores, maxRows = 5) {
    ctx.textAlign = 'center';
    ctx.font = '800 12px "JetBrains Mono", Consolas, monospace';
    ctx.fillStyle = '#ffb838';
    ctx.fillText('TOP PILOTS', cx, startY + 6);

    const isCompact = maxRows < 5;
    const rowH = isCompact ? 18 : 22;
    ctx.font = isCompact
      ? '600 11px "JetBrains Mono", Consolas, monospace'
      : '600 12px "JetBrains Mono", Consolas, monospace';

    for (let i = 0; i < maxRows; i++) {
      const entry = scores[i];
      if (!entry) continue;
      const y = startY + 24 + i * rowH;
      ctx.fillStyle = i === 0 ? '#38f2ff' : '#d8ebff';
      const line = `${i + 1}. ${entry.initials.padEnd(3, ' ')}   ${String(entry.score).padStart(7, ' ')}   W${entry.wave}`;
      ctx.fillText(line, cx, y);
    }
  }

  _drawRoundedRect(ctx, x, y, w, h, r = 0) {
    if (typeof ctx.roundRect === 'function') {
      try {
        ctx.roundRect(x, y, w, h, r);
        return;
      } catch (_) {}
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

  _drawGlassPanel(ctx, x, y, w, h) {
    ctx.fillStyle = 'rgba(8, 12, 28, 0.82)';
    ctx.strokeStyle = 'rgba(56, 242, 255, 0.42)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    this._drawRoundedRect(ctx, x, y, w, h, 12);
    ctx.fill();
    ctx.stroke();
  }

  _drawButton(ctx, id, x, y, w, h, label, color) {
    this.buttons.push({ id, x, y, w, h });
    ctx.fillStyle = 'rgba(14, 24, 50, 0.9)';
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    this._drawRoundedRect(ctx, x, y, w, h, 7);
    ctx.fill();
    ctx.stroke();

    ctx.font = '800 13px "JetBrains Mono", Consolas, monospace';
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + w / 2, y + h / 2 + 1);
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

    ctx.font = '800 9px "JetBrains Mono", Consolas, monospace';
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(key, kx + keyBoxW / 2, ky + keyBoxH / 2 + 0.5);

    ctx.textAlign = 'left';
    ctx.font = '700 9px "JetBrains Mono", Consolas, monospace';
    ctx.fillStyle = color;
    ctx.fillText(label, kx + keyBoxW + 6, py + pillH / 2 + 0.5);

    if (ratio < 1) {
      ctx.fillStyle = color;
      ctx.fillRect(px + 4, py + pillH - 2.5, (pillW - 8) * ratio, 2.5);
    }
    ctx.restore();
  }

  _renderToast(ctx, game) {
    const toast = game.activeToast;
    if (!toast || toast.timer <= 0) return;

    ctx.save();
    const alpha = Math.min(1, toast.timer * 2.5);
    ctx.globalAlpha = alpha;

    ctx.font = '800 13px "JetBrains Mono", Consolas, monospace';
    const textWidth = typeof ctx.measureText === 'function' ? ctx.measureText(toast.text).width : (toast.text.length * 8);
    const bannerW = Math.min(this.width - 24, Math.max(260, textWidth + 44));
    const bannerH = 38;
    const bx = (this.width - bannerW) / 2;
    const by = this.height * 0.44;

    ctx.fillStyle = 'rgba(6, 12, 28, 0.94)';
    ctx.strokeStyle = toast.color || '#ffd700';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    this._drawRoundedRect(ctx, bx, by, bannerW, bannerH, 8);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = toast.color || '#ffd700';
    ctx.fillText(toast.text, this.width / 2, by + bannerH / 2);

    ctx.restore();
  }

  _renderPerkDraftOverlay(ctx, game) {
    const cx = this.width / 2;
    const cy = this.height / 2;
    ctx.save();
    ctx.fillStyle = 'rgba(4, 7, 18, 0.88)';
    ctx.fillRect(0, 0, this.width, this.height);

    const isNarrow = this.width < 720;
    const isShort = this.height < 560;
    const panelW = Math.min(840, this.width - 24);
    const panelH = Math.min(this.height - 24, isNarrow ? (isShort ? 460 : 540) : (isShort ? 380 : 440));
    const topY = cy - panelH / 2;

    this._drawGlassPanel(ctx, cx - panelW / 2, topY, panelW, panelH);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 22px "JetBrains Mono", Consolas, monospace';
    ctx.fillStyle = '#38f2ff';
    ctx.fillText('TACTICAL PERK DRAFT', cx, topY + 28);

    ctx.font = '700 11px "JetBrains Mono", Consolas, monospace';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(
      isNarrow
        ? 'SELECT 1 COMBAT AUGMENTATION // TAP TO EQUIP'
        : 'SELECT 1 COMBAT AUGMENTATION // KEYS [1, 2, 3] OR CLICK',
      cx,
      topY + 50
    );

    const choices = game.activePerkChoices || [];
    if (isNarrow) {
      const cardW = panelW - 36;
      const cardH = Math.min(90, Math.floor((panelH - 120) / 3));
      let cardY = topY + 70;
      for (let i = 0; i < choices.length; i++) {
        const perk = choices[i];
        const tag = perk.category || (perk.id.includes('dash') ? 'DASH' : perk.id.includes('shield') || perk.id.includes('repair') ? 'DEFENSE' : perk.id.includes('shot') || perk.id.includes('pierc') || perk.id.includes('crit') ? 'KINETIC' : 'TACTICAL');
        const cardX = cx - cardW / 2;
        this._drawButton(
          ctx,
          `perk_${perk.id}`,
          cardX,
          cardY,
          cardW,
          cardH,
          '',
          perk.color
        );

        ctx.textAlign = 'left';
        ctx.font = '900 12.5px "JetBrains Mono", Consolas, monospace';
        ctx.fillStyle = perk.color;
        ctx.fillText(`[${i + 1}] [${tag}] ${perk.icon} ${perk.title}`, cardX + 14, cardY + 20);

        ctx.font = '600 10px "JetBrains Mono", Consolas, monospace';
        ctx.fillStyle = '#cbd5e1';
        this._renderWrappedText(ctx, perk.desc, cardX + 14, cardY + 40, cardW - 28, 14, 'left');

        cardY += cardH + 10;
      }
    } else {
      const cardW = Math.floor((panelW - 60) / 3);
      const cardH = Math.min(270, panelH - 110);
      const startX = cx - (panelW - 40) / 2;
      const cardY = topY + 80;

      for (let i = 0; i < choices.length; i++) {
        const perk = choices[i];
        const tag = perk.category || (perk.id.includes('dash') ? 'DASH' : perk.id.includes('shield') || perk.id.includes('repair') ? 'DEFENSE' : perk.id.includes('shot') || perk.id.includes('pierc') || perk.id.includes('crit') ? 'KINETIC' : 'TACTICAL');
        const bx = startX + i * (cardW + 10);

        this._drawButton(
          ctx,
          `perk_${perk.id}`,
          bx,
          cardY,
          cardW,
          cardH,
          '',
          perk.color
        );

        ctx.textAlign = 'center';
        ctx.font = '900 11px "JetBrains Mono", Consolas, monospace';
        ctx.fillStyle = '#ffffff';
        ctx.fillText(`KEY [${i + 1}]`, bx + cardW / 2, cardY + 22);

        ctx.font = '800 10px "JetBrains Mono", Consolas, monospace';
        ctx.fillStyle = perk.color;
        ctx.fillText(`[${tag}]`, bx + cardW / 2, cardY + 38);

        ctx.font = '900 34px "JetBrains Mono", Consolas, monospace';
        ctx.fillStyle = perk.color;
        ctx.fillText(perk.icon, bx + cardW / 2, cardY + 76);

        ctx.font = '900 14px "JetBrains Mono", Consolas, monospace';
        ctx.fillStyle = '#ffffff';
        ctx.fillText(perk.title, bx + cardW / 2, cardY + 112);

        ctx.font = '600 11px "JetBrains Mono", Consolas, monospace';
        ctx.fillStyle = '#94a3b8';
        this._renderWrappedText(ctx, perk.desc, bx + cardW / 2, cardY + 140, cardW - 24, 16, 'center');

        ctx.font = '800 11px "JetBrains Mono", Consolas, monospace';
        ctx.fillStyle = perk.color;
        ctx.fillText('SELECT PERK', bx + cardW / 2, cardY + cardH - 20);
      }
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
}
