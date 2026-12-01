const SCORES_KEY = 'aether_drift_highscores_v1';
const AUDIO_KEY = 'aether_drift_audio_v1';
const TILT_KEY = 'aether_drift_tilt_prefs_v2';

const DEFAULT_SCORES = [
  { initials: 'ACE', score: 6500, wave: 6 },
  { initials: 'VEX', score: 4200, wave: 4 },
  { initials: 'NEO', score: 2800, wave: 3 },
  { initials: 'ION', score: 1500, wave: 2 },
  { initials: 'DRF', score: 750, wave: 1 },
];

export class Storage {
  /**
   * Load sorted Top-5 high scores from localStorage.
   * @returns {Array<{initials: string, score: number, wave: number}>}
   */
  static getHighScores() {
    try {
      const raw = localStorage.getItem(SCORES_KEY);
      if (!raw) return DEFAULT_SCORES.map((s) => ({ ...s }));
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed) || parsed.length === 0) {
        return DEFAULT_SCORES.map((s) => ({ ...s }));
      }
      return parsed
        .filter((e) => e && typeof e.score === 'number')
        .sort((a, b) => b.score - a.score)
        .slice(0, 5);
    } catch {
      return DEFAULT_SCORES.map((s) => ({ ...s }));
    }
  }

  /**
   * Check whether a score qualifies for the Top-5 leaderboard.
   * @param {number} score
   */
  static isHighScore(score) {
    if (score <= 0) return false;
    const scores = Storage.getHighScores();
    return scores.length < 5 || score > scores[scores.length - 1].score;
  }

  /**
   * Insert a new score into Top-5 and persist.
   * @param {string} initials
   * @param {number} score
   * @param {number} wave
   */
  static saveHighScore(initials, score, wave) {
    const cleanInitials = (initials || 'PLY')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 3)
      .padEnd(3, '_');

    const scores = Storage.getHighScores();
    scores.push({
      initials: cleanInitials,
      score: Math.floor(score),
      wave: Math.max(1, Math.floor(wave)),
    });
    scores.sort((a, b) => b.score - a.score);
    const top5 = scores.slice(0, 5);

    try {
      localStorage.setItem(SCORES_KEY, JSON.stringify(top5));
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
    const bestWave = career.highestWave || 1;
    return [
      { id: 'cyan', name: 'CYAN', color: '#38f2ff', unlocked: true, desc: 'STANDARD FLEET INTERCEPTOR' },
      { id: 'crimson', name: 'CRIMSON', color: '#ff385c', unlocked: bestWave >= 3 || rank.rank >= 2, desc: 'UNLOCK: WAVE 3 OR CORSAIR RANK' },
      { id: 'gold', name: 'GOLD', color: '#ffd700', unlocked: bestWave >= 6 || rank.rank >= 3, desc: 'UNLOCK: WAVE 6 OR VANGUARD RANK' },
      { id: 'void', name: 'VOID', color: '#a855f7', unlocked: bestWave >= 10 || rank.rank >= 4, desc: 'UNLOCK: WAVE 10 OR STAR ACE RANK' },
    ];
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
    } catch (_) {}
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
    } catch (_) {}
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
    } catch (_) {}
  }

  static clearActivePerks() {
    try {
      localStorage.removeItem(Storage.PERKS_KEY);
    } catch (_) {}
  }

  static getAutoPickPerks() {
    try {
      return localStorage.getItem(Storage.AUTO_PICK_PERKS_KEY) === 'true';
    } catch {
      return false;
    }
  }

  static setAutoPickPerks(val) {
    try {
      localStorage.setItem(Storage.AUTO_PICK_PERKS_KEY, val ? 'true' : 'false');
    } catch (_) {}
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
    } catch (_) {}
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
    } catch (_) {}
  }

  static cycleScreenShake() {
    const cur = Storage.getScreenShake();
    const next = cur >= 0.99 ? 0.75 : cur >= 0.7 ? 0.5 : cur >= 0.4 ? 0 : 1.0;
    Storage.setScreenShake(next);
    return next;
  }

  static hasSeenTouchOverlay() {
    try {
      return localStorage.getItem(Storage.TOUCH_OVERLAY_KEY) === 'true';
    } catch {
      return false;
    }
  }

  static setSeenTouchOverlay(val = true) {
    try {
      localStorage.setItem(Storage.TOUCH_OVERLAY_KEY, String(val));
    } catch (_) {}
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
    } catch (_) {}
  }

  static recordRunCompleted() {
    try {
      const cur = Storage.getCareerStats();
      cur.totalRuns += 1;
      localStorage.setItem(Storage.CAREER_KEY, JSON.stringify(cur));
    } catch (_) {}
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
    } catch (_) {}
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
    } catch (_) {}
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
    } catch (_) {}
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
    } catch (_) {}
  }

  static cycleTouchButtonSize() {
    const cur = Storage.getTouchButtonSize();
    const next = cur === 'S' ? 'M' : cur === 'M' ? 'L' : 'S';
    Storage.setTouchButtonSize(next);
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
    } catch (_) {}
  }

  static cycleJoystickSensitivity() {
    const cur = Storage.getJoystickSensitivity();
    const next = cur < 0.9 ? 1.0 : cur < 1.15 ? 1.25 : cur < 1.4 ? 1.5 : 0.75;
    Storage.setJoystickSensitivity(next);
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
    } catch (_) {}
  }

  static toggleReducedMotion() {
    const next = !Storage.getReducedMotion();
    Storage.setReducedMotion(next);
    return next;
  }

  static saveActiveSession(data) {
    try {
      sessionStorage.setItem(Storage.SESSION_KEY, JSON.stringify(data));
    } catch (_) {}
  }

  static getActiveSession() {
    try {
      const raw = sessionStorage.getItem(Storage.SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  static clearActiveSession() {
    try {
      sessionStorage.removeItem(Storage.SESSION_KEY);
    } catch (_) {}
  }
}
