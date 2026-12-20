/**
 * AETHER ARCADE - Client Telemetry & Analytics Module
 * Automatically tracks visitors, new vs repeated status, active session duration, and game scores
 * across Web browser, standalone PWA, and Android Capacitor APK.
 */

export class Analytics {
  static VISITOR_KEY = 'aether_visitor_id_v1';
  static TOTAL_VISITS_KEY = 'aether_total_visits_v1';

  constructor() {
    let savedOverride = '';
    try {
      savedOverride = typeof localStorage !== 'undefined' ? (localStorage.getItem('aether_api_url_override') || '') : '';
    } catch (_) { }
    const metaApi =
      (typeof document !== 'undefined' && document.querySelector?.('meta[name="aether-api-url"]')?.getAttribute('content')) ||
      (typeof window !== 'undefined' && window.__AETHER_API_URL__) ||
      (this._isSafeApiOverride(savedOverride) ? savedOverride : '') ||
      '';
    this.apiEndpoint = (metaApi && metaApi.trim()) || 'api/track.php';
    this.visitorId = '';
    this.sessionId = '';
    this.platform = 'web';
    this.deviceInfo = '';
    this.isNewVisitor = false;
    this.sessionStartTime = Date.now();
    this.lastHeartbeatTime = Date.now();
    this.heartbeatTimer = null;
    this.activeRunStartTime = 0;
    this.onProfileSync = null;
    this.onVisitReady = null;
  }

  /**
   * Initialize analytics tracking on application launch.
   */
  init(opts = {}) {
    try {
      if (typeof opts.onProfileSync === 'function') this.onProfileSync = opts.onProfileSync;
      if (typeof opts.onVisitReady === 'function') this.onVisitReady = opts.onVisitReady;
      this.platform = this._detectPlatform();
      this.deviceInfo = this._detectDeviceInfo();
      this.visitorId = this._getOrCreateVisitorId();
      this.sessionId = this._generateId('ses');

      // Send initial visit beacon
      this._sendVisit();

      // Start periodic 20-second active heartbeat
      this._startHeartbeat();

      // Final uncommitted time beacon on tab close / app background
      if (typeof window !== 'undefined') {
        window.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'hidden') {
            this._flushHeartbeat(true);
          } else {
            this.lastHeartbeatTime = Date.now();
          }
        });
        window.addEventListener('beforeunload', () => {
          this._flushHeartbeat(true);
        });
      }
    } catch (_) {
      // Never interfere with core gameplay on network/storage restrictions
    }
  }

  /**
   * Start tracking a game play run.
   */
  onGameStart() {
    this.activeRunStartTime = Date.now();
  }

  /**
   * Send game completion score telemetry upon Game Over.
   * @param {{score: number, wave: number, maxCombo: number, enemiesKilled: number, bossKills: number, skin: string, perks: Array<string>, reason?: string}} stats
   */
  onGameOver(stats) {
    try {
      const durationSeconds = this.activeRunStartTime > 0
        ? Math.max(1, Math.round((Date.now() - this.activeRunStartTime) / 1000))
        : 0;

      const payload = {
        action: 'score',
        session_id: this.sessionId,
        visitor_id: this.visitorId,
        platform: this.platform,
        score: stats.score || 0,
        highest_wave: stats.wave || 1,
        max_combo: stats.maxCombo || 1,
        enemies_killed: stats.enemiesKilled || 0,
        boss_kills: stats.bossKills || 0,
        difficulty: stats.difficulty || 'normal',
        game_mode: stats.gameMode || 'standard',
        dash_uses: stats.dashUses || 0,
        perfect_dodges: stats.perfectDodges || 0,
        atom_uses: stats.atomUses || 0,
        damage_taken: stats.damageTaken || 0,
        near_misses: stats.nearMisses || 0,
        boss_attempts: stats.bossAttempts || 0,
        ship_skin: stats.skin || 'cyan',
        perks_used: stats.perks || [],
        play_duration_seconds: durationSeconds,
        points_earned: Math.max(0, Math.floor(stats.pointsEarned || 0)),
        game_over_reason: stats.reason || 'hull_breach',
      };

      const sent = this._sendData(payload);
      if (sent && typeof sent.then === 'function') {
        sent.then((res) => {
          if (res?.success && res?.profile) {
            this.onProfileSync?.(res.profile, { syncedPending: Math.max(0, Math.floor(stats.pointsEarned || 0)) });
          }
        }).catch(() => {});
      }
    } catch (_) {}
  }

  syncUpgrades({ pendingPoints = 0, hangarUnlocks = [], hangarLoadout = null } = {}) {
    try {
      const cleanPending = Math.max(0, Math.floor(pendingPoints || 0));
      const payload = {
        action: 'sync_upgrades',
        visitor_id: this.visitorId,
        platform: this.platform,
        pending_points: cleanPending,
        hangar_unlocks: Array.isArray(hangarUnlocks) ? hangarUnlocks : [],
        hangar_loadout: hangarLoadout || null,
      };
      const req = this._sendData(payload);
      if (req && typeof req.then === 'function') {
        return req.then((res) => {
          if (res?.success && res?.profile) {
            this.onProfileSync?.(res.profile, { syncedPending: cleanPending });
          }
          return res;
        }).catch(() => null);
      }
    } catch (_) {}
    return Promise.resolve(null);
  }

  onUpgradeUnlocked(moduleId, hangarLoadout = null) {
    try {
      const payload = {
        action: 'unlock_upgrade',
        visitor_id: this.visitorId,
        module_id: String(moduleId || ''),
        hangar_loadout: hangarLoadout || null,
      };
      const req = this._sendData(payload);
      if (req && typeof req.then === 'function') {
        return req.then((res) => {
          if (res?.success && res?.profile) {
            this.onProfileSync?.(res.profile, { syncedPending: 0 });
          }
          return res;
        }).catch(() => null);
      }
    } catch (_) {}
    return Promise.resolve(null);
  }

  _detectPlatform() {
    if (typeof window === 'undefined') return 'web';
    // 1. Android Capacitor APK
    if (window.Capacitor?.isNativePlatform?.() || window.Capacitor?.getPlatform?.() === 'android') {
      return 'android_app';
    }
    // 2. Standalone PWA
    if (window.matchMedia?.('(display-mode: standalone)')?.matches || window.navigator?.standalone) {
      return 'pwa';
    }
    // 3. Web
    return 'web';
  }

  _detectDeviceInfo() {
    if (typeof window === 'undefined') return 'headless';
    const ua = navigator.userAgent || '';
    const screenW = window.screen?.width || window.innerWidth || 0;
    const screenH = window.screen?.height || window.innerHeight || 0;
    const lang = navigator.language || '';

    let os = 'Unknown OS';
    if (ua.includes('Win')) os = 'Windows';
    else if (ua.includes('Android')) os = 'Android';
    else if (ua.includes('iPhone') || ua.includes('iPad')) os = 'iOS';
    else if (ua.includes('Mac')) os = 'macOS';
    else if (ua.includes('Linux')) os = 'Linux';

    let browser = 'Browser';
    if (ua.includes('Edg/')) browser = 'Edge';
    else if (ua.includes('Chrome/')) browser = 'Chrome';
    else if (ua.includes('Firefox/')) browser = 'Firefox';
    else if (ua.includes('Safari/')) browser = 'Safari';

    return `${os} / ${browser} / ${screenW}x${screenH} (${lang})`;
  }

  _getOrCreateVisitorId() {
    let id = '';
    try {
      id = localStorage.getItem(Analytics.VISITOR_KEY);
      if (!id) {
        id = this._generateId('usr');
        localStorage.setItem(Analytics.VISITOR_KEY, id);
        localStorage.setItem(Analytics.TOTAL_VISITS_KEY, '1');
        this.isNewVisitor = true;
      } else {
        const visits = parseInt(localStorage.getItem(Analytics.TOTAL_VISITS_KEY) || '1', 10) + 1;
        localStorage.setItem(Analytics.TOTAL_VISITS_KEY, String(visits));
        this.isNewVisitor = false;
      }
    } catch (_) {
      id = this._generateId('usr');
    }
    return id;
  }

  _isSafeApiOverride(url) {
    const s = String(url || '').trim();
    if (!s || /[\x00-\x1F\s]/.test(s)) return false;
    if (/^https:\/\//i.test(s)) return true;
    if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(s)) return true;
    return false;
  }

  _generateId(prefix = 'id') {
    let hex = '';
    try {
      const cryptoObj = globalThis.crypto;
      if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
        const bytes = new Uint8Array(8);
        cryptoObj.getRandomValues(bytes);
        hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
      }
    } catch (_) { }
    if (!hex) {
      hex = Math.random().toString(36).substring(2, 10) + Date.now().toString(36);
    }
    return `${prefix}_${hex}`;
  }

  _sendVisit() {
    const payload = {
      action: 'visit',
      visitor_id: this.visitorId,
      session_id: this.sessionId,
      platform: this.platform,
      device_info: this.deviceInfo,
    };
    const req = this._sendData(payload);
    if (req && typeof req.then === 'function') {
      req.then((res) => {
        if (res?.success) {
          this.onVisitReady?.(res);
          if (res.profile) {
            this.onProfileSync?.(res.profile, { syncedPending: 0 });
          }
        }
      }).catch(() => {});
    }
  }

  _startHeartbeat() {
    if (typeof window === 'undefined') return;
    this.heartbeatTimer = setInterval(() => {
      this._flushHeartbeat(false);
    }, 20000);
    if (typeof this.heartbeatTimer?.unref === 'function') {
      this.heartbeatTimer.unref();
    }
  }

  dispose() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  _flushHeartbeat(useBeacon = false) {
    const now = Date.now();
    const elapsedSeconds = Math.max(1, Math.round((now - this.lastHeartbeatTime) / 1000));
    this.lastHeartbeatTime = now;

    const payload = {
      action: 'heartbeat',
      visitor_id: this.visitorId,
      session_id: this.sessionId,
      seconds: elapsedSeconds,
    };

    if (useBeacon && this._canCallEndpoint(this.apiEndpoint) && typeof navigator !== 'undefined' && navigator.sendBeacon) {
      try {
        const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
        navigator.sendBeacon(this.apiEndpoint, blob);
        return;
      } catch (_) {}
    }

    this._sendData(payload);
  }

  /**
   * Verify whether the configured API endpoint can be safely reached from the current runtime.
   * @param {string} endpoint
   */
  _canCallEndpoint(endpoint) {
    if (typeof fetch === 'undefined' || !endpoint) return false;
    const isRelative = !/^https?:\/\//i.test(endpoint);
    const isNativeApp =
      typeof window !== 'undefined' &&
      (Boolean(window.Capacitor?.isNativePlatform?.()) || window.location?.protocol === 'capacitor:');
    if (isNativeApp && isRelative) return false;
    // Never downgrade remote telemetry from HTTPS / native app to cleartext HTTP (allow localhost dev only)
    const isRemoteHttp = /^http:\/\//i.test(endpoint) && !/^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(endpoint);
    if (isRemoteHttp && (isNativeApp || (typeof window !== 'undefined' && window.location?.protocol === 'https:'))) {
      return false;
    }
    return true;
  }

  /**
   * Fetch Top global leaderboard rows from backend API (returns null if offline/unavailable).
   * @param {number} [limit=50]
   */
  fetchLeaderboard(limit = 50) {
    const endpoint = String(this.apiEndpoint || '').trim();
    if (!this._canCallEndpoint(endpoint)) return Promise.resolve(null);
    const safeLimit = Math.max(1, Math.min(50, Math.floor(Number(limit) || 20)));
    const sep = endpoint.includes('?') ? '&' : '?';
    try {
      return fetch(`${endpoint}${sep}action=leaderboard&limit=${safeLimit}`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      })
        .then((res) => (res && res.ok ? res.json().catch(() => null) : null))
        .then((json) => {
          if (!json || !json.success || !Array.isArray(json.leaderboard)) return null;
          return json.leaderboard.map((row) => ({
            initials: String(row.initials || 'SOG').slice(0, 3).toUpperCase(),
            score: Math.max(0, Number(row.score) || 0),
            wave: Math.max(1, Number(row.wave) || 1),
            combo: Math.max(1, Number(row.combo) || 1),
            platform: String(row.platform || 'web'),
          }));
        })
        .catch(() => null);
    } catch (_) {
      return Promise.resolve(null);
    }
  }

  _sendData(payload) {
    const endpoint = String(this.apiEndpoint || '').trim();
    if (!this._canCallEndpoint(endpoint)) return Promise.resolve(null);
    try {
      return fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        keepalive: true,
      })
        .then((res) => (res && res.ok ? res.json().catch(() => null) : null))
        .catch(() => null);
    } catch (_) {
      return Promise.resolve(null);
    }
  }
}
