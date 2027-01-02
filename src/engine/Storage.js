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
    if (score < 750) return false;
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
      if (!raw) return { muted: false, volume: 0.75, sfxVolume: 1.0, musicVolume: 1.0 };
      const parsed = JSON.parse(raw);
      return {
        muted: Boolean(parsed.muted),
        volume:
          typeof parsed.volume === 'number'
            ? Math.max(0, Math.min(1, parsed.volume))
            : 0.75,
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

  static MUTE_MUSIC_ONLY_KEY = 'sog_mute_music_only_v1';
  static IMPORTANT_SFX_ONLY_KEY = 'sog_important_sfx_only_v1';

  static getMuteMusicOnly() {
    try {
      return localStorage.getItem(Storage.MUTE_MUSIC_ONLY_KEY) === 'true';
    } catch {
      return false;
    }
  }

  static setMuteMusicOnly(enabled) {
    try {
      localStorage.setItem(Storage.MUTE_MUSIC_ONLY_KEY, enabled ? 'true' : 'false');
    } catch (_) { }
  }

  static toggleMuteMusicOnly() {
    const next = !Storage.getMuteMusicOnly();
    Storage.setMuteMusicOnly(next);
    return next;
  }

  static getImportantSfxOnly() {
    try {
      return localStorage.getItem(Storage.IMPORTANT_SFX_ONLY_KEY) === 'true';
    } catch {
      return false;
    }
  }

  static setImportantSfxOnly(enabled) {
    try {
      localStorage.setItem(Storage.IMPORTANT_SFX_ONLY_KEY, enabled ? 'true' : 'false');
    } catch (_) { }
  }

  static toggleImportantSfxOnly() {
    const next = !Storage.getImportantSfxOnly();
    Storage.setImportantSfxOnly(next);
    return next;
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
  static HIT_FLASH_MODE_KEY = 'sog_hit_flash_mode_v1';
  static DMG_NUMBERS_MODE_KEY = 'sog_dmg_numbers_mode_v1';
  static SCREEN_EDGE_WARN_KEY = 'sog_screen_edge_warn_v1';
  static HUD_SCALE_KEY = 'sog_hud_scale_v1';
  static HEARTBEAT_AUDIO_KEY = 'sog_heartbeat_audio_v1';
  static SLOW_MOTION_KEY = 'sog_slow_motion_v1';
  static TOUCH_OVERLAY_KEY = 'aether_drift_touch_overlay_v1';
  static AUTO_FIRE_KEY = 'aether_drift_autofire_v1';
  static TOUCH_BTN_SIZE_KEY = 'aether_drift_btn_size_v1';
  static COMPACT_CONTROLS_KEY = 'aether_drift_compact_controls_v1';
  static JOYSTICK_SENS_KEY = 'aether_drift_joy_sens_v1';
  static REDUCED_MOTION_KEY = 'aether_drift_reduced_motion_v1';
  static CLEAN_UI_KEY = 'sog_clean_ui_v1';
  static JUICE_LEVEL_KEY = 'sog_juice_level_v1';
  static MAP_LABELS_KEY = 'sog_show_map_labels_v1';
  static LAST_PILOT_TAG_KEY = 'sog_last_pilot_tag_v1';
  static SEEN_PATCH_NOTES_KEY = 'sog_seen_patch_notes_v1';
  static DAILY_DISMISSED_DAY_KEY = 'sog_daily_dismissed_day_v1';
  static ORIENTATION_LOCK_KEY = 'sog_orientation_lock_v1';
  static TWO_FINGER_ATOM_KEY = 'sog_two_finger_atom_v1';
  static SEEN_SETTINGS_TIP_KEY = 'sog_seen_settings_tip_v1';
  static DAILY_SCORES_KEY = 'sog_daily_scores_v1';
  static XP_KEY = 'aether_drift_pilot_xp_v1';

  static PILOT_RANKS = [
    { rank: 1, name: 'CADET', minXp: 0, nextXp: 3000, badge: '⭐' },
    { rank: 2, name: 'CORSAIR', minXp: 3000, nextXp: 10000, badge: '⭐⭐' },
    { rank: 3, name: 'VANGUARD', minXp: 10000, nextXp: 25000, badge: '⭐⭐⭐' },
    { rank: 4, name: 'STAR ACE', minXp: 25000, nextXp: 50000, badge: '🎖️' },
    { rank: 5, name: 'FLEET MARSHAL', minXp: 50000, nextXp: 100000, badge: '👑' },
  ];

  static _pilotXpPending = null;

  static getPilotXp() {
    if (Storage._pilotXpPending !== null) return Storage._pilotXpPending;
    try {
      const val = localStorage.getItem(Storage.XP_KEY);
      return Math.max(0, parseInt(val, 10) || 0);
    } catch {
      return 0;
    }
  }

  static addPilotXp(amount, { deferWrite = false } = {}) {
    try {
      const cur = Storage.getPilotXp();
      const next = cur + Math.max(0, Math.floor(amount || 0));
      if (deferWrite) {
        Storage._pilotXpPending = next;
        return next;
      }
      Storage._pilotXpPending = null;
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
    const remainingXp = Math.max(0, current.nextXp - curXp);
    return {
      rank: current.rank,
      name: current.name,
      badge: current.badge,
      currentXp: curXp,
      minXp: current.minXp,
      nextXp: current.nextXp,
      xpToNext: remainingXp,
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
    } catch (_) { }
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
    } catch (_) { }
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
    } catch (_) { }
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
      {
        id: 'laser_only',
        name: 'LASER OVERDRIVE',
        desc: 'Pure Laser +1 Pierce & +70% Mission Score Multiplier',
        scoreMult: 1.7,
        speedMult: 1.05,
        forceLaser: true,
        extraPierce: 1,
      },
      {
        id: 'double_scrap',
        name: 'SCRAP HARVEST',
        desc: '2x Scrap Credits, +40% Magnet & +50% Score',
        scoreMult: 1.5,
        speedMult: 1.0,
        scrapMult: 2.0,
        magnetMult: 1.4,
      },
      {
        id: 'bullet_time',
        name: 'CHRONOS SEED',
        desc: '-25% Dash Cooldown & +60% Mission Score Multiplier',
        scoreMult: 1.6,
        speedMult: 1.08,
        dashCooldownFactor: 0.75,
      },
    ];
    const pick = challenges[dayInt % challenges.length];
    return { ...pick, seed: dayInt };
  }

  /**
   * Deterministic mulberry32 PRNG for reproducible Daily Challenge waves and drops.
   */
  static createSeededRng(seed = 1) {
    let t = (Number(seed) || 1) >>> 0;
    return () => {
      t += 0x6D2B79F5;
      let r = Math.imul(t ^ (t >>> 15), 1 | t);
      r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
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
        const mem = typeof navigator !== 'undefined' ? (navigator.deviceMemory || 4) : 4;
        const cores = typeof navigator !== 'undefined' ? (navigator.hardwareConcurrency || 4) : 4;
        const isMobile = Boolean(
          (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
          window.innerWidth < 640
        );
        if (mem <= 1 || cores <= 1) return 'LOW';
        if (isMobile || mem <= 4 || cores <= 4) return 'MED';
        return 'ULTRA';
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

  static ADAPTIVE_VFX_KEY = 'sog_adaptive_vfx_v1';
  static LAST_MODE_KEY = 'sog_last_played_mode_v1';

  static getLastPlayedMode() {
    try {
      const m = localStorage.getItem(Storage.LAST_MODE_KEY);
      if (m === 'standard' || m === 'campaign' || m === 'survival' || m === 'endless' || m === 'boss_rush' || m === 'daily') {
        return m;
      }
      return 'standard';
    } catch {
      return 'standard';
    }
  }

  static setLastPlayedMode(mode) {
    try {
      if (mode) localStorage.setItem(Storage.LAST_MODE_KEY, String(mode));
    } catch (_) { }
  }

  static getAdaptiveVfx() {
    try {
      const val = localStorage.getItem(Storage.ADAPTIVE_VFX_KEY);
      return val === null ? true : val === 'true';
    } catch {
      return true;
    }
  }

  static setAdaptiveVfx(enabled) {
    try {
      localStorage.setItem(Storage.ADAPTIVE_VFX_KEY, String(Boolean(enabled)));
    } catch (_) { }
  }

  static toggleAdaptiveVfx() {
    const next = !Storage.getAdaptiveVfx();
    Storage.setAdaptiveVfx(next);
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

  static getHitFlashMode() {
    try {
      const m = localStorage.getItem(Storage.HIT_FLASH_MODE_KEY);
      if (m === 'off' || m === 'low' || m === 'full') return m;
      return 'full';
    } catch {
      return 'full';
    }
  }

  static setHitFlashMode(mode) {
    try {
      const clean = mode === 'off' || mode === 'low' ? mode : 'full';
      localStorage.setItem(Storage.HIT_FLASH_MODE_KEY, clean);
    } catch (_) {}
  }

  static cycleHitFlashMode() {
    const cur = Storage.getHitFlashMode();
    const next = cur === 'full' ? 'low' : cur === 'low' ? 'off' : 'full';
    Storage.setHitFlashMode(next);
    return next;
  }

  static getDamageNumberMode() {
    try {
      const m = localStorage.getItem(Storage.DMG_NUMBERS_MODE_KEY);
      if (m === 'off' || m === 'simple' || m === 'full') return m;
      return 'full';
    } catch {
      return 'full';
    }
  }

  static setDamageNumberMode(mode) {
    try {
      const clean = mode === 'off' || mode === 'simple' ? mode : 'full';
      localStorage.setItem(Storage.DMG_NUMBERS_MODE_KEY, clean);
    } catch (_) {}
  }

  static cycleDamageNumberMode() {
    const cur = Storage.getDamageNumberMode();
    const next = cur === 'full' ? 'simple' : cur === 'simple' ? 'off' : 'full';
    Storage.setDamageNumberMode(next);
    return next;
  }

  static getScreenEdgeWarnings() {
    try {
      const v = localStorage.getItem(Storage.SCREEN_EDGE_WARN_KEY);
      if (v === null) return true;
      return v !== 'false';
    } catch {
      return true;
    }
  }

  static setScreenEdgeWarnings(val) {
    try {
      localStorage.setItem(Storage.SCREEN_EDGE_WARN_KEY, String(Boolean(val)));
    } catch (_) {}
  }

  static toggleScreenEdgeWarnings() {
    const next = !Storage.getScreenEdgeWarnings();
    Storage.setScreenEdgeWarnings(next);
    return next;
  }

  static getHudScale() {
    try {
      const m = localStorage.getItem(Storage.HUD_SCALE_KEY);
      if (m === 'small' || m === 'normal' || m === 'large') return m;
      return 'normal';
    } catch {
      return 'normal';
    }
  }

  static setHudScale(scale) {
    try {
      const clean = scale === 'small' || scale === 'large' ? scale : 'normal';
      localStorage.setItem(Storage.HUD_SCALE_KEY, clean);
    } catch (_) {}
  }

  static cycleHudScale() {
    const cur = Storage.getHudScale();
    const next = cur === 'normal' ? 'large' : cur === 'large' ? 'small' : 'normal';
    Storage.setHudScale(next);
    return next;
  }

  static getHeartbeatAudioEnabled() {
    try {
      const v = localStorage.getItem(Storage.HEARTBEAT_AUDIO_KEY);
      if (v === null) return true;
      return v !== 'false';
    } catch {
      return true;
    }
  }

  static setHeartbeatAudioEnabled(val) {
    try {
      localStorage.setItem(Storage.HEARTBEAT_AUDIO_KEY, String(Boolean(val)));
    } catch (_) {}
  }

  static toggleHeartbeatAudio() {
    const next = !Storage.getHeartbeatAudioEnabled();
    Storage.setHeartbeatAudioEnabled(next);
    return next;
  }

  static getSlowMotionEnabled() {
    try {
      const v = localStorage.getItem(Storage.SLOW_MOTION_KEY);
      if (v === null) return true;
      return v !== 'false';
    } catch {
      return true;
    }
  }

  static setSlowMotionEnabled(val) {
    try {
      localStorage.setItem(Storage.SLOW_MOTION_KEY, String(Boolean(val)));
    } catch (_) {}
  }

  static toggleSlowMotion() {
    const next = !Storage.getSlowMotionEnabled();
    Storage.setSlowMotionEnabled(next);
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

  static LOSS_STREAK_KEY = 'sog_loss_streak_v1';
  static SHIP_MASTERY_KEY = 'sog_ship_mastery_v1';
  static SECTOR_PB_KEY = 'sog_sector_pb_v1';
  static HEROIC_MOD_KEY = 'sog_heroic_mod_v1';
  static HEROIC_LEVELS_KEY = 'sog_heroic_levels_v1';

  static getShipMasteryMap() {
    try {
      const raw = localStorage.getItem(Storage.SHIP_MASTERY_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  static getShipMastery(skin = 'cyan') {
    const key = String(skin || 'cyan').toLowerCase();
    const map = Storage.getShipMasteryMap();
    const entry = map[key] || { xp: 0, kills: 0, bosses: 0 };
    const xp = Math.max(0, Math.floor(Number(entry.xp) || 0));
    const thresholds = [0, 40, 120, 280, 550];
    let level = 1;
    for (let i = 1; i < thresholds.length; i++) {
      if (xp >= thresholds[i]) level = i + 1;
    }
    const nextThreshold = level >= 5 ? null : thresholds[level];
    const bonusPct = (level - 1) * 3; // +3% Magnet & -3% Dash CD per tier up to +12%
    return { skin: key, level, xp, kills: entry.kills || 0, bosses: entry.bosses || 0, nextThreshold, bonusPct };
  }

  static recordShipMastery(skin = 'cyan', killsDelta = 0, bossesDelta = 0) {
    const key = String(skin || 'cyan').toLowerCase();
    const before = Storage.getShipMastery(key);
    const k = Math.max(0, Math.floor(Number(killsDelta) || 0));
    const b = Math.max(0, Math.floor(Number(bossesDelta) || 0));
    if (k === 0 && b === 0) return { ...before, leveledUp: false, prevLevel: before.level };
    const map = Storage.getShipMasteryMap();
    const cur = map[key] || { xp: 0, kills: 0, bosses: 0 };
    cur.kills = Math.max(0, (cur.kills || 0) + k);
    cur.bosses = Math.max(0, (cur.bosses || 0) + b);
    cur.xp = Math.max(0, (cur.xp || 0) + k + b * 15);
    map[key] = cur;
    try {
      localStorage.setItem(Storage.SHIP_MASTERY_KEY, JSON.stringify(map));
    } catch (_) { }
    const after = Storage.getShipMastery(key);
    return { ...after, prevLevel: before.level, leveledUp: after.level > before.level };
  }

  static getHangarSetBonus(loadout = null, skin = null) {
    const l = loadout || Storage.getHangarLoadout();
    const s = skin || Storage.getShipSkin?.() || 'cyan';
    const passives = Array.isArray(l?.passives) ? l.passives : [];
    if (s === 'void' && (l?.dash === 'afterimage' || l?.weapon === 'rail_lance' || passives.includes('phase_blade'))) {
      return { id: 'phantom_velocity', name: 'PHANTOM SET', desc: '+8% Power & +8% Speed', dmgMult: 1.08, scrapMult: 1.0 };
    }
    if (s === 'crimson' && (l?.weapon === 'heavy_cannon' || l?.dash === 'bulwark_dash' || passives.includes('reactive_armor'))) {
      return { id: 'crimson_fortress', name: 'FORTRESS SET', desc: '+10% Power & Reinforced Plating', dmgMult: 1.10, scrapMult: 1.0 };
    }
    if (s === 'gold' && (l?.weapon === 'spread_shot' || l?.atomCore === 'gravity' || passives.includes('orb_magnet'))) {
      return { id: 'baron_greed', name: 'BARON SET', desc: '+15% Scrap & +6% Power', dmgMult: 1.06, scrapMult: 1.15 };
    }
    return null;
  }

  static getSectorPb(wave = 1) {
    const w = Math.max(1, Math.floor(Number(wave) || 1));
    try {
      const map = JSON.parse(localStorage.getItem(Storage.SECTOR_PB_KEY) || '{}');
      return typeof map[String(w)] === 'number' && map[String(w)] > 0 ? map[String(w)] : null;
    } catch {
      return null;
    }
  }

  static recordSectorTime(wave = 1, sec = 0) {
    const w = Math.max(1, Math.floor(Number(wave) || 1));
    const t = Math.round(Math.max(0.1, Number(sec) || 0) * 10) / 10;
    try {
      const map = JSON.parse(localStorage.getItem(Storage.SECTOR_PB_KEY) || '{}');
      const prevSec = typeof map[String(w)] === 'number' && map[String(w)] > 0 ? map[String(w)] : null;
      const isNewPb = prevSec === null || t < prevSec;
      if (isNewPb) {
        map[String(w)] = t;
        localStorage.setItem(Storage.SECTOR_PB_KEY, JSON.stringify(map));
      }
      return {
        wave: w,
        sec: t,
        prevSec,
        deltaSec: prevSec === null ? 0 : Math.round((t - prevSec) * 10) / 10,
        isNewPb,
      };
    } catch {
      return { wave: w, sec: t, prevSec: null, deltaSec: 0, isNewPb: false };
    }
  }

  static getHeroicModifier() {
    try {
      const v = localStorage.getItem(Storage.HEROIC_MOD_KEY);
      return v === 'glass_hull' || v === 'hyper_swarm' ? v : 'none';
    } catch {
      return 'none';
    }
  }

  static setHeroicModifier(mod = 'none') {
    const clean = mod === 'glass_hull' || mod === 'hyper_swarm' ? mod : 'none';
    try {
      localStorage.setItem(Storage.HEROIC_MOD_KEY, clean);
    } catch (_) { }
    return clean;
  }

  static cycleHeroicModifier() {
    const order = ['none', 'glass_hull', 'hyper_swarm'];
    const cur = Storage.getHeroicModifier();
    return Storage.setHeroicModifier(order[(order.indexOf(cur) + 1) % order.length]);
  }

  static getHeroicLevels() {
    try {
      const arr = JSON.parse(localStorage.getItem(Storage.HEROIC_LEVELS_KEY) || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  }

  static recordHeroicClear(levelId) {
    const id = Math.floor(Number(levelId) || 0);
    if (id < 1 || id > 50) return Storage.getHeroicLevels();
    const list = new Set(Storage.getHeroicLevels());
    list.add(id);
    const out = Array.from(list).sort((a, b) => a - b);
    try {
      localStorage.setItem(Storage.HEROIC_LEVELS_KEY, JSON.stringify(out));
    } catch (_) { }
    return out;
  }

  static getWeeklyRankBracket(score = 0) {
    const s = Math.max(0, Math.floor(Number(score) || 0));
    if (s >= 50000) return { tier: 'APEX', color: '#ff3df2', badge: '👑' };
    if (s >= 22000) return { tier: 'GOLD', color: '#fbbf24', badge: '🥇' };
    if (s >= 8000) return { tier: 'SILVER', color: '#e2e8f0', badge: '🥈' };
    return { tier: 'BRONZE', color: '#f97316', badge: '🥉' };
  }

  static getLossStreak() {
    try {
      return Math.max(0, Math.floor(Number(localStorage.getItem(Storage.LOSS_STREAK_KEY)) || 0));
    } catch {
      return 0;
    }
  }

  static recordLossStreak(lost = true) {
    try {
      if (!lost) {
        localStorage.setItem(Storage.LOSS_STREAK_KEY, '0');
        return 0;
      }
      const next = Math.min(10, Storage.getLossStreak() + 1);
      localStorage.setItem(Storage.LOSS_STREAK_KEY, String(next));
      return next;
    } catch {
      return 0;
    }
  }

  static consumeLossStreakBonus() {
    try {
      const streak = Storage.getLossStreak();
      if (streak < 2) return false;
      localStorage.setItem(Storage.LOSS_STREAK_KEY, '0');
      return true;
    } catch {
      return false;
    }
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
      if (!Number.isNaN(val) && val >= 0.6 && val <= 2.2) return val;
      return 1.15;
    } catch {
      return 1.15;
    }
  }

  static setJoystickSensitivity(val) {
    try {
      const clamped = Math.max(0.6, Math.min(2.2, Number(val) || 1.15));
      localStorage.setItem(Storage.JOYSTICK_SENS_KEY, String(clamped));
    } catch (_) { }
  }

  static cycleJoystickSensitivity() {
    const cur = Storage.getJoystickSensitivity();
    const next = cur < 0.85 ? 0.95 : cur < 1.1 ? 1.15 : cur < 1.35 ? 1.45 : cur < 1.7 ? 1.8 : cur < 2.1 ? 2.2 : 0.75;
    Storage.setJoystickSensitivity(next);
    return next;
  }

  static JOYSTICK_MODE_KEY = 'sog_joystick_mode_v1';
  static JOYSTICK_DEADZONE_KEY = 'sog_joy_deadzone_v1';
  static COMPACT_HUD_KEY = 'sog_compact_hud_v1';
  static HUD_MODE_KEY = 'sog_hud_mode_v1';
  static HUD_COMPACT_DELAY_KEY = 'sog_hud_compact_delay_v1';
  static PLAYER_SKILL_RATING_KEY = 'sog_player_skill_rating_v1';
  static TITLE_PILL_TIP_SEEN_KEY = 'sog_title_pill_tip_v1';
  static EXPANDED_HITBOX_KEY = 'sog_expanded_hitbox_v1';
  static DASH_INPUT_MODE_KEY = 'sog_dash_mode_v1';
  static SHOW_ABS_HP_KEY = 'sog_show_abs_hp_v1';
  static ONE_THUMB_KEY = 'sog_one_thumb_v1';
  static TOUCH_OPACITY_KEY = 'sog_touch_opacity_v1';
  static TOUCH_OFFSET_KEY = 'sog_touch_offset_v1';
  static TOUCH_LAYOUT_KEY = 'sog_touch_layout_v1';

  static getCurrentOrientationKey() {
    if (typeof window !== 'undefined' && window.innerWidth > window.innerHeight) {
      return 'landscape';
    }
    return 'portrait';
  }

  static clampTouchLayout(raw = {}) {
    const clamp = (v, lo, hi, fallback = 0) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.max(lo, Math.min(hi, Math.round(n * 100) / 100)) : fallback;
    };
    return {
      stickDx: clamp(raw.stickDx, -180, 220, 0),
      stickDy: clamp(raw.stickDy, -260, 80, 0),
      stickScale: clamp(raw.stickScale, 0.75, 1.35, 1.0),
      clusterDx: clamp(raw.clusterDx, -220, 180, 0),
      clusterDy: clamp(raw.clusterDy, -260, 80, 0),
      clusterScale: clamp(raw.clusterScale, 0.75, 1.35, 1.0),
    };
  }

  static getSafeDefaultTouchLayout(orient = Storage.getCurrentOrientationKey()) {
    const isLand = orient === 'landscape';
    return {
      stickDx: isLand ? 10 : 6,
      stickDy: isLand ? -10 : -14,
      stickScale: 1.0,
      clusterDx: isLand ? -10 : -6,
      clusterDy: isLand ? -10 : -14,
      clusterScale: 1.0,
    };
  }

  static getTouchLayout(orient = Storage.getCurrentOrientationKey()) {
    const key = orient === 'landscape' ? 'landscape' : 'portrait';
    try {
      const raw = localStorage.getItem(Storage.TOUCH_LAYOUT_KEY);
      if (!raw) return Storage.getSafeDefaultTouchLayout(key);
      const parsed = JSON.parse(raw);
      return Storage.clampTouchLayout(parsed?.[key] || Storage.getSafeDefaultTouchLayout(key));
    } catch {
      return Storage.getSafeDefaultTouchLayout(key);
    }
  }

  static setTouchLayout(orient = Storage.getCurrentOrientationKey(), patch = {}) {
    const key = orient === 'landscape' ? 'landscape' : 'portrait';
    try {
      let all = {};
      const raw = localStorage.getItem(Storage.TOUCH_LAYOUT_KEY);
      if (raw) {
        all = JSON.parse(raw) || {};
      }
      const prev = Storage.clampTouchLayout(all[key] || {});
      const next = Storage.clampTouchLayout({ ...prev, ...patch });
      all[key] = next;
      localStorage.setItem(Storage.TOUCH_LAYOUT_KEY, JSON.stringify(all));
      return next;
    } catch {
      return Storage.clampTouchLayout(patch);
    }
  }

  static resetTouchLayout(orient = null) {
    try {
      if (!orient) {
        localStorage.removeItem(Storage.TOUCH_LAYOUT_KEY);
        return Storage.getSafeDefaultTouchLayout(Storage.getCurrentOrientationKey());
      }
      return Storage.setTouchLayout(orient, Storage.getSafeDefaultTouchLayout(orient));
    } catch {
      return Storage.getSafeDefaultTouchLayout(orient || Storage.getCurrentOrientationKey());
    }
  }

  static getExpandedHitbox() {
    try {
      return localStorage.getItem(Storage.EXPANDED_HITBOX_KEY) === 'true';
    } catch {
      return false;
    }
  }

  static setExpandedHitbox(enabled) {
    try {
      localStorage.setItem(Storage.EXPANDED_HITBOX_KEY, enabled ? 'true' : 'false');
    } catch (_) {}
  }

  static toggleExpandedHitbox() {
    const next = !Storage.getExpandedHitbox();
    Storage.setExpandedHitbox(next);
    return next;
  }

  static getDashInputMode() {
    try {
      const m = localStorage.getItem(Storage.DASH_INPUT_MODE_KEY);
      return m === 'hold' || m === 'button_only' ? m : 'tap';
    } catch {
      return 'tap';
    }
  }

  static setDashInputMode(mode) {
    try {
      const clean = mode === 'hold' || mode === 'button_only' ? mode : 'tap';
      localStorage.setItem(Storage.DASH_INPUT_MODE_KEY, clean);
    } catch (_) {}
  }

  static toggleDashInputMode() {
    const cur = Storage.getDashInputMode();
    const order = ['tap', 'hold', 'button_only'];
    const next = order[(order.indexOf(cur) + 1) % order.length];
    Storage.setDashInputMode(next);
    return next;
  }

  static getShowAbsoluteHp() {
    try {
      return localStorage.getItem(Storage.SHOW_ABS_HP_KEY) === 'true';
    } catch {
      return false;
    }
  }

  static setShowAbsoluteHp(enabled) {
    try {
      localStorage.setItem(Storage.SHOW_ABS_HP_KEY, enabled ? 'true' : 'false');
    } catch (_) {}
    return Boolean(enabled);
  }

  static toggleShowAbsoluteHp() {
    return Storage.setShowAbsoluteHp(!Storage.getShowAbsoluteHp());
  }

  static getOneThumbMode() {
    try {
      return localStorage.getItem(Storage.ONE_THUMB_KEY) === 'true';
    } catch {
      return false;
    }
  }

  static setOneThumbMode(enabled) {
    try {
      localStorage.setItem(Storage.ONE_THUMB_KEY, enabled ? 'true' : 'false');
    } catch (_) {}
  }

  static toggleOneThumbMode() {
    const next = !Storage.getOneThumbMode();
    Storage.setOneThumbMode(next);
    return next;
  }

  static getHudMode() {
    try {
      const m = localStorage.getItem(Storage.HUD_MODE_KEY);
      if (m === 'full' || m === 'compact' || m === 'simple') return m;
      if (localStorage.getItem(Storage.COMPACT_HUD_KEY) === 'true') return 'compact';
      return 'full';
    } catch {
      return 'full';
    }
  }

  static setHudMode(mode = 'full') {
    const clean = mode === 'compact' ? 'compact' : mode === 'simple' ? 'simple' : 'full';
    try {
      localStorage.setItem(Storage.HUD_MODE_KEY, clean);
      localStorage.setItem(Storage.COMPACT_HUD_KEY, clean === 'compact' ? 'true' : 'false');
    } catch (_) { }
    return clean;
  }

  static cycleHudMode() {
    const cur = Storage.getHudMode();
    const next = cur === 'full' ? 'compact' : cur === 'compact' ? 'simple' : 'full';
    return Storage.setHudMode(next);
  }

  static getSimpleHud() {
    return Storage.getHudMode() === 'simple';
  }

  static getCompactHud() {
    return Storage.getHudMode() === 'compact';
  }

  static setCompactHud(enabled) {
    Storage.setHudMode(enabled ? 'compact' : 'full');
  }

  static toggleCompactHud() {
    const next = !Storage.getCompactHud();
    Storage.setCompactHud(next);
    return next;
  }

  static getHudCompactDelay() {
    try {
      const n = Number(localStorage.getItem(Storage.HUD_COMPACT_DELAY_KEY));
      return Number.isFinite(n) && n >= 2 && n <= 12 ? n : 5;
    } catch {
      return 5;
    }
  }

  static getPlayerSkillRating() {
    try {
      const raw = localStorage.getItem(Storage.PLAYER_SKILL_RATING_KEY);
      if (raw === null || raw === '') return 500;
      const n = Number(raw);
      return Number.isFinite(n) ? Math.max(0, Math.min(1000, Math.round(n))) : 500;
    } catch {
      return 500;
    }
  }

  static updatePlayerSkillRating({ waveReached = 1, deaths = 1, avgCombo = 1, dmgTaken = 0 } = {}) {
    const cur = Storage.getPlayerSkillRating();
    const perfSignal =
      Math.min(1000, Math.max(0, 340 + (waveReached - 1) * 55 + Math.min(250, (avgCombo - 1) * 18) - Math.min(180, dmgTaken * 0.6) - (deaths > 0 && waveReached <= 1 ? 90 : 0)));
    const next = Math.max(0, Math.min(1000, Math.round(cur * 0.8 + perfSignal * 0.2)));
    try {
      localStorage.setItem(Storage.PLAYER_SKILL_RATING_KEY, String(next));
    } catch (_) { }
    return next;
  }

  static hasSeenTitlePillTip() {
    try {
      return localStorage.getItem(Storage.TITLE_PILL_TIP_SEEN_KEY) === 'true';
    } catch {
      return false;
    }
  }

  static markTitlePillTipSeen() {
    try {
      localStorage.setItem(Storage.TITLE_PILL_TIP_SEEN_KEY, 'true');
    } catch (_) { }
  }

  static getShowFps() {
    try {
      return localStorage.getItem('aether_drift_show_fps_v1') === 'true';
    } catch {
      return false;
    }
  }

  static setShowFps(enabled) {
    try {
      localStorage.setItem('aether_drift_show_fps_v1', enabled ? 'true' : 'false');
    } catch (_) { }
  }

  static toggleShowFps() {
    const next = !Storage.getShowFps();
    Storage.setShowFps(next);
    return next;
  }

  static getEncounteredBosses() {
    try {
      const raw = localStorage.getItem('aether_drift_encountered_bosses_v1');
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  }

  static recordBossEncounter(bossKey) {
    if (!bossKey) return [];
    const clean = String(bossKey).trim();
    const list = Storage.getEncounteredBosses();
    if (!list.includes(clean)) {
      list.push(clean);
      try {
        localStorage.setItem('aether_drift_encountered_bosses_v1', JSON.stringify(list));
      } catch (_) { }
    }
    return list;
  }

  static getJoystickDeadzone() {
    try {
      const val = parseInt(localStorage.getItem(Storage.JOYSTICK_DEADZONE_KEY), 10);
      const allowed = [4, 5, 7, 9, 11];
      return allowed.includes(val) ? val : 5;
    } catch {
      return 5;
    }
  }

  static setJoystickDeadzone(px) {
    try {
      const allowed = [4, 5, 7, 9, 11];
      const n = Number(px);
      const clean = allowed.includes(n) ? n : 5;
      localStorage.setItem(Storage.JOYSTICK_DEADZONE_KEY, String(clean));
    } catch (_) { }
  }

  static cycleJoystickDeadzone() {
    const order = [5, 7, 9, 11, 4];
    const cur = Storage.getJoystickDeadzone();
    const next = order[(order.indexOf(cur) + 1) % order.length];
    Storage.setJoystickDeadzone(next);
    return next;
  }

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
    } catch (_) { }
  }

  static cycleTouchOffset() {
    const order = ['std', 'high', 'low'];
    const cur = Storage.getTouchOffset();
    const next = order[(order.indexOf(cur) + 1) % order.length];
    Storage.setTouchOffset(next);
    return next;
  }

  static resetTouchControls() {
    Storage.setHandedness('normal');
    Storage.setTouchButtonSize('M');
    Storage.setCompactControls(false);
    Storage.setCompactHud(false);
    Storage.setExpandedHitbox(false);
    Storage.setDashInputMode('tap');
    Storage.setOneThumbMode(false);
    Storage.setJoystickSensitivity(1.15);
    Storage.setJoystickDeadzone(5);
    Storage.setTouchOffset('std');
    Storage.setJoystickMode('fixed');
    Storage.setTouchOpacity(1.0);
    Storage.setHapticsEnabled(true);
    Storage.resetTouchLayout();
  }

  /**
   * Resets user settings (Audio, Controls, VFX, Accessibility) to factory defaults
   * while preserving campaign progress, unlocks, scrap balance, and high scores.
   */
  static resetAllSettings() {
    Storage.saveAudioPrefs?.(false, 0.75, 1.0, 1.0);
    Storage.resetTouchControls();
    Storage.setVfxTier?.('MED');
    Storage.setAdaptiveVfx?.(true);
    Storage.setBatterySaver?.(false);
    Storage.setReducedMotion?.(false);
    Storage.setLargeText?.(false);
    Storage.setHighContrastShots?.(false);
    Storage.setColorblindMode?.('off');
    Storage.setAssistPrefs?.({ enemyProjSpeedMult: 1.0, damageTakenMult: 1.0, visualAudioCues: false });
    Storage.setJuiceLevel?.('minimal');
    Storage.setCleanUiMode?.(false);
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
    } catch (_) { }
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
    } catch (_) { }
  }

  static cycleTouchOpacity() {
    const cur = Storage.getTouchOpacity();
    const next = cur > 0.88 ? 0.75 : cur > 0.65 ? 0.55 : 1.0;
    Storage.setTouchOpacity(next);
    return next;
  }

  static HIGH_CONTRAST_KEY = 'sog_high_contrast_shots_v1';
  static HAPTICS_KEY = 'sog_haptics_enabled_v1';
  static HAPTIC_PROFILE_KEY = 'sog_haptic_profile_v1';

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
    } catch (_) { }
  }

  static toggleHighContrastShots() {
    const next = !Storage.getHighContrastShots();
    Storage.setHighContrastShots(next);
    return next;
  }

  static getHapticProfile() {
    try {
      const p = localStorage.getItem(Storage.HAPTIC_PROFILE_KEY);
      if (p === 'off' || p === 'light' || p === 'full') return p;
      const legacy = localStorage.getItem(Storage.HAPTICS_KEY);
      if (legacy === 'false') return 'off';
      return 'full';
    } catch {
      return 'full';
    }
  }

  static setHapticProfile(profile) {
    try {
      const normalized = profile === 'off' ? 'off' : profile === 'light' ? 'light' : 'full';
      localStorage.setItem(Storage.HAPTIC_PROFILE_KEY, normalized);
      localStorage.setItem(Storage.HAPTICS_KEY, normalized !== 'off' ? 'true' : 'false');
    } catch (_) { }
  }

  static cycleHapticProfile() {
    const order = ['full', 'light', 'off'];
    const cur = Storage.getHapticProfile();
    const next = order[(order.indexOf(cur) + 1) % order.length];
    Storage.setHapticProfile(next);
    return next;
  }

  static getHapticsEnabled() {
    return Storage.getHapticProfile() !== 'off';
  }

  static setHapticsEnabled(val) {
    Storage.setHapticProfile(val ? 'full' : 'off');
  }

  static toggleHapticsEnabled() {
    const next = !Storage.getHapticsEnabled();
    Storage.setHapticProfile(next ? 'full' : 'off');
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

  static getCleanUi() {
    try {
      return localStorage.getItem(Storage.CLEAN_UI_KEY) === 'true';
    } catch {
      return false;
    }
  }

  static setCleanUi(val) {
    try {
      localStorage.setItem(Storage.CLEAN_UI_KEY, val ? 'true' : 'false');
    } catch (_) { }
  }

  static toggleCleanUi() {
    const next = !Storage.getCleanUi();
    Storage.setCleanUi(next);
    return next;
  }

  static getJuiceLevel() {
    try {
      const v = localStorage.getItem(Storage.JUICE_LEVEL_KEY);
      if (v === 'full' || v === 'balanced' || v === 'minimal' || v === 'off') return v;
      return 'balanced';
    } catch {
      return 'balanced';
    }
  }

  static setJuiceLevel(level) {
    try {
      const clean = (level === 'full' || level === 'balanced' || level === 'minimal' || level === 'off') ? level : 'balanced';
      localStorage.setItem(Storage.JUICE_LEVEL_KEY, clean);
    } catch (_) { }
  }

  static cycleJuiceLevel() {
    const order = ['balanced', 'minimal', 'off', 'full'];
    const cur = Storage.getJuiceLevel();
    const next = order[(order.indexOf(cur) + 1) % order.length];
    Storage.setJuiceLevel(next);
    return next;
  }

  static getShowMapLabels() {
    try {
      return localStorage.getItem(Storage.MAP_LABELS_KEY) === 'true';
    } catch {
      return false;
    }
  }

  static setShowMapLabels(val) {
    try {
      localStorage.setItem(Storage.MAP_LABELS_KEY, val ? 'true' : 'false');
    } catch (_) { }
  }

  static toggleShowMapLabels() {
    const next = !Storage.getShowMapLabels();
    Storage.setShowMapLabels(next);
    return next;
  }

  static getLastPilotTag() {
    try {
      const raw = String(localStorage.getItem(Storage.LAST_PILOT_TAG_KEY) || 'ACE')
        .toUpperCase()
        .replace(/[^A-Z]/g, '');
      return (raw || 'ACE').padEnd(3, 'A').slice(0, 3);
    } catch {
      return 'ACE';
    }
  }

  static setLastPilotTag(tag) {
    try {
      const clean = String(tag || 'ACE').toUpperCase().replace(/[^A-Z]/g, '').padEnd(3, 'A').slice(0, 3);
      localStorage.setItem(Storage.LAST_PILOT_TAG_KEY, clean);
    } catch (_) { }
  }

  static getSeenPatchNotesVersion() {
    try {
      return String(localStorage.getItem(Storage.SEEN_PATCH_NOTES_KEY) || '');
    } catch {
      return '';
    }
  }

  static setSeenPatchNotesVersion(ver) {
    try {
      localStorage.setItem(Storage.SEEN_PATCH_NOTES_KEY, String(ver || '').replace(/^v/i, ''));
    } catch (_) { }
  }

  static getDailyBannerDismissedToday() {
    try {
      const todayKey = new Date().toISOString().slice(0, 10);
      return localStorage.getItem(Storage.DAILY_DISMISSED_DAY_KEY) === todayKey;
    } catch {
      return false;
    }
  }

  static dismissDailyBannerToday() {
    try {
      const todayKey = new Date().toISOString().slice(0, 10);
      localStorage.setItem(Storage.DAILY_DISMISSED_DAY_KEY, todayKey);
    } catch (_) { }
  }

  static hasSeenSettingsTip() {
    try {
      return localStorage.getItem(Storage.SEEN_SETTINGS_TIP_KEY) === 'true';
    } catch {
      return false;
    }
  }

  static markSettingsTipSeen() {
    try {
      localStorage.setItem(Storage.SEEN_SETTINGS_TIP_KEY, 'true');
    } catch (_) { }
  }

  static getDailyScores() {
    try {
      const todayKey = new Date().toISOString().slice(0, 10);
      const raw = localStorage.getItem(Storage.DAILY_SCORES_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!parsed || parsed.date !== todayKey || !Array.isArray(parsed.scores)) return [];
      return parsed.scores
        .filter((s) => s && typeof s.score === 'number' && s.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 10);
    } catch {
      return [];
    }
  }

  static recordDailyScore(initials, score, wave = 1, grade = 'C') {
    const cleanScore = Math.max(0, Math.floor(Number(score) || 0));
    if (cleanScore <= 0) return Storage.getDailyScores();
    try {
      const todayKey = new Date().toISOString().slice(0, 10);
      const cleanTag = String(initials || Storage.getLastPilotTag?.() || 'ACE')
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '')
        .slice(0, 3)
        .padEnd(3, '_');
      const cur = Storage.getDailyScores();
      cur.push({
        initials: cleanTag,
        score: cleanScore,
        wave: Math.max(1, Math.floor(Number(wave) || 1)),
        grade: String(grade || 'C').slice(0, 3),
      });
      cur.sort((a, b) => b.score - a.score);
      const top10 = cur.slice(0, 10);
      localStorage.setItem(Storage.DAILY_SCORES_KEY, JSON.stringify({ date: todayKey, scores: top10 }));
      return top10;
    } catch {
      return [];
    }
  }

  static getDailyRankInfo(score = 0) {
    const scores = Storage.getDailyScores();
    const s = Math.max(0, Math.floor(Number(score) || 0));
    const topTodayScore = scores[0]?.score || 0;
    if (scores.length === 0) {
      return { rankPos: s > 0 ? 1 : 0, totalToday: s > 0 ? 1 : 0, topTodayScore: s };
    }
    let idx = scores.findIndex((e) => s >= e.score);
    if (idx < 0) idx = scores.length;
    return {
      rankPos: idx + 1,
      totalToday: scores.length,
      topTodayScore: Math.max(topTodayScore, s),
    };
  }

  static getCadetPickModuleId() {
    return 'orb_attractor';
  }

  static ASSIST_PREFS_KEY = 'sog_assist_prefs_v1';

  static getAssistPrefs() {
    const clamp = (v, lo, hi, fb) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.max(lo, Math.min(hi, Math.round(n * 100) / 100)) : fb;
    };
    try {
      const raw = localStorage.getItem(Storage.ASSIST_PREFS_KEY);
      if (!raw) return { enemyProjSpeedMult: 1.0, damageTakenMult: 1.0, visualAudioCues: false };
      const p = JSON.parse(raw) || {};
      return {
        enemyProjSpeedMult: clamp(p.enemyProjSpeedMult, 0.65, 1.15, 1.0),
        damageTakenMult: clamp(p.damageTakenMult, 0.5, 1.5, 1.0),
        visualAudioCues: Boolean(p.visualAudioCues),
      };
    } catch {
      return { enemyProjSpeedMult: 1.0, damageTakenMult: 1.0, visualAudioCues: false };
    }
  }

  static setAssistPrefs(patch = {}) {
    const cur = Storage.getAssistPrefs();
    const clamp = (v, lo, hi, fb) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.max(lo, Math.min(hi, Math.round(n * 100) / 100)) : fb;
    };
    const next = {
      enemyProjSpeedMult: clamp(patch.enemyProjSpeedMult ?? cur.enemyProjSpeedMult, 0.65, 1.15, 1.0),
      damageTakenMult: clamp(patch.damageTakenMult ?? cur.damageTakenMult, 0.5, 1.5, 1.0),
      visualAudioCues: patch.visualAudioCues !== undefined ? Boolean(patch.visualAudioCues) : cur.visualAudioCues,
    };
    try {
      localStorage.setItem(Storage.ASSIST_PREFS_KEY, JSON.stringify(next));
    } catch (_) { }
    return next;
  }

  static cycleAssistProjSpeed() {
    const steps = [1.0, 0.85, 0.70, 1.10];
    const cur = Storage.getAssistPrefs().enemyProjSpeedMult;
    const idx = steps.findIndex((s) => Math.abs(s - cur) < 0.03);
    const next = steps[(idx + 1) % steps.length];
    return Storage.setAssistPrefs({ enemyProjSpeedMult: next }).enemyProjSpeedMult;
  }

  static cycleAssistDamageTaken() {
    const steps = [1.0, 0.75, 0.50, 1.25];
    const cur = Storage.getAssistPrefs().damageTakenMult;
    const idx = steps.findIndex((s) => Math.abs(s - cur) < 0.03);
    const next = steps[(idx + 1) % steps.length];
    return Storage.setAssistPrefs({ damageTakenMult: next }).damageTakenMult;
  }

  static toggleVisualAudioCues() {
    const cur = Storage.getAssistPrefs().visualAudioCues;
    return Storage.setAssistPrefs({ visualAudioCues: !cur }).visualAudioCues;
  }

  static isAssistedRun() {
    const p = Storage.getAssistPrefs();
    return p.enemyProjSpeedMult < 0.99 || p.damageTakenMult < 0.99;
  }

  static BATTERY_SAVER_KEY = 'aether_drift_battery_saver_v1';
  static TEXT_SCALE_KEY = 'sog_large_text_v1';
  static MONO_AUDIO_KEY = 'sog_mono_audio_v1';
  static ROTATE_HINT_KEY = 'sog_rotate_hint_seen_v1';
  static HIDE_MOVE_GESTURE_KEY = 'sog_hide_move_gesture_v1';
  static ATOM_TIP_SEEN_KEY = 'sog_atom_tip_seen_v1';
  static COLORBLIND_MODE_KEY = 'sog_colorblind_mode_v1';
  static RUN_STREAK_KEY = 'sog_run_streak_v1';
  static DISMISSED_UPDATE_KEY = 'sog_dismissed_update_ver_v1';
  static INSTALL_DISMISS_UNTIL_KEY = 'sog_install_dismiss_until_v1';
  static INSTALL_SESSION_COUNT_KEY = 'sog_install_sessions_v1';
  static PORTRAIT_FIT_KEY = 'sog_portrait_fit_v1';

  static getInstallSessionCount() {
    try {
      const n = Number(localStorage.getItem(Storage.INSTALL_SESSION_COUNT_KEY) || 0);
      return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
    } catch {
      return 0;
    }
  }

  static bumpInstallSession() {
    try {
      const next = Storage.getInstallSessionCount() + 1;
      localStorage.setItem(Storage.INSTALL_SESSION_COUNT_KEY, String(next));
      return next;
    } catch {
      return 1;
    }
  }

  static shouldShowInstallChip() {
    return !Storage.isInstallBannerDismissed() && Storage.getInstallSessionCount() <= 2;
  }

  static getPortraitFitMode() {
    try {
      return localStorage.getItem(Storage.PORTRAIT_FIT_KEY) === 'wide' ? 'wide' : 'optimized';
    } catch {
      return 'optimized';
    }
  }

  static togglePortraitFitMode() {
    const next = Storage.getPortraitFitMode() === 'wide' ? 'optimized' : 'wide';
    try {
      localStorage.setItem(Storage.PORTRAIT_FIT_KEY, next);
    } catch (_) {}
    return next;
  }

  static isInstallBannerDismissed() {
    try {
      const until = Number(localStorage.getItem(Storage.INSTALL_DISMISS_UNTIL_KEY) || 0);
      return Number.isFinite(until) && until > Date.now();
    } catch {
      return false;
    }
  }

  static dismissInstallBannerDays(days = 7) {
    try {
      const ms = Math.max(1, Number(days) || 7) * 86400000;
      localStorage.setItem(Storage.INSTALL_DISMISS_UNTIL_KEY, String(Date.now() + ms));
    } catch (_) { }
  }

  static getHideMoveGesture() {
    try {
      return localStorage.getItem(Storage.HIDE_MOVE_GESTURE_KEY) === 'true';
    } catch {
      return false;
    }
  }

  static setHideMoveGesture(val) {
    try {
      localStorage.setItem(Storage.HIDE_MOVE_GESTURE_KEY, val ? 'true' : 'false');
    } catch (_) {}
  }

  static toggleHideMoveGesture() {
    const nextHide = !Storage.getHideMoveGesture();
    Storage.setHideMoveGesture(nextHide);
    return nextHide;
  }

  static hasSeenAtomTip() {
    try {
      return localStorage.getItem(Storage.ATOM_TIP_SEEN_KEY) === 'true';
    } catch {
      return false;
    }
  }

  static markAtomTipSeen(val = true) {
    try {
      localStorage.setItem(Storage.ATOM_TIP_SEEN_KEY, val ? 'true' : 'false');
    } catch (_) {}
  }

  static getDismissedUpdateVersion() {
    try {
      return localStorage.getItem(Storage.DISMISSED_UPDATE_KEY) || '';
    } catch {
      return '';
    }
  }

  static setDismissedUpdateVersion(ver) {
    try {
      const clean = String(ver || '').trim();
      if (clean) localStorage.setItem(Storage.DISMISSED_UPDATE_KEY, clean);
    } catch (_) {}
  }

  static getColorblindMode() {
    try {
      const m = localStorage.getItem(Storage.COLORBLIND_MODE_KEY);
      return m === 'deuteranopia' || m === 'protanopia' || m === 'tritanopia' ? m : 'off';
    } catch {
      return 'off';
    }
  }

  static setColorblindMode(mode) {
    try {
      const clean = mode === 'deuteranopia' || mode === 'protanopia' || mode === 'tritanopia' ? mode : 'off';
      localStorage.setItem(Storage.COLORBLIND_MODE_KEY, clean);
    } catch (_) {}
  }

  static cycleColorblindMode() {
    const order = ['off', 'deuteranopia', 'protanopia', 'tritanopia'];
    const cur = Storage.getColorblindMode();
    const next = order[(order.indexOf(cur) + 1) % order.length];
    Storage.setColorblindMode(next);
    return next;
  }

  static remapColorForVision(hex, mode = null) {
    const active = mode || Storage.getColorblindMode();
    if (active === 'off' || typeof hex !== 'string') return hex;
    const h = hex.toLowerCase();
    const isDanger = h === '#ff385c' || h === '#ff5277' || h === '#ef4444' || h === '#fb7185';
    const isSafe = h === '#42ff9e' || h === '#34d399' || h === '#10b981';
    if (active === 'tritanopia') {
      if (isDanger) return '#fb7185';
      if (isSafe) return '#38bdf8';
      return hex;
    }
    if (isDanger) return '#ffbe4d';
    if (isSafe) return '#38f2ff';
    return hex;
  }

  static getRunStreak(nowMs = Date.now()) {
    try {
      const raw = localStorage.getItem(Storage.RUN_STREAK_KEY);
      if (!raw) return { count: 0, bonusPct: 0, lastPlayedAt: 0 };
      const p = JSON.parse(raw);
      const elapsed = nowMs - (Number(p?.lastPlayedAt) || 0);
      const count = elapsed <= 4 * 3600 * 1000 ? Math.max(0, Math.min(5, Number(p?.count) || 0)) : 0;
      const bonusPct = Math.max(0, (count - 1) * 5);
      return { count, bonusPct, lastPlayedAt: Number(p?.lastPlayedAt) || 0 };
    } catch {
      return { count: 0, bonusPct: 0, lastPlayedAt: 0 };
    }
  }

  static recordRunStreak(nowMs = Date.now()) {
    const prev = Storage.getRunStreak(nowMs);
    const nextCount = Math.min(5, (prev.count || 0) + 1);
    const bonusPct = Math.max(0, (nextCount - 1) * 5);
    const payload = { count: nextCount, bonusPct, lastPlayedAt: nowMs };
    try {
      localStorage.setItem(Storage.RUN_STREAK_KEY, JSON.stringify(payload));
    } catch (_) {}
    return payload;
  }

  static getWeeklyChallenge(dateObj = new Date()) {
    const startOfYear = new Date(dateObj.getUTCFullYear(), 0, 1);
    const dayOfYear = Math.floor((dateObj - startOfYear) / 86400000);
    const weekNum = Math.max(1, Math.ceil((dayOfYear + startOfYear.getDay() + 1) / 7));
    const list = [
      { id: 'titan_protocol', name: 'TITAN PROTOCOL', desc: '+35% Weekly Score & Heavy Elite Scrap', scoreMult: 1.35 },
      { id: 'warp_corridor', name: 'WARP CORRIDOR', desc: '+20% Ship Agility & +30% Weekly Score', scoreMult: 1.3 },
      { id: 'reactor_surge', name: 'REACTOR SURGE', desc: '+25% Atom Charge & +35% Weekly Score', scoreMult: 1.35 },
      { id: 'iron_maneuver', name: 'IRON MANEUVER', desc: '+40% Score & +15% Scrap Salvage', scoreMult: 1.4 },
    ];
    const picked = list[weekNum % list.length];
    return { ...picked, weekKey: `${dateObj.getUTCFullYear()}-W${String(weekNum).padStart(2, '0')}` };
  }

  static hasSeenRotateHint() {
    try {
      return localStorage.getItem(Storage.ROTATE_HINT_KEY) === 'true';
    } catch {
      return false;
    }
  }

  static markRotateHintSeen() {
    try {
      localStorage.setItem(Storage.ROTATE_HINT_KEY, 'true');
    } catch (_) { }
  }

  static getLargeText() {
    try {
      return localStorage.getItem(Storage.TEXT_SCALE_KEY) === 'true';
    } catch {
      return false;
    }
  }

  static setLargeText(enabled) {
    try {
      localStorage.setItem(Storage.TEXT_SCALE_KEY, enabled ? 'true' : 'false');
    } catch (_) { }
  }

  static toggleLargeText() {
    const next = !Storage.getLargeText();
    Storage.setLargeText(next);
    return next;
  }

  static getMonoAudio() {
    try {
      return localStorage.getItem(Storage.MONO_AUDIO_KEY) === 'true';
    } catch {
      return false;
    }
  }

  static setMonoAudio(enabled) {
    try {
      localStorage.setItem(Storage.MONO_AUDIO_KEY, enabled ? 'true' : 'false');
    } catch (_) { }
  }

  static toggleMonoAudio() {
    const next = !Storage.getMonoAudio();
    Storage.setMonoAudio(next);
    return next;
  }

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
    } catch (_) { }
  }

  static toggleBatterySaver() {
    const next = !Storage.getBatterySaver();
    Storage.setBatterySaver(next);
    return next;
  }

  static HAPTICS_KEY = 'aether_drift_haptics_v1';

  static getHapticsEnabled() {
    try {
      return localStorage.getItem(Storage.HAPTICS_KEY) !== 'false';
    } catch {
      return true;
    }
  }

  static setHapticsEnabled(val) {
    try {
      localStorage.setItem(Storage.HAPTICS_KEY, val ? 'true' : 'false');
    } catch (_) { }
  }

  static toggleHaptics() {
    const next = !Storage.getHapticsEnabled();
    Storage.setHapticsEnabled(next);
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
  static LOADOUT_SLOTS_KEY = 'sog_loadout_slots_v1';
  static ACTIVE_LOADOUT_SLOT_KEY = 'sog_active_loadout_slot_v1';

  static BUILD_ARCHETYPES = [
    {
      id: 'tank',
      name: 'TANK',
      short: 'TANK',
      shipId: 'tank',
      skin: 'emerald',
      weapon: 'heavy_cannon',
      dash: 'capacitor_dash',
      passives: ['emergency_repair', 'orb_attractor'],
      atomCore: 'wide_burst',
      accent: '#34d399',
      desc: 'Heavy Armor + Repair + Extra Dash',
    },
    {
      id: 'glass_cannon',
      name: 'GLASS CANNON',
      short: 'CANNON',
      shipId: 'striker',
      skin: 'crimson',
      weapon: 'rail_lance',
      dash: 'afterimage',
      passives: ['heat_sink', 'threat_scanner'],
      atomCore: 'focused_singularity',
      accent: '#ff385c',
      desc: 'Max Pierce DPS + Focused Atom',
    },
    {
      id: 'dash_pro',
      name: 'DASH PRO',
      short: 'DASH PRO',
      shipId: 'phantom',
      skin: 'void',
      weapon: 'twin_linked',
      dash: 'blink',
      passives: ['combo_stabilizer', 'orb_attractor'],
      atomCore: 'chain_reaction',
      accent: '#bf5fff',
      desc: 'Blink Warp + Combo Hold',
    },
    {
      id: 'atom_focus',
      name: 'ATOM FOCUS',
      short: 'ATOM',
      shipId: 'interceptor',
      skin: 'gold',
      weapon: 'spread_shot',
      dash: 'afterimage',
      passives: ['combo_stabilizer', 'threat_scanner'],
      atomCore: 'chain_reaction',
      accent: '#ffbe4d',
      desc: 'Chain Nukes + Wide Swarm Clear',
    },
  ];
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
      { id: 'standard', name: 'STANDARD BURST', cost: 0, benefit: 'Balanced Vulcan', effect: 'All-around rapid kinetic fire', stats: '100% DMG · 100% RATE', flavor: 'Reliable fleet vulcan. Great all-around weapon while learning waves.', accent: '#00f0ff' },
      { id: 'heavy_cannon', name: 'HEAVY CANNON', cost: 1650, benefit: '+40% Damage, -20% Rate', effect: 'Best vs armored heavies & bosses', stats: '+40% DMG · -20% RATE', flavor: 'Brutal punch that melts tough Elites, Shielded hulls, and Boss armor.', accent: '#00f0ff' },
      { id: 'twin_linked', name: 'TWIN LINKED', cost: 3200, benefit: '2 Streams, -12% Dmg', effect: 'Wide dual-barrel lane coverage', stats: '2 STREAMS · 88% DMG', flavor: 'Best for sweeping wide scout formations & flanking lanes.', accent: '#00f0ff' },
      { id: 'spread_shot', name: 'SPREAD SHOT', cost: 4200, benefit: '3-Way Wide Fan', effect: 'Best vs fast swarmer waves', stats: '3 STREAMS · SWARM CLEAR', flavor: 'Tri-bore scatter emitter tuned for clearing dense swarmer clouds.', accent: '#00f0ff' },
      { id: 'rail_lance', name: 'RAIL LANCE', cost: 6500, benefit: '+55% Dmg, +2 Pierce', effect: 'Pierces lined-up ranks & bosses', stats: '+55% DMG · +2 PIERCE', flavor: 'Hyper-velocity rail bolts punch straight through multiple enemies & shields.', accent: '#00f0ff' },
    ],
    dash: [
      { id: 'standard_phase', name: 'STANDARD PHASE', cost: 0, benefit: 'Default Phase Shift', effect: 'Balanced burst & cooldown', stats: '100% RNG · 100% CD', flavor: 'Standard military phase-thruster array.', accent: '#bf5fff' },
      { id: 'afterimage', name: 'AFTERIMAGE', cost: 1350, benefit: 'Damaging Echoes', effect: 'Dash trail blasts hostiles', stats: '+TRAIL DMG · 100% CD', flavor: 'Great for aggressive close dodging: slipstream wakes detonate behind you.', accent: '#bf5fff' },
      { id: 'blink', name: 'BLINK', cost: 3400, benefit: '+35% Range, +20% CD', effect: 'Longer tactical warp leap', stats: '+35% RNG · +20% CD', flavor: 'Extended subspace jump for escaping tight boss bullet cages.', accent: '#bf5fff' },
      { id: 'capacitor_dash', name: 'CAPACITOR DASH', cost: 4800, benefit: '+1 Max Charge, +10% CD', effect: 'Extra charge in reserve', stats: '+1 CHARGE · +10% CD', flavor: 'Best for defensive pilots: extra reserve cell for consecutive evades.', accent: '#bf5fff' },
    ],
    passives: [
      { id: 'orb_attractor', name: 'ORB ATTRACTOR', cost: 850, benefit: '+45% Magnet Range', effect: 'Pulls scrap & health orbs safely', stats: '+45% PICKUP PULL', flavor: 'Recommended #1 unlock: pulls repair & scrap orbs safely out of bullet lanes.', accent: '#60a5fa' },
      { id: 'combo_stabilizer', name: 'COMBO STABILIZER', cost: 2000, benefit: '+35% Combo Duration', effect: 'Combo timer decays slower', stats: '+35% COMBO HOLD', flavor: 'Best for high-score runs: preserves x5-x8+ multipliers between waves.', accent: '#60a5fa' },
      { id: 'threat_scanner', name: 'THREAT SCANNER', cost: 2400, benefit: 'Elite Target Locks', effect: 'Highlights elites & +20% pts', stats: 'ELITE WARN · +20% PTS', flavor: 'Marks high-value vanguard elites early for faster score & scrap growth.', accent: '#60a5fa' },
      { id: 'emergency_repair', name: 'EMERGENCY REPAIR', cost: 2800, benefit: 'Auto +30 HP @ 15%', effect: 'Once per run life saver', stats: '1X AUTO +30 HP', flavor: 'Reserve nanite canister fires automatically at critical hull integrity.', accent: '#60a5fa' },
      { id: 'heat_sink', name: 'HEAT SINK', cost: 3400, benefit: '-30% Weapon Heat', effect: 'Sustained fire before overheat', stats: '-30% HEAT BUILDUP', flavor: 'Cryo-cooled barrel shrouds extend full-auto firing vs bosses.', accent: '#60a5fa' },
    ],
    atomCore: [
      { id: 'standard_atom', name: 'STANDARD CORE', cost: 0, benefit: 'Default Atom Charge', effect: 'Balanced blast radius & dmg', stats: '100% RAD · 100% DMG', flavor: 'Regulation orbital fusion payload.', accent: '#ff2d95' },
      { id: 'wide_burst', name: 'WIDE BLAST', cost: 2800, benefit: '+35% Radius, -0.5s Shield', effect: 'Sweeps wider bullet fields', stats: '+35% RAD · -0.5s SHLD', flavor: 'Best when overwhelmed by screen-wide danmaku waves.', accent: '#ff2d95' },
      { id: 'fortress_core', name: 'FORTRESS CORE', cost: 3600, benefit: '2.8s Shield + Pulse, -20% Rad', effect: 'Extended dome + expiry burst', stats: '2.8s SHIELD · -20% RAD', flavor: 'Best for boss fights: long containment dome absorbs heavy barrages.', accent: '#38f2ff' },
      { id: 'focused_singularity', name: 'SINGULARITY', cost: 4400, benefit: '+55% Dmg + Pulls In', effect: 'Smaller radius, crushes cores', stats: '-25% RAD · +55% DMG', flavor: 'Micro-gravity implosion yanks scattered hostiles into ground zero.', accent: '#ff2d95' },
      { id: 'chain_reaction', name: 'CHAIN REACTION', cost: 5200, benefit: '45% Chain Mini-Blasts', effect: 'Atom kills chain-detonate', stats: '45% CHAIN BLASTS', flavor: 'Unstable fission shrapnel cascades across clustered formations.', accent: '#ff2d95' },
      { id: 'overload_core', name: 'OVERLOAD CORE', cost: 6200, benefit: '+65% Blast DMG, +35% CD', effect: 'Maximum detonation punch', stats: '+65% DMG · +35% CD', flavor: 'Supercritical warhead trades recharge speed for raw annihilation.', accent: '#ff385c' },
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

  static getNextUnlockGoal() {
    const scrap = Storage.getScrap();
    const unlocked = Storage.getHangarUnlocks();
    const catalog = Storage.HANGAR_CATALOG || {};
    const locked = [];
    for (const cat of ['weapons', 'dash', 'passives', 'atomCore']) {
      for (const m of catalog[cat] || []) {
        if (m.cost > 0 && !unlocked.includes(m.id)) {
          locked.push({ ...m, cat });
        }
      }
    }
    locked.sort((a, b) => a.cost - b.cost);
    if (locked.length > 0) {
      const next = locked[0];
      const pct = Math.max(0.04, Math.min(1, scrap / Math.max(1, next.cost)));
      const ready = scrap >= next.cost;
      const remaining = Math.max(0, next.cost - scrap);
      const progressText = `${scrap.toLocaleString('en-IN')} / ${next.cost.toLocaleString('en-IN')} ⬡`;
      return {
        kind: 'hangar',
        itemId: next.id,
        category: next.cat,
        itemName: next.name,
        cost: next.cost,
        scrap,
        remaining,
        title: ready ? `UNLOCK READY: ${next.name}` : `NEXT: ${next.name}`,
        sub: progressText,
        shortText: ready ? 'READY IN HANGAR!' : `${remaining.toLocaleString('en-IN')} ⬡ SHORT`,
        pct,
        ready,
        color: ready ? '#42ff9e' : '#ffbe4d',
      };
    }
    const unlockedSkins = Storage.getUnlockedSkins?.() || [];
    const xp = Storage.getPilotXp?.() || 0;
    const xpMilestones = [
      { id: 'crimson', label: 'CRIMSON SKIN', xpGoal: 3000, color: '#fb7185' },
      { id: 'gold', label: 'GOLD SKIN', xpGoal: 10000, color: '#fbbf24' },
      { id: 'void', label: 'VOID SKIN', xpGoal: 25000, color: '#a78bfa' },
    ];
    for (const m of xpMilestones) {
      const entry = unlockedSkins.find((s) => s.id === m.id);
      if (entry && !entry.unlocked) {
        const remXp = Math.max(0, m.xpGoal - xp);
        return {
          kind: 'skin',
          title: `FROM ${m.label}: ${remXp.toLocaleString('en-IN')} XP`,
          sub: `${Math.round(Math.min(100, (xp / m.xpGoal) * 100))}%`,
          pct: Math.max(0.04, Math.min(1, xp / m.xpGoal)),
          ready: false,
          color: m.color,
        };
      }
    }
    const rank = Storage.getPilotRank?.() || { name: 'LEGEND', currentXp: 0, nextXp: 1000, progressPct: 1 };
    return {
      kind: 'rank',
      title: `PILOT RANK: ${rank.name}`,
      sub: `${Math.round((rank.progressPct || 0) * 100)}% TO NEXT`,
      pct: Math.max(0.05, Math.min(1, rank.progressPct || 0)),
      ready: false,
      color: '#38f2ff',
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

  static HANGAR_SYNERGIES = {
    standard: 'Pair w/ Orb Attractor for steady all-round sweeps',
    heavy_cannon: 'Pair w/ Heat Sink + Tank Hull for heavy armor shred',
    twin_linked: 'Pair w/ Combo Stabilizer to sustain lane suppression',
    spread_shot: 'Pair w/ Chain Reaction Core to pop whole swarms',
    rail_lance: 'Pair w/ Blink Dash + Threat Scanner for boss piercing',
    standard_phase: 'Balanced escape; matches any weapon setup',
    afterimage: 'Pair w/ Capacitor Dash for twin wake detonations',
    blink: 'Pair w/ Rail Lance to kite long-range threat lines',
    capacitor_dash: 'Pair w/ Afterimage or Aggressive Close-Range Cannons',
    orb_attractor: 'Pair w/ Gold Chassis for maximum Scrap & XP magnet',
    combo_stabilizer: 'Pair w/ Chain Reaction or Spread Shot builds',
    emergency_repair: 'Pair w/ Tank Hull or Nightmare endless survival',
    threat_scanner: 'Pair w/ Rail Lance for +20% priority elite bounties',
    heat_sink: 'Pair w/ Heavy Cannon or Twin Linked sustained fire',
    standard_atom: 'All-purpose tactical screen clear & boss shield break',
    wide_burst: 'Pair w/ Spread Shot when crowded by fast swarms',
    fortress_core: 'Pair w/ Glass Protocol or Tank Hull for deep boss defense',
    focused_singularity: 'Pair w/ Rail Lance to stack pulled elites in 1 line',
    chain_reaction: 'Pair w/ Combo Stabilizer for cascading nuke chains',
    overload_core: 'Pair w/ Threat Scanner or Capacitor Dash for burst clears',
  };

  static MODULE_STAT_VECTORS = {
    standard: { dmg: 100, rate: 100, util: 100, note: '0 PIERCE' },
    heavy_cannon: { dmg: 140, rate: 80, util: 105, note: 'HIGH IMPACT' },
    twin_linked: { dmg: 88, rate: 120, util: 115, note: '2 STREAMS' },
    spread_shot: { dmg: 85, rate: 110, util: 135, note: '3-WAY FAN' },
    rail_lance: { dmg: 155, rate: 85, util: 140, note: '+2 PIERCE' },
    standard_phase: { dmg: 100, rate: 100, util: 100 },
    afterimage: { dmg: 130, rate: 100, util: 115 },
    blink: { dmg: 100, rate: 84, util: 135 },
    capacitor_dash: { dmg: 105, rate: 92, util: 145 },
    standard_atom: { dmg: 100, rate: 100, util: 100 },
    wide_burst: { dmg: 92, rate: 100, util: 135 },
    fortress_core: { dmg: 85, rate: 100, util: 150 },
    focused_singularity: { dmg: 155, rate: 100, util: 115 },
    chain_reaction: { dmg: 125, rate: 105, util: 145 },
    overload_core: { dmg: 165, rate: 74, util: 95 },
  };

  static getModuleComparison(cat, modId, loadout = null) {
    const activeL = loadout || Storage.getHangarLoadout();
    const synergyTip = Storage.HANGAR_SYNERGIES[modId] || 'Complements custom Hangar loadouts';
    if (cat === 'store') {
      return { isEquipped: false, diffText: '', diffColor: '#38f2ff', synergyTip, curVec: null, nextVec: null };
    }
    const eqId =
      cat === 'weapons'
        ? activeL.weapon || 'standard'
        : cat === 'dash'
          ? activeL.dash || 'standard_phase'
          : cat === 'atomCore'
            ? activeL.atomCore || 'standard_atom'
            : null;
    const isEquipped = cat === 'passives'
      ? Array.isArray(activeL.passives) && activeL.passives.includes(modId)
      : eqId === modId;
    if (isEquipped) {
      return { isEquipped: true, diffText: '✓ CURRENTLY EQUIPPED', diffColor: '#42ff9e', synergyTip, curVec: null, nextVec: null };
    }
    const curVec = eqId ? (Storage.MODULE_STAT_VECTORS[eqId] || { dmg: 100, rate: 100, util: 100 }) : null;
    const nextVec = Storage.MODULE_STAT_VECTORS[modId] || null;
    if (!curVec || !nextVec) {
      return { isEquipped: false, diffText: 'PASSIVE MODULE BONUS', diffColor: '#60a5fa', synergyTip, curVec: null, nextVec: null };
    }
    const dDmg = nextVec.dmg - curVec.dmg;
    const dRate = nextVec.rate - curVec.rate;
    const dUtil = nextVec.util - curVec.util;
    const fmt = (n, lbl) => (n === 0 ? null : `${n > 0 ? '+' : ''}${n}% ${lbl}`);
    const parts = [fmt(dDmg, 'DMG'), fmt(dRate, 'RATE'), fmt(dUtil, 'UTIL')].filter(Boolean);
    const diffText = parts.length > 0 ? `VS EQUIPPED: ${parts.join(' · ')}` : 'MATCHES CURRENT TIER';
    return {
      isEquipped: false,
      diffText,
      diffColor: dDmg >= 0 || dUtil >= 20 ? '#38f2ff' : '#ffbe4d',
      synergyTip,
      curVec,
      nextVec,
    };
  }

  static LAST_DEATH_TIP_KEY = 'aether_drift_last_death_v1';

  static getDeathCounterTip(source = '') {
    const src = String(source || '').toUpperCase();
    if (!src) return '';
    if (src.includes('BOMB')) return 'Fire Atom [SPACE] or crit shots to shatter falling Boss Bombs.';
    if (src.includes('CHARGER')) return 'Watch red charge lines — Phase Dash [SHIFT] sideways just before impact.';
    if (src.includes('SNIPER') || src.includes('LASER') || src.includes('BEAM')) return 'Hold lateral movement until beam lock freezes, then Dash out of line.';
    if (src.includes('MINES') || src.includes('MINE')) return 'Keep moving vertically and clear mine layers with Spread or Atom.';
    if (src.includes('BOSS') || src.includes('TITAN') || src.includes('DREADNOUGHT')) return 'Save 1 Atom charge for phase transitions and watch exposed weak points.';
    return 'Phase Dash grants brief invulnerability and cancels nearby bullets.';
  }

  static setLastDeathSource(source) {
    if (!source) return;
    try {
      localStorage.setItem(Storage.LAST_DEATH_TIP_KEY, String(source).slice(0, 64));
    } catch (_) { }
  }

  static getLastDeathInfo() {
    try {
      const source = localStorage.getItem(Storage.LAST_DEATH_TIP_KEY) || '';
      if (!source) return null;
      return { source, tip: Storage.getDeathCounterTip(source) };
    } catch {
      return null;
    }
  }

  static getBuildRatings(loadout = null, shipIdentityId = 'interceptor') {
    const activeL = loadout || Storage.getHangarLoadout();
    const unlocks = new Set(Storage.getHangarUnlocks());
    const scrap = Storage.getScrap();
    const wVec = Storage.MODULE_STAT_VECTORS[activeL.weapon || 'standard'] || { dmg: 100, rate: 100, util: 100 };
    const dVec = Storage.MODULE_STAT_VECTORS[activeL.dash || 'standard_phase'] || { dmg: 100, rate: 100, util: 100 };
    const aVec = Storage.MODULE_STAT_VECTORS[activeL.atomCore || 'standard_atom'] || { dmg: 100, rate: 100, util: 100 };
    const shipBonus = shipIdentityId === 'striker'
      ? { dps: 1.16, surv: 0.92 }
      : shipIdentityId === 'tank'
        ? { dps: 0.94, surv: 1.32 }
        : shipIdentityId === 'phantom'
          ? { dps: 1.04, surv: 1.14 }
          : { dps: 1.0, surv: 1.0 };
    const passCount = Array.isArray(activeL.passives) ? activeL.passives.length : 0;
    const hasEmRepair = Array.isArray(activeL.passives) && activeL.passives.includes('emergency_repair');
    const estDps = Math.round(140 * (wVec.dmg / 100) * (0.65 + (wVec.rate / 100) * 0.35) * shipBonus.dps * (1 + passCount * 0.05));
    const survivability = Math.round(100 * shipBonus.surv * (0.8 + (dVec.util / 100) * 0.14 + (aVec.util / 100) * 0.06) + (hasEmRepair ? 30 : 0));
    const powerScore = Math.round(estDps * 4.2 + survivability * 3.1 + (aVec.dmg - 100) * 3.5);

    const tele = Storage.getBalanceTelemetry();
    const avgDmg = tele.runs > 0 ? tele.totalDamageTaken / tele.runs : 80;
    const preferSurvival = avgDmg >= 110 || (tele.runs > 0 && tele.totalDashUses / tele.runs < 4);
    const survivalQueue = [
      { cat: 'passives', id: 'orb_attractor', reason: 'Safely pulls distant scrap & repair orbs' },
      { cat: 'dash', id: 'capacitor_dash', reason: 'Extra Phase Dash bank for bullet cages' },
      { cat: 'passives', id: 'emergency_repair', reason: 'Auto +30 HP recovery at critical hull' },
      { cat: 'atomCore', id: 'fortress_core', reason: 'Extended Atom containment dome shield' },
    ];
    const offenseQueue = [
      { cat: 'weapons', id: 'twin_linked', reason: 'Rapid dual-stream DPS upgrade' },
      { cat: 'passives', id: 'orb_attractor', reason: 'Faster salvage sustains combo chains' },
      { cat: 'weapons', id: 'rail_lance', reason: 'High-penetration boss breaker' },
      { cat: 'dash', id: 'afterimage', reason: 'Adds explosive Dash damage wakes' },
    ];
    const queue = preferSurvival ? [...survivalQueue, ...offenseQueue] : [...offenseQueue, ...survivalQueue];
    let recommended = null;
    for (const q of queue) {
      if (unlocks.has(q.id)) continue;
      const list = Storage.HANGAR_CATALOG[q.cat] || [];
      const mod = list.find((m) => m.id === q.id);
      if (mod) {
        recommended = {
          cat: q.cat,
          id: q.id,
          name: mod.name,
          cost: mod.cost || 0,
          affordable: scrap >= (mod.cost || 0),
          playstyle: preferSurvival ? 'SURVIVAL' : 'AGGRESSIVE',
          reason: q.reason,
        };
        break;
      }
    }
    return { powerScore, estDps, survivability, recommended };
  }

  static getBuildComparison(loadout = null, shipIdentityId = 'interceptor', cat = 'weapons', modId = '') {
    const activeL = loadout || Storage.getHangarLoadout();
    const cur = Storage.getBuildRatings(activeL, shipIdentityId);
    if (!modId || cat === 'store') {
      return { cur, cand: cur, dPwr: 0, dDps: 0, dSurv: 0, hasDelta: false };
    }
    const nextL = {
      weapon: activeL.weapon || 'standard',
      dash: activeL.dash || 'standard_phase',
      atomCore: activeL.atomCore || 'standard_atom',
      passives: Array.isArray(activeL.passives) ? [...activeL.passives] : [],
    };
    if (cat === 'weapons') nextL.weapon = modId;
    else if (cat === 'dash') nextL.dash = modId;
    else if (cat === 'atomCore') nextL.atomCore = modId;
    else if (cat === 'passives') {
      if (!nextL.passives.includes(modId)) {
        if (nextL.passives.length < 2) nextL.passives.push(modId);
        else nextL.passives[0] = modId;
      }
    }
    const cand = Storage.getBuildRatings(nextL, shipIdentityId);
    const dPwr = cand.powerScore - cur.powerScore;
    const dDps = cand.estDps - cur.estDps;
    const dSurv = cand.survivability - cur.survivability;
    return {
      cur,
      cand,
      dPwr,
      dDps,
      dSurv,
      hasDelta: dPwr !== 0 || dDps !== 0 || dSurv !== 0,
    };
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
    Storage.saveCurrentToSlot?.(null, { loadout });
    return loadout;
  }

  static getActiveLoadoutSlot() {
    try {
      const idx = parseInt(localStorage.getItem(Storage.ACTIVE_LOADOUT_SLOT_KEY), 10);
      return idx === 1 || idx === 2 ? idx : 0;
    } catch {
      return 0;
    }
  }

  static getSavedLoadoutSlots() {
    const fallbackLoadout = Storage.getHangarLoadout();
    const fallbackShip = Storage.getCampaignProgress?.().shipIdentity || 'interceptor';
    const fallbackSkin = Storage.getShipSkin?.() || 'cyan';
    const makeDefault = () => ({
      loadout: {
        weapon: fallbackLoadout.weapon || 'standard',
        dash: fallbackLoadout.dash || 'standard_phase',
        passives: [...(fallbackLoadout.passives || [])],
        atomCore: fallbackLoadout.atomCore || 'standard_atom',
      },
      shipId: fallbackShip,
      skin: fallbackSkin,
    });
    try {
      const raw = localStorage.getItem(Storage.LOADOUT_SLOTS_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      if (Array.isArray(parsed) && parsed.length === 3) {
        return parsed.map((sl) => ({
          loadout: {
            weapon: sl?.loadout?.weapon || 'standard',
            dash: sl?.loadout?.dash || 'standard_phase',
            passives: Array.isArray(sl?.loadout?.passives) ? sl.loadout.passives.slice(0, 2) : [],
            atomCore: sl?.loadout?.atomCore || 'standard_atom',
          },
          shipId: sl?.shipId || 'interceptor',
          skin: sl?.skin || 'cyan',
        }));
      }
    } catch (_) {}
    return [makeDefault(), makeDefault(), makeDefault()];
  }

  static saveCurrentToSlot(slotIdx = null, { loadout = null, shipId = null, skin = null } = {}) {
    const idx = slotIdx === 0 || slotIdx === 1 || slotIdx === 2 ? slotIdx : Storage.getActiveLoadoutSlot();
    const slots = Storage.getSavedLoadoutSlots();
    const curL = loadout || Storage.getHangarLoadout();
    slots[idx] = {
      loadout: {
        weapon: curL.weapon || 'standard',
        dash: curL.dash || 'standard_phase',
        passives: Array.isArray(curL.passives) ? curL.passives.slice(0, 2) : [],
        atomCore: curL.atomCore || 'standard_atom',
      },
      shipId: shipId || Storage.getCampaignProgress?.().shipIdentity || 'interceptor',
      skin: skin || Storage.getShipSkin?.() || 'cyan',
    };
    try {
      localStorage.setItem(Storage.LOADOUT_SLOTS_KEY, JSON.stringify(slots));
    } catch (_) {}
    return slots[idx];
  }

  static selectLoadoutSlot(slotIdx) {
    const nextIdx = slotIdx === 1 || slotIdx === 2 ? slotIdx : 0;
    const prevIdx = Storage.getActiveLoadoutSlot();
    if (prevIdx !== nextIdx) {
      Storage.saveCurrentToSlot(prevIdx);
    }
    const slots = Storage.getSavedLoadoutSlots();
    const target = slots[nextIdx];
    try {
      localStorage.setItem(Storage.ACTIVE_LOADOUT_SLOT_KEY, String(nextIdx));
      localStorage.setItem(Storage.HANGAR_LOADOUT_KEY, JSON.stringify(target.loadout));
    } catch (_) {}
    Storage.setShipIdentity?.(target.shipId);
    Storage.setShipSkin?.(target.skin);
    return { slotIdx: nextIdx, ...target };
  }

  static applyArchetypePreset(presetId) {
    const preset = Storage.BUILD_ARCHETYPES.find((p) => p.id === presetId);
    if (!preset) return { ok: false };
    const unlockedSet = new Set(Storage.getHangarUnlocks());
    const missing = [];
    const pickMod = (desired, fallback) => {
      if (unlockedSet.has(desired)) return desired;
      missing.push(desired);
      return fallback;
    };
    const nextLoadout = {
      weapon: pickMod(preset.weapon, 'standard'),
      dash: pickMod(preset.dash, 'standard_phase'),
      passives: (preset.passives || []).filter((id) => {
        if (unlockedSet.has(id)) return true;
        missing.push(id);
        return false;
      }),
      atomCore: pickMod(preset.atomCore, 'standard_atom'),
    };
    const skins = Storage.getUnlockedSkins?.() || [];
    const skinEntry = skins.find((s) => s.id === preset.skin);
    const chosenSkin = skinEntry?.unlocked ? preset.skin : (Storage.getShipSkin?.() || 'cyan');
    try {
      localStorage.setItem(Storage.HANGAR_LOADOUT_KEY, JSON.stringify(nextLoadout));
    } catch (_) {}
    Storage.setShipIdentity?.(preset.shipId);
    Storage.setShipSkin?.(chosenSkin);
    Storage.saveCurrentToSlot(null, { loadout: nextLoadout, shipId: preset.shipId, skin: chosenSkin });
    return { ok: true, preset, loadout: nextLoadout, shipId: preset.shipId, skin: chosenSkin, missingCount: missing.length };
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
    } catch (_) { }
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
      levelStars: {},
      rewardUnlocks: [],
      achievements: [],
      shipIdentity: 'interceptor',
      bestEndlessScore: 0,
      prestigeCount: 0,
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
        levelStars: p?.levelStars && typeof p.levelStars === 'object' ? { ...p.levelStars } : {},
        rewardUnlocks: Array.isArray(p?.rewardUnlocks) ? p.rewardUnlocks : [],
        achievements: Array.isArray(p?.achievements) ? p.achievements : [],
        prestigeCount: Math.max(0, Math.min(99, Number(p?.prestigeCount) || 0)),
      };
    } catch {
      return defaults;
    }
  }

  static saveCampaignProgress(next) {
    try {
      localStorage.setItem(Storage.CAMPAIGN_SAVE_KEY, JSON.stringify(next));
    } catch (_) { }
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

  static getTotalCampaignStars() {
    const prog = Storage.getCampaignProgress();
    const map = prog.levelStars && typeof prog.levelStars === 'object' ? prog.levelStars : {};
    return Object.values(map).reduce((sum, v) => sum + Math.max(0, Math.min(3, Math.floor(Number(v) || 0))), 0);
  }

  // Last completed mission report is part of the existing versioned campaign save.
  // Store only the best rating per level in levelStars; this report describes the latest clear.
  static recordMissionReport(report) {
    if (!report || !Number.isInteger(report.level) || report.level < 1 || report.level > 50) return null;
    const n = (v) => Math.max(0, Math.floor(Number(v) || 0));
    const medals = report.medals && typeof report.medals === 'object'
      ? {
          clear: Boolean(report.medals.clear ?? true),
          noDamage: Boolean(report.medals.noDamage),
          fastClear: Boolean(report.medals.fastClear),
          bombCounter: Boolean(report.medals.bombCounter),
        }
      : { clear: true, noDamage: false, fastClear: false, bombCounter: false };
    const clean = {
      level: report.level, score: n(report.score), stars: Math.min(3, Math.max(1, n(report.stars))),
      credits: n(report.credits), kills: n(report.kills), firstClear: Boolean(report.firstClear),
      medals,
      unlocks: Array.isArray(report.unlocks) ? report.unlocks.filter(x => typeof x === 'string').slice(0, 20) : [],
      nextLevel: Math.min(50, report.level + 1), savedAt: Date.now()
    };
    const cur = Storage.getCampaignProgress();
    cur.lastMissionReport = clean;
    if (!cur.levelMedals || typeof cur.levelMedals !== 'object') cur.levelMedals = {};
    const prevM = cur.levelMedals[String(report.level)] || {};
    cur.levelMedals[String(report.level)] = {
      clear: Boolean(prevM.clear || medals.clear),
      noDamage: Boolean(prevM.noDamage || medals.noDamage),
      fastClear: Boolean(prevM.fastClear || medals.fastClear),
      bombCounter: Boolean(prevM.bombCounter || medals.bombCounter),
    };
    Storage.saveCampaignProgress(cur);
    return clean;
  }

  static getLevelMedals(levelId) {
    const prog = Storage.getCampaignProgress();
    const m = prog?.levelMedals?.[String(levelId)];
    const completed = Array.isArray(prog?.completedLevels) && prog.completedLevels.includes(Number(levelId));
    return {
      clear: Boolean(m?.clear || completed),
      noDamage: Boolean(m?.noDamage),
      fastClear: Boolean(m?.fastClear),
      bombCounter: Boolean(m?.bombCounter),
    };
  }

  static getPrestigeCount() {
    return Storage.getCampaignProgress().prestigeCount || 0;
  }

  static canPrestige() {
    const prog = Storage.getCampaignProgress();
    return Array.isArray(prog.completedLevels) && (prog.completedLevels.includes(50) || prog.completedLevels.length >= 50);
  }

  static triggerPrestige() {
    if (!Storage.canPrestige()) return { ok: false, prestigeCount: Storage.getPrestigeCount(), bonusScrap: 0 };
    const cur = Storage.getCampaignProgress();
    cur.prestigeCount = Math.min(99, (cur.prestigeCount || 0) + 1);
    cur.highestUnlockedLevel = 1;
    cur.selectedLevel = 1;
    cur.completedLevels = [];
    cur.completedSectors = [];
    cur.levelStars = {};
    delete cur.lastMissionReport;
    if (!cur.rewardUnlocks.includes(`prestige:p${cur.prestigeCount}`)) {
      cur.rewardUnlocks.push(`prestige:p${cur.prestigeCount}`);
    }
    Storage.saveCampaignProgress(cur);
    const bonusScrap = 1000;
    Storage.addScrap?.(bonusScrap);
    return { ok: true, prestigeCount: cur.prestigeCount, bonusScrap };
  }

  static markLevelCompleted(levelId, sectorId = null, starsEarned = 1) {
    const cur = Storage.getCampaignProgress();
    const id = Math.max(1, Math.min(50, Math.floor(Number(levelId) || 1)));
    if (!cur.completedLevels.includes(id)) {
      cur.completedLevels.push(id);
      cur.completedLevels.sort((a, b) => a - b);
    }
    const clampedStars = Math.max(1, Math.min(3, Math.floor(Number(starsEarned) || 1)));
    if (!cur.levelStars || typeof cur.levelStars !== 'object') cur.levelStars = {};
    cur.levelStars[String(id)] = Math.max(Number(cur.levelStars[String(id)] || 0), clampedStars);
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
    const newlyUnlockedMilestones = Storage.checkStarMilestones?.() || [];
    return { ...cur, newlyCompletedSector, newlyUnlockedMilestones };
  }

  static STAR_MILESTONES = [
    { stars: 30, trailId: 'solar_amber', name: 'SOLAR FLARE TRAIL' },
    { stars: 75, trailId: 'crimson_nova', name: 'CRIMSON NOVA TRAIL' },
    { stars: 120, trailId: 'aether_prism', name: 'AETHER PRISM TRAIL' },
  ];

  static getTotalCampaignStars() {
    let sum = 0;
    for (let w = 1; w <= 5; w++) {
      sum += Storage.getWorldStarSummary(w).earned || 0;
    }
    return sum;
  }

  static checkStarMilestones() {
    const total = Storage.getTotalCampaignStars();
    const curTrails = Storage.getTrailUnlocks();
    const newlyUnlocked = [];
    for (const ms of Storage.STAR_MILESTONES) {
      if (total >= ms.stars && !curTrails.includes(ms.trailId)) {
        Storage.unlockShipTrail?.(ms.trailId, 0);
        newlyUnlocked.push(ms);
      }
    }
    return newlyUnlocked;
  }

  static getWorldStarSummary(worldNum = 1) {
    const w = Math.max(1, Math.min(5, Math.floor(Number(worldNum) || 1)));
    const startLvl = (w - 1) * 10 + 1;
    const prog = Storage.getCampaignProgress();
    const starsMap = prog.levelStars || {};
    const completedSet = new Set(prog.completedLevels || []);
    let earned = 0;
    for (let id = startLvl; id < startLvl + 10; id++) {
      const s = Number(starsMap[String(id)] || (completedSet.has(id) ? 1 : 0));
      earned += Math.max(0, Math.min(3, s));
    }
    return { world: w, earned, total: 30 };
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
      Storage.CLEAN_UI_KEY,
      Storage.JUICE_LEVEL_KEY,
      Storage.MAP_LABELS_KEY,
      Storage.LAST_PILOT_TAG_KEY,
      Storage.SEEN_PATCH_NOTES_KEY,
      Storage.DAILY_DISMISSED_DAY_KEY,
      Storage.SEEN_SETTINGS_TIP_KEY,
      Storage.DAILY_SCORES_KEY,
      Storage.BATTERY_SAVER_KEY,
      Storage.HIT_FLASH_MODE_KEY,
      Storage.DMG_NUMBERS_MODE_KEY,
      Storage.SCREEN_EDGE_WARN_KEY,
      Storage.HUD_SCALE_KEY,
      Storage.HEARTBEAT_AUDIO_KEY,
      Storage.SLOW_MOTION_KEY,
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
    } catch (_) { }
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
    } catch (_) { }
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
    } catch (_) { }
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
        } catch (_) { }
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
    } catch (_) { }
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
    const baseScrap = rewards[Math.min(rewards.length - 1, streak - 1)];
    const milestoneCrate = streak === 3 ? 500 : (streak > 0 && streak % 7 === 0 ? 1200 : 0);
    const bonusScrap = baseScrap + milestoneCrate;
    try {
      localStorage.setItem(Storage.DAILY_STREAK_KEY, JSON.stringify({ lastDate: todayKey, streak }));
    } catch (_) { }
    Storage.addScrap?.(bonusScrap);
    return { claimed: true, alreadyClaimed: false, streak, bonusScrap, milestoneCrate };
  }

  static DAILY_BOUNTIES_KEY = 'sog_daily_bounties_v1';
  static CODEX_STATS_KEY = 'sog_codex_stats_v1';
  static _codexStatsPending = null;
  static _bountiesPending = null;

  static flushCombatStats() {
    if (Storage._pilotXpPending !== null) {
      try {
        localStorage.setItem(Storage.XP_KEY, String(Storage._pilotXpPending));
      } catch (_) { }
      Storage._pilotXpPending = null;
    }
    if (Storage._codexStatsPending) {
      try {
        localStorage.setItem(Storage.CODEX_STATS_KEY, JSON.stringify(Storage._codexStatsPending));
      } catch (_) { }
      Storage._codexStatsPending = null;
    }
    if (Storage._bountiesPending) {
      Storage._saveDailyBountiesState(
        Storage._bountiesPending.dateKey,
        Storage._bountiesPending.progress,
        Storage._bountiesPending.claimed
      );
      Storage._bountiesPending = null;
    }
  }

  static getCodexStats() {
    if (Storage._codexStatsPending) return Storage._codexStatsPending;
    try {
      const raw = localStorage.getItem(Storage.CODEX_STATS_KEY);
      if (!raw) return { enemyKills: {}, bossKills: {}, totalKills: 0, totalBossKills: 0 };
      const parsed = JSON.parse(raw);
      return {
        enemyKills: parsed?.enemyKills && typeof parsed.enemyKills === 'object' ? parsed.enemyKills : {},
        bossKills: parsed?.bossKills && typeof parsed.bossKills === 'object' ? parsed.bossKills : {},
        totalKills: Number(parsed?.totalKills) || 0,
        totalBossKills: Number(parsed?.totalBossKills) || 0,
      };
    } catch {
      return { enemyKills: {}, bossKills: {}, totalKills: 0, totalBossKills: 0 };
    }
  }

  static recordCodexKill(type, isBoss = false, { deferWrite = false } = {}) {
    if (!type) return null;
    const key = String(type).toLowerCase();
    const stats = Storage.getCodexStats();
    if (isBoss) {
      stats.bossKills[key] = (Number(stats.bossKills[key]) || 0) + 1;
      stats.totalBossKills += 1;
    } else {
      stats.enemyKills[key] = (Number(stats.enemyKills[key]) || 0) + 1;
      stats.totalKills += 1;
    }
    if (deferWrite) {
      Storage._codexStatsPending = stats;
    } else {
      Storage._codexStatsPending = null;
      try {
        localStorage.setItem(Storage.CODEX_STATS_KEY, JSON.stringify(stats));
      } catch (_) { }
    }
    return stats;
  }

  static _bountyCatalog() {
    return [
      { id: 'bounty_kills', metric: 'kills', title: 'VOID SWEEPER', desc: 'Destroy 60 hostile craft today', target: 60, rewardScrap: 450, rewardXp: 350 },
      { id: 'bounty_waves', metric: 'waves', title: 'SECTOR VANGUARD', desc: 'Clear 6 combat waves today', target: 6, rewardScrap: 500, rewardXp: 400 },
      { id: 'bounty_bosses', metric: 'bosses', title: 'TITAN SLAYER', desc: 'Defeat 2 Bosses or Mini-Bosses', target: 2, rewardScrap: 800, rewardXp: 650 },
      { id: 'bounty_bombs', metric: 'bombs', title: 'BOMB SQUAD', desc: 'Defuse 2 Boss Doomsday Bombs', target: 2, rewardScrap: 650, rewardXp: 500 },
      { id: 'bounty_atom_efficiency', metric: 'atom_bombs', title: 'PRECISION ATOM', desc: 'Neutralize 3 Boss Bombs using Atom', target: 3, rewardScrap: 700, rewardXp: 550 },
      { id: 'bounty_combo', metric: 'combo', title: 'OVERDRIVE ACE', desc: 'Reach a 10x combat combo chain', target: 10, rewardScrap: 550, rewardXp: 420 },
      { id: 'bounty_scrap', metric: 'scrap', title: 'SALVAGE TYCOON', desc: 'Collect 900 Salvage Scrap in runs', target: 900, rewardScrap: 600, rewardXp: 450 },
      { id: 'bounty_pods', metric: 'pods', title: 'SUB-SYSTEM BREAKER', desc: 'Shatter 4 Boss Flank Pods / Turrets', target: 4, rewardScrap: 650, rewardXp: 520 },
      { id: 'bounty_weak', metric: 'weak_points', title: 'WEAK POINT HUNTER', desc: 'Land 8 Boss Weak-Point 2X Crits', target: 8, rewardScrap: 580, rewardXp: 460 },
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
    if (Storage._bountiesPending && Storage._bountiesPending.dateKey === dateKey) {
      saved = Storage._bountiesPending;
    } else {
      try {
        const raw = localStorage.getItem(Storage.DAILY_BOUNTIES_KEY);
        const parsed = raw ? JSON.parse(raw) : null;
        if (parsed && parsed.dateKey === dateKey && parsed.progress && parsed.claimed) {
          saved = parsed;
        }
      } catch (_) { }
    }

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
    } catch (_) { }
  }

  static recordDailyBountyProgress(metric, value = 1, { mode = 'add', deferWrite = false } = {}, now = new Date()) {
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
      if (deferWrite) {
        Storage._bountiesPending = { dateKey: state.dateKey, progress: progressMap, claimed: claimedMap };
      } else {
        Storage._bountiesPending = null;
        Storage._saveDailyBountiesState(state.dateKey, progressMap, claimedMap);
      }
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

  static WAVE_SPLITS_KEY = 'aether_drift_wave_splits_v1';
  static KEY_BINDINGS_KEY = 'aether_drift_key_bindings_v1';

  static KEY_BINDING_PRESETS = [
    { id: 'std', label: 'WASD + SHIFT', up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', dash: 'ShiftLeft', atom: 'Space', tsar: 'KeyT', swap: 'KeyQ' },
    { id: 'arcade', label: 'ARROWS + Z/X/C', up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', dash: 'KeyZ', atom: 'KeyX', tsar: 'KeyC', swap: 'KeyV' },
    { id: 'esdf', label: 'ESDF + SPACE', up: 'KeyE', down: 'KeyD', left: 'KeyS', right: 'KeyF', dash: 'Space', atom: 'ShiftLeft', tsar: 'KeyR', swap: 'KeyW' },
  ];

  static getBestWaveSplit(wave) {
    const key = String(Math.max(1, Math.floor(Number(wave) || 1)));
    try {
      const raw = localStorage.getItem(Storage.WAVE_SPLITS_KEY);
      const map = raw ? JSON.parse(raw) : {};
      const val = Number(map?.[key]);
      return Number.isFinite(val) && val > 0 ? val : null;
    } catch (_) {
      return null;
    }
  }

  static recordWaveSplit(wave, seconds) {
    const sec = Math.max(0.1, Math.round((Number(seconds) || 0) * 10) / 10);
    const key = String(Math.max(1, Math.floor(Number(wave) || 1)));
    let map = {};
    try {
      const raw = localStorage.getItem(Storage.WAVE_SPLITS_KEY);
      map = raw ? JSON.parse(raw) : {};
      if (!map || typeof map !== 'object') map = {};
    } catch (_) {
      map = {};
    }
    const prevBest = Number.isFinite(Number(map[key])) && Number(map[key]) > 0 ? Number(map[key]) : null;
    const isNewBest = prevBest === null || sec < prevBest;
    const bestTime = isNewBest ? sec : prevBest;
    const delta = prevBest !== null ? Math.round((sec - prevBest) * 10) / 10 : 0;
    map[key] = bestTime;
    try {
      localStorage.setItem(Storage.WAVE_SPLITS_KEY, JSON.stringify(map));
    } catch (_) { }
    return { wave: Number(key), time: sec, bestTime, prevBest, delta, isNewBest };
  }

  static getKeyBindings() {
    try {
      const raw = localStorage.getItem(Storage.KEY_BINDINGS_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      const found = Storage.KEY_BINDING_PRESETS.find((p) => p.id === parsed?.id);
      if (found) return { ...found };
    } catch (_) { }
    return { ...Storage.KEY_BINDING_PRESETS[0] };
  }

  static cycleKeyPreset() {
    const cur = Storage.getKeyBindings();
    const idx = Storage.KEY_BINDING_PRESETS.findIndex((p) => p.id === cur.id);
    const next = Storage.KEY_BINDING_PRESETS[(idx + 1) % Storage.KEY_BINDING_PRESETS.length];
    try {
      localStorage.setItem(Storage.KEY_BINDINGS_KEY, JSON.stringify({ id: next.id }));
    } catch (_) { }
    return { ...next };
  }

  static CRT_MODE_KEY = 'sog_crt_mode_v1';
  static MENU_ABILITY_PREVIEW_KEY = 'sog_menu_ability_preview_v1';

  /**
   * Returns whether menu Ability Preview hex icons should display on non-touch desktop screens.
   * Defaults to false on desktop (showing text legend only) and true on touch devices.
   */
  static getShowMenuAbilityPreview(isTouch = false) {
    try {
      const raw = localStorage.getItem(Storage.MENU_ABILITY_PREVIEW_KEY);
      if (raw === 'true') return true;
      if (raw === 'false') return false;
    } catch (_) { }
    return Boolean(isTouch);
  }

  static setShowMenuAbilityPreview(enabled) {
    const val = Boolean(enabled);
    try {
      localStorage.setItem(Storage.MENU_ABILITY_PREVIEW_KEY, String(val));
    } catch (_) { }
    return val;
  }

  static toggleShowMenuAbilityPreview(isTouch = false) {
    return Storage.setShowMenuAbilityPreview(!Storage.getShowMenuAbilityPreview(isTouch));
  }

  /**
   * Returns active arcade CRT display mode: 'off' | 'scanlines' | 'cabinet'.
   */
  static getCrtMode() {
    try {
      const raw = localStorage.getItem(Storage.CRT_MODE_KEY);
      if (raw === 'scanlines' || raw === 'cabinet' || raw === 'off') return raw;
    } catch (_) { }
    return 'off';
  }

  static setCrtMode(mode) {
    const normalized = mode === 'scanlines' || mode === 'cabinet' ? mode : 'off';
    try {
      localStorage.setItem(Storage.CRT_MODE_KEY, normalized);
    } catch (_) { }
    return normalized;
  }

  static cycleCrtMode() {
    const order = ['off', 'scanlines', 'cabinet'];
    const cur = Storage.getCrtMode();
    const next = order[(order.indexOf(cur) + 1) % order.length];
    return Storage.setCrtMode(next);
  }

  static getOrientationLock() {
    try {
      const val = localStorage.getItem(Storage.ORIENTATION_LOCK_KEY);
      if (val === 'landscape' || val === 'portrait') return val;
    } catch (_) { }
    return 'auto';
  }

  static setOrientationLock(mode) {
    const clean = mode === 'landscape' || mode === 'portrait' ? mode : 'auto';
    try {
      localStorage.setItem(Storage.ORIENTATION_LOCK_KEY, clean);
    } catch (_) { }
    return clean;
  }

  static cycleOrientationLock() {
    const order = ['auto', 'landscape', 'portrait'];
    const cur = Storage.getOrientationLock();
    return Storage.setOrientationLock(order[(order.indexOf(cur) + 1) % order.length]);
  }

  static getTwoFingerAtom() {
    try {
      const raw = localStorage.getItem(Storage.TWO_FINGER_ATOM_KEY);
      return raw === null ? true : raw === 'true';
    } catch (_) {
      return true;
    }
  }

  static setTwoFingerAtom(enabled) {
    const val = Boolean(enabled);
    try {
      localStorage.setItem(Storage.TWO_FINGER_ATOM_KEY, String(val));
    } catch (_) { }
    return val;
  }

  static toggleTwoFingerAtom() {
    return Storage.setTwoFingerAtom(!Storage.getTwoFingerAtom());
  }
}
