/**
 * Mutable pooled projectile struct for player lasers and enemy/boss plasma bolts.
 */
export function createProjectile() {
  return {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    angle: 0,
    speed: 0,
    radius: 4,
    damage: 10,
    life: 0,
    maxLife: 1.5,
    isPlayer: true,
    color: '#38f2ff',
    kind: 'bullet', // 'bullet' | 'laser' | 'missile' | 'plasma' | 'spiral'
  };
}

export function initProjectile(p, opts) {
  p.x = opts.x;
  p.y = opts.y;
  p.vx = opts.vx;
  p.vy = opts.vy;
  p.angle = opts.angle ?? Math.atan2(opts.vy, opts.vx);
  p.speed = opts.speed ?? Math.hypot(opts.vx, opts.vy);
  p.radius = opts.radius ?? (opts.isPlayer ? 4.5 : 5.5);
  p.damage = opts.damage ?? 12;
  p.maxLife = opts.maxLife ?? 2.2;
  p.life = p.maxLife;
  p.isPlayer = Boolean(opts.isPlayer);
  p.color = opts.color ?? (p.isPlayer ? '#ffb703' : '#ff9a3d');
  p.kind = opts.kind ?? (p.isPlayer ? 'bullet' : 'plasma');
  p.targetX = opts.targetX ?? null;
  p.targetY = opts.targetY ?? null;
  p.homingDelay = opts.homingDelay ?? 0.45;
  p.homingWindow = opts.homingWindow ?? 1.15;
  p.homingTurnRate = opts.homingTurnRate ?? 2.1;
}

export function updateProjectile(p, dt, width, height, enemies = null, boss = null, player = null) {
  if ((p.kind === 'missile' || p.kind === 'seeker') && p.isPlayer) {
    const target = findNearestTarget(p.x, p.y, enemies, boss);
    if (target) {
      const desired = Math.atan2(target.y - p.y, target.x - p.x);
      const rawDiff = desired - p.angle;
      const diff = Number.isFinite(rawDiff) ? Math.atan2(Math.sin(rawDiff), Math.cos(rawDiff)) : 0;
      const maxTurn = (p.kind === 'seeker' ? 4.4 : 7.4) * dt;
      p.angle += Math.max(-maxTurn, Math.min(maxTurn, diff));
      p.vx = Math.cos(p.angle) * p.speed;
      p.vy = Math.sin(p.angle) * p.speed;
    }
  } else if (p.kind === 'homing_enemy' && !p.isPlayer && player) {
    const elapsed = p.maxLife - p.life;
    if (elapsed >= p.homingDelay && elapsed <= p.homingDelay + p.homingWindow) {
      const desired = Math.atan2(player.y - p.y, player.x - p.x);
      const rawDiff = desired - p.angle;
      const diff = Number.isFinite(rawDiff) ? Math.atan2(Math.sin(rawDiff), Math.cos(rawDiff)) : 0;
      const maxTurn = (p.homingTurnRate || 2.1) * dt;
      p.angle += Math.max(-maxTurn, Math.min(maxTurn, diff));
      p.vx = Math.cos(p.angle) * p.speed;
      p.vy = Math.sin(p.angle) * p.speed;
    }
  }

  p.x += p.vx * dt;
  p.y += p.vy * dt;
  p.life -= dt;
  const pad = 64;
  if (
    p.life <= 0 ||
    p.x < -pad ||
    p.x > width + pad ||
    p.y < -pad ||
    p.y > height + pad
  ) {
    return false;
  }
  return true;
}

function findNearestTarget(x, y, enemies, boss) {
  let best = null;
  let bestDistSq = Infinity;

  if (enemies) {
    for (const e of enemies) {
      const d = (e.x - x) ** 2 + (e.y - y) ** 2;
      if (d < bestDistSq) {
        bestDistSq = d;
        best = e;
      }
    }
  }

  if (boss) {
    for (const node of boss.shieldNodes) {
      if (!node.alive) continue;
      const d = (node.x - x) ** 2 + (node.y - y) ** 2;
      if (d < bestDistSq) {
        bestDistSq = d;
        best = node;
      }
    }
    const db = (boss.x - x) ** 2 + (boss.y - y) ** 2;
    if (db < bestDistSq) {
      best = boss;
    }
  }

  return best;
}
