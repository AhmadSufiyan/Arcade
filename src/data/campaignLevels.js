/**
 * Complete 50-Level Campaign Configuration across 10 Sectors (Levels 1-50).
 * Data-driven schema validated by LevelManager & test-level-configs.mjs.
 */

export const WORLDS = [
  {
    world: 1,
    name: 'THE DRIFT PLAINS',
    subtitle: 'Outer Frontier & Orbital Ruins',
    log: 'COMMS LOG: Outer beacons fell silent 48h ago. Sweep the debris belt and re-establish telemetry.',
    accent: '#43eaff',
    bgTint: '#0d2c48',
    levels: [1, 10],
  },
  {
    world: 2,
    name: 'THE VOID SPIRES',
    subtitle: 'Nebula Rift & Asteroid Channels',
    log: 'COMMS LOG: Dark-matter spires distort long-range sensors. Expect stealth scouts and mining arrays.',
    accent: '#818cf8',
    bgTint: '#1f1646',
    levels: [11, 20],
  },
  {
    world: 3,
    name: 'THE NEBULA WASTES',
    subtitle: 'Shattered Moon & Deep Rift',
    log: 'COMMS LOG: Ghost echoes haunt the shattered lunar arc. Watch for phase decoys and rift surges.',
    accent: '#c084fc',
    bgTint: '#31124a',
    levels: [21, 30],
  },
  {
    world: 4,
    name: 'THE CHRONO EXPANSE',
    subtitle: 'Quantum Forge & Solar Inferno',
    log: 'COMMS LOG: Solar flarestorms supercharge enemy reactors. Keep thruster heat low and push inward.',
    accent: '#fbbf24',
    bgTint: '#3b1d0e',
    levels: [31, 40],
  },
  {
    world: 5,
    name: 'THE AETHER CORE',
    subtitle: 'AETHER Expanse & Final Citadel',
    log: 'COMMS LOG: AETHER Prime controls the central lattice. Fleet signatures converging—break the core.',
    accent: '#ff3df2',
    bgTint: '#2b0f3e',
    levels: [41, 50],
  },
];

export const SECTORS = [
  {
    sector: 1,
    name: 'Outer Frontier',
    environment: 'outer-frontier',
    levels: [1, 5],
    boss: 'frontier_guardian',
    log: 'Orbital relay offline — clear Frontier patrols and pierce the outer blockade.',
  },
  {
    sector: 2,
    name: 'Nebula Rift',
    environment: 'nebula-rift',
    levels: [6, 10],
    boss: 'rift_hunter',
    log: 'Dense ion clouds mask stealth wings — disrupt Rift Hunter tracking.',
  },
  {
    sector: 3,
    name: 'Dead Zone',
    environment: 'dead-zone',
    levels: [11, 15],
    boss: 'void_colossus',
    log: 'Derelict dreadnought hulls drift through gravity wells — break the barricade.',
  },
  {
    sector: 4,
    name: 'Alien Armada',
    environment: 'alien-armada',
    levels: [16, 20],
    boss: 'armada_commander',
    log: 'Forward strike fleets mobilize — intercept carriers before encirclement.',
  },
  {
    sector: 5,
    name: 'Shattered Moon',
    environment: 'shattered-moon',
    levels: [21, 25],
    boss: 'moonbreaker',
    log: 'Lunar fragments orbit an unstable core — watch for phase mirror decoys.',
  },
  {
    sector: 6,
    name: 'Void Dimension',
    environment: 'void-dimension',
    levels: [26, 30],
    boss: 'dimension_breaker',
    log: 'Subspace fractures distort targeting — hold steady against dimensional echoes.',
  },
  {
    sector: 7,
    name: 'Bio-Mechanical Graveyard',
    environment: 'bio-graveyard',
    levels: [31, 35],
    boss: 'graveyard_engine',
    log: 'Salvaged hulls fuse with hive drones — purge the Graveyard Engine.',
  },
  {
    sector: 8,
    name: 'Solar Inferno',
    environment: 'solar-inferno',
    levels: [36, 40],
    boss: 'solar_devourer',
    log: 'Corona plasma superheats hulls — weave through solar flare corridors.',
  },
  {
    sector: 9,
    name: 'AETHER Expanse',
    environment: 'aether-expanse',
    levels: [41, 45],
    boss: 'aether_warden',
    log: 'Quantum sentinels guard the inner ring — shatter AETHER Warden defenses.',
  },
  {
    sector: 10,
    name: 'AETHER Core',
    environment: 'aether-core',
    levels: [46, 50],
    boss: 'aether_prime',
    log: 'Final approach to AETHER Prime — end the invasion and liberate the core.',
  },
];

/**
 * Returns structured narrative transmission metadata for a given wave or campaign level (1-50+).
 * Cycles sector flavor gracefully in Endless waves beyond 50.
 * @param {number} waveOrLevel
 */
export function getSectorBriefing(waveOrLevel = 1) {
  const raw = Math.max(1, Math.floor(Number(waveOrLevel) || 1));
  const wrappedLevel = ((raw - 1) % 50) + 1;
  const worldObj = WORLDS.find((w) => wrappedLevel >= w.levels[0] && wrappedLevel <= w.levels[1]) || WORLDS[0];
  const sectorObj = SECTORS.find((s) => wrappedLevel >= s.levels[0] && wrappedLevel <= s.levels[1]) || SECTORS[0];
  return {
    level: raw,
    world: worldObj,
    sector: sectorObj,
    transmission: sectorObj.log || worldObj.log,
    worldLog: worldObj.log,
  };
}

const LEVEL_SPECS = [
  // Sector 1: Outer Frontier (L1-5)
  { id: 1, name: 'Frontier Awakening', diff: 'intro', enemies: [['drone', 4]], haz: [], boss: null, reward: { credits: 100, unlocks: [], milestone: 'First-clear credits' } },
  { id: 2, name: 'Viper Perimeter', diff: 'easy', enemies: [['drone', 4], ['viper', 2]], haz: [], boss: null, reward: { credits: 120, unlocks: ['codex:viper'], milestone: 'Viper codex' } },
  { id: 3, name: 'Wing Formations', diff: 'easy', enemies: [['drone', 5], ['swarm_drone', 4]], haz: [], boss: null, reward: { credits: 140, unlocks: [], milestone: 'First run-upgrade choice' } },
  { id: 4, name: 'Asteroid Belt Lanes', diff: 'easy', enemies: [['viper', 3], ['drone', 4]], haz: ['asteroid'], boss: null, reward: { credits: 160, unlocks: [], milestone: 'Dash mastery bonus' } },
  { id: 5, name: 'Frontier Guardian', diff: 'boss', enemies: [['drone', 3]], haz: [], boss: 'frontier_guardian', reward: { credits: 300, unlocks: ['weapon:pulse_shot'], milestone: 'Pulse Shot unlock' } },

  // Sector 2: Nebula Rift (L6-10)
  { id: 6, name: 'Phantom Sightline', diff: 'normal', enemies: [['drone', 4], ['phantom', 2]], haz: [], boss: null, reward: { credits: 180, unlocks: ['codex:phantom'], milestone: 'Phantom codex' } },
  { id: 7, name: 'Swarm Convergence', diff: 'normal', enemies: [['swarm_drone', 6], ['viper', 3]], haz: [], boss: null, reward: { credits: 200, unlocks: [], milestone: 'Swarm-clearing upgrade' } },
  { id: 8, name: 'Minefield Corridor', diff: 'normal', enemies: [['mine_layer', 2], ['drone', 5]], haz: [], boss: null, reward: { credits: 220, unlocks: ['cosmetic:mine_detector'], milestone: 'Mine detector cosmetic' } },
  { id: 9, name: 'Crossfire Crossing', diff: 'normal', enemies: [['viper', 3, true], ['phantom', 2]], haz: [], boss: null, reward: { credits: 240, unlocks: [], milestone: 'Upgrade choice' } },
  { id: 10, name: 'Rift Hunter', diff: 'boss', enemies: [['swarm_drone', 4]], haz: [], boss: 'rift_hunter', reward: { credits: 420, unlocks: ['perk:phase_shield'], milestone: 'Phase Shield unlock' } },

  // Sector 3: Dead Zone (L11-15)
  { id: 11, name: 'Heavy Blockade', diff: 'hard', enemies: [['juggernaut', 2], ['drone', 5]], haz: [], boss: null, reward: { credits: 260, unlocks: [], milestone: 'Heavy-target bonus' } },
  { id: 12, name: 'Escape Denied', diff: 'hard', enemies: [['mine_layer', 2], ['viper', 4]], haz: [], boss: null, reward: { credits: 280, unlocks: [], milestone: 'Defensive upgrade' } },
  { id: 13, name: 'Gravity Wells', diff: 'hard', enemies: [['phantom', 2], ['juggernaut', 2]], haz: ['gravity_pulse'], boss: null, reward: { credits: 300, unlocks: ['ability:gravity_bomb'], milestone: 'Gravity Bomb unlock' } },
  { id: 14, name: 'Darkness Protocol', diff: 'hard', enemies: [['juggernaut', 1, true], ['phantom', 2], ['viper', 3]], haz: ['scan_beam'], boss: null, reward: { credits: 320, unlocks: ['skin:cobalt'], milestone: 'Gravity skin' } },
  { id: 15, name: 'Void Colossus', diff: 'boss', enemies: [['swarm_drone', 4], ['juggernaut', 1]], haz: ['gravity_pulse'], boss: 'void_colossus', reward: { credits: 550, unlocks: ['ability:gravity_bomb_plus'], milestone: 'Gravity Bomb enhancement' } },

  // Sector 4: Alien Armada (L16-20)
  { id: 16, name: 'Flanking Wings', diff: 'hard', enemies: [['drone', 5], ['viper', 4]], haz: [], boss: null, reward: { credits: 340, unlocks: ['codex:armada'], milestone: 'Fighter intel' } },
  { id: 17, name: 'Bomber Wing', diff: 'hard', enemies: [['bomber', 3], ['phantom', 2]], haz: [], boss: null, reward: { credits: 360, unlocks: [], milestone: 'Weapon upgrade' } },
  { id: 18, name: 'Reinforcement Loop', diff: 'hard', enemies: [['carrier', 2], ['swarm_drone', 6]], haz: [], boss: null, reward: { credits: 380, unlocks: ['weapon:chain_lightning'], milestone: 'Chain Lightning unlock' } },
  { id: 19, name: 'Command Network', diff: 'hard', enemies: [['commander', 2, true], ['bomber', 3]], haz: [], boss: null, reward: { credits: 400, unlocks: [], milestone: 'Chain Lightning enhancement' } },
  { id: 20, name: 'Armada Commander', diff: 'boss', enemies: [['carrier', 1], ['swarm_drone', 5]], haz: [], boss: 'armada_commander', reward: { credits: 700, unlocks: ['ship:striker'], milestone: 'Striker ship unlock' } },

  // Sector 5: Shattered Moon (L21-25)
  { id: 21, name: 'Phase Shift Ridge', diff: 'very_hard', enemies: [['phase_enemy', 3], ['drone', 5]], haz: [], boss: null, reward: { credits: 420, unlocks: [], milestone: 'Phase weapon upgrade' } },
  { id: 22, name: 'Mirror Mirage', diff: 'very_hard', enemies: [['mirror_drone', 4], ['viper', 3]], haz: [], boss: null, reward: { credits: 440, unlocks: ['cosmetic:mirror_hunter'], milestone: 'Mirror hunter cosmetic' } },
  { id: 23, name: 'Debris Drift', diff: 'very_hard', enemies: [['juggernaut', 2], ['mine_layer', 3]], haz: ['meteor'], boss: null, reward: { credits: 460, unlocks: [], milestone: 'Navigation bonus' } },
  { id: 24, name: 'Rotating Hazards', diff: 'very_hard', enemies: [['phase_enemy', 2, true], ['mirror_drone', 3], ['bomber', 2]], haz: ['scan_beam'], boss: null, reward: { credits: 480, unlocks: [], milestone: 'Upgrade choice' } },
  { id: 25, name: 'Moonbreaker', diff: 'boss', enemies: [['mirror_drone', 3], ['shield_carrier', 1]], haz: ['meteor'], boss: 'moonbreaker', reward: { credits: 850, unlocks: ['ability:time_surge'], milestone: 'Time Surge unlock' } },

  // Sector 6: Void Dimension (L26-30)
  { id: 26, name: 'Interrupted Aim', diff: 'very_hard', enemies: [['phase_enemy', 3], ['phantom', 3]], haz: ['gravity_pulse'], boss: null, reward: { credits: 500, unlocks: [], milestone: 'Time Surge enhancement' } },
  { id: 27, name: 'Decoy Matrix', diff: 'very_hard', enemies: [['mirror_drone', 4], ['swarm_drone', 7]], haz: [], boss: null, reward: { credits: 520, unlocks: [], milestone: 'Precision upgrade' } },
  { id: 28, name: 'Titan Vanguards', diff: 'very_hard', enemies: [['juggernaut', 2, true], ['viper', 4]], haz: [], boss: null, reward: { credits: 540, unlocks: ['badge:elite_hunter'], milestone: 'Elite hunter emblem' } },
  { id: 29, name: 'Gravity Shift Chaos', diff: 'very_hard', enemies: [['phase_enemy', 2, true], ['nemesis', 2], ['phantom', 2]], haz: ['gravity_pulse'], boss: null, reward: { credits: 560, unlocks: [], milestone: 'Upgrade choice' } },
  { id: 30, name: 'Dimension Breaker', diff: 'boss', enemies: [['mirror_drone', 3], ['phase_enemy', 2]], haz: ['gravity_pulse'], boss: 'dimension_breaker', reward: { credits: 1000, unlocks: ['ship:phantom'], milestone: 'Phantom ship unlock' } },

  // Sector 7: Bio-Mechanical Graveyard (L31-35)
  { id: 31, name: 'Repair Protocol', diff: 'very_hard', enemies: [['repair_drone', 3], ['juggernaut', 2]], haz: [], boss: null, reward: { credits: 580, unlocks: ['codex:repair_drone'], milestone: 'Repair drone intel' } },
  { id: 32, name: 'Aegis Convoy', diff: 'very_hard', enemies: [['shield_carrier', 3], ['viper', 4]], haz: [], boss: null, reward: { credits: 600, unlocks: [], milestone: 'Shield-breaker upgrade' } },
  { id: 33, name: 'Spore Splitters', diff: 'very_hard', enemies: [['splitter', 4], ['swarm_drone', 7]], haz: [], boss: null, reward: { credits: 620, unlocks: [], milestone: 'Area-damage upgrade' } },
  { id: 34, name: 'Support Convergence', diff: 'very_hard', enemies: [['repair_drone', 3], ['phantom', 3], ['commander', 1, true]], haz: [], boss: null, reward: { credits: 640, unlocks: [], milestone: 'Upgrade choice' } },
  { id: 35, name: 'Graveyard Engine', diff: 'boss', enemies: [['repair_drone', 2], ['splitter', 3]], haz: ['scan_beam'], boss: 'graveyard_engine', reward: { credits: 1150, unlocks: ['weapon:repair_breaker'], milestone: 'Repair-breaker weapon mod' } },

  // Sector 8: Solar Inferno (L36-40)
  { id: 36, name: 'Thermal Surge', diff: 'extreme', enemies: [['burner', 4], ['viper', 4]], haz: [], boss: null, reward: { credits: 660, unlocks: [], milestone: 'Heat resistance upgrade' } },
  { id: 37, name: 'Bastion Behind Fire', diff: 'extreme', enemies: [['bomber', 4], ['shield_carrier', 3]], haz: [], boss: null, reward: { credits: 680, unlocks: ['skin:crimson'], milestone: 'Solar weapon skin' } },
  { id: 38, name: 'Chain Detonation', diff: 'extreme', enemies: [['swarm_drone', 8], ['splitter', 4]], haz: [], boss: null, reward: { credits: 700, unlocks: [], milestone: 'Area-damage enhancement' } },
  { id: 39, name: 'Solar Flare Storm', diff: 'extreme', enemies: [['commander', 2, true], ['burner', 4], ['phantom', 2]], haz: ['scan_beam'], boss: null, reward: { credits: 720, unlocks: [], milestone: 'Upgrade choice' } },
  { id: 40, name: 'Solar Devourer', diff: 'boss', enemies: [['burner', 3], ['bomber', 2]], haz: ['scan_beam'], boss: 'solar_devourer', reward: { credits: 1350, unlocks: ['ship:tank'], milestone: 'Tank ship unlock' } },

  // Sector 9: AETHER Expanse (L41-45)
  { id: 41, name: 'Untargetable Support', diff: 'extreme', enemies: [['phase_enemy', 4], ['repair_drone', 3]], haz: [], boss: null, reward: { credits: 750, unlocks: ['codex:aether'], milestone: 'AETHER data' } },
  { id: 42, name: 'Illusion Bastion', diff: 'extreme', enemies: [['mirror_drone', 4], ['shield_carrier', 3], ['nemesis', 2]], haz: [], boss: null, reward: { credits: 780, unlocks: [], milestone: 'Advanced weapon choice' } },
  { id: 43, name: 'Armada Cascade', diff: 'extreme', enemies: [['commander', 2, true], ['splitter', 4], ['carrier', 2]], haz: [], boss: null, reward: { credits: 810, unlocks: [], milestone: 'Advanced Dash upgrade' } },
  { id: 44, name: 'Apex Convergence', diff: 'extreme', enemies: [['juggernaut', 2, true], ['phantom', 2, true], ['burner', 3]], haz: ['gravity_pulse'], boss: null, reward: { credits: 840, unlocks: [], milestone: 'Upgrade choice' } },
  { id: 45, name: 'Aether Warden', diff: 'boss', enemies: [['shield_carrier', 2], ['phase_enemy', 2, true]], haz: ['scan_beam'], boss: 'aether_warden', reward: { credits: 1600, unlocks: ['weapon:aether_plus'], milestone: 'AETHER weapon enhancement' } },

  // Sector 10: AETHER Core (L46-50)
  { id: 46, name: 'Nightmare Matrix', diff: 'nightmare', enemies: [['nemesis', 3], ['bomber', 3], ['viper', 4, true]], haz: ['scan_beam'], boss: null, reward: { credits: 880, unlocks: ['mode:nightmare'], milestone: 'Nightmare access' } },
  { id: 47, name: 'Target Priority Apex', diff: 'nightmare', enemies: [['juggernaut', 2, true], ['phantom', 3], ['carrier', 2], ['repair_drone', 2]], haz: [], boss: null, reward: { credits: 920, unlocks: [], milestone: 'Legendary upgrade choice' } },
  { id: 48, name: 'Sentinel Gauntlet', diff: 'nightmare', enemies: [['juggernaut', 1, true], ['shield_carrier', 2, true], ['commander', 1, true], ['nemesis', 2]], haz: ['gravity_pulse'], boss: null, reward: { credits: 960, unlocks: ['key:core_access'], milestone: 'Core access key' } },
  { id: 49, name: 'Reactor Defense', diff: 'nightmare', enemies: [['phase_enemy', 3, true], ['burner', 4], ['splitter', 4], ['mirror_drone', 3]], haz: ['meteor', 'scan_beam'], boss: null, reward: { credits: 1000, unlocks: [], milestone: 'Final upgrade choice' } },
  { id: 50, name: 'AETHER PRIME', diff: 'boss', enemies: [['juggernaut', 1, true], ['repair_drone', 2], ['swarm_drone', 6]], haz: ['scan_beam', 'gravity_pulse'], boss: 'aether_prime', reward: { credits: 2500, unlocks: ['skin:void', 'mode:endless_plus'], milestone: 'Overdrive skin & Endless+' } },
];

export const CAMPAIGN_LEVELS = LEVEL_SPECS.map((spec) => {
  const sectorObj = SECTORS.find((s) => spec.id >= s.levels[0] && spec.id <= s.levels[1]) || SECTORS[0];
  const threatBudget = Math.round(10 + spec.id * 1.45);
  const subWaves = spec.boss
    ? [
        {
          duration: 35,
          threatBudget,
          enemies: spec.enemies.map(([type, count, isElite]) => ({
            type,
            count,
            isElite: Boolean(isElite),
            maxAlive: Math.max(2, count + 2),
          })),
        },
      ]
    : [
        {
          duration: 28 + Math.min(20, Math.floor(spec.id * 0.4)),
          threatBudget,
          enemies: spec.enemies.map(([type, count, isElite]) => ({
            type,
            count,
            isElite: Boolean(isElite),
            maxAlive: Math.max(3, count + 3),
          })),
        },
      ];

  const worldObj = WORLDS.find((w) => spec.id >= w.levels[0] && spec.id <= w.levels[1]) || WORLDS[0];
  return {
    id: spec.id,
    world: worldObj.world,
    worldName: worldObj.name,
    sector: sectorObj.sector,
    sectorName: sectorObj.name,
    sectorLog: sectorObj.log,
    worldLog: worldObj.log,
    name: spec.name,
    environment: sectorObj.environment,
    difficulty: spec.diff,
    waves: subWaves,
    hazards: [...spec.haz],
    boss: spec.boss,
    rewards: {
      firstClearCredits: spec.reward.credits,
      replayCredits: Math.round(spec.reward.credits * 0.35),
      unlocks: [...spec.reward.unlocks],
      milestone: spec.reward.milestone,
    },
  };
});

export function validateCampaignLevels(levels = CAMPAIGN_LEVELS) {
  if (!Array.isArray(levels) || levels.length !== 50) {
    throw new Error(`Campaign must contain exactly 50 levels, found ${levels?.length}`);
  }
  const seen = new Set();
  for (let i = 0; i < levels.length; i++) {
    const lvl = levels[i];
    const expectedId = i + 1;
    if (lvl.id !== expectedId || seen.has(lvl.id)) {
      throw new Error(`Invalid level ordering/id at index ${i}: ${lvl.id}`);
    }
    seen.add(lvl.id);
    const isEveryFifth = expectedId % 5 === 0;
    if (isEveryFifth && !lvl.boss) {
      throw new Error(`Level ${expectedId} must have a sector boss`);
    }
    if (!isEveryFifth && lvl.boss) {
      throw new Error(`Non-milestone level ${expectedId} should not have a boss`);
    }
    if (!Array.isArray(lvl.waves) || lvl.waves.length === 0) {
      throw new Error(`Level ${expectedId} missing waves config`);
    }
    if (!lvl.rewards || typeof lvl.rewards.firstClearCredits !== 'number') {
      throw new Error(`Level ${expectedId} missing reward credits`);
    }
  }
  return true;
}
