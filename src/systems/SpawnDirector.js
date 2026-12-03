/**
 * Safe Spawn Director enforcing spawn-safety clearances from the player ship,
 * screen cap budgets, and multi-angle entry formations.
 */
export class SpawnDirector {
  static pickSafeEdgePos(width, height, playerX, playerY, topOnly = false, minSafeDist = 165) {
    const w = Math.max(320, width || 640);
    const h = Math.max(240, height || 480);
    const safeDistSq = minSafeDist * minSafeDist;

    for (let attempt = 0; attempt < 8; attempt++) {
      let x;
      let y;
      if (topOnly) {
        x = 45 + Math.random() * Math.max(40, w - 90);
        y = -28;
      } else {
        const edge = Math.floor(Math.random() * 4);
        if (edge === 0) {
          x = 40 + Math.random() * Math.max(40, w - 80);
          y = -26;
        } else if (edge === 1) {
          x = w + 26;
          y = 50 + Math.random() * Math.max(60, h * 0.65);
        } else if (edge === 2) {
          x = -26;
          y = 50 + Math.random() * Math.max(60, h * 0.65);
        } else {
          x = 40 + Math.random() * Math.max(40, w - 80);
          y = h + 26;
        }
      }

      const dx = x - (playerX ?? w * 0.5);
      const dy = y - (playerY ?? h * 0.72);
      if (dx * dx + dy * dy >= safeDistSq) {
        return { x, y };
      }
    }

    // Fallback: top corners far from player X
    return {
      x: (playerX ?? w * 0.5) < w * 0.5 ? Math.max(60, w - 70) : 70,
      y: -28,
    };
  }

  static canSpawnBatch(activeEnemyCount, maxEnemies) {
    return activeEnemyCount < Math.max(4, maxEnemies || 12);
  }
}
