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
    difficulty: 0.96,
    boss: null,
    enemies: [
      { type: 'scout', count: 3, formation: 'v-shape', delay: 0.75, topOnly: true },
      { type: 'swarmer', count: 4, formation: 'wall', delay: 1.15, topOnly: true },
      { type: 'scout', count: 4, formation: 'wall', delay: 1.15, topOnly: true },
      { type: 'shielded', count: 1, delay: 1.35 },
      { type: 'swarmer', count: 4, formation: 'v-shape', delay: 1.25 },
      { type: 'heavy', count: 1, delay: 1.45 },
      { type: 'scout', count: 3, formation: 'v-shape', delay: 1.20 },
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

export const ENCOUNTER_VISUAL_KITS = {
  STANDARD: {
    encounterType: 'STANDARD',
    accentColor: '#38f2ff',
    skyMicroTint: 'rgba(56, 242, 255, 0.05)',
    entryFX: 'lane_glide',
    stinger: 'standard_ping',
    postProcess: 'none',
    cameraKick: 'light',
    hazardOverlay: 'none',
    weather: 'calm',
    defaultClimaxEvent: 'power_rain',
    thrillBeat: 'Clean sightlines & escalating squads',
  },
  AMBUSH: {
    encounterType: 'AMBUSH',
    accentColor: '#ff2d78',
    skyMicroTint: 'rgba(255, 45, 120, 0.08)',
    entryFX: 'pincer_flare',
    stinger: 'ambush_sting',
    postProcess: 'chromatic',
    cameraKick: 'medium',
    hazardOverlay: 'flank_flash',
    weather: 'distant_lightning',
    defaultClimaxEvent: 'pincer_surge',
    thrillBeat: 'Sudden side pincer — dash or break flank',
  },
  SWARM: {
    encounterType: 'SWARM',
    accentColor: '#e879f9',
    skyMicroTint: 'rgba(232, 121, 249, 0.07)',
    entryFX: 'rain_drop',
    stinger: 'swarm_rise',
    postProcess: 'none',
    cameraKick: 'light',
    hazardOverlay: 'sine_trails',
    weather: 'debris_density',
    defaultClimaxEvent: 'support_kill',
    thrillBeat: 'Sweep incoming swarm waves cleanly',
  },
  ARMORED: {
    encounterType: 'ARMORED',
    accentColor: '#a855f7',
    skyMicroTint: 'rgba(168, 85, 247, 0.07)',
    entryFX: 'heavy_landing',
    stinger: 'armored_thud',
    postProcess: 'none',
    cameraKick: 'medium',
    hazardOverlay: 'dust_rings',
    weather: 'debris_density',
    defaultClimaxEvent: 'elite_drop',
    thrillBeat: 'Break heavy shields & focus priority targets',
  },
  SNIPER: {
    encounterType: 'SNIPER',
    accentColor: '#ef4444',
    skyMicroTint: 'rgba(239, 68, 68, 0.08)',
    entryFX: 'rift_open',
    stinger: 'sniper_lock',
    postProcess: 'chromatic',
    cameraKick: 'medium',
    hazardOverlay: 'phase_fog',
    weather: 'phase_fog',
    defaultClimaxEvent: 'phase_rift',
    thrillBeat: 'Read rail lock lines — Dash before fire',
  },
  ELITE: {
    encounterType: 'ELITE',
    accentColor: '#fbbf24',
    skyMicroTint: 'rgba(251, 191, 36, 0.07)',
    entryFX: 'golden_pulse',
    stinger: 'elite_fanfare',
    postProcess: 'heat_haze',
    cameraKick: 'medium',
    hazardOverlay: 'gold_rim',
    weather: 'solar_flares',
    defaultClimaxEvent: 'elite_drop',
    thrillBeat: 'Named Elite Vanguard + tactical bounty',
  },
  HAZARD: {
    encounterType: 'HAZARD',
    accentColor: '#f59e0b',
    skyMicroTint: 'rgba(245, 158, 11, 0.08)',
    entryFX: 'mine_drop',
    stinger: 'hazard_klaxon',
    postProcess: 'heat_haze',
    cameraKick: 'light',
    hazardOverlay: 'mine_grid',
    weather: 'solar_flares',
    defaultClimaxEvent: 'mine_pulse',
    thrillBeat: 'Navigate mines & blast cover asteroids for scrap',
  },
  REINFORCEMENT: {
    encounterType: 'REINFORCEMENT',
    accentColor: '#fb923c',
    skyMicroTint: 'rgba(251, 146, 60, 0.07)',
    entryFX: 'drop_pod',
    stinger: 'reinforce_drop',
    postProcess: 'scanlines',
    cameraKick: 'medium',
    hazardOverlay: 'flame_lanes',
    weather: 'debris_density',
    defaultClimaxEvent: 'asteroid_storm',
    thrillBeat: 'Intercept carriers & harvest drifting cover',
  },
  SURVIVAL: {
    encounterType: 'SURVIVAL',
    accentColor: '#22d3ee',
    skyMicroTint: 'rgba(34, 211, 238, 0.07)',
    entryFX: 'shield_wall',
    stinger: 'survival_pulse',
    postProcess: 'scanlines',
    cameraKick: 'light',
    hazardOverlay: 'shield_wall',
    weather: 'phase_fog',
    defaultClimaxEvent: 'support_kill',
    thrillBeat: 'Hold the corridor & clear support medics',
  },
  BOSS: {
    encounterType: 'BOSS',
    accentColor: '#ff385c',
    skyMicroTint: 'rgba(255, 56, 92, 0.08)',
    entryFX: 'boss_portal',
    stinger: 'boss_horn',
    postProcess: 'chromatic',
    cameraKick: 'heavy',
    hazardOverlay: 'arena_grid',
    weather: 'distant_lightning',
    defaultClimaxEvent: null,
    thrillBeat: 'Command Boss phase patterns & Atom bomb counters',
  },
};

export const CLIMAX_EVENT_LIBRARY = {
  elite_drop: {
    id: 'elite_drop',
    title: 'CLIMAX // ELITE VANGUARD',
    sub: 'HIGH-BOUNTY COMMAND SQUAD INBOUND',
    color: '#fbbf24',
    cameraKick: 'medium',
    duration: 5.5,
  },
  power_rain: {
    id: 'power_rain',
    title: 'CLIMAX // ORBITAL SUPPLY RAIN',
    sub: 'HIGH-VALUE POWER ORBS & FIRE SURGE',
    color: '#42ff9e',
    cameraKick: 'light',
    duration: 5.5,
  },
  asteroid_storm: {
    id: 'asteroid_storm',
    title: 'CLIMAX // METEOR DEBRIS FIELD',
    sub: 'DESTROY ASTEROIDS FOR COVER & SCRAP',
    color: '#fb923c',
    cameraKick: 'light',
    duration: 6.0,
  },
  phase_rift: {
    id: 'phase_rift',
    title: 'CLIMAX // PHASE RIFT SURGE',
    sub: 'CLOAK SHIFTERS + INSTANT DASH BOOST',
    color: '#a78bfa',
    cameraKick: 'medium',
    duration: 5.5,
  },
  support_kill: {
    id: 'support_kill',
    title: 'CLIMAX // TACTICAL COMMAND WING',
    sub: 'DESTROY COMMANDER & MEDICS FOR BONUS MULT',
    color: '#34d399',
    cameraKick: 'light',
    duration: 6.0,
  },
  pincer_surge: {
    id: 'pincer_surge',
    title: 'CLIMAX // DUAL PINCER AMBUSH',
    sub: 'SIMULTANEOUS FLANK VIPERS — WATCH SIDES',
    color: '#ff2d78',
    cameraKick: 'medium',
    duration: 5.0,
  },
  mine_pulse: {
    id: 'mine_pulse',
    title: 'CLIMAX // PROXIMITY MINE GRID',
    sub: 'CLEAR MINE LAYERS & DODGE BLAST ZONES',
    color: '#f59e0b',
    cameraKick: 'medium',
    duration: 5.5,
  },
};

export function getEncounterVisualKit(encounterType = 'STANDARD') {
  const key = String(encounterType || 'STANDARD').toUpperCase();
  return ENCOUNTER_VISUAL_KITS[key] || ENCOUNTER_VISUAL_KITS.STANDARD;
}

const LATE_POOL_IDENTITIES = [
  { encounterType: 'AMBUSH', accentColor: '#ff2d78', climaxEvent: 'pincer_surge', entryFX: 'pincer_flare' },
  { encounterType: 'ARMORED', accentColor: '#a855f7', climaxEvent: 'elite_drop', entryFX: 'heavy_landing' },
  { encounterType: 'HAZARD', accentColor: '#f59e0b', climaxEvent: 'mine_pulse', entryFX: 'mine_drop' },
  { encounterType: 'REINFORCEMENT', accentColor: '#fb923c', climaxEvent: 'asteroid_storm', entryFX: 'drop_pod' },
  { encounterType: 'SNIPER', accentColor: '#ef4444', climaxEvent: 'phase_rift', entryFX: 'rift_open' },
];

const CURATED_CLIMAX_EVENTS = {
  1: null, // Tutorial-friendly Wave 1 (Plan Act 1)
  2: 'pincer_surge',
  3: null, // Mini-boss Fractal Warden handles climax
  4: 'phase_rift',
  5: null, // Boss Vesper
  6: null, // Breather
  7: 'mine_pulse',
  8: 'asteroid_storm',
  9: 'support_kill',
  10: null, // Sector Citadel Boss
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
 * Balanced 50-Wave Pacing Table using Relay Squads + Act structure (breathers every 5 waves).
 * Extended cleanly for Endless+ (51+) via generateExtendedWave(wave).
 */
export const WAVE_SPAWN_TABLE = [
  // === ACT 1: First Contact ===
  { wave: 1,  quota: 22, maxConcurrent: 4, interval: 1.65, speed: 0.90, mix: { scout: 82, fast: 15, elite: 3,  special: 0  }, pattern: 'lanes',             isBreather: false },
  { wave: 2,  quota: 24, maxConcurrent: 4, interval: 1.62, speed: 0.95, mix: { scout: 75, fast: 18, elite: 5,  special: 2  }, pattern: 'v-lanes',           isBreather: false },
  { wave: 3,  quota: 26, maxConcurrent: 5, interval: 1.48, speed: 1.00, mix: { scout: 68, fast: 20, elite: 9,  special: 3  }, pattern: 'burst',             isBreather: false },
  { wave: 4,  quota: 28, maxConcurrent: 6, interval: 1.32, speed: 1.08, mix: { scout: 60, fast: 22, elite: 13, special: 5  }, pattern: 'opposite-lanes',    isBreather: false },
  { wave: 5,  quota: 30, maxConcurrent: 6, interval: 1.25, speed: 1.10, mix: { scout: 52, fast: 24, elite: 16, special: 8  }, pattern: 'formation-support', isBreather: false },

  { wave: 6,  quota: 26, maxConcurrent: 5, interval: 1.40, speed: 1.07, mix: { scout: 55, fast: 24, elite: 14, special: 7  }, pattern: 'breather',          isBreather: true  },

  // === ACT 2: Escalation ===
  { wave: 7,  quota: 32, maxConcurrent: 6, interval: 1.18, speed: 1.12, mix: { scout: 45, fast: 26, elite: 20, special: 9  }, pattern: 'mixed-formation',   isBreather: false },
  { wave: 8,  quota: 34, maxConcurrent: 6, interval: 1.12, speed: 1.14, mix: { scout: 38, fast: 26, elite: 24, special: 12 }, pattern: 'lane-elite',        isBreather: false },
  { wave: 9,  quota: 36, maxConcurrent: 7, interval: 1.10, speed: 1.15, mix: { scout: 35, fast: 25, elite: 26, special: 14 }, pattern: 'burst-directed',    isBreather: false },
  { wave: 10, quota: 40, maxConcurrent: 7, interval: 1.05, speed: 1.18, mix: { scout: 30, fast: 24, elite: 28, special: 18 }, pattern: 'act1-climax',       isBreather: false },

  { wave: 11, quota: 30, maxConcurrent: 6, interval: 1.28, speed: 1.12, mix: { scout: 38, fast: 26, elite: 24, special: 12 }, pattern: 'breather',          isBreather: true  },

  // === ACT 3: Mid-game ===
  { wave: 12, quota: 36, maxConcurrent: 7, interval: 1.10, speed: 1.16, mix: { scout: 28, fast: 26, elite: 30, special: 16 }, pattern: 'dual-lane',         isBreather: false },
  { wave: 13, quota: 38, maxConcurrent: 7, interval: 1.05, speed: 1.18, mix: { scout: 24, fast: 24, elite: 32, special: 20 }, pattern: 'formation-support', isBreather: false },
  { wave: 14, quota: 40, maxConcurrent: 8, interval: 1.00, speed: 1.20, mix: { scout: 20, fast: 24, elite: 34, special: 22 }, pattern: 'opposite-directed', isBreather: false },
  { wave: 15, quota: 44, maxConcurrent: 8, interval: 0.95, speed: 1.22, mix: { scout: 16, fast: 22, elite: 36, special: 26 }, pattern: 'dense-formation',   isBreather: false },

  { wave: 16, quota: 32, maxConcurrent: 6, interval: 1.20, speed: 1.15, mix: { scout: 25, fast: 25, elite: 30, special: 20 }, pattern: 'breather',          isBreather: true  },

  // === ACT 4 ===
  { wave: 17, quota: 40, maxConcurrent: 8, interval: 0.95, speed: 1.22, mix: { scout: 18, fast: 22, elite: 36, special: 24 }, pattern: 'sawtooth',          isBreather: false },
  { wave: 18, quota: 42, maxConcurrent: 8, interval: 0.90, speed: 1.24, mix: { scout: 15, fast: 22, elite: 38, special: 25 }, pattern: 'complex-formation', isBreather: false },
  { wave: 19, quota: 44, maxConcurrent: 8, interval: 0.88, speed: 1.26, mix: { scout: 12, fast: 20, elite: 40, special: 28 }, pattern: 'elite-push',        isBreather: false },
  { wave: 20, quota: 48, maxConcurrent: 9, interval: 0.85, speed: 1.28, mix: { scout: 10, fast: 18, elite: 42, special: 30 }, pattern: 'act2-climax',       isBreather: false },

  { wave: 21, quota: 34, maxConcurrent: 7, interval: 1.12, speed: 1.20, mix: { scout: 18, fast: 22, elite: 36, special: 24 }, pattern: 'breather',          isBreather: true  },

  // === ACT 5 ===
  { wave: 22, quota: 42, maxConcurrent: 8, interval: 0.92, speed: 1.26, mix: { scout: 12, fast: 20, elite: 40, special: 28 }, pattern: 'dual-lane',         isBreather: false },
  { wave: 23, quota: 44, maxConcurrent: 8, interval: 0.88, speed: 1.28, mix: { scout: 10, fast: 18, elite: 42, special: 30 }, pattern: 'opposite-directed', isBreather: false },
  { wave: 24, quota: 46, maxConcurrent: 9, interval: 0.85, speed: 1.30, mix: { scout: 8,  fast: 18, elite: 44, special: 30 }, pattern: 'dense-formation',   isBreather: false },
  { wave: 25, quota: 50, maxConcurrent: 9, interval: 0.82, speed: 1.32, mix: { scout: 6,  fast: 16, elite: 46, special: 32 }, pattern: 'act2-finale',       isBreather: false },

  { wave: 26, quota: 36, maxConcurrent: 7, interval: 1.05, speed: 1.24, mix: { scout: 14, fast: 20, elite: 38, special: 28 }, pattern: 'breather',          isBreather: true  },

  { wave: 27, quota: 44, maxConcurrent: 9, interval: 0.88, speed: 1.30, mix: { scout: 10, fast: 18, elite: 42, special: 30 }, pattern: 'sawtooth',          isBreather: false },
  { wave: 28, quota: 46, maxConcurrent: 9, interval: 0.85, speed: 1.32, mix: { scout: 8,  fast: 16, elite: 44, special: 32 }, pattern: 'complex-formation', isBreather: false },
  { wave: 29, quota: 48, maxConcurrent: 9, interval: 0.82, speed: 1.34, mix: { scout: 6,  fast: 16, elite: 46, special: 32 }, pattern: 'elite-push',        isBreather: false },
  { wave: 30, quota: 52, maxConcurrent: 10, interval: 0.78, speed: 1.36, mix: { scout: 5,  fast: 15, elite: 48, special: 32 }, pattern: 'sector-climax',     isBreather: false },

  // === ACT 6: Deep Space ===
  { wave: 31, quota: 38, maxConcurrent: 7,  interval: 1.00, speed: 1.28, mix: { scout: 14, fast: 20, elite: 40, special: 26 }, pattern: 'breather',          isBreather: true  },

  { wave: 32, quota: 44, maxConcurrent: 8,  interval: 0.90, speed: 1.32, mix: { scout: 10, fast: 18, elite: 44, special: 28 }, pattern: 'formation-support', isBreather: false },
  { wave: 33, quota: 46, maxConcurrent: 9,  interval: 0.86, speed: 1.34, mix: { scout: 8,  fast: 18, elite: 45, special: 29 }, pattern: 'opposite-directed', isBreather: false },
  { wave: 34, quota: 48, maxConcurrent: 9,  interval: 0.84, speed: 1.36, mix: { scout: 7,  fast: 16, elite: 46, special: 31 }, pattern: 'dense-formation',   isBreather: false },
  { wave: 35, quota: 52, maxConcurrent: 10, interval: 0.80, speed: 1.38, mix: { scout: 5,  fast: 15, elite: 48, special: 32 }, pattern: 'act3-climax',       isBreather: false },

  { wave: 36, quota: 40, maxConcurrent: 7,  interval: 0.98, speed: 1.30, mix: { scout: 12, fast: 20, elite: 40, special: 28 }, pattern: 'breather',          isBreather: true  },

  { wave: 37, quota: 46, maxConcurrent: 9,  interval: 0.88, speed: 1.36, mix: { scout: 8,  fast: 16, elite: 46, special: 30 }, pattern: 'sawtooth',          isBreather: false },
  { wave: 38, quota: 48, maxConcurrent: 9,  interval: 0.84, speed: 1.38, mix: { scout: 6,  fast: 16, elite: 47, special: 31 }, pattern: 'complex-formation', isBreather: false },
  { wave: 39, quota: 50, maxConcurrent: 10, interval: 0.82, speed: 1.40, mix: { scout: 5,  fast: 15, elite: 48, special: 32 }, pattern: 'elite-push',        isBreather: false },
  { wave: 40, quota: 54, maxConcurrent: 10, interval: 0.78, speed: 1.42, mix: { scout: 4,  fast: 14, elite: 50, special: 32 }, pattern: 'sector-climax',     isBreather: false },

  { wave: 41, quota: 42, maxConcurrent: 8,  interval: 0.95, speed: 1.34, mix: { scout: 12, fast: 18, elite: 42, special: 28 }, pattern: 'breather',          isBreather: true  },

  { wave: 42, quota: 48, maxConcurrent: 9,  interval: 0.86, speed: 1.40, mix: { scout: 7,  fast: 16, elite: 46, special: 31 }, pattern: 'dual-lane',         isBreather: false },
  { wave: 43, quota: 50, maxConcurrent: 10, interval: 0.82, speed: 1.42, mix: { scout: 5,  fast: 15, elite: 48, special: 32 }, pattern: 'opposite-directed', isBreather: false },
  { wave: 44, quota: 52, maxConcurrent: 10, interval: 0.80, speed: 1.44, mix: { scout: 4,  fast: 14, elite: 50, special: 32 }, pattern: 'dense-formation',   isBreather: false },
  { wave: 45, quota: 56, maxConcurrent: 11, interval: 0.76, speed: 1.46, mix: { scout: 3,  fast: 13, elite: 52, special: 32 }, pattern: 'act4-climax',       isBreather: false },

  { wave: 46, quota: 44, maxConcurrent: 8,  interval: 0.92, speed: 1.36, mix: { scout: 10, fast: 18, elite: 42, special: 30 }, pattern: 'breather',          isBreather: true  },

  { wave: 47, quota: 50, maxConcurrent: 10, interval: 0.82, speed: 1.44, mix: { scout: 5,  fast: 14, elite: 49, special: 32 }, pattern: 'sawtooth',          isBreather: false },
  { wave: 48, quota: 52, maxConcurrent: 10, interval: 0.78, speed: 1.46, mix: { scout: 4,  fast: 14, elite: 50, special: 32 }, pattern: 'complex-formation', isBreather: false },
  { wave: 49, quota: 54, maxConcurrent: 11, interval: 0.76, speed: 1.48, mix: { scout: 3,  fast: 13, elite: 52, special: 32 }, pattern: 'elite-push',        isBreather: false },
  { wave: 50, quota: 58, maxConcurrent: 11, interval: 0.74, speed: 1.50, mix: { scout: 2,  fast: 12, elite: 54, special: 32 }, pattern: 'final-climax',      isBreather: false },
];

/**
 * Generates a wave config for any wave > 50 using the same design rules.
 * Keeps breathers every 5 waves and continues the escalation curve.
 */
export function generateExtendedWave(wave) {
  const w = Math.max(51, Math.floor(wave));
  const isBreather = (w % 5 === 1);           // 51, 56, 61...
  const isClimax   = (w % 5 === 0);           // 55, 60, 65...

  // Base values at wave 50
  let quota         = 58 + Math.floor((w - 50) * 1.15);
  let maxConcurrent = Math.min(14, 11 + Math.floor((w - 50) / 8));
  let interval      = Math.max(0.55, 0.74 - (w - 50) * 0.008);
  let speed         = Math.min(1.85, 1.50 + (w - 50) * 0.012);

  // Mix - keep elite + special high
  let elite   = Math.min(58, 54 + Math.floor((w - 50) * 0.4));
  let special = 32;
  let fast    = Math.max(8, 12 - Math.floor((w - 50) * 0.15));
  let scout   = Math.max(1, 100 - elite - special - fast);

  if (isBreather) {
    quota         = Math.floor(quota * 0.72);
    maxConcurrent = Math.max(7, maxConcurrent - 3);
    interval     += 0.18;
    speed        *= 0.92;
    elite        = Math.max(38, elite - 10);
    special      = Math.max(24, special - 4);
    scout        = 100 - elite - special - fast;
  }

  if (isClimax) {
    quota         = Math.floor(quota * 1.08);
    maxConcurrent = Math.min(14, maxConcurrent + 1);
    interval     *= 0.92;
  }

  // Pattern cycling
  const patterns = [
    'formation-support', 'opposite-directed', 'dense-formation',
    'sawtooth', 'complex-formation', 'elite-push',
    'dual-lane', 'sector-climax', 'act-climax',
  ];
  const pattern = isBreather ? 'breather'
                : isClimax   ? 'final-climax'
                : patterns[(w - 51) % patterns.length];

  return {
    wave: w,
    quota,
    maxConcurrent,
    interval: +interval.toFixed(2),
    speed: +speed.toFixed(2),
    mix: { scout, fast, elite, special },
    pattern,
    isBreather,
  };
}

export function getWaveSpawnSpec(waveNumber) {
  const w = Math.max(1, Math.floor(Number(waveNumber) || 1));
  if (w <= WAVE_SPAWN_TABLE.length) {
    return WAVE_SPAWN_TABLE[w - 1];
  }
  return generateExtendedWave(w);
}

export function getWaveIdentity(waveNumber, cfg = null) {
  const w = Math.max(1, Math.floor(Number(waveNumber) || 1));
  const spec = getWaveSpawnSpec(w);
  const isBreather = Boolean(spec?.isBreather);
  const baseEncounter = cfg?.encounterType || (WAVE_CONFIGS[w]?.encounterType) || CYCLE_PATTERNS[(w - 1) % CYCLE_PATTERNS.length];
  const kit = getEncounterVisualKit(baseEncounter);
  const poolMeta = w > 10 ? LATE_POOL_IDENTITIES[(w - 11) % LATE_POOL_IDENTITIES.length] : null;
  const climaxList = Object.keys(CLIMAX_EVENT_LIBRARY);
  const seededClimax = CURATED_CLIMAX_EVENTS[w] !== undefined
    ? CURATED_CLIMAX_EVENTS[w]
    : (poolMeta?.climaxEvent || kit.defaultClimaxEvent || climaxList[w % climaxList.length]);

  if (isBreather) {
    return {
      encounterType: baseEncounter,
      accentColor: '#34d399',
      skyMicroTint: 'rgba(52, 211, 153, 0.045)',
      entryFX: kit.entryFX,
      stinger: 'breather_calm',
      postProcess: 'none',
      cameraKick: 'light',
      hazardOverlay: 'none',
      weather: 'calm',
      climaxEvent: null,
      isBreather: true,
      thrillBeat: 'Tactical breather — recover shields & reposition',
    };
  }

  return {
    encounterType: baseEncounter,
    accentColor: poolMeta?.accentColor && baseEncounter !== 'BOSS' ? poolMeta.accentColor : kit.accentColor,
    skyMicroTint: kit.skyMicroTint,
    entryFX: poolMeta?.entryFX || kit.entryFX,
    stinger: kit.stinger,
    postProcess: w === 1 ? 'none' : kit.postProcess,
    cameraKick: w === 1 ? 'light' : kit.cameraKick,
    hazardOverlay: kit.hazardOverlay,
    weather: kit.weather,
    climaxEvent: cfg?.boss ? null : seededClimax,
    isBreather: false,
    thrillBeat: kit.thrillBeat,
  };
}

/**
 * Resolve wave configuration by wave number (explicit 1-10 configs, escalating 11+ cycles).
 * @param {number} waveNumber
 */
export function getWaveConfig(waveNumber) {
  const w = Math.max(1, Math.floor(Number(waveNumber) || 1));
  if (WAVE_CONFIGS[w]) {
    const cfg = {
      ...WAVE_CONFIGS[w],
      enemies: WAVE_CONFIGS[w].enemies.map((e) => ({ ...e })),
    };
    cfg.identity = getWaveIdentity(w, cfg);
    return cfg;
  }
  const template = LATE_WAVE_POOLS[(w - 11) % LATE_WAVE_POOLS.length];
  const pattern = CYCLE_PATTERNS[(w - 1) % CYCLE_PATTERNS.length];
  const isBoss = (w % 3 === 0) || w % 10 === 5 || w % 10 === 7 || w % 10 === 0;
  const cfg = {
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
  cfg.identity = getWaveIdentity(w, cfg);
  return cfg;
}
