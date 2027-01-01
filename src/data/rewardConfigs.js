/**
 * Hybrid Reward, Ship Identity & Achievement definitions for Aether Drift.
 */

export const WEAPON_DISPLAY_DEFS = {
  bullet: { key: 'bullet', code: 'TYPE A', short: 'BULLET', name: 'KINETIC VULCAN' },
  laser: { key: 'laser', code: 'TYPE B', short: 'LASER', name: 'ARC RAIL BEAM' },
  shotgun: { key: 'shotgun', code: 'TYPE C', short: 'FLAK', name: 'PLASMA FLAK' },
  seeker: { key: 'seeker', code: 'TYPE D', short: 'SEEKER', name: 'PLASMA SEEKER' },
};

export function getWeaponDisplayInfo(mode = 'bullet', tempLaserActive = false) {
  if (tempLaserActive) {
    return { key: 'laser', code: 'TYPE B', short: 'LASER', name: 'MEGA LASER' };
  }
  const m = String(mode || 'bullet').toLowerCase();
  const normalized = m === 'vulcan' ? 'bullet' : m === 'rail' ? 'laser' : m === 'flak' ? 'shotgun' : m;
  return WEAPON_DISPLAY_DEFS[normalized] || WEAPON_DISPLAY_DEFS.bullet;
}

export const SHIP_IDENTITIES = {
  interceptor: {
    id: 'interceptor',
    name: 'INTERCEPTOR',
    identity: 'Astra-X7 Elite Interceptor',
    tradeoff: 'Balanced speed, durability, and weapons.',
    hpMult: 1.0,
    dmgMult: 1.0,
    dashCdMult: 1.0,
    speedMult: 1.0,
    skinId: 'cyan',
    accent: '#43eaff',
  },
  striker: {
    id: 'striker',
    name: 'STRIKER',
    identity: 'Offensive',
    tradeoff: '+22% weapon damage, -15% max HP.',
    hpMult: 0.85,
    dmgMult: 1.22,
    dashCdMult: 1.0,
    speedMult: 1.04,
    skinId: 'crimson',
    accent: '#ff5277',
  },
  phantom: {
    id: 'phantom',
    name: 'PHANTOM',
    identity: 'Evasive',
    tradeoff: '-25% Dash cooldown, +8% speed, -15% max HP.',
    hpMult: 0.85,
    dmgMult: 1.0,
    dashCdMult: 0.75,
    speedMult: 1.08,
    skinId: 'void',
    accent: '#a855f7',
  },
  tank: {
    id: 'tank',
    name: 'TANK',
    identity: 'Defensive',
    tradeoff: '+35% max HP, -10% movement speed.',
    hpMult: 1.35,
    dmgMult: 1.0,
    dashCdMult: 1.05,
    speedMult: 0.90,
    skinId: 'emerald',
    accent: '#42ff9e',
  },
};

export const RUN_UPGRADE_CARDS = [
  { id: 'damage_boost', name: 'PLASMA CORE', desc: '+18% Weapon Damage', category: 'offense', color: '#ffbe4d' },
  { id: 'fire_rate', name: 'CYCLONE FEED', desc: '+22% Fire Rate', category: 'offense', color: '#ffbe4d' },
  { id: 'spread_module', name: 'PRISM ARRAY', desc: '+1 Weapon Spread Tier', category: 'offense', color: '#ff9f1c' },
  { id: 'piercing_rounds', name: 'RAIL TIPPED', desc: '+1 Bullet Pierce', category: 'offense', color: '#38bdf8' },
  { id: 'shield_recharge', name: 'AEGIS CELL', desc: '+25 Shield Restore & +10 Max', category: 'defense', color: '#42ff9e' },
  { id: 'dash_cooldown', name: 'THRUST CAPACITOR', desc: '-15% Dash Cooldown', category: 'mobility', color: '#38f2ff' },
  { id: 'atom_recharge', name: 'FISSION CORE', desc: '-20% Atom Cooldown', category: 'special', color: '#facc15' },
  { id: 'crit_chance', name: 'PRECISION OPTICS', desc: '+20% Critical Hit Chance', category: 'offense', color: '#f43f5e' },
  { id: 'combo_mult', name: 'COMBO AMPLIFIER', desc: '+1x Base Score Multiplier', category: 'utility', color: '#a78bfa' },
  { id: 'drone_companion', name: 'WINGMAN DRONE', desc: 'Adds Autonomous Escort Drone', category: 'utility', color: '#00ffe5' },
];

export const ACHIEVEMENTS = [
  { id: 'first_blood', name: 'FIRST BLOOD', desc: 'Destroy your first hostile craft', credits: 50 },
  { id: 'first_clear', name: 'FIRST BREACH', desc: 'Clear Sector Level 1', credits: 100 },
  { id: 'frontier_boss', name: 'GUARDIAN BREAKER', desc: 'Defeat Frontier Guardian (Level 5)', credits: 250 },
  { id: 'no_damage_level', name: 'UNTOUCHED PILOT', desc: 'Clear any level without taking damage', credits: 300 },
  { id: 'combo_12', name: 'HYPER FLOW', desc: 'Reach x12 Combo in any mode', credits: 200 },
  { id: 'combo_20', name: 'COMBO MASTER', desc: 'Reach x16+ Max Overdrive Combo', credits: 350 },
  { id: 'boss_hunter', name: 'BOSS HUNTER', desc: 'Defeat 5 bosses across runs', credits: 400 },
  { id: 'atomic_expert', name: 'ATOMIC EXPERT', desc: 'Neutralize 3+ Boss Bombs or finish a Boss with ATOM', credits: 350 },
  { id: 'sector_5_clear', name: 'MOONBREAKER', desc: 'Complete Sector 5 (Level 25)', credits: 500 },
  { id: 'campaign_complete', name: 'AETHER SOVEREIGN', desc: 'Defeat Aether Prime (Level 50)', credits: 1500 },
];

export const CODEX_ENTRIES = [
  { id: 'drift_scout', kind: 'drift_scout', category: 'enemy', name: 'Drift Scout', statKeys: ['scout', 'drone', 'swarm_drone', 'swarmer'], token: null, threat: 'LOW', tactic: 'Fast flanking striker. Sweeps wide before diving; shred early for quick Combo stacks.' },
  { id: 'void_turret', kind: 'void_turret', category: 'enemy', name: 'Viper / Turret', statKeys: ['viper', 'phantom', 'artillery', 'sniper'], token: 'codex:viper', threat: 'MED', tactic: 'Precision ranged gunship. Graze twin plasma shots to recharge Dash & Atom faster.' },
  { id: 'aether_brute', kind: 'aether_brute', category: 'enemy', name: 'Armada Heavy', statKeys: ['heavy', 'juggernaut', 'carrier', 'bomber', 'repair_drone'], token: 'codex:armada', threat: 'HIGH', tactic: 'Heavy armor frame. Use Piercing Laser or Flank-break Weak Points to melt plating.' },
  { id: 'rift_sentinel', kind: 'rift_sentinel', category: 'boss', name: 'Fractal Warden', statKeys: ['fractal_warden'], token: 'codex:phantom', threat: 'BOSS', tactic: '2 orbiting crystals & twin flank pods. Shatter pods to stagger & open 2X Weak Point.' },
  { id: 'chrono_warden', kind: 'chrono_warden', category: 'boss', name: 'Vesper Phase', statKeys: ['vesper'], token: 'codex:viper', threat: 'BOSS', tactic: 'Teleports between phase cloaks. Clear decoys and snipe golden 2X core reticle.' },
  { id: 'nebula_colossus', kind: 'nebula_colossus', category: 'boss', name: 'Helix Core', statKeys: ['helix'], token: 'codex:repair_drone', threat: 'BOSS', tactic: 'Rotating 3-arc shield & plasma orb. Thread laser or seeker shots through arc gaps.' },
  { id: 'aether_devourer', kind: 'aether_devourer', category: 'boss', name: 'Oblivion Rail', statKeys: ['oblivion_rail'], token: 'codex:armada', threat: 'TITAN', tactic: 'Destroy both side turrets to stagger hull and trigger emergency core exposure.' },
  { id: 'drift_overseer', kind: 'drift_overseer', category: 'boss', name: 'Aether Prime', statKeys: ['dreadnought'], token: 'codex:aether', threat: 'APEX', tactic: 'Break flank pods & shield nodes first, then save Atom [Space] to clear Doomsday Bombs.' },
];
