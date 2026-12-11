import { getWaveSpawnSpec } from '../data/waveConfigs.js';

/**
 * Enemy wave patterns & strategic composition builders mapped to the 5 stages,
 * Boss Rush gauntlets, and Survival escalations.
 */

export const ENEMY_THREAT_COSTS = {
  asteroid: 0.8,
  swarmer: 1.2,
  scout: 1.5,
  'elite-drone': 3.0,
  charger: 2.5,
  viper: 2.5,
  'elite-viper': 4.4,
  orbiter: 2.8,
  shielded: 3.4,
  splitter: 3.2,
  mirror_drone: 3.2,
  repair_drone: 3.4,
  bomber: 3.5,
  burner: 3.6,
  sniper: 3.8,
  phantom: 3.8,
  phase_enemy: 4.1,
  mine_layer: 4.2,
  commander: 4.6,
  heavy: 4.8,
  juggernaut: 4.8,
  destroyer: 4.8,
  'elite-destroyer': 7.5,
  artillery: 5.2,
  nemesis: 5.2,
  carrier: 4.0,
  boss: 18,
};

/**
 * Rotating per-wave enemy squads so every consecutive wave deploys
 * distinct enemy combinations with progressively higher elite pressure.
 */
const DIRECTOR_WAVE_THEMES = [
  // Theme 0: Spectral Mirror Strike
  (w) => [
    { type: 'phase_enemy', count: 2, isElite: w >= 12, eliteTitle: 'VOID PHANTOM', delay: 0.85 },
    { type: 'mirror_drone', count: 3, delay: 0.8 },
    { type: 'sniper', count: 2, delay: 0.9 },
    { type: 'charger', count: 3, formation: 'pincer', delay: 0.8 },
    { type: 'orbiter', count: 3, formation: 'circle', delay: 0.85 },
  ],
  // Theme 1: Demolition & Mine Corridor
  (w) => [
    { type: 'bomber', count: 3, isElite: w >= 15, eliteTitle: 'PLASMA VALKYRIE', delay: 0.85 },
    { type: 'mine_layer', count: 2, delay: 0.9 },
    { type: 'splitter', count: 3, delay: 0.85 },
    { type: 'carrier', count: 2, delay: 0.8 },
    { type: 'swarmer', count: 6, formation: 'v-shape', delay: 0.7 },
  ],
  // Theme 2: Command Phalanx & Repair Shieldwall
  (w) => [
    { type: 'commander', count: 1, isElite: true, eliteTitle: 'FLEET ADMIRAL', delay: 0.95 },
    { type: 'repair_drone', count: 2, delay: 0.85 },
    { type: 'shielded', count: 3, delay: 0.9 },
    { type: 'heavy', count: 2, delay: 1.05 },
    { type: 'burner', count: 2, delay: 0.85 },
  ],
  // Theme 3: Thermal Artillery Siege
  (w) => [
    { type: 'artillery', count: 2, isElite: true, eliteTitle: 'NEMESIS SIEGE', delay: 1.0 },
    { type: 'burner', count: 3, delay: 0.85 },
    { type: 'sniper', count: 3, delay: 0.9 },
    { type: 'shielded', count: 2, delay: 0.95 },
    { type: 'charger', count: 3, formation: 'pincer', delay: 0.8 },
  ],
  // Theme 4: Dread Juggernaut Armada
  (w) => [
    { type: 'heavy', count: 2, isElite: true, eliteTitle: 'APEX JUGGERNAUT', delay: 1.0 },
    { type: 'repair_drone', count: 2, delay: 0.85 },
    { type: 'phase_enemy', count: 2, delay: 0.85 },
    { type: 'bomber', count: 2, delay: 0.85 },
    { type: 'swarmer', count: 6, formation: 'circle', delay: 0.7 },
  ],
  // Theme 5: Hybrid Interceptor Maelstrom
  (w) => [
    { type: 'mirror_drone', count: 3, isElite: w >= 14, eliteTitle: 'MIRAGE PRIME', delay: 0.8 },
    { type: 'commander', count: 1, delay: 0.95 },
    { type: 'mine_layer', count: 2, delay: 0.9 },
    { type: 'sniper', count: 2, isElite: w >= 16, eliteTitle: 'PHANTOM STALKER', delay: 0.9 },
    { type: 'splitter', count: 3, delay: 0.85 },
  ],
];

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
    const rushEscorts = ['mirror_drone', 'phase_enemy', 'burner', 'bomber', 'sniper'];
    const leadEscort = rushEscorts[(waveNumber - 1) % rushEscorts.length];
    queue.push({ type: leadEscort, count: Math.max(2, Math.min(4, escortCount)), delay: 3.6 });
    if (waveNumber >= 2) {
      queue.push({ type: waveNumber % 2 === 0 ? 'commander' : 'charger', count: Math.min(3, 1 + Math.floor(waveNumber / 2)), formation: 'pincer', delay: 4.3 });
    }
    if (waveNumber >= 4) {
      queue.push({ type: waveNumber % 2 === 0 ? 'artillery' : 'repair_drone', count: 1, delay: 4.8 });
    }
    return queue;
  }

  const themeIndex = Math.abs((waveNumber - 1) + (stageNum - 1)) % DIRECTOR_WAVE_THEMES.length;
  const pool = DIRECTOR_WAVE_THEMES[themeIndex](waveNumber);
  const spec = getWaveSpawnSpec(waveNumber);
  let usedBudget = 0;
  let guard = 0;

  // Ensure higher-wave battlefields include asteroid cover when odd-numbered
  if (stageNum >= 3 && waveNumber % 2 === 1) {
    queue.push({ type: 'asteroid', count: 1, delay: 0.55 });
  }

  // Intro opener batch aligned with table pattern & scout/fast ratio
  const introCount = spec.isBreather ? 3 : 4;
  queue.push({
    type: waveNumber <= 15 ? 'swarmer' : 'scout',
    count: introCount,
    formation: spec.pattern?.includes('v-') ? 'v-shape' : 'wall',
    delay: 0.28,
  });
  usedBudget += introCount * (ENEMY_THREAT_COSTS.swarmer || 1.2);

  while (usedBudget < budgetTotal && guard < 18) {
    const template = pool[guard % pool.length];
    const baseCount = template.count || 1;
    const count = spec.isBreather ? Math.min(3, baseCount) : Math.min(5, baseCount);
    const delay = Math.max(0.25, Math.min(1.2, (template.delay || 0.85) + (spec.isBreather ? 0.25 : 0)));
    const cost = (ENEMY_THREAT_COSTS[template.type] || 2.0) * count;
    queue.push({ ...template, count, delay });
    usedBudget += cost;
    guard += 1;
  }

  // Climax finish batch tuned to table elite/special share
  if (!spec.isBreather && (spec.mix?.special || 0) >= 15) {
    queue.push({
      type: waveNumber % 2 === 0 ? 'shielded' : 'commander',
      count: 1,
      isElite: true,
      eliteTitle: 'SECTOR VANGUARD',
      delay: 0.35,
    });
  }

  return queue;
}
