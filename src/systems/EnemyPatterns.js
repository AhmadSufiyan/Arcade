import { getWaveSpawnSpec } from '../data/waveConfigs.js';

/**
 * Enemy wave patterns & strategic composition builders mapped to the 5 stages,
 * Boss Rush gauntlets, and Survival escalations.
 */

export const ENEMY_THREAT_COSTS = {
  asteroid: 0.8,
  swarmer: 1.2,
  scout: 1.5,
  fractal_mite: 1.8,
  'elite-drone': 3.0,
  charger: 2.5,
  viper: 2.5,
  'elite-viper': 4.4,
  orbiter: 2.8,
  shielded: 3.4,
  splitter: 3.2,
  mirror_drone: 3.2,
  repair_drone: 3.4,
  pulse_beacon: 3.6,
  bomber: 3.5,
  burner: 3.6,
  solar_flare: 3.8,
  gravity_anchor: 4.0,
  aegis_pair: 4.0,
  sniper: 3.8,
  phantom: 3.8,
  phase_enemy: 4.1,
  rail_battery: 4.2,
  mine_layer: 4.2,
  swarm_queen: 4.4,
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
    { type: w >= 10 ? 'rail_battery' : 'artillery', count: 2, isElite: true, eliteTitle: 'NEMESIS SIEGE', delay: 1.0 },
    { type: 'burner', count: 3, delay: 0.85 },
    { type: 'sniper', count: 3, delay: 0.9 },
    { type: w >= 7 ? 'gravity_anchor' : 'shielded', count: 2, delay: 0.95 },
    { type: 'charger', count: 3, formation: 'pincer', delay: 0.8 },
  ],
  // Theme 4: Dread Juggernaut Armada
  (w) => [
    { type: 'heavy', count: 2, isElite: true, eliteTitle: 'APEX JUGGERNAUT', delay: 1.0 },
    { type: w >= 12 ? 'swarm_queen' : 'repair_drone', count: w >= 12 ? 1 : 2, delay: 0.95 },
    { type: w >= 5 ? 'pulse_beacon' : 'phase_enemy', count: 2, delay: 0.85 },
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

/**
 * Deterministic Mulberry32 PRNG for reproducible wave seeds & replay debugging.
 */
export class SeededRNG {
  constructor(seed = 1) {
    this.state = (Number(seed) >>> 0) || 1;
  }

  next() {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(min = 0, max = 1) {
    return min + this.next() * (max - min);
  }

  int(min, max) {
    const lo = Math.ceil(min);
    const hi = Math.floor(max);
    return Math.floor(lo + this.next() * Math.max(1, hi - lo + 1));
  }

  pick(list) {
    if (!Array.isArray(list) || list.length === 0) return null;
    return list[Math.floor(this.next() * list.length)];
  }
}

/**
 * Hand-authored micro-pattern encounter cards (Hybrid Procedural System).
 * Combines curated spatial formations with seeded variants and AdaptiveDirector parameters.
 */
export const ENCOUNTER_CARDS = [
  {
    id: 'horizontal_scouts_01',
    minWave: 1,
    baseThreat: 4.5,
    duration: 7.5,
    maxSimultaneous: 4,
    tags: ['teaching', 'horizontal'],
    variants: ['mirror', 'faster'],
    spawns: [
      { type: 'scout', count: 3, delay: 0.2, side: 'top', formation: 'line', behavior: 'strafe_and_dive', attack: 'aimed_burst' },
    ],
  },
  {
    id: 'teaching_duo_lane',
    minWave: 1,
    baseThreat: 5.5,
    duration: 8.0,
    maxSimultaneous: 4,
    tags: ['teaching', 'flank'],
    variants: ['mirror'],
    spawns: [
      { type: 'scout', count: 2, delay: 0.25, side: 'top', formation: 'line', behavior: 'strafe_and_dive', attack: 'single' },
      { type: 'swarmer', count: 3, delay: 0.9, side: 'left', formation: 'v-shape', behavior: 'cloud_encircle', attack: 'single' },
    ],
  },
  {
    id: 'recovery_breather_wave',
    minWave: 1,
    baseThreat: 4.0,
    duration: 6.5,
    maxSimultaneous: 3,
    tags: ['recovery', 'teaching'],
    variants: ['mirror'],
    spawns: [
      { type: 'scout', count: 2, delay: 0.4, side: 'top', formation: 'line', behavior: 'strafe_and_dive', attack: 'single' },
      { type: 'swarmer', count: 2, delay: 1.0, side: 'right', formation: 'line', behavior: 'cloud_encircle', attack: 'none' },
    ],
  },
  {
    id: 'swarmer_cloud_pincer',
    minWave: 1,
    baseThreat: 6.5,
    duration: 8.5,
    maxSimultaneous: 6,
    tags: ['swarm', 'flank'],
    variants: ['mirror', 'extra_escort', 'faster'],
    spawns: [
      { type: 'swarmer', count: 4, delay: 0.2, side: 'left', formation: 'v-shape', behavior: 'cloud_encircle', attack: 'single' },
      { type: 'swarmer', count: 4, delay: 0.85, side: 'right', formation: 'v-shape', behavior: 'cloud_encircle', attack: 'single' },
    ],
  },
  {
    id: 'shielded_gunner_wall',
    minWave: 1,
    baseThreat: 8.5,
    duration: 9.5,
    maxSimultaneous: 5,
    tags: ['ranged', 'heavy'],
    variants: ['mirror', 'extra_escort'],
    spawns: [
      { type: 'shielded', count: 2, delay: 0.35, side: 'top', formation: 'line', behavior: 'keep_distance', attack: 'spread' },
      { type: 'heavy', count: 1, delay: 1.1, side: 'center-top', formation: 'line', behavior: 'keep_distance', attack: 'burst' },
    ],
  },
  {
    id: 'orbiter_crossfire',
    minWave: 2,
    baseThreat: 8.0,
    duration: 9.0,
    maxSimultaneous: 5,
    tags: ['ranged', 'flank'],
    variants: ['mirror', 'faster'],
    spawns: [
      { type: 'orbiter', count: 2, delay: 0.3, side: 'left', formation: 'pincer', behavior: 'keep_distance', attack: 'aimed_burst' },
      { type: 'scout', count: 3, delay: 0.9, side: 'right', formation: 'line', behavior: 'strafe_and_dive', attack: 'single' },
    ],
  },
  {
    id: 'charger_pincer_blitz',
    minWave: 2,
    baseThreat: 9.0,
    duration: 8.5,
    maxSimultaneous: 5,
    tags: ['flank', 'rush'],
    variants: ['mirror', 'faster', 'extra_escort'],
    spawns: [
      { type: 'charger', count: 2, delay: 0.35, side: 'left', formation: 'pincer', behavior: 'charger_dash', attack: 'dash' },
      { type: 'swarmer', count: 3, delay: 0.95, side: 'top', formation: 'v-shape', behavior: 'cloud_encircle', attack: 'single' },
    ],
  },
  {
    id: 'sniper_overwatch',
    minWave: 4,
    baseThreat: 10.5,
    duration: 10.5,
    maxSimultaneous: 5,
    tags: ['ranged', 'snipe'],
    variants: ['mirror', 'extra_escort'],
    spawns: [
      { type: 'sniper', count: 2, delay: 0.4, side: 'top', formation: 'pincer', behavior: 'keep_distance', attack: 'rail' },
      { type: 'shielded', count: 1, delay: 1.0, side: 'center-top', formation: 'line', behavior: 'keep_distance', attack: 'spread' },
    ],
  },
  {
    id: 'artillery_bastion',
    minWave: 6,
    baseThreat: 12.0,
    duration: 11.5,
    maxSimultaneous: 6,
    tags: ['heavy', 'ranged', 'zone'],
    variants: ['mirror', 'extra_escort'],
    spawns: [
      { type: 'artillery', count: 1, delay: 0.4, side: 'center-top', formation: 'line', behavior: 'keep_distance', attack: 'ring' },
      { type: 'charger', count: 2, delay: 0.9, side: 'right', formation: 'pincer', behavior: 'charger_dash', attack: 'dash' },
      { type: 'swarmer', count: 3, delay: 1.3, side: 'top', formation: 'v-shape', behavior: 'cloud_encircle', attack: 'single' },
    ],
  },
  {
    id: 'elite_interceptor_wing',
    minWave: 7,
    baseThreat: 13.5,
    duration: 11.0,
    maxSimultaneous: 6,
    tags: ['elite', 'flank', 'rush'],
    variants: ['mirror', 'faster'],
    spawns: [
      { type: 'scout', count: 2, isElite: true, delay: 0.3, side: 'top', formation: 'pincer', behavior: 'strafe_and_dive', attack: 'aimed_burst' },
      { type: 'phase_enemy', count: 2, delay: 1.05, side: 'right', formation: 'pincer', behavior: 'keep_distance', attack: 'single' },
    ],
  },
  {
    id: 'pulse_beacon_ring',
    minWave: 5,
    baseThreat: 9.5,
    duration: 10.0,
    maxSimultaneous: 5,
    tags: ['ranged', 'zone'],
    variants: ['mirror', 'extra_escort'],
    spawns: [
      { type: 'pulse_beacon', count: 2, delay: 0.35, side: 'top', formation: 'line', behavior: 'keep_distance', attack: 'ring_pulse' },
      { type: 'swarmer', count: 3, delay: 1.0, side: 'left', formation: 'v-shape', behavior: 'cloud_encircle', attack: 'single' },
    ],
  },
  {
    id: 'gravity_anchor_well',
    minWave: 7,
    baseThreat: 11.5,
    duration: 10.5,
    maxSimultaneous: 5,
    tags: ['zone', 'heavy'],
    variants: ['mirror', 'faster'],
    spawns: [
      { type: 'gravity_anchor', count: 1, delay: 0.3, side: 'center-top', formation: 'line', behavior: 'keep_distance', attack: 'homing_cluster' },
      { type: 'charger', count: 2, delay: 0.9, side: 'left', formation: 'pincer', behavior: 'charger_dash', attack: 'dash' },
    ],
  },
  {
    id: 'rail_battery_crossfire',
    minWave: 10,
    baseThreat: 13.0,
    duration: 11.0,
    maxSimultaneous: 5,
    tags: ['snipe', 'ranged'],
    variants: ['mirror', 'extra_escort'],
    spawns: [
      { type: 'rail_battery', count: 2, delay: 0.4, side: 'top', formation: 'pincer', behavior: 'keep_distance', attack: 'laser_fan' },
      { type: 'shielded', count: 1, delay: 1.1, side: 'center-top', formation: 'line', behavior: 'keep_distance', attack: 'spread' },
    ],
  },
  {
    id: 'swarm_queen_hive',
    minWave: 12,
    baseThreat: 14.0,
    duration: 12.0,
    maxSimultaneous: 6,
    tags: ['swarm', 'elite'],
    variants: ['mirror', 'faster'],
    spawns: [
      { type: 'swarm_queen', count: 1, isElite: true, delay: 0.35, side: 'center-top', formation: 'line', behavior: 'keep_distance', attack: 'flower_burst' },
      { type: 'orbiter', count: 2, delay: 1.0, side: 'right', formation: 'pincer', behavior: 'keep_distance', attack: 'aimed_burst' },
    ],
  },
  {
    id: 'fractal_mite_swarm',
    minWave: 3,
    baseThreat: 7.2,
    duration: 9.0,
    maxSimultaneous: 6,
    tags: ['swarm', 'rush'],
    variants: ['mirror', 'faster'],
    spawns: [
      { type: 'fractal_mite', count: 4, delay: 0.28, side: 'top', formation: 'v-shape', behavior: 'cloud_encircle', attack: 'split_on_hit' },
      { type: 'scout', count: 2, delay: 0.9, side: 'left', formation: 'line', behavior: 'strafe_and_dive', attack: 'single' },
    ],
  },
  {
    id: 'solar_flare_corridor',
    minWave: 16,
    baseThreat: 13.5,
    duration: 11.0,
    maxSimultaneous: 5,
    tags: ['zone', 'flank'],
    variants: ['mirror', 'faster'],
    spawns: [
      { type: 'solar_flare', count: 2, delay: 0.35, side: 'left', formation: 'pincer', behavior: 'keep_distance', attack: 'wall_sweep' },
      { type: 'burner', count: 2, delay: 1.0, side: 'right', formation: 'pincer', behavior: 'keep_distance', attack: 'aimed_burst' },
    ],
  },
  {
    id: 'aegis_pair_tether',
    minWave: 18,
    baseThreat: 14.5,
    duration: 11.5,
    maxSimultaneous: 5,
    tags: ['heavy', 'ranged'],
    variants: ['mirror', 'extra_escort'],
    spawns: [
      { type: 'aegis_pair', count: 2, delay: 0.35, side: 'top', formation: 'pincer', behavior: 'keep_distance', attack: 'pincer_cross' },
      { type: 'repair_drone', count: 1, delay: 1.1, side: 'center-top', formation: 'line', behavior: 'keep_distance', attack: 'single' },
    ],
  },
];

export function getAvailableCards(request = {}) {
  const waveNumber = Math.max(1, Number(request.waveNumber || request.wave) || 1);
  const requiredTags = Array.isArray(request.requiredTags) ? request.requiredTags : [];
  const forbiddenTags = new Set(Array.isArray(request.forbiddenTags) ? request.forbiddenTags : []);

  const base = ENCOUNTER_CARDS.filter((card) => {
    if ((card.minWave || 1) > waveNumber) return false;
    if (card.tags?.some((tag) => forbiddenTags.has(tag))) return false;
    return true;
  });

  if (requiredTags.length > 0) {
    const reqSet = new Set(requiredTags);
    const tagged = base.filter((card) => card.tags?.some((tag) => reqSet.has(tag)));
    if (tagged.length > 0) return tagged;
  }

  if (request.allowRecovery) {
    const rec = base.filter((card) => !card.tags?.includes('elite'));
    if (rec.length > 0) return rec;
  }

  return base.length > 0 ? base : [ENCOUNTER_CARDS[0]];
}

export function pickVariant(card, request = {}, rng = new SeededRNG(1)) {
  const variants = Array.isArray(card?.variants) && card.variants.length > 0 ? card.variants : ['base'];
  const pool = ['base', ...variants];
  if ((request.aggression || 0) < -0.25) {
    const gentle = pool.filter((v) => v === 'base' || v === 'mirror');
    return rng.pick(gentle) || 'base';
  }
  return rng.pick(pool) || 'base';
}

export function calculateSpawnPosition(
  side = 'top',
  formation = 'line',
  index = 0,
  total = 1,
  variant = 'base',
  rng = new SeededRNG(1),
  width = 960,
  height = 640
) {
  let effectiveSide = side;
  if (variant === 'mirror') {
    if (side === 'left') effectiveSide = 'right';
    else if (side === 'right') effectiveSide = 'left';
  }
  const frac = total <= 1 ? 0.5 : (index + 0.5) / total;
  const jitterX = rng.range(-18, 18);
  const jitterY = rng.range(-14, 14);

  if (effectiveSide === 'left') {
    return {
      x: 24,
      y: Math.max(48, Math.min(height * 0.65, height * (0.14 + frac * 0.42) + jitterY)),
    };
  }
  if (effectiveSide === 'right') {
    return {
      x: Math.max(48, width - 24),
      y: Math.max(48, Math.min(height * 0.65, height * (0.14 + frac * 0.42) + jitterY)),
    };
  }
  if (effectiveSide === 'center-top') {
    return {
      x: Math.max(48, Math.min(width - 48, width * 0.5 + (index - (total - 1) / 2) * 58 + jitterX)),
      y: -26,
    };
  }
  if (formation === 'v-shape') {
    const centerOffset = index - (total - 1) / 2;
    return {
      x: Math.max(44, Math.min(width - 44, width * 0.5 + centerOffset * 68 + jitterX)),
      y: -24 - Math.abs(centerOffset) * 26,
    };
  }
  if (formation === 'pincer') {
    const fromLeft = index % 2 === 0;
    const xPos = fromLeft ? width * (0.16 + 0.05 * index) : width * (0.84 - 0.05 * index);
    return {
      x: Math.max(40, Math.min(width - 40, variant === 'mirror' ? width - xPos : xPos)),
      y: -24,
    };
  }
  // Default top line
  const rawX = width * (0.14 + frac * 0.72) + jitterX;
  return {
    x: Math.max(40, Math.min(width - 40, variant === 'mirror' ? width - rawX : rawX)),
    y: -24,
  };
}

export function expandCardToSpawns(
  card,
  variant = 'base',
  seed = 1,
  width = 960,
  height = 640,
  difficultyParams = null
) {
  const rng = new SeededRNG(seed);
  const spawns = [];
  const delayMult = variant === 'faster' ? 0.78 : 1.0;
  const speedScale = variant === 'faster' ? 1.12 : 1.0;

  for (const item of card.spawns || []) {
    const count = Math.max(1, item.count || 1);
    const delay = Math.max(0.18, +((item.delay ?? 0.5) * delayMult).toFixed(2));
    const coords = [];
    for (let i = 0; i < count; i++) {
      coords.push(
        calculateSpawnPosition(item.side || 'top', item.formation || 'line', i, count, variant, rng, width, height)
      );
    }
    spawns.push({
      type: item.type,
      count,
      delay,
      formation: item.formation || 'line',
      side: variant === 'mirror' && item.side === 'left'
        ? 'right'
        : variant === 'mirror' && item.side === 'right'
          ? 'left'
          : (item.side || 'top'),
      isElite: Boolean(item.isElite),
      behavior: item.behavior || null,
      attack: item.attack || null,
      coords,
      x: coords[0]?.x,
      y: coords[0]?.y,
      params: {
        speedScale,
        ...(item.params || {}),
      },
      difficultyParams,
      cardId: card.id,
      variant,
    });
  }

  if (variant === 'extra_escort') {
    const escortPos = calculateSpawnPosition('top', 'v-shape', 0, 2, variant, rng, width, height);
    spawns.push({
      type: 'swarmer',
      count: 2,
      delay: 0.45,
      formation: 'v-shape',
      behavior: 'cloud_encircle',
      attack: 'single',
      x: escortPos.x,
      y: escortPos.y,
      params: { speedScale },
      difficultyParams,
      cardId: card.id,
      variant,
    });
  }

  return spawns;
}

/**
 * Generates a hybrid procedural wave plan from curated ENCOUNTER_CARDS + deterministic SeededRNG.
 */
export function generateWave(request = {}) {
  const seed = (Number(request.seed) >>> 0) || 1;
  const rng = new SeededRNG(seed);
  const stage = Math.max(1, Number(request.stage) || 1);
  const waveNumber = Math.max(1, Number(request.waveNumber || request.wave) || 1);
  const targetThreat = Math.max(4, Number(request.targetThreat) || 8);
  const width = Number(request.width) || 960;
  const height = Number(request.height) || 640;
  const maxDuration = Math.max(12, Number(request.durationBudget) || 26);

  const pool = getAvailableCards({ ...request, stage, waveNumber });
  const recentSet = new Set(Array.isArray(request.recentCardIds) ? request.recentCardIds : []);
  const selectedCards = [];
  const spawns = [];
  let totalThreat = 0;
  let totalDuration = 0;
  let lastCardId = null;
  let guard = 0;

  while (totalThreat < targetThreat && guard < 12) {
    guard += 1;
    let candidates = pool.filter((c) => c.id !== lastCardId);
    if (candidates.length === 0) candidates = pool;
    const unseen = candidates.filter((c) => !recentSet.has(c.id));
    if (unseen.length > 0 && (guard === 1 || waveNumber % 2 === 0)) {
      candidates = unseen;
    }

    // Prefer cards that fit remaining threat budget without giant overshoot
    const remaining = targetThreat - totalThreat;
    const fit = candidates.filter((c) => c.baseThreat <= remaining * 1.45);
    const pickPool = fit.length > 0 ? fit : candidates;
    const card = rng.pick(pickPool) || pool[0];
    const variant = pickVariant(card, request, rng);
    const subSeed = (seed ^ Math.imul(guard + 1, 0x9e3779b9)) >>> 0;
    const cardSpawns = expandCardToSpawns(card, variant, subSeed, width, height, request.difficultyParams || null);

    const threatGain = card.baseThreat * (variant === 'extra_escort' ? 1.15 : variant === 'faster' ? 1.08 : 1.0);
    selectedCards.push({
      id: card.id,
      variant,
      threat: +threatGain.toFixed(2),
      spawnCount: cardSpawns.reduce((acc, s) => acc + (s.count || 1), 0),
    });
    spawns.push(...cardSpawns);
    totalThreat += threatGain;
    totalDuration += card.duration || 8;
    lastCardId = card.id;

    if (totalDuration >= maxDuration && selectedCards.length >= 2) break;
  }

  return {
    seed,
    stage,
    waveNumber,
    targetThreat: +targetThreat.toFixed(2),
    totalThreat: +totalThreat.toFixed(2),
    totalDuration: +totalDuration.toFixed(1),
    selectedCards,
    spawns,
  };
}
