import { ObjectPool } from '../engine/ObjectPool.js';

/**
 * Object-pooled VFX manager for sparks, shockwave rings, geometric debris,
 * Phase Dash afterimages, and floating damage/score popups.
 */
export class ParticleSystem {
  constructor() {
    this.performanceMode = false;
    this.particles = new ObjectPool(
      () => ({
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 2,
        life: 0,
        maxLife: 0.5,
        color: '#38f2ff',
        drag: 3,
        kind: 'spark', // 'spark' | 'shard'
        angle: 0,
        spin: 0,
      }),
      120,
      400
    );

    this.shockwaves = new ObjectPool(
      () => ({
        x: 0,
        y: 0,
        radius: 10,
        maxRadius: 80,
        life: 0,
        maxLife: 0.35,
        color: '#38f2ff',
        lineWidth: 3,
      }),
      20,
      64
    );

    this.afterimages = new ObjectPool(
      () => ({
        x: 0,
        y: 0,
        angle: 0,
        life: 0,
        maxLife: 0.22,
        color: '#38f2ff',
      }),
      24,
      64
    );

    this.popups = new ObjectPool(
      () => ({
        x: 0,
        y: 0,
        vy: -38,
        text: '',
        color: '#ffffff',
        life: 0,
        maxLife: 0.85,
        scale: 1,
      }),
      24,
      64
    );
  }

  setPerformanceMode(enabled) {
    this.performanceMode = !!enabled;
  }

  clear() {
    this.particles.clear();
    this.shockwaves.clear();
    this.afterimages.clear();
    this.popups.clear();
  }

  spawnSparks(x, y, color, count = 10, speed = 220, size = 2.4) {
    const finalCount = this.performanceMode ? Math.max(3, Math.round(count * 0.5)) : count;
    for (let i = 0; i < finalCount; i++) {
      const p = this.particles.acquire();
      const angle = Math.random() * Math.PI * 2;
      const spd = speed * (0.35 + Math.random() * 0.85);
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * spd;
      p.vy = Math.sin(angle) * spd;
      p.size = size * (0.7 + Math.random() * 0.6);
      p.maxLife = 0.22 + Math.random() * 0.28;
      p.life = p.maxLife;
      p.color = color;
      p.drag = 4.2;
      p.kind = 'spark';
      p.angle = angle;
      p.spin = 0;
    }
  }

  spawnMuzzleFlash(x, y, angle) {
    const flashCount = this.performanceMode ? 1 : 3;
    for (let i = 0; i < flashCount; i++) {
      const p = this.particles.acquire();
      const spread = (Math.random() - 0.5) * 0.45;
      const spd = 160 + Math.random() * 120;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle + spread) * spd;
      p.vy = Math.sin(angle + spread) * spd;
      p.size = 2.4 + Math.random() * 1.6;
      p.maxLife = 0.08 + Math.random() * 0.06;
      p.life = p.maxLife;
      p.color = '#ffe650';
      p.drag = 6.4;
      p.kind = 'spark';
      p.angle = angle;
      p.spin = 0;
    }
  }

  /**
   * Nuclear missile orange-yellow rocket engine exhaust flame & smoke trail.
   */
  spawnRocketPlume(x, y) {
    const count = this.performanceMode ? 1 : 3;
    for (let i = 0; i < count; i++) {
      const p = this.particles.acquire();
      const spread = (Math.random() - 0.5) * 0.4;
      const spd = 65 + Math.random() * 85;
      const angle = Math.PI / 2 + spread; // downward plume
      p.x = x + (Math.random() - 0.5) * 4;
      p.y = y;
      p.vx = Math.cos(angle) * spd;
      p.vy = Math.sin(angle) * spd;
      p.size = 2.6 + Math.random() * 2.2;
      p.maxLife = 0.26 + Math.random() * 0.22;
      p.life = p.maxLife;
      p.color = Math.random() > 0.45 ? '#ff7700' : '#ffe100'; // Orange & Yellow
      p.drag = 3.4;
      p.kind = 'spark';
      p.angle = angle;
      p.spin = 0;
    }
  }

  spawnExplosion(x, y, color, scale = 1) {
    const baseSparkCount = Math.round(14 * scale);
    const sparkCount = this.performanceMode ? Math.max(4, Math.round(baseSparkCount * 0.5)) : baseSparkCount;
    this.spawnSparks(x, y, color, sparkCount, 260 * Math.sqrt(scale), 2.6);

    // Geometric hull debris shards
    const baseShardCount = Math.round(5 * scale);
    const shardCount = this.performanceMode ? Math.max(2, Math.round(baseShardCount * 0.5)) : baseShardCount;
    for (let i = 0; i < shardCount; i++) {
      const p = this.particles.acquire();
      const angle = Math.random() * Math.PI * 2;
      const spd = (90 + Math.random() * 190) * Math.sqrt(scale);
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * spd;
      p.vy = Math.sin(angle) * spd;
      p.size = (4 + Math.random() * 4.5) * Math.min(1.5, scale);
      p.maxLife = 0.35 + Math.random() * 0.35;
      p.life = p.maxLife;
      p.color = color;
      p.drag = 2.6;
      p.kind = 'shard';
      p.angle = Math.random() * Math.PI * 2;
      p.spin = (Math.random() - 0.5) * 14;
    }

    // Shockwave ring
    const sw = this.shockwaves.acquire();
    sw.x = x;
    sw.y = y;
    sw.radius = 6 * scale;
    sw.maxRadius = 56 * scale;
    sw.maxLife = 0.28 + Math.min(0.25, scale * 0.08);
    sw.life = sw.maxLife;
    sw.color = color;
    sw.lineWidth = Math.min(5, 2.2 * scale);
  }

  spawnShockwave(x, y, color, maxRadius = 70, lineWidth = 2.5) {
    const sw = this.shockwaves.acquire();
    sw.x = x;
    sw.y = y;
    sw.radius = 8;
    sw.maxRadius = maxRadius;
    sw.maxLife = 0.32;
    sw.life = sw.maxLife;
    sw.color = color;
    sw.lineWidth = lineWidth;
  }

  spawnAfterimage(x, y, angle, color = '#38f2ff') {
    if (this.performanceMode && this.afterimages.active.length >= 8) return;
    const a = this.afterimages.acquire();
    a.x = x;
    a.y = y;
    a.angle = angle;
    a.maxLife = 0.24;
    a.life = a.maxLife;
    a.color = color;
  }

  spawnPopup(x, y, text, color = '#ffffff', scale = 1) {
    const pop = this.popups.acquire();
    pop.x = x;
    pop.y = y;
    pop.vy = -44;
    pop.text = text;
    pop.color = color;
    pop.maxLife = 0.85;
    pop.life = pop.maxLife;
    pop.scale = scale;
  }

  update(dt) {
    this.particles.update((p) => {
      p.life -= dt;
      if (p.life <= 0) return false;
      const damp = Math.exp(-p.drag * dt);
      p.vx *= damp;
      p.vy *= damp;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.angle += p.spin * dt;
      return true;
    });

    this.shockwaves.update((sw) => {
      sw.life -= dt;
      if (sw.life <= 0) return false;
      const progress = 1 - sw.life / sw.maxLife;
      sw.radius = sw.maxRadius * (1 - Math.pow(1 - progress, 2.4));
      return true;
    });

    this.afterimages.update((a) => {
      a.life -= dt;
      return a.life > 0;
    });

    this.popups.update((pop) => {
      pop.life -= dt;
      if (pop.life <= 0) return false;
      pop.y += pop.vy * dt;
      pop.vy *= Math.exp(-1.8 * dt);
      return true;
    });
  }

  render(ctx, viewBounds = null) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const crowdDamp = this.particles.active.length > 75 ? 0.62 : 1.0;

    // Dash afterimages
    for (const a of this.afterimages.active) {
      const alpha = (a.life / a.maxLife) * 0.52;
      ctx.save();
      ctx.translate(a.x, a.y);
      ctx.rotate(a.angle);
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = a.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(16, 0);
      ctx.lineTo(-12, -10);
      ctx.lineTo(-7, 0);
      ctx.lineTo(-12, 10);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }

    // Shockwave rings
    for (const sw of this.shockwaves.active) {
      const alpha = sw.life / sw.maxLife;
      ctx.globalAlpha = alpha * 0.78 * crowdDamp;
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = sw.lineWidth * alpha;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Sparks & debris shards (soften bloom during heavy swarm bursts to keep player ship crisp)
    for (const p of this.particles.active) {
      const alpha = (p.life / p.maxLife) * crowdDamp;
      ctx.globalAlpha = alpha;
      if (p.kind === 'spark') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.size * 0.9;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.032, p.y - p.vy * 0.032);
        ctx.stroke();
      } else {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(p.size, 0);
        ctx.lineTo(-p.size * 0.7, -p.size * 0.65);
        ctx.lineTo(-p.size * 0.5, p.size * 0.7);
        ctx.closePath();
        ctx.stroke();
        ctx.restore();
      }
    }
    ctx.restore();

    // Floating score / damage popups clamped cleanly away from mobile joystick & action cluster zones
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const vw = viewBounds?.width || 0;
    const vh = viewBounds?.height || 0;
    const topSafe = viewBounds?.topSafePad || 78;
    const botSafe = viewBounds?.bottomSafePad || 180;
    for (const pop of this.popups.active) {
      const alpha = Math.min(1, (pop.life / pop.maxLife) * 1.4);
      ctx.globalAlpha = alpha;
      ctx.font = `700 ${Math.round(13 * pop.scale)}px "JetBrains Mono", Consolas, monospace`;
      ctx.fillStyle = pop.color;
      let drawX = pop.x;
      let drawY = pop.y;
      if (vw > 0 && vh > 0) {
        drawX = Math.max(54, Math.min(vw - 54, drawX));
        const inBottomCorner = drawX < 195 || drawX > vw - 195;
        const maxY = inBottomCorner ? Math.max(topSafe + 40, vh - botSafe) : Math.max(topSafe + 40, vh - 56);
        drawY = Math.max(topSafe, Math.min(maxY, drawY));
      }
      ctx.fillText(pop.text, drawX, drawY);
    }
    ctx.restore();
  }
}
