/**
 * Complete 50-Boss Roster & Scaling Registry for Soldier of Galaxy.
 * Tiers align to solar-system & deep-galaxy progression (Tiers 1-5).
 * Each boss entry defines unique visual styling, signature power tags,
 * phase count, base HP, and wave scaling factors.
 */

const ARCHETYPE_BY_TIER_MOD = ['fractal_warden', 'dreadnought', 'helix', 'vesper', 'oblivion_rail'];
const THEME_CYCLE = [
  'crimson_lance',
  'echo_mirage',
  'singularity_frame',
  'void_bloom',
  'aegis_monolith',
  'corona_tyrant',
];

const RAW_BOSSES_50 = [
  // Tier 1 – Inner System (Waves 1–12)
  { id: 1, name: 'Scout Overseer', tier: 1, unlockWave: 4, look: 'Small angular drone with single glowing blue eye', hpBase: 1200, phases: 2, powers: ['aimedVolley', 'expandingRing'], color: '#00BFFF', scale: { hp: 1.12, speed: 1.08, density: 1.10 } },
  { id: 2, name: 'Plasma Warden', tier: 1, unlockWave: 6, look: 'Bulky red hexagonal armored frame', hpBase: 1800, phases: 2, powers: ['heavyPlasma', 'sideTurrets'], color: '#FF3333', scale: { hp: 1.13, speed: 1.07, density: 1.12 } },
  { id: 3, name: 'Ring Spinner', tier: 1, unlockWave: 8, look: 'Rotating disc with energy spokes', hpBase: 1600, phases: 2, powers: ['dualRotatingRings', 'aimedShots'], color: '#FFAA00', scale: { hp: 1.12, speed: 1.10, density: 1.15 } },
  { id: 4, name: 'Shield Guardian', tier: 1, unlockWave: 10, look: 'Armored sphere with frontal energy shield', hpBase: 2200, phases: 3, powers: ['frontalShield', 'reflectBullets', 'shieldBash'], color: '#66FFCC', scale: { hp: 1.14, speed: 1.06, density: 1.10 } },
  { id: 5, name: 'Missile Pod', tier: 1, unlockWave: 12, look: 'Cluster of missile tubes', hpBase: 1500, phases: 2, powers: ['homingBarrage', 'spreadMissiles'], color: '#FF6600', scale: { hp: 1.13, speed: 1.09, density: 1.14 } },
  { id: 6, name: 'Laser Lattice', tier: 1, unlockWave: 14, look: 'Cross-shaped laser emitter', hpBase: 1900, phases: 2, powers: ['sweepingGridLasers', 'staticBeams'], color: '#FF00AA', scale: { hp: 1.13, speed: 1.08, density: 1.13 } },
  { id: 7, name: 'Orbit Drone King', tier: 1, unlockWave: 16, look: 'Central core with orbiting minions', hpBase: 2000, phases: 3, powers: ['minionSpawn', 'coreAimedFire', 'orbitShield'], color: '#AA66FF', scale: { hp: 1.14, speed: 1.07, density: 1.12 } },
  { id: 8, name: 'Wave Crusher', tier: 1, unlockWave: 18, look: 'Wide flat ship', hpBase: 2100, phases: 2, powers: ['horizontalWaves', 'dashAttack'], color: '#00FF99', scale: { hp: 1.13, speed: 1.10, density: 1.15 } },
  { id: 9, name: 'Crystal Sentry', tier: 1, unlockWave: 20, look: 'Sharp cyan crystal formation', hpBase: 1800, phases: 2, powers: ['fragmentCrystals', 'staticBarriers'], color: '#00FFFF', scale: { hp: 1.12, speed: 1.08, density: 1.12 } },
  { id: 10, name: 'Pulse Sentinel', tier: 1, unlockWave: 22, look: 'Spherical rhythmic glowing core', hpBase: 2300, phases: 3, powers: ['expandingPulses', 'safeLaneRotation'], color: '#FF44FF', scale: { hp: 1.14, speed: 1.09, density: 1.13 } },
  { id: 11, name: 'Turret Bastion', tier: 1, unlockWave: 24, look: 'Heavy base with multiple independent turrets', hpBase: 2800, phases: 3, powers: ['multiTurret', 'rotatingDefense'], color: '#FFAA66', scale: { hp: 1.15, speed: 1.06, density: 1.11 } },
  { id: 12, name: 'Phase Skirmisher', tier: 1, unlockWave: 26, look: 'Sleek flickering ship', hpBase: 1700, phases: 2, powers: ['teleportDash', 'afterImageShots'], color: '#88FFAA', scale: { hp: 1.12, speed: 1.12, density: 1.10 } },

  // Tier 2 – Asteroid Belt to Jupiter (Waves 13–24)
  { id: 13, name: 'Asteroid Sovereign', tier: 2, unlockWave: 28, look: 'Rocky core with floating stones', hpBase: 3200, phases: 3, powers: ['orbitingRocks', 'rockThrow', 'dustCloud'], color: '#CC9966', scale: { hp: 1.15, speed: 1.08, density: 1.14 } },
  { id: 14, name: 'Gravity Anchor', tier: 2, unlockWave: 30, look: 'Dense dark gravitational sphere', hpBase: 3500, phases: 3, powers: ['pullField', 'spiralBullets', 'gravityWell'], color: '#7C5CFF', scale: { hp: 1.16, speed: 1.07, density: 1.13 } },
  { id: 15, name: 'Storm Caller', tier: 2, unlockWave: 32, look: 'Swirling Jupiter-storm mass', hpBase: 3400, phases: 3, powers: ['lightningArcs', 'rotatingStormRings'], color: '#FFCC33', scale: { hp: 1.15, speed: 1.10, density: 1.15 } },
  { id: 16, name: 'Mirror Phantom', tier: 2, unlockWave: 34, look: 'Reflective silver humanoid ship', hpBase: 3000, phases: 3, powers: ['mirrorClones', 'delayedCopyAttacks'], color: '#CCCCFF', scale: { hp: 1.14, speed: 1.09, density: 1.12 } },
  { id: 17, name: 'Beam Overlord', tier: 2, unlockWave: 36, look: 'Tall vertical beam emitter', hpBase: 3800, phases: 3, powers: ['chargedSweepLasers', 'bulletTrails'], color: '#FF2266', scale: { hp: 1.16, speed: 1.08, density: 1.14 } },
  { id: 18, name: 'Swarm Queen', tier: 2, unlockWave: 38, look: 'Organic hive ship', hpBase: 3600, phases: 3, powers: ['continuousDroneSpawn', 'queenPatterns'], color: '#88FF44', scale: { hp: 1.15, speed: 1.07, density: 1.16 } },
  { id: 19, name: 'Void Trapper', tier: 2, unlockWave: 40, look: 'Black geometric frame', hpBase: 3300, phases: 3, powers: ['snareFields', 'closingWalls'], color: '#A855F7', scale: { hp: 1.15, speed: 1.08, density: 1.13 } },
  { id: 20, name: 'Nova Catalyst', tier: 2, unlockWave: 42, look: 'Unstable glowing core', hpBase: 3100, phases: 3, powers: ['delayedNovas', 'warningRings'], color: '#FFEE88', scale: { hp: 1.14, speed: 1.10, density: 1.15 } },
  { id: 21, name: 'Railgun Tyrant', tier: 2, unlockWave: 44, look: 'Long-barreled heavy craft', hpBase: 4000, phases: 3, powers: ['chargedRail', 'recoilWaves'], color: '#FF5500', scale: { hp: 1.16, speed: 1.07, density: 1.12 } },
  { id: 22, name: 'Fractal Weaver', tier: 2, unlockWave: 46, look: 'Self-similar geometric body', hpBase: 3700, phases: 3, powers: ['recursivePatterns'], color: '#AAFFCC', scale: { hp: 1.15, speed: 1.09, density: 1.16 } },
  { id: 23, name: 'Shield Breaker', tier: 2, unlockWave: 48, look: 'Spiked aggressive form', hpBase: 3500, phases: 3, powers: ['piercingLances', 'burstFire'], color: '#FF3366', scale: { hp: 1.15, speed: 1.11, density: 1.13 } },
  { id: 24, name: 'Eclipse Herald', tier: 2, unlockWave: 50, look: 'Dark disc with bright corona', hpBase: 4200, phases: 3, powers: ['eclipsePatterns', 'darkSafeZones'], color: '#F59E0B', scale: { hp: 1.16, speed: 1.08, density: 1.14 } },

  // Tier 3 – Saturn to Uranus (Waves 25–36)
  { id: 25, name: 'Ring Lord', tier: 3, unlockWave: 52, look: 'Massive Saturn-like body with rings', hpBase: 5000, phases: 4, powers: ['controllableRings', 'ringLasers'], color: '#DDBB77', scale: { hp: 1.17, speed: 1.08, density: 1.15 } },
  { id: 26, name: 'Ice Monarch', tier: 3, unlockWave: 54, look: 'Crystalline blue-white structure', hpBase: 4800, phases: 4, powers: ['freezingBeams', 'shatterProjectiles'], color: '#AADDFF', scale: { hp: 1.16, speed: 1.07, density: 1.14 } },
  { id: 27, name: 'Chrono Warden', tier: 3, unlockWave: 56, look: 'Clockwork geometric entity', hpBase: 4600, phases: 4, powers: ['timeSlowZones', 'delayedVolleys'], color: '#FFCCAA', scale: { hp: 1.16, speed: 1.09, density: 1.13 } },
  { id: 28, name: 'Plasma Hydra', tier: 3, unlockWave: 58, look: 'Multi-headed energy beast', hpBase: 5500, phases: 4, powers: ['independentHeads', 'differentPatterns'], color: '#FF4488', scale: { hp: 1.17, speed: 1.08, density: 1.15 } },
  { id: 29, name: 'Singularity Engine', tier: 3, unlockWave: 60, look: 'Spinning black-hole core', hpBase: 5200, phases: 4, powers: ['pullShred', 'accretionDisc'], color: '#9333EA', scale: { hp: 1.17, speed: 1.07, density: 1.14 } },
  { id: 30, name: 'Prism Arbiter', tier: 3, unlockWave: 62, look: 'Multi-faceted crystal', hpBase: 4900, phases: 4, powers: ['lightSplittingBeams', 'rainbowLasers'], color: '#FF88FF', scale: { hp: 1.16, speed: 1.10, density: 1.15 } },
  { id: 31, name: 'Fortress Core', tier: 3, unlockWave: 64, look: 'Huge armored station', hpBase: 6000, phases: 4, powers: ['destructibleWeakPoints', 'rotatingDefenses'], color: '#AABBCC', scale: { hp: 1.18, speed: 1.06, density: 1.12 } },
  { id: 32, name: 'Phantom Fleet', tier: 3, unlockWave: 66, look: 'Ghostly capital ship', hpBase: 5300, phases: 4, powers: ['phantomEscorts', 'broadside'], color: '#99AACC', scale: { hp: 1.16, speed: 1.08, density: 1.14 } },
  { id: 33, name: 'Thunder Titan', tier: 3, unlockWave: 68, look: 'Massive humanoid mech', hpBase: 5800, phases: 4, powers: ['groundSlam', 'chainLightning'], color: '#FFDD44', scale: { hp: 1.17, speed: 1.07, density: 1.13 } },
  { id: 34, name: 'Nebula Weaver', tier: 3, unlockWave: 70, look: 'Cloud-like ethereal form', hpBase: 5100, phases: 4, powers: ['denseFog', 'hiddenPatterns'], color: '#CC88FF', scale: { hp: 1.16, speed: 1.09, density: 1.15 } },
  { id: 35, name: 'Blade Dancer', tier: 3, unlockWave: 72, look: 'Elegant multi-armed craft', hpBase: 4700, phases: 4, powers: ['spinningBladeWaves', 'preciseCuts'], color: '#FF6666', scale: { hp: 1.15, speed: 1.12, density: 1.14 } },
  { id: 36, name: 'Overcharge Colossus', tier: 3, unlockWave: 74, look: 'Unstable overloaded machine', hpBase: 5600, phases: 4, powers: ['overheat', 'explosiveVents'], color: '#FF4422', scale: { hp: 1.17, speed: 1.08, density: 1.15 } },

  // Tier 4 – Neptune to Kuiper (Waves 37–48)
  { id: 37, name: 'Abyssal Leviathan', tier: 4, unlockWave: 76, look: 'Serpentine deep-space beast', hpBase: 7000, phases: 5, powers: ['segmentedAttacks', 'jawBeams'], color: '#38BDF8', scale: { hp: 1.18, speed: 1.08, density: 1.15 } },
  { id: 38, name: 'Quantum Dualist', tier: 4, unlockWave: 78, look: 'Two linked entities', hpBase: 6500, phases: 5, powers: ['linkedHealth', 'mirroredPatterns'], color: '#88FFEE', scale: { hp: 1.17, speed: 1.10, density: 1.14 } },
  { id: 39, name: 'Stellar Parasite', tier: 4, unlockWave: 80, look: 'Organic-mechanical hybrid', hpBase: 6800, phases: 5, powers: ['screenCorruption', 'growingInfection'], color: '#66AA44', scale: { hp: 1.18, speed: 1.07, density: 1.16 } },
  { id: 40, name: 'Horizon Guardian', tier: 4, unlockWave: 82, look: 'Flat event-horizon disc', hpBase: 7200, phases: 5, powers: ['edgePressure', 'inwardSpirals'], color: '#C084FC', scale: { hp: 1.18, speed: 1.09, density: 1.15 } },
  { id: 41, name: 'Cascade Emperor', tier: 4, unlockWave: 84, look: 'Layered mandala structure', hpBase: 7500, phases: 5, powers: ['cascadingBulletFlowers'], color: '#FFAAFF', scale: { hp: 1.18, speed: 1.10, density: 1.17 } },
  { id: 42, name: 'Rift Walker', tier: 4, unlockWave: 86, look: 'Tears in space form', hpBase: 7000, phases: 5, powers: ['portalAttacks', 'crossDimensionalShots'], color: '#AA44FF', scale: { hp: 1.17, speed: 1.11, density: 1.15 } },
  { id: 43, name: 'Apex Predator', tier: 4, unlockWave: 88, look: 'Sleek apex hunter design', hpBase: 7300, phases: 5, powers: ['adaptivePatterns'], color: '#FF2244', scale: { hp: 1.18, speed: 1.12, density: 1.14 } },
  { id: 44, name: 'Bulwark Eternal', tier: 4, unlockWave: 90, look: 'Massive defensive citadel', hpBase: 8000, phases: 5, powers: ['nearImpenetrablePhases', 'punishment'], color: '#8899AA', scale: { hp: 1.19, speed: 1.06, density: 1.12 } },
  { id: 45, name: 'Chaos Architect', tier: 4, unlockWave: 92, look: 'Ever-shifting geometry', hpBase: 7600, phases: 5, powers: ['seededComplexPatterns'], color: '#FF66AA', scale: { hp: 1.18, speed: 1.10, density: 1.16 } },
  { id: 46, name: 'Solar Devourer', tier: 4, unlockWave: 94, look: 'Star-consuming entity', hpBase: 7800, phases: 5, powers: ['absorbRedirect'], color: '#FFCC22', scale: { hp: 1.18, speed: 1.08, density: 1.15 } },
  { id: 47, name: 'Null Sovereign', tier: 4, unlockWave: 96, look: 'Pure black with white accents', hpBase: 7400, phases: 5, powers: ['bulletDeletionZones', 'nullWaves'], color: '#E2E8F0', scale: { hp: 1.17, speed: 1.09, density: 1.14 } },
  { id: 48, name: 'Eternal Spiral', tier: 4, unlockWave: 98, look: 'Infinite spiral form', hpBase: 7700, phases: 5, powers: ['acceleratingSpirals'], color: '#66FFCC', scale: { hp: 1.18, speed: 1.11, density: 1.16 } },

  // Tier 5 – Endgame / True Bosses (Wave 49+)
  { id: 49, name: 'Galaxy Sovereign', tier: 5, unlockWave: 100, look: 'Immense throne-like entity', hpBase: 12000, phases: 6, powers: ['commandPreviousMechanics'], color: '#FFFFFF', scale: { hp: 1.20, speed: 1.10, density: 1.18 } },
  { id: 50, name: 'The Final Signal', tier: 5, unlockWave: 110, look: 'Abstract evolving pure data/energy form', hpBase: 15000, phases: 7, powers: ['fullyAdaptive', 'learnsPlayerHabits'], color: '#00FFCC', scale: { hp: 1.22, speed: 1.12, density: 1.20 } },
];

export const BOSS_CATALOG_50 = RAW_BOSSES_50.map((entry, idx) => {
  const bossType = ARCHETYPE_BY_TIER_MOD[(entry.id + entry.tier) % ARCHETYPE_BY_TIER_MOD.length];
  const visualTheme = THEME_CYCLE[(idx + entry.tier) % THEME_CYCLE.length];
  const powerLabel = entry.powers.map((p) => p.replace(/([A-Z])/g, ' $1').trim()).join(' • ');
  return {
    ...entry,
    idNum: entry.id,
    id: `boss_${entry.id}_${entry.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
    name: entry.name.toUpperCase(),
    bossType,
    visualTheme,
    accentColor: entry.color,
    hpScale: Math.max(0.85, Math.min(2.2, entry.hpBase / 2600)),
    maxAdds: Math.min(10, 4 + entry.tier),
    catalog50: true,
    signatureMechanic: `${entry.look} — ${powerLabel}`,
  };
});

export function getCatalogBossById(idOrNum) {
  if (typeof idOrNum === 'number') {
    return BOSS_CATALOG_50.find((b) => b.idNum === idOrNum) || null;
  }
  return BOSS_CATALOG_50.find((b) => b.id === idOrNum || String(b.idNum) === String(idOrNum)) || null;
}

export function getCatalogBossForWave(wave = 1, isBossRush = false) {
  const w = Math.max(1, Math.floor(wave || 1));
  if (isBossRush) {
    return BOSS_CATALOG_50[(w - 1) % BOSS_CATALOG_50.length];
  }
  // Map early waves 1-12 -> Tier 1 (1..12), mid -> Tier 2-3, late -> Tier 4-5
  const byUnlock = BOSS_CATALOG_50.filter((b) => b.unlockWave <= Math.max(4, w * 2));
  const pool = byUnlock.length > 0 ? byUnlock : [BOSS_CATALOG_50[0]];
  return pool[(Math.floor((w - 1) / 3) + w) % pool.length];
}
