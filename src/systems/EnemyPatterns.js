/**
 * Enemy wave patterns & strategic composition builders mapped to the 5 stages,
 * Boss Rush gauntlets, and Survival escalations.
 */

export const ENEMY_THREAT_COSTS = {
  swarmer: 1.2,
  scout: 1.5,
  charger: 2.5,
  viper: 2.5,
  orbiter: 2.8,
  shielded: 3.4,
  splitter: 3.2,
  sniper: 3.8,
  phantom: 3.8,
  heavy: 4.8,
  juggernaut: 4.8,
  artillery: 5.2,
  nemesis: 5.2,
  carrier: 4.0,
  boss: 18,
};

/**
 * Build a stage-aware mixed spawn batch queue honoring the director's threat budget.
 */
export function buildDirectorWaveQueue(waveNumber, directorEval) {
  const queue = [];
  const modeId = directorEval?.mode?.id || 'standard';
  const stageNum = directorEval?.stage?.stage || 1;
  const budgetTotal = directorEval?.threatBudget || 20;

  if (modeId === 'boss_rush') {
    queue.push({ type: 'boss', delay: 0.75 });
    const escortCount = Math.min(6, 2 + Math.floor(waveNumber * 0.5));
    queue.push({ type: 'swarmer', count: escortCount, formation: 'v-shape', delay: 3.8 });
    if (waveNumber >= 2) {
      queue.push({ type: 'charger', count: Math.min(3, 1 + Math.floor(waveNumber / 2)), formation: 'pincer', delay: 4.5 });
    }
    if (waveNumber >= 4) {
      queue.push({ type: 'artillery', count: 1, delay: 4.8 });
    }
    return queue;
  }

  // Stage-based tactical wave composition pools
  const poolsByStage = {
    1: [
      { type: 'swarmer', count: 4, formation: 'v-shape', delay: 0.55, topOnly: true },
      { type: 'scout', count: 3, formation: 'wall', delay: 0.7, topOnly: true },
      { type: 'charger', count: 1, delay: 0.85 },
      { type: 'shielded', count: 1, delay: 0.85 },
    ],
    2: [
      { type: 'charger', count: 2, formation: 'pincer', delay: 0.85 },
      { type: 'swarmer', count: 5, formation: 'v-shape', delay: 0.7 },
      { type: 'orbiter', count: 2, delay: 0.85 },
      { type: 'heavy', count: 1, delay: 1.0 },
      { type: 'sniper', count: 1, delay: 0.95 },
    ],
    3: [
      { type: 'sniper', count: 2, delay: 0.95 },
      { type: 'charger', count: 2, formation: 'pincer', delay: 0.9 },
      { type: 'artillery', count: 1, delay: 1.05 },
      { type: 'shielded', count: 2, delay: 0.9 },
      { type: 'orbiter', count: 3, formation: 'circle', delay: 1.0 },
      { type: 'splitter', count: 2, delay: 0.95 },
    ],
    4: [
      { type: 'artillery', count: 1, isElite: true, eliteTitle: 'NEMESIS SIEGE', delay: 1.05 },
      { type: 'sniper', count: 2, delay: 0.95 },
      { type: 'heavy', count: 2, delay: 1.15 },
      { type: 'charger', count: 3, formation: 'pincer', delay: 0.9 },
      { type: 'swarmer', count: 6, formation: 'circle', delay: 0.75 },
      { type: 'shielded', count: 2, isElite: waveNumber >= 12, eliteTitle: 'AEGIS VANGUARD', delay: 1.0 },
    ],
    5: [
      { type: 'heavy', count: 2, isElite: true, eliteTitle: 'APEX JUGGERNAUT', delay: 1.05 },
      { type: 'artillery', count: 2, delay: 1.0 },
      { type: 'sniper', count: 3, isElite: waveNumber % 2 === 0, eliteTitle: 'PHANTOM STALKER', delay: 0.9 },
      { type: 'charger', count: 4, formation: 'pincer', delay: 0.8 },
      { type: 'swarmer', count: 7, formation: 'circle', delay: 0.7 },
      { type: 'splitter', count: 3, delay: 0.85 },
    ],
  };

  const pool = poolsByStage[stageNum] || poolsByStage[5];
  let usedBudget = 0;
  let guard = 0;

  // Ensure Stage 4-5 waves start with an atmospheric asteroid/cover or elite vanguard
  if (stageNum >= 3) {
    queue.push({ type: 'asteroid', count: 1, delay: 0.55 });
  }

  while (usedBudget < budgetTotal && guard < 18) {
    const template = pool[guard % pool.length];
    const count = template.count || 1;
    const cost = (ENEMY_THREAT_COSTS[template.type] || 2.0) * count;
    queue.push({ ...template });
    usedBudget += cost;
    guard += 1;
  }

  return queue;
}
