/**
 * Centralized Wave Progression & Encounter Pattern Configuration (Waves 1-10 + Wave 11+ escalation).
 * Follows 3 core rules:
 *  1. Introduce a new threat or elite variant regularly
 *  2. Escalate combat role, speed & attack pattern (not just HP)
 *  3. Return previously introduced threats in mixed formations & distinct encounter archetypes
 */

export const ENEMY_ROLE_INTROS = {
  scout: { name: 'SCOUT DRONE', role: 'Light Flanker // Aimed Plasma Dart', color: '#42ff9e' },
  swarmer: { name: 'SWARM DRONE', role: 'Sine Formation // Death Scatter', color: '#ff4fd8' },
  charger: { name: 'VIPER', role: 'High-Speed Chaser // Telegraphed Charge', color: '#ff385c' },
  heavy: { name: 'DESTROYER', role: 'Armored Tank // Homing Plasma Cannons', color: '#c084fc' },
  sniper: { name: 'PHANTOM SNIPER', role: 'Long-Range Marksman // Locked Rail Beam', color: '#ef4444' },
  shielded: { name: 'SHIELD CARRIER', role: 'Frontal Aegis Barrier // Flank Weakpoint', color: '#60a5fa' },
  mine_layer: { name: 'MINE LAYER', role: 'Area Denial // Proximity Timed Mines', color: '#f59e0b' },
  bomber: { name: 'BOMBER', role: 'Heavy Payload // Orbital Blast Zones', color: '#fb7185' },
  carrier: { name: 'CARRIER', role: 'Reinforcement Hub // Deploys Support Drones', color: '#f59e0b' },
  artillery: { name: 'NEMESIS ARTILLERY', role: 'Zone Controller // Spiral & Mortar Barrage', color: '#38bdf8' },
  splitter: { name: 'SPLITTER POD', role: 'Twin Cell // Splits Into Swarmers', color: '#e879f9' },
  orbiter: { name: 'ORBITER', role: 'Radial Skirmisher // Encircling Bursts', color: '#ffb838' },
  commander: { name: 'COMMANDER', role: 'Fleet Buffer // Tactical Command Aura', color: '#fde047' },
  phase_enemy: { name: 'PHASE STALKER', role: 'Cloak Shifter // Invulnerable Phase Windows', color: '#a78bfa' },
  mirror_drone: { name: 'MIRROR DRONE', role: 'Holo Decoy // Triple-Spread Volley', color: '#67e8f9' },
  repair_drone: { name: 'REPAIR DRONE', role: 'Support Medic // Regenerates Nearby Fleet', color: '#34d399' },
  burner: { name: 'SOLAR BURNER', role: 'Thermal Hazard // Flame Trail Zones', color: '#fb923c' },
  elite_drone: { name: 'ELITE DRONE', role: 'Upgraded Recon // Rapid Double-Shot Burst', color: '#4ade80' },
  elite_viper: { name: 'ELITE VIPER', role: 'Apex Chaser // Evasive Weave & Two-Stage Dash', color: '#ff2d95' },
  elite_destroyer: { name: 'ELITE DESTROYER', role: 'Shielded Juggernaut // Aegis Barrier & Spread Fire', color: '#d8b4fe' },
};

export const WAVE_CONFIGS = {
  1: {
    wave: 1,
    name: 'FIRST CONTACT',
    encounterType: 'STANDARD',
    announcement: 'NEW THREAT DETECTED // SCOUT DRONES & FRONTAL VANGUARD',
    unlockEnemy: 'scout',
    difficulty: 1.0,
    boss: null,
    enemies: [
      { type: 'swarmer', count: 4, formation: 'v-shape', delay: 0.32, topOnly: true },
      { type: 'shielded', count: 1, delay: 0.7 },
      { type: 'scout', count: 4, formation: 'wall', delay: 0.65, topOnly: true },
      { type: 'heavy', count: 1, delay: 0.95 },
      { type: 'swarmer', count: 4, formation: 'wall', delay: 0.75 },
      { type: 'shielded', count: 1, delay: 0.85 },
    ],
  },
  2: {
    wave: 2,
    name: 'FAST ATTACK',
    encounterType: 'AMBUSH',
    announcement: 'NEW THREAT DETECTED: VIPER // MULTI-VECTOR AMBUSH',
    unlockEnemy: 'charger',
    difficulty: 1.1,
    boss: null,
    enemies: [
      { type: 'charger', count: 2, formation: 'pincer', ambushFlank: true, delay: 0.6 },
      { type: 'scout', count: 3, formation: 'v-shape', delay: 0.7 },
      { type: 'orbiter', count: 3, formation: 'circle', delay: 0.8 },
      { type: 'bomber', count: 2, ambushFlank: true, delay: 0.85 },
      { type: 'charger', count: 2, formation: 'pincer', delay: 0.85 },
    ],
  },
  3: {
    wave: 3,
    name: 'HEAVY ASSAULT',
    encounterType: 'ARMORED',
    announcement: 'WARNING: HEAVY ASSAULT // DESTROYER & FRACTAL MINI-BOSS',
    unlockEnemy: 'heavy',
    difficulty: 1.25,
    boss: 'fractal_warden',
    enemies: [
      { type: 'heavy', count: 1, delay: 0.85 },
      { type: 'mirror_drone', count: 2, delay: 0.9 },
      { type: 'charger', count: 2, formation: 'pincer', delay: 0.95 },
      { type: 'scout', count: 3, formation: 'wall', delay: 0.8 },
    ],
  },
  4: {
    wave: 4,
    name: 'PHANTOM THREAT',
    encounterType: 'SNIPER',
    announcement: 'NEW THREAT DETECTED: PHANTOM SNIPER // RAIL LOCK CORRIDOR',
    unlockEnemy: 'sniper',
    difficulty: 1.35,
    boss: null,
    enemies: [
      { type: 'asteroid', count: 1, delay: 0.45 },
      { type: 'sniper', count: 2, delay: 0.85 },
      { type: 'charger', count: 2, formation: 'pincer', delay: 0.9 },
      { type: 'splitter', count: 3, delay: 0.9 },
      { type: 'artillery', count: 2, delay: 1.0 },
      { type: 'mine_layer', count: 2, delay: 0.95 },
    ],
  },
  5: {
    wave: 5,
    name: 'ELITE ASSAULT',
    encounterType: 'ELITE',
    announcement: 'ELITE ENEMY APPROACHING // ELITE DRONE, CARRIER & VESPER',
    unlockEnemy: 'carrier',
    difficulty: 1.5,
    boss: 'vesper',
    enemies: [
      { type: 'elite-drone', count: 3, delay: 0.85 },
      { type: 'carrier', count: 1, delay: 0.95 },
      { type: 'phase_enemy', count: 2, delay: 0.9 },
      { type: 'charger', count: 2, formation: 'pincer', delay: 0.95 },
    ],
  },
  6: {
    wave: 6,
    name: 'SWARM BREACH',
    encounterType: 'SWARM',
    announcement: 'MULTIPLE HOSTILES DETECTED // SWARM SURGE & MINI-BOSS',
    unlockEnemy: 'swarmer',
    difficulty: 1.65,
    boss: 'swarm_warden',
    enemies: [
      { type: 'swarmer', count: 6, formation: 'v-shape', delay: 0.7 },
      { type: 'commander', count: 1, delay: 0.95 },
      { type: 'burner', count: 2, delay: 0.9 },
      { type: 'artillery', count: 1, delay: 1.05 },
      { type: 'swarmer', count: 5, formation: 'circle', delay: 0.75 },
    ],
  },
  7: {
    wave: 7,
    name: 'MINEFIELD CORRIDOR',
    encounterType: 'HAZARD',
    announcement: 'HAZARD SECTOR // MINE LAYERS, REPAIR NETWORK & APEX HELIX',
    unlockEnemy: 'mine_layer',
    difficulty: 1.8,
    boss: 'helix',
    enemies: [
      { type: 'asteroid', count: 1, delay: 0.5 },
      { type: 'mine_layer', count: 2, delay: 0.85 },
      { type: 'repair_drone', count: 2, delay: 0.9 },
      { type: 'sniper', count: 2, delay: 0.95 },
      { type: 'heavy', count: 1, delay: 1.1 },
    ],
  },
  8: {
    wave: 8,
    name: 'BOMBER REINFORCEMENTS',
    encounterType: 'REINFORCEMENT',
    announcement: 'WARNING: BOMBER WING & ELITE VIPER REINFORCEMENTS INBOUND',
    unlockEnemy: 'bomber',
    difficulty: 1.95,
    boss: null,
    enemies: [
      { type: 'asteroid', count: 2, delay: 0.5 },
      { type: 'elite-viper', count: 1, ambushFlank: true, delay: 0.95 },
      { type: 'bomber', count: 3, delay: 0.9 },
      { type: 'mirror_drone', count: 3, delay: 0.9 },
      { type: 'carrier', count: 2, delay: 0.95 },
      { type: 'burner', count: 3, delay: 1.0 },
      { type: 'phase_enemy', count: 2, delay: 0.95 },
    ],
  },
  9: {
    wave: 9,
    name: 'SHIELD BASTION',
    encounterType: 'SURVIVAL',
    announcement: 'WARNING: HEAVY ASSAULT // SHIELD PHALANX & ELITE DESTROYER',
    unlockEnemy: 'shielded',
    difficulty: 2.1,
    boss: 'bastion_guardian',
    enemies: [
      { type: 'elite-destroyer', count: 1, delay: 1.05 },
      { type: 'shielded', count: 3, delay: 0.9 },
      { type: 'commander', count: 1, delay: 0.95 },
      { type: 'artillery', count: 1, delay: 1.05 },
      { type: 'splitter', count: 2, delay: 0.95 },
      { type: 'burner', count: 2, delay: 0.95 },
    ],
  },
  10: {
    wave: 10,
    name: 'SECTOR CITADEL',
    encounterType: 'BOSS',
    announcement: 'SECTOR BOSS INCOMING // OBLIVION OVERLORD & ROYAL GUARD',
    unlockEnemy: 'elite-destroyer',
    difficulty: 2.35,
    boss: 'oblivion_rail',
    enemies: [
      { type: 'elite-destroyer', count: 1, eliteTitle: 'ROYAL GUARD', delay: 1.0 },
      { type: 'repair_drone', count: 2, delay: 0.9 },
      { type: 'phase_enemy', count: 2, delay: 0.95 },
      { type: 'elite-viper', count: 2, formation: 'pincer', delay: 0.95 },
    ],
  },
};

const CYCLE_PATTERNS = [
  'AMBUSH',
  'SWARM',
  'SNIPER',
  'ARMORED',
  'ELITE',
  'HAZARD',
  'REINFORCEMENT',
  'SURVIVAL',
];

const LATE_WAVE_POOLS = [
  {
    name: 'VIPER PHANTOM AMBUSH',
    announcement: 'ELITE ENEMY APPROACHING // TWO-STAGE VIPERS & PHANTOM SNIPERS',
    enemies: [
      { type: 'elite-viper', count: 2, ambushFlank: true, delay: 0.85 },
      { type: 'sniper', count: 3, delay: 0.9 },
      { type: 'mirror_drone', count: 3, delay: 0.85 },
      { type: 'phase_enemy', count: 2, delay: 0.9 },
    ],
  },
  {
    name: 'ARMORED AEGIS FLEET',
    announcement: 'WARNING: HEAVY ASSAULT // ELITE DESTROYERS & SHIELD SUPPORT',
    enemies: [
      { type: 'elite-destroyer', count: 2, delay: 1.05 },
      { type: 'repair_drone', count: 2, delay: 0.9 },
      { type: 'shielded', count: 3, delay: 0.9 },
      { type: 'commander', count: 1, delay: 0.95 },
    ],
  },
  {
    name: 'DEMOLITION MINE SWARM',
    announcement: 'MULTIPLE HOSTILES DETECTED // CARRIERS, BOMBERS & MINE GRIDS',
    enemies: [
      { type: 'bomber', count: 3, delay: 0.85 },
      { type: 'mine_layer', count: 2, delay: 0.9 },
      { type: 'carrier', count: 2, delay: 0.85 },
      { type: 'splitter', count: 3, delay: 0.85 },
      { type: 'swarmer', count: 6, formation: 'v-shape', delay: 0.7 },
    ],
  },
  {
    name: 'THERMAL ARTILLERY SIEGE',
    announcement: 'WARNING: HEAVY ASSAULT // NEMESIS ARTILLERY & SOLAR BURNERS',
    enemies: [
      { type: 'artillery', count: 2, isElite: true, eliteTitle: 'NEMESIS SIEGE', delay: 1.0 },
      { type: 'burner', count: 3, delay: 0.85 },
      { type: 'elite-drone', count: 3, delay: 0.8 },
      { type: 'orbiter', count: 3, formation: 'circle', delay: 0.9 },
    ],
  },
  {
    name: 'SPECTRAL MIRAGE VANGUARD',
    announcement: 'ELITE ENEMY APPROACHING // PHASE CLOAKERS & MIRROR SWARMS',
    enemies: [
      { type: 'phase_enemy', count: 3, isElite: true, eliteTitle: 'VOID STALKER', delay: 0.9 },
      { type: 'mirror_drone', count: 3, delay: 0.85 },
      { type: 'elite-viper', count: 2, formation: 'pincer', delay: 0.9 },
      { type: 'sniper', count: 2, delay: 0.95 },
    ],
  },
];

/**
 * Resolve wave configuration by wave number (explicit 1-10 configs, escalating 11+ cycles).
 * @param {number} waveNumber
 */
export function getWaveConfig(waveNumber) {
  const w = Math.max(1, Math.floor(Number(waveNumber) || 1));
  if (WAVE_CONFIGS[w]) {
    return {
      ...WAVE_CONFIGS[w],
      enemies: WAVE_CONFIGS[w].enemies.map((e) => ({ ...e })),
    };
  }
  const template = LATE_WAVE_POOLS[(w - 11) % LATE_WAVE_POOLS.length];
  const pattern = CYCLE_PATTERNS[(w - 1) % CYCLE_PATTERNS.length];
  const isBoss = (w % 3 === 0) || w % 10 === 5 || w % 10 === 7 || w % 10 === 0;
  return {
    wave: w,
    name: template.name,
    encounterType: isBoss ? 'BOSS' : pattern,
    announcement: isBoss
      ? `SECTOR BOSS INCOMING // WAVE ${w} ${template.name}`
      : template.announcement,
    unlockEnemy: null,
    difficulty: Math.round((1 + w * 0.14) * 100) / 100,
    boss: isBoss ? 'sector_boss' : null,
    enemies: template.enemies.map((e) => ({ ...e })),
  };
}
