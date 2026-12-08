const SCORES_KEY = 'aether_drift_highscores_v1';
const SCORES_KEY_BY_DIFF = {
  normal: SCORES_KEY,
  hard: 'aether_drift_highscores_hard_v1',
  nightmare: 'aether_drift_highscores_nightmare_v1',
};
const TELEMETRY_KEY = 'aether_drift_telemetry_v1';
const AUDIO_KEY = 'aether_drift_audio_v1';
const TILT_KEY = 'aether_drift_tilt_prefs_v2';
const BOMB_TIP_KEY = 'sog_bomb_tip_seen_v1';

const DEFAULT_SCORES = [
  { initials: 'ACE', score: 6500, wave: 6 },
  { initials: 'VEX', score: 4200, wave: 4 },
  { initials: 'NEO', score: 2800, wave: 3 },
  { initials: 'ION', score: 1500, wave: 2 },
  { initials: 'DRF', score: 750, wave: 1 },
];

export class Storage {
  /**
   * Load sorted Top-5 high scores from localStorage (supports normal | hard | nightmare).
   * @param {'normal'|'hard'|'nightmare'} [difficulty]
   * @returns {Array<{initials: string, score: number, wave: number}>}
   */
  static getHighScores(difficulty = 'normal') {
    const key = SCORES_KEY_BY_DIFF[difficulty] || SCORES_KEY;
    try {
      const raw = localStorage.getItem(key);
      if (!raw) {
        return difficulty === 'normal' ? DEFAULT_SCORES.map((s) => ({ ...s })) : [];
      }
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed) || parsed.length === 0) {
        return difficulty === 'normal' ? DEFAULT_SCORES.map((s) => ({ ...s })) : [];
      }
      return parsed
        .filter((e) => e && typeof e.score === 'number')
        .sort((a, b) => b.score - a.score)
        .slice(0, 5);
    } catch {
      return difficulty === 'normal' ? DEFAULT_SCORES.map((s) => ({ ...s })) : [];
    }
  }

  /**
   * Check whether a score qualifies for the Top-5 leaderboard.
   * @param {number} score
   * @param {'normal'|'hard'|'nightmare'} [difficulty]
   */
  static isHighScore(score, difficulty = 'normal') {
    if (score <= 0) return false;
    const scores = Storage.getHighScores(difficulty);
    return scores.length < 5 || score > scores[scores.length - 1].score;
  }

  /**
   * Insert a new score into Top-5 and persist.
   * @param {string} initials
   * @param {number} score
   * @param {number} wave
   * @param {'normal'|'hard'|'nightmare'} [difficulty]
   */
  static saveHighScore(initials, score, wave, difficulty = 'normal') {
    const cleanInitials = (initials || 'PLY')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 3)
      .padEnd(3, '_');

    const scores = Storage.getHighScores(difficulty);
    scores.push({
      initials: cleanInitials,
      score: Math.floor(score),
      wave: Math.max(1, Math.floor(wave)),
    });
    scores.sort((a, b) => b.score - a.score);
    const top5 = scores.slice(0, 5);

    const key = SCORES_KEY_BY_DIFF[difficulty] || SCORES_KEY;
    try {
      localStorage.setItem(key, JSON.stringify(top5));
    } catch {
      // Ignore storage quota / privacy mode errors
    }
    return top5;
  }

  static getAudioPrefs() {
    try {
      const raw = localStorage.getItem(AUDIO_KEY);
      if (!raw) return { muted: false, volume: 0.65, sfxVolume: 1.0, musicVolume: 1.0 };
      const parsed = JSON.parse(raw);
      return {
        muted: Boolean(parsed.muted),
        volume:
          typeof parsed.volume === 'number'
            ? Math.max(0, Math.min(1, parsed.volume))
            : 0.65,
        sfxVolume:
          typeof parsed.sfxVolume === 'number'
            ? Math.max(0, Math.min(1, parsed.sfxVolume))
            : 1.0,
        musicVolume:
          typeof parsed.musicVolume === 'number'
            ? Math.max(0, Math.min(1, parsed.musicVolume))
            : 1.0,
      };
    } catch {
      return { muted: false, volume: 0.65, sfxVolume: 1.0, musicVolume: 1.0 };
    }
  }

  static saveAudioPrefs(muted, volume, sfxVolume = null, musicVolume = null) {
    try {
      const prev = Storage.getAudioPrefs();
      localStorage.setItem(
        AUDIO_KEY,
        JSON.stringify({
          muted: Boolean(muted),
          volume: Number(volume),
          sfxVolume: sfxVolume !== null ? Math.max(0, Math.min(1, Number(sfxVolume))) : prev.sfxVolume,
          musicVolume: musicVolume !== null ? Math.max(0, Math.min(1, Number(musicVolume))) : prev.musicVolume,
        })
      );
    } catch {
      // Ignore storage errors
    }
  }

  static getTiltPrefs() {
    try {
      const raw = localStorage.getItem(TILT_KEY);
      if (!raw) return { enabled: false, sensitivity: 1.5 };
      const parsed = JSON.parse(raw);
      return {
        enabled: Boolean(parsed.enabled),
        sensitivity:
          typeof parsed.sensitivity === 'number'
            ? Math.max(0.5, Math.min(3.5, parsed.sensitivity))
            : 1.5,
      };
    } catch {
      return { enabled: false, sensitivity: 1.5 };
    }
  }

  static saveTiltPrefs(enabled, sensitivity) {
    try {
      localStorage.setItem(
        TILT_KEY,
        JSON.stringify({
          enabled: Boolean(enabled),
          sensitivity: Number(sensitivity),
        })
      );
    } catch {
      // Ignore storage errors
    }
  }

  static SESSION_KEY = 'aether_drift_session_v1';
  static CAREER_KEY = 'aether_drift_career_v1';
  static TUTORIAL_KEY = 'aether_drift_tutorial_v1';
  static SKIN_KEY = 'aether_drift_skin_v1';
  static HANDEDNESS_KEY = 'aether_drift_handedness_v1';
  static PERF_KEY = 'aether_drift_perf_mode_v1';
  static VFX_TIER_KEY = 'aether_drift_vfx_tier_v1';
  static PERKS_KEY = 'aether_drift_perks_v1';
  static AUTO_PICK_PERKS_KEY = 'aether_drift_auto_pick_perks_v1';
  static AIM_MODE_KEY = 'aether_drift_aim_mode_v1';
  static SCREEN_SHAKE_KEY = 'aether_drift_screen_shake_v1';
  static TOUCH_OVERLAY_KEY = 'aether_drift_touch_overlay_v1';
  static AUTO_FIRE_KEY = 'aether_drift_autofire_v1';
  static TOUCH_BTN_SIZE_KEY = 'aether_drift_btn_size_v1';
  static COMPACT_CONTROLS_KEY = 'aether_drift_compact_controls_v1';
  static JOYSTICK_SENS_KEY = 'aether_drift_joy_sens_v1';
  static REDUCED_MOTION_KEY = 'aether_drift_reduced_motion_v1';
  static XP_KEY = 'aether_drift_pilot_xp_v1';

  static PILOT_RANKS = [
    { rank: 1, name: 'CADET', minXp: 0, nextXp: 3000, badge: '⭐' },
    { rank: 2, name: 'CORSAIR', minXp: 3000, nextXp: 10000, badge: '⭐⭐' },
    { rank: 3, name: 'VANGUARD', minXp: 10000, nextXp: 25000, badge: '⭐⭐⭐' },
    { rank: 4, name: 'STAR ACE', minXp: 25000, nextXp: 50000, badge: '🎖️' },
    { rank: 5, name: 'FLEET MARSHAL', minXp: 50000, nextXp: 100000, badge: '👑' },
  ];

  static getPilotXp() {
    try {
      const val = localStorage.getItem(Storage.XP_KEY);
      return Math.max(0, parseInt(val, 10) || 0);
    } catch {
      return 0;
    }
  }

  static addPilotXp(amount) {
    try {
      const cur = Storage.getPilotXp();
      const next = cur + Math.max(0, Math.floor(amount || 0));
      localStorage.setItem(Storage.XP_KEY, String(next));
      return next;
    } catch {
      return 0;
    }
  }

  static getPilotRank(xp = null) {
    const curXp = xp !== null ? xp : Storage.getPilotXp();
    const ranks = Storage.PILOT_RANKS;
    let current = ranks[0];
    for (const r of ranks) {
      if (curXp >= r.minXp) {
        current = r;
      }
    }
    const range = current.nextXp - current.minXp;
    const progress = Math.max(0, Math.min(1, (curXp - current.minXp) / range));
    return {
      rank: current.rank,
      name: current.name,
      badge: current.badge,
      currentXp: curXp,
      minXp: current.minXp,
      nextXp: current.nextXp,
      progress,
    };
  }

  static getUnlockedSkins() {
    const career = Storage.getCareerStats();
    const rank = Storage.getPilotRank();
    const prog = Storage.getCampaignProgress?.() || { rewardUnlocks: [] };
    const tokens = new Set(prog.rewardUnlocks || []);
    const bestWave = career.highestWave || 1;
    let extraSkins = [];
    try {
      const raw = localStorage.getItem('aether_drift_skin_unlocks_v1');
      if (raw) extraSkins = JSON.parse(raw);
    } catch (_) {}
    const bonusSet = new Set(Array.isArray(extraSkins) ? extraSkins : []);
    return [
      { id: 'cyan', name: 'CYAN', color: '#38f2ff', unlocked: true, desc: 'STANDARD FLEET INTERCEPTOR' },
      { id: 'crimson', name: 'CRIMSON', color: '#ff385c', unlocked: bestWave >= 3 || rank.rank >= 2 || tokens.has('skin:crimson') || bonusSet.has('crimson'), desc: 'UNLOCK: WAVE 3, CORSAIR RANK OR CAMPAIGN LV 37' },
      { id: 'gold', name: 'GOLD', color: '#ffd700', unlocked: bestWave >= 6 || rank.rank >= 3 || tokens.has('skin:gold') || tokens.has('skin:cobalt') || bonusSet.has('gold'), desc: 'UNLOCK: WAVE 6 OR VANGUARD RANK' },
      { id: 'void', name: 'VOID', color: '#a855f7', unlocked: bestWave >= 10 || rank.rank >= 4 || tokens.has('skin:void') || bonusSet.has('void'), desc: 'UNLOCK: WAVE 10, STAR ACE RANK OR CAMPAIGN LV 50' },
    ];
  }

  static unlockShipSkin(skinId) {
    if (!skinId) return false;
    try {
      const raw = localStorage.getItem('aether_drift_skin_unlocks_v1');
      const list = raw ? JSON.parse(raw) : [];
      if (!list.includes(skinId)) {
        list.push(skinId);
        localStorage.setItem('aether_drift_skin_unlocks_v1', JSON.stringify(list));
      }
      return true;
    } catch {
      return false;
    }
  }

  static SHIP_TRAILS = [
    { id: 'ion_cyan', name: 'ION CYAN', color: '#38f2ff', mid: '#a855f7', tip: '#fb923c', cost: 0, desc: 'Standard Aether ion wake' },
    { id: 'plasma_violet', name: 'PLASMA VIOLET', color: '#e879f9', mid: '#9333ea', tip: '#38bdf8', cost: 600, desc: 'High-energy rift exhaust' },
    { id: 'solar_amber', name: 'SOLAR FLARE', color: '#fde047', mid: '#f97316', tip: '#ef4444', cost: 900, desc: 'Superheated corona stream' },
    { id: 'crimson_nova', name: 'CRIMSON NOVA', color: '#fb7185', mid: '#e11d48', tip: '#fbbf24', cost: 1200, desc: 'Aggressive crimson nova jet' },
    { id: 'aether_prism', name: 'AETHER PRISM', color: '#7df9ff', mid: '#34d399', tip: '#f472d0', cost: 1800, desc: 'Prismatic warp-core slipstream' },
  ];

  static getShipTrail() {
    try {
      return localStorage.getItem('aether_drift_trail_v1') || 'ion_cyan';
    } catch {
      return 'ion_cyan';
    }
  }

  static setShipTrail(trailId) {
    try {
      localStorage.setItem('aether_drift_trail_v1', trailId || 'ion_cyan');
    } catch (_) {}
  }

  static getTrailUnlocks() {
    try {
      const raw = localStorage.getItem('aether_drift_trail_unlocks_v1');
      const arr = raw ? JSON.parse(raw) : [];
      return Array.from(new Set(['ion_cyan', ...(Array.isArray(arr) ? arr : [])]));
    } catch {
      return ['ion_cyan'];
    }
  }

  static unlockShipTrail(trailId, cost = 0) {
    const unlocked = Storage.getTrailUnlocks();
    if (unlocked.includes(trailId)) return { ok: true, alreadyUnlocked: true, scrap: Storage.getScrap() };
    const spend = Storage.spendScrap(cost);
    if (!spend.ok) return { ok: false, scrap: spend.scrap };
    unlocked.push(trailId);
    try {
      localStorage.setItem('aether_drift_trail_unlocks_v1', JSON.stringify(unlocked));
    } catch (_) {}
    return { ok: true, alreadyUnlocked: false, scrap: spend.scrap };
  }

  static getDailyChallenge(dateStr = null) {
    let dayInt = 0;
    if (dateStr) {
      for (let i = 0; i < dateStr.length; i++) dayInt = (dayInt * 31 + dateStr.charCodeAt(i)) >>> 0;
    } else {
      const d = new Date();
      dayInt = d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
    }
    const challenges = [
      {
        id: 'hyperspace',
        name: 'HYPERSPACE SURGE',
        desc: '+25% Thruster Output, +50% Mission Score Multiplier',
        scoreMult: 1.5,
        speedMult: 1.25,
      },
      {
        id: 'swarm',
        name: 'SWARM INCURSION',
        desc: '+35% Interceptor Density, +40% Mission Score Multiplier',
        scoreMult: 1.4,
        speedMult: 1.0,
      },
      {
        id: 'heavy_metal',
        name: 'HEAVY METAL',
        desc: '+25% Armored Hull Plates, +60% Mission Score Multiplier',
        scoreMult: 1.6,
        speedMult: 1.0,
      },
      {
        id: 'glass_cannon',
        name: 'GLASS CANNON',
        desc: 'Overclocked Laser Capacitors, 50% Hull Integrity, +75% Score',
        scoreMult: 1.75,
        speedMult: 1.1,
      },
      {
        id: 'nuclear_surge',
        name: 'NUCLEAR SURGE',
        desc: '+2 Starting Atoms, +30% Blast Radius & +55% Score',
        scoreMult: 1.55,
        speedMult: 1.0,
        extraAtoms: 2,
        atomRadiusMult: 1.3,
      },
      {
        id: 'hyper_salvage',
        name: 'SALVAGE OVERCLOCK',
        desc: '+25% Fire Rate & +65% Mission Score Multiplier',
        scoreMult: 1.65,
        speedMult: 1.08,
        fireRateMult: 1.25,
      },
    ];
    return challenges[dayInt % challenges.length];
  }

  static getHandedness() {
    try {
      return localStorage.getItem(Storage.HANDEDNESS_KEY) || 'normal';
    } catch {
      return 'normal';
    }
  }

  static setHandedness(val) {
    try {
      localStorage.setItem(Storage.HANDEDNESS_KEY, String(val));
    } catch (_) { }
  }

  static getPerformanceMode() {
    return Storage.getVfxTier() === 'LOW';
  }

  static setPerformanceMode(val) {
    Storage.setVfxTier(val ? 'LOW' : 'ULTRA');
  }

  static getVfxTier() {
    try {
      const stored = localStorage.getItem(Storage.VFX_TIER_KEY);
      if (stored === 'LOW' || stored === 'MED' || stored === 'ULTRA') return stored;
      const perf = localStorage.getItem(Storage.PERF_KEY);
      if (perf !== null) return perf === 'true' ? 'LOW' : 'ULTRA';
      if (typeof window !== 'undefined') {
        const isMobile = Boolean(
          (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
          window.innerWidth < 640
        );
        return isMobile ? 'MED' : 'ULTRA';
      }
      return 'ULTRA';
    } catch {
      return 'MED';
    }
  }

  static setVfxTier(tier) {
    try {
      const normalized = tier === 'LOW' ? 'LOW' : tier === 'MED' ? 'MED' : 'ULTRA';
      localStorage.setItem(Storage.VFX_TIER_KEY, normalized);
      localStorage.setItem(Storage.PERF_KEY, String(normalized === 'LOW'));
    } catch (_) { }
  }

  static cycleVfxTier() {
    const cur = Storage.getVfxTier();
    const next = cur === 'LOW' ? 'MED' : cur === 'MED' ? 'ULTRA' : 'LOW';
    Storage.setVfxTier(next);
    return next;
  }

  static getActivePerks() {
    try {
      const raw = localStorage.getItem(Storage.PERKS_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  static setActivePerks(perks) {
    try {
      localStorage.setItem(Storage.PERKS_KEY, JSON.stringify(perks || []));
    } catch (_) { }
  }

  static clearActivePerks() {
    try {
      localStorage.removeItem(Storage.PERKS_KEY);
    } catch (_) { }
  }

  static getAutoPickPerks() {
    try {
      const val = localStorage.getItem(Storage.AUTO_PICK_PERKS_KEY);
      return val === null ? true : val === 'true';
    } catch {
      return true;
    }
  }

  static setAutoPickPerks(val) {
    try {
      localStorage.setItem(Storage.AUTO_PICK_PERKS_KEY, val ? 'true' : 'false');
    } catch (_) { }
  }

  static toggleAutoPickPerks() {
    const cur = Storage.getAutoPickPerks();
    const next = !cur;
    Storage.setAutoPickPerks(next);
    return next;
  }

  static getAimMode() {
    try {
      return localStorage.getItem(Storage.AIM_MODE_KEY) || '360';
    } catch {
      return '360';
    }
  }

  static setAimMode(mode) {
    try {
      localStorage.setItem(Storage.AIM_MODE_KEY, mode === 'classic' ? 'classic' : '360');
    } catch (_) { }
  }

  static toggleAimMode() {
    const next = Storage.getAimMode() === 'classic' ? '360' : 'classic';
    Storage.setAimMode(next);
    return next;
  }

  static getScreenShake() {
    try {
      const val = localStorage.getItem(Storage.SCREEN_SHAKE_KEY);
      if (val !== null) return Number(val);
      return 1.0;
    } catch {
      return 1.0;
    }
  }

  static setScreenShake(val) {
    try {
      localStorage.setItem(Storage.SCREEN_SHAKE_KEY, String(val));
    } catch (_) { }
  }

  static cycleScreenShake() {
    const cur = Storage.getScreenShake();
    const next = cur >= 0.99 ? 0.75 : cur >= 0.7 ? 0.5 : cur >= 0.4 ? 0 : 1.0;
    Storage.setScreenShake(next);
    return next;
  }

  static hasSeenTouchOverlay() {
    try {
      if (localStorage.getItem(Storage.TOUCH_OVERLAY_KEY) === 'true') return true;
      return (Storage.getCareerStats().totalRuns || 0) >= 1;
    } catch {
      return false;
    }
  }

  static setSeenTouchOverlay(val = true) {
    try {
      localStorage.setItem(Storage.TOUCH_OVERLAY_KEY, String(val));
    } catch (_) { }
  }

  static getCareerStats() {
    const fallback = { totalRuns: 0, totalKills: 0, highestWave: 1, bossesDefeated: 0 };
    try {
      const raw = localStorage.getItem(Storage.CAREER_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return {
        totalRuns: Number(parsed.totalRuns) || 0,
        totalKills: Number(parsed.totalKills) || 0,
        highestWave: Math.max(1, Number(parsed.highestWave) || 1),
        bossesDefeated: Number(parsed.bossesDefeated) || 0,
      };
    } catch {
      return fallback;
    }
  }

  static recordCareerProgress(wave, killsGained = 0, bossKillsGained = 0) {
    try {
      const cur = Storage.getCareerStats();
      cur.totalKills += killsGained;
      cur.bossesDefeated += bossKillsGained;
      cur.highestWave = Math.max(cur.highestWave, wave);
      localStorage.setItem(Storage.CAREER_KEY, JSON.stringify(cur));
    } catch (_) { }
  }

  static recordRunCompleted() {
    try {
      const cur = Storage.getCareerStats();
      cur.totalRuns += 1;
      localStorage.setItem(Storage.CAREER_KEY, JSON.stringify(cur));
    } catch (_) { }
  }

  static getShipSkin() {
    try {
      return localStorage.getItem(Storage.SKIN_KEY) || 'cyan'; // 'cyan' | 'gold' | 'crimson' | 'void'
    } catch {
      return 'cyan';
    }
  }

  static setShipSkin(skin) {
    try {
      localStorage.setItem(Storage.SKIN_KEY, skin);
    } catch (_) { }
  }

  static isTutorialCompleted() {
    try {
      return localStorage.getItem(Storage.TUTORIAL_KEY) === 'true';
    } catch {
      return false;
    }
  }

  static setTutorialCompleted(val = true) {
    try {
      localStorage.setItem(Storage.TUTORIAL_KEY, String(val));
    } catch (_) { }
  }

  static isBombTipSeen() {
    try {
      return localStorage.getItem(BOMB_TIP_KEY) === 'true';
    } catch {
      return false;
    }
  }

  static setBombTipSeen(val = true) {
    try {
      localStorage.setItem(BOMB_TIP_KEY, String(Boolean(val)));
    } catch (_) { }
  }

  static getAutoFire() {
    try {
      const val = localStorage.getItem(Storage.AUTO_FIRE_KEY);
      return val === null ? true : val === 'true';
    } catch {
      return true;
    }
  }

  static setAutoFire(val) {
    try {
      localStorage.setItem(Storage.AUTO_FIRE_KEY, val ? 'true' : 'false');
    } catch (_) { }
  }

  static getTouchButtonSize() {
    try {
      const val = localStorage.getItem(Storage.TOUCH_BTN_SIZE_KEY);
      return val === 'S' || val === 'L' ? val : 'M';
    } catch {
      return 'M';
    }
  }

  static setTouchButtonSize(size) {
    try {
      const normalized = size === 'S' || size === 'L' ? size : 'M';
      localStorage.setItem(Storage.TOUCH_BTN_SIZE_KEY, normalized);
    } catch (_) { }
  }

  static cycleTouchButtonSize() {
    const cur = Storage.getTouchButtonSize();
    const next = cur === 'S' ? 'M' : cur === 'M' ? 'L' : 'S';
    Storage.setTouchButtonSize(next);
    return next;
  }

  static getCompactControls() {
    try {
      return localStorage.getItem(Storage.COMPACT_CONTROLS_KEY) === 'true';
    } catch {
      return false;
    }
  }

  static setCompactControls(enabled) {
    try {
      localStorage.setItem(Storage.COMPACT_CONTROLS_KEY, enabled ? 'true' : 'false');
    } catch (_) { }
  }

  static toggleCompactControls() {
    const next = !Storage.getCompactControls();
    Storage.setCompactControls(next);
    return next;
  }

  static getJoystickSensitivity() {
    try {
      const val = parseFloat(localStorage.getItem(Storage.JOYSTICK_SENS_KEY));
      if (!Number.isNaN(val) && val >= 0.6 && val <= 1.8) return val;
      return 1.0;
    } catch {
      return 1.0;
    }
  }

  static setJoystickSensitivity(val) {
    try {
      const clamped = Math.max(0.75, Math.min(1.5, Number(val) || 1.0));
      localStorage.setItem(Storage.JOYSTICK_SENS_KEY, String(clamped));
    } catch (_) { }
  }

  static cycleJoystickSensitivity() {
    const cur = Storage.getJoystickSensitivity();
    const next = cur < 0.9 ? 1.0 : cur < 1.15 ? 1.25 : cur < 1.4 ? 1.5 : 0.75;
    Storage.setJoystickSensitivity(next);
    return next;
  }

  static JOYSTICK_MODE_KEY = 'sog_joystick_mode_v1';
  static TOUCH_OPACITY_KEY = 'sog_touch_opacity_v1';
  static TOUCH_OFFSET_KEY = 'sog_touch_offset_v1';

  static getTouchOffset() {
    try {
      const val = localStorage.getItem(Storage.TOUCH_OFFSET_KEY);
      return val === 'high' || val === 'low' ? val : 'std';
    } catch {
      return 'std';
    }
  }

  static setTouchOffset(val) {
    try {
      const clean = val === 'high' || val === 'low' ? val : 'std';
      localStorage.setItem(Storage.TOUCH_OFFSET_KEY, clean);
    } catch (_) {}
  }

  static cycleTouchOffset() {
    const order = ['std', 'high', 'low'];
    const cur = Storage.getTouchOffset();
    const next = order[(order.indexOf(cur) + 1) % order.length];
    Storage.setTouchOffset(next);
    return next;
  }

  static getJoystickMode() {
    try {
      return localStorage.getItem(Storage.JOYSTICK_MODE_KEY) === 'floating' ? 'floating' : 'fixed';
    } catch {
      return 'fixed';
    }
  }

  static setJoystickMode(mode) {
    try {
      localStorage.setItem(Storage.JOYSTICK_MODE_KEY, mode === 'floating' ? 'floating' : 'fixed');
    } catch (_) {}
  }

  static toggleJoystickMode() {
    const next = Storage.getJoystickMode() === 'floating' ? 'fixed' : 'floating';
    Storage.setJoystickMode(next);
    return next;
  }

  static getTouchOpacity() {
    try {
      const val = parseFloat(localStorage.getItem(Storage.TOUCH_OPACITY_KEY));
      if (!Number.isNaN(val) && val >= 0.45 && val <= 1.0) return val;
      return 1.0;
    } catch {
      return 1.0;
    }
  }

  static setTouchOpacity(val) {
    try {
      const clamped = Math.max(0.55, Math.min(1.0, Number(val) || 1.0));
      localStorage.setItem(Storage.TOUCH_OPACITY_KEY, String(clamped));
    } catch (_) {}
  }

  static cycleTouchOpacity() {
    const cur = Storage.getTouchOpacity();
    const next = cur > 0.88 ? 0.75 : cur > 0.65 ? 0.55 : 1.0;
    Storage.setTouchOpacity(next);
    return next;
  }

  static HIGH_CONTRAST_KEY = 'sog_high_contrast_shots_v1';
  static HAPTICS_KEY = 'sog_haptics_enabled_v1';

  static getHighContrastShots() {
    try {
      return localStorage.getItem(Storage.HIGH_CONTRAST_KEY) === 'true';
    } catch {
      return false;
    }
  }

  static setHighContrastShots(val) {
    try {
      localStorage.setItem(Storage.HIGH_CONTRAST_KEY, val ? 'true' : 'false');
    } catch (_) {}
  }

  static toggleHighContrastShots() {
    const next = !Storage.getHighContrastShots();
    Storage.setHighContrastShots(next);
    return next;
  }

  static getHapticsEnabled() {
    try {
      const val = localStorage.getItem(Storage.HAPTICS_KEY);
      return val === null ? true : val === 'true';
    } catch {
      return true;
    }
  }

  static setHapticsEnabled(val) {
    try {
      localStorage.setItem(Storage.HAPTICS_KEY, val ? 'true' : 'false');
    } catch (_) {}
  }

  static toggleHapticsEnabled() {
    const next = !Storage.getHapticsEnabled();
    Storage.setHapticsEnabled(next);
    return next;
  }

  static getReducedMotion() {
    try {
      const stored = localStorage.getItem(Storage.REDUCED_MOTION_KEY);
      if (stored !== null) return stored === 'true';
      if (typeof window !== 'undefined' && window.matchMedia) {
        return Boolean(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      }
      return false;
    } catch {
      return false;
    }
  }

  static setReducedMotion(val) {
    try {
      localStorage.setItem(Storage.REDUCED_MOTION_KEY, val ? 'true' : 'false');
    } catch (_) { }
  }

  static toggleReducedMotion() {
    const next = !Storage.getReducedMotion();
    Storage.setReducedMotion(next);
    return next;
  }

  static BATTERY_SAVER_KEY = 'aether_drift_battery_saver_v1';

  static getBatterySaver() {
    try {
      return localStorage.getItem(Storage.BATTERY_SAVER_KEY) === 'true';
    } catch {
      return false;
    }
  }

  static setBatterySaver(val) {
    try {
      localStorage.setItem(Storage.BATTERY_SAVER_KEY, val ? 'true' : 'false');
    } catch (_) {}
  }

  static toggleBatterySaver() {
    const next = !Storage.getBatterySaver();
    Storage.setBatterySaver(next);
    return next;
  }

  static saveActiveSession(data) {
    try {
      const json = JSON.stringify(data);
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(Storage.SESSION_KEY, json);
      }
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem(Storage.SESSION_KEY, json);
      }
    } catch (_) { }
  }

  static getActiveSession() {
    try {
      let raw = typeof localStorage !== 'undefined' ? localStorage.getItem(Storage.SESSION_KEY) : null;
      if (!raw && typeof sessionStorage !== 'undefined') {
        raw = sessionStorage.getItem(Storage.SESSION_KEY);
      }
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  static clearActiveSession() {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(Storage.SESSION_KEY);
      }
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.removeItem(Storage.SESSION_KEY);
      }
    } catch (_) { }
  }

  static SCRAP_KEY = 'aether_drift_scrap_v1';
  static PENDING_SCRAP_KEY = 'aether_drift_pending_scrap_v1';
  static TOTAL_POINTS_EARNED_KEY = 'aether_drift_total_points_v1';
  static HANGAR_UNLOCKS_KEY = 'aether_drift_hangar_unlocks_v1';
  static HANGAR_LOADOUT_KEY = 'aether_drift_hangar_loadout_v1';
  static ADS_REMOVED_KEY = 'aether_drift_ads_removed_v1';
  static IAP_OWNED_KEY = 'aether_drift_iap_owned_v1';
  static DAILY_STREAK_KEY = 'aether_drift_daily_streak_v1';
  static DAILY_STREAK_REWARDS = [200, 250, 300, 350, 400, 500, 600];

  static STORE_CATALOG = [
    {
      id: 'free_scrap_ad',
      sku: null,
      kind: 'ad',
      name: 'SUPPLY DROP +500',
      priceLabel: 'WATCH AD',
      cost: 0,
      benefit: '+500 ⬡ Free Scrap',
      effect: 'Instant Hangar salvage drop',
      stats: 'REWARDED AD · +500 ⬡',
      flavor: 'Broadcast tactical telemetry to receive a free supply drop.',
      accent: '#42ff9e',
    },
    {
      id: 'remove_ads_vip',
      sku: 'remove_ads_vip',
      kind: 'iap_nonconsumable',
      name: 'NO ADS + VIP PACK',
      priceLabel: '$1.99',
      cost: 0,
      benefit: 'Ad-Free + 2,500 ⬡',
      effect: 'Permanent interstitial removal',
      stats: 'NO ADS FOREVER · +2,500 ⬡',
      flavor: 'Removes all interstitial ads forever & funds +2,500 Scrap.',
      accent: '#ffbe4d',
    },
    {
      id: 'scrap_pack_small',
      sku: 'scrap_pack_small',
      kind: 'iap_consumable',
      name: 'SCRAP CACHE',
      priceLabel: '$0.99',
      cost: 0,
      benefit: '+3,000 ⬡ Scrap',
      effect: 'Fast weapon & dash upgrade boost',
      stats: 'INSTANT +3,000 ⬡ SCRAP',
      flavor: 'Compact tactical salvage reserve for immediate Hangar upgrades.',
      accent: '#38f2ff',
    },
    {
      id: 'scrap_pack_mega',
      sku: 'scrap_pack_mega',
      kind: 'iap_consumable',
      name: 'FLEET ARMORY CRATE',
      priceLabel: '$2.99',
      cost: 0,
      benefit: '+12,000 ⬡ Scrap',
      effect: 'Unlocks top-tier Hangar gear',
      stats: 'INSTANT +12,000 ⬡ SCRAP',
      flavor: 'Heavy armory reserve engineered for endgame builds.',
      accent: '#e879f9',
    },
  ];

  static HANGAR_CATALOG = {
    weapons: [
      { id: 'standard', name: 'STANDARD BURST', cost: 0, benefit: 'Balanced Vulcan', effect: 'Default steady fire cadence', stats: '100% DMG · 100% RATE', flavor: 'Fleet-issue twin-mount rapid kinetic blaster.', accent: '#00f0ff' },
      { id: 'heavy_cannon', name: 'HEAVY CANNON', cost: 9000, benefit: '+40% Damage, -20% Rate', effect: 'High-impact armor-breaking bolts', stats: '+40% DMG · -20% RATE', flavor: 'Brutal close-range firepower. Favored by aggressive pilots.', accent: '#00f0ff' },
      { id: 'twin_linked', name: 'TWIN LINKED', cost: 11000, benefit: '2 Streams, -12% Dmg', effect: 'Wide dual-barrel coverage', stats: '2 STREAMS · 88% DMG', flavor: 'Dual synchronized barrels for wider lane suppression.', accent: '#00f0ff' },
      { id: 'spread_shot', name: 'SPREAD SHOT', cost: 13000, benefit: '3-Way Wide Fan', effect: 'Effective vs fast swarms', stats: '3 STREAMS · SWARM CLEAR', flavor: 'Tri-bore scatter emitter tuned for intercepting swarm waves.', accent: '#00f0ff' },
      { id: 'rail_lance', name: 'RAIL LANCE', cost: 17500, benefit: '+55% Dmg, +2 Pierce', effect: 'Piercing hyper-velocity bolts', stats: '+55% DMG · +2 PIERCE', flavor: 'Magnetic rail accelerator punching straight through armored ranks.', accent: '#00f0ff' },
    ],
    dash: [
      { id: 'standard_phase', name: 'STANDARD PHASE', cost: 0, benefit: 'Default Phase Shift', effect: 'Balanced burst & cooldown', stats: '100% RNG · 100% CD', flavor: 'Standard military phase-thruster array.', accent: '#bf5fff' },
      { id: 'afterimage', name: 'AFTERIMAGE', cost: 7500, benefit: 'Damaging Echoes', effect: 'Dash trail blasts hostiles', stats: '+TRAIL DMG · 100% CD', flavor: 'Unstable slipstream wakes detonate into plasma arcs behind you.', accent: '#bf5fff' },
      { id: 'blink', name: 'BLINK', cost: 12000, benefit: '+35% Range, +20% CD', effect: 'Longer tactical warp leap', stats: '+35% RNG · +20% CD', flavor: 'Extended subspace jump for escaping tight bullet cages.', accent: '#bf5fff' },
      { id: 'capacitor_dash', name: 'CAPACITOR DASH', cost: 14000, benefit: '+1 Max Charge, +10% CD', effect: 'Extra charge in reserve', stats: '+1 CHARGE · +10% CD', flavor: 'Dual-bank reserve cells for emergency consecutive evades.', accent: '#bf5fff' },
    ],
    passives: [
      { id: 'orb_attractor', name: 'ORB ATTRACTOR', cost: 6000, benefit: '+45% Magnet Range', effect: 'Pulls drops from further away', stats: '+45% PICKUP PULL', flavor: 'Tuned tractor field sweeps loose salvage safely into your hull.', accent: '#60a5fa' },
      { id: 'combo_stabilizer', name: 'COMBO STABILIZER', cost: 8000, benefit: '+35% Combo Duration', effect: 'Combo timer decays slower', stats: '+35% COMBO HOLD', flavor: 'Tactical telemetry buffer preserves kill chains between spawns.', accent: '#60a5fa' },
      { id: 'emergency_repair', name: 'EMERGENCY REPAIR', cost: 10000, benefit: 'Auto +30 HP @ 15%', effect: 'Once per run life saver', stats: '1X AUTO +30 HP', flavor: 'Reserve nanite canister fires automatically at critical hull integrity.', accent: '#60a5fa' },
      { id: 'threat_scanner', name: 'THREAT SCANNER', cost: 9000, benefit: 'Elite Target Locks', effect: 'Highlights elites & +20% pts', stats: 'ELITE WARN · +20% PTS', flavor: 'Predictive threat-radar tags high-value vanguard hulls early.', accent: '#60a5fa' },
      { id: 'heat_sink', name: 'HEAT SINK', cost: 11000, benefit: '-30% Weapon Heat', effect: 'Sustained fire before overheat', stats: '-30% HEAT BUILDUP', flavor: 'Cryo-cooled barrel shrouds extend full-auto firing windows.', accent: '#60a5fa' },
    ],
    atomCore: [
      { id: 'standard_atom', name: 'STANDARD CORE', cost: 0, benefit: 'Default Atom Charge', effect: 'Balanced blast radius & dmg', stats: '100% RAD · 100% DMG', flavor: 'Regulation orbital fusion payload.', accent: '#ff2d95' },
      { id: 'wide_burst', name: 'WIDE BURST', cost: 10000, benefit: '+30% Radius, -10% Dmg', effect: 'Sweeps wider bullet fields', stats: '+30% RAD · -10% DMG', flavor: 'Dispersion warhead engineered for massive screen-clearing coverage.', accent: '#ff2d95' },
      { id: 'focused_singularity', name: 'SINGULARITY', cost: 13500, benefit: '+55% Dmg + Pulls In', effect: 'Smaller radius, crushes cores', stats: '-25% RAD · +55% DMG', flavor: 'Micro-gravity implosion yanks scattered hostiles into ground zero.', accent: '#ff2d95' },
      { id: 'chain_reaction', name: 'CHAIN REACTION', cost: 16000, benefit: '40% Mini-Blasts', effect: 'Atom kills chain-detonate', stats: '40% CHAIN BLASTS', flavor: 'Unstable fission shrapnel cascades across clustered formations.', accent: '#ff2d95' },
    ],
  };

  static getScrap() {
    try {
      const val = parseInt(localStorage.getItem(Storage.SCRAP_KEY), 10);
      return Number.isNaN(val) ? 0 : Math.max(0, val);
    } catch {
      return 0;
    }
  }

  static getCredits() {
    return Storage.getScrap();
  }

  static addScrap(amount, { queueSync = true } = {}) {
    const delta = Math.max(0, Math.floor(amount || 0));
    const next = Storage.getScrap() + delta;
    try {
      localStorage.setItem(Storage.SCRAP_KEY, String(next));
      if (delta > 0) {
        const total = Storage.getTotalPointsEarned() + delta;
        localStorage.setItem(Storage.TOTAL_POINTS_EARNED_KEY, String(total));
        if (queueSync) {
          const pending = Storage.getPendingScrapSync() + delta;
          localStorage.setItem(Storage.PENDING_SCRAP_KEY, String(pending));
        }
      }
    } catch (_) { }
    return next;
  }

  static getTotalPointsEarned() {
    try {
      const val = parseInt(localStorage.getItem(Storage.TOTAL_POINTS_EARNED_KEY), 10);
      return Number.isNaN(val) ? 0 : Math.max(0, val);
    } catch {
      return 0;
    }
  }

  static getTacticalSuggestion({ campaignLevel = 1, gameMode = 'standard' } = {}) {
    const scrap = Storage.getScrap();
    const unlocked = Storage.getHangarUnlocks();
    const loadout = Storage.getHangarLoadout();
    const catalog = Storage.HANGAR_CATALOG || {};
    const flat = [];
    for (const cat of ['weapons', 'dash', 'passives', 'atomCore']) {
      for (const m of catalog[cat] || []) {
        flat.push({ ...m, cat });
      }
    }

    // 1. Affordable locked upgrade ready to unlock
    const affordable = flat
      .filter((m) => m.cost > 0 && !unlocked.includes(m.id) && scrap >= m.cost)
      .sort((a, b) => a.cost - b.cost);
    if (affordable.length > 0) {
      const top = affordable[0];
      return {
        kind: 'unlock',
        tab: top.cat,
        moduleId: top.id,
        badge: 'SUGGESTION',
        headline: `UNLOCK ${top.name}`,
        detail: `⬡ ${top.cost.toLocaleString('en-IN')} SCRAP • ${top.benefit}`,
        cta: 'UPGRADE ▶',
        color: top.accent || '#ffbe4d',
      };
    }

    // 2. Owned upgrade sitting unequipped in standard slot
    const ownedUnused = flat.find((m) => {
      if (m.cost <= 0 || !unlocked.includes(m.id)) return false;
      if (m.cat === 'weapons') return loadout.weapon === 'standard';
      if (m.cat === 'dash') return loadout.dash === 'standard_phase';
      if (m.cat === 'atomCore') return loadout.atomCore === 'standard_atom';
      return Array.isArray(loadout.passives) && loadout.passives.length < 2 && !loadout.passives.includes(m.id);
    });
    if (ownedUnused) {
      return {
        kind: 'equip',
        tab: ownedUnused.cat,
        moduleId: ownedUnused.id,
        badge: 'LOADOUT TIP',
        headline: `EQUIP ${ownedUnused.name}`,
        detail: `OWNED • ${ownedUnused.benefit}`,
        cta: 'EQUIP ▶',
        color: ownedUnused.accent || '#42ff9e',
      };
    }

    // 3. Closest locked upgrade progress + sector combat tip
    const locked = flat
      .filter((m) => m.cost > 0 && !unlocked.includes(m.id))
      .sort((a, b) => a.cost - b.cost);
    const isBossFocus = gameMode === 'boss_rush' || (gameMode === 'campaign' && campaignLevel % 5 === 0);
    if (locked.length > 0) {
      const next = locked[0];
      const pct = Math.min(99, Math.floor((scrap / Math.max(1, next.cost)) * 100));
      const tip = isBossFocus
        ? `BOSS SECTOR L${campaignLevel}: STACK 8X COMBO & SAVE ATOM`
        : `${scrap.toLocaleString('en-IN')} / ${next.cost.toLocaleString('en-IN')} ⬡ • ${next.benefit}`;
      return {
        kind: 'progress',
        tab: next.cat,
        moduleId: next.id,
        badge: isBossFocus ? 'BOSS INTEL' : 'SUGGESTION',
        headline: `NEXT: ${next.name} (${pct}%)`,
        detail: tip,
        cta: 'HANGAR ▶',
        color: isBossFocus ? '#ff5277' : '#ffbe4d',
      };
    }

    return {
      kind: 'maxed',
      tab: 'weapons',
      moduleId: loadout.weapon || 'standard',
      badge: 'ELITE PILOT',
      headline: 'ALL MODULES UNLOCKED',
      detail: isBossFocus
        ? 'BOSS RUSH READY: CHAIN NEAR-MISS GRAZES FOR OVERDRIVE'
        : 'USE COMBO x8+ TO TRIGGER HYPER OVERDRIVE',
      cta: 'LOADOUT ▶',
      color: '#42ff9e',
    };
  }

  static getPendingScrapSync() {
    try {
      const val = parseInt(localStorage.getItem(Storage.PENDING_SCRAP_KEY), 10);
      return Number.isNaN(val) ? 0 : Math.max(0, val);
    } catch {
      return 0;
    }
  }

  static clearPendingScrapSync(syncedAmount = null) {
    try {
      if (syncedAmount === null || syncedAmount === undefined) {
        localStorage.setItem(Storage.PENDING_SCRAP_KEY, '0');
        return 0;
      }
      const next = Math.max(0, Storage.getPendingScrapSync() - Math.max(0, Math.floor(syncedAmount)));
      localStorage.setItem(Storage.PENDING_SCRAP_KEY, String(next));
      return next;
    } catch {
      return 0;
    }
  }

  static applyRemoteProfile(profile, { syncedPending = 0 } = {}) {
    if (!profile || typeof profile !== 'object') return false;
    try {
      if (syncedPending > 0) {
        Storage.clearPendingScrapSync(syncedPending);
      }
      const localUnlocks = Storage.getHangarUnlocks();
      const remoteUnlocks = Array.isArray(profile.hangar_unlocks) ? profile.hangar_unlocks : [];
      const mergedUnlocks = Array.from(new Set([...localUnlocks, ...remoteUnlocks]));
      localStorage.setItem(Storage.HANGAR_UNLOCKS_KEY, JSON.stringify(mergedUnlocks));

      const pendingLeft = Storage.getPendingScrapSync();
      const localScrap = Storage.getScrap();
      const remoteScrap = Math.max(0, Math.floor(Number(profile.scrap_balance) || 0));
      if (pendingLeft === 0 && remoteScrap > localScrap) {
        localStorage.setItem(Storage.SCRAP_KEY, String(remoteScrap));
      }
      const remoteTotal = Math.max(0, Math.floor(Number(profile.total_points_earned) || 0));
      if (remoteTotal > Storage.getTotalPointsEarned()) {
        localStorage.setItem(Storage.TOTAL_POINTS_EARNED_KEY, String(remoteTotal));
      }

      const curLoadout = Storage.getHangarLoadout();
      const remLoadout = profile.hangar_loadout;
      const isDefaultLocal =
        curLoadout.weapon === 'standard' &&
        curLoadout.dash === 'standard_phase' &&
        curLoadout.atomCore === 'standard_atom' &&
        (!curLoadout.passives || curLoadout.passives.length === 0);
      if (isDefaultLocal && remLoadout && typeof remLoadout === 'object') {
        localStorage.setItem(Storage.HANGAR_LOADOUT_KEY, JSON.stringify({
          weapon: remLoadout.weapon || 'standard',
          dash: remLoadout.dash || 'standard_phase',
          passives: Array.isArray(remLoadout.passives) ? remLoadout.passives.slice(0, 2) : [],
          atomCore: remLoadout.atomCore || 'standard_atom',
        }));
      }
      return true;
    } catch {
      return false;
    }
  }

  static spendScrap(amount) {
    const cost = Math.max(0, Math.floor(amount || 0));
    const cur = Storage.getScrap();
    if (cur < cost) return { ok: false, scrap: cur };
    const next = cur - cost;
    try {
      localStorage.setItem(Storage.SCRAP_KEY, String(next));
    } catch (_) { }
    return { ok: true, scrap: next };
  }

  static computeRunScrap(score, wave, perfectWaves = 0, maxCombo = 1) {
    const base = Math.floor((score || 0) / 100) + Math.max(1, wave || 1) * 15;
    const bonus = (perfectWaves || 0) * 40 + (maxCombo >= 8 ? 50 : 0);
    return Math.max(15, base + bonus);
  }

  static getHangarUnlocks() {
    const defaults = ['standard', 'standard_phase', 'standard_atom'];
    try {
      const raw = localStorage.getItem(Storage.HANGAR_UNLOCKS_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.from(new Set([...defaults, ...(Array.isArray(parsed) ? parsed : [])]));
    } catch {
      return defaults;
    }
  }

  static unlockHangarModule(id, cost) {
    const unlocked = Storage.getHangarUnlocks();
    if (unlocked.includes(id)) return { ok: true, alreadyUnlocked: true, scrap: Storage.getScrap() };
    const spend = Storage.spendScrap(cost);
    if (!spend.ok) return { ok: false, scrap: spend.scrap };
    unlocked.push(id);
    try {
      localStorage.setItem(Storage.HANGAR_UNLOCKS_KEY, JSON.stringify(unlocked));
    } catch (_) { }
    return { ok: true, alreadyUnlocked: false, scrap: spend.scrap };
  }

  static getHangarLoadout() {
    const defaults = { weapon: 'standard', dash: 'standard_phase', passives: [], atomCore: 'standard_atom' };
    try {
      const raw = localStorage.getItem(Storage.HANGAR_LOADOUT_KEY);
      if (!raw) return defaults;
      const parsed = JSON.parse(raw);
      return {
        weapon: parsed.weapon || 'standard',
        dash: parsed.dash || 'standard_phase',
        passives: Array.isArray(parsed.passives) ? parsed.passives.slice(0, 2) : [],
        atomCore: parsed.atomCore || 'standard_atom',
      };
    } catch {
      return defaults;
    }
  }

  static equipHangarModule(category, id, replaceSlot = null) {
    const loadout = Storage.getHangarLoadout();
    if (category === 'weapons') loadout.weapon = id;
    else if (category === 'dash') loadout.dash = id;
    else if (category === 'atomCore') loadout.atomCore = id;
    else if (category === 'passives') {
      const list = Array.isArray(loadout.passives) ? [...loadout.passives] : [];
      const existingIdx = list.indexOf(id);
      if (existingIdx >= 0) {
        list.splice(existingIdx, 1); // Toggle off if already equipped
      } else if (list.length < 2) {
        list.push(id);
      } else {
        const slot = replaceSlot === 1 ? 1 : 0;
        list[slot] = id;
      }
      loadout.passives = list;
    }
    try {
      localStorage.setItem(Storage.HANGAR_LOADOUT_KEY, JSON.stringify(loadout));
    } catch (_) { }
    return loadout;
  }

  static getBalanceTelemetry() {
    const defaults = {
      runs: 0,
      bestSurvivalSeconds: 0,
      totalSurvivalSeconds: 0,
      totalDamageTaken: 0,
      totalWavesCleared: 0,
      totalDashUses: 0,
      totalPerfectDodges: 0,
      totalAtomUses: 0,
      bossAttempts: 0,
      bossCompletions: 0,
      deathsBySource: {},
    };
    try {
      const raw = localStorage.getItem(TELEMETRY_KEY);
      if (!raw) return defaults;
      const p = JSON.parse(raw);
      return { ...defaults, ...p, deathsBySource: { ...(p?.deathsBySource || {}) } };
    } catch {
      return defaults;
    }
  }

  static recordBalanceTelemetry(run = {}) {
    const cur = Storage.getBalanceTelemetry();
    cur.runs += 1;
    const surv = Math.max(0, Number(run.survivalSeconds) || 0);
    cur.bestSurvivalSeconds = Math.max(cur.bestSurvivalSeconds, surv);
    cur.totalSurvivalSeconds += surv;
    cur.totalDamageTaken += Math.max(0, Number(run.damageTaken) || 0);
    cur.totalWavesCleared += Math.max(0, Number(run.wavesCleared) || 0);
    cur.totalDashUses += Math.max(0, Number(run.dashUses) || 0);
    cur.totalPerfectDodges += Math.max(0, Number(run.perfectDodges) || 0);
    cur.totalAtomUses += Math.max(0, Number(run.atomUses) || 0);
    cur.bossAttempts += Math.max(0, Number(run.bossAttempts) || 0);
    cur.bossCompletions += Math.max(0, Number(run.bossKills) || 0);
    if (run.terminatedBy) {
      const key = String(run.terminatedBy).slice(0, 48);
      cur.deathsBySource[key] = (cur.deathsBySource[key] || 0) + 1;
    }
    try {
      localStorage.setItem(TELEMETRY_KEY, JSON.stringify(cur));
    } catch (_) {}
    return cur;
  }

  static CAMPAIGN_SAVE_KEY = 'aether_drift_campaign_v1';

  static getCampaignProgress() {
    const defaults = {
      version: 2,
      highestUnlockedLevel: 1,
      selectedLevel: 1,
      completedLevels: [],
      completedSectors: [],
      rewardUnlocks: [],
      achievements: [],
      shipIdentity: 'interceptor',
      bestEndlessScore: 0,
    };
    try {
      const raw = localStorage.getItem(Storage.CAMPAIGN_SAVE_KEY);
      if (!raw) return defaults;
      const p = JSON.parse(raw);
      return {
        ...defaults,
        ...p,
        highestUnlockedLevel: Math.max(1, Math.min(50, Number(p?.highestUnlockedLevel) || 1)),
        selectedLevel: Math.max(1, Math.min(50, Number(p?.selectedLevel) || 1)),
        completedLevels: Array.isArray(p?.completedLevels) ? p.completedLevels : [],
        completedSectors: Array.isArray(p?.completedSectors) ? p.completedSectors : [],
        rewardUnlocks: Array.isArray(p?.rewardUnlocks) ? p.rewardUnlocks : [],
        achievements: Array.isArray(p?.achievements) ? p.achievements : [],
      };
    } catch {
      return defaults;
    }
  }

  static saveCampaignProgress(next) {
    try {
      localStorage.setItem(Storage.CAMPAIGN_SAVE_KEY, JSON.stringify(next));
    } catch (_) {}
    return next;
  }

  static migrateSaveData() {
    // Non-destructive migration from legacy v1 storage keys into versioned v2 campaign state
    const cur = Storage.getCampaignProgress();
    const legacyCareer = Storage.getCareerStats?.() || {};
    const legacyUnlocks = Storage.getHangarUnlocks?.() || [];
    const legacyScores = Storage.getHighScores?.('normal') || [];
    let changed = false;

    if ((legacyCareer.highestWave || 1) > cur.highestUnlockedLevel && cur.completedLevels.length === 0) {
      cur.highestUnlockedLevel = Math.min(50, Math.max(cur.highestUnlockedLevel, legacyCareer.highestWave));
      changed = true;
    }
    const bestLegacyScore = legacyScores[0]?.score || 0;
    if (bestLegacyScore > (cur.bestEndlessScore || 0)) {
      cur.bestEndlessScore = bestLegacyScore;
      changed = true;
    }
    for (const u of legacyUnlocks) {
      const tok = `legacy:${u}`;
      if (!cur.rewardUnlocks.includes(tok)) {
        cur.rewardUnlocks.push(tok);
        changed = true;
      }
    }
    if (changed) Storage.saveCampaignProgress(cur);
    return cur;
  }

  static setSelectedLevel(levelId) {
    const cur = Storage.getCampaignProgress();
    cur.selectedLevel = Math.max(1, Math.min(cur.highestUnlockedLevel, Math.floor(Number(levelId) || 1)));
    return Storage.saveCampaignProgress(cur);
  }

  static markLevelCompleted(levelId, sectorId = null) {
    const cur = Storage.getCampaignProgress();
    const id = Math.max(1, Math.min(50, Math.floor(Number(levelId) || 1)));
    if (!cur.completedLevels.includes(id)) {
      cur.completedLevels.push(id);
      cur.completedLevels.sort((a, b) => a - b);
    }
    if (id >= cur.highestUnlockedLevel && id < 50) {
      cur.highestUnlockedLevel = id + 1;
    }
    let newlyCompletedSector = false;
    if (sectorId && id % 5 === 0 && !cur.completedSectors.includes(sectorId)) {
      cur.completedSectors.push(sectorId);
      cur.completedSectors.sort((a, b) => a - b);
      newlyCompletedSector = true;
    }
    Storage.saveCampaignProgress(cur);
    return { ...cur, newlyCompletedSector };
  }

  static unlockRewardToken(token) {
    if (!token) return false;
    const cur = Storage.getCampaignProgress();
    if (cur.rewardUnlocks.includes(token)) return false;
    cur.rewardUnlocks.push(token);
    if (token.startsWith('skin:')) {
      const skinId = token.slice(5);
      Storage.unlockShipSkin?.(skinId);
    }
    Storage.saveCampaignProgress(cur);
    return true;
  }

  static unlockAchievement(achievementId) {
    if (!achievementId) return false;
    const cur = Storage.getCampaignProgress();
    if (cur.achievements.includes(achievementId)) return false;
    cur.achievements.push(achievementId);
    Storage.saveCampaignProgress(cur);
    return true;
  }

  static getShipIdentity() {
    return Storage.getCampaignProgress().shipIdentity || 'interceptor';
  }

  static setShipIdentity(identityId) {
    const valid = ['interceptor', 'striker', 'phantom', 'tank'];
    const cur = Storage.getCampaignProgress();
    cur.shipIdentity = valid.includes(identityId) ? identityId : 'interceptor';
    Storage.saveCampaignProgress(cur);
    return cur.shipIdentity;
  }

  static exportSaveData() {
    const data = {};
    const knownKeys = [
      'aether_drift_highscores_v1',
      'aether_drift_highscores_hard_v1',
      'aether_drift_highscores_nightmare_v1',
      'aether_drift_audio_v1',
      'aether_drift_tilt_v1',
      'aether_drift_trail_v1',
      'aether_drift_trail_unlocks_v1',
      'aether_drift_skin_unlocks_v1',
      'aether_visitor_id_v1',
      Storage.CAREER_KEY,
      Storage.XP_KEY,
      Storage.SCRAP_KEY,
      Storage.PENDING_SCRAP_KEY,
      Storage.TOTAL_POINTS_EARNED_KEY,
      Storage.CAMPAIGN_SAVE_KEY,
      Storage.HANGAR_UNLOCKS_KEY,
      Storage.HANGAR_LOADOUT_KEY,
      Storage.ADS_REMOVED_KEY,
      Storage.IAP_OWNED_KEY,
      Storage.DAILY_STREAK_KEY,
      Storage.SKIN_KEY,
      Storage.HANDEDNESS_KEY,
      Storage.PERF_KEY,
      Storage.VFX_TIER_KEY,
      Storage.PERKS_KEY,
      Storage.AUTO_PICK_PERKS_KEY,
      Storage.AIM_MODE_KEY,
      Storage.SCREEN_SHAKE_KEY,
      Storage.AUTO_FIRE_KEY,
      Storage.TOUCH_BTN_SIZE_KEY,
      Storage.COMPACT_CONTROLS_KEY,
      Storage.JOYSTICK_SENS_KEY,
      Storage.REDUCED_MOTION_KEY,
      Storage.BATTERY_SAVER_KEY,
    ];
    try {
      for (const k of knownKeys) {
        if (!k) continue;
        const val = localStorage.getItem(k);
        if (val !== null && val !== undefined) data[k] = val;
      }
      if (typeof localStorage.key === 'function') {
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && (k.startsWith('aether_drift_') || k === 'aether_visitor_id_v1')) {
            data[k] = localStorage.getItem(k);
          }
        }
      }
    } catch (_) {}
    const payload = JSON.stringify({
      app: 'aether-drift',
      version: 2,
      exportedAt: new Date().toISOString(),
      data,
    });
    try {
      if (typeof btoa === 'function') {
        return btoa(unescape(encodeURIComponent(payload)));
      }
      if (typeof Buffer !== 'undefined') {
        return Buffer.from(payload, 'utf8').toString('base64');
      }
    } catch (_) {}
    return payload;
  }

  static importSaveData(rawInput) {
    const trimmed = String(rawInput || '').trim();
    if (!trimmed) return { ok: false, error: 'EMPTY SAVE CODE' };
    if (trimmed.length > 262144) return { ok: false, error: 'SAVE PAYLOAD TOO LARGE' };
    let jsonStr = trimmed;
    if (!trimmed.startsWith('{')) {
      try {
        if (typeof atob === 'function') {
          jsonStr = decodeURIComponent(escape(atob(trimmed)));
        } else if (typeof Buffer !== 'undefined') {
          jsonStr = Buffer.from(trimmed, 'base64').toString('utf8');
        }
      } catch {
        return { ok: false, error: 'INVALID SAVE CODE FORMAT' };
      }
    }
    if (jsonStr.length > 262144) return { ok: false, error: 'SAVE PAYLOAD TOO LARGE' };
    try {
      const parsed = JSON.parse(jsonStr);
      if (!parsed || parsed.app !== 'aether-drift' || !parsed.data || typeof parsed.data !== 'object' || Array.isArray(parsed.data)) {
        return { ok: false, error: 'UNRECOGNIZED SAVE PAYLOAD' };
      }
      const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
      const entries = Object.entries(parsed.data).slice(0, 64);
      let count = 0;
      for (const [k, v] of entries) {
        if (
          typeof k === 'string' &&
          !FORBIDDEN_KEYS.has(k) &&
          (k.startsWith('aether_drift_') || k === 'aether_visitor_id_v1') &&
          typeof v === 'string' &&
          v.length <= 65536
        ) {
          // Validate JSON payloads on structured save objects before storing
          if ((v.startsWith('{') || v.startsWith('[')) && v.length > 0) {
            JSON.parse(v);
          }
          localStorage.setItem(k, v);
          count += 1;
        }
      }
      Storage.migrateSaveData();
      return { ok: true, count };
    } catch {
      return { ok: false, error: 'CORRUPTED SAVE DATA' };
    }
  }

  static isAdsRemoved() {
    try {
      return localStorage.getItem(Storage.ADS_REMOVED_KEY) === '1';
    } catch {
      return false;
    }
  }

  static setAdsRemoved(removed) {
    try {
      localStorage.setItem(Storage.ADS_REMOVED_KEY, removed ? '1' : '0');
    } catch (_) {}
  }

  static getOwnedIaps() {
    try {
      const raw = localStorage.getItem(Storage.IAP_OWNED_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  static grantPurchase(sku) {
    if (!sku) return { ok: false, reason: 'invalid_sku' };
    const owned = Storage.getOwnedIaps();
    if (sku === 'remove_ads_vip') {
      const firstGrant = !owned.includes('remove_ads_vip') && !Storage.isAdsRemoved();
      Storage.setAdsRemoved(true);
      if (!owned.includes('remove_ads_vip')) {
        owned.push('remove_ads_vip');
        try {
          localStorage.setItem(Storage.IAP_OWNED_KEY, JSON.stringify(owned));
        } catch (_) {}
      }
      if (firstGrant) {
        Storage.addScrap?.(2500);
        return { ok: true, sku, scrapAdded: 2500, adsRemoved: true };
      }
      return { ok: true, sku, scrapAdded: 0, adsRemoved: true, restored: true };
    }
    if (sku === 'scrap_pack_small') {
      Storage.addScrap?.(3000);
      return { ok: true, sku, scrapAdded: 3000 };
    }
    if (sku === 'scrap_pack_mega') {
      Storage.addScrap?.(12000);
      return { ok: true, sku, scrapAdded: 12000 };
    }
    return { ok: false, reason: 'unknown_sku' };
  }

  static _formatLocalDateKey(dateObj = new Date()) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  static getDailyStreak(now = new Date()) {
    const todayKey = Storage._formatLocalDateKey(now);
    const yest = new Date(now.getTime());
    yest.setDate(yest.getDate() - 1);
    const yesterdayKey = Storage._formatLocalDateKey(yest);
    let data = { lastDate: '', streak: 0 };
    try {
      const raw = localStorage.getItem(Storage.DAILY_STREAK_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed && typeof parsed === 'object') {
        data = {
          lastDate: String(parsed.lastDate || ''),
          streak: Math.max(0, Math.floor(Number(parsed.streak) || 0)),
        };
      }
    } catch (_) {}
    const claimedToday = data.lastDate === todayKey;
    const effectiveStreak = claimedToday
      ? Math.max(1, data.streak)
      : (data.lastDate === yesterdayKey ? data.streak + 1 : 1);
    const rewards = Storage.DAILY_STREAK_REWARDS;
    const nextReward = rewards[Math.min(rewards.length - 1, Math.max(0, effectiveStreak - 1))];
    return { lastDate: data.lastDate, streak: claimedToday ? data.streak : effectiveStreak, claimedToday, nextReward };
  }

  static claimDailyStreak(now = new Date()) {
    const todayKey = Storage._formatLocalDateKey(now);
    const state = Storage.getDailyStreak(now);
    if (state.claimedToday) {
      return { claimed: false, alreadyClaimed: true, streak: state.streak, bonusScrap: 0 };
    }
    const rewards = Storage.DAILY_STREAK_REWARDS;
    const streak = Math.max(1, state.streak || 1);
    const bonusScrap = rewards[Math.min(rewards.length - 1, streak - 1)];
    try {
      localStorage.setItem(Storage.DAILY_STREAK_KEY, JSON.stringify({ lastDate: todayKey, streak }));
    } catch (_) {}
    Storage.addScrap?.(bonusScrap);
    return { claimed: true, alreadyClaimed: false, streak, bonusScrap };
  }

  static DAILY_BOUNTIES_KEY = 'sog_daily_bounties_v1';

  static _bountyCatalog() {
    return [
      { id: 'bounty_kills', metric: 'kills', title: 'VOID SWEEPER', desc: 'Destroy 60 hostile craft today', target: 60, rewardScrap: 450, rewardXp: 350 },
      { id: 'bounty_waves', metric: 'waves', title: 'SECTOR VANGUARD', desc: 'Clear 6 combat waves today', target: 6, rewardScrap: 500, rewardXp: 400 },
      { id: 'bounty_bosses', metric: 'bosses', title: 'TITAN SLAYER', desc: 'Defeat 2 Bosses or Mini-Bosses', target: 2, rewardScrap: 800, rewardXp: 650 },
      { id: 'bounty_bombs', metric: 'bombs', title: 'BOMB SQUAD', desc: 'Defuse 2 Boss Doomsday Bombs', target: 2, rewardScrap: 650, rewardXp: 500 },
      { id: 'bounty_combo', metric: 'combo', title: 'OVERDRIVE ACE', desc: 'Reach a 10x combat combo chain', target: 10, rewardScrap: 550, rewardXp: 420 },
      { id: 'bounty_scrap', metric: 'scrap', title: 'SALVAGE TYCOON', desc: 'Collect 900 Salvage Scrap in runs', target: 900, rewardScrap: 600, rewardXp: 450 },
    ];
  }

  static getDailyBounties(now = new Date()) {
    const dateKey = Storage._formatLocalDateKey(now);
    const catalog = Storage._bountyCatalog();
    // Deterministic date hash picks 3 distinct daily bounties cleanly
    let hash = 0;
    for (let i = 0; i < dateKey.length; i++) {
      hash = (hash * 31 + dateKey.charCodeAt(i)) >>> 0;
    }
    const chosen = [];
    const used = new Set();
    let idx = hash % catalog.length;
    while (chosen.length < 3 && used.size < catalog.length) {
      const def = catalog[idx % catalog.length];
      if (!used.has(def.id)) {
        used.add(def.id);
        chosen.push(def);
      }
      idx += 2;
    }

    let saved = null;
    try {
      const raw = localStorage.getItem(Storage.DAILY_BOUNTIES_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed && parsed.dateKey === dateKey && parsed.progress && parsed.claimed) {
        saved = parsed;
      }
    } catch (_) {}

    const progressMap = saved?.progress || {};
    const claimedMap = saved?.claimed || {};
    return {
      dateKey,
      items: chosen.map((b) => ({
        ...b,
        progress: Math.min(b.target, Math.max(0, Math.floor(Number(progressMap[b.id]) || 0))),
        claimed: Boolean(claimedMap[b.id]),
      })),
    };
  }

  static _saveDailyBountiesState(dateKey, progressMap, claimedMap) {
    try {
      localStorage.setItem(
        Storage.DAILY_BOUNTIES_KEY,
        JSON.stringify({ dateKey, progress: progressMap, claimed: claimedMap })
      );
    } catch (_) {}
  }

  static recordDailyBountyProgress(metric, value = 1, { mode = 'add' } = {}, now = new Date()) {
    const state = Storage.getDailyBounties(now);
    const amount = Math.max(0, Math.floor(Number(value) || 0));
    if (amount <= 0) return [];
    const progressMap = {};
    const claimedMap = {};
    let changed = false;
    const newlyReady = [];

    for (const item of state.items) {
      progressMap[item.id] = item.progress;
      claimedMap[item.id] = item.claimed;
      if (item.metric === metric && !item.claimed) {
        const nextVal = mode === 'max' ? Math.max(item.progress, amount) : item.progress + amount;
        const clamped = Math.min(item.target, nextVal);
        if (clamped !== item.progress) {
          progressMap[item.id] = clamped;
          changed = true;
          if (item.progress < item.target && clamped >= item.target) {
            newlyReady.push({ ...item, progress: clamped });
          }
        }
      }
    }
    if (changed) {
      Storage._saveDailyBountiesState(state.dateKey, progressMap, claimedMap);
    }
    return newlyReady;
  }

  static claimDailyBounty(bountyId, now = new Date()) {
    const state = Storage.getDailyBounties(now);
    const progressMap = {};
    const claimedMap = {};
    let targetItem = null;
    for (const item of state.items) {
      progressMap[item.id] = item.progress;
      claimedMap[item.id] = item.claimed;
      if (item.id === bountyId) targetItem = item;
    }
    if (!targetItem) return { ok: false, reason: 'not_found' };
    if (targetItem.claimed) return { ok: false, reason: 'already_claimed' };
    if (targetItem.progress < targetItem.target) return { ok: false, reason: 'incomplete' };

    claimedMap[targetItem.id] = true;
    Storage._saveDailyBountiesState(state.dateKey, progressMap, claimedMap);
    Storage.addScrap?.(targetItem.rewardScrap);
    Storage.addPilotXp?.(targetItem.rewardXp);
    return {
      ok: true,
      id: targetItem.id,
      title: targetItem.title,
      rewardScrap: targetItem.rewardScrap,
      rewardXp: targetItem.rewardXp,
    };
  }
}
