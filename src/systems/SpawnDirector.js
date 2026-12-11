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
        // Upper Front & Upper-Flank Lanes only (70% Top Edge, 15% Upper-Left, 15% Upper-Right; no bottom-edge sneak spawns)
        const roll = Math.random();
        if (roll < 0.70) {
          x = 45 + Math.random() * Math.max(40, w - 90);
          y = -28;
        } else if (roll < 0.85) {
          x = -26;
          y = 48 + Math.random() * Math.max(48, h * 0.34);
        } else {
          x = w + 26;
          y = 48 + Math.random() * Math.max(48, h * 0.34);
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
