/**
 * Mode lifecycle configuration & deterministic Daily Challenge seed generator.
 * All four modes (campaign, endless, boss_rush, daily) reuse the same core Game/WaveManager loop.
 */
export const MODE_DEFINITIONS = {
  campaign: {
    id: 'campaign',
    label: 'CAMPAIGN',
    shortLabel: 'CAMP',
    desc: '50-Level 10-Sector Story & Bosses',
    adaptiveAllowed: true,
    usesAuthoredLevels: true,
    limitedRecovery: false,
    accent: '#43eaff',
  },
  endless: {
    id: 'endless',
    label: 'ENDLESS',
    shortLabel: 'ENDL',
    desc: 'Escalating Survival & Score Chase',
    adaptiveAllowed: true,
    usesAuthoredLevels: false,
    limitedRecovery: false,
    accent: '#42ff9e',
  },
  boss_rush: {
    id: 'boss_rush',
    label: 'BOSS RUSH',
    shortLabel: 'RUSH',
    desc: 'Consecutive Sector Boss Gauntlet',
    adaptiveAllowed: false,
    usesAuthoredLevels: false,
    limitedRecovery: true,
    accent: '#ff385c',
  },
  daily: {
    id: 'daily',
    label: 'DAILY',
    shortLabel: 'DAILY',
    desc: 'Fixed-Seed Challenge (Non-Adaptive)',
    adaptiveAllowed: false,
    usesAuthoredLevels: false,
    limitedRecovery: false,
    accent: '#fbbf24',
  },
};

export function createSeededRngFromDate(dateStr = null) {
  const str = dateStr || new Date().toISOString().slice(0, 10);
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h |= 0;
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class ModeManager {
  constructor() {
    this.modeId = 'campaign';
    this.dailySeedDate = new Date().toISOString().slice(0, 10);
    this.rng = Math.random;
  }

  static listModes() {
    return Object.values(MODE_DEFINITIONS);
  }

  setMode(modeId = 'campaign', dateStr = null) {
    // Support legacy aliases ('standard' -> 'campaign', 'survival' -> 'endless') cleanly
    const alias = { standard: 'campaign', survival: 'endless', daily_challenge: 'daily' };
    const normalized = alias[modeId] || modeId;
    const def = MODE_DEFINITIONS[normalized] || MODE_DEFINITIONS.campaign;
    this.modeId = def.id;

    if (this.modeId === 'daily') {
      this.dailySeedDate = dateStr || new Date().toISOString().slice(0, 10);
      this.rng = createSeededRngFromDate(this.dailySeedDate);
    } else {
      this.rng = Math.random;
    }
    return def;
  }

  getConfig() {
    return MODE_DEFINITIONS[this.modeId] || MODE_DEFINITIONS.campaign;
  }

  isAdaptiveAllowed() {
    return Boolean(this.getConfig().adaptiveAllowed);
  }

  nextRandom() {
    return this.rng();
  }
}
