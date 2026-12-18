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
    difficulty: 1.05,
    boss: null,
    enemies: [
      { type: 'swarmer', count: 5, formation: 'v-shape', delay: 0.42, topOnly: true },
      { type: 'shielded', count: 1, delay: 0.85 },
      { type: 'scout', count: 4, formation: 'wall', delay: 0.78, topOnly: true },
      { type: 'heavy', count: 1, delay: 1.05 },
      { type: 'swarmer', count: 4, formation: 'wall', delay: 0.88 },
      { type: 'scout', count: 3, formation: 'v-shape', delay: 0.92 },
    ],
  },
  2: {
    wave: 2,
    name: 'FAST ATTACK',
    encounterType: 'AMBUSH',
    announcement: 'NEW THREAT DETECTED: VIPER // MULTI-VECTOR AMBUSH',
    unlockEnemy: 'charger',
    difficulty: 1.15,
    boss: null,
    enemies: [
      { type: 'charger', count: 3, formation: 'pincer', ambushFlank: true, delay: 0.55 },
      { type: 'scout', count: 4, formation: 'v-shape', delay: 0.65 },
      { type: 'orbiter', count: 3, formation: 'circle', delay: 0.75 },
      { type: 'bomber', count: 2, ambushFlank: true, delay: 0.82 },
      { type: 'charger', count: 2, formation: 'pincer', delay: 0.85 },
    ],
  },
  3: {
    wave: 3,
    name: 'HEAVY ASSAULT',
    encounterType: 'ARMORED',
    announcement: 'WARNING: HEAVY ASSAULT // DESTROYER & FRACTAL MINI-BOSS',
    unlockEnemy: 'heavy',
    difficulty: 1.3,
    boss: 'fractal_warden',
    enemies: [
      { type: 'heavy', count: 1, delay: 0.80 },
      { type: 'mirror_drone', count: 2, delay: 0.85 },
      { type: 'charger', count: 3, formation: 'pincer', delay: 0.90 },
      { type: 'scout', count: 4, formation: 'wall', delay: 0.75 },
    ],
  },
  4: {
    wave: 4,
    name: 'PHANTOM THREAT',
    encounterType: 'SNIPER',
    announcement: 'NEW THREAT DETECTED: PHANTOM SNIPER // RAIL LOCK CORRIDOR',
    unlockEnemy: 'sniper',
    difficulty: 1.42,
    boss: null,
    enemies: [
      { type: 'asteroid', count: 1, delay: 0.45 },
      { type: 'sniper', count: 3, delay: 0.80 },
      { type: 'charger', count: 3, formation: 'pincer', delay: 0.85 },
      { type: 'splitter', count: 3, delay: 0.85 },
      { type: 'artillery', count: 2, delay: 0.95 },
      { type: 'mine_layer', count: 2, delay: 0.90 },
    ],
  },
  5: {
    wave: 5,
    name: 'ELITE ASSAULT',
    encounterType: 'ELITE',
    announcement: 'ELITE ENEMY APPROACHING // ELITE DRONE, CARRIER & VESPER',
    unlockEnemy: 'carrier',
    difficulty: 1.58,
    boss: 'vesper',
    enemies: [
      { type: 'elite-drone', count: 3, delay: 0.80 },
      { type: 'carrier', count: 2, delay: 0.90 },
      { type: 'phase_enemy', count: 2, delay: 0.85 },
      { type: 'charger', count: 3, formation: 'pincer', delay: 0.90 },
    ],
  },
  6: {
    wave: 6,
    name: 'SWARM BREACH',
    encounterType: 'SWARM',
    announcement: 'MULTIPLE HOSTILES DETECTED // SWARM SURGE & MINI-BOSS',
    unlockEnemy: 'swarmer',
    difficulty: 1.72,
    boss: 'swarm_warden',
    enemies: [
      { type: 'swarmer', count: 7, formation: 'v-shape', delay: 0.65 },
      { type: 'commander', count: 1, delay: 0.90 },
      { type: 'burner', count: 3, delay: 0.85 },
      { type: 'artillery', count: 1, delay: 1.0 },
      { type: 'swarmer', count: 5, formation: 'circle', delay: 0.72 },
    ],
  },
  7: {
    wave: 7,
    name: 'MINEFIELD CORRIDOR',
    encounterType: 'HAZARD',
    announcement: 'HAZARD SECTOR // MINE LAYERS, REPAIR NETWORK & APEX HELIX',
    unlockEnemy: 'mine_layer',
    difficulty: 1.88,
    boss: 'helix',
    enemies: [
      { type: 'asteroid', count: 1, delay: 0.5 },
      { type: 'mine_layer', count: 3, delay: 0.82 },
      { type: 'repair_drone', count: 2, delay: 0.88 },
      { type: 'sniper', count: 3, delay: 0.90 },
      { type: 'heavy', count: 1, delay: 1.05 },
    ],
  },
  8: {
    wave: 8,
    name: 'BOMBER REINFORCEMENTS',
    encounterType: 'REINFORCEMENT',
    announcement: 'WARNING: BOMBER WING & ELITE VIPER REINFORCEMENTS INBOUND',
    unlockEnemy: 'bomber',
    difficulty: 2.02,
    boss: null,
    enemies: [
      { type: 'asteroid', count: 2, delay: 0.5 },
      { type: 'elite-viper', count: 2, ambushFlank: true, delay: 0.90 },
      { type: 'bomber', count: 3, delay: 0.88 },
      { type: 'mirror_drone', count: 3, delay: 0.88 },
      { type: 'carrier', count: 2, delay: 0.92 },
      { type: 'burner', count: 3, delay: 0.95 },
      { type: 'phase_enemy', count: 2, delay: 0.92 },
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
 * Balanced 50-Wave Pacing Table using Relay Squads (maxConcurrent 4-8) + compact quotas (22-48).
 * Extended cleanly for Endless+ (51+) via getWaveSpawnSpec(wave).
 */
export const WAVE_SPAWN_TABLE = [
  { wave: 1, quota: 24, maxConcurrent: 5, interval: 1.55, speed: 1.02, mix: { scout: 78, fast: 18, elite: 4, special: 0 }, pattern: 'lanes', isBreather: false },
  { wave: 2, quota: 26, maxConcurrent: 5, interval: 1.45, speed: 1.04, mix: { scout: 72, fast: 20, elite: 6, special: 2 }, pattern: 'v-lanes', isBreather: false },
  { wave: 3, quota: 28, maxConcurrent: 6, interval: 1.35, speed: 1.07, mix: { scout: 65, fast: 22, elite: 10, special: 3 }, pattern: 'burst', isBreather: false },
  { wave: 4, quota: 30, maxConcurrent: 6, interval: 1.30, speed: 1.08, mix: { scout: 60, fast: 24, elite: 12, special: 4 }, pattern: 'opposite-lanes', isBreather: false },
  { wave: 5, quota: 32, maxConcurrent: 6, interval: 1.25, speed: 1.10, mix: { scout: 55, fast: 25, elite: 14, special: 6 }, pattern: 'formation-support', isBreather: false },
  { wave: 6, quota: 28, maxConcurrent: 5, interval: 1.45, speed: 1.06, mix: { scout: 55, fast: 25, elite: 12, special: 8 }, pattern: 'breather', isBreather: true },
  { wave: 7, quota: 34, maxConcurrent: 6, interval: 1.20, speed: 1.12, mix: { scout: 48, fast: 28, elite: 16, special: 8 }, pattern: 'mixed-formation', isBreather: false },
  { wave: 8, quota: 36, maxConcurrent: 6, interval: 1.15, speed: 1.13, mix: { scout: 42, fast: 28, elite: 20, special: 10 }, pattern: 'lane-elite', isBreather: false },
  { wave: 9, quota: 35, maxConcurrent: 6, interval: 1.20, speed: 1.12, mix: { scout: 45, fast: 30, elite: 18, special: 7 }, pattern: 'burst-directed', isBreather: false },
  { wave: 10, quota: 38, maxConcurrent: 6, interval: 1.15, speed: 1.15, mix: { scout: 40, fast: 30, elite: 20, special: 10 }, pattern: 'act1-climax', isBreather: false },
  { wave: 11, quota: 32, maxConcurrent: 6, interval: 1.30, speed: 1.12, mix: { scout: 40, fast: 30, elite: 20, special: 10 }, pattern: 'breather', isBreather: true },
  { wave: 12, quota: 35, maxConcurrent: 6, interval: 1.20, speed: 1.15, mix: { scout: 35, fast: 30, elite: 25, special: 10 }, pattern: 'dual-lane', isBreather: false },
  { wave: 13, quota: 36, maxConcurrent: 7, interval: 1.15, speed: 1.15, mix: { scout: 30, fast: 30, elite: 28, special: 12 }, pattern: 'formation-support', isBreather: false },
  { wave: 14, quota: 38, maxConcurrent: 7, interval: 1.10, speed: 1.18, mix: { scout: 28, fast: 30, elite: 30, special: 12 }, pattern: 'opposite-directed', isBreather: false },
  { wave: 15, quota: 40, maxConcurrent: 7, interval: 1.05, speed: 1.18, mix: { scout: 25, fast: 28, elite: 32, special: 15 }, pattern: 'dense-formation', isBreather: false },
  { wave: 16, quota: 34, maxConcurrent: 6, interval: 1.25, speed: 1.15, mix: { scout: 25, fast: 25, elite: 30, special: 20 }, pattern: 'breather', isBreather: true },
  { wave: 17, quota: 38, maxConcurrent: 7, interval: 1.00, speed: 1.20, mix: { scout: 22, fast: 28, elite: 35, special: 15 }, pattern: 'sawtooth', isBreather: false },
  { wave: 18, quota: 40, maxConcurrent: 7, interval: 0.95, speed: 1.20, mix: { scout: 20, fast: 25, elite: 38, special: 17 }, pattern: 'complex-formation', isBreather: false },
  { wave: 19, quota: 42, maxConcurrent: 7, interval: 0.92, speed: 1.22, mix: { scout: 18, fast: 25, elite: 40, special: 17 }, pattern: 'elite-push', isBreather: false },
  { wave: 20, quota: 44, maxConcurrent: 7, interval: 0.90, speed: 1.25, mix: { scout: 15, fast: 25, elite: 40, special: 20 }, pattern: 'act2-climax', isBreather: false },

  // Act 2 -> Act 3 Mastery (Waves 21-40)
  { wave: 21, quota: 36, maxConcurrent: 6, interval: 1.15, speed: 1.22, mix: { scout: 18, fast: 25, elite: 37, special: 20 }, pattern: 'breather', isBreather: true },
  { wave: 22, quota: 40, maxConcurrent: 7, interval: 1.05, speed: 1.24, mix: { scout: 16, fast: 26, elite: 38, special: 20 }, pattern: 'dual-lane', isBreather: false },
  { wave: 23, quota: 42, maxConcurrent: 7, interval: 1.00, speed: 1.25, mix: { scout: 15, fast: 25, elite: 40, special: 20 }, pattern: 'opposite-directed', isBreather: false },
  { wave: 24, quota: 44, maxConcurrent: 7, interval: 0.95, speed: 1.26, mix: { scout: 14, fast: 24, elite: 40, special: 22 }, pattern: 'dense-formation', isBreather: false },
  { wave: 25, quota: 45, maxConcurrent: 7, interval: 0.92, speed: 1.28, mix: { scout: 12, fast: 24, elite: 42, special: 22 }, pattern: 'act2-finale', isBreather: false },
  { wave: 26, quota: 38, maxConcurrent: 6, interval: 1.10, speed: 1.24, mix: { scout: 16, fast: 24, elite: 38, special: 22 }, pattern: 'breather', isBreather: true },
  { wave: 27, quota: 42, maxConcurrent: 7, interval: 1.00, speed: 1.28, mix: { scout: 14, fast: 24, elite: 40, special: 22 }, pattern: 'sawtooth', isBreather: false },
  { wave: 28, quota: 44, maxConcurrent: 7, interval: 0.95, speed: 1.30, mix: { scout: 12, fast: 24, elite: 42, special: 22 }, pattern: 'complex-formation', isBreather: false },
  { wave: 29, quota: 45, maxConcurrent: 8, interval: 0.92, speed: 1.32, mix: { scout: 12, fast: 22, elite: 42, special: 24 }, pattern: 'elite-push', isBreather: false },
  { wave: 30, quota: 46, maxConcurrent: 8, interval: 0.90, speed: 1.34, mix: { scout: 10, fast: 22, elite: 44, special: 24 }, pattern: 'sector-climax', isBreather: false },
  { wave: 31, quota: 40, maxConcurrent: 6, interval: 1.05, speed: 1.28, mix: { scout: 14, fast: 22, elite: 40, special: 24 }, pattern: 'breather', isBreather: true },
  { wave: 32, quota: 43, maxConcurrent: 7, interval: 0.95, speed: 1.32, mix: { scout: 12, fast: 22, elite: 42, special: 24 }, pattern: 'formation-support', isBreather: false },
  { wave: 33, quota: 45, maxConcurrent: 7, interval: 0.92, speed: 1.34, mix: { scout: 10, fast: 22, elite: 43, special: 25 }, pattern: 'opposite-directed', isBreather: false },
  { wave: 34, quota: 46, maxConcurrent: 8, interval: 0.90, speed: 1.35, mix: { scout: 10, fast: 20, elite: 44, special: 26 }, pattern: 'complex-formation', isBreather: false },
  { wave: 35, quota: 46, maxConcurrent: 8, interval: 0.88, speed: 1.36, mix: { scout: 10, fast: 20, elite: 44, special: 26 }, pattern: 'sector-climax', isBreather: false },
  { wave: 36, quota: 40, maxConcurrent: 7, interval: 1.00, speed: 1.30, mix: { scout: 12, fast: 22, elite: 40, special: 26 }, pattern: 'breather', isBreather: true },
  { wave: 37, quota: 44, maxConcurrent: 7, interval: 0.92, speed: 1.35, mix: { scout: 10, fast: 20, elite: 44, special: 26 }, pattern: 'sawtooth', isBreather: false },
  { wave: 38, quota: 46, maxConcurrent: 8, interval: 0.88, speed: 1.37, mix: { scout: 10, fast: 20, elite: 45, special: 25 }, pattern: 'dense-formation', isBreather: false },
  { wave: 39, quota: 47, maxConcurrent: 8, interval: 0.85, speed: 1.38, mix: { scout: 8, fast: 20, elite: 46, special: 26 }, pattern: 'elite-push', isBreather: false },
  { wave: 40, quota: 48, maxConcurrent: 8, interval: 0.84, speed: 1.40, mix: { scout: 8, fast: 20, elite: 45, special: 27 }, pattern: 'act3-finale', isBreather: false },

  // Act 4 Endgame Citadel (Waves 41-50)
  { wave: 41, quota: 42, maxConcurrent: 7, interval: 0.98, speed: 1.34, mix: { scout: 12, fast: 20, elite: 42, special: 26 }, pattern: 'breather', isBreather: true },
  { wave: 42, quota: 44, maxConcurrent: 7, interval: 0.90, speed: 1.38, mix: { scout: 10, fast: 20, elite: 44, special: 26 }, pattern: 'dual-lane', isBreather: false },
  { wave: 43, quota: 46, maxConcurrent: 8, interval: 0.86, speed: 1.40, mix: { scout: 8, fast: 20, elite: 45, special: 27 }, pattern: 'formation-support', isBreather: false },
  { wave: 44, quota: 47, maxConcurrent: 8, interval: 0.84, speed: 1.41, mix: { scout: 8, fast: 18, elite: 46, special: 28 }, pattern: 'opposite-directed', isBreather: false },
  { wave: 45, quota: 48, maxConcurrent: 8, interval: 0.82, speed: 1.42, mix: { scout: 8, fast: 18, elite: 46, special: 28 }, pattern: 'sector-climax', isBreather: false },
  { wave: 46, quota: 42, maxConcurrent: 7, interval: 0.95, speed: 1.35, mix: { scout: 10, fast: 20, elite: 42, special: 28 }, pattern: 'breather', isBreather: true },
  { wave: 47, quota: 46, maxConcurrent: 8, interval: 0.84, speed: 1.42, mix: { scout: 8, fast: 18, elite: 46, special: 28 }, pattern: 'sawtooth', isBreather: false },
  { wave: 48, quota: 47, maxConcurrent: 8, interval: 0.82, speed: 1.43, mix: { scout: 8, fast: 18, elite: 46, special: 28 }, pattern: 'complex-formation', isBreather: false },
  { wave: 49, quota: 48, maxConcurrent: 8, interval: 0.80, speed: 1.44, mix: { scout: 6, fast: 18, elite: 48, special: 28 }, pattern: 'elite-push', isBreather: false },
  { wave: 50, quota: 50, maxConcurrent: 8, interval: 0.78, speed: 1.45, mix: { scout: 6, fast: 16, elite: 48, special: 30 }, pattern: 'act4-climax', isBreather: false },
];

export function getWaveSpawnSpec(waveNumber) {
  const w = Math.max(1, Math.floor(Number(waveNumber) || 1));
  if (w <= WAVE_SPAWN_TABLE.length) {
    return WAVE_SPAWN_TABLE[w - 1];
  }
  const extra = w - 50;
  const isBreather = w % 5 === 1;
  return {
    wave: w,
    quota: Math.min(56, (isBreather ? 44 : 50) + Math.floor(extra * 0.4)),
    maxConcurrent: isBreather ? 7 : 8,
    interval: Math.round(Math.max(0.75, (isBreather ? 0.95 : 0.78) - extra * 0.002) * 100) / 100,
    speed: Math.round(Math.min(1.48, (isBreather ? 1.38 : 1.45) + extra * 0.002) * 100) / 100,
    mix: { scout: 6, fast: 16, elite: 48, special: 30 },
    pattern: isBreather ? 'breather' : 'complex-formation',
    isBreather,
  };
}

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
