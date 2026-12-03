/**
 * Configuration registry for all 10 Sector Boss encounters (Levels 5..50).
 * Every boss builds upon the shared 4-phase baseline (100-70%, 70-40%, 40-15%, <15% enraged)
 * mapped onto Boss.js archetypes with distinct visual signatures and mechanics.
 */
export const BOSS_CONFIGS = {
  frontier_guardian: {
    id: 'frontier_guardian',
    level: 5,
    sector: 1,
    name: 'FRONTIER GUARDIAN',
    bossType: 'fractal_warden',
    accentColor: '#43eaff',
    signatureMechanic: 'Aimed volleys and enraged dash charge',
    phases: ['Basic volleys', 'Spread fire', 'Orbiting shards', 'Enraged charge'],
    hpScale: 0.88,
  },
  rift_hunter: {
    id: 'rift_hunter',
    level: 10,
    sector: 2,
    name: 'RIFT HUNTER',
    bossType: 'vesper',
    accentColor: '#c084fc',
    signatureMechanic: 'Teleport cloaking, echo decoys and crossfire',
    phases: ['Teleport stalk', 'Echo clone', 'Crossfire lanes', 'Enraged rift lunge'],
    hpScale: 1.0,
  },
  void_colossus: {
    id: 'void_colossus',
    level: 15,
    sector: 3,
    name: 'VOID COLOSSUS',
    bossType: 'dreadnought',
    accentColor: '#a855f7',
    signatureMechanic: 'Gravity pulse wells, node armor and summoned drones',
    phases: ['Armor shields', 'Gravity pulses', 'Cross lasers', 'Exposed overdrive'],
    hpScale: 1.08,
  },
  armada_commander: {
    id: 'armada_commander',
    level: 20,
    sector: 4,
    name: 'ARMADA COMMANDER',
    bossType: 'helix',
    accentColor: '#f59e0b',
    signatureMechanic: 'Carrier support wings and coordinated fighter squads',
    phases: ['Escort screen', 'Fleet assault', 'Segmented shield', 'Commander duel'],
    hpScale: 1.15,
  },
  moonbreaker: {
    id: 'moonbreaker',
    level: 25,
    sector: 5,
    name: 'MOONBREAKER',
    bossType: 'oblivion_rail',
    accentColor: '#38bdf8',
    signatureMechanic: 'Debris shields, turret platforms and arena shifts',
    phases: ['Turret defense', 'Debris sweep', 'Emergency core', 'Supernova rail'],
    hpScale: 1.22,
  },
  dimension_breaker: {
    id: 'dimension_breaker',
    level: 30,
    sector: 6,
    name: 'DIMENSION BREAKER',
    bossType: 'vesper',
    accentColor: '#ec4899',
    signatureMechanic: 'Spatial distortion, mirror clones and phase shifts',
    phases: ['Clone matrix', 'Distortion blink', 'Rift barrage', 'True form enrage'],
    hpScale: 1.28,
  },
  graveyard_engine: {
    id: 'graveyard_engine',
    level: 35,
    sector: 7,
    name: 'GRAVEYARD ENGINE',
    bossType: 'helix',
    accentColor: '#34d399',
    signatureMechanic: 'Bio-mechanical repair cycle and drone swarm deployment',
    phases: ['Repair matrix', 'Swarm surge', 'Plasma orb', 'Exposed reactor'],
    hpScale: 1.34,
  },
  solar_devourer: {
    id: 'solar_devourer',
    level: 40,
    sector: 8,
    name: 'SOLAR DEVOURER',
    bossType: 'dreadnought',
    accentColor: '#f97316',
    signatureMechanic: 'Thermal heat zones and rotating solar laser beams',
    phases: ['Heat flare', 'Rotating lasers', 'Plasma wall', 'Solar overload'],
    hpScale: 1.4,
  },
  aether_warden: {
    id: 'aether_warden',
    level: 45,
    sector: 9,
    name: 'AETHER WARDEN',
    bossType: 'fractal_warden',
    accentColor: '#22d3ee',
    signatureMechanic: 'Refracting shield phases and elite summons',
    phases: ['Prismatic guard', 'Elite summons', 'Crystal spiral', 'Final assault'],
    hpScale: 1.46,
  },
  aether_prime: {
    id: 'aether_prime',
    level: 50,
    sector: 10,
    name: 'AETHER PRIME',
    bossType: 'oblivion_rail',
    accentColor: '#ff385c',
    signatureMechanic: 'Core reactor transformation, sweeping hyper-beams and mixed barrage',
    phases: ['Core defense', 'Unstable reactors', 'Combined barrage', 'Final overdrive'],
    hpScale: 1.55,
  },
};

export const BOSS_LIST = Object.values(BOSS_CONFIGS).sort((a, b) => a.level - b.level);

export function getBossConfigById(id) {
  return BOSS_CONFIGS[id] || null;
}

export function getBossConfigForLevel(level) {
  return BOSS_LIST.find((b) => b.level === level) || null;
}
